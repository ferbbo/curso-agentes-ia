---
resumen: Cómo exponer un agente al mundo sin perder ni duplicar mensajes, y cómo cambiarlo y operarlo cuando ya tiene usuarios.
horas: 2
dificultad: moderada
prereqs: [m11, m14]
objetivos:
  - Elegir entre petición y respuesta, streaming, y webhook con cola y worker según el canal y la duración del turno.
  - Diseñar la ruta de un webhook que verifica, guarda, responde 200 y procesa después, con deduplicación y una ejecución por conversación.
  - Explicar qué resuelve un outbox y qué estados necesita.
  - Tratar prompts, herramientas y modelo como código con versiones, evals como compuerta, canary y rollback.
  - Preparar la operación con secretos, retención de datos y un procedimiento de incidentes que termina en el conjunto de evals.
---

:::reto El webhook que espera al agente
Conectas a Mostrador con WhatsApp. El manejador hace lo obvio: recibe el POST, ejecuta el agente, envía la respuesta al cliente y devuelve 200. Un turno tarda 6 segundos de mediana y 25 en el peor caso.

Antes de leer: ¿qué va a salir mal en producción? Busca al menos cuatro fallos distintos y la pieza que resuelve cada uno.

:::respuesta
1. **No cumples el contrato del canal.** Meta espera una mediana de 250 ms o menos y reintenta las entregas que fallan. Pieza: responder 200 antes de procesar.
2. **El mismo mensaje llega dos veces** y el agente corre dos veces. Pieza: deduplicar por id de mensaje.
3. **El cliente escribe dos mensajes seguidos** y dos turnos leen y escriben el mismo historial a la vez. Pieza: una ejecución por conversación.
4. **Un despliegue mata el proceso a mitad del turno** y el mensaje se pierde, porque no quedó guardado. Pieza: guardar antes de responder y apagar de forma ordenada.
5. **La API del canal falla al enviar la respuesta** y el trabajo del agente se pierde. Pieza: un outbox con reintentos.
:::
:::

## Calentamiento

:::quiz De los módulos 5, 7 y 14
P: Una herramienta de riesgo encuentra su clave de idempotencia «en curso». ¿Qué hace?
- [ ] La ejecuta: el intento anterior seguramente falló :: Si te equivocas, el efecto ocurre dos veces.
- [x] No la ejecuta y devuelve un error que pide escalar a una persona :: No hay forma local de saber si el efecto ocurrió.
- [ ] Devuelve éxito sin ejecutar :: Si te equivocas, el cliente cree que tiene un reembolso que no existe.

P: Un reembolso de 320.000 pesos necesita aprobación y la persona que aprueba responde dos horas después. ¿Qué debe cumplir el estado en pausa?
- [x] Ser serializable y vivir fuera del proceso :: En dos horas el proceso puede reiniciarse; el estado `paused` tiene que sobrevivir.
- [ ] Mantenerse en memoria con un temporizador :: Un despliegue lo borra.
- [ ] Guardar solo el id del pedido y empezar de nuevo al aprobar :: Rehaces el turno y el modelo puede decidir otra cosa.

P: Un router híbrido clasifica un mensaje con el modelo y obtiene una etiqueta que no está en la lista blanca. ¿Qué hace el código?
- [ ] Usa la etiqueta: el modelo entendió algo nuevo :: Una etiqueta desconocida no tiene flujo que la atienda.
- [ ] Reintenta hasta que salga una válida :: Pagas varias llamadas por el mismo problema.
- [x] La descarta y sigue por la ruta de respaldo :: La compuerta en código decide; el modelo solo propone.
:::

## Tres formas de exponer un agente

La forma del despliegue la decide quién espera la respuesta y cuánto tarda el turno.

| Forma | Quién espera | Sirve cuando | El riesgo |
|---|---|---|---|
| Petición y respuesta | Tu propio frontend, con la conexión abierta | El turno dura pocos segundos | Un turno largo choca con los límites del proxy o de la función |
| Streaming | Una persona mirando la pantalla | Importa la latencia percibida (módulo 13) | Necesitas reanudar o cancelar si la conexión se cae |
| Webhook, cola y worker | Nadie: el canal entrega y se va | WhatsApp, Slack, correo, eventos | Duplicados, desorden y entregas concurrentes |

El resto del módulo trata la tercera, la de un bot de mensajería.

¿Dónde corre el worker? Una función serverless sirve para recibir el webhook y para turnos cortos: en Vercel, por ejemplo, una función dura 300 segundos por defecto y hasta 800 en los planes de pago (verificado en noviembre de 2026). No sirve para un turno que espera horas a una persona ni para guardar estado en memoria. Para un turno de segundos, un contenedor de larga vida con su base de datos es lo más simple.

Los **runtimes gestionados de agentes** (Amazon Bedrock AgentCore, Claude Managed Agents y similares) alojan el loop y un entorno aislado por sesión. En AgentCore cada sesión corre en una microVM propia que termina tras 15 minutos de inactividad o a las 8 horas. Compensan cuando el agente ejecuta código o trabaja durante minutos u horas. Para un turno transaccional corto como el de Mostrador añaden acoplamiento a un proveedor sin resolver nada que no resuelva un worker.

:::quiz
P: Tu agente genera un informe en 12 minutos y pide aprobación humana antes de enviarlo. ¿Qué despliegue descartas primero?
- [x] Una función serverless que mantiene la petición abierta hasta terminar :: Doce minutos más una espera humana superan su límite de duración.
- [ ] Un worker en un contenedor con checkpoints en Postgres :: Es el diseño del módulo 14: la pausa es un checkpoint.
- [ ] Un runtime gestionado con sesiones largas :: Es justo el caso para el que existen.
:::

## El webhook: verificar, guardar, responder

Un webhook de mensajería tiene un contrato. Este es el de WhatsApp, el canal de closy-bot:

- Meta mide un estándar de latencia: mediana de 250 ms o menos y menos del 1 % de las respuestas por encima de un segundo. Cualquier estado distinto de 200, incluidos 202 y 204, cuenta como fallo.
- Ante un fallo, reintenta con frecuencia decreciente durante hasta 7 días. Por eso llegan duplicados.
- El orden de entrega no está garantizado. Ordena por el `timestamp` del mensaje, no por llegada.
- No hay API de historial: si pierdes un mensaje, no puedes volver a pedirlo.

De ahí sale la ruta, en este orden:

```mermaid
sequenceDiagram
  participant M as Canal
  participant W as Webhook
  participant B as Bandeja
  participant K as Worker
  M->>W: POST con firma
  W->>W: verificar HMAC del cuerpo crudo
  W->>B: guardar si el id es nuevo
  W-->>M: 200
  W->>K: encolar
  K->>K: ejecutar el agente
```

**Verificar.** La firma es un HMAC SHA-256 del cuerpo con un secreto compartido. Se comprueba sobre los bytes recibidos, antes de interpretar el JSON, con una comparación en tiempo constante. Si falta el secreto, el servicio no arranca: un webhook que acepta todo cuando no está configurado es una puerta abierta.

**Guardar y deduplicar** son la misma operación: insertar el mensaje en una tabla con índice único sobre el id que asigna el canal. Si la inserción choca, es un duplicado y se responde 200 igual. Las claves se conservan al menos los 7 días que duran los reintentos.

**Responder 200** apenas el mensaje esté guardado. Desde ese momento es tuyo: el canal no lo volverá a enviar.

:::parsons Ordena el manejador del webhook
const raw = await c.req.text();
if (!verifySignature(raw, firma, secret)) return c.json({ error: 'firma inválida' }, 401);
const esNuevo = await inbox.add(mensaje);
if (esNuevo) worker.enqueue(mensaje);
return c.json({ ok: true }, 200);
:::

## Una conversación a la vez y un outbox para responder

Las personas escriben en ráfagas: «hola», «quiero un V60», «y filtros». Si cada mensaje lanza un turno en paralelo, los tres leen el mismo historial y cada uno escribe encima del anterior. El problema se llama *double texting* y tiene cuatro salidas conocidas: encolar el mensaje nuevo detrás del turno activo, rechazarlo, interrumpir el turno o deshacerlo. Encolar es la opción por defecto en la plataforma de LangChain; interrumpir puede dejar herramientas a medias.

La regla es **una ejecución por conversación, muchas conversaciones a la vez**. En un solo proceso basta una cadena de promesas por conversación. Con varias instancias el candado tiene que vivir en la base de datos: un bloqueo por `conversation_id` o una cola que reparta por conversación.

La respuesta tampoco se envía directo. Se escribe en un **outbox**: una tabla de mensajes salientes con estado (`pending`, `sending`, `sent`, `dead`), número de intentos y fecha del próximo intento. Un despachador reserva las filas vencidas, llama a la API del canal y anota el resultado. Si el canal falla, reintenta con espera creciente; si se agotan los intentos, la fila queda `dead` y alguien debe enterarse. La clave única de cada fila sale del mensaje entrante (`reply:<id>`), así que reprocesar un mensaje no produce una segunda respuesta. Ahí se respetan también los límites del canal: WhatsApp permite un mensaje cada 6 segundos al mismo usuario, y texto libre solo dentro de las 24 horas siguientes al último mensaje del cliente.

Queda el final del proceso. En un despliegue, la plataforma envía `SIGTERM` y, tras un periodo de gracia, mata el proceso. Un **apagado ordenado** deja de aceptar entradas (el health pasa a 503 para que el balanceador retire la instancia), termina los turnos en curso, intenta entregar lo pendiente y sale. Lo que no alcance a terminar debe estar guardado para que la instancia nueva lo retome.

:::predice ¿Cuántas veces corre el agente?
El canal entrega el mensaje `wamid.7`. Tu servicio lo guarda, responde 200 y el proceso muere antes de ejecutar el agente. El canal recibió su 200 y no reintenta. Al arrancar, la instancia nueva reencola los mensajes guardados sin procesar. ¿Cuántas veces corre el agente para `wamid.7`? ¿Y si el proceso hubiera muerto después de ejecutar el agente pero antes de marcar el mensaje como procesado?

:::respuesta
En el primer caso, una vez, gracias a la recuperación al arrancar. Sin ella, el mensaje queda guardado y nadie lo atiende.

En el segundo, dos veces: el procesamiento es «al menos una vez». Por eso las herramientas de riesgo son idempotentes (módulo 14) y la respuesta lleva una clave única en el outbox: el segundo turno no duplica ni el reembolso ni el mensaje al cliente.
:::
:::

## Prompts y herramientas como código

En un agente, un «cambio» no es solo código. Lo son el prompt, las descripciones y esquemas de las herramientas, el modelo y su versión, los parámetros, la lógica de compactación y la versión del SDK. Todos cambian el comportamiento y ninguno rompe una prueba unitaria.

El postmortem que Anthropic publicó el 23 de abril de 2026 lo muestra. Tres cambios en la capa de producto, no en el modelo, degradaron Claude Code: el valor por defecto del esfuerzo de razonamiento, un bug que borraba razonamiento anterior en cada turno y un límite de verbosidad en el system prompt. El bug pasó revisión de código, pruebas automáticas y uso interno. El cambio de prompt pasó semanas de pruebas sin regresión, y solo una suite de evals más amplia midió después su efecto: un 3 % menos. Entre los compromisos que siguieron están una suite amplia de evals por cada cambio de system prompt, periodos de observación y despliegues graduales.

Para un equipo pequeño, eso se traduce en cuatro prácticas:

1. **Todo en Git, desplegado con el código.** El prompt y las definiciones de herramientas se versionan, se revisan en un pull request y salen en el mismo artefacto que el código que los usa.
2. **Evals como compuerta.** La suite del módulo 11 corre en CI en cada cambio. El pull request trae la diferencia de aciertos, costo y latencia, no solo el diff del texto.
3. **Versiones inmutables y canary.** Cada configuración tiene un identificador. Un *feature flag* guarda el identificador, no el texto, y envía un porcentaje pequeño del tráfico a la candidata. Las trazas llevan la versión, para comparar.
4. **Rollback como cambio de configuración.** Volver atrás es mover el flag, sin compilar ni desplegar.

Un detalle propio de los agentes: durante el despliegue hay turnos a medias. Anthropic usa por eso despliegues graduales (los llama *rainbow deployments*), y conviene que el checkpoint guarde con qué versión empezó cada ejecución.

:::quiz
P: Cambias una frase de la descripción de `crear_reembolso`. Las pruebas unitarias pasan. ¿Qué más exige el proceso antes de llegar a todos los usuarios?
- [ ] Nada: no cambió código :: La descripción de una herramienta es prompt: cambia cuándo y cómo el modelo la llama.
- [x] La suite de evals en el pull request y una salida gradual con la versión en las trazas :: Es un cambio de comportamiento, y solo se ve midiendo.
- [ ] Una prueba manual en el chat :: Un caso a mano no detecta una regresión del 3 %.
:::

## Operar: secretos, datos personales e incidentes

**Secretos.** La clave del proveedor, el secreto del webhook y las credenciales del canal llegan por variables de entorno que inyecta la plataforma. No van en el repositorio ni en la imagen del contenedor, y tampoco en el prompt ni en las trazas: lo que entra al contexto del modelo puede salir en una respuesta (módulo 12).

**Datos personales.** Un bot de mensajería guarda más de lo que parece: el mensaje crudo, el historial, las trazas, la memoria por cliente del módulo 9 y los checkpoints. Cada almacén necesita un plazo de retención y un borrado por cliente que los recorra todos. Revisa también lo que queda fuera de tu sistema: Groq declara que por defecto no retiene los datos de inferencia, salvo registros temporales de hasta 30 días por fiabilidad y abuso, y ofrece retención cero como opción (verificado en noviembre de 2026). Y si atiendes a personas en la Unión Europea, desde agosto de 2026 un sistema que conversa con ellas debe informar que es una IA, salvo que sea obvio por el contexto.

**Incidentes.** Tarde o temprano el agente hará algo que no debía. El procedimiento se escribe antes:

1. Un interruptor, global y por cliente, que cambia el agente por una respuesta fija y el paso a una persona.
2. Congelar la versión de prompt y modelo.
3. Extraer las trazas afectadas por ventana de tiempo y por versión.
4. Análisis de errores sobre esas trazas, como en el módulo 11.
5. Añadir los casos al conjunto de regresión **antes** de cerrar el incidente.

El quinto paso cierra el ciclo: lo que falla en producción se convierte en un caso de eval, y la compuerta de CI impide que vuelva.

:::quiz
P: Un cliente recibe una respuesta con los datos de otro. Ya activaste el interruptor. ¿Qué haces antes de volver a encender el agente?
- [ ] Corregir el prompt y desplegar :: Sin un caso de eval, nada impide que el fallo vuelva con el siguiente cambio.
- [x] Reproducir el fallo con las trazas, convertirlo en un caso de regresión y comprobar que la corrección lo pasa :: El incidente no está cerrado hasta que la suite lo cubre.
- [ ] Borrar las trazas afectadas por privacidad :: Son la evidencia. Se restringe el acceso; no se destruyen antes de entender qué pasó.
:::

## Demostración

Dos mensajes seguidos de la misma persona, atendidos a la vez sobre un historial compartido. El primer turno es más lento que el segundo:

```ts title="demo-double-texting.ts"
import { runAgent } from '@kit/agent';
import { ScriptedModel, say } from '@kit/scripted';
import type { ChatClient, Message } from '@kit/types';

const historial: Message[] = [];

async function atender(texto: string, client: ChatClient) {
  const previo = [...historial]; // lee
  const r = await runAgent({ client, input: [...previo, { role: 'user', content: texto }] });
  historial.splice(0, historial.length, ...r.messages); // escribe
}

const lento = new ScriptedModel([say('Sí, el V60 cerámico cuesta 98.000.')], { latencyMs: 50 });
const rapido = new ScriptedModel([say('¿Filtros para qué método?')], { latencyMs: 10 });

// El cliente escribe dos mensajes seguidos y el servicio los atiende a la vez.
await Promise.all([atender('¿Tienen V60?', lento), atender('¿Y los filtros?', rapido)]);

console.log(rapido.last.messages.length);
console.log(historial.map((m) => `${m.role}: ${m.content}`));
```

:::predice ¿Qué imprime?
Escribe las dos salidas: cuántos mensajes vio el modelo que respondió «¿Y los filtros?» y qué quedó en el historial.

:::respuesta
```text
1
[ 'user: ¿Tienen V60?', 'assistant: Sí, el V60 cerámico cuesta 98.000.' ]
```

El segundo turno vio un solo mensaje: respondió «¿Y los filtros?» sin saber que se hablaba de un V60. Después el turno lento terminó y escribió su versión del historial encima: la pregunta por los filtros desapareció, aunque el cliente sí recibió las dos respuestas.

Con una ejecución por conversación, el segundo turno empieza cuando el primero ya guardó: ve tres mensajes y responde con contexto.
:::
:::

## En closy-bot

:::closy Buen borde, sin cola de entrada
closy-bot verifica la firma de Meta con HMAC SHA-256 sobre el cuerpo crudo y comparación en tiempo constante (`apps/api/src/channels/whatsapp/utils/signature.util.ts`), y deduplica con `messageId` único en `inbound_messages` (`apps/api/src/channels/whatsapp/whatsapp.service.ts`, líneas 24 a 57). Dos diferencias con este módulo:

- Si falta `WHATSAPP_APP_SECRET`, el guard deja pasar la petición (`guards/meta-signature.guard.ts`, líneas 49 a 52).
- Todo el procesamiento ocurre dentro de la petición del webhook, incluidas las llamadas al modelo cuando están activas. Si el orchestrator lanza un error después de la deduplicación, el controller lo registra y responde 200 (`whatsapp.controller.ts`, líneas 280 a 286). Como `markAsProcessed()` no tiene ningún llamador, ese mensaje no se reprocesa, y un reintento de Meta se descartaría por duplicado: procesamiento «como mucho una vez».
:::

:::closy Un outbox real, con una fila que puede quedarse atascada
Las respuestas sí salen por un outbox en Postgres: estados `PENDING → SENDING → SENT | FAILED`, clave `reply:<message_id>` y un cron cada 10 segundos que reserva filas con `FOR UPDATE SKIP LOCKED` (`apps/api/src/persistence/repositories/outbox.repository.ts`, líneas 64 a 80), seguro con varias instancias. La espera entre intentos es `min(60 s × 2^(n−1), 3600 s)`, con un máximo de 5.

El defecto: la consulta solo considera filas `PENDING` o `FAILED`. Una fila que quedó en `SENDING` porque el proceso murió entre la reserva y el envío no se vuelve a reclamar. Tampoco hay aviso cuando se agotan los intentos, `GET /health` no informa el atraso del outbox, y el repositorio no tiene `Dockerfile` ni CI.
:::

## Errores frecuentes

- **Responder 202 «porque es asíncrono».** Síntoma: el canal reintenta todo. Causa: para Meta, cualquier estado distinto de 200 es un fallo.
- **Verificar la firma sobre `JSON.stringify(body)`.** Síntoma: firmas inválidas intermitentes, sobre todo con tildes o emojis. Causa: volver a serializar cambia los bytes.
- **Deduplicar en memoria.** Síntoma: duplicados después de cada despliegue o con dos instancias. Causa: el conjunto de ids vivía en el proceso.
- **Cambiar el prompt en un panel, fuera de Git.** Síntoma: nadie sabe qué versión respondió ayer. Causa: el prompt no viaja con el código ni pasa por las evals.

## Cierre

:::quiz
P: El canal entrega tres veces el mismo mensaje en diez minutos. ¿Qué código de estado devuelves a la segunda y a la tercera entrega?
- [ ] 409, para avisar que es un duplicado :: Para el canal es un fallo: seguirá reintentando.
- [x] 200 :: Ya lo tienes. Confirmar la entrega es lo que detiene los reintentos.
- [ ] 204, porque no hay nada que procesar :: Meta cuenta como fallo todo lo que no sea 200.

P: Tienes dos instancias del servicio y la serialización por conversación es una cadena de promesas en memoria. ¿Qué puede pasar?
- [x] Dos mensajes de la misma conversación caen en instancias distintas y se procesan a la vez :: El candado tiene que vivir donde lo vean las dos: en la base de datos o en la cola.
- [ ] Nada: cada instancia serializa lo suyo :: Cada una ve solo su mitad de la conversación.
- [ ] El balanceador lo evita enviando cada conversación a la misma instancia :: Solo si lo configuras, y deja de cumplirse cuando una instancia sale.

P: La API del canal está caída 20 minutos. ¿Qué ve el cliente con un outbox bien hecho?
- [ ] Nada: las respuestas se perdieron :: Están guardadas con estado `pending`.
- [ ] Cada respuesta varias veces cuando vuelve el canal :: Cada fila se marca como enviada una sola vez.
- [x] Sus respuestas con retraso, una vez cada una y en orden :: El despachador reintenta con espera creciente hasta entregar.

P: El canary de un prompt nuevo muestra más turnos que terminan por tope de pasos. ¿Cuál es el rollback?
- [ ] Revertir el commit y desplegar :: Funciona, pero tarda lo que tarde tu pipeline.
- [x] Mover el flag a la versión anterior :: Las versiones son inmutables y el flag guarda un identificador: volver es un cambio de configuración.
- [ ] Subir `maxSteps` en producción :: Tapas el síntoma y pagas más por turno.
:::

:::explica Por qué el 200 va antes que el agente
Explícale a alguien del equipo de producto por qué el cliente no recibe la respuesta «en la misma llamada» y por qué eso no hace más lento al bot.

:::respuesta
El canal no espera una respuesta de chat: solo quiere saber que recibimos el mensaje, y mide que lo confirmemos en bastante menos de un segundo. Si fallamos, vuelve a enviarlo y terminamos atendiendo dos veces lo mismo. Por eso confirmamos de inmediato, guardamos el mensaje y lo atendemos enseguida en segundo plano.

El cliente no nota la diferencia: su respuesta sale en cuanto el agente termina, por otra llamada a la API del canal. Lo que gana es que, si algo falla a mitad de camino, el mensaje sigue guardado y la respuesta se reintenta.
:::
:::

:::tarjetas
P: ¿Cuáles son los cuatro pasos del webhook, en orden?
R: Verificar la firma sobre el cuerpo crudo, guardar si el id es nuevo, responder 200 y encolar para el worker.

P: ¿Qué es *double texting* y cuál es la salida por defecto?
R: Un mensaje nuevo mientras hay un turno activo en la misma conversación. Encolarlo detrás: una ejecución por conversación.

P: ¿Qué guarda una fila del outbox?
R: Destinatario, texto, una clave única derivada del mensaje entrante, estado, intentos y fecha del próximo intento.

P: ¿Qué cuenta como «cambio» en un agente?
R: Prompt, descripciones y esquemas de herramientas, modelo y versión, parámetros, lógica de compactación y versión del SDK.

P: ¿Cómo es un rollback de prompt en segundos?
R: Versiones inmutables con identificador y un flag que guarda el identificador. Volver atrás es mover el flag.

P: ¿Cuándo se cierra un incidente de un agente?
R: Cuando el fallo es un caso del conjunto de regresión y la corrección lo pasa.
:::

## Siguiente paso

Construye el servicio completo en [el laboratorio 15](lab15-despliegue.md).

:::fuentes
- [Webhooks de WhatsApp](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview) y [precios y ventana de servicio](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing), documentación de Meta, consultada en noviembre de 2026.
- [Guía de webhooks de WhatsApp: duplicados, orden, reintentos y timeouts](https://hookdeck.com/webhooks/whatsapp/guide-duplicates-ordering-retries-timeouts), Hookdeck (estándar de latencia, estados distintos de 200, deduplicación y límite por usuario).
- [Duración de las funciones](https://vercel.com/docs/functions/configuring-functions/duration), documentación de Vercel.
- [Sesiones de AgentCore Runtime](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/runtime-sessions.html), documentación de AWS, y [Claude Managed Agents](https://platform.claude.com/docs/en/managed-agents/overview), documentación de Anthropic.
- [Double texting](https://docs.langchain.com/langsmith/double-texting), documentación de LangChain.
- [Postmortem del 23 de abril de 2026](https://www.anthropic.com/engineering/april-23-postmortem), Anthropic.
- [How we built our multi-agent research system](https://www.anthropic.com/engineering/built-multi-agent-research-system), Anthropic (despliegues graduales con ejecuciones en curso).
- [Preguntas frecuentes sobre evals](https://hamel.dev/blog/posts/evals-faq/), Hamel Husain (prompts en Git y ciclo de producción a evals).
- [Canary de prompts](https://tianpan.co/blog/2026-04-16-prompt-canary-deployments), Tian Pan, 16 de abril de 2026, y [versionado y rollback de prompts](https://www.arthur.ai/column/version-rollback-prompts-llm-agents), Arthur (blogs de terceros).
- [Your Data in GroqCloud](https://console.groq.com/docs/your-data), documentación de Groq, consultada en noviembre de 2026.
- [Obligaciones de transparencia del reglamento europeo de IA](https://www.goodwinlaw.com/en/insights/publications/2026/08/alerts-technology-dpc-eu-ai-act-transparency-obligations-now-in-force), Goodwin, agosto de 2026.
- [closy-bot](https://github.com/ferbbo/closy-bot), commit `52004f4` del 26 de febrero de 2026, leído para este curso.
:::
