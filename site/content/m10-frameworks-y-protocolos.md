---
resumen: Qué te ahorra y qué te cobra un framework de agentes, cómo elegir uno en TypeScript y qué resuelven MCP, A2A, AG-UI y Agent Skills.
horas: 1.5
dificultad: moderada
prereqs: [m03, m06, m07]
objetivos:
  - Explicar qué partes del agente que escribiste a mano reemplaza un framework y cuáles siguen siendo tuyas.
  - Elegir entre Vercel AI SDK, LangGraph.js, Mastra y los SDK de proveedor con criterios explícitos.
  - Reconocer en un tutorial las API y los proyectos que ya no están vigentes.
  - Distinguir MCP, A2A, AG-UI y Agent Skills por la frontera que cubre cada uno.
  - Ubicar la ejecución durable y los gateways en el mapa, sin implementarlos todavía.
---

:::reto Antes de migrar, haz el inventario
Llevas siete módulos escribiendo Mostrador a mano: `ChatClient` y su adaptador de Groq, `executeToolCall`, `runAgent`, `fitToBudget`, los workflows, `delegar` y la pausa con aprobación. Alguien propone: «pasémonos a un framework y dejamos de mantener todo eso».

Escribe dos listas: qué código esperas borrar y qué seguirá siendo tuyo.

:::respuesta
**Se va:** el adaptador de proveedor, el loop con su tope de pasos, la validación de argumentos, la conversión de errores en observaciones, el streaming y, según el framework, la persistencia y la pausa.

**Se queda:** las herramientas (descripción, esquema, errores accionables, autorización), el system prompt, qué entra al contexto, la política de riesgo, los evals y saber qué hace el loop por defecto.
:::
:::

## Calentamiento

:::quiz Lo que ya sabes
P: Una herramienta lanza una excepción a mitad del loop. Según el módulo 2, ¿qué recibe el modelo?
- [x] Un mensaje `tool` que dice qué falló y cómo corregirlo :: El error es una observación: el modelo puede reintentar.
- [ ] Nada: la excepción sube a quien llamó :: Un error recuperable tumbaría la conversación.
- [ ] El stack trace completo :: Gasta tokens y no dice qué hacer distinto.

P: Pones la hora con segundos en la primera línea del system prompt de cada petición. ¿Qué pasa con el costo (módulo 4)?
- [ ] Nada: son pocos tokens :: El costo viene de lo que esos tokens invalidan.
- [x] Se rompe el prefijo estable y no hay caché de prompt :: La caché exige un prefijo idéntico; lo que cambia va al final.
- [ ] La caché mejora :: Funciona por prefijo repetido, no por identificador.

P: El modelo pide `crear_reembolso` por 250.000 pesos. Con la política del lab 7, ¿qué hace el loop?
- [ ] Ejecuta y avisa después :: Es irreversible: avisar no es aprobar.
- [ ] Le dice al modelo que no tiene permiso :: Eso es rechazar un caso legítimo.
- [x] Devuelve un estado `paused` serializable y espera :: Sobre 200.000 pesos decide una persona.
:::

## Qué te ahorra un framework y qué te cobra

El loop no es lo difícil: el del kit ocupa unas treinta líneas. Lo que vende un framework es lo que lo rodea, en cinco ejes.

| Eje | Lo que escribiste a mano | Lo que ofrece un framework |
|---|---|---|
| Portabilidad de proveedor | `ChatClient` y `GroqClient` | El mismo código contra varios proveedores |
| Estado, pausa y reanudación | El estado `paused` del lab 7 | Checkpoints e interrupciones |
| Streaming hacia la interfaz | Nada todavía | Eventos tipados hasta la UI |
| Observabilidad y evals | `onStep` y `traza` | Trazas integradas |
| Harness con batería incluida | `fitToBudget` y `delegar` | Archivos, shell, subagentes, compactación y skills |

El último eje es la convergencia del año: Claude Agent SDK, Deep Agents de LangChain y el `HarnessAgent` del AI SDK llaman *harness* al mismo paquete de capacidades.

A cambio pagas cuatro cosas:

1. **Decisiones por defecto que no ves.** En AI SDK 7, `generateText` da un solo paso sin `stopWhen`, `ToolLoopAgent` da hasta 20 y las herramientas de un mismo turno corren en paralelo salvo que fijes `toolCallConcurrency`.
2. **Rotación de versiones.** AI SDK 7 renombró opciones centrales y dejó de publicar CommonJS. OpenAI Agents SDK sigue en 0.x: «The leading 0 indicates the SDK is still evolving rapidly».
3. **Acoplamiento.** Claude Agent SDK solo corre modelos Claude y lanza un subproceso por sesión.
4. **Capas que tapan el prompt.** Anthropic pide que, si usas un framework, «ensure you understand the underlying code».

:::clave
Un framework es otro adaptador sobre el contrato que ya conoces: mensajes, `tool_calls` y mensajes `tool`. Adóptalo por lo que rodea al loop, no por el loop.
:::

:::quiz
P: Mostrador tiene un proveedor, seis herramientas y las aprobaciones del lab 7. Ahora quieren ver la respuesta token a token en un panel de React. ¿Qué eje justifica un framework?
- [ ] Portabilidad de proveedor :: Con un proveedor y tu `ChatClient`, eso ya está resuelto.
- [x] Streaming hacia la interfaz :: Es lo que no tienes y cuesta escribir bien.
- [ ] El loop de herramientas :: Ya lo escribiste y lo entiendes.
:::

## El mapa en TypeScript

Seis opciones cubren casi todo lo que vas a encontrar (verificado en noviembre de 2026).

| Opción | Qué es y dónde vive el estado | Elígela cuando |
|---|---|---|
| Vercel AI SDK 7 | Capa de proveedor y loop de herramientas (`generateText`, `ToolLoopAgent`). Tú guardas los mensajes | Quieres portabilidad y streaming con poca abstracción |
| LangGraph.js | Orquestación de bajo nivel con estado. Checkpointer por hilo | Grafo, pausas y reanudación son parte del diseño |
| Mastra | Agentes, workflows en grafo, memoria, RAG y evals. Storage propio | Prefieres un solo stack con todo incluido |
| OpenAI Agents SDK | Runner ligero: handoffs, guardrails, sesiones y tracing | El diseño gira alrededor de handoffs |
| Claude Agent SDK | Claude Code como librería: subproceso con archivos, shell y permisos. Sesiones en disco | El agente necesita archivos y shell reales |
| Google ADK | Orquestación secuencial, paralela y en loop, con UI de desarrollo | Ya despliegas en Google Cloud |

Descargas semanales en npm, en millones: `ai` 42,7; `@anthropic-ai/claude-agent-sdk` 19,1; `@langchain/langgraph` 4,6; `@mastra/core` 3,2; `@openai/agents` 2,1; `@google/adk` 0,38. Ordenan magnitudes, no cuentan equipos: incluyen dependencias transitivas.

```mermaid
flowchart TD
  A["¿Necesita archivos y shell reales?"] -->|Sí| B["Claude Agent SDK o un sandbox bajo tu loop"]
  A -->|No| C["¿Grafo, pausas y reanudación explícitos?"]
  C -->|Sí| D["LangGraph.js o Mastra"]
  C -->|No| E["¿Te falta portabilidad o streaming a la UI?"]
  E -->|Sí| F["Vercel AI SDK"]
  E -->|No| G["Tu propio loop"]
```

Con Groq hay letra pequeña: OpenAI Agents SDK usa por defecto la Responses API y exporta sus trazas a OpenAI, así que hay que reconfigurarlo.

**En Python** leerás sobre todo LangChain y LangGraph, que dominan por volumen (36,9 y 13,6 millones de descargas semanales), y Pydantic AI, «the Python AI SDK». CrewAI, smolagents y DSPy existen solo en Python.

:::quiz
P: Un flujo de onboarding dura días: pide documentos, espera una revisión humana y retoma. El equipo no quiere escribir la persistencia. ¿Qué pesa más?
- [x] Estado y pausas de primera clase: LangGraph.js o Mastra :: Checkpoints y suspender o reanudar son lo que no quieres mantener.
- [ ] El loop más corto: `generateText` :: Ahí la persistencia sigue siendo tuya.
- [ ] Más integraciones de proveedor :: El problema es sobrevivir a la espera, no a qué modelo llamar.
:::

## Lo que ya no está vigente

Casi todo el material público es de 2024 y 2025. Antes de copiar un ejemplo, pásalo por esta tabla.

| En tutoriales | Estado en noviembre de 2026 |
|---|---|
| AutoGen | Archivado; su sucesor es Microsoft Agent Framework |
| Assistants API de OpenAI | Apagada el 26 de agosto de 2026; usa Responses API |
| Claude Code SDK | Renombrado a Claude Agent SDK |
| AI SDK: `parameters`, `maxSteps`, `system`, `generateObject` | En la versión 7: `inputSchema`, `stopWhen`, `instructions`, `Output.object`; solo ESM y Node 22 |
| LlamaIndex como framework de agentes | Foco movido al análisis de documentos; sin publicar en TypeScript desde diciembre de 2025 |
| LangGraph Platform | Renombrado a LangSmith Agent Server |
| MCP con `initialize`, sesiones y `@modelcontextprotocol/sdk` | Revisión 2026-07-28 sin estado; SDK en dos paquetes |

:::predice ¿Qué deja de funcionar?
Pegas esto en un proyecto con `ai` 7:

```ts
const result = await generateText({
  model: groq('llama-3.3-70b-versatile'),
  system: 'Eres un asistente de soporte.',
  prompt: '¿Cómo va mi pedido 4821?',
  tools: {
    consultar_pedido: tool({
      description: 'Devuelve el estado de un pedido.',
      parameters: z.object({ pedido_id: z.string() }),
      execute: async ({ pedido_id }) => ({ pedido_id, estado: 'en_transito' }),
    }),
  },
  maxSteps: 5,
});
```

¿Qué rechaza el compilador, qué compila deprecado y qué falla solo al ejecutar?

:::respuesta
- `parameters` y `maxSteps` no existen: son `inputSchema` y `stopWhen: isStepCount(5)`. Si corriges el esquema y solo borras `maxSteps`, compila y el loop da un único paso.
- `system` compila: quedó como alias deprecado de `instructions`.
- El id del modelo es un string válido, pero Groq lo deprecó para los planes gratuito y Developer con fecha 16 de agosto de 2026: el problema aparece al ejecutar.
:::
:::

## Protocolos: MCP, A2A, AG-UI y Agent Skills

Un framework decide cómo escribes tu agente; un protocolo, cómo habla con lo que no es tuyo. Cada nombre cubre una frontera:

- **MCP** (Model Context Protocol): agente ↔ herramientas y datos.
- **A2A** (Agent2Agent): agente ↔ otro agente, opaco y de otro equipo.
- **AG-UI**: agente ↔ interfaz, como flujo de eventos tipados.
- **Agent Skills**: no es un protocolo de red, sino una carpeta con un `SKILL.md` que el agente carga cuando la necesita.

Un servidor MCP expone **herramientas** que el modelo llama, **recursos** con URI que la aplicación lee y **prompts** con argumentos. El cliente vive en tu agente: descubre con `tools/list`, ejecuta con `tools/call` y traduce las definiciones al formato de tu loop. El transporte es **stdio** para un proceso local o **Streamable HTTP** para un servicio remoto.

La revisión **2026-07-28** dejó atrás casi todos los tutoriales:

- El protocolo queda **sin estado**: sin handshake `initialize` ni sesiones; cada petición lleva versión y capacidades.
- `server/discover` anuncia qué soporta el servidor.
- **Roots, Sampling y Logging** quedan deprecados: si un servidor necesita un modelo, llama al proveedor.
- `tools/list` responde en orden determinista para no romper la caché de prompt.

```mermaid
sequenceDiagram
  participant A as Agente con cliente MCP
  participant S as Servidor MCP
  A->>S: server/discover
  S-->>A: versiones y capacidades
  A->>S: tools/list
  S-->>A: herramientas con JSON Schema
  A->>S: tools/call
  S-->>A: content o isError
```

El SDK de TypeScript se partió en `@modelcontextprotocol/server` y `@modelcontextprotocol/client` (2.4.0). El paquete único de la versión 1, con 84,6 millones de descargas semanales, sigue recibiendo correcciones.

:::nota Lo que comprobamos al escribir el laboratorio
Con los paquetes 2.4.0 el cliente negocia por defecto como uno de 2025, y sobre el transporte en memoria la conexión queda en `2025-11-25`. La era sin estado se sirve por HTTP con `createMcpHandler` y el cliente entra con `versionNegotiation: { mode: 'auto' }`. Tus herramientas no cambian.
:::

A2A y AG-UI ya publicaron su versión 1.0. Agent Skills exige en el `SKILL.md` un `name` y una `description` que diga qué hace el skill y cuándo usarlo: otra descripción que funciona como prompt.

El criterio es corto: con un equipo y un proceso, bastan las herramientas nativas; MCP compensa cuando varios agentes o clientes reutilizan la integración; A2A, solo con agentes de terceros.

:::traza Una herramienta que vive en otro proceso
codigo: tools/list → 5 herramientas con su JSON Schema
usuario: Cancela el pedido 4822, por favor.
? ¿Quién decide llamar a `cancelar_pedido`: el servidor MCP o el modelo? :: El modelo. MCP transporta la definición y la ejecución; la decisión sigue en tu loop.
llamada: cancelar_pedido({"pedido_id":"4822"})
? ¿Qué viaja por el transporte en este paso? :: Una petición JSON-RPC `tools/call` con nombre y argumentos. El servidor valida y ejecuta.
codigo: tools/call {"name":"cancelar_pedido","arguments":{"pedido_id":"4822"}}
resultado: {"content":[{"type":"text","text":"{\"id\":\"4822\",\"estado\":\"cancelado\", …}"}]}
modelo: Listo, el pedido 4822 quedó cancelado.
:::

## Ejecución durable y gateways: solo el mapa

Aquí solo las ubicas; las usas en los módulos [13](m13-costos-y-routing.md) y [14](m14-observabilidad-y-confiabilidad.md).

**Ejecución durable.** Un agente largo falla por infraestructura (timeouts, despliegues, esperas humanas), no por el modelo. Un motor durable registra cada paso para reintentarlo y reanudar sin repetir trabajo. Hay motores generales (Temporal, Restate, DBOS, Inngest, Trigger.dev) y runtimes de plataforma (Cloudflare Agents, Vercel Workflow SDK, LangSmith Agent Server).

**Gateways.** Una sola API delante de varios proveedores, con claves centralizadas, fallbacks, presupuestos y trazas. Los hay alojados (OpenRouter, Vercel AI Gateway, Cloudflare AI Gateway) y autoalojados (LiteLLM, Portkey).

:::quiz
P: Tu agente espera dos días una aprobación y ya serializas el estado `paused`. ¿Qué agrega un motor durable?
- [ ] Serializar el estado :: Eso ya lo tienes.
- [x] Reintentos por paso y reanudación tras una caída sin repetir efectos :: El estado guardado no sabe qué pasos ya ocurrieron.
- [ ] Un modelo más barato :: Mientras espera no hay llamadas al modelo.
:::

## Demostración: el mismo contrato por debajo

`@ai-sdk/groq` acepta un `fetch` propio. Con uno que guarda cada petición y responde desde un guion, ves qué le envía el AI SDK a Groq sin tocar la red.

```ts title="demo-ai-sdk.ts"
import { generateText, isStepCount, tool } from 'ai';
import { createGroq } from '@ai-sdk/groq';
import { z } from 'zod';
import { createStore } from '@kit/fixtures/store';

const store = createStore();
const peticiones: Array<{ messages: unknown[]; tools: unknown[] }> = [];
const guion = [
  { finish_reason: 'tool_calls', message: { role: 'assistant', content: null, tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'consultar_pedido', arguments: '{"pedido_id":"4821"}' } }] } },
  { finish_reason: 'stop', message: { role: 'assistant', content: 'Tu pedido 4821 va en camino y llega el 3 de diciembre.' } },
];
const groq = createGroq({
  apiKey: 'sin-red',
  fetch: async (_url, init) => {
    peticiones.push(JSON.parse(String(init?.body)));
    const choice = { index: 0, ...guion[peticiones.length - 1] };
    return Response.json({ id: 'x', model: 'openai/gpt-oss-20b', choices: [choice], usage: { prompt_tokens: 300, completion_tokens: 20, total_tokens: 320 } });
  },
});

const result = await generateText({
  model: groq('openai/gpt-oss-20b'),
  instructions: 'Eres Mostrador, el asistente de Café Altura.',
  prompt: '¿Cuándo llega el pedido 4821?',
  tools: {
    consultar_pedido: tool({
      description: 'Devuelve el estado y la fecha estimada de entrega de un pedido.',
      inputSchema: z.object({ pedido_id: z.string() }),
      execute: ({ pedido_id }) => {
        const { estado, entregaEstimada } = store.getOrder(pedido_id);
        return { estado, entregaEstimada };
      },
    }),
  },
  stopWhen: isStepCount(5),
});

console.log(result.steps.length, result.stoppedBy, result.usage.totalTokens);
console.log(JSON.stringify(peticiones[1]!.messages, null, 2));
```

:::predice ¿Qué viaja en la segunda petición?
¿Cuántos mensajes lleva `peticiones[1].messages`, con qué roles, y qué imprime la primera línea?

:::respuesta
Imprime `2 model 640`: dos pasos, terminó el modelo y `usage` suma ambos. La segunda petición lleva los cuatro mensajes que armaste a mano en el lab 3:

```json
[
  { "role": "system", "content": "Eres Mostrador, el asistente de Café Altura." },
  { "role": "user", "content": "¿Cuándo llega el pedido 4821?" },
  { "role": "assistant", "content": "", "tool_calls": [
    { "id": "call_1", "type": "function", "function": { "name": "consultar_pedido", "arguments": "{\"pedido_id\":\"4821\"}" } }
  ] },
  { "role": "tool", "tool_call_id": "call_1", "content": "{\"estado\":\"en_transito\",\"entregaEstimada\":\"2026-12-03\"}" }
]
```

`instructions` pasó a ser el mensaje `system` y lo que devolvió `execute`, el mensaje `tool`. El framework no cambió el contrato: lo escribe por ti.
:::
:::

:::parsons Ordena un turno con una herramienta servida por MCP
const { tools } = await mcp.listTools();
const kitTools = tools.map(toKitTool);
const res = await modelo.chat({ messages, tools: toSchemas(kitTools) });
const call = res.message.tool_calls[0];
const r = await mcp.callTool({ name: call.function.name, arguments: JSON.parse(call.function.arguments) });
messages.push(res.message, { role: 'tool', tool_call_id: call.id, content: r.content[0].text });
:::

## En closy-bot

:::closy Una abstracción de proveedor escrita a mano
closy-bot resolvió por su cuenta el primer eje. En `apps/api/src/llm/interfaces/llm-provider.interface.ts` define el puerto `LlmProvider` con un único método, `generateResponse`, que `GroqLlmProvider` implementa sobre `groq-sdk` 0.8.0: el mismo patrón de `ChatClient` y `GroqClient`.

Mira lo que el puerto no tiene: ni `tools`, ni formato de respuesta, ni timeout, ni modelo por llamada, ni streaming. Y la selección de proveedor en `apps/api/src/llm/llm.service.ts` (líneas 281 a 289) es un `switch` con un solo caso.

Un SDK con capa de proveedor le daría todo eso, pero la migración tiene un costo visible en el código: closy-bot compila a CommonJS (`tsconfig.base.json`) y declara Node 20 o superior; AI SDK 7 es solo ESM y exige Node 22. Y como no tiene tool calling ni loop, un framework de agentes todavía no tendría qué hacer ahí.
:::

## Errores frecuentes

- **El agente pide la herramienta y se queda callado.** Síntoma: `text` vacío y un solo paso. Causa: `generateText` sin `stopWhen`.
- **Confundes «terminó» con «se le acabaron los pasos».** Síntoma: tratas `finishReason: 'tool-calls'` como respuesta final. Causa: `finishReason` describe la última llamada; quién detuvo el loop está en `stoppedBy`.
- **Dos escrituras del mismo turno salen en otro orden.** Síntoma: una observación muestra un estado posterior a su llamada. Causa: el AI SDK ejecuta en paralelo y serializa el resultado después de `execute`.
- **Tratas `destructiveHint` como un control.** Síntoma: tu cliente decide si pide aprobación según lo que anuncia el servidor MCP. Causa: las anotaciones son pistas y un servidor ajeno puede mentir ([módulo 12](m12-seguridad.md)).

## Cierre

:::quiz Comprueba lo aprendido
P: Con el AI SDK, el modelo pidió `consultar_pedido` y `cancelar_pedido` en un mismo turno y la consulta ya mostró el pedido cancelado. ¿Qué revisas primero?
- [ ] El system prompt :: Dejaría el orden en manos del modelo.
- [x] La concurrencia de herramientas y cuándo se serializa el resultado :: Con `toolCallConcurrency: 1` y una copia del resultado, la observación vuelve a ser una foto del momento.
- [ ] La versión del modelo :: El modelo pidió lo correcto; el problema está al ejecutar.

P: Proponen exponer por MCP las herramientas de Mostrador, que hoy usa un solo agente en un proceso. ¿Qué respondes?
- [ ] Sí: MCP las hace más seguras :: El protocolo no añade autorización.
- [x] Todavía no: MCP compensa cuando hay varios clientes :: Un transporte más es una pieza más que operar.
- [ ] Sí: sin MCP no hay tool calling :: El tool calling es del proveedor del modelo.

P: Un servidor MCP de 2025 usa Sampling para pedirle el modelo al cliente. ¿Cómo lo tratas hoy?
- [x] Como deuda: está deprecado; el servidor debe llamar al proveedor :: Funciona durante la ventana de deprecación, pero no se añade a implementaciones nuevas.
- [ ] Como la forma recomendada :: Lo fue; ya no.
- [ ] Lo cambio por A2A :: A2A conecta agentes, no reemplaza una llamada al modelo.

P: ¿Cuál de estos casos pide A2A y no MCP?
- [ ] Consultar el inventario de la tienda :: Es una herramienta.
- [x] Encargarle una cotización al agente de una transportadora :: Es un agente opaco de un tercero, con su propio loop.
- [ ] Mostrar el progreso en un panel web :: Esa frontera es AG-UI.
:::

:::explica Con tus palabras
¿Por qué el curso te hizo escribir el loop a mano antes de mostrarte un framework?

:::respuesta
Porque todo framework termina enviando los mismos mensajes, `tool_calls` y resultados. Con ese modelo puedes leer cualquier traza, detectar una decisión por defecto que no te sirve (pasos, concurrencia, serialización) y cambiar de framework o de versión sin reaprender el problema.
:::
:::

:::tarjetas
P: ¿Cuáles son los cinco ejes de lo que vende un framework de agentes?
R: Portabilidad de proveedor; estado y pausa; streaming a la interfaz; observabilidad y evals; y un harness con archivos, shell y subagentes.

P: En AI SDK 7, ¿cuántos pasos dan por defecto `generateText` y `ToolLoopAgent`?
R: `generateText`, uno; `ToolLoopAgent`, hasta 20.

P: ¿Qué diferencia hay entre `finishReason` y `stoppedBy`?
R: `finishReason` describe la última llamada al modelo; `stoppedBy` dice quién terminó el loop.

P: ¿Qué frontera cubren MCP, A2A, AG-UI y Agent Skills?
R: Herramientas y datos; otro agente; la interfaz; y conocimiento empaquetado en una carpeta con `SKILL.md`.
P: ¿Qué cambió de fondo en MCP 2026-07-28?
R: Quedó sin estado: sin `initialize` ni sesiones, con `server/discover`, y con Roots, Sampling y Logging deprecados.

:::

## Siguiente paso

Reescribe Mostrador con el AI SDK y sirve sus herramientas por MCP en [el laboratorio 10](lab10-ai-sdk-y-mcp.md).

:::fuentes
- [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents), Anthropic, 19 de diciembre de 2024.
- AI SDK 7: [migration guide](https://ai-sdk.dev/docs/migration-guides/migration-guide-7-0), [agents overview](https://github.com/vercel/ai/blob/main/content/docs/03-agents/01-overview.mdx), [loop control](https://github.com/vercel/ai/blob/main/content/docs/03-agents/04-loop-control.mdx) y [proveedor de Groq](https://ai-sdk.dev/providers/ai-sdk-providers/groq); comprobado en los tipos de `ai` 7.0.184.
- READMEs de [LangGraph](https://github.com/langchain-ai/langgraph), [Deep Agents](https://github.com/langchain-ai/deepagents), [Mastra](https://github.com/mastra-ai/mastra), [openai-agents-js](https://github.com/openai/openai-agents-js), [adk-js](https://github.com/google/adk-js), [Pydantic AI](https://github.com/pydantic/pydantic-ai), [CrewAI](https://github.com/crewAIInc/crewAI), [smolagents](https://github.com/huggingface/smolagents) y [DSPy](https://github.com/stanfordnlp/dspy).
- OpenAI Agents SDK: [release process](https://github.com/openai/openai-agents-python/blob/main/docs/release.md) y [modelos](https://openai.github.io/openai-agents-js/guides/models/).
- Claude Agent SDK: [overview](https://code.claude.com/docs/en/agent-sdk/overview), [hosting](https://code.claude.com/docs/en/agent-sdk/hosting) y [migration guide](https://code.claude.com/docs/en/agent-sdk/migration-guide).
- Descargas, semana del 22 al 28 de noviembre de 2026: [ai](https://api.npmjs.org/downloads/point/last-week/ai), [claude-agent-sdk](https://api.npmjs.org/downloads/point/last-week/@anthropic-ai/claude-agent-sdk), [langgraph](https://api.npmjs.org/downloads/point/last-week/@langchain/langgraph), [mastra](https://api.npmjs.org/downloads/point/last-week/@mastra/core), [openai agents](https://api.npmjs.org/downloads/point/last-week/@openai/agents), [adk](https://api.npmjs.org/downloads/point/last-week/@google/adk), [MCP sdk](https://api.npmjs.org/downloads/point/last-week/@modelcontextprotocol/sdk); PyPI: [langchain](https://pypistats.org/api/packages/langchain/recent) y [langgraph](https://pypistats.org/api/packages/langgraph/recent).
- Vigencia: [AutoGen](https://github.com/microsoft/autogen), [OpenAI deprecations](https://developers.openai.com/api/docs/deprecations), [LlamaIndex](https://github.com/run-llama/llama_index) y [su paquete npm](https://www.npmjs.com/package/llamaindex), [LangSmith deployments](https://docs.langchain.com/langsmith/deployments), [Groq model deprecation](https://console.groq.com/docs/deprecations).
- MCP: [cambios de 2026-07-28](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/specification/2026-07-28/changelog.mdx) y [SDK de TypeScript](https://github.com/modelcontextprotocol/typescript-sdk); negociación comprobada en los paquetes 2.4.0.
- [A2A](https://github.com/a2aproject/A2A/blob/main/docs/specification.md), [AG-UI](https://github.com/ag-ui-protocol/ag-ui) y [Agent Skills](https://agentskills.io/specification).
- Mapa de infraestructura: [Temporal AI Cookbook](https://docs.temporal.io/ai-cookbook), [Restate](https://github.com/restatedev/restate), [DBOS](https://github.com/dbos-inc/dbos-transact-ts), [Inngest](https://www.npmjs.com/package/inngest), [Trigger.dev](https://github.com/triggerdotdev/trigger.dev), [Cloudflare Agents](https://developers.cloudflare.com/agents/), [Vercel Workflow](https://github.com/vercel/workflow/blob/main/packages/workflow/README.md), [OpenRouter](https://openrouter.ai/docs/features/model-routing), [Vercel AI Gateway](https://vercel.com/docs/ai-gateway), [Cloudflare AI Gateway](https://developers.cloudflare.com/ai-gateway/), [LiteLLM](https://github.com/BerriAI/litellm) y [Portkey](https://github.com/Portkey-AI/gateway).
- closy-bot (`ferbbo/closy-bot`, commit `52004f4`): `apps/api/src/llm/interfaces/llm-provider.interface.ts`, `apps/api/src/llm/llm.service.ts` y `tsconfig.base.json`.
:::
