---
resumen: Escribes fitToBudget, que mide el contexto, retira resultados antiguos y compacta con el modelo sin romper pares ni tocar el prefijo.
horas: 3
dificultad: difícil
prereqs: [m04, lab03]
entregable: Un `fitToBudget` que pasa 25 pruebas, integrado en el loop con `prepareStep`.
objetivos:
  - Medir qué ocupa el contexto de una petición por categoría.
  - Implementar la limpieza de resultados antiguos sin alterar la estructura del historial.
  - Compactar turnos viejos con el modelo sin dejar pares huérfanos ni tocar el mensaje de sistema.
  - Integrar el ajuste en el loop de modo que el prefijo quede estable mientras el contexto cabe.
---

Una conversación de Mostrador que consulta políticas crece unos 300 tokens por turno, casi todos de resultados de herramientas. Aquí escribes la función que la mantiene dentro de un presupuesto con la intervención más barata que alcance. Al terminar, `pnpm lab 04` sostiene cuatro turnos con 600 tokens y muestra cuándo limpia, cuándo resume y si aún recuerda un dato del primer turno.

## Antes de empezar

En `labs/04-contexto/` vienen hechos los tipos (`src/types.ts`), las piezas de apoyo (`src/support.ts`: `stubFor`, `SUMMARY_SYSTEM`, `SUMMARY_PREFIX`, `renderTranscript`, `isSummary` y la herramienta `leer_politica`) y un loop con un hook `prepareStep` (`src/loop.ts`), resuelto salvo una línea. Tú escribes cinco funciones en `src/index.ts` y esa línea.

Para medir usa `estimateTokens` de `@kit/tokens`: acepta un texto o una lista de mensajes, y la suma mensaje por mensaje da el total.

```bash
cd labs
pnpm test 04-contexto          # las pruebas, sin red ni clave
pnpm test:watch 04-contexto    # mientras trabajas
pnpm lab 04                    # al final, contra Groq
```

Al empezar, las 25 pruebas fallan con un mensaje `TODO(hito N)`.

:::hito Medir
Escribe `measureContext(messages, tools)`: reparte los tokens estimados entre `system`, `tools`, `conversation` (usuario y asistente) y `toolResults`, y suma el `total`.

Pasan a verde las tres pruebas `hito 1: …`. La tercera, `hito 1: en una conversación con herramientas, los resultados ocupan más que todo lo demás junto`, justifica el resto del laboratorio.

:::pista Concepto
Los esquemas de herramientas no están en `messages`, pero viajan en cada petición. Por eso son un parámetro aparte.
:::

:::pista Enfoque
Un `for` con `estimateTokens([m])` y un acumulador por categoría. Los esquemas se miden sobre `JSON.stringify(tools)` y valen 0 si la lista está vacía.
:::
:::

:::hito Limpiar resultados antiguos
Escribe `clearOldToolResults(messages, keepLast)`: los `keepLast` mensajes `tool` más recientes quedan intactos y el contenido de los anteriores se sustituye por `stubFor(tokens)`. No modifica la entrada, no sustituye un resultado más corto que el aviso y aplicarla dos veces da lo mismo que una.

Pasan a verde las cinco pruebas `hito 2: …`, entre ellas `hito 2: mantiene la estructura: mismos mensajes, mismos roles y mismos tool_call_id`.

:::pista Concepto
Solo cambia `content`. El mensaje sigue en su sitio con su `tool_call_id`: por eso esta técnica no puede romper un par.
:::

:::pista Enfoque
Reúne los índices de los mensajes `tool` y aparta los últimos `keepLast` (cuidado: `slice(0, -0)` devuelve un array vacío). Luego, un `map` que devuelve el mismo objeto si no hay cambio y `{ ...m, content }` si lo hay. Salta los que ya empiezan por `STUB_PREFIX`.
:::
:::

:::hito Compactar sin romper la estructura
Escribe `findCut(messages, keepRecentTokens)`: el índice desde el que los mensajes se conservan literales. Recorre desde el final hasta acumular `keepRecentTokens`, conserva siempre el último mensaje, no entra en el prefijo de sistema y no deja que lo reciente empiece por un mensaje `tool`.

Escribe `compact(messages, opts)`: pide al modelo un resumen de lo que queda entre el prefijo de sistema y el corte, con `SUMMARY_SYSTEM` y `renderTranscript`, y devuelve el sistema, un mensaje `user` con `SUMMARY_PREFIX` más el resumen, y lo reciente. Si no hay nada que ganar o el resumen llega vacío, devuelve el mismo array.

Pasan a verde las nueve pruebas `hito 3: …`, entre ellas `hito 3: findCut nunca deja un resultado separado de su tool_call`.

:::pista Concepto
El historial tiene tres tramos: prefijo de sistema, antiguo y reciente. Solo se resume el del medio. Un mensaje `tool` va siempre después del `assistant` que lo pidió, así que un corte es seguro si lo que queda a su derecha no empieza por `tool`.
:::

:::pista Enfoque
En `findCut`, baja el índice desde `messages.length` mientras el siguiente mensaje quepa; después, mientras `messages[cut]` sea `tool`, retrocede. En `compact` hay dos salidas tempranas antes de llamar al modelo (lo antiguo está vacío, o es solo un resumen anterior según `isSummary`) y una después (texto vacío). La petición al resumidor no lleva herramientas.
:::
:::

:::hito Ajustar al presupuesto e integrarlo en el loop
Escribe `fitToBudget(messages, budget, opts)`: si los mensajes caben, devuelve el mismo array; si no, limpia resultados antiguos; si aún no caben, compacta. Informa `before`, `after` y las `actions` aplicadas.

Después completa la línea pendiente de `src/loop.ts`: llama a `prepareStep` antes de cada llamada al modelo.

Pasan a verde las ocho pruebas `hito 4: …`, entre ellas `hito 4: mientras el contexto cabe, cada petición solo añade mensajes a la anterior`.

:::pista Concepto
Es una escalera: cada peldaño cuesta más y solo se sube si el anterior no alcanzó. «El mismo array» es literal: la misma referencia. Si no cambias nada, la siguiente petición es la anterior más un tramo, que es lo que aprovecha la caché.
:::

:::pista Enfoque
En el loop, decide si el resultado de `prepareStep` sirve solo para esta petición o reemplaza el contexto de trabajo. Con lo primero, en el paso siguiente el contexto vuelve a estar largo y pagas otro resumen. La prueba `hito 4: lo que prepareStep devuelve pasa a ser el contexto de trabajo del loop` detecta la diferencia.
:::
:::

## Pruébalo con el modelo real

```bash
pnpm lab 04
pnpm lab 04 -- 2000    # con otro presupuesto
```

`run.ts` hace cuatro preguntas en la misma conversación: el envío a Cali, la garantía de un molino, qué hacer si llega dañado y, al final, «recuérdame cuánto costaba el envío a Cali». Cada paso imprime el reparto de `measureContext` junto a los tokens de entrada reales y los leídos de caché. Cuando `fitToBudget` interviene, aparece `contexto ajustado: A → B tokens estimados` con las acciones. El turno exacto depende de lo largas que sean las respuestas; con el presupuesto por defecto deberías ver primero `clear_tool_results` y más adelante `compact`.

La prueba real es la última respuesta: debe decir 14.000 pesos sin volver a leer la política. Si no, mira el resumen vigente que se imprime al final: el dato se perdió ahí.

La estimación y los tokens reales no coinciden: `estimateTokens` usa cuatro caracteres por token y la cifra exacta es la de `usage`. Y `cached_tokens` puede salir en 0: el prefijo mínimo que Groq guarda va de 128 a 1.024 tokens según el modelo y los aciertos no están garantizados (verificado en noviembre de 2026).

Costo y límites: unos miles de tokens del modelo rápido, una fracción de centavo de dólar, dentro de los 8.000 tokens por minuto del plan gratuito. Ante un 429, espera un minuto.

## Errores frecuentes y cómo diagnosticarlos

- **`ScriptExhaustedError` en el resumidor.** Hipótesis: compactas de más, porque el loop no conserva el contexto ajustado o `fitToBudget` resume cuando limpiar alcanzaba. Imprime `actions` en cada paso.
- **Falla `paresCompletos`.** Hipótesis: el corte cayó dentro de un par. Imprime `messages[cut].role` para varios valores de `keepRecentTokens`.
- **Falla un `toBe(mensajes)`.** Hipótesis: devuelves una copia cuando no hubo cambios. Revisa los `map` y los `[...messages]` de las salidas tempranas.

## Criterios de aceptación

:::checklist
- `pnpm test 04-contexto` en verde: 25 pruebas
- `pnpm typecheck` sin errores en `04-contexto`
- Ninguna función modifica los mensajes que recibe
- `pnpm lab 04` muestra al menos un ajuste y la última respuesta conserva el dato del primer turno
- La clave de Groq está solo en `labs/.env`, fuera del repositorio
:::

## Autoevaluación

:::rubrica
Corrección | Pasan los hitos 1 y 2 | Pasan las 25 pruebas | Sabes qué prueba protege cada salida temprana
Robustez | El corte respeta los pares | Un resumen vacío o nada que resumir no rompen nada | Sabes qué devuelve con un historial que no cabe ni compactado
Cuidado del prefijo | El sistema no se toca | Si cabe, se devuelve la misma referencia | Mides `cached_tokens` en vivo antes y después de un ajuste
Calidad del resumen | El resumen existe | Conserva pedidos, montos y lo pendiente | Lo comprobaste con una pregunta que depende de un dato resumido
:::

## Explica tu código

:::explica ¿Qué pasa si borras los mensajes `tool` antiguos en vez de sustituir su contenido?
Ahorras unos tokens más por mensaje. ¿Qué rompes?

:::respuesta
Quedan `assistant` con `tool_calls` sin respuesta: el historial ya no cumple el contrato y el modelo no sabe si esa llamada ocurrió. Para borrar de verdad hay que quitar el par completo. Eso es podar: válido, pero el modelo pierde también la huella de qué consultó y ya no puede pedirlo otra vez a propósito.
:::
:::

:::explica ¿Qué pasa si insertas el resumen dentro del mensaje de sistema?
Parece ordenado: instrucciones y memoria en un solo lugar.

:::respuesta
El mensaje de sistema cambia en cada compactación, y con él el inicio del prefijo: se pierde la caché de todo lo que sigue. Además mezclas tus instrucciones con texto derivado de lo que escribió el usuario, que pasa a leerse con la autoridad del sistema. Como mensaje aparte, el prefijo sobrevive y cada cosa conserva su origen.
:::
:::

## Solución de referencia

Está en `labs/04-contexto/solution/`. Se comprueba con `pnpm test:solution 04-contexto` y se ejecuta con `pnpm lab 04 --solution`.

:::solucion Cuatro decisiones de diseño
- **Sin cambios, misma referencia.** `fitToBudget` y `compact` devuelven el array que recibieron cuando no hay nada que hacer: el loop solo agrega mensajes hasta superar el presupuesto.
- **El corte retrocede, no avanza.** Si cae en un resultado, se mueve hasta el `assistant` que lo pidió: mejor conservar de más que resumir la observación más reciente.
- **Se resume lo que queda después de limpiar.** Es barato, pero el resumidor ya no ve los resultados retirados. Si contenían hechos que el asistente no repitió en texto, conviene el orden inverso (extensión 1).
- **`prepareStep` reemplaza el contexto de trabajo.** Lo compactado sigue compactado en los pasos siguientes, y `transcript` conserva todo.
:::

## Extensiones

1. Resume a partir de los resultados originales y limpia después.
2. Devuelve en `FitResult` el consumo de la llamada de resumen y súmalo al del agente.
3. No cortes después del último mensaje del usuario: la pregunta vigente queda siempre literal.

:::proyecto
Mide con `measureContext` una conversación real de tu proyecto y fija el presupuesto: ventana del modelo, menos esquemas, menos la reserva para la respuesta. Decide dónde se guarda el registro y dónde el resumen. Si extiendes closy-bot, empieza por que `conversationMemory` llegue al modelo en `apps/api/src/llm/llm.service.ts`, con una prueba que afirme sobre los argumentos del proveedor.
:::

:::fuentes
- [Prompt caching](https://console.groq.com/docs/prompt-caching), [Supported models](https://console.groq.com/docs/models) y [Rate limits](https://console.groq.com/docs/rate-limits), documentación de Groq, consultada en noviembre de 2026.
- [Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents), Anthropic, 29 de septiembre de 2025.
:::
