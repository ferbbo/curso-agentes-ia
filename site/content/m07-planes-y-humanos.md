---
resumen: Cómo darle a un agente un plan que mantiene, un verificador que no es él mismo y puntos donde espera la decisión de una persona.
horas: 1.5
dificultad: moderada
prereqs: [m03, m05, m06]
objetivos:
  - Decidir cuándo un agente necesita un plan explícito y representarlo como una herramienta
  - Explicar por qué el verificador va separado del generador y por qué conviene que sea código
  - Elegir entre aprobación previa, edición, escalamiento y pausa durable según el riesgo de la acción
  - Diseñar una política de riesgo en código que no produzca fatiga de aprobación
  - Representar una ejecución pausada como estado serializable que otro proceso puede reanudar
---

:::reto El reembolso que nadie revisó
Mostrador tiene `cancelar_pedido` y `crear_reembolso`: mueven dinero o inventario y no se deshacen. La política de Café Altura dice que todo reembolso superior a 200.000 pesos lo aprueba una persona.

Camila escribe: «Ya no quiero el molino del pedido 4822, devuélvanme los 640.000». Quien aprueba tarda entre diez minutos y tres horas, y tu servicio se despliega varias veces al día. Diseña:

1. Quién decide que la acción necesita a una persona, y con qué regla.
2. Qué hace el proceso mientras espera.
3. Qué ve y qué puede responder quien aprueba.
4. Qué pasa con el agente si la respuesta es «no».

:::respuesta
1. **Tu código.** Una función determinista recibe la herramienta y sus argumentos y devuelve «automática» o «requiere persona». Una frase en el prompt («pide permiso antes de reembolsar») es una sugerencia, no un control.
2. **No espera.** Guarda el estado de la ejecución como JSON en una tabla y termina. Otro proceso lo lee después y continúa. Un `await` en memoria se pierde en el siguiente despliegue.
3. **La acción real:** herramienta, argumentos exactos y motivo de la consulta. Puede aprobar, rechazar con un motivo o corregir los argumentos.
4. **El rechazo vuelve al modelo** como resultado de la herramienta, y el agente sigue: le explica al cliente y ofrece otra salida.
:::
:::

## Calentamiento

:::quiz Repaso de los módulos 3, 5 y 6
P: El modelo devuelve dos `tool_calls`. Tu loop ejecuta la primera, agrega su mensaje `tool` y vuelve a llamar al modelo. ¿Qué problema hay?
- [ ] Ninguno: el modelo pedirá otra vez la segunda si la necesita :: La conversación quedó mal formada; no depende de la memoria del modelo.
- [x] La segunda llamada quedó sin su mensaje `tool`, y cada una necesita el suyo, emparejado por `tool_call_id`, antes del siguiente turno :: Por eso pausar a mitad de un turno, como harás aquí, exige saber qué llamadas ya tienen respuesta.
- [ ] El modelo ejecuta la primera herramienta dos veces :: El modelo no ejecuta: pide. Ejecuta tu código.

P: En el evaluador-optimizador del módulo 5, ¿para qué sirve el tope de vueltas?
- [ ] Para que el evaluador sea más estricto en cada vuelta :: El tope no cambia su criterio.
- [x] Para que el ciclo termine aunque el evaluador nunca quede satisfecho :: Igual que `maxSteps`: toda repetición gobernada por un modelo necesita un límite en código.
- [ ] Para ahorrar la evaluación cuando el borrador ya es bueno :: Eso lo decide el veredicto, no el tope.

P: ¿Qué reparto respeta «muchos leen, uno escribe» en un agente de reclamos?
- [x] Tres subagentes revisan pedido, política e historial; el agente principal decide y ejecuta el reembolso :: La acción con efectos queda en un solo lugar, que es donde irá la aprobación.
- [ ] Un subagente crea el reembolso mientras otro cancela el pedido :: Dos escritores con contextos separados se contradicen.
- [ ] Cada subagente recibe todo el historial :: Anula el motivo de usar subagentes: aislar contexto.
:::

## El plan como artefacto

En una tarea de dos pasos el plan cabe en la cabeza del modelo. En una de ocho, el objetivo queda enterrado bajo resultados de herramientas y el agente cierra a medias o repite pasos.

La primera idea que se probó fue separar las fases: un modelo planifica todo y otro ejecuta. Su defecto es que el plan se escribe antes de ver nada y el primer resultado inesperado lo deja obsoleto. Lo que sobrevivió en producción es el plan como **artefacto**: una estructura de datos que el propio agente escribe y actualiza dentro del loop del módulo 3. Es una herramienta más, sin efectos fuera del agente:

```ts
const Paso = z.object({
  id: z.number().int(),
  tarea: z.string().min(5),
  estado: z.enum(['pendiente', 'en_curso', 'hecho', 'bloqueado']),
});

const actualizarPlan = defineTool({
  name: 'actualizar_plan',
  description:
    'Guarda la lista completa de pasos de la tarea. Llámala al empezar una tarea de más de dos pasos y cada vez que un paso cambie de estado.',
  input: z.object({ pasos: z.array(Paso).min(1).max(8) }),
  execute: ({ pasos }) => {
    plan.pasos = pasos;
    return `Plan guardado: ${pasos.filter((p) => p.estado === 'hecho').length} de ${pasos.length} pasos hechos.`;
  },
});
```

Funciona por tres razones:

- **Mantiene el objetivo a la vista.** Cada actualización reescribe la lista entre los mensajes más recientes, en vez de dejarla veinte resultados atrás en una ventana cada vez más llena (módulo 4).
- **Es un dato.** Tu código puede mostrar el avance, detectar un «terminé» con pasos pendientes o retomar la tarea en otra ventana de contexto.
- **El esquema limita lo que el modelo puede romper.** En un arnés para tareas largas, Anthropic guarda la lista de funcionalidades en JSON, todas marcadas al inicio como no cumplidas, y el agente solo puede cambiar el campo `passes`. Eligieron JSON porque el modelo lo altera indebidamente menos que Markdown.

En otro arnés suyo, de planificador, generador y evaluador, el planificador se conservó al simplificar el diseño: sin él, el generador recortaba el alcance.

No le pongas plan a todo: en una consulta de pedido es una llamada de más. Agrégalo cuando tus trazas muestren tareas largas que se cierran incompletas.

:::quiz
P: En una traza, el agente marcó «crear reembolso: hecho» y respondió al cliente, pero el reembolso no existe. ¿Qué te dice eso del plan?
- [ ] Que su esquema está mal definido :: El esquema se cumplió. El problema es qué significa «hecho».
- [x] Que registra lo que el agente afirma, no lo que ocurrió :: El plan es una declaración del generador. Alguien distinto tiene que comprobarla.
- [ ] Que falta decirle en el prompt que no marque pasos sin terminar :: Esa instrucción ya estaba implícita y no evitó el error.
:::

## El verificador no puede ser el generador

Un agente que revisa su propio trabajo tiende a aprobarlo. En el artículo de ese arnés, Anthropic cuenta que los agentes se inclinan de forma consistente hacia lo positivo al calificar lo que hicieron, y que ajustar un evaluador independiente para que sea escéptico resultó mucho más manejable que volver autocrítico al generador. Aun así, ese evaluador sigue siendo un modelo inclinado a ser generoso.

Dos reglas salen de ahí:

- **Separa quién hace de quién comprueba.** El verificador recibe el resultado y los criterios, no la conversación del generador; con su contexto heredaría sus supuestos.
- **Prefiere una comprobación que no sea un modelo.** El artículo de Anthropic sobre el Claude Agent SDK ordena las formas de verificar de más a menos robusta: reglas definidas sobre la salida, retroalimentación visual y, de último, otro modelo como juez, que describe como poco robusto y costoso en latencia.

En Mostrador casi todo se puede comprobar con código: que el reembolso anunciado exista en la tienda, que la fecha prometida sea la del pedido, que el precio citado sea el del catálogo.

```ts
/** Compara lo que el agente dice que hizo con lo que la tienda registró. */
function verificar(plan: { pasos: Paso[] }, efectos: Array<{ tipo: string }>): string[] {
  const fallos: string[] = [];
  for (const p of plan.pasos) if (p.estado !== 'hecho' && p.estado !== 'bloqueado') fallos.push(`El paso ${p.id} quedó "${p.estado}".`);
  const dijoReembolso = plan.pasos.some((p) => p.estado === 'hecho' && /reembols/i.test(p.tarea));
  if (dijoReembolso && !efectos.some((e) => e.tipo === 'reembolso')) fallos.push('El plan da el reembolso por hecho, pero la tienda no registró ninguno.');
  return fallos;
}
```

Si hay fallos tienes tres salidas: devolvérselos al agente para otra vuelta (con tope), reemplazar la respuesta por una segura o escalar a una persona. Enviar la respuesta tal cual no es una de ellas.

:::predice ¿Qué devuelve el verificador?
Un modelo guionizado recorre estos pasos con las herramientas de la tienda y `actualizar_plan`:

1. Plan: «Consultar el pedido 4819» en curso, «Crear el reembolso de los filtros» pendiente.
2. `consultar_pedido({"pedido_id":"4819"})`.
3. Plan: los dos pasos en `hecho`.
4. Responde: «Listo: te reembolsamos los 28.000 pesos de la caja de filtros».

¿Qué devuelve `verificar(plan, store.efectos)`?

:::respuesta
```text
[ 'El plan da el reembolso por hecho, pero la tienda no registró ninguno.' ]
```

El agente nunca llamó a `crear_reembolso`. El plan estaba completo y el texto era convincente; solo la comparación con `store.efectos`, que el modelo no puede alterar con palabras, lo detecta. En el módulo 11 esta comprobación se vuelve un evaluador de estado final.
:::
:::

## Una persona en el circuito, solo donde importa

Planes y verificadores reducen errores, pero no cambian quién responde por una acción irreversible. Hay cuatro patrones, y se combinan:

| Patrón | Cuándo interviene la persona | En Mostrador |
|---|---|---|
| Aprobación previa | Antes de una acción de riesgo | Cancelar un pedido |
| Aprobación con edición | Igual, y puede corregir argumentos | Reembolso parcial en vez de total |
| Escalamiento | El agente no avanza o agotó un límite | Varios rechazos, tope de pasos |
| Pausa durable | Cualquiera, con espera de horas | La aprobadora contesta después del almuerzo |

Los dos primeros empiezan porque el agente quiere hacer algo. El escalamiento lo decide tu código con umbrales: en el modo automático de Claude Code, una acción denegada vuelve al agente como resultado de herramienta, y con 3 denegaciones consecutivas o 20 en total se detiene al modelo y se escala a la persona.

La pausa se puede representar de dos maneras. Como herramienta que el modelo decide usar (`preguntar_a_humano`), útil para aclaraciones. O como compuerta en el loop, que intercepta la llamada antes de ejecutarla. Para acciones de riesgo va la compuerta: el control no puede depender de que el modelo se acuerde de pedirlo.

```mermaid
flowchart TD
  A["El modelo pide una herramienta"] --> B{"¿Argumentos válidos?"}
  B -- no --> C["Error como resultado"]
  B -- sí --> D{"Política de riesgo"}
  D -- automática --> E["Ejecutar"]
  D -- "requiere persona" --> F["Guardar estado y terminar"]
  F --> G{"Decisión"}
  G -- aprobar --> E
  G -- editar --> H["Ejecutar con otros argumentos"]
  G -- rechazar --> I["Motivo como resultado"]
  C --> J["Siguiente turno del modelo"]
  E --> J
  H --> J
  I --> J
```

Todas las ramas terminan igual: con un mensaje `tool` que responde la llamada. Aprobar, editar y rechazar solo cambian su contenido.

La tentación es pedir aprobación para todo. No funciona: los usuarios de Claude Code aceptan el 93 % de las solicitudes manuales de permiso, y una compuerta que casi siempre se aprueba deja de leerse. Es la **fatiga de aprobación**. La salida es clasificar el riesgo de cada acción con dos preguntas: ¿se puede deshacer? y ¿cuánto daño hace si está mal? Por eso la política mira los argumentos y no solo el nombre de la herramienta: un reembolso de 28.000 pesos no pesa lo mismo que uno de 640.000. Ese mismo sistema deja pasar sin preguntar las lecturas y las ediciones dentro del proyecto, y envía el resto a un clasificador, con un balance publicado de 0,4 % de falsos positivos y 17 % de falsos negativos sobre acciones excesivas reales. Automatizar la aprobación reduce la fatiga; no elimina el riesgo.

En tu agente la política es una función pura: tiene pruebas, historial en Git y un diff legible cuando el negocio cambia el tope. Y falla hacia el lado seguro: una herramienta de riesgo sin regla pide aprobación.

:::traza Una cancelación que espera a una persona
usuario: Soy Camila. Ya no necesito el molino del pedido 4822, cancélalo.
llamada: consultar_pedido({"pedido_id":"4822"})
resultado: {"id":"4822","estado":"preparando","total":640000}
? El modelo pide `cancelar_pedido`. ¿Qué hace el loop? :: No la ejecuta. La política manda toda cancelación a una persona: guarda el estado y termina sin volver al modelo.
llamada: cancelar_pedido({"pedido_id":"4822"})
codigo: Política: requiere aprobación. Estado guardado como apr_001. Efectos: ninguno.
? Dos horas después Laura rechaza. ¿Cómo se entera el modelo? :: Por el mensaje `tool` de esa llamada: el rechazo y su motivo son el resultado.
humano: Rechazar. Motivo: el molino ya está en la zona de despacho.
resultado: Acción rechazada por laura. Motivo: el molino ya está en la zona de despacho. No se ejecutó. No la intentes de nuevo.
modelo: Camila, no alcanzamos a cancelarlo porque ya está saliendo de bodega. Cuando lo recibas puedes devolverlo dentro de los 10 días siguientes.
:::

## La pausa es un dato

Si el loop espera a la persona con un `await`, la espera vive en la memoria de un proceso que se va a reiniciar. La solución es la de cualquier trabajo largo: el progreso se guarda como dato y el código que lo procesa no tiene estado propio. El proyecto 12-factor agents lo plantea en dos factores: lanzar, pausar y reanudar con APIs simples, y hacer del agente un reductor sin estado, una función `(estado, evento) → estado`.

```ts
interface PausedState {
  status: 'paused';
  messages: Message[];                          // la conversación, con la llamada pendiente sin responder
  pending: { call: ToolCall; reason: string };  // qué se quiere ejecutar y por qué se pregunta
  steps: number;                                // llamadas al modelo ya hechas: el tope sigue contando
  usage: Usage;
}

declare function resume(state: PausedState, decision: Decision, deps: Deps): Promise<RunState>;
```

Lo que no está en el estado importa tanto como lo que está. El cliente del modelo, las herramientas y la política son funciones y conexiones: se inyectan de nuevo al reanudar (`deps`). Si entre la pausa y la decisión desplegaste una política corregida, la reanudación usa la nueva.

Una espera larga cambia tres cosas:

- **El mundo se mueve.** El pedido pudo salir de bodega entretanto. La aprobación autoriza el intento, no el resultado: la herramienta valida otra vez al ejecutar, y si falla, ese error es lo que ve el modelo.
- **Una pausa se decide una sola vez.** Un doble clic o dos personas aprobando a la vez no pueden producir dos reembolsos. Quien reanuda **reclama** la pausa de forma atómica (`DELETE … RETURNING`, o un `UPDATE` condicionado al estado).
- **El proceso puede morir entre ejecutar y guardar.** Reclamar da «como máximo una vez». Para «exactamente una vez» necesitas herramientas idempotentes: módulo 14.

No es un detalle de implementación: Thoughtworks puso «ignorar la durabilidad en workflows de agentes» en el anillo de precaución de su radar de abril de 2026.

:::quiz
P: Guardas el estado pausado con `JSON.stringify`. ¿Qué campo te dará problemas al reanudar?
- [ ] `steps: 3` :: Un entero viaja sin cambios.
- [ ] `messages`, por ser objetos anidados :: Objetos, arreglos, strings, números, booleanos y `null` sobreviven.
- [x] `maxTotalTokens: Infinity` y `createdAt: new Date()` :: `Infinity` se vuelve `null` y la fecha un string. `Map`, `Set`, `undefined` y las funciones tampoco llegan iguales.
:::

## Demostración: una marca no es un control

El kit marca las herramientas peligrosas con `risky: true`. Predice antes de ejecutar.

:::predice ¿Qué queda en `store.efectos`?
```ts
import { runAgent } from '@kit/agent';
import { ScriptedModel, callTool, say } from '@kit/scripted';
import { createStore } from '@kit/fixtures/store';
import { storeTools } from '@kit/store-tools';

const store = createStore();
const tools = storeTools(store);
console.log(tools.filter((t) => t.risky).map((t) => t.name));

const modelo = new ScriptedModel([
  callTool('crear_reembolso', { pedido_id: '4816', monto: 189_000, motivo: 'Al cliente no le gustó el molino' }),
  say('Listo, ya te devolvimos los 189.000 pesos.'),
]);
const r = await runAgent({ client: modelo, input: 'No me gustó el molino del pedido 4816. Devuélvanme la plata.', tools });
console.log(r.stopReason, store.efectos);
```

El pedido 4816 se entregó el 13 de noviembre, hoy es 1 de diciembre y el retracto es de 10 días.

:::respuesta
```text
[ 'cancelar_pedido', 'crear_reembolso' ]
done [ { tipo: 'reembolso', pedidoId: '4816', monto: 189000 } ]
```

El reembolso se ejecutó. `risky` es un campo que `runAgent` no lee. Y está fuera de plazo, pero la herramienta solo comprueba que el pedido esté entregado y que el monto no supere el total. Dos lecciones:

- Una marca o una frase en el prompt no son controles. El control es el código que se niega a ejecutar.
- La aprobación no reemplaza las reglas de negocio de la herramienta: 189.000 está bajo el tope y pasaría sin que nadie lo viera. La regla de los 10 días debe vivir en `crear_reembolso`.
:::
:::

:::parsons Ordena el cuerpo del loop con aprobaciones
const res = await client.chat({ messages, tools: schemas })
messages.push(res.message)
for (const call of res.message.tool_calls ?? []) {
  if (policy(call).requiresApproval) return pause(messages, call)
  messages.push(await executeToolCall(call, tools))
}
:::

## En closy-bot

:::closy Escalamiento con estado durable y contador en memoria
closy-bot no pide aprobaciones, pero sí escala. El handoff a una persona se dispara cuando el router clasifica el mensaje como `HANDOFF`, con un comando del comercio o tras tres intents `UNKNOWN` seguidos (`apps/api/src/orchestrator/conversation.orchestrator.ts`, líneas 351 a 386). La pausa es durable: `HandoffService.createHandoff` crea una fila `Handoff`, o devuelve la que ya esté abierta, y activa `Conversation.handoffActive` (`apps/api/src/services/handoff.service.ts`). Mientras esté activa, el orquestador reenvía cada mensaje al comercio y no ejecuta flujos ni LLM (líneas 181 a 199).

El contador que dispara el escalamiento, en cambio, es un `Map` en memoria (`unknownLoopCounters`, línea 71): se pierde en cada despliegue.
:::

:::closy La acción consecuente que nadie aprueba
El cliente escribe `pagado`, da el código del pedido y responde `confirmar`. `PaymentFallbackFlow` llama a `PaymentService.confirmPayment` (`apps/api/src/orchestrator/flows/payment-fallback.flow.ts`, líneas 183 a 230), que en una transacción crea un `Payment` en estado `confirmed` y pasa el pedido a `paid` (`apps/api/src/services/payment.service.ts`, líneas 80 a 98). El mensaje dice «el vendedor verificará tu transferencia», pero el estado ya cambió.

No hay modelo de por medio: la falta de compuerta es un problema de diseño. El arreglo es el patrón de este módulo: la confirmación del cliente crea una solicitud pendiente y solo el comercio cambia el estado.
:::

## Errores frecuentes

- **Dejar la compuerta en el prompt.** *Síntoma:* el agente «casi siempre» pide permiso. *Causa:* el modelo decide si el control aplica. La compuerta va en el loop, antes de `execute`.
- **Esperar en memoria.** *Síntoma:* las aprobaciones pendientes desaparecen con cada despliegue. *Causa:* la pausa es una promesa sin resolver y no una fila en la base de datos.
- **Mostrar el resumen del modelo a quien aprueba.** *Síntoma:* se aprueba una cosa y se ejecuta otra. *Causa:* la solicitud muestra texto generado en vez de la herramienta y los argumentos exactos.
- **Cortar la conversación al rechazar.** *Síntoma:* el turno siguiente falla o el cliente queda sin respuesta. *Causa:* la llamada pendiente quedó sin su mensaje `tool`.

## Cierre

:::quiz Comprueba lo aprendido
P: Tu agente de devoluciones a veces responde «listo» con pasos sin hacer. ¿Qué agregas primero?
- [ ] Un segundo modelo que relea la respuesta :: Es lo menos robusto y lo más lento. Primero lo que se comprueba con código.
- [x] Una herramienta de plan con esquema y una comprobación por código antes de responder :: El plan hace visible el avance y el verificador lo contrasta sin depender de otro modelo.
- [ ] Una instrucción: «no digas listo si no terminaste» :: No da garantías ni deja evidencia.

P: El modelo pide `crear_reembolso` por 250.000 pesos. ¿Dónde actúa la compuerta?
- [ ] Después de ejecutar, revirtiendo si la persona dice que no :: Un reembolso no se revierte.
- [ ] Antes de llamar al modelo, quitando la herramienta :: Los reembolsos pequeños dejarían de ser automáticos.
- [x] Entre la petición del modelo y la ejecución, con los argumentos ya validados :: Ahí conoces la acción concreta y todavía no ha pasado nada.

P: Laura aprueba una cancelación dos horas después y el pedido ya salió de bodega. ¿Qué debe pasar?
- [ ] Se cancela igual: la aprobación ya se dio :: Aprobar autoriza el intento, no salta las reglas de negocio.
- [x] La herramienta valida al ejecutar, falla, y el modelo recibe ese error como resultado :: El agente le explica al cliente que ya no se puede cancelar.
- [ ] Nada: la pausa debió expirar a los 30 minutos :: Un vencimiento no resuelve la carrera; el pedido pudo salir al minuto 5.

P: Dos personas pulsan «aprobar» en la misma solicitud. ¿Qué evita dos reembolsos?
- [ ] Pedirle al modelo que no repita acciones :: El modelo no interviene hasta después de ejecutar.
- [x] Reclamar la pausa de forma atómica: solo la primera decisión la encuentra pendiente :: La segunda recibe «ya se decidió».
- [ ] Un `maxSteps` más bajo :: Limita llamadas al modelo, no decisiones concurrentes.
:::

:::explica ¿Por qué el rechazo vuelve como resultado de la herramienta?
Explica por qué al rechazar no basta con terminar la ejecución, y qué debe decir el mensaje que recibe el modelo.

:::respuesta
Por formato: el `tool_call` ya está en la conversación y necesita su mensaje `tool` antes del siguiente turno. Y por producto: el cliente espera una respuesta, y el modelo solo puede darla si sabe qué pasó.

El mensaje dice que la acción no se ejecutó, quién la rechazó y por qué, y qué se espera ahora: no reintentar y ofrecer una alternativa. Como un modelo puede insistir de todos modos, conviene un umbral de denegaciones que escale a una persona.
:::
:::

:::tarjetas
P: ¿Qué es un plan «como artefacto»?
R: Una lista de pasos con estado que el propio agente mantiene mediante una herramienta, dentro del loop normal. Es un dato que tu código puede leer y comprobar.

P: ¿Por qué el verificador va separado del generador y conviene que sea código?
R: Un agente tiende a aprobar su propio trabajo. Una comprobación por código contra el estado real no hereda sus supuestos ni se deja convencer por el texto.

P: ¿Cuáles son los cuatro patrones de humano en el circuito?
R: Aprobación previa, aprobación con edición de argumentos, escalamiento por umbrales y pausa durable con reanudación.

P: ¿Qué es la fatiga de aprobación y cómo se evita?
R: Si se pide permiso para todo, casi todo se aprueba sin leer. Se evita con una política en código que clasifica cada acción por reversibilidad y daño.

P: ¿Qué contiene el estado de una ejecución pausada y qué no?
R: Mensajes, llamada pendiente con su motivo, pasos y uso. No contiene cliente, herramientas ni política: se inyectan al reanudar.

P: ¿Cómo se entera el modelo de que una persona rechazó o editó una acción?
R: Por el mensaje `tool` de esa llamada: lleva el rechazo con su motivo, o el resultado con los argumentos que de verdad se ejecutaron.
:::

## Siguiente paso

Construye el loop con política, pausa y reanudación en el [laboratorio 7](lab07-aprobaciones.md).

:::fuentes
- [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents), Anthropic, 19 de diciembre de 2024.
- [Harness design for long-running application development](https://www.anthropic.com/engineering/harness-design-long-running-apps), Anthropic, 24 de marzo de 2026.
- [Effective harnesses for long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents), Anthropic, 26 de noviembre de 2025.
- [Building agents with the Claude Agent SDK](https://claude.com/blog/building-agents-with-the-claude-agent-sdk), Anthropic, 29 de septiembre de 2025.
- [How we built Claude Code auto mode](https://www.anthropic.com/engineering/claude-code-auto-mode), Anthropic, 25 de marzo de 2026.
- [12-factor agents](https://github.com/humanlayer/12-factor-agents), HumanLayer, factores 6 y 12.
- [Ignoring durability in agent workflows](https://www.thoughtworks.com/radar/techniques/ignoring-durability-in-agent-workflows), Thoughtworks Technology Radar, abril de 2026.
- Análisis de `ferbbo/closy-bot` hecho para este curso (rutas y líneas citadas en el texto).
:::
