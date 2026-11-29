---
resumen: Lees un agente que responde sobre documentación con grep, find y cat en un sandbox, sin embeddings, y un router que fija su presupuesto de pasos.
horas: 2.5
dificultad: moderada
prereqs: [m05, m09, m12, m13]
objetivos:
  - Localizar el router de complejidad y explicar qué decide de verdad en cada ruta de entrada.
  - Calcular en qué paso el agente pierde las herramientas y queda obligado a responder.
  - Comparar la poda de contexto de este proyecto con la compactación con resumen.
  - Explicar por qué una lista de comandos permitidos no basta para un shell de solo lectura.
---

## Ficha

| Dato | Valor |
|---|---|
| Repositorio | [vercel-labs/knowledge-agent-template](https://github.com/vercel-labs/knowledge-agent-template) |
| Licencia | MIT |
| Lenguaje | TypeScript: Nuxt 4, Bun y Vercel AI SDK (`ai` ^6.0.85, verificado en noviembre de 2026) |
| Commit leído | [`fab8f30`](https://github.com/vercel-labs/knowledge-agent-template/commit/fab8f3076de22e79f731525456c1151efa6f48de), del 11 de noviembre de 2026 |
| Tamaño del núcleo | `packages/` (agente, SDK y GitHub): 3.005 líneas. La aplicación Nuxt suma 16.352 más |
| Mantenimiento | Activo; es una plantilla de `vercel-labs` y sus paquetes van en versión 0.1 |
| Arquitectura del curso | Dos del [módulo 1](m01-que-es-un-agente.md) combinadas: un router (la 1) delante de un agente único con loop de herramientas (la 2) |

## Por qué este proyecto

Como closy-bot, clasifica el mensaje antes de actuar y valida el resultado contra una lista cerrada. La diferencia está en qué se enruta. closy-bot enruta el flujo de negocio; este proyecto enruta el presupuesto de cómputo, es decir, cuántos pasos puede dar el agente.

También le discute a tu RAG híbrido del [módulo 8](m08-rag.md): su README promete «No vector database. No chunking pipeline. No embedding model». La búsqueda es un shell que el agente usa las veces que necesite ([módulo 9](m09-rag-agentico-y-memoria.md)), y ese shell exige una guarda que vale la pena leer.

## Mapa de la arquitectura

```mermaid
flowchart TD
  Q["Pregunta"] --> R["routeQuestion: modelo barato"]
  R --> P["prepareCall: maxSteps, prompt y modelo"]
  P --> L["ToolLoopAgent"]
  L --> S["prepareStep: compactContext y shouldForceTextOnlyStep"]
  S -- "con herramientas" --> T["bash y bash_batch"]
  T --> V["validateShellCommand"]
  V --> X["Sandbox: grep, find, cat"]
  X --> L
  S -- "sin herramientas" --> A["Respuesta con citas"]
```

Rutas y líneas están fijadas al commit de la ficha.

| Concepto del curso | Archivo y función | Módulo |
|---|---|---|
| Router | `routeQuestion()` en [`packages/agent/src/router/route-question.ts`](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/packages/agent/src/router/route-question.ts#L20-L57); esquema en [`router/schema.ts` L7-L33](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/packages/agent/src/router/schema.ts#L7-L33) | [5](m05-workflows.md) y [13](m13-costos-y-routing.md) |
| Loop del agente | `createSourceAgent()` instancia `ToolLoopAgent` del AI SDK: [`agents/source.ts`](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/packages/agent/src/agents/source.ts#L31-L105) | [3](m03-loop-del-agente.md) y [10](m10-frameworks-y-protocolos.md) |
| Herramientas | `createBashTool()` y `createBashBatchTool()` en [`packages/sdk/src/tools/shell.ts`](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/packages/sdk/src/tools/shell.ts); [`web-search.ts`](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/packages/agent/src/tools/web-search.ts) | [2](m02-tools-y-salidas-estructuradas.md) y [9](m09-rag-agentico-y-memoria.md) |
| System prompt | `BASE_SYSTEM_PROMPT` en [`prompts/chat.ts` L47-L130](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/packages/agent/src/prompts/chat.ts#L47-L130); `applyComplexity()` en [`prompts/shared.ts` L50-L58](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/packages/agent/src/prompts/shared.ts#L50-L58) | [8](m08-rag.md) |
| Contexto | `compactContext()` en [`core/context.ts`](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/packages/agent/src/core/context.ts) | [4](m04-contexto.md) |
| Condición de parada | `shouldForceTextOnlyStep()` en [`core/policy.ts` L17-L36](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/packages/agent/src/core/policy.ts#L17-L36) | [3](m03-loop-del-agente.md) |
| Subagentes | No hay; [`agents/admin.ts`](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/packages/agent/src/agents/admin.ts) es otro agente, independiente, para administración | [6](m06-multiagente.md) |
| Guardas | `validateShellCommand()` en [`packages/sdk/src/shell-policy.ts` L518-L541](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/packages/sdk/src/shell-policy.ts#L518-L541) | [12](m12-seguridad.md) |
| Modelos y fallback | `MODEL_FALLBACKS` en [`router/schema.ts` L35-L40](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/packages/agent/src/router/schema.ts#L35-L40); límite diario por usuario en [`rate-limit.ts`](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/apps/app/server/utils/rate-limit.ts) | [13](m13-costos-y-routing.md) |
| Evals y observabilidad | Sin evals; una sola prueba, `shell-policy.test.ts`. Eventos `router.decision` y `agent.force_text_step` con `evlog` | [11](m11-evals.md) y [14](m14-observabilidad-y-confiabilidad.md) |
| Despliegue | Nuxt en Vercel con NuxtHub y Vercel Sandbox: [`docs/ARCHITECTURE.md`](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/docs/ARCHITECTURE.md) | [15](m15-despliegue.md) |

## Recorrido guiado

:::hito `packages/agent/src/router/route-question.ts`: qué devuelve el router
Lee [`routeQuestion()`, L20-L57](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/packages/agent/src/router/route-question.ts#L20-L57), y el esquema en [`schema.ts` L7-L33](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/packages/agent/src/router/schema.ts#L7-L33).

:::explica ¿Qué decide el router, con qué modelo, y qué pasa si la llamada falla o no devuelve salida?
:::respuesta
Devuelve un objeto validado con Zod: complejidad, pasos máximos, modelo y una explicación corta. Lo produce `google/gemini-2.5-flash-lite` (`ROUTER_MODEL`).

```ts title="packages/agent/src/router/schema.ts, L7-L12 (commit fab8f30)"
export const agentConfigSchema = z.object({
  complexity: z.enum(['trivial', 'simple', 'moderate', 'complex'])
    .describe('trivial=greeting, simple=single lookup, moderate=multi-search, complex=deep analysis'),

  maxSteps: z.number().min(1).max(30)
    .describe('Agent iterations: 4 trivial, 8 simple, 15 moderate, 25 complex'),
```

Sin pregunta, sin salida o con excepción, devuelve `getDefaultConfig()`: `moderate`, 15 pasos. El router nunca tumba la petición: lista cerrada y valor por defecto, como en el [módulo 5](m05-workflows.md).
:::
:::
:::

:::hito `packages/agent/src/agents/source.ts`: quién elige el modelo
Lee `prepareCall`, [L49-L82](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/packages/agent/src/agents/source.ts#L49-L82), y busca dónde se usa `routerConfig`.

:::predice En el chat web, el router clasifica una pregunta como `complex` y propone `anthropic/claude-opus-4.6`. ¿Qué modelo responde?
:::respuesta
El que venía en la petición o el configurado por el administrador, no el del router:

```ts title="packages/agent/src/agents/source.ts, L58-L59 (commit fab8f30)"
const effectiveMaxSteps = Math.round(routerConfig.maxSteps * agentConfig.maxStepsMultiplier)
const effectiveModel = modelOverride ?? agentConfig.defaultModel ?? defaultModel
```

En esta función `routerConfig.model` no se lee. El endpoint del chat pasa como `defaultModel` el modelo que envía el cliente ([`chats/[id].post.ts` L104-L108](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/apps/app/server/api/chats/%5Bid%5D.post.ts#L104-L108)). El modelo del router solo se usa en los bots de GitHub y Discord, y solo si no hay uno configurado: `agentConfig.defaultModel || routerConfig.model` ([`bot/ai.ts` L89](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/apps/app/server/utils/bot/ai.ts#L89)).

En el chat, entonces, el router gobierna `maxSteps` y las pistas de búsqueda que `applyComplexity()` añade al prompt. `docs/ARCHITECTURE.md` dice que el router selecciona el modelo; en este commit solo ocurre en una de las dos rutas. Cuando documentación y código discrepan, manda el código.
:::
:::
:::

:::hito `packages/agent/src/core/policy.ts`: obligar a responder
Lee [`shouldForceTextOnlyStep()`, L17-L36](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/packages/agent/src/core/policy.ts#L17-L36), y cómo la usa `prepareStep` en `source.ts` (L83-L101).

:::predice Con `maxSteps` en 8, el agente lleva cuatro pasos seguidos llamando a `bash_batch`. ¿Qué ocurre en el quinto?
:::respuesta
Se queda sin herramientas. `stepNumber` empieza en cero (el registro escribe `stepNumber + 1`), así que el quinto paso es el 4: alcanza el umbral `Math.max(3, Math.floor(8 * 0.6))` y la racha es de cuatro.

```ts title="packages/agent/src/core/policy.ts, L26-L33 (commit fab8f30)"
// Always reserve the last 2 steps for final user-facing output.
if (stepNumber >= maxSteps - 2) return true

const toolStreak = countConsecutiveToolSteps(steps)
const pastMidpoint = stepNumber >= Math.max(3, Math.floor(maxSteps * 0.6))

// If the model is stuck in a tool-only streak deep in the loop, force synthesis.
if (pastMidpoint && toolStreak >= 4) return true
```

`prepareStep` devuelve entonces `tools: {}` y `toolChoice: 'none'`: al modelo solo le queda escribir. Un tope de pasos simple, como el del [módulo 3](m03-loop-del-agente.md), corta el loop aunque no haya respuesta; aquí el tope se convierte en una respuesta con lo encontrado.
:::
:::
:::

:::hito `packages/agent/src/core/context.ts`: podar sin resumir
Lee [`compactContext()`](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/packages/agent/src/core/context.ts#L3-L60), completa: son 60 líneas.

:::explica ¿Qué tres condiciones deben cumplirse para que se pode algo, qué se elimina y en qué se diferencia de tu `fitToBudget`?
:::respuesta
Que el último paso haya consumido más de 40.000 tokens de entrada, que exista un punto de corte y que el ahorro estimado llegue a 20.000 tokens.

```ts title="packages/agent/src/core/context.ts, L18-L20 y L47-L48 (commit fab8f30)"
const lastStep = steps[steps.length - 1]
const currentTokens = lastStep?.usage?.inputTokens ?? 0
if (currentTokens <= tokenThreshold) return messages

const estimatedSavings = Math.ceil(toolChars / 4)
if (estimatedSavings < minTrimSavings) return messages
```

El corte es el tercer mensaje de usuario contando desde el final. Lo anterior pierde sus llamadas y resultados de herramientas con `pruneMessages`; el texto queda. No hay resumen ni llamada al modelo: es la limpieza de resultados viejos del [módulo 4](m04-contexto.md) sin la compactación de tu [laboratorio 4](lab04-contexto.md).

Fíjate en L34: si ese tercer mensaje es el primero de la conversación, o no existe, la función devuelve todo intacto. Durante las tres primeras preguntas no se poda nada.
:::
:::
:::

:::hito `packages/sdk/src/shell-policy.ts`: un shell de solo lectura
Lee la tabla `COMMAND_POLICIES` (L95-L157), [`validateShellCommand()`, L518-L541](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/packages/sdk/src/shell-policy.ts#L518-L541), y el endpoint [`sandbox/shell.post.ts`](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/apps/app/server/api/sandbox/shell.post.ts#L18-L31).

:::explica ¿Por qué no basta una lista de nombres de comandos permitidos, y qué cadena termina ejecutándose en el sandbox?
:::respuesta
Porque un comando permitido puede lanzar otro o escribir: `awk 'BEGIN{system("id")}'` es un `awk` válido. Por eso quedan fuera `awk`, `sed` y `xargs`, y cada comando admitido tiene su lista de opciones (`find` sin `-exec` ni `-delete`). La línea se divide en etapas y argumentos, se rechazan redirecciones y sustituciones, y se reconstruye con cada argumento entre comillas simples:

```ts title="packages/sdk/src/shell-policy.ts, L536-L540 (commit fab8f30)"
const sanitized = stages
  .map(stage => stage.map(quoteToken).join(' '))
  .reduce((line, stage, index) => `${line} ${separators[index - 1]!} ${stage}`)

return { ok: true, command: sanitized }
```

El servidor ejecuta esa cadena, nunca la que recibió (`shell.post.ts`, L18-L31 y L67-L71). La herramienta valida también antes de llamar al servidor y, si falla, devuelve el motivo al modelo (`tools/shell.ts`, L21-L35). La razón está en `docs/ARCHITECTURE.md`: el sandbox se comparte entre usuarios, así que una escritura afectaría lo que leen los demás. Es mínimo privilegio dentro de la herramienta ([módulo 12](m12-seguridad.md)).
:::
:::
:::

:::hito `packages/agent/src/prompts/chat.ts`: lo que el prompt pide y nadie comprueba
Lee `BASE_SYSTEM_PROMPT`, [L47-L130](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/packages/agent/src/prompts/chat.ts#L47-L130), y busca en `packages/agent/src` código que revise la respuesta final.

:::explica ¿Qué reglas de fidelidad, citas y abstención tiene el agente, y cuáles se verifican en código?
:::respuesta
Las tres están en el prompt y ninguna se verifica:

```text title="packages/agent/src/prompts/chat.ts, L52-L55 (commit fab8f30)"
Your training data may be outdated. ONLY answer based on what you find in the sources.
- If you can't find information, say "I couldn't find this in the available sources"
- NEVER make up information or guess — only state what you found
- Always cite the source file path when quoting content
```

En `packages/agent/src` no hay guarda de salida que compruebe que las rutas citadas existan, y el repositorio no trae evals que midan la fidelidad ([módulo 8](m08-rag.md)). El presupuesto de pasos, en cambio, está en el prompt y en el código. Un detalle más: el prompt nombra la herramienta `search_web` (L110) y el agente la registra como `web_search` (`source.ts`, L77).
:::
:::
:::

## Decisiones de diseño y sus costos

**Archivos y `grep` en vez de embeddings.** Gana no tener índice que mantener y resultados que se explican solos: ves qué comando encontró qué archivo. Cede varias vueltas de modelo por pregunta, búsqueda solo léxica y un sandbox que operar. No es binario ([módulo 9](m09-rag-agentico-y-memoria.md)).

**El router asigna presupuesto.** Gana gastar pocos pasos en saludos y muchos en depuración. Cede una llamada adicional por pregunta y una clasificación que puede fallar; por eso existe el valor por defecto ([módulo 13](m13-costos-y-routing.md)).

**Podar sin resumir.** Gana costo cero y ningún resumen infiel. Cede memoria: lo que el agente leyó en turnos viejos desaparece y, si lo necesita, vuelve a buscar ([módulo 4](m04-contexto.md)).

**Guarda sintáctica en vez de un sandbox por usuario.** Gana reutilizar sandboxes entre usuarios. Cede 541 líneas de analizador que mantener y comodidad: sin `sed`, sin `awk`, sin expansión de comodines ([módulo 12](m12-seguridad.md)).

## Debilidades y críticas

- **La evidencia de que `grep` basta viene del fabricante.** El respaldo publicado es un artículo del propio Vercel; el repositorio no incluye evals de recuperación ni comparación con embeddings.
- **Una sola prueba automatizada.** `shell-policy.test.ts`, de 159 líneas. El router, la política de pasos y la poda no tienen pruebas.
- **Documentación y código discrepan** sobre quién elige el modelo.
- **El sandbox es compartido** y, según `docs/ARCHITECTURE.md`, su sistema de archivos admite escritura; solo la política de comandos lo mantiene de solo lectura.
- **Acoplado a Vercel.** AI Gateway, Vercel Sandbox y NuxtHub; los identificadores de modelo están escritos en el esquema del router.

## Compáralo con closy-bot y con Mostrador

| | Knowledge Agent | closy-bot | Mostrador |
|---|---|---|---|
| Qué se enruta | Pasos máximos y pistas de búsqueda | El flujo de negocio, por intent | El modelo, en tu `RoutingClient` |
| Si el router falla | Configuración por defecto | Reglas primero; el modelo solo si dudan | Fallback entre modelos |
| Recuperación | `grep`, `find` y `cat` como herramienta | Búsqueda de texto de Postgres que alimenta plantillas; nada llega al prompt | Híbrida con vectores y texto; `buscar_politicas` como herramienta |
| Contexto | Poda resultados de herramientas viejos | El modelo no recibe historial | Limpia y compacta con resumen |
| Guardas | Validación sintáctica del shell | Filtro de expresiones regulares sobre la salida | Autorización dentro de la herramienta y guardas de entrada y salida |

## Cierre

:::quiz
P: Tu agente de soporte agota sus pasos buscando y a veces termina sin responder. ¿Qué idea de este proyecto lo resuelve?
- [ ] Subir `maxSteps` :: Sube el costo y el agente puede seguir buscando hasta el nuevo tope.
- [x] Quitarle las herramientas en los últimos pasos para forzar una respuesta :: Es `shouldForceTextOnlyStep()`: el tope se vuelve una respuesta con lo encontrado.
- [ ] Añadir un router de complejidad :: El router fija el presupuesto; no garantiza que el último paso sea texto.

P: Quieres darle a tu agente un shell de solo lectura sobre documentos. ¿Qué diseño es el más sólido?
- [ ] Una lista de comandos prohibidos como `rm` y `sudo` :: Todo lo que no anticipaste queda permitido.
- [ ] Una lista de nombres permitidos como `grep`, `awk` y `cat` :: `awk` puede ejecutar otros programas; el nombre no limita lo que hace.
- [x] Analizar la línea, validar cada comando con sus opciones y ejecutar la versión reconstruida :: Así los argumentos no reabren el shell ni activan opciones de escritura.

P: Una conversación de dos preguntas acumula 90.000 tokens de resultados de `cat`. ¿Qué hace `compactContext()`?
- [ ] Poda los resultados porque superó 40.000 tokens :: Superar el umbral es solo la primera de tres condiciones.
- [x] Nada: no hay un tercer mensaje de usuario desde el final que marque el corte :: `cutoffIndex` queda en 0 y la función devuelve los mensajes intactos.
- [ ] Resume los resultados con el modelo barato :: Esta función nunca llama a un modelo.

P: ¿Cuándo preferirías tu RAG híbrido del laboratorio 8 a la búsqueda con `grep` de este proyecto?
- [x] Cuando los usuarios preguntan con palabras distintas a las de los documentos :: La búsqueda léxica depende de acertar el término, y cada reformulación es otro paso del agente.
- [ ] Nunca: sin embeddings siempre hay menos infraestructura :: Aquí hay un sandbox, un analizador de comandos y más pasos por pregunta.
- [ ] Cuando la documentación cambia cada día :: Ese caso favorece a los archivos: no hay índice que regenerar.
:::

:::tarjetas
P: ¿Qué enruta el router de Knowledge Agent en el chat web?
R: El presupuesto de pasos y las pistas de búsqueda del prompt; el modelo lo fijan la petición o la configuración.

P: ¿Cuándo le quita las herramientas al agente `shouldForceTextOnlyStep()`?
R: En los dos últimos pasos siempre, y antes si pasó el 60 % del presupuesto con cuatro pasos seguidos de solo herramientas.

P: ¿Qué hace `compactContext()` y qué no hace?
R: Elimina llamadas y resultados de herramientas anteriores a los tres últimos mensajes de usuario; no resume ni llama a un modelo.

P: ¿Por qué `validateShellCommand()` reconstruye la línea?
R: Para ejecutar una cadena con cada argumento entre comillas, sin comandos anidados, en vez de la que escribió el modelo.

P: ¿Qué parte del comportamiento de Knowledge Agent depende solo del prompt?
R: Responder solo con las fuentes, citar la ruta del archivo y abstenerse; ningún código lo comprueba.
:::

:::checklist
- Explico qué decide el router en el chat y qué decide en los bots
- Calculo en qué paso se fuerza la respuesta para un `maxSteps` dado
- Comparo podar con resumir y digo cuándo usaría cada una
- Explico por qué la política del shell valida opciones y reconstruye la línea
:::

:::proyecto Qué te llevarías a tu proyecto
Dos piezas caben en casi cualquier agente: reservar los últimos pasos para una respuesta sin herramientas, y un valor por defecto para cuando el router falla. Añade una al tuyo, con su prueba.

Si piensas reemplazar tu RAG por búsqueda sobre archivos, mídelo antes con el conjunto dorado del [laboratorio 8](lab08-rag.md): recall, pasos por pregunta y costo.
:::

:::fuentes
- [vercel-labs/knowledge-agent-template en el commit fab8f30](https://github.com/vercel-labs/knowledge-agent-template/tree/fab8f3076de22e79f731525456c1151efa6f48de), Vercel, 11 de noviembre de 2026: código citado.
- [README](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/README.md) y [`docs/ARCHITECTURE.md`](https://github.com/vercel-labs/knowledge-agent-template/blob/fab8f3076de22e79f731525456c1151efa6f48de/docs/ARCHITECTURE.md), mismo commit.
- [Build knowledge agents without embeddings](https://vercel.com/blog/build-knowledge-agents-without-embeddings), blog de Vercel.
:::
