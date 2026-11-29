---
resumen: Reescribes Mostrador con Vercel AI SDK 7, sirves sus herramientas por MCP y compruebas que tres caminos dejan el mismo estado final.
horas: 3
dificultad: moderada
prereqs: [m10, lab03]
entregable: Mostrador por tres caminos (tu loop, AI SDK y MCP) con las 26 pruebas en verde.
objetivos:
  - Implementar un agente con `generateText`, `tool` y `stopWhen`, y probarlo con el modelo simulado de `ai/test`.
  - Exponer herramientas en un servidor MCP y consumirlas desde un cliente con transporte en memoria.
  - Comparar un mismo escenario por tres caminos y explicar cada diferencia de comportamiento.
---

El equipo quiere saber si Mostrador puede pasar al AI SDK y si otro agente puede reutilizar sus herramientas. Lo mides: el mismo guion corre por tu loop, por el del AI SDK y por tu loop con herramientas servidas por MCP, y la tienda debe quedar igual en los tres.

## Antes de empezar

El código está en `labs/10-ai-sdk-y-mcp/`.

**Viene resuelto:**

- `src/scenario.ts`: el tipo `Escenario` (un guion con `di(...)` y `llama(...)`), los adaptadores `toScriptedModel` y `toMockModel`, que lo convierten en el modelo simulado de cada loop, y `estadoFinal`.
- En `src/mcp-client.ts`: `connectInMemory`, que enlaza cliente y servidor en memoria, y `zodFromJsonSchema`.

**Escribes tú:** `toAiTools` y `runWithAiSdk` (`src/ai-agent.ts`), `createStoreServer` (`src/mcp-server.ts`), `mcpTools` (`src/mcp-client.ts`) y `runScenario` (`src/compare.ts`). Las herramientas son las de `storeTools(store)` del kit: no las reescribes, las adaptas.

```bash
cd labs
pnpm test 10-ai-sdk-y-mcp          # tus pruebas
pnpm test:watch 10-ai-sdk-y-mcp    # mientras trabajas
```

El fallo inicial esperado son 26 pruebas en rojo con `Error: TODO(hito N): …`. Cualquier otro error es de entorno: revisa Node 22 y `pnpm install`.

:::nota Paquetes de MCP
El lab usa la versión 2 del SDK (`@modelcontextprotocol/server` y `@modelcontextprotocol/client`), no `@modelcontextprotocol/sdk`, que también está instalado.
:::

:::hito Mostrador con el AI SDK
En `src/ai-agent.ts`, escribe `toAiTools`, que convierte cada `Tool` del kit en un `tool({ description, inputSchema, execute })`, y `runWithAiSdk`, que llama a `generateText` y devuelve `output`, `steps`, `stopReason` y `usage` con la forma del kit.

Pasan a verde las siete pruebas `hito 1: …`, entre ellas `hito 1: stopWhen corta el loop en maxSteps` y `hito 1: suma el uso de todos los pasos en el formato del kit`.

:::pista Concepto
Un `Tool` del kit y un `tool` del AI SDK llevan lo mismo con otros nombres. Cambia el segundo argumento de `execute`: el kit espera `{ callId, signal }` y el SDK entrega sus propias opciones. Y `generateText`, sin `stopWhen`, da un solo paso.
:::

:::pista Enfoque
El prompt de sistema va en `instructions` y la entrada en `prompt`. Para `stopReason` no mires `finishReason`: `stoppedBy` vale `'stop-condition'` cuando cortó `isStepCount`. `result.usage` ya suma todos los pasos; solo cambia los nombres de campo.
:::
:::

:::hito Un servidor MCP para la tienda
En `src/mcp-server.ts`, `createStoreServer(store)` crea un `McpServer` y registra una herramienta por cada `Tool` de `storeTools(store)`, con su nombre, descripción y esquema.

Pasan a verde las cinco pruebas `hito 2: …`, entre ellas `hito 2: un error de negocio vuelve como isError con texto accionable`.

:::pista Concepto
`registerTool(nombre, config, callback)` acepta el esquema Zod del kit en `inputSchema`: el SDK lo publica como JSON Schema y valida cada llamada. El callback devuelve `{ content: [{ type: 'text', text }] }`. Un error de la tienda no es de protocolo: es un resultado con `isError: true`.
:::

:::pista Enfoque
`risky` no existe en MCP; lo más cercano es `annotations: { readOnlyHint, destructiveHint }`. Si `execute` devuelve un objeto, serialízalo como hace el kit.
:::
:::

:::hito Herramientas remotas en tu loop
En `src/mcp-client.ts`, `mcpTools(client)` lista las herramientas del servidor y devuelve un `Tool` del kit por cada una: `runAgent` las usa sin saber que viven en otro lado.

Pasan a verde las cinco pruebas `hito 3: …`, entre ellas `hito 3: los argumentos se validan antes de cruzar el transporte` y `hito 3: un isError del servidor llega al modelo como observación de error`.

:::pista Concepto
El kit necesita un esquema Zod en `input` y el servidor te da JSON Schema. Con un esquema que acepta todo, el modelo recibe una herramienta sin parámetros y la validación solo ocurre del otro lado.
:::

:::pista Enfoque
`client.callTool({ name, arguments })` devuelve `content` (una lista de partes) e `isError`. Une el texto de las partes `text`. Si lanzas una excepción en `execute`, `executeToolCall` ya la convierte en una observación que empieza por «Error».
:::
:::

:::hito El mismo guion por tres caminos
En `src/compare.ts`, `runScenario(escenario, camino)` ejecuta el guion por `'kit'`, `'ai-sdk'` o `'mcp'` y devuelve `estadoFinal(store, run)`.

Pasan a verde las pruebas `hito 4: «…» deja el mismo estado final por los tres caminos` y `hito 4: cada ejecución parte de una tienda nueva`. Dos más te devuelven al hito 1: `hito 4: el AI SDK ejecuta en orden las herramientas de un mismo turno` y `hito 4: la observación es una foto del momento de la llamada`.

:::pista Concepto
Las dos últimas fallan por decisiones que el AI SDK tomó por ti. Tu loop ejecuta las herramientas de un turno una tras otra y convierte cada resultado en texto de inmediato; el del SDK, por defecto, no.
:::

:::pista Enfoque
Para el orden, busca en `generateText` la opción que limita cuántas herramientas corren a la vez. Para la foto: `store.getOrder` devuelve el objeto vivo y el SDK lo serializa más tarde; devuelve una copia desde `toAiTools`. En el camino `mcp`, cierra el cliente aunque el loop falle.
:::
:::

## Pruébalo con el modelo real

```bash
pnpm lab 10                               # tu código
pnpm lab 10 --solution                    # la solución
pnpm lab 10 -- "¿Hay filtros para V60?"   # otra pregunta
```

`run.ts` hace la misma pregunta dos veces: con `runWithAiSdk` y el proveedor `@ai-sdk/groq`, y con `runAgent`, `GroqClient` y las herramientas descubiertas por MCP. En ambas deberías ver una `llamada` a `consultar_pedido`, su `resultado`, una respuesta con la fecha de entrega y una línea con pasos, tokens y costo.

Son dos ejecuciones cortas con el modelo rápido. En el plan gratuito (unos 8.000 tokens por minuto), repetirlas seguidas puede devolver un 429: espera un minuto.

## Errores frecuentes y cómo diagnosticarlos

- **`output` vacío y `steps` en 1.** Hipótesis: falta `stopWhen`. Comprobación: imprime `result.stoppedBy`.
- **`toMockModel: se pidió el turno N…`.** Hipótesis: `stopWhen` no recibe `maxSteps`. Comprobación: cuenta `modelo.doGenerateCalls`.
- **El modelo llama herramientas MCP sin argumentos.** Hipótesis: `input` acepta cualquier cosa. Comprobación: imprime `toSchema(tool).function.parameters`.

## Criterios de aceptación

:::checklist
- `pnpm test 10-ai-sdk-y-mcp` en verde: 26 pruebas
- `runWithAiSdk` fija `stopWhen` y la concurrencia de herramientas
- Los errores de negocio viajan por MCP con `isError`
- Cada cliente MCP que abres se cierra
- Ninguna clave en el repositorio
:::

## Autoevaluación

:::rubrica
Corrección | Pasan los hitos 1 a 3 | Pasan las 26 pruebas | Agregaste un escenario propio
Robustez | Un error de herramienta rompe la ejecución | Todo error vuelve como observación | Probaste la cancelación con `AbortSignal`
Decisiones del framework | Usas valores por defecto sin conocerlos | Fijas pasos y concurrencia | Justificas cada opción que cambiaste
Diseño de herramientas | Una definición por camino | Una definición y tres adaptadores | Compruebas que el esquema sobrevive al viaje por MCP
:::

## Explica tu código

:::explica ¿Qué pasa si quitas `toolCallConcurrency`?
Las herramientas de la tienda son síncronas. ¿Por qué igual importa?

:::respuesta
Los efectos ocurren en el mismo orden y los cinco escenarios siguen pasando, pero fallan dos pruebas. La de la herramienta lenta, porque en cuanto una herramienta espera algo la otra se le adelanta. Y la de la foto, porque cualquier `await` de tu adaptador cede el turno y la copia se toma cuando la segunda herramienta ya corrió. Dos escrituras en paralelo sobre un pedido son una condición de carrera que el modelo no pidió.
:::
:::

:::explica ¿Qué pasa si el servidor MCP no es tuyo?
Tu `mcpTools` copia la descripción y marca `risky` según `destructiveHint`. ¿Qué riesgo aparece?

:::respuesta
Las descripciones entran al contexto del modelo y las anotaciones son solo pistas: un servidor ajeno puede declarar de solo lectura una herramienta que escribe o esconder instrucciones en una descripción. La política de riesgo debe salir de una lista tuya, no del servidor (módulo 12).
:::
:::

## Solución de referencia

Está en `labs/10-ai-sdk-y-mcp/solution/`. Ejecútala con `pnpm test:solution 10-ai-sdk-y-mcp`.

:::solucion Decisiones de diseño
- **Una definición, tres adaptadores.** Las herramientas se definen una vez en el kit; `toAiTools`, `createStoreServer` y `mcpTools` son adaptadores cortos. Cambiar de framework no toca el dominio.
- **Paridad explícita con tu loop.** `runWithAiSdk` fija `stopWhen` y `toolCallConcurrency: 1`, y `toAiTools` devuelve una copia del resultado: cada diferencia con tu loop queda como una decisión escrita.
- **Los errores cruzan dos fronteras sin perderse.** La tienda lanza, el servidor responde `isError`, el cliente vuelve a lanzar y `executeToolCall` produce la observación de siempre.
:::

## Extensiones

- **La era sin estado.** En memoria, cliente y servidor negocian la versión `2025-11-25`. Sirve el mismo servidor con `createMcpHandler` y conecta con negociación automática; `getProtocolEra()` debe devolver `modern`:

```ts
import { createMcpHandler } from '@modelcontextprotocol/server';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const handler = createMcpHandler(() => createStoreServer(store));
const client = new Client(CLIENT_INFO, { versionNegotiation: { mode: 'auto' } });
await client.connect(
  new StreamableHTTPClientTransport(new URL('http://localhost/mcp'), {
    fetch: (input, init) => handler.fetch(new Request(input, init)),
  }),
);
console.log(client.getProtocolEra(), client.getNegotiatedProtocolVersion());
```

- **Recursos.** Expón las políticas de `cargarPoliticas()` con `registerResource`.
- **`ToolLoopAgent`.** Reescribe `runWithAiSdk` con la clase de agente y compara sus valores por defecto.

:::proyecto Lleva la comparación a tu proyecto
Escribe tres conversaciones reales de tu agente como escenarios, córrelas por tu loop y por el framework que evalúas, y compara el estado final. Anota cada diferencia y la opción que la explica: esa lista es tu documento de decisión.
:::
