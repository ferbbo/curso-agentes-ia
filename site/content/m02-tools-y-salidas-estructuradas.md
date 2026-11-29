---
resumen: El contrato de tool calling, cómo diseñar herramientas que el modelo use bien y cómo recibir datos validados en vez de prosa.
horas: 1.5
dificultad: moderada
prereqs: [m01, lab01]
objetivos:
  - Describir los tres mensajes del contrato de tool calling y decir quién ejecuta qué
  - Diseñar una herramienta completa: nombre, descripción, argumentos, resultado y errores
  - Convertir cada fallo de una herramienta en un mensaje que el modelo pueda corregir
  - Elegir entre modo JSON y `json_schema` estricto, y validar la salida con Zod
---

:::reto Rediseña esta herramienta
Alguien conectó a Mostrador con la tienda usando una sola herramienta:

```json
{
  "name": "api",
  "description": "Consulta la API de la tienda",
  "parameters": {
    "type": "object",
    "properties": { "endpoint": { "type": "string" }, "params": { "type": "object" } }
  }
}
```

Un cliente escribe: «¿Tienen filtros para V60 por menos de 30 mil?». Anota tres problemas de esta definición y propón una mejor: nombre, descripción y argumentos. ¿Qué debería devolver si no encuentra nada?

:::respuesta
Problemas: el nombre y la descripción no dicen **cuándo** usarla ni **qué** devuelve; el modelo tiene que adivinar rutas y parámetros que no ha visto; y nada es obligatorio ni tiene tipo, así que no hay cómo validar.

Mejor: `buscar_productos`, con una descripción que diga para qué preguntas sirve y qué devuelve, y argumentos con nombre propio: `consulta` (texto, obligatorio), `categoria` (lista cerrada) y `precio_max` (entero en pesos). Sin resultados no devuelve `[]`, sino un texto que lo diga y sugiera otras palabras o quitar filtros.
:::
:::

## Calentamiento

:::quiz Del módulo 1
P: Tu función envía en cada petición solo el último mensaje del usuario. ¿Qué vas a observar?
- [x] El modelo responde sin tener en cuenta los turnos anteriores :: La API no guarda estado: solo ve lo que viaja en la petición.
- [ ] Nada: la API reconstruye la conversación :: No hay sesión del lado del servidor.
- [ ] Un error por historial incompleto :: Un solo mensaje es una petición válida.

P: Un sistema ejecuta siempre «extraer datos, validar, redactar», con dos llamadas al modelo. ¿Qué es?
- [ ] Un agente, porque usa un modelo dos veces :: El número de llamadas no define quién controla.
- [x] Un workflow :: Los pasos y su orden están en el código.
- [ ] Un LLM aumentado :: Ese es el bloque básico, no la forma de orquestarlo.

P: Una conversación pasa de 5 a 10 turnos de largo parecido. ¿Qué pasa con el total de tokens de entrada?
- [ ] Se duplica :: Así sería si cada turno enviara solo su mensaje.
- [x] Crece bastante más del doble :: Cada turno reenvía el historial.
- [ ] No cambia: se cobra la salida :: Entrada y salida se cobran, a precios distintos.
:::

## El contrato de tool calling

El modelo no ejecuta nada. Lo que llamamos «usar una herramienta» son tres mensajes:

1. **Tú envías esquemas.** En `tools` va, por cada herramienta, un nombre, una descripción y el JSON Schema de sus argumentos.
2. **El modelo devuelve una petición.** En vez de texto, su mensaje trae `tool_calls`: una lista donde cada elemento tiene un `id`, el nombre de la función y `arguments`, que es un **string** con JSON. La respuesta termina con `finish_reason: "tool_calls"`.
3. **Tú respondes con un mensaje `tool`.** Tu código ejecuta la función, anexa al historial el mensaje del modelo y después un `{ role: "tool", tool_call_id, content }` por cada petición. Luego llama al modelo otra vez, ya con el resultado.

```mermaid
sequenceDiagram
  participant C as Tu código
  participant M as Modelo
  participant H as Herramienta
  C->>M: mensajes y esquemas de herramientas
  M-->>C: tool_calls con id y argumentos
  C->>H: valida y ejecuta
  H-->>C: resultado o error
  C->>M: historial con el mensaje tool del mismo id
  M-->>C: respuesta en texto
```

Míralo como un RPC al revés: el modelo es el cliente y tu código es el servidor. Es un cliente poco confiable: `arguments` merece el trato del cuerpo de una petición HTTP de un desconocido. Se parsea, se valida y solo entonces se usa.

Dos particularidades de Groq (verificadas en noviembre de 2026). Los modelos GPT-OSS no piden herramientas en paralelo: llega un `tool_call` por respuesta. Otros modelos envían varios, así que tu código siempre recorre la lista completa. Y Groq valida las peticiones en el servidor: si el modelo genera una inválida, recibes un error HTTP 400 con el campo `failed_generation` en vez de una respuesta.

El parámetro `tool_choice` controla si el modelo puede pedir herramientas: `"auto"` (decide él, por defecto), `"required"` (debe pedir alguna), `"none"` o una función concreta. En Groq los modos forzados son frágiles: si el modelo no cumple, la API responde 400. El curso usa `auto` con instrucciones claras.

:::traza Un turno con herramienta
usuario: ¿Cuándo llega mi pedido 4821?
? ¿Qué devuelve el modelo: texto o una petición? :: Una petición. No conoce los pedidos; solo puede pedir que tu código los consulte.
llamada: consultar_pedido({"pedido_id":"4821"})
codigo: JSON.parse, validación con Zod y store.getOrder("4821")
resultado: {"pedido":"4821","estado":"en_transito","entrega_estimada":"2026-12-03"}
? ¿Quién redacta la respuesta al cliente? :: El modelo, en una segunda llamada cuyo historial ya incluye el resultado.
modelo: Tu pedido 4821 va en camino. La entrega estimada es el 3 de diciembre.
:::

## Diseñar herramientas es escribir prompts

Para el modelo, una herramienta es texto: nombre, descripción, argumentos y lo que devuelve. Anthropic recomienda darle a ese texto el mismo cuidado que al prompt principal. Cuatro reglas de su guía de septiembre de 2025:

**El nombre y la descripción dicen cuándo usarla.** Escríbela como se la explicarías a alguien nuevo en el equipo: para qué preguntas sirve, qué devuelve, en qué unidades. Los argumentos llevan nombres sin ambigüedad: `pedido_id`, no `pedido`.

**Pocas herramientas, de alto nivel.** Más herramientas no siempre dan mejores resultados. El error común es envolver cada endpoint; funciona mejor una herramienta por tarea del usuario. La documentación de Groq sitúa lo óptimo entre 3 y 5 por petición.

**Resultados cortos y con significado.** Lo que devuelves entra al contexto y se paga en cada llamada posterior. Devuelve los campos que sirven para responder, nombres legibles en vez de identificadores opacos, y pon límites: máximo de resultados, filtros, recorte.

**Errores que digan qué hacer.** Un error es un resultado más. «Error 422» no ayuda; «`pedido_id` es obligatorio» sí.

A eso se suma hacer difícil el error desde el esquema: una lista cerrada (`enum`) para la categoría, un entero para el precio.

Para que otros clientes usen estas herramientas existe MCP, un protocolo que publica este mismo contrato (módulo 10).

:::quiz
P: ¿Qué descripción ayuda más al modelo a decidir?
- [ ] «Consulta pedidos» :: No dice cuándo usarla ni qué devuelve.
- [x] «Consulta un pedido por su número. Úsala cuando pregunten por estado, entrega o guía. Devuelve estado, fechas y productos» :: Dice cuándo, con qué y qué obtiene.
- [ ] «Wrapper de GET /orders/:id» :: Describe la implementación, no el uso.
:::

## Cuando la herramienta falla

Entre la petición del modelo y el resultado hay cuatro puntos de falla, y en los cuatro tu código decide lo mismo: **responder con un mensaje `tool` que explique el error, en vez de lanzar una excepción.**

| Qué falla | Ejemplo | Qué recibe el modelo |
|---|---|---|
| La herramienta no existe | `rastrear_envio` | Que no existe y cuáles hay |
| Los argumentos no son JSON | `{'pedido_id': '4821'}` | Que envíe un objeto JSON |
| El JSON no cumple el esquema | `{"pedido": 4821}` | Qué campo falla y por qué |
| La ejecución lanza un error | El pedido 9999 no existe | El mensaje de la regla de negocio |

Una excepción termina la conversación; un mensaje le da al modelo la oportunidad de corregirse en la llamada siguiente. Además, el contrato pide un mensaje `tool` por cada `tool_call`: si falta uno, el historial queda incompleto.

:::nota Idempotencia, como idea
Una herramienta puede ejecutarse dos veces con los mismos argumentos, por un reintento o porque el modelo la vuelve a pedir. En las que escriben (cancelar, reembolsar) eso importa, y el `id` del `tool_call` sirve de clave. Se desarrolla en el módulo 14.
:::

:::quiz
P: `consultar_pedido` lanza `StoreError("No existe el pedido 9999.")`. ¿Qué hace un buen `executeToolCall`?
- [ ] Deja subir la excepción para que la capa HTTP responda 500 :: Corta una conversación que el modelo podía resolver.
- [x] Devuelve un mensaje `tool` con ese texto y el mismo `tool_call_id` :: El modelo puede decirle al cliente que revise el número.
- [ ] Devuelve un mensaje `tool` vacío :: El modelo no sabría qué pasó e inventaría.
:::

## Salidas estructuradas

A veces no quieres prosa ni acciones, sino datos: clasificar un mensaje, extraer un número de pedido. Hay cuatro formas de pedirlos, de menos a más garantía:

| Modo | Qué garantiza |
|---|---|
| Pedir JSON en el prompt | Nada. Terminas escribiendo expresiones regulares |
| `response_format: { type: "json_object" }` | Que la salida sea JSON válido. No su forma |
| `json_schema` sin `strict` | Intenta cumplir el esquema. Puede no lograrlo |
| `json_schema` con `strict: true` | La salida cumple el esquema, por decodificación restringida |

En Groq, según la documentación de noviembre de 2026, `strict` es `false` si no lo indicas. El modo estricto exige todos los campos en `required` y `additionalProperties: false` en los objetos; un campo que puede faltar se declara como unión con `null`. Y `json_schema` no se combina con `tools` ni con streaming en la misma petición.

**Zod como única fuente de verdad.** De un esquema Zod salen el JSON Schema que ve el modelo (`z.toJSONSchema`), la validación de lo que devuelve (`safeParse`) y el tipo de TypeScript (`z.infer`). Sirve igual para los argumentos de una herramienta.

**Validar siempre.** El modo estricto garantiza la forma, no la verdad: un `pedido_id` bien formado puede ser inventado. Y tu código no sabe qué modelo ni qué modo hay detrás del puerto `ChatClient`.

**Reparar con un reintento.** Si la validación falla, se anexan la respuesta del modelo y un mensaje con el error exacto, y se vuelve a pedir. Una sola vez: dos fallos seguidos son un problema del prompt o del esquema.

:::predice ¿Cumple este esquema el modo estricto?
```ts
const Intent = z.object({
  intencion: z.enum(['buscar_producto', 'estado_pedido', 'otro']),
  pedido_id: z.string().optional(),
});
```

:::respuesta
No. Con `.optional()`, Zod deja `pedido_id` fuera de `required`, y el modo estricto exige todos los campos. Lo correcto es `z.string().nullable()`: el campo queda en `required` con tipo `["string", "null"]`, y el modelo escribe `null` cuando no hay dato.
:::
:::

## Demostración: una herramienta, tres llamadas

Una herramienta definida con el kit y tres peticiones simuladas con `toolCall`:

```ts title="una herramienta y tres llamadas"
import { z } from 'zod';
import { toolCall } from '@kit/scripted';
import { defineTool, executeToolCall } from '@kit/tools';
import { createStore } from '@kit/fixtures/store';

const store = createStore();
const consultarPedido = defineTool({
  name: 'consultar_pedido',
  description: 'Devuelve el estado y la fecha estimada de entrega de un pedido de Café Altura.',
  input: z.object({ pedido_id: z.string().describe('Número de pedido, por ejemplo "4821"') }),
  execute: ({ pedido_id }) => {
    const { id, estado, entregaEstimada } = store.getOrder(pedido_id);
    return { id, estado, entregaEstimada };
  },
});

for (const args of [{ pedido_id: '4821' }, { pedido: 4821 }, { pedido_id: '9999' }]) {
  const m = await executeToolCall(toolCall('consultar_pedido', args), [consultarPedido]);
  console.log(m.content);
}
```

:::predice ¿Qué imprime cada vuelta?
Decide cuáles son errores y en qué fila de la tabla de fallos cae cada uno.

:::respuesta
```text
{"id":"4821","estado":"en_transito","entregaEstimada":"2026-12-03"}
Error: argumentos inválidos. pedido_id: Invalid input: expected string, received undefined
Error al ejecutar consultar_pedido: No existe el pedido 9999.
```

La segunda falla en la validación: el modelo usó `pedido` en vez de `pedido_id`, y el mensaje nombra el campo. La tercera pasa la validación y falla en la tienda. Ninguna lanzó una excepción: las tres son mensajes `tool` listos para volver al modelo. Esta es la versión del kit; en el laboratorio escribes la tuya.
:::
:::

:::parsons Ordena un viaje de ida y vuelta
const first = await client.chat({ messages, tools });
messages.push(first.message);
for (const call of first.message.tool_calls ?? []) {
  messages.push(await executeToolCall(call, myTools));
}
const second = await client.chat({ messages, tools });
return second.message.content;
:::

## En closy-bot

:::closy El modelo no tiene herramientas
El puerto del proveedor, `GenerateResponseParams` (`apps/api/src/llm/interfaces/llm-provider.interface.ts`), no tiene campo `tools`, y en `apps/api/src` no aparecen `tool_calls`, `response_format` ni `json_schema`. Buscar productos, armar el carrito y crear el pedido son servicios de NestJS que invoca el router. En la práctica esos servicios ya son las herramientas: les faltaría nombre, descripción y esquema.
:::

:::closy Salida estructurada con una expresión regular
Cuando las reglas dudan, closy-bot le pide al modelo una intención en texto libre y la extrae con `/intent:\s*(\w+)/i` (`apps/api/src/orchestrator/route-decision.service.ts`, línea 178). Después la compara con una lista blanca de diez intenciones: esa validación es la parte acertada. Pero la lista omite `CONFIRM_PAYMENT`, `ORDER_STATUS` y `CREATE_TICKET`, que sí existen en la taxonomía, y la API no usa Zod. El `extractIntent` del laboratorio es el reemplazo directo.
:::

## Errores frecuentes

- **Usar `arguments` sin validar.** Síntoma: un `undefined` llega a la consulta y la excepción aparece tres capas abajo. Causa: tratar como objeto confiable un string que escribió el modelo.
- **Devolver la fila completa.** Síntoma: los tokens de entrada saltan después de cada herramienta. Causa: el resultado no se recortó a lo que sirve para responder.
- **Poner el `try/catch` solo en la herramienta.** Síntoma: el proceso cae con un 400 de Groq. Causa: una petición mal generada es un error de la llamada al modelo (`client.chat()`), no un resultado.
- **Pedir `tools` y `json_schema` en la misma petición.** Síntoma: Groq no admite la combinación. Causa: querer acción y datos en un solo paso; son dos llamadas.

## Cierre

:::quiz Comprueba lo aprendido
P: El modelo devuelve un `tool_call` de `cancelar_pedido` con `{"pedido_id":"4822"}`. ¿En qué estado está el pedido en ese instante?
- [ ] Cancelado: la API ejecutó la función :: La API no conoce tus funciones; solo transporta la petición.
- [x] Igual que antes: nadie ha ejecutado nada :: Solo se cancela si tu código decide ejecutar la herramienta.
- [ ] En espera de confirmación :: No existe ese estado: solo hay una petición escrita.

P: `buscar_productos` devuelve `[]` para «colador de tela» y el modelo responde «no vendemos filtros». ¿Qué cambias primero?
- [x] El resultado vacío: un texto que diga qué se buscó y sugiera otras palabras :: El modelo decide con lo que la herramienta le devuelve.
- [ ] La temperatura, para que explore más :: No le da información nueva.
- [ ] El modelo, por uno más capaz :: Con `[]` como único dato, también concluiría que no hay.

P: Llegan los argumentos `{"consulta":"molino","precio_max":"doscientos mil"}`. ¿Qué debe pasar?
- [ ] Convertir el texto a número como se pueda y buscar :: Adivinar en silencio esconde el error.
- [x] Responder con un mensaje `tool` que diga que `precio_max` debe ser un entero :: El modelo corrige y vuelve a pedir.
- [ ] Lanzar una excepción de validación :: Termina un turno que tenía arreglo.

P: Con un modelo GPT-OSS en Groq preguntas por un pedido y por unos filtros en el mismo mensaje. ¿Qué debe asumir tu código?
- [ ] Que llegarán dos `tool_calls` en la primera respuesta :: Estos modelos no piden en paralelo.
- [ ] Que basta leer `tool_calls[0]` :: Con otro modelo perderías peticiones.
- [x] Que llega uno por respuesta, y aun así recorrer la lista completa :: El contrato es una lista; el número depende del modelo.
:::

:::explica ¿Por qué los errores de una herramienta vuelven como mensajes y no como excepciones?
:::respuesta
Con una excepción el modelo no se entera: la conversación se corta y decide tu capa de errores. Con un mensaje `tool` que dice qué falló, el modelo puede corregir los argumentos, elegir otra herramienta o explicarle el problema al cliente, y cada `tool_call` queda respondido. La excepción se reserva para lo que el modelo no puede arreglar: fallos de tu código o de la llamada al modelo.
:::
:::

:::tarjetas
P: ¿Qué tres mensajes forman el contrato de tool calling?
R: Los esquemas que envías en `tools`, los `tool_calls` que devuelve el modelo y el mensaje `tool` con el mismo `tool_call_id` que respondes. Ejecuta tu código, no el modelo.

P: ¿Qué es `arguments` en un `tool_call`?
R: Un string con JSON escrito por el modelo. Es entrada no confiable: se parsea y se valida.

P: ¿Qué cuatro fallos debe convertir `executeToolCall` en texto para el modelo?
R: Herramienta inexistente, argumentos que no son JSON, argumentos fuera del esquema y excepción al ejecutar.

P: ¿Qué garantiza `json_schema` estricto y qué no?
R: Garantiza que la salida cumple el esquema. No garantiza que los valores sean correctos: por eso se valida.

P: En un esquema estricto, ¿cómo se declara un campo que puede faltar?
R: Con `.nullable()`, no con `.optional()`: el campo sigue siendo obligatorio y vale `null` cuando no hay dato.

P: ¿Por qué el resultado de una herramienta debe ser corto?
R: Porque queda en el historial y se paga como entrada en todas las llamadas siguientes.
:::

## Siguiente paso

Haz el [Lab 2. Herramientas con contrato](lab02-tools.md): dos herramientas con Zod, tu propio `executeToolCall`, un viaje de ida y vuelta y `extractIntent`.

:::fuentes
- [Writing effective tools for agents](https://www.anthropic.com/engineering/writing-tools-for-agents), Anthropic, 11 de septiembre de 2025.
- [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents), Anthropic, 19 de diciembre de 2024.
- [Tool use overview](https://console.groq.com/docs/tool-use/overview), [Local tool calling](https://console.groq.com/docs/tool-use/local-tool-calling) y [Structured outputs](https://console.groq.com/docs/structured-outputs), GroqCloud, consultadas el 29 de noviembre de 2026.
- [ferbbo/closy-bot](https://github.com/ferbbo/closy-bot), commit `52004f4` del 26 de febrero de 2026.
:::
