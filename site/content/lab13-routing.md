---
resumen: Un ChatClient que elige modelo por complejidad, verifica y escala, usa un respaldo ante fallos y lleva el gasto por cliente.
horas: 3.5
dificultad: moderada
prereqs: [m13, lab03]
entregable: Un RoutingClient con router previo, cascada, respaldo y presupuesto por cliente, con 25 pruebas en verde.
objetivos:
  - Implementar un router previo con reglas y un clasificador con lista blanca
  - Implementar una cascada que verifica la respuesta rápida y escala al modelo capaz
  - Distinguir en código los errores que justifican un respaldo de los que se propagan
  - Contabilizar el costo real por cliente y degradar o rechazar según su presupuesto
---

Mostrador usa un solo modelo para todo: el saludo y el reclamo por un molino defectuoso cuestan y tardan lo mismo, y si el proveedor responde 429 el cliente se queda sin respuesta. Vas a construir un `RoutingClient` que implementa el puerto `ChatClient` que ya usa tu agente. El resultado observable es su bitácora: qué modelo atendió cada petición, por qué, y cuánto lleva gastado cada cliente.

## Antes de empezar

En `labs/13-routing/src/`:

| Archivo | Estado | Contenido |
|---|---|---|
| `types.ts` | Resuelto | `Target`, `RoutingOptions`, `RouteRecord`, `TimeoutError`, `BudgetExceededError` |
| `timeout.ts` | Resuelto | `callWithTimeout`: llama a un destino con su modelo y un tiempo máximo |
| `signals.ts` | Lo escribes | `complexityByRules` y `classifyWithModel`. Los patrones vienen dados |
| `checks.ts` | Lo escribes | `basicVerifier` e `isRetryable` |
| `router.ts` | Lo escribes | `RoutingClient.chat`. `spent`, `forTenant` y la bitácora `log` vienen dados |

Las pruebas usan un `ScriptedModel` por destino (rápido, capaz y respaldo) y comprueban cuál recibió cada llamada.

```bash
cd labs
pnpm test 13-routing
pnpm test:watch 13-routing
```

Al empezar, las 25 pruebas fallan con `TODO(hito N)`. `RoutingClient.chat` crece hito a hito: cada parte solo actúa si su opción está configurada, así que las pruebas de un hito no dependen de los siguientes.

:::hito Router previo
En `src/signals.ts`:

- `complexityByRules(req)` clasifica el **último mensaje del usuario** en `simple`, `complex` o `unsure`, en el orden del comentario del archivo: primero lo que obliga al modelo capaz, después lo que permite el rápido.
- `classifyWithModel(req, ask)` resuelve una duda con una llamada corta y solo acepta la palabra «simple»; cualquier otra salida es `complex`.

En `src/router.ts`, `chat` elige nivel (reglas; clasificador si dudan y `classify` está activo; lo que siga en duda va al capaz), llama al destino con `callWithTimeout` y anota un `RouteRecord` en `log`.

Pasan a verde las siete pruebas `hito 1: …`.

:::pista Concepto
El router decide el modelo; el `model` de la petición se ignora. Y decide sobre lo que escribió el usuario, no sobre resultados de herramientas: la decisión es la misma en todos los pasos de un loop y no cambias de modelo a mitad de la tarea.
:::

:::pista Enfoque
Normaliza con `plain` antes de aplicar los patrones: «cuánto» y «cuanto» deben dar lo mismo. En el clasificador, arma una petición nueva con `CLASSIFIER_SYSTEM` y el texto del usuario, sin historial ni herramientas, y compara la salida normalizada con igualdad, no con `includes`.
:::
:::

:::hito Cascada con verificador
En `src/checks.ts`, `basicVerifier(req, res)` devuelve `false` si la respuesta se cortó, viene vacía, es una abstención, no es JSON cuando se pidió `response_format`, o pide una herramienta con argumentos que no son JSON.

En `chat`: si atendió el modelo rápido y hay `verify`, verifica la respuesta. Si no pasa, llama al capaz con la **petición original**, devuelve esa respuesta y marca `escalated`. Lo que el router previo mandó al capaz no se verifica.

Pasan a verde las seis pruebas `hito 2: …`.

:::pista Concepto
El verificador decide cuánto ahorra la cascada: cada `false` cuesta una segunda llamada y cada `true` equivocado deja pasar una mala respuesta. Por código se comprueba forma, no verdad.
:::

:::pista Enfoque
Devuelve en cuanto una comprobación falle. `verify` puede ser asíncrono: usa siempre `await`. Al escalar no agregues el intento fallido a los mensajes: el capaz empieza limpio.
:::
:::

:::hito Respaldo ante errores y tiempos agotados
En `src/checks.ts`, `isRetryable(error)` responde si tiene sentido probar otro destino: sí para `TimeoutError`, para los códigos de `TRANSIENT_STATUS` y los 500 o más, y para los errores de conexión del SDK; no para 400, 401, 404, 413 o 422, ni para un error de tu propio código o una cancelación de quien llama.

En `chat`: si una llamada falla con un error transitorio y hay `backup`, repítela en el respaldo y marca `fallback`. Si el error no es transitorio, no hay respaldo o el respaldo también falla, el error se propaga.

Pasan a verde las seis pruebas `hito 3: …`.

:::pista Concepto
El respaldo protege de fallos del proveedor, no de peticiones mal hechas: un 400 enviado a otro modelo duplica el costo y esconde el problema. Se aplica a cualquier llamada del router, también a la del clasificador.
:::

:::pista Enfoque
Concentra todas las llamadas a modelos en un método privado (`call(target, req, record)`) con el `try/catch`. Los errores HTTP de los SDK traen `status` numérico; los de conexión no, y se reconocen por el nombre de su clase (`error.constructor.name`).
:::
:::

:::hito Presupuesto por cliente
En `chat`:

1. Carga a `ledger` el costo de **cada** llamada a un modelo con `costUSD(res.usage, modelo, opts.prices)`, usando el modelo que de verdad la atendió, y acumúlalo también en `costUSD` del `RouteRecord`.
2. Antes de llamar a nadie, con lo ya gastado: si alcanzó `hardUSD`, lanza `BudgetExceededError`; si alcanzó `softUSD`, degrada: modelo rápido, sin clasificador ni escalamiento, `via: 'budget'`.

`forTenant(id)` ya devuelve un `ChatClient` atado a un cliente; una petición sin cliente se carga a `ANON`.

Pasan a verde las seis pruebas `hito 4: …`.

:::pista Concepto
Lo que cuesta una petición no es lo que cuesta la respuesta que devuelves: una duda que pasa por el clasificador, falla el verificador y escala son tres llamadas facturadas. `res.usage` sigue siendo el de la llamada que sirvió; el gasto real vive en el router.
:::

:::pista Enfoque
Si todas las llamadas pasan por un método, el cargo va ahí y no se escapa ninguna. Guarda qué destino atendió (el elegido o el respaldo) para cobrar con su precio.
:::
:::

## Pruébalo con el modelo real

```bash
pnpm lab 13              # con tu código
pnpm lab 13 --solution   # con la referencia
```

El script envía cuatro consultas. Deberías ver una línea de bitácora por cada una:

1. Una pregunta de precio: `nivel=fast por=rules`.
2. Una consulta ambigua: `por=classifier`, y el nivel que haya decidido el modelo.
3. Un reclamo con reembolso: `nivel=smart por=rules`.
4. El mismo reclamo para un cliente con el límite blando ya cruzado: `por=budget atendió=openai/gpt-oss-20b`.

Compara la latencia y el costo de cada línea, y busca `escaló=true` si el verificador rechazó una respuesta rápida. Son como mucho seis llamadas cortas, fracciones de centavo en total, repartidas entre dos modelos que en el plan gratuito tienen cada uno su límite de unos 8.000 tokens por minuto. El respaldo aquí es el otro modelo de Groq; en producción sería otro proveedor.

## Errores frecuentes y cómo diagnosticarlos

- **Todo va al modelo capaz.** Hipótesis: las reglas nunca devuelven `simple` porque comparas sin normalizar. Imprime `complexityByRules(req)` con los tres textos de las pruebas.
- **La prueba del tiempo agotado tarda 400 ms o falla.** Hipótesis: llamas a `target.client.chat` directamente. Toda llamada debe pasar por `callWithTimeout`.
- **`spent` da menos de lo esperado.** Hipótesis: cargas solo la respuesta final. Cuenta cuántas veces sumas al `ledger` en la prueba de las tres llamadas.
- **Con el modelo real, el clasificador siempre dice `complex`.** Hipótesis: el modelo agotó su tope de salida y devolvió texto vacío. Imprime `finish_reason` y el contenido de esa llamada.

## Criterios de aceptación

:::checklist
- `pnpm test 13-routing` en verde (25 pruebas)
- `pnpm typecheck` sin errores en `13-routing`
- Cada `RouteRecord` dice quién decidió, qué modelo atendió, si hubo escalamiento o respaldo y cuánto costó
- El gasto por cliente incluye clasificador e intentos descartados
- Un error 400 nunca llega al respaldo
- Ningún secreto en el repositorio: la clave está solo en `labs/.env`
:::

## Autoevaluación

:::rubrica
Corrección | Pasan los hitos 1 y 2 | Pasan los cuatro hitos | Además probaste un caso propio, como el respaldo durante un escalamiento
Robustez | Los errores se propagan sin clasificar | Respaldo solo ante fallos transitorios y presupuesto evaluado antes de llamar | Hay cortacircuitos o contabilidad compartida entre procesos
Legibilidad de la bitácora | Solo se sabe qué modelo respondió | Cada fila explica la decisión y su costo | Con la bitácora calculas tasa de escalamiento y costo por cliente
Diseño de señales y verificador | Reglas y verificador copiados sin entender el orden | Puedes justificar cada regla y hacia qué lado falla | Mediste con evals cuántas respuestas rápidas rechaza el verificador y por qué
:::

## Explica tu código

:::explica ¿Qué pasa si el modelo rápido agota el tiempo pero el proveedor sí procesó la petición?
Tu router lanzó `TimeoutError`, usó el respaldo y respondió.

:::respuesta
El router cancela la petición, pero el proveedor pudo haber generado parte de la respuesta y cobrarla. El router nunca recibió ese `usage`: su contabilidad solo ve la llamada al respaldo, y el gasto real puede ser mayor que el registrado. Se mitiga con tiempos máximos realistas y se detecta comparando la contabilidad propia con la factura del proveedor.
:::
:::

:::explica ¿Qué pasa si llegan diez peticiones simultáneas de un cliente a punto de agotar su presupuesto?
El límite duro es de 5 dólares y lleva 4,99.

:::respuesta
Las diez pasan la comprobación, porque todas leen 4,99 antes de que ninguna termine: el límite se supera por diez peticiones y no por una. Además, el `Map` vive en un proceso; con dos instancias del servicio hay dos cuentas. En producción el gasto va en un almacén compartido con incremento atómico, y si el exceso importa se reserva un costo estimado antes de llamar y se ajusta al terminar.
:::
:::

## Solución de referencia

Está en `labs/13-routing/solution/`. Ejecútala con `pnpm test:solution 13-routing` y `pnpm lab 13 --solution`.

:::solucion Decisiones de diseño
- **Toda llamada a un modelo pasa por un método.** `call` aplica el tiempo máximo, decide el respaldo y carga el costo; clasificador, intento rápido y escalamiento heredan las tres cosas.
- **La duda se resuelve hacia arriba y el presupuesto hacia abajo.** Lo que nadie sabe clasificar va al capaz. Un cliente degradado va al rápido sin clasificador ni cascada.
- **El costo se calcula con el modelo que atendió**, no con el que se eligió, y la respuesta devuelta no se toca: su `usage` es el de la llamada que sirvió.
:::

## Extensiones

- Verificador con modelo: una llamada corta al rápido que responda «sí» o «no» a «¿esta respuesta contesta la pregunta?». Mide cuánto sube el costo.
- Cortacircuitos: tras tres fallos seguidos de un destino, sáltalo durante 30 segundos.

:::proyecto
Lista cada punto donde tu proyecto llama a un modelo y anota qué necesita: velocidad o calidad. Asigna un modelo por rol antes de pensar en un router por petición. Después añade lo que no depende del modelo: registro de `usage` por cliente, un límite blando con alerta y un respaldo. En closy-bot el punto de entrada es `LlmProvider`.
:::
