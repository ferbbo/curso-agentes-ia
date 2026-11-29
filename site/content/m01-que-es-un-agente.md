---
resumen: Las piezas de un agente, en qué se diferencia de un workflow, cuándo no conviene y cómo funciona la API de chat sobre la que se construye todo.
horas: 1.5
dificultad: fácil
prereqs: [m00]
objetivos:
  - Ubicar en un sistema real las ocho piezas de un agente y decir cuáles son código tuyo
  - Decidir si un problema pide una llamada, un workflow o un agente, y justificarlo con costo, latencia y error acumulado
  - Explicar por qué la API de chat no guarda estado y qué le hace eso al costo de cada turno
  - Calcular el costo de una llamada a partir de `usage` y la tabla de precios
---

:::reto Tres mensajes, tres decisiones
Café Altura quiere «un agente» para su WhatsApp. Estos tres mensajes llegaron hoy:

1. «¿Hacen envíos a Pasto?»
2. «¿Dónde va mi pedido 4821?»
3. «El molino que me llegó tiene la manija rota. ¿Qué hago?»

Para cada uno decide qué construirías: **una sola llamada** al modelo, un **workflow** con pasos fijos escritos por ti, o un **agente** que decide sus propios pasos. Anota qué te hizo decidir.

:::respuesta
1. **Una llamada.** Con la política de envíos en el prompt, el modelo redacta la respuesta. No hay segundo paso.
2. **Workflow.** Los pasos se conocen de antemano: extraer el número, consultar el pedido, redactar. Tu código pone el orden.
3. **Candidato a agente.** Lo que sigue depende de lo que se encuentre: ¿el pedido está entregado?, ¿la garantía cubre el daño?, ¿cambio o reembolso? Aun así tendría límites: un tope de pasos y una persona que aprueba los reembolsos grandes.

El criterio es **quién decide el siguiente paso**.
:::
:::

## Las piezas de un agente

Un modelo de lenguaje es una función sin memoria: recibe texto y devuelve texto. Anthropic llama **LLM aumentado** al bloque básico: ese modelo más recuperación de datos, herramientas y memoria. Un agente es ese bloque dentro de un loop que escribes tú. Tiene ocho piezas, y cada una falla de una manera distinta:

| Pieza | Qué es | En Mostrador |
|---|---|---|
| Modelo | La función que genera texto | `openai/gpt-oss-20b` en Groq |
| Instrucciones | El mensaje de sistema: rol, límites, tono | «Eres Mostrador, el asistente de Café Altura…» |
| Herramientas | Funciones tuyas que el modelo puede pedir | `consultar_pedido` |
| Loop | Tu código: llama, ejecuta lo pedido, repite | `runAgent`, en el módulo 3 |
| Estado | El registro completo de lo ocurrido, fuera del modelo | El arreglo de mensajes |
| Contexto | La parte del estado que entra en **esta** llamada | Se administra en el módulo 4 |
| Guardas | Lo que el sistema impide aunque el modelo lo pida | Reembolso grande: lo aprueba una persona |
| Condición de parada | Cuándo termina la ejecución | Respuesta sin herramientas, tope de pasos |

Solo la primera fila es el modelo. Las otras siete son código, y se parecen a cosas que ya construyes: las herramientas son adaptadores detrás de un puerto, el loop conduce una máquina de estados y el estado es un registro de solo anexar.

```mermaid
flowchart LR
  U["Usuario"] --> L["Loop: tu código"]
  L -->|"contexto"| M["Modelo"]
  M -->|"texto o petición de herramienta"| L
  L --> H["Herramientas"]
  H -->|"resultado"| L
  L <--> E["Estado: historial completo"]
  L --> G["Guardas y condición de parada"]
```

La distinción que más cuesta es **estado frente a contexto**. El estado es la fuente de verdad y puede crecer sin límite. El contexto es la vista que armas para una llamada, con tamaño máximo y precio. En este módulo coinciden, porque envías todo el historial; desde el módulo 4, no.

:::quiz
P: Los reembolsos de más de 200.000 pesos necesitan aprobación humana. ¿Dónde vive esa regla para que se cumpla siempre?
- [ ] En las instrucciones de sistema, en mayúsculas :: Una instrucción orienta al modelo, pero no garantiza nada.
- [x] En una guarda escrita en código, alrededor de la herramienta :: Solo el código puede negarse a ejecutar.
- [ ] En una temperatura baja :: La temperatura cambia la variabilidad del texto, no los permisos.
:::

## Workflow o agente: quién decide el camino

La distinción de referencia es la de Anthropic en «Building effective agents» (diciembre de 2024):

- Un **workflow** es un sistema donde modelos y herramientas se orquestan por **rutas de código predefinidas**.
- Un **agente** es un sistema donde el modelo **dirige de forma dinámica** su propio proceso y su uso de herramientas.

La prueba práctica: ¿puedes dibujar el diagrama de flujo antes de que llegue la entrada? Si puedes, es un workflow, aunque tenga cinco llamadas al modelo. Si depende de lo que el modelo encuentre, es un agente.

| | Quién decide el siguiente paso | Ejemplo en Café Altura |
|---|---|---|
| Una llamada | Nadie: no hay siguiente paso | Responder una duda de envíos con la política en el prompt |
| Workflow | Tu código | Extraer el número de pedido, consultarlo, redactar |
| Agente acotado | El modelo, dentro de los límites que fija tu código | Resolver un reclamo con un tope de pasos y aprobación humana |

No es una elección binaria: un workflow puede tener un paso que sea un agente acotado. Lo que importa es saber, en cada punto del sistema, quién tiene el control.

:::quiz
P: Un sistema clasifica cada mensaje con un modelo y, según la categoría, ejecuta una de cuatro funciones escritas a mano. ¿Qué es?
- [x] Un workflow con router :: El modelo elige una rama, pero las ramas y su orden están en el código.
- [ ] Un agente, porque usa un modelo para decidir :: Decidir entre ramas fijas no es dirigir el proceso.
- [ ] Un agente, porque tiene cuatro herramientas :: Son funciones que invoca tu código, no el modelo.
:::

## Cuándo no usar un agente

La recomendación de Anthropic es buscar la solución más simple posible y subir la complejidad solo cuando haga falta: los sistemas agénticos cambian latencia y costo por desempeño. Tres razones para pensarlo:

**Costo.** Cada paso es una llamada que vuelve a enviar el contexto acumulado. Diez pasos cuestan más que diez veces el primero; la demostración de abajo muestra por qué.

**Latencia.** Los pasos se suman, y quien escribe por chat espera poco.

**Error acumulado.** Un paso que acierta casi siempre, repetido muchas veces, falla seguido.

:::predice ¿Cuánto acierta una cadena de diez pasos?
Supón que cada paso de un agente sale bien el 95 % de las veces y que los pasos son independientes. ¿Qué probabilidad hay de que una tarea de 10 pasos salga bien completa? ¿Y una de 20?

:::respuesta
0,95¹⁰ ≈ 0,60 y 0,95²⁰ ≈ 0,36. Cuatro de cada diez tareas de diez pasos tienen al menos un error. La independencia es una simplificación, pero la dirección es la que importa: la confiabilidad se multiplica, no se promedia. Por eso los agentes necesitan verificación, límites y, donde el daño es grande, una persona.
:::
:::

Además, un workflow tiene rutas enumerables que se prueban una por una. Un agente tiene trayectorias, y evaluarlas es un trabajo aparte (módulo 11).

:::clave Empieza por lo más simple que funcione
Primero una llamada bien diseñada. Si no alcanza, un workflow. Un agente solo cuando no puedas predecir los pasos, y entonces con tope de pasos, tope de costo y aprobación humana para lo irreversible.
:::

## Las cuatro arquitecturas que más vas a ver

La parte 2 del curso desarrolla cuatro arquitecturas. No hay una encuesta que mida cuántos equipos usan cada una: la lista es una síntesis de lo que publican quienes operan estos sistemas, empezando por los patrones de «Building effective agents».

1. **Workflow determinista con pasos de modelo**: cadena y router. Módulo 5.
2. **Agente único con loop de herramientas** y autonomía acotada. Módulo 3.
3. **Orquestador con subagentes** de contexto aislado, para trabajo de lectura que se puede repartir. Módulo 6.
4. **Generador con evaluador** o verificador, como capa de calidad sobre las anteriores. Módulos 5 y 7.

Las cuatro llevan humano en el circuito y observabilidad.

:::widget selector-patron
:::

Pasa por el selector los tres mensajes del reto inicial y compara con tu respuesta.

## La API de chat: mensajes, estado y tokens

Todo lo anterior se apoya en una operación: enviar una lista de mensajes y recibir uno. En el curso es el puerto `ChatClient` del kit, con el formato de Chat Completions que implementa Groq.

**Mensajes y roles.** Cada mensaje tiene un rol: `system` (tus instrucciones), `user` (la persona), `assistant` (lo que respondió el modelo) y `tool` (el resultado de una herramienta; módulo 2).

**Sin estado.** La API no guarda la conversación. Para que el modelo «recuerde» el turno anterior, lo envías otra vez. El historial es tuyo: lo guardas y decides qué parte viaja.

**Tokens y `usage`.** Se cobra por tokens, con precios distintos para entrada y salida. Cada respuesta trae la cuenta exacta en `usage`:

```json
{ "prompt_tokens": 1200, "completion_tokens": 300, "total_tokens": 1500 }
```

Con los precios de `openai/gpt-oss-20b` verificados en noviembre de 2026 (0,075 dólares por millón de tokens de entrada y 0,30 por millón de salida), esa llamada cuesta (1.200 × 0,075 + 300 × 0,30) / 1.000.000 = 0,00018 dólares. El modelo capaz del curso, `openai/gpt-oss-120b`, cuesta el doble en ambas columnas. Los precios cambian: la tabla vive en `labs/kit/pricing.ts`.

**Temperatura.** Controla cuánto varía el texto generado: baja para extraer y clasificar, más alta para redactar. Bajarla no vuelve determinista al modelo; por eso las pruebas del curso usan uno simulado.

**Streaming.** Con `stream: true` la respuesta llega por partes. No reduce el tiempo total, pero sí la espera hasta la primera palabra.

:::traza Dos peticiones sin historial
usuario: Hola, soy Laura y preparo café en V60.
modelo: ¡Hola, Laura! ¿En qué te ayudo con tu V60?
usuario: ¿Cómo me llamo?
codigo: Segunda petición: messages = [system, user("¿Cómo me llamo?")]
? El código no reenvió el primer turno. ¿Qué responde el modelo? :: Que no lo sabe. En esta petición nadie se ha presentado.
modelo: No tengo tu nombre. ¿Me lo dices?
:::

## Demostración: el historial se paga en cada turno

Tres turnos con el cliente real del kit, imprimiendo los tokens de cada llamada:

```ts title="tres turnos, tres peticiones"
import { GroqClient } from '@kit/groq';
import type { Message } from '@kit/types';

const client = new GroqClient();
const messages: Message[] = [
  { role: 'system', content: 'Eres Mostrador, el asistente de Café Altura. Responde en una frase.' },
];

for (const texto of ['Hola, soy Laura.', '¿Qué molienda uso para V60?', '¿Cómo me llamo?']) {
  messages.push({ role: 'user', content: texto });
  const res = await client.chat({ messages });
  messages.push(res.message);
  console.log(`entrada ${res.usage.prompt_tokens} · salida ${res.usage.completion_tokens}`);
}
```

:::predice ¿Cómo evolucionan los tokens de entrada?
Los tres mensajes del usuario tienen un largo parecido. ¿Los tokens de entrada se mantienen, crecen o bajan de un turno al siguiente? ¿Y qué respondería el tercer turno si `messages` se creara de nuevo dentro del `for`?

:::respuesta
Crecen en cada turno, porque cada petición lleva todo lo anterior. Con el modelo simulado del kit, que estima un token por cada cuatro caracteres, la salida es:

```text
entrada 30 · salida 9
entrada 50 · salida 18
entrada 76 · salida 8
```

Con el modelo real cambian los números, no la forma. Si cada turno añade unos `k` tokens, el turno `n` envía cerca de `n × k`, y la conversación completa suma cerca de `k × n × (n + 1) / 2`: la entrada crece con el cuadrado del número de turnos. Un agente de diez pasos se comporta igual.

Con `messages` creado dentro del `for`, el tercer turno no sabría el nombre: la petición solo llevaría «¿Cómo me llamo?».
:::
:::

## En closy-bot

:::closy Un workflow con router, no un agente
La clase central de closy-bot se llama `ConversationOrchestrator` (`apps/api/src/orchestrator/conversation.orchestrator.ts`), pero es código con `if` y `switch`: ningún modelo decide los pasos. El camino lo elige un router de palabras clave con pesos (`apps/api/src/orchestrator/intent/intent-router.service.ts`). El modelo interviene en cuatro puntos, todos con respuesta determinista de respaldo: reclasificar una intención dudosa, redactar cuando nada coincide, resumir para la persona que recibe el caso y resumir conversaciones de noche. Precio, existencias, carrito, pedido y pago nunca pasan por el modelo.
:::

:::closy La API no recuerda, y el bot tampoco
`LlmService` llama al proveedor con `conversationHistory: []` (`apps/api/src/llm/llm.service.ts`, líneas 124 y 176): el modelo responde cada turno sin los anteriores. El proveedor devuelve `usage`, pero solo se escribe en un log de depuración (`apps/api/src/llm/providers/groq-llm.provider.ts`). Y el modelo por defecto, `llama-3.1-70b-versatile`, devuelve error en Groq desde el 24 de enero de 2025. En el laboratorio construyes esas dos piezas: historial que sí viaja y la cuenta de cada turno.
:::

## Errores frecuentes

- **«El modelo olvidó lo que le dije.»** Síntoma: ignora turnos anteriores. Causa: tu código no reenvió el historial.
- **Guardar el mensaje del usuario antes de tener la respuesta.** Síntoma: tras un error de red y un reintento, el mensaje aparece dos veces. Causa: se modificó el estado antes de tiempo.
- **Llamar «agente» a todo lo que usa un modelo.** Síntoma: se discuten frameworks para un problema de tres pasos fijos. Causa: nadie preguntó quién decide el siguiente paso.
- **Confiar en una instrucción como si fuera un permiso.** Síntoma: el sistema hace algo que el prompt «prohibía». Causa: la regla estaba en el texto y no en una guarda.

## Cierre

:::quiz Comprueba lo aprendido
P: Un equipo quiere que su asistente tome el texto de una factura, extraiga cinco campos y los guarde. ¿Por dónde empiezas?
- [x] Una llamada con salida estructurada y validación en código :: La tarea tiene un solo paso de modelo; lo demás es código.
- [ ] Un agente con herramientas de lectura y escritura :: No hay pasos que decidir sobre la marcha.
- [ ] Un orquestador con un subagente por campo :: Multiplica costo y puntos de falla.

P: En una conversación de 8 turnos de largo parecido, ¿cómo es el costo de entrada del turno 8 frente al del turno 1?
- [ ] Igual: cada turno envía un mensaje :: Cada turno envía todos los anteriores.
- [x] Varias veces mayor :: La petición 8 lleva los siete intercambios previos más el mensaje nuevo.
- [ ] Menor, porque el modelo ya conoce el tema :: El modelo no conserva nada entre llamadas.

P: `usage` informa `prompt_tokens: 2000` y `completion_tokens: 500` con `openai/gpt-oss-20b` (0,075 y 0,30 dólares por millón). ¿Cuánto costó?
- [x] 0,0003 dólares :: (2.000 × 0,075 + 500 × 0,30) / 1.000.000.
- [ ] 0,3 dólares :: Se dividió entre mil: los precios son por millón de tokens.
- [ ] 0,00075 dólares :: Se aplicó el precio de salida a todos los tokens.

P: ¿Qué convierte un workflow en un agente?
- [ ] Usar un modelo más capaz :: El modelo no cambia quién controla el flujo.
- [ ] Añadir más llamadas al modelo :: Una cadena de diez llamadas fijas sigue siendo un workflow.
- [x] Que el modelo decida qué paso sigue y cuándo terminar :: Esa es la diferencia: el control del proceso.
:::

:::explica ¿Por qué la API no guarda estado y qué ganas tú con eso?
Explícaselo a alguien que usa una aplicación de chat y cree que «el modelo se acuerda».

:::respuesta
Cada petición es independiente: el modelo solo ve los mensajes que van en ella. La aplicación de chat parece tener memoria porque su código reenvía la conversación. Que el estado sea tuyo cuesta (lo guardas y pagas por reenviarlo) y da control: decides qué parte viaja, puedes recortarlo o resumirlo, y puedes cambiar de modelo sin perder la conversación.
:::
:::

:::tarjetas
P: ¿Qué diferencia un workflow de un agente?
R: Quién decide el siguiente paso. En el workflow, tu código por rutas predefinidas; en el agente, el modelo.

P: ¿Cuáles son las ocho piezas de un agente?
R: Modelo, instrucciones, herramientas, loop, estado, contexto, guardas y condición de parada.

P: ¿En qué se diferencian estado y contexto?
R: El estado es el registro completo y vive fuera del modelo. El contexto es la parte que entra en una llamada concreta.

P: ¿Cómo se calcula el costo de una llamada?
R: (tokens de entrada × precio de entrada + tokens de salida × precio de salida) / 1.000.000, con los tokens que informa `usage`.

P: ¿Por qué el costo de entrada de una conversación crece más rápido que el número de turnos?
R: Porque cada turno reenvía todo el historial: el turno n paga los n − 1 anteriores.

P: Con 95 % de acierto por paso, ¿cuánto acierta una tarea de 10 pasos?
R: Cerca del 60 % (0,95¹⁰). La confiabilidad por paso se multiplica.
:::

## Siguiente paso

Haz el [Lab 1. Primer contacto con el modelo](lab01-primer-contacto.md): una llamada, una conversación con historial y la cuenta de cada turno.

:::fuentes
- [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents), Anthropic, 19 de diciembre de 2024.
- [Scaling Managed Agents](https://www.anthropic.com/engineering/managed-agents), Anthropic, 8 de abril de 2026.
- [Supported models](https://console.groq.com/docs/models) y fichas de [GPT OSS 20B](https://console.groq.com/docs/model/openai/gpt-oss-20b) y [GPT OSS 120B](https://console.groq.com/docs/model/openai/gpt-oss-120b), GroqCloud, consultadas el 29 de noviembre de 2026.
- [OpenAI compatibility](https://console.groq.com/docs/openai) y [Model deprecations](https://console.groq.com/docs/deprecations), GroqCloud, consultadas el 29 de noviembre de 2026.
- [ferbbo/closy-bot](https://github.com/ferbbo/closy-bot), commit `52004f4` del 26 de febrero de 2026.
:::
