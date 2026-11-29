---
resumen: Construyes la herramienta delegar, un orquestador que sintetiza resúmenes de subagentes aislados y un handoff mínimo de triaje a especialista.
horas: 3.5
dificultad: difícil
prereqs: [m06]
entregable: Un orquestador con subagentes en paralelo y un handoff, con topes en código y 27 pruebas que demuestran el aislamiento de contexto.
objetivos:
  - Lanzar un subagente con contexto limpio, herramientas restringidas y tope de pasos
  - Implementar `delegar` para ejecutar varios encargos a la vez y devolver solo resúmenes
  - Demostrar con pruebas que los contextos del orquestador y de los subagentes no se mezclan
  - Implementar un handoff como herramienta de transferencia con tope en código
---

Laura pregunta tres cosas a la vez, y responderlas con un solo agente le llena el contexto de políticas y fichas de producto. Vas a construir un orquestador que reparte esas consultas entre subagentes de solo lectura y redacta con sus resúmenes, y un handoff de triaje a especialista. Las pruebas miran qué mensajes vio cada modelo.

## Antes de empezar

Viene resuelto en `labs/06-orquestador/src/shared.ts`:

- `DEFAULT_LIMITS` y `subagentTypes(store)`: tres tipos de subagente (`pedidos`, `catalogo`, `politicas`), todos de lectura.
- `renderBrief`, que convierte un encargo en el mensaje inicial del subagente; `condense`, que acota un texto, y `orchestratorSystem`.
- Para el handoff: `serviceAgents(store)`, con triaje y dos especialistas, y `transferSchema`.

Tú escribes `delegate.ts`, `orchestrator.ts` y `handoff.ts`. En los hitos 1 a 3 reutilizas `runAgent` del kit; en el 4 escribes un loop propio, porque el agente activo cambia.

```bash
cd labs
pnpm test 06-orquestador
```

El fallo inicial esperado: 27 pruebas en rojo con errores `TODO(hito N)`. Los hitos 1 a 3 van en orden; el 4 es independiente.

:::hito Un subagente con contexto limpio
En `src/delegate.ts` implementa `runSubagent`: ejecuta un tipo de subagente sobre un encargo y devuelve un informe con un resumen acotado. Nunca lanza: un error o un tope de pasos también son informes.

Pasan las cinco pruebas `hito 1: …`, entre ellas `hito 1: arranca con contexto limpio: su system y el encargo, nada más`.

:::pista Concepto
Es una llamada a función cuyo cuerpo es un loop: entran el tipo y el encargo, sale el informe. Nada más cruza esa frontera.
:::

:::pista Enfoque
`runAgent` con el `system` y las `tools` del tipo, `renderBrief(brief, limits)` como entrada y `limits.maxStepsPerSubagent`. Si `stopReason` es `done`, el resumen es `condense(output, …)`; si no, un texto que nombre el motivo. Un `try/catch` convierte la excepción en `stopReason: 'error'`.
:::
:::

:::hito La herramienta delegar
En el mismo archivo implementa `createDelegateTool`. La herramienta recibe una lista de encargos, lanza un subagente por cada uno a la vez y devuelve `{ agente, objetivo, resumen }` por encargo, en el mismo orden. Si una llamada pide más subagentes de los que quedan en la ejecución, no lanza ninguno y devuelve un error que dice cuántos quedan.

Pasan las siete pruebas `hito 2: …`, entre ellas `hito 2: el tope de subagentes es por ejecución, no por llamada`.

:::pista Concepto
Una sola llamada lleva varios encargos: el paralelismo no depende del modelo. El contador vive en la clausura de `createDelegateTool`, no dentro de `execute`.
:::

:::pista Enfoque
En el esquema, `agente` es un `z.enum` con los nombres de los tipos. En `execute`: primero lista vacía y tope, devolviendo un texto que empiece por `Error`; después `Promise.all` sobre `encargos.map(...)`, `onReport` por informe y un `map` que deje solo los tres campos.
:::
:::

:::hito El orquestador
En `src/orchestrator.ts` implementa `runOrchestrator`: un agente cuya única herramienta es `delegar`, con `orchestratorSystem` como instrucciones y `limits.maxOrchestratorSteps` como tope. Devuelve la respuesta, los informes y el uso de tokens por rol.

Pasan las ocho pruebas `hito 3: …`. Las centrales: `hito 3: los mensajes de los subagentes nunca entran al contexto del orquestador` y `hito 3: un subagente no ve el historial del orquestador`.

:::pista Concepto
Es el agente del módulo 3 con una sola herramienta. Importa lo que no tiene: ninguna herramienta de la tienda.
:::

:::pista Enfoque
Crea `delegar` con `workerClient ?? client` y un `onReport` que acumule los informes. Llama a `runAgent` con `tools: [delegar]`. `usage.workers` es la suma de `report.usage` con `sumUsage`.
:::
:::

:::hito Un handoff mínimo
En `src/handoff.ts` implementa `runWithHandoffs`: un loop en el que el agente activo ofrece sus herramientas más un `transferir_a_<agente>` por destino permitido. Una transferencia cambia quién da el siguiente paso, sobre el mismo historial. Se corta con `maxHandoffs` y con `maxSteps`.

Pasan las siete pruebas `hito 4: …`, entre ellas `hito 4: triaje transfiere y el especialista hereda la conversación`.

:::pista Concepto
Hay un solo historial, sin mensajes `system`: en cada llamada antepones el del agente activo. La transferencia no ejecuta nada: es una llamada a herramienta que cambia una variable.
:::

:::pista Enfoque
En cada paso arma los esquemas con `toSchemas(active.tools)` y `transferSchema` de cada destino. Recorre los `tool_calls`: una transferencia se responde con un mensaje `tool` y anota el destino; lo demás va a `executeToolCall`. Cambia de agente después de recorrerlos todos. Si se alcanza el tope, responde también esa llamada antes de terminar: ningún `tool_call` queda sin su mensaje `tool`.
:::
:::

## Pruébalo con el modelo real

```bash
pnpm lab 06                                   # orquestador y handoff
pnpm lab 06 orquestador "¿Cómo va el pedido 4822 y qué garantía tiene un molino?"
```

Qué deberías ver:

- **Orquestador.** Una línea por subagente con su encargo, su resumen, sus pasos y sus tokens; después la síntesis y el costo por rol. Compara el contexto del orquestador con los tokens que gastaron los subagentes.
- **Handoff.** La transferencia `triaje → pedidos` y un segundo mensaje que atiende `pedidos` directamente.

El orquestador usa `openai/gpt-oss-120b` y los subagentes `openai/gpt-oss-20b`. Los límites del plan gratuito de Groq son por modelo, así que repartir los roles también reparte la cuota (verificado en noviembre de 2026). Ante un 429, espera un minuto o baja `maxSubagents` en `run.ts`. El modelo puede delegar distinto en cada ejecución; esa variación se mide en el [módulo 11](m11-evals.md).

## Errores frecuentes y cómo diagnosticarlos

- **`expected … not to contain 'CO-8850016'`.** Hipótesis: `delegar` devuelve los mensajes del subagente. Comprobación: `execute` solo debe retornar tres campos por encargo.
- **Un subagente ve «Laura» en el hito 3.** Hipótesis: le pasas el `input` del orquestador. Comprobación: su mensaje `user` debe ser `renderBrief(...)`.
- **`huerfanos` no está vacío en el hito 4.** Hipótesis: sales con `return` en medio del recorrido de `tool_calls`. Comprobación: marca el corte y termina después del `for`.
- **En vivo, el orquestador responde sin delegar.** Hipótesis: el prompt no lo obliga. Comprobación: la traza no muestra ningún informe.

## Criterios de aceptación

:::checklist
- `pnpm test 06-orquestador` en verde: 27 pruebas
- El orquestador solo tiene `delegar`, y ningún subagente tiene herramientas de escritura
- Los tres topes están en código: subagentes por ejecución, pasos por subagente y pasos del orquestador
- El handoff se corta con `maxHandoffs` y no deja `tool_calls` sin respuesta
- `pnpm lab 06` muestra los informes y el costo por rol
- Ningún secreto ni archivo `.env` en el repositorio
:::

## Autoevaluación

:::rubrica
Corrección | Pasan uno o dos hitos | Las 27 pruebas en verde | Añadiste una prueba propia, por ejemplo dos `delegar` en un turno
Aislamiento de contexto | No sabrías decir qué ve cada modelo | Señalas dónde se arma el contexto de cada rol | Mediste en vivo los tokens del orquestador con y sin delegar
Límites y fallos | Algún tope depende solo del prompt | Todos los topes están en código y devuelven errores accionables | La traza muestra por qué paró cada subagente
Diseño de encargos | Los encargos dependen de la conversación | Cada objetivo se entiende solo y pide un formato | Ajustaste el prompt del orquestador y viste cambiar cuántos subagentes lanza
:::

## Explica tu código

:::explica ¿Qué pasa si el orquestador también tiene `consultar_pedido`?
¿Qué cambia en su contexto y en su comportamiento?

:::respuesta
Para preguntas simples la usará directamente, con menos llamadas. Pero los resultados crudos entran en su contexto y delegar pasa a ser opcional: el aislamiento depende de lo que decida el modelo en cada turno. Open Deep Research hace lo contrario: su supervisor solo tiene herramientas de control, sin acceso a la búsqueda.
:::
:::

:::explica ¿Qué pasa si al transferir no cambias el system?
El especialista hereda el historial, pero la siguiente llamada sigue llevando las instrucciones del triaje.

:::respuesta
El modelo recibe las herramientas del especialista con las instrucciones del triaje, que le piden transferir en vez de responder. Lo más probable es que intente transferir otra vez, a una herramienta que ya no tiene. Un handoff cambia tres cosas a la vez: instrucciones, herramientas y transferencias permitidas. Solo se conserva el historial.
:::
:::

## Solución de referencia

Está en `labs/06-orquestador/solution/`. Ejecútala con `pnpm test:solution 06-orquestador` y `pnpm lab 06 --solution`.

:::solucion Las decisiones que importan
- **`delegar` recibe una lista.** El paralelismo es un `Promise.all` y funciona con un modelo que solo emite una llamada por turno.
- **El informe siempre vuelve.** `runSubagent` convierte errores y topes en texto con el que el orquestador puede reformular el encargo.
- **El tope de transferencias cierra bien el turno.** Cada `tool_call` se responde antes de salir, y el historial sirve para el siguiente mensaje.
:::

## Extensiones

- Sustituye `condense` por una llamada que comprima el trabajo del subagente, como hace Open Deep Research, y compara tokens y calidad.
- Recorta el historial que hereda el especialista al transferir. El SDK de OpenAI lo llama `inputFilter`.

:::proyecto
Elige la lectura que más llena el contexto de tu agente y aíslala tras un subagente: escribe su plantilla de encargo y mide los tokens antes y después. Si partes de closy-bot, define qué resumen debería recibir la persona que toma un handoff y compáralo con los últimos 3 mensajes que recibe hoy.
:::
