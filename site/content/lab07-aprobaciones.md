---
resumen: Un loop de agente que no ejecuta acciones de riesgo sin una decisión, pausa como JSON y reanuda con aprobar, rechazar o editar.
horas: 3
dificultad: moderada
prereqs: [m07, lab03]
entregable: Un loop con política de riesgo, estado pausado serializable y reanudación con tres tipos de decisión, con 20 pruebas en verde.
objetivos:
  - Implementar una política de riesgo en código que decide qué acciones necesitan a una persona
  - Implementar un loop que pausa antes de una acción de riesgo y devuelve un estado que es JSON puro
  - Implementar la reanudación con aprobar, rechazar y editar, también con varias llamadas en un turno
  - Explicar por qué reclamar la pausa una sola vez evita efectos duplicados y qué no cubre
---

Mostrador cancela pedidos y crea reembolsos cada vez que el modelo lo pide. Vas a poner una compuerta en el loop: las acciones de riesgo se detienen, quedan guardadas como datos y solo corren cuando alguien decide. El resultado observable es `store.efectos`: vacío antes de la aprobación y con exactamente un efecto después.

## Antes de empezar

En `labs/07-aprobaciones/src/` encuentras:

| Archivo | Estado | Contenido |
|---|---|---|
| `types.ts` | Resuelto | `PausedState`, `RunState`, `Decision`, `ApprovalPolicy`, `Deps` |
| `inbox.ts` | Resuelto | `ApprovalInbox`: guarda pausas como texto JSON y las entrega una sola vez |
| `policy.ts` | Lo escribes | `mostradorPolicy` |
| `loop.ts` | Lo escribes | `runWithApprovals`, `resume`, `decide`. Trae resueltas `unanswered` y `readCall` |

Las herramientas son las del kit (`storeTools`); `cancelar_pedido` y `crear_reembolso` están marcadas `risky`.

```bash
cd labs
pnpm test 07-aprobaciones          # tus hitos
pnpm test:watch 07-aprobaciones    # mientras programas
```

Al empezar, las 20 pruebas fallan con `TODO(hito N)`. Un error distinto (de tipos o de importación) indica que falta `pnpm install` en la raíz.

:::hito Política de riesgo
En `src/policy.ts`, implementa `mostradorPolicy(action, tool)`: recibe la acción con los argumentos ya validados y devuelve `{ requiresApproval, reason }`. Las reglas salen de `labs/kit/fixtures/politicas/devoluciones.md`:

- sin `risky`: automática;
- `crear_reembolso`: automática hasta 200.000 pesos, incluido; por encima, requiere persona;
- `cancelar_pedido`: siempre requiere persona;
- cualquier otra herramienta `risky`: requiere persona.

`reason` es lo que leerá quien aprueba. Pasan a verde las cuatro pruebas `hito 1: …`.

:::pista Concepto
La política decide sobre la acción (herramienta más argumentos): dos llamadas a `crear_reembolso` pueden tener veredictos distintos.
:::

:::pista Enfoque
Empieza devolviendo «automática» para lo que no es `risky` y termina con un `return` que pide aprobación. Así una herramienta de riesgo que nadie añadió a la política cae en el lado seguro.
:::
:::

:::hito Pausar en vez de ejecutar
En `src/loop.ts`, implementa `runWithApprovals(opts)`. Es el loop del laboratorio 3 con una diferencia: antes de ejecutar cada `tool_call` consulta la política. Si requiere persona, devuelve `{ status: 'paused', pending: { call, reason }, messages, steps, usage }` **sin ejecutar** y sin volver al modelo. Si no, ejecuta con `executeToolCall` y sigue. Termina con `done` cuando el modelo responde sin herramientas y con `max_steps` al agotar `maxSteps` (8 por defecto).

Una llamada que `readCall` no puede leer (herramienta inexistente, JSON roto, argumentos inválidos) no se consulta con la política: se pasa a `executeToolCall`, que devuelve el error al modelo.

Pasan a verde las seis pruebas `hito 2: …`.

:::pista Concepto
El estado pausado tiene que bastar para continuar en otro proceso. Qué llamadas del último turno ya tienen respuesta se puede leer de `messages`: no hace falta guardar un índice. Para eso está `unanswered(messages)`.
:::

:::pista Enfoque
Escribe una función interna `advance(progress, deps)` con este ciclo: (1) por cada llamada de `unanswered`, pausar o ejecutar; (2) si el último mensaje es del asistente, terminar; (3) si se agotaron los pasos, terminar; (4) llamar al modelo y agregar su mensaje. `runWithApprovals` arma los mensajes iniciales y llama a `advance`. En el hito 3 la reutilizas.
:::
:::

:::hito Reanudar: aprobar y rechazar
Implementa `resume(state, decision, deps)` para `approve` y `reject`. Aprobar ejecuta la llamada pendiente; rechazar no ejecuta nada y responde la llamada con un mensaje `tool` que dice que fue rechazada, por quién y por qué. Después la ejecución continúa hasta el siguiente final o la siguiente pausa. `resume` no modifica el `state` que recibe.

Pasan a verde las cuatro pruebas `hito 3: …`. Fíjate en la segunda: el estado viaja por `JSON.stringify` y `JSON.parse`, y cliente, herramientas y política se construyen de nuevo.

:::pista Concepto
Aprobar y rechazar producen lo mismo: un mensaje `tool` con el `tool_call_id` de la llamada pendiente. Con él, la conversación vuelve a estar bien formada y el loop puede seguir.
:::

:::pista Enfoque
Separa una función `settle(call, decision, tools)` que devuelva el `ToolMessage`. `resume` copia `state.messages`, agrega ese mensaje y llama a `advance` con los `steps` y el `usage` del estado. El texto del rechazo es un prompt: dile al modelo que no reintente y que ofrezca una alternativa.
:::
:::

:::hito Editar, varias llamadas y decisión única
Completa tres piezas:

1. `resume` con `edit`: ejecuta la herramienta con `decision.args` en lugar de los argumentos del modelo, pasando por la misma validación, y le cuenta al modelo en el mensaje `tool` quién los cambió (`decision.by`) y cuáles se ejecutaron (como JSON).
2. Varias llamadas en un turno: al reanudar, las llamadas restantes del mismo turno se procesan en orden; si otra es de riesgo, hay una segunda pausa.
3. `decide(inbox, id, decision, deps)`: reclama la pausa con `inbox.claim(id)`, la reanuda y, si la ejecución vuelve a pausar, la guarda con `inbox.park` y devuelve su id en `nextId`.

Pasan a verde las seis pruebas `hito 4: …`.

:::pista Concepto
Si derivaste las llamadas pendientes de `messages`, el punto 2 ya funciona: `advance` empieza por lo que quedó sin responder. Y `claim` convierte «dos clics en aprobar» en una ejecución y un error.
:::

:::pista Enfoque
Para editar, construye un `tool_call` con el mismo `id` y `arguments: JSON.stringify(decision.args)` y pásalo a `executeToolCall`: los argumentos de la persona se validan igual que los del modelo. Antepón al contenido quién editó y los argumentos finales.
:::
:::

## Pruébalo con el modelo real

El script usa dos procesos para que la pausa sea de verdad:

```bash
pnpm lab 07                     # el agente corre hasta la pausa y guarda el estado en un archivo temporal
pnpm lab 07 aprobar             # otro proceso lo lee y reanuda
pnpm lab 07 rechazar "motivo"   # o lo rechaza
```

En la primera ejecución deberías ver `consultar_pedido`, luego `PAUSA antes de cancelar_pedido(...)` y `Efectos en la tienda: []`. En la segunda, la decisión, el resultado, la respuesta final y, si aprobaste, un efecto de cancelación. Con `--solution` usas la referencia.

Son dos o tres llamadas cortas a `openai/gpt-oss-20b` por ejecución: caben en el plan gratuito. El modelo real puede cancelar sin consultar antes; la compuerta debe actuar igual.

## Errores frecuentes y cómo diagnosticarlos

- **La prueba de pausa encuentra un efecto en la tienda.** Hipótesis: ejecutas antes de consultar la política. Compruébalo imprimiendo el veredicto justo antes de `executeToolCall`.
- **Al reanudar falla con `ScriptExhaustedError`.** Hipótesis: tu loop vuelve a llamar al modelo antes de responder todas las llamadas del turno, o después de pausar. Mira `client.turns` en el momento de la pausa.
- **Tras aprobar, la tercera llamada del turno nunca corre.** Hipótesis: solo miras la llamada pendiente. Imprime `unanswered(messages)` después de agregar su resultado.
- **La prueba «no modifica el estado recibido» falla.** Hipótesis: haces `state.messages.push(...)`. Trabaja sobre una copia.

## Criterios de aceptación

:::checklist
- `pnpm test 07-aprobaciones` en verde (20 pruebas)
- `pnpm typecheck` sin errores en `07-aprobaciones`
- Ninguna acción `risky` que la política manda a una persona se ejecuta antes de la decisión
- El estado pausado sobrevive a `JSON.parse(JSON.stringify(state))` y se reanuda con dependencias nuevas
- Rechazar y editar dejan un mensaje `tool` que el modelo puede entender sin más contexto
- Ningún secreto en el repositorio: la clave está solo en `labs/.env`
:::

## Autoevaluación

:::rubrica
Corrección | Pasan los hitos 1 y 2 | Pasan los cuatro hitos | Además agregaste pruebas propias para un caso que no estaba cubierto
Robustez | La pausa funciona con una llamada por turno | Varias llamadas por turno, argumentos inválidos y doble decisión resueltos | Hay umbral de rechazos y vencimiento de pausas
Diseño del estado | El estado guarda índices o banderas además de los mensajes | Todo se deriva de `messages` y `pending` | Puedes explicar qué migración necesitaría el estado si cambia su forma
Mensajes al modelo y a la persona | El rechazo dice solo «rechazado» | Rechazo y edición dicen quién, por qué y qué hacer ahora | `reason` le da a quien aprueba lo necesario para decidir sin abrir otra pantalla
:::

## Explica tu código

:::explica ¿Qué pasa si el proceso muere justo después de `inbox.claim`?
Tu `decide` reclama la pausa y luego reanuda. El proceso cae entre las dos líneas.

:::respuesta
La pausa ya no está en la bandeja y la acción no se ejecutó: la aprobación se perdió. Es «como máximo una vez». La alternativa, reanudar primero y borrar después, es «al menos una vez»: una caída entre ejecutar y borrar repite el reembolso al reintentar. Con efectos irreversibles, perder una aprobación es el fallo menos grave, pero hay que detectarlo: marcar la fila como «en proceso» y revisar las que se quedan ahí. Cerrar el hueco exige una herramienta idempotente por `tool_call_id`: laboratorio 14.
:::
:::

:::explica ¿Qué pasa si el modelo parte un reembolso grande en dos pequeños?
El cliente pide 300.000 pesos y el modelo llama dos veces a `crear_reembolso` con 150.000.

:::respuesta
Con la política del laboratorio pasan los dos sin aprobación: cada llamada se evalúa sola. Para cerrarlo, la política necesita estado: sumar lo ya reembolsado sobre el mismo pedido y comparar el acumulado con el tope. Ese dato no viene en los argumentos; hay que consultarlo en la tienda. Por eso la política es código y no una lista de nombres de herramientas.
:::
:::

## Solución de referencia

Está en `labs/07-aprobaciones/solution/`. Ejecútala con `pnpm test:solution 07-aprobaciones` y `pnpm lab 07 --solution`.

:::solucion Decisiones de diseño
- **Las llamadas pendientes se derivan de los mensajes.** No hay índice en el estado. `advance` siempre empieza por `unanswered(messages)`, y por eso arrancar, reanudar y pausar dos veces en un turno son el mismo código.
- **Las tres decisiones producen un mensaje `tool`.** `settle` es la única función que distingue aprobar, rechazar y editar. Editar no reescribe el mensaje del asistente: deja visible lo que el modelo propuso y dice en el resultado qué se ejecutó de verdad.
- **La política solo ve llamadas ejecutables.** Una llamada inválida vuelve al modelo como error sin interrumpir a nadie.
:::

## Extensiones

- Umbral de escalamiento: tras tres rechazos en una ejecución, termina con un estado nuevo `escalated` en lugar de volver al modelo.
- Vencimiento: agrega `expiresAt` como string ISO al guardar y haz que `claim` rechace lo vencido.
- Política con memoria: cierra el caso de los dos reembolsos de 150.000.

:::proyecto
Lista las acciones de tu agente que cambian algo fuera de él. Clasifícalas por reversibilidad y daño, escribe la política como función pura con pruebas y decide dónde vivirá el estado pausado y por qué canal decide la persona. En closy-bot, el candidato es la confirmación de pago por transferencia.
:::
