---
resumen: Escribes el loop de un agente desde cero, con varios tool_calls por turno, tres límites con su stopReason, cancelación y trazas.
horas: 3
dificultad: moderada
prereqs: [m03, lab02]
entregable: Un `runAgent` propio que pasa 26 pruebas y corre contra Groq imprimiendo su traza.
objetivos:
  - Implementar el loop de tool calling y terminarlo cuando el modelo deja de pedir herramientas.
  - Responder todos los `tool_calls` de un turno, en orden y con los errores como observaciones.
  - Implementar tope de pasos, presupuesto de tokens y cancelación, cada uno con su `stopReason`.
  - Producir una traza legible por paso a partir de un hook `onStep`.
---

En el laboratorio 2 hiciste a mano un viaje modelo → herramienta → modelo. Aquí escribes la función que hace todos los viajes necesarios y sabe detenerse cuando el modelo no lo hace. Al terminar, `pnpm lab 03` responde una pregunta real sobre un pedido y muestra cada paso en la consola.

## Antes de empezar

En `labs/03-loop/` vienen hechos el contrato (`src/types.ts`), el system prompt de Mostrador (`src/prompt.ts`), las pruebas y `run.ts`. Tú escribes `runAgent`, `runToolCalls` y `checkStop` en `src/index.ts`, y `describeStep` en `src/trace.ts`.

Del kit usa `executeToolCall` y `toSchemas` (`@kit/tools`), y `sumUsage` y `ZERO_USAGE` (`@kit/types`). No importes `@kit/agent`: es un loop ya resuelto y aquí escribes el tuyo.

```bash
cd labs
pnpm test 03-loop          # las pruebas, sin red ni clave
pnpm test:watch 03-loop    # mientras trabajas
pnpm lab 03                # al final, contra Groq
```

Al empezar, las 26 pruebas fallan con un mensaje `TODO(hito N)`.

:::hito El loop básico
En `runAgent`: arma el historial (el mensaje de sistema, si lo hay, y el `input`, que es un texto o una conversación ya iniciada), llama al modelo, anexa su respuesta, ejecuta sus herramientas con `runToolCalls`, anexa los resultados y repite. Cuando la respuesta no trae `tool_calls`, devuelve `stopReason: 'done'` con el texto en `output`.

Pasan a verde las seis pruebas `hito 1: …`, entre ellas `hito 1: ejecuta la herramienta y vuelve al modelo con el resultado`.

:::pista Concepto
El estado es `messages` y cada vuelta solo le agrega cosas: primero la respuesta del modelo, después sus resultados.
:::

:::pista Enfoque
Un `while (true)` con la salida adentro. Envía `messages: [...messages]`: una copia, porque tu lista sigue creciendo y quien guarde la petición vería mensajes del futuro. Sin herramientas, `tools` va `undefined`. El `runToolCalls` que viene dado alcanza para este hito.
:::
:::

:::hito Varios tool_calls en un turno
Reescribe `runToolCalls` para que devuelva un mensaje `tool` por cada llamada, con su `tool_call_id` y en el mismo orden, y para que nunca lance.

Pasan a verde las tres pruebas `hito 2: …`. La más exigente, `hito 2: el error de una herramienta vuelve como observación y el turno continúa`, trae cuatro llamadas en un turno y tres fallan.

:::pista Concepto
`executeToolCall` ya convierte en texto la herramienta inexistente, el JSON mal formado, los argumentos inválidos y las excepciones. Tu parte es no perder llamadas ni cambiar el orden.
:::

:::pista Enfoque
Un `for … of` con `await` adentro. `Promise.all` también conservaría el orden, pero ejecutaría a la vez herramientas que pueden depender una de otra.
:::
:::

:::hito Condiciones de parada
Escribe `checkStop` y llámala antes de cada llamada al modelo. Devuelve `aborted`, `max_steps`, `max_tokens` o `null`, y la cancelación gana a los demás límites. Para el presupuesto acumula el `usage` de cada respuesta. Sin `maxSteps`, aplica `DEFAULT_MAX_STEPS`.

La cancelación puede llegar en dos momentos más: durante la llamada al modelo, que entonces rechaza su promesa, y entre dos herramientas del mismo turno. En ambos, `runAgent` devuelve `aborted` sin lanzar, y las herramientas pendientes no se ejecutan pero se responden con `CANCELLED_RESULT`.

Pasan a verde las diez pruebas `hito 3: …`, incluida `hito 3: un guion que nunca deja de pedir herramientas se corta en maxSteps`.

:::pista Concepto
La cancelación entra por tres puntos; los topes, por uno. En todos, el historial que devuelves queda con pares completos: alguien puede querer reanudarlo.
:::

:::pista Enfoque
Envuelve solo `client.chat` en un `try/catch`: si `signal?.aborted`, termina con `aborted`; si no, relanza, porque un 503 no es una cancelación. En `runToolCalls`, revisa la señal antes de cada herramienta. El presupuesto se compara antes de la siguiente llamada, así que puede pasarse por un paso.
:::
:::

:::hito Consumo y trazas
Termina `runAgent`: `usage` en el resultado suma todos los pasos, y `onStep` se llama con `await` al final de cada paso, después de sus herramientas, con el consumo de ese paso. Luego escribe `describeStep` en `src/trace.ts`: convierte un paso en líneas `modelo`, `llamada`, `resultado` y `codigo`.

Pasan a verde las siete pruebas `hito 4: …`, entre ellas `hito 4: describeStep empareja cada llamada con su resultado por tool_call_id`.

:::pista Concepto
El hook recibe el consumo del paso y el resultado final, el acumulado: ¿qué paso fue caro? y ¿cuánto costó todo? Se espera con `await` porque quien traza puede escribir a disco o a la red.
:::

:::pista Enfoque
`sumUsage` suma los cuatro campos, incluidos los tokens de caché. En `describeStep`, busca cada resultado con `find` por `tool_call_id`, no por posición, y recorta con `slice(0, maxChars) + '…'`.
:::
:::

## Pruébalo con el modelo real

```bash
pnpm lab 03
pnpm lab 03 -- "¿Tienen el café de Huila?"
```

`run.ts` le pasa a tu loop el modelo rápido, las herramientas de lectura de la tienda y un `onStep` que imprime lo que devuelve `describeStep`. Deberías ver una `llamada` y un `resultado` por herramienta, una línea `codigo` con los tokens de cada paso, la respuesta y un cierre `fin: done` con pasos, tokens y costo. Los modelos GPT-OSS no piden herramientas en paralelo: la pregunta por defecto (un pedido y unos filtros) toma al menos tres llamadas. Con Ctrl+C a mitad de camino, el cierre debe decir `fin: aborted`.

Costo y límites (verificados en noviembre de 2026): `openai/gpt-oss-20b` cuesta 0,075 dólares por millón de tokens de entrada y 0,30 de salida; una ejecución de este laboratorio cuesta una fracción de centavo de dólar. El plan gratuito permite unos 8.000 tokens por minuto por modelo: por eso `run.ts` fija `maxSteps: 6` y `maxTotalTokens: 6000`. Ante un 429, espera un minuto.

## Errores frecuentes y cómo diagnosticarlos

- **`ScriptExhaustedError` o «El loop no se detuvo».** Hipótesis: falta una condición de parada. Comprueba que `checkStop` se evalúa antes de `client.chat` y que `steps` aumenta.
- **Una prueba de cancelación termina con `AbortError`.** Hipótesis: el rechazo de `client.chat` cruza tu loop. Comprueba que el `try/catch` mira `signal.aborted` y que la petición lleva `signal`.
- **En vivo, un HTTP 400.** Hipótesis: el modelo generó una llamada inválida y Groq la rechazó con `failed_generation`. Vuelve a ejecutar; si se repite, revisa la descripción de la herramienta.

## Criterios de aceptación

:::checklist
- `pnpm test 03-loop` en verde: 26 pruebas
- `pnpm typecheck` sin errores en `03-loop`
- `src/` no importa `@kit/agent`
- `pnpm lab 03` termina en `fin: done` y, con Ctrl+C, en `fin: aborted`
- La traza se entiende sin abrir el código
- La clave de Groq está solo en `labs/.env`, fuera del repositorio
:::

## Autoevaluación

:::rubrica
Corrección | Pasan los hitos 1 y 2 | Pasan las 26 pruebas | Sabes qué prueba protege cada línea del loop
Robustez | Termina por `maxSteps` | Los tres límites devuelven su `stopReason` sin lanzar | El historial queda en pares completos en cualquier salida
Legibilidad de trazas | Imprimes los mensajes crudos | Cada paso muestra llamada, resultado y consumo | Con la traza sola ubicas si falló el modelo, la herramienta o el loop
Diseño de límites | Los topes viven dentro del `while` | `checkStop` es pura y con precedencia clara | Tienes escrito qué hace quien llama con cada `stopReason`
:::

## Explica tu código

:::explica ¿Qué pasa si `runToolCalls` usa `Promise.all`?
El modelo pide en un mismo turno `cancelar_pedido` y `consultar_pedido` sobre el mismo pedido. ¿Qué cambia si las ejecutas a la vez?

:::respuesta
El orden de los mensajes se conserva: `Promise.all` devuelve los resultados en el orden del array. Cambia el orden de los efectos: la consulta puede leer el pedido antes o después de la cancelación, y el modelo recibe una foto que depende de una carrera. En paralelo solo van bien las lecturas independientes.
:::
:::

:::explica ¿Qué pasa si al cancelar a mitad de turno haces `return` de inmediato?
Hay dos `tool_calls`, la señal se aborta mientras corre la primera herramienta y devuelves el resultado sin tocar la segunda.

:::respuesta
El historial termina con un `assistant` que pidió dos herramientas y un solo mensaje `tool`. Quien lo guarde para continuar le enviará al modelo una llamada sin respuesta. Responder la pendiente con `CANCELLED_RESULT` cuesta una línea, deja el historial válido y le dice al modelo que esa acción no ocurrió.
:::
:::

## Solución de referencia

Está en `labs/03-loop/solution/`. Se comprueba con `pnpm test:solution 03-loop` y se ejecuta con `pnpm lab 03 --solution`.

:::solucion Tres decisiones de diseño
- **Los límites son una función pura.** `checkStop` se evalúa al inicio de cada vuelta, antes de pagar otra llamada. Separa la política (cuándo parar) del mecanismo (el `while`); la cancelación va primero porque es una orden explícita de quien llama.
- **Cancelar es una forma de terminar, no un error.** Los tres puntos de entrada devuelven `aborted` con pares completos. Los demás errores de `client.chat` se propagan: los reintentos llegan en el módulo 14.
- **La petición lleva una copia del historial.** Cada `AgentStep` es una foto estable de lo que vio el modelo, que es lo primero que se pregunta al leer una traza.
:::

## Extensiones

1. Ejecuta en paralelo las herramientas que no estén marcadas `risky` y deja en serie las demás.
2. Detecta el bucle antes del tope: si el modelo repite la misma llamada con los mismos argumentos, termina con un `stopReason` nuevo.

:::proyecto
Ubica en tu proyecto dónde viviría este loop y escribe una tabla con los cuatro `stopReason`: qué recibe el usuario en cada caso y qué queda registrado. Si extiendes closy-bot, el sitio es la ruta `UNKNOWN` del orquestador, y `max_steps` ya tiene destino: el handoff a una persona que el bot hace hoy tras tres mensajes sin entender.
:::

:::fuentes
- [Supported models](https://console.groq.com/docs/models), [Rate limits](https://console.groq.com/docs/rate-limits) y [Tool use overview](https://console.groq.com/docs/tool-use/overview), documentación de Groq, consultada en noviembre de 2026.
- [Local tool calling](https://console.groq.com/docs/tool-use/local-tool-calling), documentación de Groq: validación de llamadas y `failed_generation`.
:::
