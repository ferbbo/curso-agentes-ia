---
resumen: Cuándo conviene repartir el trabajo entre varios agentes, cómo se delega con contexto aislado y en qué se diferencia de transferir el control.
horas: 2
dificultad: difícil
prereqs: [m03, m04, m05]
objetivos:
  - Distinguir un subagente usado como herramienta de un handoff por lo que pasa con el contexto y con el control
  - Decidir si una tarea justifica varios agentes a partir de la evidencia y de su costo en tokens
  - Redactar un encargo para un subagente con objetivo, formato de salida, herramientas y límites
  - Leer el ejemplo de handoffs de `openai-agents-js` y ubicar dónde se decide quién atiende
---

:::reto Una pregunta, tres consultas
Laura escribe: «¿Cuándo llega mi pedido 4821, qué filtros le sirven a mi dripper V60 y cuántos días tengo para devolver un producto?».

Tu agente del módulo 3 lo resuelve con tres herramientas, una tras otra, y en cada paso reenvía todo lo acumulado, incluida la política de devoluciones completa. Alguien propone «tres agentes especialistas que conversen entre sí». Antes de leer, decide: ¿partes el trabajo?, ¿qué ve cada parte?, ¿quién redacta la respuesta?, ¿en qué caso no lo partirías?

:::respuesta
Las tres consultas son de lectura y no dependen entre sí: se pueden encargar a la vez a tres subagentes, cada uno con una sola herramienta y sin el historial de la conversación. Cada uno devuelve dos líneas, no el documento que leyó. Uno solo, el orquestador, redacta la respuesta. Los especialistas no necesitan conversar entre sí.

Pagas más tokens en total y ganas latencia y un contexto principal pequeño. No lo partirías si los pasos dependieran unos de otros o si escribieran: «cancela este pedido y reembolsa el otro» es trabajo para un solo agente que lo ve todo.
:::
:::

## Calentamiento

:::quiz Lo que ya viste
P: Las reglas de tu router dan `faq` 3 y `producto` 3, con un mínimo de 4. ¿Qué sigue?
- [x] El clasificador LLM propone y su ruta pasa por lista blanca y umbral :: Las reglas dudan: no hay mínimo ni margen.
- [ ] Gana la primera ruta de la tabla :: Un empate es ambigüedad, no una decisión.
- [ ] Va directo a una persona :: Eso ocurre solo si el clasificador tampoco decide.

P: Al compactar turnos viejos, ¿qué no puede pasarle a un par `tool_call`/`tool`?
- [x] Quedar a medias: la llamada sin su resultado, o al revés :: Se resumen juntos o se conservan juntos.
- [ ] Ser resumido :: Puede resumirse, si el par va completo.
- [ ] Salir del prefijo estable :: El prefijo son las instrucciones y los esquemas, no el historial.

P: Tu agente llama la misma herramienta una y otra vez. ¿Qué lo detiene sin depender del modelo?
- [x] El tope de pasos o el presupuesto de tokens :: Son condiciones de parada escritas en código.
- [ ] Una instrucción más firme en el system prompt :: Ayuda, pero no garantiza nada.
- [ ] Bajar la temperatura :: No es una condición de parada.
:::

## Dos formas de repartir: delegar y transferir

Hay dos maneras de poner a trabajar más de un agente, y se distinguen por lo que pasa con el control y con el contexto.

En la primera, un agente **orquestador** llama a otros como si fueran herramientas: les pasa un encargo, espera el resultado y sigue. Nunca suelta la conversación. Los llamados son **subagentes**. En la segunda, el agente activo **transfiere el control** (*handoff*): otro agente toma la conversación y responde él. El primero deja de participar, salvo que le devuelvan el control.

| | Subagente como herramienta | Handoff |
|---|---|---|
| Quién responde al usuario | El orquestador | El último agente activo |
| Qué ve quien recibe | Solo el encargo | La conversación |
| Vuelve el control | Siempre | Solo con otra transferencia |
| Sirve para | Leer en paralelo y aislar contexto | Conversaciones con etapas o dominios distintos |

```mermaid
sequenceDiagram
  participant U as Usuario
  participant O as Orquestador
  participant A as Subagente de pedidos
  participant B as Subagente de políticas
  U->>O: pregunta con dos partes
  par a la vez
    O->>A: encargo 1
    A-->>O: resumen
  and
    O->>B: encargo 2
    B-->>O: resumen
  end
  O->>U: respuesta sintetizada
```

Las **jerarquías**, en las que un subagente orquesta a otros, repiten el primer patrón por niveles. Cada nivel añade un resumen intermedio, y lo que un resumen omite no llega arriba.

:::quiz
P: Una clienta empieza preguntando por un molino y termina tramitando una garantía, en una conversación de veinte mensajes. ¿Qué encaja mejor para la parte de garantías?
- [ ] Un subagente de garantías con un encargo :: Tendrías que meter veinte mensajes en el encargo y repetirlo en cada turno.
- [x] Un handoff a un especialista en garantías :: Necesita la conversación y va a responder varios turnos seguidos: debe quedarse con el control.
- [ ] Tres subagentes en paralelo :: No hay consultas independientes que repartir.
:::

## Para qué sirve de verdad un subagente

La guía del Claude Agent SDK da dos razones, y ninguna es «tener un equipo». La primera es paralelizar. La segunda es gestionar el contexto: cada subagente usa su propia ventana aislada y devuelve al orquestador solo la información relevante. Es el aislamiento que quedó anunciado en el [módulo 4](m04-contexto.md).

La analogía para quien programa: un subagente es una llamada a función cuyo cuerpo es un loop. Tiene variables locales (su contexto), recibe argumentos (el encargo) y devuelve un valor (el resumen). Lo que ocurre dentro no contamina a quien llama.

De ahí salen dos reglas de diseño:

- **Herramientas restringidas.** Cada tipo de subagente recibe solo las que necesita. Uno de pedidos no cancela pedidos porque esa herramienta no está en su lista, no porque el prompt se lo pida.
- **Muchos leen, uno escribe.** Leer en paralelo es seguro; escribir en paralelo no. En un experimento de Anthropic, con varios agentes escribiendo una misma página compartida sobrevivieron 41 de 57 datos, porque se sobrescribían. Con una página por agente sobrevivieron los 57.

El mecanismo completo cabe en una herramienta cuyo `execute` corre otro loop:

```ts title="subagente.ts"
import { z } from 'zod';
import { runAgent } from '@kit/agent';
import { ScriptedModel, callTool, say } from '@kit/scripted';
import { defineTool } from '@kit/tools';
import { cargarPoliticas } from '@kit/fixtures/politicas';

const leerPolitica = defineTool({
  name: 'leer_politica',
  description: 'Devuelve el texto completo de una política.',
  input: z.object({ tema: z.string() }),
  execute: ({ tema }) => cargarPoliticas().find((d) => d.id === tema)?.texto ?? 'No existe.',
});

// El subagente: un loop completo, con su modelo, su prompt y una sola herramienta.
const lector = new ScriptedModel([
  callTool('leer_politica', { tema: 'devoluciones' }),
  say('Retracto: 10 días calendario desde la entrega.'),
]);

// Para el agente principal, el subagente es una herramienta más.
const preguntarPolitica = defineTool({
  name: 'preguntar_politica',
  description: 'Delega una pregunta sobre políticas a un subagente lector.',
  input: z.object({ pregunta: z.string() }),
  execute: async ({ pregunta }) => {
    const sub = await runAgent({ client: lector, system: 'Lees políticas y respondes en una frase.', input: pregunta, tools: [leerPolitica] });
    return sub.output;
  },
});

const principal = new ScriptedModel([
  callTool('preguntar_politica', { pregunta: '¿Cuál es el plazo de retracto?' }),
  say('Tienes 10 días calendario desde la entrega.'),
]);
const r = await runAgent({ client: principal, input: 'Soy Laura. ¿Hasta cuándo puedo devolver el molino?', tools: [preguntarPolitica] });

const contextoPrincipal = JSON.stringify(r.messages);
const contextoLector = JSON.stringify(lector.calls.at(-1)!.messages);
console.log(r.messages.length, contextoPrincipal.includes('Derecho de retracto'), contextoLector.includes('Derecho de retracto'));
console.log(contextoLector.includes('Laura'));
```

:::predice ¿Qué imprime?
«Derecho de retracto» es un título que aparece en el texto de la política de devoluciones. Predice los cuatro valores.

:::respuesta
Imprime `4 false true` y luego `false`.

El agente principal termina con 4 mensajes: la pregunta, su llamada a la herramienta, el resultado (una frase) y la respuesta. El texto de la política solo existió en el contexto del lector. Y el lector nunca supo que hablaba Laura: recibió la pregunta que le redactó el agente principal y nada más. Si el encargo no trae un dato, el subagente no lo tiene.
:::
:::

## Cuándo ayuda y cuándo perjudica

**A favor.** En el sistema Research de Anthropic, un agente líder con Claude Opus 4 y subagentes con Claude Sonnet 4 superó en 90,2 % a un solo agente con Opus 4 en su evaluación interna de investigación, y paralelizar redujo el tiempo hasta en 90 % en consultas complejas. Sus autores dicen dónde rinde: tareas valiosas con mucha paralelización, información que no cabe en una ventana y muchas herramientas complejas.

**En contra.**

- **Costo.** En los datos de Anthropic, un agente usa unas 4 veces más tokens que un chat y un sistema multiagente unas 15 veces más. El uso de tokens explicó por sí solo el 80 % de la varianza del rendimiento en la evaluación BrowseComp, lo que sugiere que parte de la ventaja es gastar más.
- **Dependencias.** El mismo artículo descarta los dominios donde todos los agentes necesitan el mismo contexto o dependen unos de otros, y pone de ejemplo la mayoría de las tareas de programación.
- **Decisiones en conflicto.** Cognition, en «Don't build multi-agents» (junio de 2025), defiende compartir el contexto completo, trazas incluidas, y recuerda que cada acción lleva decisiones implícitas: agentes que deciden por separado producen piezas incompatibles. En 2026 matizó que sí funciona una clase más estrecha: varios agentes aportan y uno solo escribe.
- **Fallos propios.** El estudio MAST (Cemri y otros, Berkeley, 2025) clasificó los fallos de sistemas multiagente en 14 modos y 3 categorías: especificación, desalineación entre agentes y verificación de la tarea.

La síntesis, en orden de preferencia:

1. Si un agente con buenas herramientas lo resuelve, no añadas agentes.
2. Lectura paralelizable que no cabe en una ventana: orquestador con subagentes.
3. Etapas o dominios distintos dentro de una conversación: handoffs, o el router del [módulo 5](m05-workflows.md).
4. Nunca varios escritores sobre el mismo estado.

Open Deep Research escribe la primera regla en el prompt de su supervisor («Bias towards single agent») y limita en código a 5 las unidades de investigación simultáneas. Lo recorres en su [caso de estudio](caso-open-deep-research.md).

:::quiz
P: Tu agente de soporte resuelve casi todo en 3 o 4 pasos con cinco herramientas. Alguien propone dividirlo en un orquestador y cinco especialistas «para que sea más mantenible». ¿Qué respondes?
- [ ] Que sí: un agente por herramienta es más limpio :: Cada delegación añade llamadas y un resumen que puede perder información.
- [x] Que no: funciona con un agente, y dividir multiplica tokens sin un problema de contexto que resolver :: La mantenibilidad se gana con herramientas y prompts bien organizados.
- [ ] Que sí, pero con handoffs en lugar de subagentes :: Cambia el mecanismo, no el motivo: sigue sin haber nada que repartir.
:::

## Cómo se le encarga trabajo a un subagente

El subagente no ve la conversación. Todo lo que sabe llega en el encargo, igual que los argumentos de una llamada remota. Anthropic lo aprendió con instrucciones cortas que producían trabajo duplicado y huecos, y lo resume así: cada subagente necesita un objetivo, un formato de salida, orientación sobre las herramientas y fuentes, y límites claros.

| Parte | Mal | Bien |
|---|---|---|
| Objetivo | «Revisa lo del pedido de la clienta» | «Estado y fecha de entrega estimada del pedido 4821» |
| Formato | (nada) | «Una frase con estado y fecha» |
| Límites | (nada) | «Máximo 3 pasos. Si el pedido no existe, dilo» |

Los límites también van en código, porque un prompt no los garantiza. Los primeros agentes de Anthropic llegaron a lanzar 50 subagentes para consultas simples; lo corrigieron con reglas de escala en el prompt, por ejemplo un solo agente con 3 a 10 llamadas a herramientas para buscar un dato. En el laboratorio hay tres topes: subagentes por ejecución, pasos por subagente y tamaño del resumen. Cuando el orquestador se pasa, recibe un error que le dice cuántos le quedan.

Dos decisiones más. El **modelo por rol**: el más capaz coordina y uno más barato lee, como en el sistema de Anthropic. Y el **paralelismo**, que vive en tu código: los modelos GPT-OSS de Groq no emiten varias llamadas a herramientas en un turno (verificado en noviembre de 2026), así que `delegar` recibe una lista de encargos y los lanza con `Promise.all`.

:::quiz
P: El orquestador delega «averigua si le sirve» al subagente de catálogo. ¿Qué pasará?
- [ ] El subagente consultará el historial para saber de qué producto se habla :: No tiene historial: su contexto empieza en el encargo.
- [x] Buscará a ciegas o preguntará qué producto, y gastará sus pasos :: El encargo no se entiende solo. Faltan el producto y para qué debe servir.
- [ ] El orquestador detectará el problema antes de delegar :: Nada en el mecanismo lo impide; por eso el prompt del orquestador lo exige.
:::

## Lectura guiada: handoffs en `openai-agents-js`

Abre [`examples/customer-service/index.ts`](https://github.com/openai/openai-agents-js/blob/ccceb64ff6ceb6d1d10b475d24c2ebeb7eb04ed8/examples/customer-service/index.ts) en el commit `ccceb64` (SDK en la versión 0.22.0). Son 207 líneas. Léelo en este orden:

1. **L72–L112, tres agentes.** Cada uno tiene `handoffDescription` (lo que ven los demás), instrucciones y herramientas propias. El de triaje no tiene herramientas: solo `handoffs: [faqAgent, seatBookingAgent]`.
2. **L115–L116, el regreso.** `faqAgent.handoffs = [triageAgent]`: los especialistas solo pueden devolver el control al triaje. Es una estrella, no una malla.
3. **L145–L196, el loop de conversación.** Tras cada turno hace `inputItems = result.history` y `currentAgent = result.lastAgent`. El siguiente mensaje del usuario lo atiende el último especialista, con todo el historial.
4. **El mecanismo, en el SDK.** Un handoff es una herramienta llamada `transfer_to_<agente>` ([`handoff.ts`, L77–L81](https://github.com/openai/openai-agents-js/blob/ccceb64ff6ceb6d1d10b475d24c2ebeb7eb04ed8/packages/agents-core/src/handoff.ts#L77-L81)). El prefijo que el ejemplo antepone a cada prompt, `RECOMMENDED_PROMPT_PREFIX`, se lo explica al modelo y le pide no mencionar las transferencias al usuario.

Fíjate en dónde vive el control: en los prompts. «Si el cliente pregunta algo ajeno a la rutina, transfiere de vuelta al triaje» es una instrucción, no un `if`, y el ejemplo no configura ningún tope de transferencias. En el laboratorio ese tope va en código. Es el dominio de closy-bot resuelto al revés: allá un clasificador elige un flujo determinista; acá el modelo decide a quién pasarle la conversación.

:::predice ¿Quién atiende?
El cliente pregunta por el wifi y lo atiende `FAQ Agent`. Después escribe «quiero cambiar mi asiento». Con lo que leíste en L115–L116 y L190–L196, ¿qué agente recibe ese mensaje y qué tiene que ocurrir para que lo atienda `Seat Booking Agent`?

:::respuesta
Lo recibe `FAQ Agent`, porque `currentAgent` quedó en el último que atendió. Ese agente solo puede transferir al triaje, y el triaje transfiere a `Seat Booking Agent`: dos transferencias y al menos tres llamadas al modelo antes de la primera respuesta útil. Es el costo de la topología en estrella.
:::
:::

## En closy-bot

:::closy Un orquestador que no es un LLM, y un handoff que es a una persona
`ConversationOrchestrator` (`apps/api/src/orchestrator/conversation.orchestrator.ts`) es una clase con `if` y `switch`: ningún modelo descompone tareas ni delega. Su handoff transfiere a un humano. El código escala con el intent `HANDOFF` o, de forma automática, al tercer `UNKNOWN` consecutivo (L351–L386), y mientras `conversation.handoffActive` esté activo reenvía cada mensaje al comercio sin pasar por flujos ni por el LLM (L181–L199). La pregunta de diseño es la de este módulo: qué contexto recibe quien toma la conversación. closy-bot le arma un resumen con los últimos 3 mensajes, o con un LLM si `LLM_SUMMARY_ENABLED` está activo (`services/handoff.service.ts`).
:::

:::closy El producto es un workflow; quien lo construye es multiagente
El repositorio define en `.github/agents/*.agent.md` agentes de Copilot para Architect, Planner, Builder y Reviewer, más subagentes de base de datos, pagos, pruebas y WhatsApp, con handoffs declarados y dos compuertas que aprueba una persona: «BRIEF GATE» y «VERIFICATION GATE» (`AGENTS.md`). Encaja con la evidencia: desarrollar es trabajo de mucha lectura y alto valor, con un humano en el circuito; atender mensajes transaccionales pide un camino fijo.
:::

## Errores frecuentes

- **El orquestador hace el trabajo él mismo.** Síntoma: su contexto crece con resultados crudos. Causa: también le diste las herramientas de la tienda.
- **Vuelve la transcripción, no el resumen.** Síntoma: los tokens del orquestador se disparan tras delegar. Causa: la herramienta devuelve los mensajes del subagente o no acota la respuesta.
- **Encargos que dependen de la conversación.** Síntoma: el subagente pregunta «¿qué pedido?» o inventa uno. Causa: el objetivo no trae los datos.
- **Transferencias en ping-pong.** Síntoma: triaje y especialista se pasan la conversación sin responder. Causa: el control vive solo en los prompts, sin tope en código.

## Cierre

:::quiz Comprueba lo aprendido
P: Dos subagentes deben actualizar la dirección y la fecha de entrega del mismo pedido. ¿Cómo lo organizas?
- [ ] En paralelo, cada uno con la herramienta de escritura :: Dos escritores sobre el mismo estado toman decisiones que pueden chocar.
- [x] Un solo agente escribe; los demás, como mucho, leen :: Muchos leen, uno escribe.
- [ ] Con handoffs entre los dos :: Sigue habiendo dos escritores.

P: Según los datos de Anthropic, ¿qué le cuesta un sistema multiagente a tu presupuesto frente a un chat?
- [ ] Más o menos lo mismo, si los subagentes usan modelos baratos :: El modelo abarata el token, no la cantidad.
- [ ] Unas 4 veces más tokens :: Esa es la cifra de un solo agente.
- [x] Unas 15 veces más tokens :: Por eso la tarea debe valer lo suficiente para pagarlo.

P: En un handoff, ¿qué cambia y qué se conserva al pasar de triaje al especialista?
- [x] Cambian el system prompt y las herramientas; se conserva el historial :: Por eso el especialista puede seguir la conversación donde iba.
- [ ] Cambia todo: el especialista empieza con contexto limpio :: Eso describe a un subagente.
- [ ] No cambia nada: es el mismo agente con otro nombre :: Cambian sus instrucciones y lo que puede hacer.

P: Tu `delegar` admite 4 subagentes por ejecución y el modelo pide 6 en una llamada. ¿Qué conviene devolver?
- [ ] Ejecutar los 4 primeros en silencio :: El orquestador creerá que los 6 corrieron.
- [x] Un error que diga cuántos quedan y pida agrupar o priorizar :: Es una observación accionable: el modelo puede corregir en el siguiente paso.
- [ ] Lanzar una excepción que termine la ejecución :: Pierdes el trabajo ya hecho por un error recuperable.
:::

:::explica Subagente o handoff
Explícale a alguien de tu equipo, en cuatro o cinco frases, la diferencia entre delegar en un subagente y hacer un handoff, y da un caso de Café Altura para cada uno.

:::respuesta
Delegar es llamar a una función: el orquestador conserva la conversación y el subagente trabaja con un contexto limpio, que solo contiene el encargo, y devuelve un resumen. Sirve para lecturas independientes, como averiguar a la vez el estado de un pedido y lo que dice una política. Un handoff cambia quién atiende: el especialista hereda el historial, con otro system prompt y otras herramientas, y responde él los turnos siguientes. Sirve cuando la conversación entra en otra etapa, como pasar del triaje a un especialista en pedidos.
:::
:::

:::tarjetas
P: ¿Qué diferencia a un subagente de un handoff?
R: El subagente recibe solo un encargo y devuelve el control con un resumen. En un handoff el receptor hereda la conversación y responde él.

P: ¿Para qué dos cosas sirve un subagente?
R: Para paralelizar y para aislar contexto: explora en su ventana y devuelve solo lo relevante.

P: ¿Qué significa «muchos leen, uno escribe»?
R: Leer en paralelo es seguro; las escrituras se dejan a un solo agente para que no haya decisiones en conflicto.

P: ¿Qué cuatro cosas lleva un buen encargo?
R: Objetivo, formato de salida, orientación sobre herramientas y fuentes, y límites.

P: ¿Cómo se implementa un handoff en el SDK de agentes de OpenAI?
R: Como una herramienta `transfer_to_<agente>`; al llamarla, el runner cambia el agente activo y sigue el loop.

P: ¿Dónde vive el paralelismo de los subagentes?
R: En tu código, con `Promise.all` sobre una lista de encargos; no depende de que el modelo emita varias llamadas por turno.
:::

## Siguiente paso

Construye el orquestador, la herramienta `delegar` y un handoff en el [Lab 6. Orquestador con subagentes](lab06-orquestador.md).

:::fuentes
- [How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system), Anthropic, 13 de junio de 2025.
- [Building agents with the Claude Agent SDK](https://claude.com/blog/building-agents-with-the-claude-agent-sdk), Anthropic, 29 de septiembre de 2025.
- [The components of agent memory](https://www.anthropic.com/engineering/components-of-agent-memory), Anthropic, 6 de noviembre de 2026.
- [Don't build multi-agents](https://cognition.ai/blog/dont-build-multi-agents), Walden Yan, Cognition, junio de 2025, y [Multi-agents: what's actually working](https://cognition.ai/blog/multi-agents-working), Cognition, abril de 2026.
- [Why do multi-agent LLM systems fail?](https://arxiv.org/abs/2503.13657), Cemri y otros, 2025 (taxonomía MAST).
- [openai/openai-agents-js](https://github.com/openai/openai-agents-js/tree/ccceb64ff6ceb6d1d10b475d24c2ebeb7eb04ed8), commit `ccceb64`: `examples/customer-service/index.ts`, `packages/agents-core/src/handoff.ts` y `extensions/handoffPrompt.ts`.
- [langchain-ai/open_deep_research](https://github.com/langchain-ai/open_deep_research/tree/1b7d2e80db9faa586165c60e09096dbbfd483a64), commit `1b7d2e8`: `prompts.py` y `configuration.py`.
- [Tool use overview](https://console.groq.com/docs/tool-use/overview), GroqCloud, consultado en noviembre de 2026.
- closy-bot (`ferbbo/closy-bot`), commit `52004f4` del 26 de febrero de 2026; ver el [caso de estudio](caso-closy-bot.md).
:::
