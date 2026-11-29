---
resumen: Haces tu primera llamada con instrucciones de sistema, construyes una conversación que mantiene su historial y llevas la cuenta de tokens y dólares.
horas: 2
dificultad: fácil
prereqs: [m01]
entregable: Una clase `Conversation` con historial, `usage` y costo acumulados, probada sin red y ejecutada contra Groq.
objetivos:
  - Implementar una llamada al modelo con instrucciones de sistema a través del puerto `ChatClient`
  - Implementar una conversación que reenvía su historial y demostrar que la API no recuerda
  - Calcular el costo de cada turno y de la conversación a partir de `usage`
  - Leer en una ejecución real cómo crecen los tokens de entrada
---

Mostrador todavía no sabe buscar productos ni consultar pedidos. Antes de darle herramientas necesitas las dos piezas sobre las que se apoya lo demás: una conversación cuyo historial administras tú y la cuenta exacta de lo que cuesta cada turno. Al terminar verás, con el modelo real, cómo suben los tokens de entrada turno a turno.

## Antes de empezar

Trabajas en `labs/01-primer-contacto/`.

| Archivo | Estado |
|---|---|
| `src/prompt.ts`, `src/types.ts`, `src/index.ts` | Resueltos: las instrucciones de Mostrador, los tipos `Reply` y `AskOptions` y el helper `toReply` |
| `src/ask.ts` | Lo escribes en el hito 1 |
| `src/conversation.ts` | Lo escribes en los hitos 2 y 4 |
| `src/cost.ts` | Lo escribes en el hito 3 |
| `test/`, `run.ts` | Resueltos. Las pruebas son el contrato: no las edites |

```bash
cd labs
pnpm test 01-primer-contacto
```

Al empezar fallan las 14 pruebas, todas con un error que empieza por `TODO(hito N)`. Ninguna usa la red: el modelo es `ScriptedModel`, que devuelve respuestas escritas de antemano y registra cada petición en `modelo.calls`.

:::hito Una llamada con instrucciones
En `src/ask.ts`, implementa `ask(client, text, opts)`: arma una petición con el mensaje `system` y el mensaje `user`, llama a `client.chat()` y devuelve un `Reply`.

Pasan a verde las tres pruebas `hito 1`, entre ellas `hito 1: envía las instrucciones de sistema y después el mensaje del usuario`.

:::pista Concepto
Una petición es un objeto `ChatRequest` (`labs/kit/types.ts`). Lo único obligatorio es `messages`. El orden de los mensajes importa: primero las instrucciones.
:::

:::pista Enfoque
`opts.system` reemplaza a `SYSTEM_MOSTRADOR` cuando viene. `maxTokens` se llama `max_tokens` en la petición. `toReply(res)` ya convierte la respuesta.
:::
:::

:::hito Una conversación que mantiene su historial
En `src/conversation.ts`, implementa `send(text)`. Cada turno envía **todo** el historial más el mensaje nuevo, y guarda el mensaje del usuario y la respuesta del modelo.

Pasan a verde las cinco pruebas `hito 2`. Dos merecen atención: `hito 2: dos llamadas sueltas no comparten memoria; la conversación sí` y `hito 2: si la llamada falla, el historial queda como estaba y el turno se puede reintentar`.

:::pista Concepto
El historial es estado tuyo. Pregúntate en qué momento es seguro modificarlo: ¿antes de llamar al modelo o después de tener la respuesta?
:::

:::pista Enfoque
Arma la petición con una copia (`[...this.history, user]`) y haz `push` de los dos mensajes solo cuando `client.chat()` haya resuelto. `res.message` ya es el mensaje `assistant` que hay que guardar.
:::
:::

:::hito De tokens a dólares
En `src/cost.ts`, implementa `costOf(usage, model, prices)`. Los precios de la tabla `PRECIOS` del kit están en dólares por millón de tokens, con una tarifa menor para la entrada servida desde caché.

Pasan a verde las tres pruebas `hito 3`, entre ellas `hito 3: los tokens servidos desde caché pagan la tarifa de caché`.

:::pista Concepto
`cached_tokens` no se suma a `prompt_tokens`: es la parte de la entrada que salió de la caché. Hay que separar las dos porciones antes de aplicar tarifas.
:::

:::pista Enfoque
Tres productos y una división: entrada sin caché por `entrada`, entrada en caché por `cache` (o por `entrada` si el modelo no tiene esa tarifa) y salida por `salida`. Un modelo ausente de la tabla devuelve 0.
:::
:::

:::hito La cuenta de la conversación
De vuelta en `src/conversation.ts`, haz que `send` acumule el `usage` y el costo de cada respuesta, y que los getters `usage` y `costUSD` los devuelvan.

Pasan a verde las tres pruebas `hito 4`, entre ellas `hito 4: el costo usa el modelo que informa cada respuesta`. Con las 14 en verde, ejecuta `pnpm lab 01`.

:::pista Concepto
La respuesta dice qué modelo la atendió (`res.model`). Ese es el dato confiable para cobrar: lo que pediste y lo que te sirvieron pueden no coincidir.
:::

:::pista Enfoque
`sumUsage` y `ZERO_USAGE` vienen de `@kit/types`. Acumula en el mismo punto donde guardas el historial: así un turno fallido no suma nada.
:::
:::

## Pruébalo con el modelo real

```bash
pnpm lab 01                    # tres turnos con tu Conversation
pnpm lab 01 --sin-memoria      # los mismos mensajes, cada uno con ask()
pnpm lab 01 -- "Hola" "¿Qué me recomiendas para empezar?"
```

En la primera ejecución, cada turno imprime la respuesta y una línea como `tokens: … de entrada (… en caché) + … de salida · … ms · USD …`. Comprueba dos cosas: los tokens de entrada suben en cada turno, y la tercera respuesta recuerda el nombre y el método. Con `--sin-memoria` la tercera respuesta no puede saberlos y los tokens de entrada no crecen.

Costo y límites: tres turnos cortos cuestan mucho menos de un centavo de dólar con `openai/gpt-oss-20b`, y quedan muy por debajo de los cerca de 8.000 tokens por minuto por modelo del plan gratuito de Groq (verificado en noviembre de 2026). Con prompts tan cortos «en caché» será casi siempre 0: Groq solo guarda prefijos a partir de un mínimo de entre 128 y 1.024 tokens según el modelo.

## Errores frecuentes y cómo diagnosticarlos

| Síntoma | Hipótesis | Cómo comprobarla |
|---|---|---|
| `Falta GROQ_API_KEY` | No existe `labs/.env` o está vacío | `ls labs/.env`; vuelve al [módulo 0](m00-preparacion.md) |
| El tercer turno no recuerda el nombre | `send` no envía el historial acumulado, o no lo guarda | Imprime `conv.messages.map((m) => m.role)` tras dos turnos: `system`, `user`, `assistant`, `user`, `assistant` |
| El costo sale en 0 con tokens mayores que 0 | El id de `reply.model` no está en `PRECIOS` | `run.ts` imprime un aviso con el id; compáralo con `labs/kit/pricing.ts` |
| Error HTTP 429 | Superaste el límite por minuto | Espera un minuto. El cliente del kit ya reintenta tres veces |
| Error inmediato que nombra el modelo | El id fue retirado | Define `MODEL_FAST` en `labs/.env` con un id vigente de la página de modelos de Groq |

## Criterios de aceptación

:::checklist lab01-aceptacion
- `pnpm test 01-primer-contacto` muestra 14 pruebas en verde
- `pnpm typecheck` no informa errores en `01-primer-contacto`
- `pnpm lab 01` muestra tokens de entrada crecientes y un total con costo mayor que 0
- `pnpm lab 01 --sin-memoria` muestra que el tercer turno no recuerda
- `labs/.env` no aparece en `git status`
:::

## Autoevaluación

:::rubrica
Corrección | Algunas pruebas pasan | Las 14 pasan | Pasan, y puedes predecir qué prueba rompe cada cambio en `send`
Robustez | Un fallo deja el historial a medias | El historial y la cuenta solo cambian tras una respuesta correcta | Además comprobaste que mutar `conv.messages` no altera la conversación
Contabilidad | Sumas tokens sin distinguir tipos | Separas entrada, caché y salida | Explicas por qué el costo de entrada crece con el cuadrado de los turnos
Instrucciones | Usas el prompt dado sin leerlo | Lo ajustaste y comparaste respuestas reales | Probaste qué pasa al quitar la frase sobre no inventar datos
:::

## Explica tu código

:::explica ¿Qué pasa si `send` guarda el mensaje del usuario antes de llamar al modelo?
Piensa en un error 503 seguido de un reintento desde la interfaz.

:::respuesta
El historial queda con un mensaje `user` sin respuesta. Al reintentar se añade otro igual: el modelo ve la pregunta dos veces, pagas esos tokens en todos los turnos siguientes y el registro ya no refleja lo que ocurrió. Modificar el estado solo después de una respuesta correcta hace que el turno sea reintentable sin efectos.
:::
:::

:::explica ¿Qué pasa con la cuenta si la API devuelve un id de modelo que no está en tu tabla?
:::respuesta
`costOf` devuelve 0 y la conversación parece gratis. Es cómodo para el modelo simulado y peligroso en producción: un cambio de id dejaría la contabilidad en cero sin ningún error. Por eso `run.ts` avisa. En un sistema real lo registrarías como alerta.
:::
:::

## Solución de referencia

Está en `labs/01-primer-contacto/solution/`. Mírala después de intentarlo.

```bash
pnpm test:solution 01-primer-contacto
pnpm lab 01 --solution
```

:::solucion Decisiones de diseño
- **El estado se toca al final.** `send` arma la petición con una copia del historial y solo hace `push`, suma `usage` y suma costo cuando ya tiene la respuesta.
- **La caché es una parte de la entrada.** `costOf` resta `cached_tokens` de `prompt_tokens` y limita el valor para que nunca supere el total.
- **Se cobra por el modelo que respondió.** El costo usa `res.model`, no `opts.model`: sigue siendo correcto cuando un router cambie de modelo entre turnos (módulo 13).
:::

## Extensiones

- Guarda `conv.messages` en un archivo JSON y reanuda la conversación en otro proceso. Es la prueba de que el estado es tuyo.
- Añade a `Conversation` un tope de tokens acumulados que rechace el turno siguiente con un error claro.

:::proyecto
En tu proyecto, o en closy-bot, responde con rutas de archivo: ¿dónde se guarda el historial?, ¿qué parte viaja en cada llamada?, ¿dónde queda registrado `usage`? Si la respuesta a la última es «en un log», diseña la tabla que guardaría tokens y costo por conversación.
:::

:::fuentes
- [Supported models](https://console.groq.com/docs/models), [Rate limits](https://console.groq.com/docs/rate-limits) y [Prompt caching](https://console.groq.com/docs/prompt-caching), GroqCloud, consultadas el 29 de noviembre de 2026.
:::
