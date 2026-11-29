---
resumen: Construyes el servicio que pone a Mostrador detrás de un webhook, con firma HMAC, deduplicación, una ejecución por conversación, outbox con reintentos y apagado ordenado.
horas: 4
dificultad: difícil
prereqs: [m15]
entregable: Un servicio Hono con 31 pruebas en verde que no pierde ni duplica mensajes, más un Dockerfile para desplegarlo.
objetivos:
  - Implementar un webhook que verifica la firma sobre el cuerpo crudo y responde 200 sin esperar al agente
  - Implementar deduplicación por id de mensaje como parte del guardado
  - Implementar un worker que serializa cada conversación y deja avanzar a las demás
  - Implementar un outbox con reintentos, espera creciente y estado final para lo que no se pudo entregar
  - Implementar health, recuperación al arrancar y apagado ordenado, y leer el Dockerfile con criterio
---

Para atender por un canal de mensajería, Mostrador necesita un servicio que reciba webhooks duplicados, en desorden y en ráfagas, y que no pierda nada cuando lo despliegan. Lo construyes con Hono y al final lo ves atender dos conversaciones a la vez contra el modelo real.

## Antes de empezar

Trabajas en `labs/15-despliegue/`.

| Archivo | Estado |
|---|---|
| `src/ports.ts`, `src/memory.ts`, `src/payload.ts` | Resueltos: interfaces de almacenamiento, sus versiones en memoria y la normalización del cuerpo |
| `src/signature.ts` | `sign` está; `verifySignature` la escribes en el hito 1 |
| `src/app.ts` | Lo escribes en los hitos 1, 2 y 5 |
| `src/worker.ts` | Lo escribes en el hito 3 |
| `src/outbox.ts` | Lo escribes en el hito 4 |
| `src/service.ts` | La composición está; `recover` y `shutdown` los escribes en el hito 5 |
| `src/main.ts`, `Dockerfile`, `test/`, `run.ts` | Resueltos. Las pruebas son el contrato: no las edites |

```bash
cd labs
pnpm test 15-despliegue
```

Al empezar fallan 30 de las 31 pruebas con errores `TODO(hito N)`; la que pasa revisa el `Dockerfile`, que ya viene escrito. Las pruebas llaman al servicio con `app.request(...)`, sin abrir un puerto, y el modelo es `ScriptedModel`.

El almacenamiento está en memoria, detrás de interfaces pequeñas. En producción cada una sería:

| Interfaz | En producción | Por qué |
|---|---|---|
| `Inbox` | Tabla de Postgres con índice único en el id del mensaje | Guarda y deduplica en una sola inserción. Un `SET … NX` de Redis deduplica, pero no guarda el mensaje |
| `Conversations` | Tabla de mensajes por conversación | El historial debe sobrevivir al proceso |
| `Outbox` | Tabla de Postgres; la reserva usa `FOR UPDATE SKIP LOCKED` | Así lo hace closy-bot: varias instancias despachan sin enviar dos veces |
| Cadena del worker | Un bloqueo por conversación en la base de datos, o una cola que reparta por conversación | Una promesa en memoria solo serializa dentro de un proceso |

:::hito Webhook firmado que responde de inmediato
En `src/signature.ts` implementa `verifySignature`: HMAC SHA-256 del cuerpo crudo, cabecera `sha256=<hex>` y comparación en tiempo constante. En `src/app.ts` crea la aplicación con `POST /webhook`: sin firma válida responde 401; con firma válida encola cada mensaje en `deps.worker` y responde 200 con `{ accepted }`, sin esperar a nadie. Sin secreto, `createApp` lanza un error.

Pasan a verde las seis pruebas `hito 1`, entre ellas `hito 1: la firma se comprueba sobre el cuerpo crudo, no sobre el JSON vuelto a serializar`.

:::pista Concepto
La firma cubre bytes, no un objeto. Lee el cuerpo como texto, verifica y solo después interprétalo con `parsePayload`, que nunca lanza.
:::

:::pista Enfoque
`timingSafeEqual` lanza si los buffers tienen longitudes distintas: compáralas antes. En Hono, `c.req.text()` da el cuerpo crudo, `c.req.header(nombre)` la cabecera y `c.json(objeto, estado)` la respuesta.
:::
:::

:::hito Deduplicación y encolado
En el mismo manejador, pasa cada mensaje por `deps.inbox.add(msg)`, que devuelve `false` si el id ya existía. Solo los nuevos se encolan. La respuesta es `{ accepted, duplicates }`, siempre con 200.

Pasan a verde las cinco pruebas `hito 2`, entre ellas `hito 2: un mensaje reentregado se acepta una vez; la reentrega también responde 200`.

:::pista Concepto
Guardar y deduplicar son una sola operación, y va antes de encolar. Si guardar falla, no respondas 200: el canal reintentará y el mensaje no se pierde.
:::

:::pista Enfoque
Para ese caso no hace falta `try/catch`: una excepción en el manejador ya produce un 500 en Hono. `parsePayload` entrega los mensajes ordenados por `timestamp`; conserva ese orden.
:::
:::

:::hito Un worker por conversación que llama al agente
En `src/worker.ts` implementa `ConversationWorker` (`enqueue`, `size`, `idle`) y `createHandler`. El worker procesa los mensajes de una conversación uno tras otro y deja avanzar a las demás. El manejador carga el historial, llama a `runAgent`, guarda el intercambio, deja la respuesta en el outbox con la clave `reply:<id>` y marca el mensaje. Si el agente lanza o no termina en `done`, la respuesta es `FALLBACK`.

Pasan a verde las ocho pruebas `hito 3`, entre ellas `hito 3: el worker serializa cada conversación y deja avanzar a las demás` y `hito 3: si el agente lanza, se responde con el mensaje de respaldo y la conversación sigue`.

:::pista Concepto
Una promesa ya es una cola de un elemento: si guardas la última promesa de cada conversación, el siguiente mensaje se encadena a ella con `.then`.
:::

:::pista Enfoque
Un `Map` de conversación a su última promesa. La cadena no se puede romper: un error del manejador se captura, se avisa con `onError` y la promesa resuelve igual. Borra la entrada solo si sigue siendo la última. `idle` espera en un ciclo, porque puede entrar trabajo mientras espera.
:::
:::

:::hito Outbox con reintentos
En `src/outbox.ts` implementa `outboxBackoff` y `OutboxDispatcher.tick`. Una pasada reserva las respuestas vencidas con `claimDue`, las envía en orden y anota cada resultado: `markSent`, o `markFailed` con la fecha del próximo intento (`null` cuando se agotaron).

Pasan a verde las siete pruebas `hito 4`, entre ellas `hito 4: un envío fallido se reintenta con backoff y se entrega una sola vez` y `hito 4: al agotar los intentos la respuesta queda dead y no se vuelve a intentar`.

:::pista Concepto
`tick` nunca lanza por un fallo de envío, y un fallo no impide enviar las demás. El tiempo sale de `this.now()`, no de `Date.now()`: así las pruebas adelantan el reloj.
:::

:::pista Enfoque
`item.attempts` cuenta los fallos anteriores; el que acaba de ocurrir es uno más. Con ese número decides si queda `dead` y cuánto esperar.
:::
:::

:::hito Health, recuperación y apagado ordenado
En `src/app.ts` añade `GET /health` con el estado, los mensajes en curso y las estadísticas del outbox; mientras el servicio se apaga, `/health` y `/webhook` responden 503. En `src/service.ts` implementa `recover` (reencola por `timestamp` lo recibido sin procesar) y `shutdown` (deja de aceptar, vacía el worker y hace una última pasada del outbox).

Pasan a verde las cuatro pruebas `hito 5` que faltaban, entre ellas `hito 5: el apagado deja de aceptar, termina lo que estaba en curso y entrega la respuesta`. Después abre el `Dockerfile` y localiza qué línea hace que el proceso reciba `SIGTERM`, cuál evita correr como root y por qué ninguna copia un `.env`.

:::pista Concepto
Primero se cierra la entrada, luego se termina lo aceptado y al final se entrega. Rechazar con 503 durante el apagado no pierde mensajes: el canal reintenta contra la instancia nueva.
:::

:::pista Enfoque
`shutdown` son tres líneas y `recover` otras tres. El 503 del webhook va antes de leer el cuerpo.
:::
:::

## Pruébalo con el modelo real

```bash
pnpm lab 15
```

El script crea el servicio en el mismo proceso, hace de canal (firma y envía webhooks) y muestra lo que el `Sender` entregaría. Deberías ver los webhooks respondidos en milisegundos, un `duplicates: 1` en la reentrega, un 401 para la firma inválida y, poco después, las respuestas: las dos de Laura en orden y la de Andrés intercalada. Termina con un apagado ordenado y `health → 503`.

Son de tres a seis llamadas a `openai/gpt-oss-20b` con herramientas de solo lectura, dentro del plan gratuito (verificado en noviembre de 2026).

Para levantar el servidor HTTP y enviarle un webhook firmado a mano:

```bash
export WEBHOOK_SECRET=un-secreto-largo
node --env-file=.env --import tsx 15-despliegue/src/main.ts

# en otra terminal, con el mismo WEBHOOK_SECRET
BODY='{"messages":[{"id":"m1","from":"+573005550101","timestamp":1764600001,"text":"¿Tienen filtros para V60?"}]}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" | sed 's/^.* //')
curl -i -X POST localhost:8080/webhook -H "x-hub-signature-256: sha256=$SIG" -d "$BODY"
```

Detén el servidor con `Ctrl+C` y revisa que el log termine con `apagando` y `apagado`.

## Llévalo a un contenedor

El `Dockerfile` se construye desde la raíz del repositorio. Estos pasos sirven para cualquier plataforma que ejecute contenedores:

1. Crea un `.dockerignore` en la raíz con `node_modules` y `.env`, para no enviar dependencias ni secretos al contexto de construcción.
2. Construye y prueba en local:

```bash
docker build -f labs/15-despliegue/Dockerfile -t mostrador-webhook .
docker run --rm -p 8080:8080 -e GROQ_API_KEY -e WEBHOOK_SECRET mostrador-webhook
```

3. En la plataforma, define `GROQ_API_KEY` y `WEBHOOK_SECRET` como secretos, no como argumentos de construcción.
4. Configura la comprobación de salud contra `GET /health` y un periodo de gracia mayor que tu turno más largo.
5. Mantén una sola instancia mientras el almacenamiento esté en memoria. Antes de escalar, lleva las interfaces de la tabla de arriba a Postgres.
6. Registra en el canal la URL pública de `/webhook`, envía un mensaje de prueba y busca `respuesta_enviada` en el log.

La imagen ejecuta TypeScript con `tsx` para no añadir un paso de compilación al laboratorio. En un servicio propio, compila y arranca con `node` sobre JavaScript.

## Errores frecuentes y cómo diagnosticarlos

- **401 con una firma que parece correcta.** Hipótesis: verificas sobre el JSON reserializado. Comprobación: compara la longitud del cuerpo que firmas con la del que recibes.
- **La serialización falla o `idle()` no termina.** Hipótesis: usas `await` dentro de `enqueue` en vez de guardar la promesa, o un rechazo rompió la cadena. Comprobación: `enqueue` no es `async` y `worker.size()` vuelve a 0.
- **Una respuesta se envía dos veces.** Hipótesis: no usas `claimDue`, o marcas `sent` antes de enviar. Comprobación: `sender.attempts` frente a `sender.sent.length` en la prueba de reintentos.
- **La imagen falla en `pnpm install`.** Hipótesis: construiste desde `labs/` y no desde la raíz, donde están `pnpm-lock.yaml` y `pnpm-workspace.yaml`. Comprobación: el último argumento de `docker build` es la raíz del repositorio.

## Criterios de aceptación

:::checklist
- `pnpm test 15-despliegue` en verde: 31 pruebas
- El webhook nunca llama al modelo dentro de la petición
- Sin secreto, el servicio no arranca
- Ningún `Date.now()` en `src/outbox.ts` ni en `src/worker.ts`: el tiempo llega por `now`
- `pnpm lab 15` muestra un duplicado descartado y un apagado ordenado
- La imagen construye y responde en `/health`; ningún secreto en el repositorio ni en la imagen
:::

## Autoevaluación

:::rubrica
Corrección | Pasan los hitos 1 y 2 | Pasan los cinco hitos | Sabes qué prueba falla si quitas cada pieza
Robustez | Responde 200, pero un fallo pierde el mensaje | Nada se pierde ni se duplica ante reentregas y fallos del canal | Explicas qué pasa si el proceso muere en cada punto
Operación | No hay health o siempre dice ok | Health con cola y outbox; apagado ordenado | La imagen corre sin root, sin secretos y recibe las señales
Diseño | El manejador HTTP conoce al agente | Webhook, worker y outbox se hablan por interfaces | Pasar a Postgres solo cambia las implementaciones de `ports.ts`
:::

## Explica tu código

:::explica ¿Qué pasa si el proceso muere justo después de responder 200?
Sigue el mensaje: qué quedó guardado, quién lo retoma y cuántas veces puede ejecutarse el agente.

:::respuesta
El mensaje está en la bandeja con estado `received` y el canal no lo reenviará, porque recibió su 200. Al arrancar, `recover()` lo reencola. Si el proceso murió después de ejecutar el agente pero antes de marcarlo, el agente corre otra vez: la clave `reply:<id>` impide una segunda respuesta, y las herramientas de riesgo necesitan la idempotencia del laboratorio 14.

Con el almacenamiento en memoria de este laboratorio, la bandeja también muere con el proceso. Por eso el paso a Postgres va antes del tráfico real.
:::
:::

:::explica ¿Qué pasa si despachas el outbox desde dos instancias?
:::respuesta
Depende de `claimDue`. Si reservar y marcar `sending` es una sola operación atómica, cada fila la toma una instancia y no hay envíos dobles. Si primero lees y después marcas, dos instancias leen la misma fila y el cliente recibe dos mensajes.

Queda el caso de la instancia que muere con filas en `sending`: hace falta un plazo tras el cual una fila reservada vuelve a estar disponible. Es el defecto que viste en closy-bot.
:::
:::

## Solución de referencia

Está en `labs/15-despliegue/solution/`:

```bash
pnpm test:solution 15-despliegue
pnpm lab 15 --solution
```

:::solucion Las decisiones que importan
- **El webhook no conoce al agente.** Solo ve una bandeja y algo con `enqueue`; por eso los hitos 1 y 2 se prueban con un worker espía.
- **La cadena de promesas es la cola.** `enqueue` encadena y devuelve. Los errores se capturan dentro de la cadena para que un mensaje fallido no bloquee a los siguientes.
- **La respuesta de respaldo también pasa por el outbox.** Un fallo del agente produce una respuesta explícita y un mensaje `failed` para revisar, no silencio.
- **`shutdown` no cierra el servidor HTTP.** Marca, vacía y entrega; cerrar el puerto y salir es trabajo de `main.ts`.
:::

## Extensiones

- Implementa `Inbox` y `Outbox` sobre PGlite con las sentencias que describe `src/ports.ts`, y un plazo que rescate filas en `sending`.
- Junta en un solo turno los mensajes de una conversación que llegan con menos de dos segundos de diferencia.
- Envuelve las herramientas con `protect` del laboratorio 14, con el id del mensaje como `scope`, y habilita las de riesgo.

:::proyecto Llévalo a tu proyecto
Dibuja el recorrido de un mensaje en tu sistema, del canal a la respuesta, y marca en cada flecha qué pasa si el proceso muere ahí. Donde la respuesta sea «se pierde» o «se repite», falta una pieza de este laboratorio. Si tu proyecto es closy-bot: mueve el orchestrator a un worker de entrada, dale un llamador a `markAsProcessed()` y rescata las filas atascadas en `SENDING`.
:::
