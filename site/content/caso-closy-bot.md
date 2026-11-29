---
resumen: Lectura guiada de closy-bot, un workflow de routing con flujos deterministas. Qué decide el código, qué decide el modelo y qué le falta.
horas: 3
dificultad: moderada
prereqs: [m05, m15]
objetivos:
  - Clasificar closy-bot con el vocabulario del curso y justificarlo con archivos y líneas
  - Trazar un mensaje desde el webhook de WhatsApp hasta la respuesta enviada
  - Separar las decisiones que toma el código de las que toma el modelo
  - Priorizar las brechas del repositorio y asociar cada una al módulo y al laboratorio que la cierran
---

Este caso es tu propio repositorio. Todo lo que se afirma aquí se leyó en un commit; ábrelo en él (`git checkout 52004f4`), porque en `main` las líneas pueden haberse movido. Las rutas son relativas a `apps/api/src/` salvo que se indique otra raíz.

## Ficha

| Dato | Valor |
|---|---|
| Repositorio | `ferbbo/closy-bot`: comercio conversacional por WhatsApp, multi-tenant |
| Commit leído | `52004f4c7918bc671d2229141f7d9d15d99461e7` (26 de febrero de 2026, rama `main`) |
| Stack | Node 20 o superior, pnpm 10.25.0, TypeScript 5.9.3, NestJS 10.4.22, Prisma 5.22.0, PostgreSQL 16, `groq-sdk` 0.8.0, Jest 29.7.0 (resueltas en `pnpm-lock.yaml`; PostgreSQL, en `docker-compose.yml`) |
| Tamaño | `apps/api/src`: 18.016 líneas sin pruebas y 17.700 de `*.spec.ts` (82 archivos, 802 `it(`); 26 suites e2e con 260 `it(`. Conteos sobre el código, no ejecuciones |
| Veredicto | Workflow de routing: router híbrido (reglas y, si dudan, clasificador LLM opcional con lista blanca) que despacha a flujos deterministas. Sin tool calling, loop ni subagentes |

## Qué es y qué no es

Lo que separa un workflow de un agente ([módulo 1](m01-que-es-un-agente.md)) es quién decide el camino. Aquí lo decide el código: `ConversationOrchestrator` es una clase con `if` y `switch`, y ningún modelo elige el paso siguiente, pide una herramienta o itera. Buscar `tool_calls`, `tools:` o `response_format` en `apps/api/src` no devuelve nada. Tampoco es el orquestador del [módulo 6](m06-multiagente.md): orquesta código, no modelos.

| Decisión | Quién la toma | Dónde |
|---|---|---|
| ¿Escribe el comercio o un cliente? | Código | `orchestrator/conversation.orchestrator.ts` L135–L137 |
| ¿Hay un checkout, pago o postventa a medias? | Código | L224, L255, L288 |
| Intent con confianza `HIGH` o `MED` | Código (frases con pesos) | `orchestrator/intent/intent-router.service.ts` |
| Intent si las reglas dan `UNKNOWN` o `AMBIGUOUS` | Modelo (con flag), validado contra lista blanca | `orchestrator/route-decision.service.ts` L156–L219 |
| Texto de respuesta en los flujos | Código (plantillas del playbook) | `services/playbook.service.ts` L71–L94 |
| Texto de respuesta para `UNKNOWN` | Modelo (con flag) | `llm/llm.service.ts` L92–L148 |
| Precio, stock, carrito, pedido, pago | Código y PostgreSQL | `services/*.service.ts` |
| Escalar a una persona | Código (intent `HANDOFF` o tres `UNKNOWN` seguidos) | L351–L386 |

El modelo se invoca en cuatro puntos, todos con salida determinista si falla:

| Para qué | Llamada | Si falla |
|---|---|---|
| Reclasificar el intent | `generateSimple` en `route-decision.service.ts` L165–L169 | `null`; el árbol de rutas sigue |
| Responder un `UNKNOWN` | `generateConversationalResponse` en `conversation.orchestrator.ts` L409–L418 | Plantilla fija (`llm.service.ts` L309–L327) |
| Resumen del handoff | `generateSimple` en `services/handoff.service.ts` L312–L317, con `Promise.race` de 5 s | Los tres últimos mensajes |
| Resumen nocturno | `generateConversationalResponse` en `workers/summarization/conversation-summarization.service.ts` L115–L118 | `'Resumen no disponible'` |

:::clave El modelo clasifica o redacta; no ejecuta
Ninguna decisión transaccional pasa por el modelo. Es lo más valioso del repositorio; consérvalo cuando le des herramientas.
:::

## Ciclo de vida de un mensaje

Todo ocurre dentro de la petición del webhook, salvo el envío, que hace un cron cada 10 segundos. No hay cola de entrada.

```mermaid
sequenceDiagram
  participant W as WhatsApp
  participant C as Webhook
  participant O as Orchestrator
  participant R as Router
  participant F as Flujo o LLM
  participant X as Outbox
  participant D as Dispatcher
  W->>C: POST /webhooks/whatsapp
  C->>C: firma HMAC y dedupe
  C->>O: process
  O->>O: guardas de estado
  O->>R: classifyAndRoute
  R-->>O: una de tres rutas
  O->>F: ejecuta la ruta
  F-->>O: respuesta
  C->>X: fila PENDING
  C-->>W: 200
  D->>X: claimBatch cada 10 s
  D->>W: envía el mensaje
```

La traza supone el intent assist activo y un modelo vigente. La línea del modelo es un ejemplo; el resultado del router sale de ejecutar `intent-router.service.ts` y `keyword-configs.ts` sin cambios, fuera del repositorio.

:::traza Un mensaje de punta a punta
usuario: hola quiero comprar una camiseta
codigo: MetaSignatureGuard valida X-Hub-Signature-256 sobre rawBody\nmapper: 1 mensaje de tipo text\nINSERT inbound_messages (message_id único)
? El saludo suma 5 puntos y la compra 6. ¿Qué intent dan las reglas? :: `AMBIGUOUS` con confianza `LOW`: los dos mejores difieren en menos de 2 puntos.
codigo: IntentRouterService.classify → AMBIGUOUS, LOW\n"collision detected: ADD_TO_CART=6, GREETING=5"
codigo: classifyAndRoute: LOW + AMBIGUOUS + llmIntentAssist\ngenerateSimple(prompt, { maxTokens: 100, temperature: 0.3 })
modelo: intent: ADD_TO_CART
? ¿Puede el modelo elegir cualquier flujo? :: No. El código extrae el intent con una regex y lo descarta si no está en la lista blanca.
codigo: /intent:\s*(\w+)/i → ADD_TO_CART, está en la lista blanca\nruta TEMPLATE, confianza MED
codigo: AddToCartFlow.execute(..., productQuery = "hola quiero comprar una camiseta")\nla respuesta sale de una plantilla del playbook
codigo: outbox_messages: PENDING, dedupeKey = reply:<message_id>\nel webhook responde 200
codigo: cron cada 10 s: claimBatch → API de WhatsApp → SENT → message_logs OUT
:::

Con el intent assist apagado, ese mensaje recibe «No entendí, escribe 'ayuda'».

## Recorrido guiado

Ocho paradas: abre el archivo, responde por escrito y compara.

:::hito `intent/intent-router.service.ts` y `route-decision.service.ts`: router de dos etapas
Las reglas suman pesos de frases contenidas en el texto (`scoreIntent`, L62–L78): `HIGH` desde 5 puntos, `MED` desde 2 (L141–L149). El modelo es la segunda etapa.

:::predice ¿Llega al modelo?
«quiero 2 camisas azules» suma 1 punto para `ADD_TO_CART`. Con todos los flags activos, ¿qué ruta toma?

:::respuesta
`GENERIC`. Un punto es confianza `LOW`. El paso del modelo exige `UNKNOWN` o `AMBIGUOUS` y el de generación, `UNKNOWN`: un intent conocido con confianza baja no entra en ninguno.

```ts title="apps/api/src/orchestrator/route-decision.service.ts (L77, L94–L97, L124)"
if (decision.confidence === 'HIGH' || decision.confidence === 'MED') {
// …
if (
  (decision.intent === 'UNKNOWN' || decision.intent === 'AMBIGUOUS') &&
  this.llmIntentAssist
) {
// …
if (decision.intent === 'UNKNOWN' && this.llmFallbackEnabled) {
```

Es el router híbrido del [módulo 5](m05-workflows.md), con un hueco en el árbol.
:::
:::
:::

:::hito `route-decision.service.ts`: la compuerta sobre la salida del modelo
:::predice ¿Qué flujo se ejecuta?
En `llmIntentAssist_retry` (L156–L219) el modelo responde `intent: CONFIRM_PAYMENT`. ¿Qué hace el código?

:::respuesta
Devuelve `null` y el árbol sigue. La regex de L178 extrae el intent y la lista de L187–L198 admite diez valores. Faltan `CONFIRM_PAYMENT`, `ORDER_STATUS` y `CREATE_TICKET`: el modelo no puede rescatar mensajes de postventa.

```ts title="apps/api/src/orchestrator/route-decision.service.ts (L200–L203)"
if (!validIntents.includes(suggestedIntent)) {
  this.logger.warn(`LLM intent assist: invalid intent suggested: ${suggestedIntent}`);
  return null;
}
```

El modelo propone y el código valida. Mira también L236: el texto del usuario entra al prompt sin delimitar.
:::
:::
:::

:::hito `conversation.orchestrator.ts`: cómo se elige el flujo
:::predice ¿Quién responde?
Un cliente está en el paso de dirección del checkout y escribe «ayuda». ¿Qué flujo lo atiende?

:::respuesta
`CheckoutFlow`. Antes de clasificar, el orchestrator pregunta a tres flujos si tienen estado abierto (L224, L255, L288). Si lo hay, el mensaje no pasa por el router.

```ts title="apps/api/src/orchestrator/conversation.orchestrator.ts (L222–L225)"
// 5. PR-05: Check for active checkout state BEFORE intent routing
// If user is mid-checkout, all messages go to CheckoutFlow regardless of intent
const activeCheckoutState = await this.checkoutFlow.getActiveState(conversation.id);
if (activeCheckoutState) {
```

Sin estado abierto deciden dos `switch`: por ruta (L392–L431) y por intent (L498–L619).
:::
:::
:::

:::hito `llm/interfaces/llm-provider.interface.ts` y `llm/providers/groq-llm.provider.ts`: el puerto y sus tiempos
`LlmProvider` (L6–L13) es un puerto de un solo método. Sigue la opción `timeout` de `generateSimple`.

:::predice ¿Cuándo se corta?
El intent assist pide `timeout: 2000`. Si Groq no responde, ¿cuándo se corta la llamada y cuántas veces se reintenta?

:::respuesta
A los 30 segundos, dentro de la petición del webhook, y sin reintento. `generateSimple` acepta `timeout` pero no lo pasa (`llm.service.ts` L173–L180), y `GenerateResponseParams` (L15–L28) no tiene ese campo: rige el global de 30.000 ms (`groq-llm.provider.ts` L34). Los tres intentos, con esperas de 1 y 2 segundos (L43–L44), dependen del texto del error:

```ts title="apps/api/src/llm/providers/groq-llm.provider.ts (L157, L160–L162)"
const message = error.message.toLowerCase();
// …
return (
  message.includes('rate limit') ||
  message.includes('timeout') ||
```

Al abortar, `groq-sdk` 0.8.0 lanza un error con `name` `'Error'` y mensaje `Request was aborted.` (comprobado fuera del repositorio): la rama `AbortError` de L143–L145 no se activa y el texto no contiene `timeout`. Decidir por texto, y no por tipo o código HTTP, es frágil. Elegir proveedor es un `switch` de un caso (`llm.service.ts` L281–L289).
:::
:::
:::

:::hito `llm/llm.service.ts`: la memoria que se construye y se descarta
:::explica ¿Qué llega al modelo?
`buildContextWithMemory` (L199–L241) lee los últimos K mensajes, el resumen y los hechos. Sigue `conversationMemory` hasta el arreglo `messages` que recibe Groq.

:::respuesta
No llega nada. El historial va vacío:

```ts title="apps/api/src/llm/llm.service.ts (L121–L125)"
const response = await this.provider.generateResponse({
  systemPrompt,
  userMessage: params.userMessage,
  conversationHistory: [], // History is now in context
  context: contextWithMemory || this.buildLlmContext(params.conversationContext),
```

`buildCurrentContext` (`llm/prompts/playbook-prompt-builder.ts` L93–L120) solo lee `currentCart` y `availableProducts`, y `makeRequest` (`groq-llm.provider.ts` L84–L96) ignora `params.context`. El modelo recibe el system prompt y el mensaje actual. La prueba de `llm.service.spec.ts` L427 verifica que el objeto se construye, no que llegue al prompt ([módulo 4](m04-contexto.md)).
:::
:::
:::

:::hito `channels/whatsapp/whatsapp.service.ts` y `persistence/repositories/outbox.repository.ts`: idempotencia y outbox
:::explica Dos fallos
Meta reenvía el mismo webhook: ¿qué impide una respuesta doble? El proceso muere tras reclamar una fila del outbox: ¿qué pasa con ella?

:::respuesta
Dos claves únicas: `messageId` en la entrada (`prisma/schema.prisma` L33; captura de `P2002` en `whatsapp.service.ts` L46–L52) y `dedupeKey: reply:<message_id>` por comercio en la salida (`whatsapp.controller.ts` L275, `schema.prisma` L328).

La fila reclamada queda en `SENDING`: `claimBatch` solo selecciona `PENDING` o `FAILED`, y el TTL del lock (L74) no la alcanza.

```sql title="apps/api/src/persistence/repositories/outbox.repository.ts (L72–L73, L77)"
SELECT id FROM outbox_messages
WHERE (status = 'PENDING'::"OutboxMessageStatus" OR status = 'FAILED'::"OutboxMessageStatus")
-- …
FOR UPDATE SKIP LOCKED
```
:::
:::
:::

:::hito `channels/whatsapp/guards/meta-signature.guard.ts`: la firma HMAC
:::explica Dos preguntas
¿Por qué `main.ts` crea la aplicación con `rawBody: true`? ¿Qué hace el guard si falta `WHATSAPP_APP_SECRET`?

:::respuesta
El HMAC se calcula sobre los bytes que envió Meta, no sobre el JSON ya parseado. `verifyMetaSignature` (`utils/signature.util.ts` L17–L44) compara con `crypto.timingSafeEqual`. Sin secreto, el guard deja pasar:

```ts title="apps/api/src/channels/whatsapp/guards/meta-signature.guard.ts (L49–L52)"
if (!this.appSecret) {
  this.logger.debug('Skipping signature validation (no secret configured)');
  return true;
}
```

Además, `POST /webhooks/whatsapp/inbound` (`whatsapp.controller.ts` L145–L147) no lleva guard.
:::
:::
:::

:::hito `common/config/env.validation.ts` y `.env.example`: el flag que nunca es `false`
:::predice ¿Qué valor recibe?
Copias `.env.example` (raíz del repositorio, L51) a `.env` sin tocarlo. ¿Qué vale `this.llmIntentAssist`?

:::respuesta
El string `"false"`, que es truthy. El esquema Joi solo declara `LLM_ENABLED` (L16), `@nestjs/config` convierte solo las claves del esquema y el genérico de TypeScript no convierte nada:

```ts title="apps/api/src/orchestrator/route-decision.service.ts (L42–L43)"
this.llmIntentAssist = this.configService.get<boolean>('LLM_INTENT_ASSIST', false);
this.llmFallbackEnabled = this.configService.get<boolean>('LLM_FALLBACK_ENABLED', false);
```

Se reprodujo fuera del repositorio con `@nestjs/config` 3.3.0 y este esquema. Las pruebas simulan `ConfigService` con booleanos (`route-decision.service.spec.ts` L29–L39).
:::
:::
:::

## Lo que está bien resuelto

- **Lo transaccional no pasa por el modelo.** `executeTemplateFlow` lo declara («These flows NEVER generate LLM calls», L487) y el código lo cumple ([módulo 1](m01-que-es-un-agente.md)).
- **Degradación en cada llamada al modelo** ([módulo 13](m13-costos-y-routing.md)) e **idempotencia** en entrada, salida y pago (`paymentIntentId @unique`, `schema.prisma` L527; [módulo 14](m14-observabilidad-y-confiabilidad.md)).
- **Outbox** con `FOR UPDATE SKIP LOCKED` y backoff exponencial con tope de una hora (`outbox.repository.ts` L131), y **firma HMAC** de tiempo constante ([módulo 15](m15-despliegue.md)).
- **Multi-tenant por canal**: `@@unique([type, externalId])` (`schema.prisma` L364) y `merchantId` explícito en cada servicio ([módulo 12](m12-seguridad.md)).
- **Humano en el circuito**: handoff y `pausar bot` como interruptor ([módulo 7](m07-planes-y-humanos.md)).
- **Pruebas**: casi tantas líneas como de producción ([módulo 11](m11-evals.md): qué les falta para ser evals).

## Brechas, por prioridad

Observadas en el commit leído. Las dos primeras van antes: cambian lo que crees que está ejecutándose.

| # | Brecha | Evidencia | Dónde aterriza | Curso |
|---|---|---|---|---|
| 1 | Tres flags de LLM llegan como `"false"` y lo encienden | Ausentes de `env.validation.ts`; `.env.example` L51, L53, L55; `llm.service.ts` L66–L73 | Esquema Joi; prueba con el `ConfigModule` real | [Módulo 15](m15-despliegue.md) |
| 2 | Modelo por defecto retirado: `llama-3.1-70b-versatile` | `groq-llm.provider.ts` L31; `env.validation.ts` L23; `.env.example` L70 | Un solo lugar para el id | [Módulo 13](m13-costos-y-routing.md) |
| 3 | La memoria no llega al modelo; solo el job nocturno escribe `lastIntent` | Hito 5; `conversation-summarization.service.ts` L141–L146 | `llm.service.ts`, prompt builder, proveedor | [Módulo 4](m04-contexto.md), [lab 4](lab04-contexto.md) |
| 4 | Clasificador sin salida estructurada, texto interpolado, lista blanca incompleta | `route-decision.service.ts` L178, L187–L198, L236 | `route-decision.service.ts`, puerto | [Módulo 2](m02-tools-y-salidas-estructuradas.md), [lab 5](lab05-workflows.md) |
| 5 | Timeout por llamada ignorado, reintentos por texto, un solo modelo | Hito 4 | `llm.service.ts`, `groq-llm.provider.ts` | [Lab 13](lab13-routing.md) |
| 6 | Mensaje perdido si el orchestrator falla; filas en `SENDING`; contador en memoria | `whatsapp.controller.ts` L280–L286; `markAsProcessed` sin llamadores (`message.repository.ts` L35); `conversation.orchestrator.ts` L72 | Worker de entrada; `outbox.repository.ts` | [Módulo 15](m15-despliegue.md), [lab 15](lab15-despliegue.md) |
| 7 | El cliente marca su propio pedido como pagado | `flows/payment-fallback.flow.ts` L211–L219; `services/payment.service.ts` L80–L98 | Pago pendiente hasta el comando del comercio | [Módulo 7](m07-planes-y-humanos.md), [lab 7](lab07-aprobaciones.md) |
| 8 | Sin evals | Solo pruebas con el modelo simulado | `apps/api/evals/`, nueva | [Módulo 11](m11-evals.md), [lab 11](lab11-evals.md) |
| 9 | Seis regex sobre la salida; entrada sin inspección ni límite de longitud; `ThrottlerGuard` sin registrar | `llm/prompts/base-system-prompt.ts` L61–L77; `channels/whatsapp/dto/inbound-message.dto.ts` L23–L25; `app.module.ts` L25–L30 | Módulo de guardas, nuevo | [Módulo 12](m12-seguridad.md), [lab 12](lab12-guardas.md) |
| 10 | `usage` solo en log `debug`; log del turno sin `conversationId` | `groq-llm.provider.ts` L124–L126; `conversation.orchestrator.ts` L331–L339 | Tabla de llamadas; id de traza | [Módulo 14](m14-observabilidad-y-confiabilidad.md), [lab 14](lab14-trazas.md) |
| 11 | Sin tool calling ni loop | `GenerateResponseParams` sin `tools` | Puerto; módulo de agente, nuevo | [Módulo 3](m03-loop-del-agente.md), [proyecto final](proyecto-final.md) |

Brecha 1: con `.env.example` copiado tal cual, cada `UNKNOWN` intenta hasta dos llamadas al modelo. Mientras tanto, un flag se apaga no definiendo la variable.

Brecha 2: según la página de deprecaciones de Groq (verificado en noviembre de 2026), las peticiones a ese id devuelven error desde el 24 de enero de 2025. Como cada llamada degrada bien, el fallo no se ve.

:::aviso Activar el LLM no desactiva el escalado automático
El contador de `UNKNOWN` cuenta por intent, no por ruta (L352–L354): tres `LLM_FALLBACK` seguidos disparan el handoff, y el bot calla hasta que el comercio escriba `cerrar handoff`.
:::

## El contraste

El producto es un workflow; tu proceso para construirlo es multiagente. `.github/agents/` define cuatro agentes (Architect, Planner, Builder, Reviewer) y cuatro subagentes especialistas, cada uno con sus herramientas y sus `handoffs` declarados. El Reviewer no tiene herramientas de edición («SOLO revisa, NO implementa») y devuelve arreglos al Builder hasta aprobar. Dos compuertas son humanas: no se programa sin brief aprobado ni se fusiona sin evidencia por criterio de aceptación (`AGENTS.md` L14–L15, `docs/plan/SDD-FLOW.md`).

Son los handoffs del [módulo 6](m06-multiagente.md) y el generador con verificador y aprobación humana del [módulo 7](m07-planes-y-humanos.md). Esta lectura cubre lo que esos archivos declaran, no cómo se ejecutan. La decisión es coherente: autonomía donde una persona revisa antes de fusionar, determinismo donde está el dinero de un cliente. El proyecto final mueve esa frontera midiendo.

## Cierre

:::quiz
P: Quieres que el modelo rescate mensajes de postventa que las reglas dejan en `UNKNOWN`. ¿Qué cambias primero?
- [x] La lista blanca y el prompt del intent assist :: La compuerta descarta `ORDER_STATUS` y `CREATE_TICKET` aunque el modelo acierte.
- [ ] Activar `LLM_FALLBACK_ENABLED` :: Genera texto libre; no consulta el pedido.
- [ ] Subir `maxTokens` :: La respuesta es una línea.

P: El log dice `IntentAssist=false`, pero se llama al modelo y las pruebas pasan. ¿Por qué?
- [x] El flag es el string `"false"` y las pruebas simulan `ConfigService` con booleanos :: El log imprime igual `false` y `"false"`.
- [ ] `LLM_ENABLED` fuerza los tres flags :: Esa sí se valida como booleano.
- [ ] El proveedor de Groq ignora los flags :: El proveedor no los lee.

P: El proceso muere entre `claimBatch` y `markSent`. ¿Qué pasa con ese mensaje al reiniciar?
- [x] Queda en `SENDING` y nadie lo reclama :: El `SELECT` solo considera `PENDING` y `FAILED`.
- [ ] Se reenvía al vencer el TTL del lock :: Esa condición no aplica a filas en `SENDING`.
- [ ] Se envía dos veces :: La `dedupeKey` impide dos filas.

P: Vas a añadir un segundo proveedor. Además del adaptador, ¿qué tocas?
- [x] `llm.service.ts`, `llm.module.ts` y el esquema de entorno :: `getProvider` tiene un caso, la inyección es por clase concreta y Joi solo admite `groq`.
- [ ] Nada: basta implementar `LlmProvider` :: La selección está atada a Groq.
- [ ] Solo `LLM_PROVIDER` :: La validación rechaza otro valor.

P: ¿Qué cambio convertiría a closy-bot en un agente?
- [x] Que el modelo decida en un loop qué herramienta llamar y cuándo parar :: El camino lo decidiría el modelo.
- [ ] Un modelo más capaz en el intent assist :: Sigue siendo un clasificador.
- [ ] Llamar herramientas a los flujos :: Sin un modelo que las elija, decide el `switch`.
:::

:::tarjetas
P: ¿Por qué closy-bot es un workflow y no un agente?
R: El camino lo decide el código. El modelo solo clasifica o redacta, sin herramientas ni loop.

P: ¿Qué tres rutas devuelve `classifyAndRoute` en closy-bot?
R: `TEMPLATE` (flujo determinista), `LLM_FALLBACK` (texto generado) y `GENERIC` (mensaje fijo).

P: ¿Qué hace la lista blanca del intent assist de closy-bot?
R: Descarta todo intent del modelo fuera de diez valores: el modelo propone y el código valida.

P: ¿Por qué `LLM_INTENT_ASSIST=false` enciende el LLM en closy-bot?
R: No está en el esquema Joi y llega como el string `"false"`, que es truthy.

P: ¿Qué dos claves hacen idempotente el ciclo de un mensaje en closy-bot?
R: `message_id` único en la entrada y `dedupeKey = reply:<message_id>` por comercio en el outbox.

P: ¿Dónde se pierde la memoria conversacional de closy-bot?
R: `LlmService` envía `conversationHistory: []`, el prompt builder no la renderiza y el proveedor ignora `context`.
:::

:::checklist
- Respondí los ocho hitos con el repositorio abierto en el commit `52004f4`
- Sé señalar los cuatro puntos de llamada al modelo y su salida si falla
- Reproduje el comportamiento de los flags con el `ConfigModule` real
- Elegí las tres brechas que cierro primero y qué laboratorio repaso
:::

:::fuentes
- [ferbbo/closy-bot, commit 52004f4](https://github.com/ferbbo/closy-bot/tree/52004f4c7918bc671d2229141f7d9d15d99461e7), leído el 29 de noviembre de 2026. Rutas fijadas: [`conversation.orchestrator.ts`](https://github.com/ferbbo/closy-bot/blob/52004f4c7918bc671d2229141f7d9d15d99461e7/apps/api/src/orchestrator/conversation.orchestrator.ts), [`route-decision.service.ts`](https://github.com/ferbbo/closy-bot/blob/52004f4c7918bc671d2229141f7d9d15d99461e7/apps/api/src/orchestrator/route-decision.service.ts), [`llm.service.ts`](https://github.com/ferbbo/closy-bot/blob/52004f4c7918bc671d2229141f7d9d15d99461e7/apps/api/src/llm/llm.service.ts), [`groq-llm.provider.ts`](https://github.com/ferbbo/closy-bot/blob/52004f4c7918bc671d2229141f7d9d15d99461e7/apps/api/src/llm/providers/groq-llm.provider.ts), [`env.validation.ts`](https://github.com/ferbbo/closy-bot/blob/52004f4c7918bc671d2229141f7d9d15d99461e7/apps/api/src/common/config/env.validation.ts), [`.env.example`](https://github.com/ferbbo/closy-bot/blob/52004f4c7918bc671d2229141f7d9d15d99461e7/.env.example), [`outbox.repository.ts`](https://github.com/ferbbo/closy-bot/blob/52004f4c7918bc671d2229141f7d9d15d99461e7/apps/api/src/persistence/repositories/outbox.repository.ts), [`meta-signature.guard.ts`](https://github.com/ferbbo/closy-bot/blob/52004f4c7918bc671d2229141f7d9d15d99461e7/apps/api/src/channels/whatsapp/guards/meta-signature.guard.ts), [`.github/agents/`](https://github.com/ferbbo/closy-bot/tree/52004f4c7918bc671d2229141f7d9d15d99461e7/.github/agents).
- [Model deprecations](https://console.groq.com/docs/deprecations), Groq, consultada en noviembre de 2026.
- [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents), Anthropic, 19 de diciembre de 2024.
:::
