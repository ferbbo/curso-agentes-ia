---
resumen: De dónde sale la factura de un agente, qué la baja sin cambiar de modelo y cómo enrutar entre modelos con respaldo y presupuesto.
horas: 1.5
dificultad: moderada
prereqs: [m03, m04, m11]
objetivos:
  - Calcular el costo de una ejecución a partir de los pasos del loop y explicar por qué la entrada domina
  - Elegir entre prompt caching, batch y streaming según lo que quieres mejorar
  - Elegir entre router previo, cascada con verificador y modelo por rol para una carga concreta
  - Decidir qué errores justifican un respaldo y qué hacer cuando un cliente agota su presupuesto
---

:::reto ¿Cuánto cuesta Mostrador al mes?
Mostrador atiende 1.000 conversaciones al día. Una ejecución típica son 8 pasos del loop. Las instrucciones y las herramientas pesan 2.500 tokens; cada paso agrega unos 600 tokens de resultados y el modelo genera unos 150.

Antes de leer:

1. Estima cuántos tokens de entrada se facturan en una ejecución.
2. De estas tres palancas, ¿cuál mirarías primero y por qué?: un modelo más barato, caché de prompt, menos pasos.

:::respuesta
1. **41.000 tokens de entrada**, no 7.300. En cada paso se reenvía todo lo anterior: el paso 1 envía 2.500, el paso 2 envía 3.250, y el paso 8 envía 7.750. La suma es 8 × 2.500 + 750 × (0 + 1 + … + 7) = 41.000. La salida son solo 1.200.
2. **Menos pasos y caché, antes que otro modelo.** La entrada crece con el cuadrado de los pasos, así que quitar pasos es lo que más pesa. La caché descuenta justo lo que se repite, que es casi todo. Cambiar de modelo viene después, con evals que demuestren que el barato alcanza.

Con `openai/gpt-oss-120b` esa ejecución cuesta cerca de 0,0069 dólares: unos 206 dólares al mes.
:::
:::

## Calentamiento

:::quiz Repaso de los módulos 4, 5 y 11
P: ¿Cuál de estos cambios deja inservible la caché de prompt de una conversación?
- [ ] Agregar un mensaje `user` al final :: Lo anterior sigue siendo un prefijo idéntico: se lee de caché.
- [x] Poner la hora actual en la primera línea del system prompt :: El prefijo cambia desde el primer token. Regla del módulo 4: lo estable primero, lo variable al final.
- [ ] Recibir un resultado de herramienta más largo :: Va al final; no altera el prefijo.

P: El router híbrido del módulo 5 pregunta a un modelo la categoría y este responde algo que no está en la lista. ¿Qué hace tu código?
- [ ] Usa la categoría más parecida :: «Parecida» no es un criterio determinista.
- [ ] Vuelve a preguntar hasta que acierte :: Sin tope es un bucle, y cada intento cuesta.
- [x] La trata como desconocida y va a la ruta por defecto :: Lista blanca: la salida de un modelo es texto libre hasta que tu código la valida. Aquí la usarás para elegir modelo.

P: Cambias el modelo de tu agente por uno más barato. ¿Cómo sabes si la calidad se mantiene?
- [ ] Pruebas cinco conversaciones a mano :: Cinco casos sin repetir no distinguen una regresión del ruido.
- [x] Corres la suite de evals del módulo 11, con varias repeticiones por caso, y comparas :: Sin evals, enrutar es apostar.
- [ ] Comparas los benchmarks públicos de los dos modelos :: No miden tu tarea ni tus herramientas.
:::

## Anatomía del costo: la entrada crece con el cuadrado de los pasos

La API no guarda estado (módulo 1), así que cada paso del loop reenvía la conversación completa: instrucciones, esquemas de herramientas y todo lo acumulado. Si el prefijo estable mide `P` tokens y cada paso agrega `n` tokens de resultados y `s` de salida, el paso `i` envía `P + (i − 1)·(n + s)`. Sumando `N` pasos:

```text
entrada total = N·P + (n + s) · N·(N − 1) / 2
```

El segundo término crece con el cuadrado de `N`. Con los valores del reto, 8 pasos envían 41.000 tokens y 16 pasos envían 130.000: más del triple por el doble de trabajo. Aunque el token de salida cuesta cuatro veces el de entrada, en la ejecución de 8 pasos la entrada es casi el 90 % de la factura.

:::widget costos
:::

La calculadora aplica esa fórmula. Con caché supone el caso ideal: desde el segundo paso, lo ya enviado se cobra a precio de caché. Sube los pasos de 8 a 16 y luego baja los «tokens nuevos por paso» de 600 a 200: recortar resultados de herramientas (módulo 4) pesa más que casi cualquier otra cosa.

Tres consecuencias:

- **Un agente cuesta más que un chat.** Anthropic midió que sus agentes usan unas 4 veces los tokens de una interacción de chat, y los sistemas multiagente unas 15.
- **El costo se mide por tarea resuelta, no por token.** Un modelo barato que necesita tres pasos más puede salir más caro.
- **La contabilidad sale de `usage`.** Cada respuesta trae sus tokens de entrada, de caché y de salida; `costUSD(usage, model)` del kit los multiplica por la tabla de precios. Sumarlo por cliente es lo que necesita un presupuesto.

:::quiz
P: Un agente pasa de 6 a 12 pasos por tarea tras agregarle herramientas muy granulares. ¿Qué pasa con los tokens de entrada?
- [ ] Se duplican :: Eso sería si cada paso enviara lo mismo. Cada paso envía todo lo anterior.
- [x] Crecen bastante más del doble, porque cada paso nuevo reenvía todos los anteriores :: El término cuadrático. Por eso el módulo 2 pedía pocas herramientas de alto nivel.
- [ ] No cambian: los esquemas de herramientas se envían una sola vez :: Los esquemas viajan en cada petición.
:::

## Bajar la factura sin cambiar de modelo

Antes de tocar el modelo hay tres mecanismos que cambian el precio o la espera de lo que ya envías.

**Prompt caching.** El proveedor guarda el procesamiento de un prefijo y cobra menos cuando se repite exactamente. En Groq es automático en los modelos GPT-OSS: 50 % de descuento sobre los tokens de entrada leídos de caché, expiración a las 2 horas sin uso, y cambiar las herramientas o `tool_choice` lo invalida. Esos tokens tampoco cuentan para los límites de uso. Se ven en `usage.prompt_tokens_details.cached_tokens`, que el kit expone como `cached_tokens`; los aciertos no están garantizados, así que mide `cached_tokens / prompt_tokens` en tus trazas. El descuento varía por proveedor (en Anthropic la lectura se cobra a 0,1 veces el precio de entrada o menos, y la entrada vive 5 minutos por defecto); lo que la rompe es igual en todos.

**Batch.** Para lo que no necesita respuesta inmediata: evals, resúmenes nocturnos, reprocesos. En Groq cuesta 50 % menos, con una ventana de 24 horas a 7 días, solo en planes de pago, y el descuento no se acumula con el de caché.

**Streaming.** No baja el costo ni el tiempo total: baja el tiempo hasta el primer token, que es lo que percibe quien mira un chat. En WhatsApp no hay streaming de tokens; ahí importa la latencia total, que depende del número de pasos y de la velocidad del modelo. Groq publica unos 1.000 tokens por segundo para `openai/gpt-oss-20b` y unos 500 para `openai/gpt-oss-120b`.

:::quiz
P: Tu tablero muestra `cached_tokens` en 0 en todas las llamadas de un agente con un system prompt de 3.000 tokens. ¿Qué revisas primero?
- [ ] Si el modelo es demasiado pequeño para tener caché :: En Groq los dos GPT-OSS la tienen.
- [x] Si algo cambia al inicio del prompt en cada petición: una fecha, un id de usuario o el orden de las herramientas :: La caché es por prefijo exacto: un token distinto al principio invalida lo que sigue.
- [ ] Si `max_tokens` es muy bajo :: Limita la salida; no afecta la caché de entrada.
:::

## Routing de modelos: decidir antes, comprobar después o repartir por rol

Cuando lo anterior está hecho, queda elegir modelo. Hay tres familias, y se combinan.

| Familia | Cuándo decide | Ventaja | Costo oculto |
|---|---|---|---|
| Router previo | Antes de generar, con reglas o un clasificador | Una sola llamada al modelo elegido | No puede rectificar si eligió mal |
| Cascada | Después de ver la respuesta del modelo rápido | Rectifica: escala si un verificador la rechaza | Cada escalamiento paga dos llamadas y la latencia de ambas |
| Modelo por rol | En el diseño: cada paso o subagente tiene su modelo | Sin lógica en tiempo de ejecución | Hay que evaluarlo por rol |

El **router previo** es el router del módulo 5 con otra salida: un modelo en vez de una ruta de negocio. Las reglas resuelven lo evidente gratis, un clasificador barato con lista blanca resuelve las dudas, y lo que siga en duda va al modelo capaz: equivocarse hacia arriba cuesta centavos; hacia abajo, una mala respuesta. Existen routers entrenados, como RouteLLM, cuyos autores reportan hasta 85 % de reducción de costo manteniendo el 95 % del rendimiento de GPT-4 en MT Bench. Son cifras suyas sobre modelos de 2024: sirven como idea, no como expectativa.

La **cascada** (la idea viene de FrugalGPT) depende de su verificador. Si es laxo, nunca escala y la calidad cae sin que nadie lo note; si es estricto, siempre escala y pagas los dos modelos. Por código se verifica lo de siempre: respuesta vacía o cortada, salida estructurada que no valida, una abstención. Un caso real es el clasificador de seguridad del modo automático de Claude Code: una primera etapa rápida de un solo token, inclinada a bloquear, y una segunda con razonamiento solo para lo que la primera marca. Con las dos, los falsos positivos bajan de 8,5 % a 0,4 %.

El **modelo por rol** es el habitual en agentes: el sistema de investigación de Anthropic usa Claude Opus 4 como agente líder y Claude Sonnet 4 en los subagentes. Su ventaja es que el cambio de modelo ocurre en una frontera natural de contexto. Dentro de una conversación, la caché de un modelo no le sirve a otro: si enrutas cada paso del loop por separado, pagas el prefijo completo en cada cambio. Enruta por conversación, por subagente o por paso de workflow.

:::aviso En Groq, el routing es más de latencia y límites que de precio
Entre los dos modelos de producción de Groq la diferencia de precio es de 2 veces (0,075 y 0,30 dólares por millón de tokens frente a 0,15 y 0,60; verificado en noviembre de 2026). Con ese margen, una cascada que escala la mitad de las veces no ahorra nada. Lo que sí ganas es velocidad y capacidad: los límites de uso son por modelo. En otros proveedores la escalera es más empinada: en Anthropic va de 0,10 dólares por millón de tokens de entrada en el modelo pequeño a 8 en el de frontera. La mecánica del laboratorio es la misma.
:::

```mermaid
flowchart TD
  A["Petición de un cliente"] --> B{"¿Presupuesto?"}
  B -- agotado --> C["Rechazar sin llamar al modelo"]
  B -- "límite blando" --> K["Modelo rápido, sin escalar"]
  B -- disponible --> D{"Reglas y clasificador"}
  D -- simple --> F["Modelo rápido"]
  K --> I
  D -- "complejo o dudoso" --> G["Modelo capaz"]
  F --> H{"Verificador"}
  H -- pasa --> I["Responder y cargar el costo"]
  H -- "no pasa" --> G
  G --> I
```

:::quiz
P: Tu cascada escala el 60 % de las peticiones. El modelo capaz cuesta el doble que el rápido. Frente a usar siempre el capaz, ¿qué estás pagando?
- [ ] Menos: el 40 % de las peticiones sale a mitad de precio :: Falta sumar el intento rápido de las que escalan.
- [x] Más: cada petición paga el intento rápido, y el 60 % paga además el capaz :: En unidades del rápido: 1 + 0,6 × 2 = 2,2 frente a 2, y con más latencia. La tasa de escalamiento es la variable que hay que vigilar.
- [ ] Lo mismo :: Haz la cuenta por petición: 1 + 0,6 × 2.
:::

## Respaldo, presupuestos, caché semántica y gateways

**Respaldo (fallback).** Es confiabilidad, no ahorro: qué hacer cuando el modelo elegido no responde. Un 429, un 5xx, un 498 (capacidad agotada en el nivel flex de Groq) o un tiempo agotado no dependen de tu petición y justifican probar otro destino. Un 400, un 401 o un 413 hablan de tu petición o de tu configuración: se propagan para que alguien los arregle. Dos cuidados: el SDK ya reintenta (`groq-sdk`, dos veces por defecto), y reintentos propios encima se multiplican; y el respaldo es otro modelo, que debe pasar las mismas evals.

**Presupuestos.** Un agente con loop puede gastar sin tope por un error o por abuso; OWASP lo lista como riesgo de seguridad («Unbounded Consumption»). La defensa es contabilizar por cliente con dos límites: uno blando, que degrada (modelo pequeño, sin escalamiento), y uno duro, que rechaza con una respuesta fija. Se evalúan antes de llamar, con lo ya gastado: el costo de una petición solo se conoce al terminar.

**Caché semántica.** Guarda respuestas completas y las reutiliza para preguntas «parecidas» según embeddings. Ahorra la llamada entera, pero cuanto más amplia la noción de parecido, más aciertos y más colisiones: un trabajo de 2026 logra secuestrar respuestas con una tasa de éxito del 86 %. Además, la respuesta guardada va directa al usuario sin que ningún modelo la relea. En un bot transaccional o con varios clientes, resérvala para preguntas frecuentes públicas, con clave por cliente y sin datos personales.

**Gateways.** Ponen delante de los proveedores una sola API con claves centralizadas, respaldos, routing entre proveedores, presupuestos y trazas. Los hay alojados (OpenRouter, Vercel AI Gateway, Cloudflare AI Gateway) y de código abierto para alojar tú (LiteLLM, Portkey). Resuelven el «entre proveedores»; qué modelo usa cada paso de tu agente sigue siendo decisión de tu código. También son un punto único de fallo con acceso a todas tus claves. El `RoutingClient` del laboratorio es un gateway mínimo dentro de tu proceso: implementa el puerto `ChatClient` y el resto del agente no se entera.

:::quiz
P: El modelo rápido devuelve HTTP 400 con `failed_generation` porque generó mal una llamada a herramienta. ¿Qué hace el router?
- [ ] Lo manda al respaldo: es un error del modelo :: Un respaldo automático esconde el problema y duplica el gasto.
- [x] Lo propaga: no es un fallo transitorio del proveedor :: Quien llama decide qué hacer. El respaldo es para 429, 5xx y tiempos agotados.
- [ ] Reintenta tres veces en el mismo modelo :: El SDK ya reintenta lo transitorio, y esto no lo es.
:::

## Demostración: la conversación mide 458 tokens, la factura no

Un agente guionizado hace cuatro consultas a la tienda y responde. `onStep` anota los tokens de entrada de cada paso.

:::predice ¿Cuántos tokens de entrada se facturan?
```ts
import { runAgent } from '@kit/agent';
import { ScriptedModel, callTool, say } from '@kit/scripted';
import { createStore } from '@kit/fixtures/store';
import { storeTools } from '@kit/store-tools';
import { costUSD } from '@kit/pricing';
import { MODELOS } from '@kit/models';
import { estimateTokens } from '@kit/tokens';

const modelo = new ScriptedModel([
  callTool('consultar_pedido', { pedido_id: '4819' }),
  callTool('buscar_productos', { consulta: 'filtros v60' }),
  callTool('ver_producto', { sku: 'FIL-V60-100' }),
  callTool('ver_producto', { sku: 'MET-V60-02' }),
  say('Tu pedido 4819 llegó el 24 de noviembre. Los filtros cónicos 02 son los del dripper V60.'),
]);

const porPaso: number[] = [];
const r = await runAgent({
  client: modelo,
  system: 'Eres Mostrador, el asistente de Café Altura.',
  input: '¿Ya llegó mi pedido 4819? ¿Los filtros que pedí sirven para el dripper?',
  tools: storeTools(createStore()),
  onStep: (paso) => void porPaso.push(paso.usage.prompt_tokens),
});

console.log('entrada por paso:', porPaso);
console.log('entrada facturada:', r.usage.prompt_tokens, '| salida:', r.usage.completion_tokens);
console.log('conversación final:', estimateTokens(r.messages), 'tokens');
for (const m of [MODELOS.rapido, MODELOS.capaz]) console.log(m, costUSD(r.usage, m).toFixed(6), 'USD');
```

La conversación final mide 458 tokens estimados. ¿Cuánto suma la entrada facturada? ¿Qué paso es el más caro?

:::respuesta
```text
entrada por paso: [ 590, 696, 827, 907, 985 ]
entrada facturada: 4005 | salida: 91
conversación final: 458 tokens
openai/gpt-oss-20b 0.000328 USD
openai/gpt-oss-120b 0.000655 USD
```

Se facturan 4.005 tokens de entrada: casi nueve veces el tamaño de la conversación. El primer paso ya cuesta 590 porque los esquemas de las cinco herramientas viajan en cada petición, y el más caro es el último, que no llama a ninguna herramienta pero reenvía todo. Si desde el segundo paso el prefijo repetido se leyera de caché, la ejecución con el modelo capaz bajaría de 0,000655 a 0,000429 dólares.
:::
:::

:::parsons Ordena la decisión del router para una petición
if (spent >= budget.hardUSD) throw new BudgetExceededError(tenant)
const degraded = spent >= budget.softUSD
const level = degraded ? 'fast' : await pick(req)
let res = await callWithBackup(targets[level], req)
if (level === 'fast' && !degraded && !(await verify(req, res))) res = await callWithBackup(targets.smart, req)
return res
:::

## En closy-bot

:::closy Un proveedor, un modelo, ningún presupuesto
`LlmService.getProvider` es un `switch` con un único caso, `groq` (`apps/api/src/llm/llm.service.ts`, líneas 281 a 289), y el modelo por defecto es `llama-3.1-70b-versatile` (`apps/api/src/llm/providers/groq-llm.provider.ts`, línea 31), que Groq retiró en enero de 2025. No hay selección de modelo: el mismo atiende la clasificación de intents con `maxTokens: 100` y la generación de 500. El proveedor devuelve `usage`, pero solo se escribe en un log de nivel `debug`: no se guarda ni se suma por comercio, y no hay precios ni presupuesto.
:::

:::closy Tiempos y reintentos que no hacen lo que dicen
El clasificador de intents pide `timeout: 2000` (`apps/api/src/orchestrator/route-decision.service.ts`), pero `generateSimple` no pasa ese valor al proveedor (`llm.service.ts`, líneas 159 a 187): rige el global de 30 segundos. El proveedor hace hasta 3 intentos y decide si un error es reintentable buscando texto en `error.message` (`rate limit`, `timeout`, `503`) en lugar de mirar el código de estado (`groq-llm.provider.ts`, líneas 154 a 168), encima de los reintentos del SDK. En el peor caso una clasificación tarda 3 × 30 segundos más las esperas, dentro de la petición del webhook. Lo que sí está resuelto: cada punto de llamada tiene una respuesta determinista de reserva.
:::

## Errores frecuentes

- **Estimar el costo por el tamaño de la conversación.** *Síntoma:* la factura es varias veces lo previsto. *Causa:* cada paso reenvía todo, incluidos los esquemas de herramientas.
- **Enrutar sin evals.** *Síntoma:* el costo baja y, semanas después, suben los reclamos. *Causa:* se cambió de modelo mirando el precio por token y no la tasa de tareas resueltas.
- **Respaldo para cualquier error.** *Síntoma:* los errores 400 desaparecen de los tableros y el gasto sube. *Causa:* el router reintenta en otro modelo peticiones que están mal formadas.
- **Contabilidad que solo ve la respuesta final.** *Síntoma:* el presupuesto nunca se alcanza aunque la factura crece. *Causa:* no se cargan el clasificador ni los intentos que la cascada descartó.

## Cierre

:::quiz Comprueba lo aprendido
P: Un agente con prefijo de 2.000 tokens hace 10 pasos y cada paso agrega 500 tokens. ¿Cuántos tokens de entrada envía en total?
- [ ] 7.000 :: Ese es el tamaño final de la conversación, no la suma de los diez envíos.
- [ ] 20.000 :: Falta lo acumulado: 500 × (0 + 1 + … + 9).
- [x] 42.500 :: 10 × 2.000 + 500 × 45. Más de la mitad viene del término que crece con el cuadrado.

P: Tienes que resumir 20.000 conversaciones de ayer para un informe semanal. ¿Qué palanca aplica?
- [ ] Streaming :: No hay nadie mirando la respuesta llegar.
- [x] Batch :: No es urgente: se envía como lote con descuento y se recoge horas después.
- [ ] Cascada con verificador :: Puede sumarse, pero lo primero es no pagar precio de tiempo real por algo que no lo es.

P: ¿Qué diferencia práctica hay entre un router previo y una cascada?
- [ ] El router previo es más preciso :: Depende de sus señales; no es una propiedad del patrón.
- [x] El router decide sin ver ninguna respuesta y no puede rectificar; la cascada ve la respuesta barata y puede escalar, pagando dos llamadas cuando lo hace :: Por eso se combinan: el router evita intentos inútiles y la cascada atrapa lo que se mandó mal al rápido.
- [ ] La cascada no necesita evals :: Su verificador es justo lo que más necesita evaluarse.

P: ¿Por qué el límite de presupuesto se comprueba antes de llamar y con lo ya gastado?
- [x] Porque el costo de una petición solo se conoce cuando llega su `usage` :: Un cliente puede pasarse, como máximo, por una petición.
- [ ] Porque comprobar después es más lento :: Es una comparación de dos números.
- [ ] Porque el proveedor rechaza peticiones sin presupuesto :: El proveedor no conoce a tus clientes.
:::

:::explica ¿Por qué en Groq una cascada casi no ahorra dinero?
Explícalo con números, y di qué sí se gana.

:::respuesta
El modelo capaz cuesta el doble que el rápido. Si la cascada escala una fracción `e` de las peticiones, el costo medio en unidades del rápido es `1 + 2e`, frente a `2` de usar siempre el capaz. Solo hay ahorro si `e` es menor que 0,5, y con `e` de 0,3 es del 20 %, a cambio de más latencia en lo que escala y de mantener un verificador. Lo que sí se gana es velocidad, porque el modelo rápido genera el doble de tokens por segundo, y capacidad, porque los límites se cuentan por modelo. Con una diferencia de precio de 80 veces, la misma cascada con `e` de 0,3 cuesta `1 + 24` frente a `80`: ahorra cerca del 70 %.
:::
:::

:::tarjetas
P: ¿Por qué los tokens de entrada dominan el costo de un agente?
R: Porque cada paso reenvía toda la conversación. La entrada total es N·P + (n + s)·N·(N − 1)/2: crece con el cuadrado de los pasos.

P: ¿Qué rompe la caché de prompt?
R: Cualquier cambio en el prefijo: herramientas, `tool_choice`, un dato variable al inicio del system prompt, o cambiar de modelo. Es por coincidencia exacta de prefijo.

P: ¿Cuáles son las tres familias de routing de modelos?
R: Router previo (decide antes de generar), cascada (prueba el rápido, verifica y escala) y modelo por rol (cada paso o subagente tiene el suyo).

P: ¿Qué variable decide si una cascada ahorra?
R: La tasa de escalamiento, que depende de la calidad del verificador. Cada escalamiento paga las dos llamadas.

P: ¿Qué errores justifican un respaldo?
R: Los transitorios que no dependen de la petición: 429, 5xx, capacidad agotada y tiempos agotados. Los 4xx de la petición se propagan.

P: ¿Qué hacen el límite blando y el duro de un presupuesto por cliente?
R: El blando degrada: modelo rápido y sin escalamiento. El duro rechaza sin llamar al modelo. Ambos se evalúan con lo ya gastado.
:::

## Siguiente paso

Construye el router con cascada, respaldo y presupuesto en el [laboratorio 13](lab13-routing.md).

:::fuentes
- Documentación de GroqCloud, consultada el 29 de noviembre de 2026: [modelos y precios](https://console.groq.com/docs/models), [prompt caching](https://console.groq.com/docs/prompt-caching), [batch](https://console.groq.com/docs/batch), [límites de uso](https://console.groq.com/docs/rate-limits), [códigos de error](https://console.groq.com/docs/errors) y [flex](https://console.groq.com/docs/flex-processing).
- [groq-sdk](https://www.npmjs.com/package/groq-sdk) 1.6.0: reintentos y tiempo máximo por defecto.
- [How we built our multi-agent research system](https://www.anthropic.com/engineering/built-multi-agent-research-system), Anthropic.
- [How we built Claude Code auto mode](https://www.anthropic.com/engineering/claude-code-auto-mode), Anthropic, 25 de marzo de 2026.
- Documentación de Claude, consultada el 29 de noviembre de 2026: [prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) y [precios](https://platform.claude.com/docs/en/about-claude/pricing).
- [RouteLLM](https://github.com/lm-sys/RouteLLM), LMSYS, 2024. [FrugalGPT](https://arxiv.org/abs/2305.05176), Chen, Zaharia y Zou, 2023.
- [OWASP 2026 LLM Top 10 released](https://www.helpnetsecurity.com/2026/08/06/owasp-2026-llm-top-10-released/), Help Net Security, 6 de agosto de 2026.
- [arXiv 2601.23088](https://arxiv.org/html/2601.23088), 2026: ataque de colisión sobre cachés semánticas.
- Gateways: [OpenRouter](https://openrouter.ai/docs/features/model-routing), [Vercel AI Gateway](https://vercel.com/docs/ai-gateway), [Cloudflare AI Gateway](https://developers.cloudflare.com/ai-gateway/), [LiteLLM](https://github.com/BerriAI/litellm) y [Portkey](https://github.com/Portkey-AI/gateway).
- Análisis de `ferbbo/closy-bot` hecho para este curso (rutas y líneas citadas en el texto).
:::
