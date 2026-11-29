---
resumen: Cómo funciona el loop de tool calling, por qué necesita cuatro condiciones de parada y cómo se lee una traza para depurarlo.
horas: 1.5
dificultad: moderada
prereqs: [m02]
objetivos:
  - Explicar qué conserva el loop de tool calling de ReAct y qué dejó atrás.
  - Ordenar las cinco operaciones del loop y justificar por qué el historial debe quedar con pares completos.
  - Elegir condiciones de parada y decidir qué hace quien llama al loop con cada `stopReason`.
  - Escribir un system prompt de agente con rol, límites, cuándo parar y cuándo preguntar.
  - Leer una traza para ubicar si el fallo está en el modelo, en una herramienta o en el loop.
---

:::reto Un viaje de ida y vuelta no alcanza
En el laboratorio 2 hiciste a mano un viaje modelo → herramienta → modelo. Ahora llega este mensaje a Mostrador:

> Cancela el pedido 4821. Si no se puede, dime cuándo llega.

No sabes cuántas herramientas hará falta llamar: depende de lo que responda la primera. Escribe en seudocódigo la función que atiende este mensaje con cualquier número de viajes y haz la lista de las formas en que podría no terminar nunca, o terminar mal.

:::respuesta
Un `while`: llamar al modelo, guardar su respuesta, ejecutar las herramientas que pida, guardar los resultados y volver a llamar. Termina cuando el modelo responde sin pedir herramientas.

Formas de fallar: el modelo pide herramientas sin parar; una herramienta lanza una excepción y tumba el turno; cada vuelta reenvía el historial y el costo crece sin techo; el cliente se fue y el loop sigue gastando; el modelo pide dos herramientas y solo contestas una. Cada punto es una decisión de diseño de este módulo, y la toma tu código, no el modelo.
:::
:::

## Calentamiento

:::quiz De los módulos 1 y 2
P: Un servicio procesa cada mensaje con tres llamadas al modelo, siempre en el mismo orden: extraer datos, validar en código y redactar. ¿Qué es?
- [x] Un workflow :: El camino lo fija tu código; el modelo solo resuelve cada paso.
- [ ] Un agente, porque llama al modelo varias veces :: A un agente lo define quién decide el siguiente paso, no cuántas llamadas hace.
- [ ] Un agente, porque valida entre pasos :: Esa compuerta en código es propia de un workflow.

P: En el segundo turno envías a la API solo el mensaje nuevo del usuario y el modelo ya no sabe cómo se llama. ¿Cuál es la causa?
- [ ] La temperatura está muy alta :: La temperatura no cambia lo que el modelo recibe.
- [x] La API no guarda estado: el historial lo reenvías tú :: Lo que no va en `messages` no existe para el modelo.
- [ ] Venció la sesión con el proveedor :: No hay sesión: cada petición es independiente.

P: El modelo devuelve un `tool_call` con `arguments: "{pedido_id: 4821"`. ¿Qué hace tu código?
- [ ] Lanza una excepción y aborta el turno :: El modelo pierde la oportunidad de corregirse y el usuario queda sin respuesta.
- [ ] Repara el JSON con una expresión regular y ejecuta :: Adivinar los argumentos de una acción es más riesgoso que pedirlos de nuevo.
- [x] Responde con un mensaje `tool` que explica el error :: Vuelve como texto accionable, con el mismo `tool_call_id`, y el modelo reintenta.
:::

## De ReAct al loop de tool calling

ReAct (Yao y otros, octubre de 2022) propuso intercalar razonamiento y acción: el modelo escribe un `Thought`, propone una `Action`, tu código la ejecuta y le devuelve una `Observation`, y así hasta la respuesta. Todo era texto: le pedías un formato al modelo y sacabas la acción con un parser.

Hoy usas el mismo ciclo con dos cambios. La acción llega estructurada en `tool_calls`, con el contrato del módulo 2. Y el razonamiento ya no ocupa una línea `Thought:` que tú administras: ocurre dentro del modelo. El loop que Anthropic describe para su SDK de agentes es «reunir contexto, actuar, verificar, repetir», sin parser de pensamientos.

| Diseño original | Qué quedó en la práctica |
|---|---|
| ReAct: pensar, actuar y observar en texto | La esencia, convertida en el loop de tool calling nativo |
| Plan-and-execute | El plan como artefacto que el agente mantiene (módulo 7) |
| Reflexion: autocrítica en texto | Un evaluador separado del generador (módulos 5 y 7) |
| ReWOO, Tree of Thoughts, LATS | Poco más que literatura académica (inferencia: no aparecen en los escritos de ingeniería revisados para el curso) |

El loop en sí es pequeño: el proyecto mini-swe-agent se presenta como «The 100 line AI agent», y Simon Willison define un agente como un modelo que ejecuta herramientas en un loop para alcanzar un objetivo. Lo que hace bueno o malo a un agente está alrededor: herramientas, contexto, condiciones de parada y trazas. Por eso lo escribes tú antes de usar un framework.

:::quiz
P: Heredas un agente de 2023 que le pide al modelo escribir `Action: buscar[filtros v60]` y extrae la acción con una expresión regular. ¿Qué ganas al pasarlo a tool calling nativo?
- [x] Argumentos estructurados que validas contra un esquema, sin parser propio :: La acción llega como `tool_calls` con JSON.
- [ ] Que el modelo deje de equivocarse de herramienta :: Eso depende de las descripciones y del prompt, no del formato de la llamada.
- [ ] Que ya no haga falta un loop :: El ciclo actuar y observar es el mismo. Solo cambia cómo viaja la acción.
:::

## Anatomía del loop

El estado del loop es una sola cosa: la lista `messages`. Cada vuelta hace cinco operaciones:

1. **Llamar** al modelo con el historial completo y los esquemas de las herramientas.
2. **Anexar** su respuesta al historial tal como llegó, con sus `tool_calls`.
3. **Ejecutar** cada herramienta pedida.
4. **Devolver** un mensaje `tool` por cada `tool_call`, con su `tool_call_id`.
5. **Repetir**. Si la respuesta no trajo `tool_calls`, esa es la respuesta final.

```mermaid
flowchart TD
  A["Entrada: system y mensajes"] --> B{"¿Hay que parar?"}
  B -- "sí" --> Z["Terminar con su stopReason"]
  B -- "no" --> C["1. Llamar al modelo"]
  C --> D["2. Anexar la respuesta"]
  D --> E{"¿Trae tool_calls?"}
  E -- "no" --> F["Terminar: done"]
  E -- "sí" --> G["3. Ejecutar cada herramienta"]
  G --> H["4. Anexar un resultado por tool_call_id"]
  H -- "5. Repetir" --> B
```

Dos reglas mantienen sano el historial.

**Pares completos.** Una respuesta puede traer varios `tool_calls`. Antes de volver al modelo, cada uno necesita su mensaje `tool`, emparejado por `tool_call_id` y en el mismo orden. Los modelos GPT-OSS de Groq no piden herramientas en paralelo, pero otros del catálogo sí, como `qwen/qwen3.8-27b` (verificado en noviembre de 2026). Tu loop no debe depender de cuál uses.

**Los errores de herramienta son observaciones.** Si `cancelar_pedido` falla porque el pedido ya salió, eso no es una excepción de tu programa: es información que el modelo necesita para decidir el siguiente paso. Vuelve como contenido del mensaje `tool`, como recomienda la documentación de Groq.

Lo que sí es una excepción es que falle la llamada al modelo. Groq valida los `tool_calls` en el servidor: si el modelo genera uno inválido, responde HTTP 400 con un campo `failed_generation`. Ese `try/catch` va alrededor de `client.chat`, no de la herramienta.

:::traza El mensaje del reto, paso a paso
usuario: Cancela el pedido 4821. Si no se puede, dime cuándo llega.
? ¿Qué pedirá el modelo primero? :: La cancelación: es lo que pidió el usuario. Todavía no sabe que va a fallar.
llamada: cancelar_pedido({"pedido_id":"4821"})
? La tienda rechaza la cancelación. ¿Qué recibe el modelo? :: Un mensaje `tool` con el error como texto. El loop sigue.
resultado: Error al ejecutar cancelar_pedido: El pedido 4821 está en estado "en_transito" y ya no se puede cancelar.
llamada: consultar_pedido({"pedido_id":"4821"})
resultado: {"id":"4821","estado":"en_transito","entregaEstimada":"2026-12-03","transportadora":"Coordinadora", …}
? ¿Cómo sabe el loop que terminó? :: La siguiente respuesta no trae `tool_calls`.
modelo: No pude cancelarlo porque ya va en camino con Coordinadora. Llega el 3 de diciembre.
codigo: stopReason: done · 3 llamadas al modelo
:::

## Condiciones de parada

«El modelo deja de pedir herramientas» es la única salida que depende del modelo. Las otras tres dependen de ti, y cada una cubre un fallo distinto.

| Condición | `stopReason` | Qué fallo cubre |
|---|---|---|
| Respuesta sin `tool_calls` | `done` | Ninguno: es el final normal |
| Tope de pasos (`maxSteps`) | `max_steps` | El modelo repite llamadas o no converge |
| Presupuesto de tokens | `max_tokens` | Pocos pasos, pero cada uno muy caro |
| Cancelación (`AbortSignal`) | `aborted` | El usuario se fue, venció un timeout o el proceso se apaga |

El tope de pasos no basta solo: cada paso reenvía todo el historial, así que cuatro pasos con resultados enormes pueden costar más que veinte pequeños. El presupuesto de tokens tampoco: se revisa después de cada llamada, cuando ya gastaste, y no distingue un agente que avanza de uno que da vueltas.

En «Building effective agents», Anthropic pide lo mismo: además del final natural, condiciones de parada como un máximo de iteraciones. Claude Code en modo automático tiene la suya: tras 3 denegaciones de permiso seguidas o 20 en total, se detiene y escala a la persona.

Cada motivo tiene su `stopReason` porque quien llama al loop hace algo distinto con cada uno. Con `done` responde. Con `max_steps` o `max_tokens` no hay respuesta final: toca un mensaje de respaldo o escalar a una persona. Con `aborted` no se envía nada.

:::traza Un agente que no converge
usuario: ¿Tienen el café de Huila?
llamada: ver_producto({"sku":"HUILA"})
resultado: Error al ejecutar ver_producto: No existe el producto HUILA.
llamada: ver_producto({"sku":"CAFE-HUILA"})
resultado: Error al ejecutar ver_producto: No existe el producto CAFE-HUILA.
? El modelo sigue probando códigos. ¿Qué lo detiene? :: Nada que dependa de él. Solo `maxSteps` o el presupuesto de tokens.
llamada: ver_producto({"sku":"HUILA-340"})
resultado: Error al ejecutar ver_producto: No existe el producto HUILA-340.
codigo: stopReason: max_steps · 3 llamadas al modelo · output vacío
? ¿Dónde está el arreglo: en el loop, en el modelo o en la herramienta? :: En la herramienta: el error no dice qué hacer. El tope cortó el daño; no lo arregló.
codigo: arreglo en ver_producto: «No existe el producto HUILA. Usa buscar_productos para encontrar el sku.»
:::

## El system prompt de un agente

El prompt de una llamada suelta describe una tarea. El de un agente describe cómo comportarse durante un número de pasos que no conoces. Cuatro partes cubren casi todo:

- **Rol y objetivo.** Quién es y para qué está, en una o dos frases.
- **Límites.** Qué no hace y de dónde salen los datos: «el estado de un pedido sale siempre de una herramienta».
- **Cuándo parar.** «Cuando tengas los datos, responde y deja de llamar herramientas. Si una herramienta falla dos veces, dilo.» Es la contraparte de `maxSteps`: el tope corta el daño y el prompt evita llegar a él.
- **Cuándo preguntar.** Qué datos solo conoce el usuario. Sin esto, el modelo prefiere adivinar un número de pedido a preguntar.

Anthropic lo llama escribir a la altitud correcta: entre la lógica cableada en el prompt, que se rompe con el primer caso nuevo, y la guía vaga. La meta es el conjunto mínimo de información que describe por completo el comportamiento esperado.

El prompt no reemplaza a las guardas en código. «No canceles pedidos en tránsito» en el prompt es una sugerencia; la regla vive en `cancelOrder`, que lanza un error.

:::quiz
P: Mostrador responde «tu pedido llega el viernes» sin haber llamado a `consultar_pedido`. ¿Qué revisas primero?
- [x] Los límites del prompt y la descripción de la herramienta :: Falta decir que el estado de un pedido sale siempre de la herramienta, o cuándo usarla.
- [ ] Subir `maxSteps` :: El agente no se quedó sin pasos: decidió no usar ninguno.
- [ ] Capturar la excepción en el loop :: No hubo ninguna. El loop hizo lo correcto con una respuesta sin `tool_calls`.
:::

## Leer trazas para depurar

Cuando un agente falla, el mensaje final casi nunca dice por qué. La traza sí. Léela con tres preguntas, en este orden:

1. **¿Qué vio el modelo antes de equivocarse?** Si el dato no estaba en `messages`, el modelo no falló: le faltó contexto.
2. **¿Qué decidió?** Una herramienta equivocada o unos argumentos malos apuntan a la descripción de la herramienta o al prompt.
3. **¿Qué le devolvió tu código?** Un resultado vacío, enorme o un error que no dice qué hacer apunta a la herramienta. Un `tool_call` sin resultado apunta al loop.

En el laboratorio tu loop expone un hook `onStep` que recibe cada paso: petición, respuesta, resultados y consumo. Con él imprimes estas mismas trazas; en el módulo 14 se convierte en spans de OpenTelemetry.

:::traza Diagnostica: ¿modelo, herramienta o loop?
usuario: ¿Cómo van mis pedidos 4821 y 4822?
modelo: Reviso los dos.
llamada: consultar_pedido({"pedido_id":"4821"})
llamada: consultar_pedido({"pedido_id":"4822"})
resultado: {"id":"4821","estado":"en_transito","entregaEstimada":"2026-12-03", …}
? Cuenta las llamadas y los resultados. ¿Qué sabe el modelo del 4822? :: Nada. Hay dos `tool_calls` y un solo resultado.
modelo: El 4821 llega el 3 de diciembre. El 4822 también va en camino.
? El 4822 está en estado «preparando». ¿De quién es el error? :: Del loop, y lo encuentras con la tercera pregunta, no leyendo el prompt.
codigo: el loop ejecutó solo tool_calls[0] · 2 llamadas, 1 resultado · el modelo rellenó el hueco
:::

## Demostración

El mensaje del reto con el loop de referencia del kit y un modelo guionizado:

```ts title="demo-loop.ts"
import { runAgent } from '@kit/agent';
import { ScriptedModel, callTool, say } from '@kit/scripted';
import { storeTools } from '@kit/store-tools';
import { createStore } from '@kit/fixtures/store';

const store = createStore();
const modelo = new ScriptedModel([
  callTool('cancelar_pedido', { pedido_id: '4821' }),
  callTool('consultar_pedido', { pedido_id: '4821' }),
  say('No pude cancelarlo porque ya va en camino. Llega el 3 de diciembre.'),
]);

const r = await runAgent({
  client: modelo,
  input: 'Cancela el pedido 4821; si no se puede, dime cuándo llega.',
  tools: storeTools(store),
  maxSteps: 5,
});

console.log(r.stopReason, r.steps, store.efectos.length);
console.log(r.messages.map((m) => m.role).join(' '));
```

:::predice ¿Qué imprime? ¿Y si cambias `maxSteps` a 2?
Escribe las dos líneas de salida. Luego di qué cambia con `maxSteps: 2`: el `stopReason`, el último mensaje del historial y `r.output`.

:::respuesta
Con `maxSteps: 5`:

```text
done 3 0
user assistant tool assistant tool assistant
```

Tres llamadas al modelo y cero efectos en la tienda: la cancelación falló dentro de la herramienta y volvió como observación.

Con `maxSteps: 2` imprime `max_steps 2 0` y el historial termina en `tool`: el loop ejecutó la consulta, pero no le quedaba una llamada para que el modelo redactara. `r.output` es una cadena vacía. Por eso quien llama mira `stopReason` antes de enviar nada.
:::
:::

:::parsons Ordena el cuerpo del `while (true)` para que el historial quede completo también al terminar
if (++steps > maxSteps) return finish('max_steps');
const res = await client.chat({ messages, tools: schemas });
messages.push(res.message);
if (!res.message.tool_calls?.length) return finish('done', res.message.content);
for (const call of res.message.tool_calls) messages.push(await executeToolCall(call, tools));
:::

## En closy-bot

:::closy No hay loop, pero sí una condición de parada
closy-bot nunca llama al modelo en un ciclo. La interfaz del proveedor, `GenerateResponseParams` en `apps/api/src/llm/interfaces/llm-provider.interface.ts`, no tiene campo `tools`, y en `apps/api/src` no aparece `tool_calls`. Es un workflow de routing.

Aun así tiene algo parecido a un `maxSteps` por conversación. En `apps/api/src/orchestrator/conversation.orchestrator.ts`, si el router clasifica tres mensajes seguidos como `UNKNOWN`, escala a una persona: un tope con una salida útil. Lo mejorable es dónde vive el contador: un `Map` en la memoria del proceso (línea 72), que se pierde al reiniciar y no funciona con dos instancias.

Un loop como el tuyo cabría en esa misma ruta `UNKNOWN` (líneas 392 a 431), con los servicios de dominio que ya existen como herramientas (`CatalogService.searchProducts`, `CartService.addItem`) y el checkout y los pagos fuera del registro.
:::

## Errores frecuentes

- **Responder solo el primer `tool_call`.** Síntoma: el modelo inventa el dato que faltaba o vuelve a pedir la misma herramienta. Causa: el loop lee `tool_calls[0]` en vez de recorrerlos todos.
- **Tratar el error de una herramienta como excepción.** Síntoma: el agente se cae con el primer pedido que no existe. Causa: un `throw` que cruza el loop en vez de un mensaje `tool`. Al revés también falla: un HTTP 400 con `failed_generation` viene de la llamada al modelo y necesita su propio `try/catch`.
- **Enviar `output` sin mirar `stopReason`.** Síntoma: el cliente recibe un mensaje vacío. Causa: el loop terminó por `max_steps` y quien lo llama lo trató como `done`.
- **Subir `maxSteps` cuando el agente no converge.** Síntoma: los mismos fallos, más caros. Causa: un error de herramienta poco accionable o un prompt que no dice cuándo parar.

## Cierre

:::quiz
P: `buscar_productos` devolvió 300 productos y tu agente gastó 40.000 tokens en cuatro pasos. Tenías `maxSteps: 10`. ¿Qué condición lo habría cortado?
- [x] Un presupuesto de tokens acumulados :: El tope de pasos no ve el tamaño de cada paso.
- [ ] Un `maxSteps` de 5 :: Habría terminado igual en el paso 4, con el mismo gasto.
- [ ] Un `AbortSignal` :: Solo si alguien cancela, y nadie estaba mirando.

P: El loop devuelve `stopReason: "max_steps"` y `output: ""`. ¿Qué hace el servicio que atiende el chat?
- [ ] Envía el `output` tal cual :: El cliente recibe un mensaje vacío.
- [ ] Vuelve a ejecutar el loop con el doble de pasos :: Repites el mismo recorrido y pagas dos veces.
- [x] Envía un mensaje de respaldo o escala a una persona, y guarda la traza :: No hay respuesta final. La traza dice por qué no convergió.

P: El usuario cierra el chat cuando el agente va en el paso 2 de 8. ¿Qué diseño es correcto?
- [ ] Dejar que termine :: Seis llamadas más que nadie va a leer, y quizá herramientas con efectos.
- [x] Una señal que el loop revisa antes de cada llamada y pasa al cliente del modelo :: Termina con `aborted`, sin lanzar y con el historial en pares completos.
- [ ] Matar el proceso :: Pierdes el historial y puedes cortar una herramienta a la mitad.

P: Groq responde HTTP 400 con `failed_generation`. ¿Dónde lo manejas?
- [ ] Dentro de `executeToolCall` :: Nunca llega ahí: no hubo `tool_call` que ejecutar.
- [x] Alrededor de la llamada al modelo :: El servidor rechazó la llamada inválida antes de responderte.
- [ ] En el system prompt :: Mejores esquemas reducen la frecuencia, pero el error hay que capturarlo igual.
:::

:::explica Observación o excepción
Explícale a un colega por qué el error de `cancelar_pedido` vuelve al modelo como un mensaje y, en cambio, un 503 del proveedor del modelo no.

:::respuesta
El error de la herramienta es un hecho del dominio que cambia el plan: el modelo puede consultar el pedido, proponer otra cosa o explicárselo al cliente. Si lo lanzas como excepción, le quitas esa decisión y el turno muere.

El 503 no es información para el modelo: no hubo respuesta que anexar ni nada que pueda decidir con él. Lo resuelve tu código con reintentos, un modelo de respaldo o un error hacia quien llamó.
:::
:::

:::tarjetas
P: ¿Cuáles son las cinco operaciones del loop de un agente?
R: Llamar al modelo, anexar su respuesta, ejecutar las herramientas, devolver un resultado por `tool_call` y repetir hasta que no pida más.

P: ¿Qué es la regla de pares completos?
R: Cada `tool_call` recibe un mensaje `tool` con su `tool_call_id`, en orden, antes de volver al modelo.

P: ¿Por qué el error de una herramienta vuelve como mensaje y no como excepción?
R: Porque es información que el modelo usa para decidir el siguiente paso. Una excepción mata el turno.

P: ¿Qué cuatro condiciones de parada necesita un loop?
R: Respuesta sin `tool_calls`, tope de pasos, presupuesto de tokens y cancelación. Cada una con su `stopReason`.

P: ¿Qué cuatro partes lleva el system prompt de un agente?
R: Rol y objetivo, límites, cuándo parar y cuándo preguntar.

P: ¿Con qué tres preguntas se lee una traza?
R: Qué vio el modelo, qué decidió y qué le devolvió tu código.

:::

## Siguiente paso

Escribe tu propio loop en [el laboratorio 3](lab03-loop.md).

:::fuentes
- [ReAct: Synergizing Reasoning and Acting in Language Models](https://arxiv.org/abs/2210.03629), Yao y otros, octubre de 2022.
- [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents), Anthropic, 19 de diciembre de 2024.
- [Building agents with the Claude Agent SDK](https://claude.com/blog/building-agents-with-the-claude-agent-sdk), Anthropic, 29 de septiembre de 2025.
- [Designing agentic loops](https://simonwillison.net/2025/Sep/30/designing-agentic-loops), Simon Willison, 30 de septiembre de 2025.
- [mini-swe-agent](https://github.com/SWE-agent/mini-swe-agent), repositorio del proyecto SWE-agent.
- [How we built Claude Code auto mode](https://www.anthropic.com/engineering/claude-code-auto-mode), Anthropic.
- [Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents), Anthropic, 29 de septiembre de 2025.
- [Tool use overview](https://console.groq.com/docs/tool-use/overview) y [Local tool calling](https://console.groq.com/docs/tool-use/local-tool-calling), documentación de Groq, consultada en noviembre de 2026.
- [closy-bot](https://github.com/ferbbo/closy-bot), commit `52004f4` del 26 de febrero de 2026, leído para este curso.
:::
