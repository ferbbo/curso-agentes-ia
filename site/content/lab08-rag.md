---
resumen: Construyes un RAG completo sobre Postgres embebido, con búsqueda híbrida, citas, abstención y un eval de recuperación.
horas: 3.5
dificultad: difícil
prereqs: [m08]
entregable: Una tubería RAG sobre PGlite con pgvector que responde con citas, se abstiene sin evidencia y reporta recall@k y MRR sobre un conjunto dorado.
objetivos:
  - Implementar un troceador por encabezados y párrafos que conserva la procedencia de cada chunk.
  - Indexar vector y texto en la misma tabla y buscar con fusión RRF.
  - Diseñar la abstención en tres capas y validar las citas en código.
  - Medir la recuperación con recall@k y MRR sobre un conjunto dorado.
---

Mostrador responde hoy las preguntas de políticas con lo que el modelo «cree» saber. Al terminar, cada respuesta sale de un trozo concreto de las políticas de Café Altura, lo cita y, si no hay evidencia, lo dice. Y un número te avisa cuando un cambio empeora la búsqueda.

:::nota Este corpus no necesita RAG
Las cinco políticas suman unas 830 palabras: en producción irían enteras en el prompt. Aquí se indexan porque la mecánica es la misma con 5 documentos que con 5.000, y las pruebas corren en un par de segundos.
:::

## Antes de empezar

La base es [PGlite](https://github.com/electric-sql/pglite), un PostgreSQL compilado a WebAssembly que corre en memoria dentro del proceso de Node, con pgvector 0.8.7 (verificado en noviembre de 2026). El SQL que escribes es el mismo de un PostgreSQL real con `CREATE EXTENSION vector`. closy-bot ya corre sobre PostgreSQL: solo le faltaría la extensión.

En `labs/08-rag/src/` viene resuelto:

- `types.ts`: `Chunk`, `Hit` y el puerto `Embedder`.
- `embedder.ts`: `HashEmbedder`, determinista, para las pruebas, y `LocalE5Embedder`, el modelo real.
- `db.ts`: `openDb()` crea la tabla `chunks` con su `vector(384)`, su `tsvector` generado y los dos índices. Léelo primero.
- `golden.ts`: 24 preguntas con la sección que las responde y 4 sin respuesta en el corpus.

Tú escribes `chunker.ts`, `indexer.ts`, `search.ts`, `answer.ts` y `eval.ts`. Cada función trae su contrato en un comentario.

```bash
cd labs
pnpm test 08-rag            # tus hitos
pnpm test:solution 08-rag   # la referencia
```

Al empezar fallan las 24 pruebas con `TODO(hito N)`. Los hitos 3 a 5 usan el índice que construyen los dos primeros: avanza en orden.

:::hito Trocear por encabezados y párrafos
En `src/chunker.ts`, implementa `chunkDocument`: una sección por cada `##`, la intro como sección propia, grupos de párrafos cuando una sección supera `maxTokens` y la ruta de encabezados delante del texto en `contenido`. Pasan las cuatro pruebas `hito 1: …`, como `hito 1: una sección larga se parte por párrafos sin cortar ninguno`.

:::pista Concepto
Dos pasadas: líneas en secciones, luego párrafos en grupos. El id de sección (`envios#costo`) es lo que se cita y lo que usa el conjunto dorado: no depende del tamaño del chunk.
:::

:::pista Enfoque
Lleva una «sección actual» que cambia al ver `## `. Para agrupar, mide con `estimateTokens` el grupo abierto más el párrafo: si se pasa y el grupo no está vacío, abre otro.
:::
:::

:::hito Indexar vector y texto
En `src/indexer.ts`, implementa `indexChunks`: un lote de embeddings, una fila por chunk y una reindexación que no duplica ni deja huérfanos. Pasan las cuatro pruebas `hito 2: …`, como `hito 2: al reindexar un documento desaparecen los chunks que ya no existen`.

:::pista Concepto
La columna `tsv` se llena sola. Tu trabajo es el vector y la idempotencia: ingerir dos veces deja la tabla igual, y una sección eliminada del documento sale del índice.
:::

:::pista Enfoque
`INSERT … ON CONFLICT (id) DO UPDATE` dentro de `db.transaction`. El vector viaja como texto (`toVectorLiteral`) con un `::vector` en el SQL. Al final, borra los `id` de esos `doc_id` que no vinieron en el lote.
:::
:::

:::hito Búsqueda híbrida con RRF
En `src/search.ts`, implementa `searchVector`, `searchText`, `rrf` y `searchHybrid`. Pasan las seis pruebas `hito 3: …`, entre ellas `hito 3: sin tilde, la búsqueda de texto falla y la vectorial no`.

:::pista Concepto
Dos consultas sobre la misma tabla y una función pura que solo mira posiciones. La híbrida pide más candidatos de los que devuelve (20 por búsqueda) y recorta después de fusionar.
:::

:::pista Enfoque
Vectorial: `ORDER BY embedding <=> $1::vector`; la similitud es `1 - distancia`. Texto: el OR de la demostración del módulo, `@@` para filtrar y `ts_rank_cd` para ordenar. En `searchHybrid`, guarda los hits en un `Map` por id para recuperar chunk y `similitud` después de `rrf`.
:::
:::

:::hito Respuesta con citas y abstención
En `src/answer.ts`, implementa `buildMessages` y `answer`. Pasan las seis pruebas `hito 4: …`, como `hito 4: sin evidencia se abstiene sin llamar al modelo` y `hito 4: las citas inventadas se borran y una respuesta sin citas válidas no se entrega`.

:::pista Concepto
Hay tres momentos para abstenerse: antes de llamar (no hay evidencia), al leer la respuesta (el modelo dijo `SIN_RESPUESTA`) y al validar (no citó nada que exista). Solo el primero no depende del modelo.
:::

:::pista Enfoque
El modelo cita por número, `[1]`. Recorre la respuesta con una expresión regular sobre `[n]` y resuelve cada número contra el arreglo de fuentes que enviaste.
:::
:::

:::hito Eval de recuperación
En `src/eval.ts`, implementa `recallAtK`, `reciprocalRank` y `evaluate`. Pasan las cuatro pruebas `hito 5: …`; la última, `hito 5: tu búsqueda híbrida pasa el umbral en el conjunto dorado`, exige recall@3 de 0,85 y MRR de 0,8.

:::pista Concepto
El eval compara ids de sección, no texto, y no llama a ningún modelo. Dos chunks de una misma sección cuentan una vez.
:::

:::pista Enfoque
`evaluate` reduce cada lista de hits a ids de sección sin repetir, calcula las dos métricas por caso y promedia. El detalle por caso es lo que lees cuando el número baja.
:::
:::

## Pruébalo con el modelo real

```bash
pnpm lab 08                     # embeddings reales + Groq
pnpm lab 08 -- --hash           # sin descargar el modelo de embeddings
pnpm lab 08 -- "¿Puedo devolver café abierto?" --umbral 0.8
```

La primera ejecución descarga `Xenova/multilingual-e5-small` de huggingface.co y lo deja en caché. Verás tres bloques:

1. **Recuperación** con las tres búsquedas. Con `--hash` da recall@3 de 0,917 en las tres y MRR de 0,847 (vectorial), 0,875 (texto) y 0,896 (híbrida). Fallan dos preguntas que no comparten palabras con su sección: «¿Cómo rastreo mi paquete?» y «se me cayó el dripper y se rompió, ¿me lo cambian?». Compara con el modelo real.
2. **Mejor similitud** de las preguntas con y sin respuesta, para elegir `--umbral`. El 0,26 de las pruebas está calibrado para `HashEmbedder` y no sirve para otro modelo.
3. **Generación**: una pregunta con respuesta y otra sin ella, con fuentes y citas.

Son dos llamadas cortas a `openai/gpt-oss-20b`, muy por debajo del límite por minuto del plan gratuito. El script imprime el costo.

## Errores frecuentes y cómo diagnosticarlos

- **`expected 384 dimensions, not N`.** Hipótesis: indexaste con un embedder y abriste la base con la dimensión de otro. Compara `embedder.dimensions` con el argumento de `openDb`.
- **`searchText` devuelve `[]` con preguntas completas.** Hipótesis: sigues con AND. Ejecuta `SELECT plainto_tsquery('spanish', 'tu pregunta')::text` y busca los `&`.
- **El recall del hito 5 no llega al umbral.** Imprime los casos con `recall === 0` y qué recuperó cada búsqueda: casi siempre falta la ruta de encabezados en `contenido`.

## Criterios de aceptación

:::checklist
- `pnpm test 08-rag` en verde (24 pruebas) y `pnpm typecheck` sin errores
- Ninguna respuesta sale sin una cita válida
- Las preguntas sin evidencia no gastan una llamada al modelo
- Anotaste recall@3 y MRR de las tres búsquedas con `pnpm lab 08`
- Ningún secreto en el repositorio
:::

## Autoevaluación

:::rubrica
Corrección | Pasan los hitos 1 a 3 | Pasan las 24 pruebas | Comparaste recall@k con otro `maxTokens`
Robustez | Reindexar duplica o deja huérfanos | Ingesta idempotente y transaccional | Solo recalculas lo que cambió
Abstención y citas | Depende del modelo | Tres capas, la primera sin llamar al modelo | Umbral calibrado con el modelo real
Evaluación | Miras resultados a ojo | Recall@k y MRR sobre el conjunto dorado | Añadiste preguntas y explicas cada fallo
:::

## Explica tu código

:::explica ¿Qué pasa si subes `minSimilarity` a 0,5 con el embedder de pruebas?
:::respuesta
Se abstiene en muchas preguntas que sí tienen respuesta: con ese embedder, su mejor similitud va de 0,13 a 0,68. Un umbral alto cambia respuestas inventadas por abstenciones falsas. Por eso se calibra con datos (el conjunto dorado más las preguntas sin respuesta) y para cada modelo de embeddings.
:::
:::

:::explica ¿Qué pasa si el modelo cita `[2]` pero la afirmación está en la fuente 1?
:::respuesta
El código lo acepta: valida que la cita apunte a una fuente enviada, no que la fuente respalde la frase. Eso es fidelidad, la segunda capa de evaluación, y necesita un juez (módulo 11).
:::
:::

## Solución de referencia

En `labs/08-rag/solution/`. Se ejecuta con `pnpm test:solution 08-rag` y `pnpm lab 08 --solution`.

:::solucion Decisiones de diseño
- **El id estable es el de sección.** `envios#costo` no cambia con `maxTokens`; el chunk puede ser `envios#costo:2`. El conjunto dorado sobrevive a los experimentos de chunking.
- **La fusión va en TypeScript, no en SQL.** El [ejemplo de pgvector](https://github.com/pgvector/pgvector-python/blob/master/examples/hybrid_search/rrf.py) usa un `FULL OUTER JOIN`. Aquí `rrf` es una función pura que se prueba sin base de datos.
- **La abstención por similitud va antes del modelo.** Cuesta cero tokens, a cambio de un umbral que hay que calibrar: por eso es un parámetro y `answer` devuelve siempre las fuentes y el motivo.
:::

## Extensiones

- Añade una columna `comercio_id`, un `WHERE` obligatorio en las dos búsquedas y una prueba de que un comercio nunca recupera chunks de otro.
- Prueba `maxTokens` de 60 y de 400 y compara recall@3 y MRR.

:::proyecto
Toma el corpus real de tu proyecto (FAQ, políticas, fichas) y cuenta sus tokens: si cabe en contexto, no construyas esto. Si no cabe, antes de indexar nada escribe 30 preguntas como las haría un usuario, con la sección que las responde. Ese archivo es tu primer entregable.
:::
