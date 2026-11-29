---
resumen: Resuelves la atención de mensajes de Café Altura con cadena, router híbrido, votación en paralelo y evaluador-optimizador, y pruebas sus límites.
horas: 3
dificultad: moderada
prereqs: [m05]
entregable: Cuatro workflows con sus compuertas y topes, 27 pruebas en verde y una ejecución contra el modelo real.
objetivos:
  - Implementar una cadena cuya compuerta corta antes de la segunda llamada al modelo
  - Implementar un router híbrido con reglas, lista blanca y umbral de confianza
  - Lanzar llamadas en paralelo con `Promise.all` y agregar sus resultados en código
  - Implementar un bucle evaluador-optimizador con rúbrica y tope de revisiones
---

A Mostrador le llegan mensajes de clientes y ninguno necesita un agente. Vas a resolver el mismo problema cuatro veces, una por patrón, y las pruebas cuentan cuántas veces llamaste al modelo. Al terminar, `pnpm lab 05` ejecuta los cuatro contra el modelo real y muestra llamadas, tokens y costo.

## Antes de empezar

Viene resuelto en `labs/05-workflows/src/`:

- `shared.ts`: rutas, tabla de frases con pesos, umbrales, prompts, esquemas Zod y `askJson`, una llamada con salida estructurada que devuelve `null` si la respuesta no cumple el esquema y propaga los errores de red.
- `handlers.ts`: lo que ocurre después de enrutar. Lo usa `run.ts`.

Tú escribes el flujo de control en `chain.ts`, `router.ts`, `parallel.ts` y `evaluator.ts`. Lee `shared.ts` completo antes de empezar.

```bash
cd labs
pnpm test 05-workflows
```

El fallo inicial esperado: 27 pruebas en rojo, todas con un error `TODO(hito N)`. Los hitos son independientes.

:::hito Cadena con compuerta
En `src/chain.ts` implementa `answerOrderMessage`: extraer con `askJson`, compuerta en código y redactar. La compuerta corta en tres casos (extracción ilegible, mensaje sin número de pedido, pedido que no existe) y responde con el texto fijo de `STOP_REPLIES`.

Pasan a verde las cinco pruebas `hito 1: …`. En `hito 1: sin número de pedido la compuerta corta y no se redacta` el modelo simulado solo tiene una respuesta: una segunda llamada lanza un error.

:::pista Concepto
La segunda llamada debe existir en un solo camino del código. Cada condición de la compuerta es un `return` temprano con su motivo.
:::

:::pista Enfoque
`store.getOrder` lanza si el pedido no existe: ese `try/catch` es parte de la compuerta. Al redactor pásale el mensaje del cliente y `orderFacts(pedido)`, no el pedido entero.
:::
:::

:::hito Router híbrido
En `src/router.ts` implementa `scoreRoutes`, que suma los pesos de `KEYWORDS`, y `routeMessage`, que decide con reglas si hay mínimo y margen y, si no, consulta al clasificador y aplica la lista blanca y el umbral. Lo demás va a `humano` con su motivo.

Pasan las diez pruebas `hito 2: …`, entre ellas `hito 2: si las reglas están seguras no se llama al modelo`, que usa un modelo sin ninguna respuesta.

:::pista Concepto
El modelo propone y el código decide. La propuesta no vale si la llamada falla, la respuesta es ilegible, la ruta no está permitida o la confianza no alcanza. Cada caso tiene su `reason`.
:::

:::pista Enfoque
Ordena las rutas por puntaje y compara la primera con la segunda. `askJson` devuelve `null` ante una respuesta ilegible y lanza ante un error del cliente: son dos ramas distintas. Comprueba la lista blanca antes que el umbral.
:::
:::

:::hito Votación en paralelo
En `src/parallel.ts` implementa `tally`, que agrega los votos y exige mayoría sobre el total de votantes, y `voteRoute`, que pide un voto por cada prompt de `VOTER_SYSTEMS`, los tres a la vez.

Pasan las cinco pruebas `hito 3: …`. `hito 3: los tres votos se piden a la vez, uno por cada prompt` cuenta las llamadas en vuelo con una sonda: debe ver 3.

:::pista Concepto
Las tres promesas tienen que existir antes de esperar a ninguna. Un `for` con `await` dentro las ejecuta en serie.
:::

:::pista Enfoque
Escribe una función por voto que nunca lance y devuelva `Route | null`. Después, `Promise.all` sobre `VOTER_SYSTEMS.map(...)` y `tally`. Mayoría es más de la mitad de `votes.length`, contando los `null`.
:::
:::

:::hito Evaluador-optimizador
En `src/evaluator.ts` implementa `draftWithReview`: el generador redacta, el evaluador emite un veredicto con `askJson` y `EVALUATOR_SYSTEM`, y un rechazo vuelve al generador con el borrador anterior y los fallos, como máximo `maxRevisions` veces.

Pasan las siete pruebas `hito 4: …`. `hito 4: como máximo dos revisiones, aunque el evaluador nunca apruebe` le da al modelo exactamente seis respuestas.

:::pista Concepto
El bucle tiene tres salidas: aprobado, tope alcanzado y veredicto ilegible. Cuenta revisiones, no iteraciones: el primer borrador no es una revisión.
:::

:::pista Enfoque
Genera el primer borrador antes del bucle. Dentro: evaluar, guardar en `history`, decidir si se sale y, solo si no, pedir la corrección. El evaluador va en una petición propia, con el caso y el borrador.
:::
:::

## Pruébalo con el modelo real

```bash
pnpm lab 05                                   # los cuatro patrones
pnpm lab 05 router "¿Tienen garantía los molinos?"   # uno solo, con tu mensaje
```

Qué deberías ver:

- **Cadena.** El primer mensaje abre la compuerta y cuesta 2 llamadas; el segundo no trae número de pedido y cuesta 1.
- **Router.** Dos mensajes los deciden las reglas; el de los filtros a Leticia va al clasificador. La línea de puntajes muestra por qué.
- **Voto.** Tres votos y un tiempo total parecido al de una sola llamada.
- **Evaluador.** Cada borrador con su veredicto. El modelo rápido redacta y el capaz evalúa.

La ejecución completa hace menos de 20 llamadas con prompts cortos, y el script imprime el costo de cada patrón. Los tres votos salen a la vez: si el plan gratuito responde 429, espera un minuto y repite solo ese patrón.

## Errores frecuentes y cómo diagnosticarlos

- **`ScriptExhaustedError` en el hito 1.** Hipótesis: redactas aunque la compuerta haya cortado. Comprobación: un `console.log` antes de cada llamada.
- **`expected 1 to be 3` en el hito 3.** Hipótesis: hay un `await` dentro de un bucle. Comprobación: las promesas deben salir de un `map`.
- **La prueba del 429 del hito 2 lanza la excepción.** Hipótesis: el `try/catch` no envuelve a `askJson`. Comprobación: el error debe terminar en `reason: 'error_llm'`.
- **Una séptima llamada en el hito 4.** Hipótesis: pides la corrección antes de comprobar el tope. Comprobación: con `maxRevisions: 0` deben ser 2 llamadas.

## Criterios de aceptación

:::checklist
- `pnpm test 05-workflows` en verde: 27 pruebas
- `pnpm typecheck` sin errores en `05-workflows`
- Ninguna función supera su peor caso de llamadas: 2 la cadena, 1 el router, 3 la votación y 6 el evaluador
- `routeMessage` y `voteRoute` no lanzan cuando el modelo falla
- `pnpm lab 05` muestra los cuatro patrones con llamadas y costo
- Ningún secreto ni archivo `.env` en el repositorio
:::

## Autoevaluación

:::rubrica
Corrección | Pasan las pruebas de uno o dos hitos | Las 27 pruebas en verde | Además añadiste una prueba propia para un caso que faltaba
Robustez | Un fallo del modelo termina en excepción | Todo fallo termina en una salida segura | Cada salida segura lleva un motivo que podrías contar en producción
Legibilidad de trazas | No puedes decir cuántas llamadas hizo un mensaje | El resultado de cada función dice quién decidió y por qué | Con la salida de `pnpm lab 05` reconstruyes cada compuerta y cada veredicto
Diseño de prompts | Usaste los prompts dados sin probarlos en vivo | Probaste mensajes propios y anotaste dónde fallan | Cambiaste un prompt o un umbral y comparaste el efecto en varios mensajes
:::

## Explica tu código

:::explica ¿Qué pasa si quitas el margen?
Deja solo el mínimo de puntaje en las reglas del router. ¿Qué cambia para «Quiero una devolución, mi pedido llegó dañado», que puntúa `faq` 4 y `pedido` 3?

:::respuesta
Con margen, la diferencia de 1 punto manda el mensaje al clasificador. Sin margen, las reglas eligen `faq` con cero llamadas. Pierdes el detector de ambigüedad, y el costo aparece como mensajes mal enrutados, que no se ven sin casos etiquetados.
:::
:::

:::explica ¿Qué pasa si la mayoría se cuenta sobre los votos válidos?
Cambia `tally` para ignorar los `null`. ¿Qué decide con `['faq', null, null]`?

:::respuesta
Gana `faq` con un solo voto. Cuando dos llamadas fallan, un único clasificador decide: desaparece la redundancia justo cuando el sistema está degradado. Contar sobre el total hace que la duda termine en una persona.
:::
:::

## Solución de referencia

Está en `labs/05-workflows/solution/`. Ejecútala con `pnpm test:solution 05-workflows` y `pnpm lab 05 --solution`.

:::solucion Las decisiones que importan
- **Las compuertas devuelven un motivo, no un booleano.** `sin_pedido`, `fuera_de_lista` o `baja_confianza` son contadores listos para un tablero.
- **La lista blanca es un subconjunto de las rutas.** `cancelacion` existe, pero solo se entra por una regla explícita, y se comprueba antes que la confianza.
- **La duda nunca cuenta a favor.** Voto ilegible es abstención, mayoría sobre el total, veredicto ilegible es no aprobado.
:::

## Extensiones

- Antes del evaluador LLM, comprueba con código lo que se pueda (60 palabras o menos) y mide cuántas llamadas ahorras.
- Escribe 20 mensajes etiquetados con su ruta y compara la exactitud de las reglas solas con la del router híbrido. Es un adelanto del [módulo 11](m11-evals.md).

:::proyecto
Dibuja el workflow de tu proyecto para su caso más frecuente: rutas, camino seguro y compuertas, con el peor caso de llamadas por mensaje. Si partes de closy-bot, diseña sin tocar el código cómo cambiaría su *intent assist* con salida estructurada, confianza y una lista blanca completa.
:::
