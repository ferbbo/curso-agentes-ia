---
resumen: Instrumentas a Mostrador con OpenTelemetry y lo haces tolerante a fallos con reintentos, idempotencia por clave, checkpoints con reanudación y detección de bucles.
horas: 4
dificultad: difícil
prereqs: [m14]
entregable: Un agente trazado que sobrevive a una caída después de un reembolso sin repetirlo, con 36 pruebas en verde.
objetivos:
  - Implementar spans de modelo, herramienta y ejecución con atributos `gen_ai.*` y sin contenido por defecto
  - Implementar reintentos con espera exponencial, jitter, `retry-after` y plazo por intento
  - Implementar idempotencia por clave para herramientas de riesgo, con los tres estados de la clave
  - Implementar un loop con checkpoint por paso que se reanuda sin repetir llamadas al modelo ni efectos
  - Detectar la misma llamada repetida y detener la ejecución con un motivo explícito
---

Cuando Mostrador falla no sabes qué pasó, y un reintento o un despliegue a mitad de turno pueden duplicar un reembolso. Aquí le pones trazas y las cuatro piezas de confiabilidad del módulo. El resultado observable: provocas una caída justo después de un reembolso, reanudas, y la tienda registra un solo efecto.

## Antes de empezar

Trabajas en `labs/14-trazas/`.

| Archivo | Estado |
|---|---|
| `src/semconv.ts`, `src/context.ts`, `src/report.ts` | Resueltos: nombres de atributos, gestor de contexto, árbol de spans y costo por cliente |
| `src/errors.ts`, `src/clock.ts`, `src/canonical.ts`, `src/stores.ts` | Resueltos: errores HTTP, espera inyectable, firma canónica, almacenes de claves y de checkpoints |
| `src/tracing.ts` | Lo escribes en el hito 1 |
| `src/retry.ts` | Lo escribes en el hito 2 (`RetryingClient` ya está) |
| `src/idempotency.ts` | Lo escribes en el hito 3 |
| `src/durable.ts` | Lo escribes en los hitos 4 y 5 |
| `test/`, `run.ts` | Resueltos. Las pruebas son el contrato: no las edites |

```bash
cd labs
pnpm test 14-trazas
```

Al empezar fallan las 36 pruebas con errores que empiezan por `TODO(hito N)`. Ninguna usa la red ni espera tiempo real: el modelo es `ScriptedModel`, los spans van a un exportador en memoria y el reloj es falso. Las pruebas del hito 1 registran un gestor de contexto (`enableContextPropagation()` de `src/context.ts`); sin él, el span activo se pierde en el primer `await`. En producción lo registra el SDK de Node.

:::hito Spans para el modelo, las herramientas y la ejecución
En `src/tracing.ts` implementa `inSpan`, `TracedClient.chat`, `traceTool` y `traceRun`. Los nombres de atributos están en `ATTR` y `OP` (`src/semconv.ts`); no escribas cadenas `gen_ai.…` a mano.

El span `chat <modelo>` es de tipo `CLIENT` y lleva proveedor, modelos, tokens, `finish_reasons` y costo. El span `execute_tool <nombre>` lleva el nombre y el id de la llamada, sin argumentos. El contenido de los mensajes solo aparece con `captureContent`, y pasa antes por `redact`. En un error, `error.type` es el estado HTTP o, si no hay, el nombre de la clase (`err.constructor.name`).

Pasan a verde las ocho pruebas `hito 1`, entre ellas `hito 1: por defecto el span no lleva el contenido del prompt ni de la respuesta` y `hito 1: los spans de modelo y herramientas cuelgan del span invoke_agent de la conversación`.

:::pista Concepto
Un span se abre y se cierra **siempre**, también si hubo un error. Si escribes ese ciclo una vez en `inSpan`, las otras tres funciones solo deciden nombre, tipo y atributos.
:::

:::pista Enfoque
`tracer.startActiveSpan(nombre, opciones, fn)` deja el span activo mientras corre `fn`: los que se abran dentro salen como hijos. El cierre va en un `finally`; los atributos de la respuesta, con `span.setAttributes` después del `await`.
:::
:::

:::hito Reintentos con backoff, `retry-after` y plazo
En `src/retry.ts` implementa `isRetryable`, `delayFor`, `withTimeout` y `retry`. Usa `statusOf`, `headerOf` e `isConnectionError` de `src/errors.ts`, que leen tanto los errores del lab como los de `groq-sdk`.

Pasan a verde las ocho pruebas `hito 2`, entre ellas `hito 2: retry-after manda sobre la espera calculada` y `hito 2: un intento que no responde vence por timeout y el siguiente recupera`.

:::pista Concepto
Son cuatro decisiones: si se repite, cuánto se espera, cuánto dura un intento y cuándo rendirse. Con jitter completo, la espera es un valor al azar entre cero y el tope del intento que acaba de fallar.
:::

:::pista Enfoque
En `withTimeout` hay dos cancelaciones cruzadas, cada una con su `AbortController`: si vence el plazo, se aborta la llamada; si la llamada termina, se aborta el temporizador. Todo el tiempo pasa por el `sleep` inyectado, nunca por `setTimeout`.
:::
:::

:::hito Idempotencia por clave
En `src/idempotency.ts` implementa `idempotent` y `protect`. La clave es `${scope}:${signature(tool.name, input)}`, con `signature` de `src/canonical.ts`. El almacén (`src/stores.ts`) tiene tres operaciones: `claim`, `complete` y `release`.

Pasan a verde las siete pruebas `hito 3`, que miran `store.efectos`, el registro de efectos reales de la tienda. Fíjate en `hito 3: si falla guardar el resultado, el efecto no se repite en el reintento`.

:::pista Concepto
Al reservar una clave hay tres desenlaces: nueva, con resultado o en curso. Y dos fallos distintos: la herramienta lanzó (no hubo efecto; se puede reintentar) o falló la anotación del resultado (el efecto ya ocurrió; no se puede).
:::

:::pista Enfoque
El `catch` que libera la clave debe cubrir solo la ejecución de la herramienta, no el `complete`. El error del caso «en curso» lo va a leer el modelo: dile qué pasó y qué hacer.
:::
:::

:::hito Checkpoint por paso y reanudación
En `src/durable.ts` implementa `pendingCalls` y `runDurable`. Al entrar, carga el checkpoint de `runId` o crea el estado inicial. Guarda un checkpoint después de cada respuesta del modelo y de cada resultado de herramienta.

Pasan a verde las siete pruebas `hito 4`. En ellas el proceso «muere» porque una escritura del almacén lanza un error, y una segunda llamada con el mismo `runId` continúa. Lee juntas `hito 4: una caída entre el efecto y el checkpoint no repite el reembolso si la herramienta es idempotente` y `hito 4: sin idempotencia, la misma caída duplica el reembolso`.

:::pista Concepto
No guardes «en qué línea iba». Haz que el loop deduzca el siguiente movimiento de los mensajes: ¿hay llamadas sin respuesta?, ¿lo último es una respuesta final? Así reanudar no necesita código propio.
:::

:::pista Enfoque
El cuerpo del `while` no empieza llamando al modelo, sino atendiendo lo pendiente. `pendingCalls` compara los `id` de los `tool_calls` del último mensaje del asistente con los `tool_call_id` de los mensajes `tool` que le siguen.
:::
:::

:::hito Detección de bucles
En `src/durable.ts` implementa `findLoop` y úsala al inicio de cada vuelta de `runDurable`: si la misma herramienta con los mismos argumentos se pidió `maxRepeats` veces, termina con `stopReason: 'loop'` sin ejecutar esa última llamada.

Pasan a verde las seis pruebas `hito 5`, entre ellas `hito 5: el orden de las claves y las llamadas intercaladas no esconden el bucle`.

:::pista Concepto
Un bucle no siempre es consecutivo: A, B, A, B, A también lo es. Cuenta apariciones en toda la conversación, no rachas.
:::

:::pista Enfoque
`signatureOfRaw` de `src/canonical.ts` da una firma estable aunque cambie el orden de las claves o el JSON venga mal formado. Un `Map` de firma a contador basta.
:::
:::

## Pruébalo con el modelo real

```bash
pnpm lab 14              # una pregunta trazada
pnpm lab 14 -- --caida   # además, una caída después de un reembolso y la reanudación
```

Deberías ver la conversación con el código de actores, y al final el árbol de spans y el costo por cliente:

```text
invoke_agent mostrador · 1840 ms
  chat openai/gpt-oss-20b · 620 ms · 412→31 tokens
  execute_tool consultar_pedido · 0 ms
  chat openai/gpt-oss-20b · 540 ms · 590→44 tokens
```

Los números son ilustrativos. Con `--caida` aparecen dos árboles más: el primero termina en ERROR después de `execute_tool crear_reembolso`; el segundo pasa otra vez por esa herramienta y por una sola llamada al modelo. La línea final debe decir `reanudada=true` y mostrar un solo efecto.

Son de dos a cuatro llamadas a `openai/gpt-oss-20b` con prompts cortos, por debajo del límite de 8.000 tokens por minuto del plan gratuito (verificado en noviembre de 2026). El script pone `maxRetries: 0` en el cliente de Groq porque los reintentos son los tuyos: un `429` se ve como un span `chat` en ERROR seguido de otro correcto.

## Errores frecuentes y cómo diagnosticarlos

- **Los spans salen todos como raíces.** Hipótesis: usaste `startSpan` en vez de `startActiveSpan`, o cerraste el span antes del `await`. Comprobación: imprime `parentSpanContext` de un span `chat`; debe tener el `spanId` de la raíz.
- **La prueba de timeout se cuelga, o `reloj.waits` trae valores de más.** Hipótesis: hay un `setTimeout` real, o llamas a `sleep` para el plazo aunque no haya `timeoutMs`. Comprobación: `setTimeout` solo debe existir en `clock.ts`, y sin plazo `withTimeout` no toca el reloj.
- **Tras reanudar hay dos efectos.** Hipótesis: liberas la clave cuando falla algo que no es la herramienta, o la clave incluye el `callId`. Comprobación: antes de la segunda ejecución, `claves.records` debe tener una clave en `done`.

## Criterios de aceptación

:::checklist
- `pnpm test 14-trazas` en verde: 36 pruebas
- Ningún atributo `gen_ai.*` escrito a mano fuera de `src/semconv.ts`
- Sin `captureContent`, ningún span contiene texto de los mensajes ni argumentos de herramientas
- Ningún `setTimeout` fuera de `src/clock.ts`
- `pnpm lab 14 -- --caida` termina con `reanudada=true` y un solo reembolso en los efectos
- Ningún secreto en el repositorio
:::

## Autoevaluación

:::rubrica
Corrección | Pasan los hitos 1 a 3 | Pasan los cinco hitos | Sabes qué prueba cubre cada ventana de fallo
Robustez | Reintentas cualquier error | Solo lo reintentable, con plazo y `retry-after` | La clave «en curso» y el fallo de `complete` tienen tratamiento explícito
Legibilidad de trazas | Hay spans, pero sueltos | Árbol con raíz por conversación, tokens y errores | Costo por cliente y ningún dato personal en atributos
Diseño | El loop tiene una rama especial para reanudar | Empezar y reanudar son el mismo camino | El siguiente movimiento se deduce solo de los mensajes guardados
:::

## Explica tu código

:::explica ¿Qué pasa si la clave incluye el `callId`?
Cambia la clave a `${scope}:${ctx.callId}`. ¿Qué pruebas de los hitos 3 y 4 seguirían pasando y cuáles no?

:::respuesta
La reanudación del hito 4 seguiría funcionando: el `tool_call` guardado en el checkpoint conserva su id. Fallarían las del hito 3 en las que la misma operación llega con otro id, como `un modelo que repite la llamada dentro del loop…`. El `callId` identifica una petición del modelo, no una operación del negocio.
:::
:::

:::explica ¿Qué pasa si guardas el checkpoint antes de ejecutar la herramienta?
Supón que, para «no perder nada», guardas antes de ejecutar. ¿Qué ventana cierras y cuál abres?

:::respuesta
Ninguna se cierra. El checkpoint ya decía «hay una llamada sin respuesta» desde que se guardó la respuesta del modelo. Y si guardaras un resultado antes de tenerlo, una caída dejaría una herramienta «hecha» que nunca corrió. El orden correcto es efecto, anotación de la clave y checkpoint; la clave en curso cubre la ventana entre los dos primeros.
:::
:::

## Solución de referencia

Está en `labs/14-trazas/solution/`. Para ejecutarla:

```bash
pnpm test:solution 14-trazas
pnpm lab 14 --solution -- --caida
```

:::solucion Las decisiones que importan
- **Un solo lugar para el ciclo de vida del span.** `inSpan` abre, registra el error y cierra; lo demás solo elige nombre y atributos.
- **`withTimeout` no usa `Promise.race`.** Una promesa propia con dos controladores deja claro quién cancela a quién y no deja rechazos sin dueño.
- **La liberación de la clave cubre solo la ejecución.** Si falla `complete`, la clave queda en curso a propósito.
- **`runDurable` no tiene rama de reanudación.** Cada vuelta mira los mensajes: bucle, llamadas pendientes, respuesta final, tope de pasos y, al final, una llamada al modelo.
:::

## Extensiones

- Añade un evento `retry` al span activo desde `onRetry`, con el intento y la espera.
- Al detectar el bucle, la primera vez devuelve al modelo una observación que le diga que ya recibió ese resultado; corta en la siguiente.
- Sustituye `MemoryCheckpointStore` por una tabla en PGlite (laboratorio 8).

:::proyecto Llévalo a tu proyecto
Elige la herramienta más peligrosa de tu agente y escribe cuál es su clave de idempotencia, dónde se guarda y qué hace el agente cuando la clave quedó en curso. Después dibuja el árbol de spans de un turno real y marca los atributos que necesitas para tus tres primeras alertas. Donde tu respuesta a «¿qué pasa si el proceso muere aquí?» sea «no sé», va tu siguiente checkpoint.
:::
