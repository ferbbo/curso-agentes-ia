---
resumen: La ventana de contexto como presupuesto. Qué la llena, cómo limpiarla y compactarla sin romper pares ni la caché de prompt.
horas: 1.5
dificultad: moderada
prereqs: [m03]
objetivos:
  - Explicar por qué más contexto no es mejor contexto y medir qué ocupa una petición.
  - Elegir entre recorte, limpieza de resultados, compactación, notas, recuperación justo a tiempo y subagentes para un caso concreto.
  - Diseñar una compactación que no deje huérfano ningún par `tool_call`/`tool` ni pierda los datos que la tarea necesita.
  - Ordenar un prompt para que su prefijo sea estable e identificar qué cambios invalidan la caché.
  - Distinguir el registro completo de una conversación del contexto que ve el modelo.
---

:::reto ¿En qué turno deja de caber?
Tu loop del laboratorio 3 atiende una conversación larga de soporte. El mensaje de sistema mide 300 tokens y los esquemas de herramientas, 500. Cada turno añade unos 40 tokens de conversación y 700 de resultados de herramientas. La ventana del modelo es de 131.072 tokens, pero el plan gratuito de Groq permite unos 8.000 tokens por minuto.

¿En qué turno una sola petición supera esos 8.000 tokens? ¿Qué quitarías primero del contexto y qué no tocarías nunca?

:::respuesta
Cada petición reenvía todo: 800 fijos más 740 por turno. En el turno 10 ya son 8.200 tokens. La ventana estaba lejos de llenarse; el límite real llegó mucho antes.

Primero, los resultados antiguos de herramientas: son casi todo el peso (700 de cada 740) y se recuperan llamando otra vez la herramienta. Nunca, el mensaje de sistema ni los esquemas (el prefijo que se repite idéntico), ni lo reciente. Y hay una restricción de estructura: no puedes borrar un mensaje `tool` y dejar su `tool_call`, ni al revés.
:::
:::

## Calentamiento

:::quiz De los módulos 1 a 3
P: Un agente da 6 pasos para resolver una tarea. ¿Cuántas veces pagas los tokens del mensaje de sistema?
- [ ] Una, al inicio de la conversación :: La API no guarda estado: no hay «inicio» que recuerde.
- [x] Seis, una por cada llamada al modelo :: Cada paso reenvía el historial completo, sistema y esquemas incluidos.
- [ ] Ninguna: el sistema no cuenta como entrada :: Cuenta como cualquier otro mensaje.

P: `buscar_productos` devuelve 300 productos con su ficha completa. ¿Qué cambias en la herramienta?
- [x] Que devuelva pocos resultados con los campos mínimos, y otra herramienta dé el detalle :: Resultados cortos; el detalle se pide cuando hace falta.
- [ ] Nada: el modelo sabrá ignorar lo que sobra :: Lo pagas en cada paso siguiente y compite por su atención.
- [ ] Que devuelva los 300, pero en YAML :: Cambia el formato, no la cantidad.

P: Una respuesta del modelo trae dos `tool_calls`. ¿Qué debe existir en el historial antes de la siguiente llamada?
- [ ] Un mensaje `tool` con los dos resultados juntos :: Cada llamada se responde por separado, con su propio `tool_call_id`.
- [ ] El resultado de la que termine primero :: Queda una llamada sin responder.
- [x] Dos mensajes `tool`, uno por `tool_call_id` y en el mismo orden :: Es la regla de pares completos. Hoy la necesitas para no romperla al recortar.
:::

## La ventana es un presupuesto, no un depósito

La ventana de contexto es el máximo de tokens que el modelo procesa en una llamada: 131.072 en los modelos GPT-OSS de Groq (verificado en noviembre de 2026). Es tentador leerla como espacio libre que conviene llenar. Hay tres razones para no hacerlo.

**La calidad baja antes de que la ventana se llene.** Chroma evaluó 18 modelos y encontró que el rendimiento se degrada a medida que crece la entrada, incluso en tareas triviales. El fenómeno se conoce como *context rot*, y Anthropic saca la consecuencia: el contexto es un recurso finito con rendimientos decrecientes. Un dato correcto enterrado entre cuarenta resultados viejos tiene menos probabilidad de usarse.

**El costo crece con cada paso.** Un agente paga todo su contexto en cada llamada.

**Los límites operativos llegan primero.** En el reto, el tope de tokens por minuto se alcanzó con el 6 % de la ventana.

De ahí el principio del módulo, en palabras de Anthropic: encontrar el conjunto más pequeño de tokens de alta señal que maximice la probabilidad del resultado que quieres. Eso es ingeniería de contexto: decidir, en cada paso, qué entra en la llamada. No es un prompt que escribes una vez; es código que corre en cada vuelta del loop.

:::quiz
P: Tu agente de soporte responde peor en conversaciones largas, aunque nunca supera el 20 % de la ventana. ¿Cuál es la hipótesis más útil?
- [ ] El modelo necesita una ventana más grande :: Le sobra el 80 %. El problema no es de capacidad.
- [x] El contexto tiene demasiado material viejo de poca señal :: La degradación llega antes del límite. Mide qué lo ocupa.
- [ ] Falta subir `maxSteps` :: Más pasos añaden más contexto. No atacan la causa.
:::

## Qué ocupa el contexto

Cinco cosas compiten por el presupuesto. Se comportan distinto y por eso se gestionan distinto.

| Ocupante | Cómo crece | Qué haces con él |
|---|---|---|
| Instrucciones (mensaje de sistema) | Fijo | Mantenerlo corto y estable |
| Esquemas de herramientas | Fijo; viaja en cada petición aunque no esté en `messages` | Pocas herramientas, descripciones precisas |
| Historial de usuario y asistente | Lento | Resumirlo cuando envejece |
| Resultados de herramientas | Rápido; suele ser lo que más pesa | Resultados cortos; retirar los viejos |
| Documentos recuperados | A saltos | Traerlos cuando hacen falta, no antes |

Antes de optimizar, mide: el laboratorio empieza por una función que reparte los tokens de una petición entre estas categorías.

La otra idea de esta sección separa dos cosas que hasta ahora eran la misma lista. El **registro** es todo lo que pasó: solo crece y es la fuente de verdad. La arquitectura de agentes gestionados de Anthropic lo define como un log al que solo se le agregan entradas. El **contexto** es la vista que armas de ese registro para la siguiente llamada. En el laboratorio 3 eran idénticos. Desde hoy, el contexto se puede limpiar y resumir; el registro, no.

```mermaid
flowchart LR
  T["Registro: todo lo que pasó"] --> P["Antes de cada paso: medir y ajustar"]
  P --> C["Contexto: lo que ve el modelo"]
  C --> M["Modelo"]
  M --> N["Respuesta y resultados nuevos"]
  N --> T
  N --> C
```

:::predice ¿Dónde está el peso?
Cinco turnos de Mostrador, cada uno con una consulta a una política de la tienda, miden esto en tokens estimados (es la conversación de las pruebas del laboratorio): sistema 26, conversación 255, resultados de herramientas 1.208. Tienes que bajar más o menos a la mitad. ¿Qué atacas?

:::respuesta
Los resultados son el 81 %. Aunque borraras toda la conversación y el sistema, bajarías 281 tokens y perderías lo que el usuario pidió. Retirar los tres resultados más antiguos baja el total de 1.489 a 770 sin tocar una frase del usuario ni del asistente.
:::
:::

## Seis técnicas, de la más barata a la más cara

| Técnica | Qué hace | Qué cuesta o arriesga |
|---|---|---|
| Recorte | Descarta los mensajes más viejos | Gratis, pero olvida sin criterio y puede partir un par |
| Limpieza de resultados | Sustituye resultados viejos de herramientas por un aviso corto | Gratis; el dato se recupera llamando otra vez |
| Compactación | El modelo resume los turnos viejos | Una llamada extra; el resumen pierde detalle |
| Notas estructuradas | El agente escribe fuera de la ventana lo que debe sobrevivir | Herramientas de lectura y escritura (módulo 9) |
| Recuperación justo a tiempo | Guardas identificadores y cargas el dato con una herramienta cuando hace falta | Más pasos y más latencia (módulos 8 y 9) |
| Aislamiento en subagentes | Otro agente explora con su ventana y devuelve un resumen | Más tokens en total (módulo 6) |

Anthropic describe la limpieza de resultados como una de las formas más seguras y ligeras de compactar. Es reversible: el `tool_call` con sus argumentos sigue en el historial, así que el modelo sabe qué pidió y puede pedirlo otra vez. Sobre la compactación, aconseja afinar primero el *recall* (que el resumen no pierda nada importante) y después la brevedad. Y para elegir: compactación en conversaciones largas de ida y vuelta, notas en trabajo iterativo con hitos, y subagentes en investigación en paralelo, donde cada uno devuelve un resumen de 1.000 a 2.000 tokens.

Dos proyectos de la parte 6 muestran los extremos. La plantilla Knowledge Agent de Vercel no resume: cuando el último paso supera 40.000 tokens de entrada, poda llamadas y resultados antiguos y protege los tres últimos mensajes del usuario. Pi sí resume: conserva literales los 20.000 tokens más recientes y exige al resumen un formato fijo con objetivo, restricciones, progreso y decisiones.

Todo esto administra la memoria de corto plazo: lo que cabe en la ventana durante una conversación. La de largo plazo sobrevive entre conversaciones: vive afuera, en archivos o en una base de datos, y entra al contexto en dosis pequeñas (módulo 9).

:::quiz
P: Un agente lleva 30 pasos leyendo archivos de registro para encontrar un error y el contexto está lleno de archivos que ya revisó. ¿Qué aplicas primero?
- [x] Limpieza de resultados antiguos :: Los archivos ya leídos se pueden volver a leer, y limpiar no cuesta una llamada.
- [ ] Compactación con el modelo :: Es más cara y pierde detalle. Va después, si limpiar no alcanza.
- [ ] Recorte de los primeros mensajes :: Lo primero que perderías es la tarea que pidió el usuario.
:::

## Compactar sin romper nada

La compactación reemplaza un tramo del contexto por un texto que escribe el modelo. Cuatro reglas evitan las formas usuales de hacerlo mal.

1. **No partas un par.** Si el corte cae entre un `assistant` con `tool_calls` y sus mensajes `tool`, el historial deja de cumplir el contrato del módulo 2. Lo que se conserva no puede empezar por un mensaje `tool`.
2. **No toques el mensaje de sistema.** La siguiente sección explica por qué.
3. **Conserva lo reciente literal.** El modelo necesita las últimas observaciones tal como llegaron. Se resume lo viejo.
4. **No reemplaces nada por un resumen vacío.** Si el resumidor devuelve texto en blanco, quédate con el contexto largo. Contexto de más es un problema de costo; contexto perdido, de corrección.

El resumen necesita su propio prompt, que pida lo necesario para continuar: qué quiere el usuario y qué sigue pendiente, los datos exactos (números de pedido, montos, fechas) y las decisiones tomadas. Y es irreversible dentro del contexto: lo que omitió ya no está. Por eso el registro completo se guarda aparte. Pi lo hace así: la compactación añade una entrada a la sesión y las originales permanecen.

:::traza La misma conversación con un presupuesto de 700 tokens
codigo: contexto 1.489 tokens · presupuesto 700
? Hay dos intervenciones posibles. ¿Cuál va primero? :: La gratuita: retirar resultados antiguos de herramientas.
codigo: limpiar resultados antiguos, conservar los 2 últimos · 1.489 → 770 tokens
? Sigue por encima de 700. ¿Qué puede resumir el modelo? :: Lo que queda entre el sistema y lo reciente. Nunca el sistema, y el corte no puede separar una llamada de su resultado.
codigo: compactar · el modelo resume lo antiguo · el último turno queda literal
modelo: El cliente preguntó por el envío a Cali (14.000 pesos, 2 a 4 días hábiles), por devolver un molino usado (no aplica retracto), por la garantía del molino eléctrico (12 meses) y por el pago contra entrega (no hay).
codigo: contexto 402 tokens · el registro conserva los 21 mensajes originales
? En el turno siguiente el contexto mide 480 tokens. ¿Se compacta otra vez? :: No. Cabe, así que no se toca. Ajustar solo cuando hace falta es lo que mantiene estable el prefijo.
codigo: turno siguiente · contexto 480 tokens · sin cambios: la petición extiende la anterior
:::

## Prefijo estable y prompt caching

Los proveedores guardan en caché el procesamiento del inicio de un prompt y lo cobran más barato cuando la siguiente petición empieza exactamente igual. En Groq es automático en los modelos GPT-OSS (verificado en noviembre de 2026): los tokens de entrada leídos de caché tienen 50 % de descuento, el prefijo debe coincidir de forma exacta, la entrada expira tras 2 horas sin uso y el prefijo mínimo va de 128 a 1.024 tokens según el modelo. Los aciertos no están garantizados; los ves en `usage.prompt_tokens_details.cached_tokens`, que el kit expone como `usage.cached_tokens`.

Un loop que solo agrega mensajes al final es el caso ideal: cada petición es la anterior más un tramo nuevo. La regla es ordenar de lo más estable a lo más variable: esquemas de herramientas, instrucciones, historial y, al final, el mensaje nuevo.

Esto rompe el prefijo:

- **Algo variable al inicio.** Una hora o un identificador en la primera línea del mensaje de sistema invalidan todo lo que sigue.
- **Cambiar las herramientas a mitad de conversación.** En Groq invalida la caché; en la API de Claude, donde el prefijo se arma en el orden herramientas, sistema y mensajes, la invalida completa.
- **Reescribir mensajes viejos.** Es lo que hacen la limpieza y la compactación: del primer mensaje modificado en adelante, la caché se pierde.

Ahí está la tensión del módulo: curar el contexto rompe la caché y no curarlo lo deja crecer. Se resuelve interviniendo por bloques. No limpias un resultado en cada paso: esperas a superar el presupuesto, ajustas de una vez y vuelves a un tramo largo de peticiones que solo agregan. Y como nunca tocas el sistema ni los esquemas, esa parte del prefijo sobrevive a cualquier compactación. El equipo de Manus recomienda lo mismo: contexto que solo crece y serialización determinista.

:::quiz
P: Tu función de ajuste limpia un resultado antiguo en cada paso para mantener el contexto mínimo. ¿Cuál es el efecto?
- [ ] El menor costo posible :: Menos tokens, pero casi ninguno a precio de caché.
- [x] Cada paso modifica un mensaje viejo y pierde la caché desde ahí :: Intervenir por bloques, solo al superar el presupuesto, conserva tramos largos intactos.
- [ ] Ninguno: la caché solo mira el mensaje de sistema :: Compara el prefijo completo, historial incluido.
:::

## Demostración

El mismo loop de referencia del módulo 3, ahora mirando solo los tokens de entrada de cada paso:

```ts title="demo-contexto.ts"
import { runAgent } from '@kit/agent';
import { ScriptedModel, callTool, say } from '@kit/scripted';
import { storeTools } from '@kit/store-tools';
import { toSchemas } from '@kit/tools';
import { createStore } from '@kit/fixtures/store';
import { estimateTokens } from '@kit/tokens';

const tools = storeTools(createStore());
const modelo = new ScriptedModel([
  callTool('buscar_productos', { consulta: 'café' }),
  callTool('buscar_productos', { consulta: 'molino' }),
  callTool('buscar_productos', { consulta: 'filtros' }),
  say('Te recomiendo el café de Huila, el molino manual Cumbre y los filtros cónicos 02.'),
]);

const entrada: number[] = [];
const r = await runAgent({
  client: modelo,
  system: 'Eres Mostrador, el asistente de Café Altura.',
  input: 'Quiero empezar a preparar café filtrado en casa. ¿Qué necesito?',
  tools,
  onStep: (paso) => void entrada.push(paso.usage.prompt_tokens),
});

console.log(entrada.join(' + '), '=', r.usage.prompt_tokens);
console.log(estimateTokens(r.messages) + estimateTokens(JSON.stringify(toSchemas(tools))));
```

:::predice ¿Qué forma tienen los números?
La segunda línea imprime 934: el contexto al terminar, con todo y esquemas. ¿Los cuatro sumandos de la primera línea son iguales, crecen o decrecen? ¿Su suma se parece más a 934 o al triple?

:::respuesta
```text
588 + 717 + 779 + 909 = 2993
934
```

Crecen: cada paso reenvía todo lo anterior más lo nuevo. Pagaste 2.993 tokens de entrada por una conversación cuyo contexto final mide 934. De ellos, 2.272 son los mismos 568 tokens de esquemas y sistema enviados cuatro veces: el prefijo estable, lo que una caché de prompt cobra más barato.
:::
:::

## En closy-bot

:::closy La memoria que se construye y nunca llega
`LlmService.buildContextWithMemory` (`apps/api/src/llm/llm.service.ts`, líneas 199 a 241) lee de la base de datos los últimos 10 mensajes, el resumen de la conversación y los hechos guardados, y los pone en `context.conversationMemory`. Pero la llamada al proveedor pasa `conversationHistory: []`, el constructor del prompt solo lee el carrito y los productos, y `GroqLlmProvider` arma `messages` con el prompt de sistema y el mensaje actual, sin mirar `context`. El modelo responde cada turno sin historial.

Son dos consultas por turno para un contexto que se descarta. La prueba que lo cubre comprueba que el objeto se construye, no que llegue al prompt. La lección es la del laboratorio: afirma sobre lo que recibió el modelo (`modelo.calls` en `ScriptedModel`), no sobre lo que tu código preparó.
:::

:::closy Un resumidor sin prompt propio y sin lector
El trabajo nocturno de `apps/api/src/workers/summarization/conversation-summarization.service.ts` resume los últimos 20 mensajes de cada conversación con el mismo prompt de sistema del vendedor de WhatsApp, a temperatura 0,7, y extrae el resultado con expresiones regulares. Ese resumen es parte de la memoria que no llega al modelo. Compara con las reglas de arriba: prompt propio y un consumidor del resultado.
:::

## Errores frecuentes

- **Recortar por número de mensajes.** Síntoma: el modelo recibe un resultado de herramienta sin la llamada que lo pidió, o al revés. Causa: el corte cayó dentro de un par.
- **Ajustar el contexto en cada paso.** Síntoma: `cached_tokens` en cero y resúmenes de resúmenes. Causa: no hay umbral y se interviene aunque el contexto quepa. El mismo síntoma aparece con una hora al inicio del mensaje de sistema.
- **Resumir con el prompt del agente.** Síntoma: el resumen saluda, ofrece ayuda y omite el número de pedido. Causa: el resumidor no tiene instrucciones propias.
- **Tratar el resumen como el registro.** Síntoma: no puedes auditar qué pasó ni rehacer un resumen malo. Causa: sobrescribiste la única copia del historial.

## Cierre

:::quiz
P: Vas a compactar este tramo: `user`, `assistant` con un `tool_call`, `tool`, `assistant`, `user`, `assistant` con un `tool_call`, `tool`. Quieres conservar literales más o menos los tres últimos mensajes. ¿Dónde cortas?
- [ ] Justo antes del último `tool` :: Lo que conservas empezaría por un resultado sin su llamada.
- [x] Antes del último `user`: conservas `user`, `assistant` y `tool` :: El par viaja completo y lo reciente no empieza por un `tool`.
- [ ] Antes del primer mensaje, incluyendo el sistema en el resumen :: El sistema no se resume: es el prefijo estable.

P: El resumidor devuelve una cadena vacía. ¿Qué hace tu función?
- [x] Devuelve el contexto sin cambios :: Un resumen vacío borraría el historial. Mejor contexto de más que contexto perdido.
- [ ] Reemplaza lo viejo por el texto vacío: al menos cabe :: El agente sigue sin saber qué pidió el usuario.
- [ ] Recorta los mensajes viejos sin resumen :: Es el mismo olvido, y puede partir pares.

P: El contexto mide 700 tokens y el presupuesto es 900. ¿Qué devuelve una buena función de ajuste?
- [ ] Una copia con los resultados viejos ya limpios :: Modificar mensajes viejos sin necesidad rompe la caché.
- [ ] Un resumen, para dejar margen :: Pagas una llamada y pierdes detalle sin motivo.
- [x] Exactamente los mismos mensajes :: Si cabe, no se toca: la siguiente petición extiende la anterior.

P: ¿Cuál de estos cambios conserva más caché en una conversación larga?
- [ ] Agregar una herramienta nueva cuando el usuario cambia de tema :: Cambiar los esquemas invalida la caché.
- [ ] Actualizar la hora en el mensaje de sistema en cada turno :: Cambia el inicio del prefijo.
- [x] Agregar la fecha de hoy en el mensaje del usuario más reciente :: Lo variable va al final; todo lo anterior queda igual.
:::

:::explica Registro y contexto
Un colega propone guardar solo el contexto compactado, «porque es lo que el modelo usa». Explícale qué pierde.

:::respuesta
Pierde la fuente de verdad. El contexto es una vista con pérdida: un resumen omite cosas y un resultado retirado ya no está. Sin el registro no puede auditar qué hizo el agente, rehacer un resumen malo con un prompt mejor ni sacar casos de evaluación de conversaciones reales. El registro se guarda completo; el contexto se deriva de él y se puede tirar.
:::
:::

:::tarjetas
P: ¿Qué es context rot?
R: La degradación de la calidad del modelo a medida que crece la entrada, aun lejos del límite de la ventana.

P: ¿Qué cinco cosas ocupan el contexto de un agente?
R: Instrucciones, esquemas de herramientas, historial, resultados de herramientas y documentos recuperados.

P: ¿Por qué la limpieza de resultados antiguos va antes que la compactación?
R: No cuesta una llamada al modelo y es reversible: la llamada sigue en el historial y se puede repetir.

P: ¿Qué dos cosas no hace nunca una compactación?
R: Separar un `tool_call` de su resultado y tocar el mensaje de sistema.

P: ¿Qué diferencia hay entre registro y contexto?
R: El registro es todo lo que pasó y solo crece. El contexto es la vista, limpia o resumida, que se envía al modelo.

P: ¿Qué rompe la caché de prompt?
R: Cualquier cambio en el prefijo: datos variables al inicio, cambiar las herramientas o reescribir mensajes viejos.
:::

## Siguiente paso

Implementa todo esto en [el laboratorio 4](lab04-contexto.md).

:::fuentes
- [Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents), Anthropic, 29 de septiembre de 2025.
- [Context rot](https://research.trychroma.com/context-rot), Chroma.
- [Scaling Managed Agents](https://www.anthropic.com/engineering/managed-agents), Anthropic, 8 de abril de 2026.
- [Prompt caching](https://console.groq.com/docs/prompt-caching), [Supported models](https://console.groq.com/docs/models) y [Rate limits](https://console.groq.com/docs/rate-limits), documentación de Groq, consultada en noviembre de 2026.
- [Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching), documentación de la API de Claude.
- [Context engineering for AI agents: lessons from building Manus](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus), Yichao Ji, julio de 2025.
- [Compactación en Pi: `compaction.ts`](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/coding-agent/src/core/compaction/compaction.ts) y [`how-pi-works.md`](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/coding-agent/docs/how-pi-works.md), repositorio de Pi.
- [Knowledge Agent Template: `core/context.ts`](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/packages/agent/src/core/context.ts), Vercel Labs.
- [closy-bot](https://github.com/ferbbo/closy-bot), commit `52004f4` del 26 de febrero de 2026, leído para este curso.
:::
