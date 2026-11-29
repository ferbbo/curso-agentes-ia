---
resumen: Lees el loop, las herramientas y la compactación de Pi, un agente de código en TypeScript, y los comparas con tu propio runAgent.
horas: 2.5
dificultad: moderada
prereqs: [m03, m04, m12]
objetivos:
  - Localizar en el código de Pi el loop, el despacho de herramientas y las salidas del loop.
  - Calcular cuándo se dispara la compactación y explicar qué se conserva y qué se resume.
  - Explicar por qué Pi no trae permisos ni sandbox y dónde se engancha una guarda.
  - Decidir qué piezas de Pi te llevarías a tu agente y cuáles no.
---

## Ficha

| Dato | Valor |
|---|---|
| Repositorio | [earendil-works/pi](https://github.com/earendil-works/pi) (antes `badlogic/pi-mono`) |
| Licencia | MIT |
| Lenguaje | TypeScript. Exige Node.js 22.19 o superior |
| Commit leído | [`741ea77`](https://github.com/earendil-works/pi/commit/741ea775cbcedc2ba0cc464936a8e116eab4e18d), del 29 de noviembre de 2026 (versión 1.7.0) |
| Tamaño del núcleo | `packages/agent/src`: 2.549 líneas (`agent-loop.ts` 952, `agent.ts` 623, `types.ts` 551). El paquete `coding-agent` suma 79.485 |
| Mantenimiento | Activo. Según el README, los issues y PR de contribuidores nuevos se cierran automáticamente por defecto |
| Arquitectura del curso | La 2 del [módulo 1](m01-que-es-un-agente.md): agente único con loop de herramientas |

## Por qué este proyecto

closy-bot no tiene loop: su `ConversationOrchestrator` es código con `if` y `switch`, y el modelo nunca pide una herramienta. Tu `runAgent` del [laboratorio 3](lab03-loop.md) sí lo tiene, pero solo ha corrido en pruebas y ejecuciones cortas. Pi es ese loop sometido a uso real: streaming, mensajes que llegan mientras el agente trabaja, respuestas truncadas, ventanas que se desbordan y sesiones que se reanudan.

Lo lees para ver qué se le añade a un loop cuando deja de ser un ejercicio, y qué se dejó fuera a propósito: el README dice que Pi «skips features like sub-agents and plan mode», y tampoco pide aprobación antes de cada herramienta.

## Mapa de la arquitectura

```mermaid
flowchart TD
  U["Entrada: TUI, print, JSON, RPC o SDK"] --> S["AgentSession"]
  S --> P["buildSystemPromptSections()"]
  S --> L["runLoop()"]
  L --> M["streamAssistantResponse()"]
  M --> D{"¿Hay toolCalls?"}
  D -- "sí" --> H["beforeToolCall, execute, afterToolCall"]
  H --> L
  D -- "no" --> Q{"¿Mensajes en cola?"}
  Q -- "sí" --> L
  Q -- "no" --> E["agent_end"]
  E --> C["_checkCompaction()"]
```

Las rutas y líneas están fijadas al commit de la ficha.

| Concepto del curso | Archivo y función | Módulo |
|---|---|---|
| Loop del agente | `runLoop()` en [`packages/agent/src/agent-loop.ts` L172-L330](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/agent/src/agent-loop.ts#L172-L330) | [3](m03-loop-del-agente.md) |
| Definición de herramientas | Interfaz `AgentTool`, [`types.ts` L478-L511](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/agent/src/types.ts#L478-L511); `createCodingTools()`, [`tools/index.ts` L195-L202](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/coding-agent/src/core/tools/index.ts#L195-L202) | [2](m02-tools-y-salidas-estructuradas.md) |
| Despacho | `executeToolCalls()` y `prepareToolCall()`, [`agent-loop.ts` L518-L779](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/agent/src/agent-loop.ts#L518-L779) | [3](m03-loop-del-agente.md) |
| System prompt | `buildSystemPromptSections()`, [`system-prompt.ts` L128-L192](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/coding-agent/src/core/system-prompt.ts#L128-L192) | [3](m03-loop-del-agente.md) |
| Compactación | `shouldCompact()` y `findCutPoint()` en [`compaction.ts`](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/coding-agent/src/core/compaction/compaction.ts#L267-L270); `_checkCompaction()`, [`agent-session.ts` L3121-L3256](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/coding-agent/src/core/agent-session.ts#L3121-L3256) | [4](m04-contexto.md) |
| Estado | Sesión JSONL en árbol; `CompactionEntry`, [`session-manager.ts` L91-L104](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/coding-agent/src/core/session-manager.ts#L91-L104) | [14](m14-observabilidad-y-confiabilidad.md) |
| Subagentes | Fuera del núcleo; ejemplo en [`examples/extensions/subagent`](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/coding-agent/examples/extensions/subagent/README.md) | [6](m06-multiagente.md) |
| Guardas y permisos | Hooks `beforeToolCall` y `afterToolCall`, [`types.ts` L326-L341](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/agent/src/types.ts#L326-L341); [`docs/security.md`](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/coding-agent/docs/security.md) | [12](m12-seguridad.md) |
| Elección de modelo | `prepareRequest` puede cambiar modelo y nivel de razonamiento antes de cada petición, [`agent-loop.ts` L228-L248](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/agent/src/agent-loop.ts#L228-L248) | [13](m13-costos-y-routing.md) |
| Evals y observabilidad | [`packages/evals`](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/evals/README.md) con `vitest-evals`; [`packages/telemetry`](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/telemetry/README.md), contrato de spans sin exportador | [11](m11-evals.md) y [14](m14-observabilidad-y-confiabilidad.md) |
| Despliegue | CLI de npm con modos interactivo, print, JSON y RPC, más un SDK: [`how-pi-works.md`](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/coding-agent/docs/how-pi-works.md) | [15](m15-despliegue.md) |

## Recorrido guiado

Empieza por `how-pi-works.md` (49 líneas). En cada parada, responde con el archivo abierto antes de comparar.

:::hito `packages/agent/src/agent-loop.ts`: las salidas del loop
Abre [`runLoop()`, L172-L330](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/agent/src/agent-loop.ts#L172-L330), y busca cada `return` y cada `break`.

:::explica ¿Por cuántos caminos termina `runLoop()` y qué condición de parada de tu `runAgent` no aparece?
:::respuesta
Por tres: un mensaje con `stopReason` `"error"` o `"aborted"` (L254-L265); el hook `finishTurn` devuelve `action: "end"` (L298-L301); o la salida natural, sin llamadas a herramientas ni mensajes en cola (L310-L329).

```ts title="packages/agent/src/agent-loop.ts, L187-L192 (commit 741ea77)"
// Outer loop: continues when queued follow-up messages arrive after agent would stop
while (true) {
	let hasMoreToolCalls = true;

	// Inner loop: process tool calls and steering messages
	while (hasMoreToolCalls || pendingMessages.length > 0) {
```

Falta el tope de pasos: buscar `maxSteps` o `maxTurns` en `packages/agent/src` y en `packages/coding-agent/src` no devuelve nada. Una ejecución larga la corta la persona con la señal de cancelación. El bucle externo tampoco está en tu laboratorio: deja entrar lo que el usuario escribe a mitad de ejecución sin reiniciar el loop.
:::
:::
:::

:::hito `packages/agent/src/agent-loop.ts`: paralelo o en secuencia
Lee [`executeToolCalls()`, L518-L533](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/agent/src/agent-loop.ts#L518-L533), y `executeToolCallsParallel()` (L592-L660).

:::predice El modelo pide tres herramientas en un mensaje y una declara `executionMode: "sequential"`. ¿Cómo se ejecutan las otras dos?
:::respuesta
También en secuencia: una herramienta secuencial vuelve secuencial todo el lote.

```ts title="packages/agent/src/agent-loop.ts, L526-L532 (commit 741ea77)"
const hasSequentialToolCall = toolCalls.some(
	(tc) => currentContext.tools?.find((t) => t.name === tc.name)?.executionMode === "sequential",
);
if (config.toolExecution === "sequential" || hasSequentialToolCall) {
	return executeToolCallsSequential(currentContext, assistantMessage, toolCalls, config, signal, emit);
}
return executeToolCallsParallel(currentContext, assistantMessage, toolCalls, config, signal, emit);
```

En el modo paralelo, el predeterminado, la preparación de cada llamada (validación y `beforeToolCall`) ocurre en orden; solo la ejecución va en `Promise.all`, y los resultados se anexan en el orden en que el modelo los pidió.
:::
:::
:::

:::hito `packages/agent/src/types.ts` y `tools/bash.ts`: el contrato de una herramienta
Lee [`AgentTool`, L478-L511](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/agent/src/types.ts#L478-L511), el esquema de [`bash`, L39-L42](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/coding-agent/src/core/tools/bash.ts#L39-L42), y `prepareToolCall()` en `agent-loop.ts` (L708-L779).

:::explica ¿Qué recibe el modelo si pide una herramienta que no existe, manda argumentos inválidos o la herramienta lanza una excepción?
:::respuesta
En los tres casos, un resultado con `isError: true` y el texto del error; el loop nunca lanza. Es tu `executeToolCall` del [laboratorio 2](lab02-tools.md).

```ts title="packages/coding-agent/src/core/tools/bash.ts, L39-L42 (commit 741ea77)"
const bashSchema = Type.Object({
	command: Type.String({ description: "Shell command to execute" }),
	timeout: Type.Optional(Type.Number({ description: "Timeout in seconds (optional, no default timeout)" })),
});
```

Hay un cuarto caso que tu laboratorio no cubre: si la respuesta se cortó por el límite de tokens de salida (`stopReason === "length"`), Pi no ejecuta ninguna llamada de ese mensaje y pide repetirlas, porque los argumentos pueden estar truncados (L273-L279 y L488-L513).
:::
:::
:::

:::hito `packages/coding-agent/src/core/system-prompt.ts`: el prompt por secciones
Lee [`buildSystemPromptSections()`, L128-L192](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/coding-agent/src/core/system-prompt.ts#L128-L192).

:::explica ¿Qué secciones lleva el prompt, en qué orden, y por dónde entra el `AGENTS.md` de tu repositorio?
:::respuesta
Un preámbulo de una frase y, envueltas en etiquetas con su nombre, `tools`, `rules`, `docs`, `addendum`, `project_context`, `skills` y `cwd`.

```ts title="packages/coding-agent/src/core/system-prompt.ts, L155-L156 (commit 741ea77)"
promptSections.preamble =
	"You are a coding assistant running inside pi, a coding agent harness. Help users inspect files, run commands, and modify code.";
```

Tu archivo entra en `project_context`: por cada carpeta se carga el primero que exista de `AGENTS.override.md`, `AGENTS.md`, `AGENTS.MD`, `CLAUDE.md`, `CLAUDE.MD` (`resource-loader.ts`, L214-L233). El prompt base es corto; lo específico llega por archivos de contexto.
:::
:::
:::

:::hito `packages/coding-agent/src/core/compaction/compaction.ts`: cuándo y dónde se corta
Lee `shouldCompact()` (L267-L270), `isCutPointMessage()` (L353-L366) y [`findCutPoint()`, L448-L503](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/coding-agent/src/core/compaction/compaction.ts#L448-L503), con [`docs/compaction.md`](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/coding-agent/docs/compaction.md) al lado.

:::predice Con una ventana de 200.000 tokens, ¿desde cuántos tokens se compacta, cuánto queda sin resumir y por qué el corte nunca cae en un resultado de herramienta?
:::respuesta
Se compacta al pasar de 183.616 tokens: 200.000 menos `reserveTokens`.

```ts title="packages/coding-agent/src/core/compaction/compaction.ts, L126-L130 y L267-L270 (commit 741ea77)"
export const DEFAULT_COMPACTION_SETTINGS: CompactionSettings = {
	enabled: true,
	reserveTokens: 16384,
	keepRecentTokens: 20000,
};

export function shouldCompact(contextTokens: number, contextWindow: number, settings: CompactionSettings): boolean {
	if (!settings.enabled) return false;
	return contextTokens > contextWindow - settings.reserveTokens;
}
```

`findCutPoint()` recorre las entradas desde la más nueva hasta acumular unos 20.000 tokens estimados y corta ahí; lo anterior se resume. `isCutPointMessage()` devuelve `false` para `toolResult`, así que ningún par llamada-resultado queda huérfano: la invariante de tu `fitToBudget` del [laboratorio 4](lab04-contexto.md). El resumen sigue un formato fijo (`SUMMARIZATION_PROMPT`, L509-L540): objetivo, restricciones, progreso, decisiones, próximos pasos y contexto crítico.
:::
:::
:::

:::hito `docs/security.md` y `examples/extensions/permission-gate.ts`: dónde va una guarda
Lee [`security.md`](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/coding-agent/docs/security.md) hasta «Understand project trust» y [`permission-gate.ts`](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/coding-agent/examples/extensions/permission-gate.ts) (34 líneas).

:::explica ¿Dónde engancharías en Pi tu política de aprobación del laboratorio 7 y qué recibe el modelo cuando bloqueas?
:::respuesta
En el evento `tool_call` de una extensión, que `AgentSession` conecta al hook `beforeToolCall` (`agent-session.ts`, L718-L734). Con `{ block: true, reason }` la herramienta no se ejecuta y el modelo recibe el motivo como resultado con error (`agent-loop.ts`, L754-L763).

```ts title="packages/coding-agent/examples/extensions/permission-gate.ts, L20-L23 (commit 741ea77)"
if (!ctx.hasUI) {
	// In non-interactive mode, block by default
	return { block: true, reason: "Dangerous command blocked (no UI for confirmation)" };
}
```

El ejemplo compara el comando con tres expresiones regulares. La documentación no lo trata como frontera: «Watching the transcript, using project trust, and reviewing changes do not create a security boundary». Recomienda correr Pi dentro de un contenedor o una máquina virtual.
:::
:::
:::

## Decisiones de diseño y sus costos

**Loop sin tope de pasos.** Gana sesiones largas y un loop con menos parámetros. Cede control de costo: quien quiera un presupuesto lo construye con `finishTurn`. En un servicio sin una persona mirando, las paradas del [módulo 3](m03-loop-del-agente.md) siguen siendo obligatorias.

**La compactación resume y no borra.** La entrada `compaction` guarda el resumen y un `firstKeptEntryId`; según `how-pi-works.md`, «The original entries remain in the session tree». Además hay un segundo disparador: si el proveedor rechaza la petición por desborde, Pi compacta y reintenta una sola vez (`agent-session.ts`, L3189-L3214). Gana auditoría y tolerancia a conteos imprecisos. Cede una llamada más al modelo, la pérdida de detalle de todo resumen ([módulo 4](m04-contexto.md)) y complejidad: `agent-session.ts` mide 4.579 líneas.

**Sin permisos en el harness.** Gana un flujo sin fatiga de aprobación ([módulo 7](m07-planes-y-humanos.md)). Cede seguridad por defecto: el aislamiento queda a cargo de quien lo instala ([módulo 12](m12-seguridad.md)).

**Subagentes como extensión.** El ejemplo lanza cada subagente como otro proceso `pi`. Gana un núcleo estable y contexto aislado de verdad. Cede comodidad: orquestar, limitar y consolidar resultados lo escribes tú ([módulo 6](m06-multiagente.md)).

## Debilidades y críticas

- **No pide permiso antes de usar herramientas, por diseño.** Según `security.md`, Pi lee, modifica y ejecuta con los permisos de la cuenta que lo inició. La crítica externa apunta a lo mismo: un artículo se titula «Pi never asks permission before it touches your files».
- **Los archivos de contexto se cargan aunque rechaces la confianza del proyecto.** La documentación pide tratar `AGENTS.md` y `CLAUDE.md` como entrada no confiable: es la inyección indirecta del [módulo 12](m12-seguridad.md).
- **Ya no es pequeño.** El monorepo tiene 12 paquetes, entre ellos `mcp`, `codemode` y `durable`. El loop son 952 líneas; la sesión que lo envuelve, 4.579.
- **Contribuir es difícil a propósito.** `CONTRIBUTING.md` advierte que «PRs that bloat the core will likely be rejected».

## Compáralo con closy-bot y con Mostrador

| | Pi | closy-bot | Mostrador |
|---|---|---|---|
| Quién decide el siguiente paso | El modelo, en cada vuelta | El código: router de reglas y flujos deterministas | El modelo, dentro de `maxSteps` y un presupuesto de tokens |
| Herramientas | `read`, `bash`, `edit` y `write` por defecto | Ninguna: no hay tool calling | Las de la tienda, con Zod |
| Contexto | Resumen estructurado cerca del límite; sesión en JSONL | Solo system prompt y mensaje actual | `fitToBudget`: limpia resultados viejos y compacta |
| Acciones de riesgo | Sin aprobación por defecto; hook para añadirla | Las transacciones no pasan por el modelo; handoff a humano | Herramientas `risky` con pausa y reanudación |

## Cierre

:::quiz
P: Vas a usar `packages/agent` en un worker que atiende clientes sin nadie mirando. ¿Qué añades primero?
- [x] Un límite de pasos y de tokens, por ejemplo desde `finishTurn` :: El loop solo termina por parada natural, error o cancelación; sin una persona que cancele, el tope va en código.
- [ ] Nada: el bucle interno ya limita las vueltas :: El bucle interno sigue mientras haya llamadas o mensajes pendientes; no cuenta vueltas.
- [ ] Desactivar la ejecución en paralelo :: El paralelismo cambia el orden de ejecución, no la duración de la sesión.

P: Una respuesta llega con `stopReason: "length"` y dos llamadas a herramientas. ¿Qué hace Pi?
- [ ] Ejecuta las dos si el JSON de los argumentos se pudo analizar :: Un JSON analizable puede estar incompleto; por eso Pi no lo arriesga.
- [x] No ejecuta ninguna y devuelve un error por cada una para que el modelo las repita :: `failToolCallsFromTruncatedMessage()` trata todo el mensaje como posiblemente truncado.
- [ ] Termina la sesión con error :: El loop continúa; el error vuelve al modelo como observación.

P: Tras una compactación quieres ver qué devolvió una herramienta hace dos horas. ¿Dónde está?
- [ ] En ningún lado: el resumen reemplazó los mensajes :: El resumen reemplaza lo que ve el modelo, no lo que guarda la sesión.
- [x] En el archivo de sesión, que conserva las entradas originales :: La entrada `compaction` solo marca con `firstKeptEntryId` desde dónde se sigue enviando.
- [ ] En el resumen, que copia los resultados :: El resumen recoge objetivo, progreso y decisiones; no copia resultados.

P: Instalas una extensión como `permission-gate.ts`. ¿Qué es cierto?
- [ ] Ningún comando peligroso puede ejecutarse :: Son tres expresiones regulares sobre el texto del comando, no un aislamiento.
- [ ] El modelo no se entera de los bloqueos :: El motivo vuelve como resultado con error y el modelo puede cambiar de plan.
- [x] Tienes una compuerta de aprobación; la frontera sigue siendo el contenedor :: Es lo que dice `security.md`: revisar y aprobar no crea una frontera de seguridad.
:::

:::tarjetas
P: ¿Qué añade el bucle externo de `runLoop()` de Pi a un loop de herramientas básico?
R: Revisa la cola de mensajes de seguimiento cuando el agente iba a detenerse; si hay alguno, vuelve al bucle interno.

P: ¿Cuál es la condición de compactación de Pi?
R: `contextTokens > contextWindow - reserveTokens`, con 16.384 de reserva por defecto; quedan sin resumir unos 20.000 tokens recientes.

P: ¿Por qué `findCutPoint()` nunca corta en un `toolResult`?
R: Para no separar un resultado de la llamada que lo pidió.

P: ¿Dónde se engancha una aprobación en Pi?
R: En el evento `tool_call` de una extensión, que llega al hook `beforeToolCall`; `{ block: true, reason }` devuelve el motivo al modelo como error.

P: ¿Cómo implementa Pi los subagentes?
R: No están en el núcleo; el ejemplo de extensión lanza cada uno como un proceso `pi` aparte con contexto propio.
:::

:::checklist
- Señalo las tres salidas de `runLoop()` y la parada del módulo 3 que falta
- Explico cuándo un lote de herramientas corre en paralelo y cuándo en secuencia
- Calculo el umbral de compactación para una ventana dada y digo qué se conserva
- Explico por qué Pi no pide permisos y dónde pondría una guarda
:::

:::proyecto Qué te llevarías a tu proyecto
Elige una pieza y escríbela en tu agente, con su prueba: no ejecutar las llamadas de un mensaje truncado; el resumen de compactación con formato fijo, guardado como una entrada más en vez de borrar el historial; o un hook `beforeToolCall` que bloquee con un motivo legible para el modelo.

Anota también qué no te llevas: en un bot de WhatsApp, «sin permisos y dentro de un contenedor» no reemplaza la autorización dentro de cada herramienta.
:::

:::fuentes
- [earendil-works/pi en el commit 741ea77](https://github.com/earendil-works/pi/tree/741ea775cbcedc2ba0cc464936a8e116eab4e18d), Earendil Inc., 29 de noviembre de 2026: código, README, `CONTRIBUTING.md` y documentación citados.
- [`how-pi-works.md`](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/coding-agent/docs/how-pi-works.md), [`compaction.md`](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/coding-agent/docs/compaction.md) y [`security.md`](https://github.com/earendil-works/pi/blob/741ea775cbcedc2ba0cc464936a8e116eab4e18d/packages/coding-agent/docs/security.md), mismo commit.
- [Pi never asks permission before it touches your files](https://botmonster.com/ai/pi-never-asks-permission-before-touching-your-files/), Botmonster.
:::
