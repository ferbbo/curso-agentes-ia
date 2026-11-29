---
resumen: Defines dos herramientas con Zod, escribes tu propio executeToolCall, haces un viaje modelo, herramienta, modelo sin loop y extraes datos validados.
horas: 3
dificultad: moderada
prereqs: [m02, lab01]
entregable: Dos herramientas de la tienda, un `executeToolCall` que nunca lanza, `roundTrip` y `extractIntent`, con 27 pruebas en verde.
objetivos:
  - Definir herramientas cuyo esquema Zod genera lo que ve el modelo y valida lo que devuelve
  - Implementar `executeToolCall` de modo que todo fallo vuelva al modelo como texto accionable
  - Implementar a mano un viaje de ida y vuelta modelo → herramienta → modelo
  - Implementar una extracción con `json_schema` estricto, validación y un reintento de reparación
---

En el Lab 1, Mostrador reconocía que no podía consultar nada. Aquí le das dos herramientas de lectura sobre la tienda y escribes lo que hay entre el modelo y tu código: el esquema, la ejecución segura y la validación de salidas. Al terminar responde con datos reales a «¿cuándo llega mi pedido 4821?».

## Antes de empezar

Trabajas en `labs/02-tools/`.

| Archivo | Estado |
|---|---|
| `src/types.ts`, `src/prompt.ts`, `src/index.ts` | Resueltos: `IntentSchema`, los tipos de resultado y los prompts |
| `src/schema.ts`, `src/store-tools.ts` | Hito 1 |
| `src/execute.ts` | Hito 2 |
| `src/round-trip.ts` | Hito 3 |
| `src/intent.ts` | Hito 4 |

Del kit usas `defineTool` y el tipo `Tool` (`@kit/tools`) y la tienda (`@kit/fixtures/store`). El kit también trae `executeToolCall` y `toSchema`: **no los importes**. Aquí escribes los tuyos; los del kit son la referencia para comparar al final. El comentario de cada función en `src/` detalla su contrato.

```bash
cd labs
pnpm test 02-tools
```

Al empezar fallan las 27 pruebas con errores `TODO(hito N)`.

:::hito Dos herramientas con contrato
En `src/schema.ts`, implementa `toJsonSchema` y `toToolSchema`. En `src/store-tools.ts`, define `buscar_productos` y `consultar_pedido`: nombre, descripción, esquema Zod con `.describe()` en cada argumento y `execute` sobre la tienda.

Pasan a verde las ocho pruebas `hito 1`. Las que más enseñan: `hito 1: sin resultados, buscar_productos lo dice y sugiere qué cambiar` e `hito 1: consultar_pedido resume el pedido con nombres de producto`.

:::pista Concepto
El modelo solo conoce el texto de la definición y lo que devuelves. Decide cada resultado pensando en qué necesita para responderle al cliente, no en qué tiene la base de datos.
:::

:::pista Enfoque
`z.toJSONSchema(schema)` devuelve un objeto con una clave `$schema` que debes quitar. `categoria` es un `z.enum` y `precio_max` un `z.number().int().positive()`, ambos opcionales. Para los nombres de producto de un pedido, `store.getProduct(sku).nombre`.
:::
:::

:::hito Un executeToolCall que nunca lanza
En `src/execute.ts`, implementa `executeToolCall(call, tools)`. Siempre devuelve un mensaje `tool` con el `tool_call_id` de la petición. Los cuatro fallos (herramienta inexistente, argumentos que no son JSON, argumentos fuera de esquema, excepción al ejecutar) vuelven como texto que empieza por `Error` y dice qué corregir.

Pasan a verde las seis pruebas `hito 2`, entre ellas `hito 2: argumentos que no cumplen el esquema vuelven con el campo que falla`.

:::pista Concepto
Son cuatro compuertas en orden, y cada una tiene su propio mensaje. Escribe cada texto pensando en qué haría el modelo al leerlo.
:::

:::pista Enfoque
`tool.input.safeParse(datos)` no lanza: devuelve `success` y, si falla, `error.issues`, donde cada elemento trae `path` y `message`. El resultado de `execute` puede ser texto, un objeto o `undefined`; el `content` siempre es un string.
:::
:::

:::hito Ida y vuelta, sin loop
En `src/round-trip.ts`, implementa `roundTrip`: una llamada al modelo con los esquemas; si pide herramientas, las ejecutas todas y haces una segunda y última llamada. Lo que el modelo pida en esa segunda respuesta no se ejecuta: se devuelve en `pending`.

Pasan a verde las siete pruebas `hito 3`, entre ellas `hito 3: la segunda petición lleva el mensaje del modelo con su tool_call y después el resultado`.

:::pista Concepto
El orden del historial es el contrato: mensaje `assistant` con sus `tool_calls`, luego un mensaje `tool` por cada uno, en el mismo orden. La segunda petición lleva los esquemas otra vez, porque la API no recuerda la primera.
:::

:::pista Enfoque
Como máximo dos `client.chat()`. Si la primera respuesta no trae `tool_calls`, ya terminaste. `usage` se acumula con `sumUsage`, como en el Lab 1.
:::
:::

:::hito Datos validados con un reintento
En `src/intent.ts`, implementa `extractIntent`: pide `response_format` de tipo `json_schema` con `strict: true` y el esquema de `IntentSchema`, valida la respuesta y, si no sirve, pide una corrección una sola vez.

Pasan a verde las seis pruebas `hito 4`, entre ellas `hito 4: un solo reintento: si la segunda respuesta tampoco sirve, lanza`.

:::pista Concepto
Hay dos formas de fallar: que el texto no sea JSON y que el JSON no cumpla el esquema. En ambas, el modelo necesita ver lo que escribió y el motivo exacto del rechazo.
:::

:::pista Enfoque
El reintento conserva los dos primeros mensajes y añade dos: `assistant` con la respuesta rechazada y `user` con el detalle. El mismo `response_format` en las dos llamadas.
:::
:::

## Pruébalo con el modelo real

```bash
pnpm lab 02
pnpm lab 02 -- "¿Tienen filtros para V60 por menos de 30 mil?"
pnpm lab 02 -- "¿Cuándo llega el 4821 y qué molino manual tienen?"
```

Deberías ver la intención extraída como JSON y luego la traza: la llamada a tu herramienta, su resultado y la respuesta final con datos de la tienda. Con la tercera pregunta es probable que el modelo pida una segunda herramienta después de la primera vuelta: `run.ts` la marca como «sin ejecutar». No es un defecto de tu código: es el límite de un solo viaje y la razón del módulo 3.

Costo y límites: cada ejecución hace tres o cuatro llamadas cortas a `openai/gpt-oss-20b`, una fracción de centavo de dólar, y queda dentro de los cerca de 8.000 tokens por minuto del plan gratuito (verificado en noviembre de 2026).

## Errores frecuentes y cómo diagnosticarlos

| Síntoma | Hipótesis | Cómo comprobarla |
|---|---|---|
| HTTP 400 al llamar al modelo | El modelo generó una petición o un JSON inválido; Groq lo devuelve como error con `failed_generation` | Vuelve a ejecutar. Si se repite, simplifica la descripción o el esquema de la herramienta |
| El modelo responde sin usar la herramienta | La descripción no dice cuándo usarla | Imprime `toToolSchema(tool)` y léelo como si no conocieras la tienda |
| El modelo repite la misma llamada inválida | Tu mensaje de error no dice qué corregir | Lee el `content` del mensaje `tool`: ¿nombra el campo? |
| `extractIntent` siempre necesita dos intentos | El esquema enviado no es el de `IntentSchema`, o falta `strict` | Imprime `response_format` y compara `required` con los campos |

## Criterios de aceptación

:::checklist lab02-aceptacion
- `pnpm test 02-tools` muestra 27 pruebas en verde
- `pnpm typecheck` no informa errores en `02-tools`
- Ningún archivo de `src/` importa `executeToolCall` ni `toSchema` del kit
- `pnpm lab 02` responde con el estado real del pedido 4821
- Ningún secreto en el repositorio
:::

## Autoevaluación

:::rubrica
Corrección | Algunos hitos en verde | Las 27 pruebas pasan | Pasan, y sabes qué prueba protege cada rama de `executeToolCall`
Robustez | Algún fallo todavía lanza | Los cuatro fallos vuelven como mensajes `tool` | Probaste además argumentos vacíos y resultados `undefined`
Diseño de herramientas | Descripciones de una palabra | Descripciones que dicen cuándo usarla y qué devuelve | Las ajustaste tras ver al modelo real elegir mal
Legibilidad de errores | «Error» sin detalle | Cada error nombra el campo o la herramienta | El modelo real se corrige al leerlos, y lo viste en la traza
:::

## Explica tu código

:::explica ¿Qué pasa si `executeToolCall` lanza cuando la herramienta no existe?
:::respuesta
El `tool_call` queda sin su mensaje `tool` y la conversación termina en tu capa de errores. El modelo nunca se entera de que el nombre era inválido, así que no puede elegir la herramienta correcta. Con un mensaje que lista las disponibles, lo corrige en la siguiente llamada.
:::
:::

:::explica ¿Qué pasa si `roundTrip` ejecuta también lo que quedó en `pending`?
:::respuesta
Tendría resultados que el modelo nunca ve: haría falta una tercera llamada, y esa podría pedir más. En cuanto añades «y otra vez», tienes un loop sin condición de parada. Devolver `pending` deja la decisión a quien llama; el módulo 3 la resuelve con límites.
:::
:::

## Solución de referencia

Está en `labs/02-tools/solution/`.

```bash
pnpm test:solution 02-tools
pnpm lab 02 --solution
```

Compárala también con `labs/kit/tools.ts`, la versión que usan los laboratorios siguientes.

:::solucion Decisiones de diseño
- **Un resultado vacío es un mensaje.** `buscar_productos` devuelve texto con una sugerencia en vez de `[]`, para que el modelo no concluya que el producto no existe.
- **Nombres, no identificadores.** `consultar_pedido` resuelve cada SKU a su nombre: el modelo responde con lo que ve.
- **La reparación vive en el historial.** `extractIntent` anexa la respuesta rechazada y el motivo; el segundo intento usa el mismo código que el primero. Y valida aunque pida modo estricto: recibe un `ChatClient`, no a Groq.
:::

## Extensiones

- Añade `ver_producto` y observa si el modelo real confunde cuándo usarla frente a `buscar_productos`. Ajusta las descripciones hasta que no.
- Cambia `strict` a `false` en `extractIntent` y cuenta cuántas veces se activa la reparación con diez mensajes reales.

:::proyecto
En tu proyecto, o en closy-bot, elige una función que hoy decide por expresión regular o por palabras clave. Escribe su esquema Zod, con `.nullable()` en lo que puede faltar, y la lista de fallos que devolverías como texto. En closy-bot el candidato es el parseo de `/intent:\s*(\w+)/i` en `apps/api/src/orchestrator/route-decision.service.ts`.
:::

:::fuentes
- [Local tool calling](https://console.groq.com/docs/tool-use/local-tool-calling), [Structured outputs](https://console.groq.com/docs/structured-outputs) y [Rate limits](https://console.groq.com/docs/rate-limits), GroqCloud, consultadas el 29 de noviembre de 2026.
:::
