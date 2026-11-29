---
resumen: Cuándo hace falta RAG, cómo se arma una recuperación híbrida en PostgreSQL con pgvector y cómo se evalúa antes de tocar el prompt.
horas: 2
dificultad: moderada
prereqs: [m02, m04]
objetivos:
  - Decidir si un corpus necesita RAG o cabe entero en el contexto.
  - Elegir una estrategia de chunking y justificarla con evidencia y con una métrica propia.
  - Explicar por qué la búsqueda híbrida con RRF recupera lo que la vectorial y la de texto pierden por separado.
  - Evaluar un RAG en dos capas, recuperación con recall@k y MRR, y generación con citas y abstención.
---

:::reto Te piden «un RAG con base vectorial»
Mostrador tiene que responder preguntas sobre las políticas de Café Altura. Son cinco documentos Markdown que suman unas 830 palabras. Producto pide «montar un RAG con una base vectorial».

1. ¿Qué construirías esta semana?
2. ¿Qué cambia si el mes entrante llegan 4.000 páginas de manuales de proveedores?
3. ¿Y si cada comercio de la plataforma tuviera sus propias políticas?

:::respuesta
1. Nada de RAG. 830 palabras son poco más de mil tokens: van enteras en el system prompt, como prefijo estable (módulo 4). No hay recuperación que pueda fallar.
2. Ahí el corpus ya no cabe, o cada pregunta pagaría cientos de miles de tokens. Toca recuperar: búsqueda híbrida en el PostgreSQL que ya tienes, medida con un conjunto de preguntas antes de añadir más piezas.
3. El comercio pasa a ser una columna de la tabla y un `WHERE` obligatorio que pone tu servidor. Nunca una instrucción en el prompt.

La pregunta de diseño no es «qué base vectorial», sino «qué es lo más simple que hace llegar el texto correcto al modelo».
:::
:::

## Calentamiento

:::quiz Repaso de módulos anteriores
P: Tu agente lleva 30 turnos y el contexto va por el 80 % de la ventana. ¿Qué recortas primero?
- [x] Los resultados antiguos de herramientas que ya se usaron. :: Es la compactación más segura: casi nunca se vuelven a necesitar (módulo 4).
- [ ] El system prompt, que es lo más largo. :: Es el prefijo estable: tocarlo rompe la caché de prompt.
- [ ] Los mensajes `tool` más recientes. :: Son los que el paso actual necesita, y borrarlos deja huérfano un `tool_call`.

P: `crear_reembolso` recibe un monto de 350.000 pesos. ¿Qué debe hacer el loop del módulo 7?
- [ ] Ejecutarla y avisar después al equipo. :: Es irreversible y supera el umbral: el aviso llega tarde.
- [x] Devolver un estado `paused` serializable y esperar la decisión de una persona. :: La política por monto vive en código y el estado, al ser JSON, sobrevive a un reinicio.
- [ ] Pedirle al modelo que confirme que está seguro. :: Quien propuso la acción no puede ser quien la aprueba.

P: `consultar_pedido` lanza «No existe el pedido 9999». ¿Qué recibe el modelo en el siguiente turno?
- [ ] Nada: el loop termina con una excepción. :: Un error de herramienta es una observación más; el modelo puede corregir.
- [ ] Un mensaje `user` que explica el fallo. :: El resultado viaja en un mensaje `tool` con su `tool_call_id`.
- [x] Un mensaje `tool` con el error redactado para que pueda corregirse. :: Es el contrato del módulo 2: errores como texto accionable.
:::

## La escalera: empieza por no hacer RAG

RAG (*retrieval-augmented generation*) son dos pasos: recuperar los trozos de tus documentos que parecen relevantes y pasárselos al modelo para que responda con ellos. El primero es un problema de búsqueda; el segundo, ingeniería de contexto.

Cada pieza que añades puede fallar y hay que evaluarla. Piénsalo como una escalera: se sube un peldaño solo cuando una medición lo pide.

```mermaid
flowchart TD
  A["¿El corpus cabe en el contexto?"] -->|Sí| B["Contexto completo con caché"]
  A -->|No| C["Búsqueda híbrida: vector + texto"]
  C -->|"El eval pide más"| D["Reranker sobre los candidatos"]
  D -->|"El eval pide más"| E["Contexto por chunk"]
  E --> F["Búsqueda como herramienta: módulo 9"]
```

- **Contexto completo.** Según Anthropic, una base de conocimiento de menos de unos 200.000 tokens (cerca de 500 páginas) puede ir entera en el prompt. El límite no es solo la ventana: Chroma midió en 18 modelos que el rendimiento cae al crecer la entrada (el *context rot* del módulo 4), y esos tokens se pagan en cada pregunta.
- **Búsqueda híbrida.** Una búsqueda por significado y otra por palabras, fusionadas. Es el punto de partida y el tema de este módulo.
- **Reranker.** Un modelo pequeño reordena los candidatos leyendo la pregunta junto a cada trozo. En el experimento de Anthropic, recuperar 150 y reordenar a 20 bajó la tasa de fallo de 2,9 % a 1,9 %.
- **Contexto por chunk.** Anteponer a cada trozo una frase que lo sitúa en su documento antes de indexarlo. En ese experimento redujo los fallos un 35 %.
- **Búsqueda como herramienta.** El agente decide cuándo buscar y reformula: módulo 9.

GraphRAG y la recuperación multimodal son especializaciones para problemas concretos, no el punto de partida.

:::quiz
P: Un asistente interno responde sobre un reglamento de 60 páginas que cambia dos veces al año. ¿Por dónde empiezas?
- [x] Reglamento completo en el prompt, como prefijo estable. :: Cabe de sobra, cambia poco y no hay recuperación que pueda fallar.
- [ ] Búsqueda vectorial con un índice HNSW. :: Añade ingesta, embeddings y un eval para un corpus que cabe en contexto.
- [ ] Búsqueda híbrida con reranker. :: Dos peldaños de más; ninguna medición lo justifica.
:::

## Ingesta: trocear siguiendo la estructura

No se indexan documentos, se indexan *chunks*: trozos lo bastante pequeños para que la búsqueda sea precisa y lo bastante completos para entenderse solos. Trocear mal no se arregla después: un estudio de 2026 con 36 métodos midió casi el doble de nDCG@5 al agrupar párrafos (0,459) que al cortar a tamaño fijo por caracteres (menos de 0,244).

La evidencia apunta a lo simple:

- **Trozos pequeños y sin solapamiento.** En la evaluación de Chroma, un troceador recursivo de 200 tokens sin solapamiento logró 88,1 de recall y 6,9 de IoU (cuánto de lo recuperado es útil). Con 800 tokens y 400 de solapamiento, 85,4 y 1,5.
- **El chunking semántico no paga su costo.** Un estudio que lo comparó en tres tareas concluye que el cómputo adicional no trae ganancias consistentes.
- **Sigue la estructura del documento.** Encabezados y párrafos en Markdown, funciones en código. Nunca cortes un párrafo.

La regla práctica: un chunk por sección y, si la sección es larga, grupos de párrafos de 200 a 400 tokens. Cada chunk guarda su procedencia en columnas reales: documento, sección, posición y, si hay varios comercios, el comercio. Esas columnas permiten citar, filtrar, reindexar y borrar.

:::predice Un chunk fuera de su documento
La búsqueda devuelve este chunk, tal cual, para la pregunta «¿desde cuándo cuenta la garantía del molino?»:

```text
El plazo cuenta desde la fecha de entrega del pedido.
```

¿Qué problema tiene, para el buscador y para el modelo?

:::respuesta
No dice de qué plazo habla. El buscador no tiene la palabra «garantía» para encontrarlo, y la misma frase podría ser de devoluciones.

El arreglo barato: que el chunk lleve su ruta de encabezados, `Garantía > Plazos`, delante del texto. Es la versión estructural del «contexto por chunk»; la de Anthropic le pide a un LLM entre 50 y 100 tokens de contexto por trozo.
:::
:::

## Dos índices sobre la misma tabla

Un **embedding** convierte un texto en un vector, de modo que textos de significado parecido quedan cerca. Buscar es calcular el vector de la pregunta y pedir sus vecinos. Groq no ofrece embeddings: el curso usa un modelo local, `Xenova/multilingual-e5-small`, de 384 dimensiones, que espera el prefijo `query: ` en la consulta y `passage: ` en el documento.

La búsqueda vectorial y la de palabras fallan en cosas distintas. La vectorial pierde identificadores exactos: un SKU, «PSE», un número de guía. La de palabras pierde paráfrasis: «rastrear mi paquete» no comparte palabras con «seguimiento de la guía». Por eso se ejecutan las dos.

En PostgreSQL caben ambas en una tabla:

```sql
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE chunks (
  id         text PRIMARY KEY,
  doc_id     text NOT NULL,
  seccion_id text NOT NULL,
  contenido  text NOT NULL,
  embedding  vector(384) NOT NULL,
  tsv        tsvector GENERATED ALWAYS AS (to_tsvector('spanish', contenido)) STORED
);
CREATE INDEX ON chunks USING gin (tsv);
CREATE INDEX ON chunks USING hnsw (embedding vector_cosine_ops);
```

Tres detalles de ese esquema importan:

- **La dimensión es parte del tipo.** Cambiar de modelo obliga a recalcular todos los vectores: guarda siempre el texto fuente.
- **Sin índice, pgvector hace búsqueda exacta**, con recall perfecto. HNSW es aproximado: cambia recall por velocidad.
- **Con un índice aproximado, el `WHERE` se aplica después de recorrerlo.** Si filtras por comercio puedes recibir menos filas de las pedidas. Desde pgvector 0.8.0, los *iterative scans* siguen buscando hasta completar el filtro.

Recuperación, permisos, ingesta y borrado en la misma base y bajo las mismas transacciones: esa es la razón para empezar en Postgres. Una base vectorial dedicada se justifica con una escala o un filtrado que hayas medido.

:::quiz
P: Un cliente escribe «garantia del molino», sin tilde. `to_tsvector('spanish', …)` reduce «garantía» a `garant` y «garantia» a `garanti`. ¿Qué pasa en cada búsqueda?
- [ ] Las dos fallan: sin tilde es otra palabra. :: La de texto falla, pero un embedding no compara cadenas.
- [x] La de texto no casa ese término; la vectorial no depende de la coincidencia exacta. :: Es el caso que justifica tener las dos. Además conviene normalizar las tildes al indexar.
- [ ] Las dos aciertan: el stemmer en español ignora las tildes. :: No siempre: pruébalo con `SELECT to_tsvector('spanish', 'garantía garantia')`.
:::

## Fusionar sin comparar puntajes

Tienes dos listas ordenadas con escalas incomparables: un coseno de 0,7 y un BM25 de 12,4 no se suman. **Reciprocal Rank Fusion** (Cormack, Clarke y Büttcher, 2009) ignora los puntajes y usa solo la posición.

```text
puntaje(d) = suma, en cada lista donde aparece d, de 1 / (k + posición de d)
```

La posición empieza en 1 y `k` suaviza la ventaja de los primeros puestos; el ejemplo de pgvector usa 60. Un chunk tercero en ambas listas le gana a uno primero en una sola.

:::predice Fusiona a mano
La búsqueda vectorial devuelve, en orden, `A, B, C`. La de texto devuelve `C, A, D`. Con `k = 60`, ¿en qué orden quedan los cuatro?

:::respuesta
`A, C, B, D`.

- A: 1/61 + 1/62 ≈ 0,0325
- C: 1/63 + 1/61 ≈ 0,0323
- B: 1/62 ≈ 0,0161
- D: 1/63 ≈ 0,0159

A y C salen en las dos listas. D no se pierde aunque solo lo vio una búsqueda.
:::
:::

## Evaluar en dos capas

Un RAG falla de dos maneras que se miden por separado. El consejo de Hamel Husain: primero depura la recuperación con métricas de búsqueda; después, la generación.

**Capa 1, recuperación.** Un *conjunto dorado* de preguntas con los chunks que las responden, y dos métricas:

- **recall@k**: fracción de los chunks esperados que aparece entre los `k` primeros.
- **MRR** (*mean reciprocal rank*): promedio de 1 dividido por la posición del primer acierto.

No llaman a ningún modelo: son deterministas y corren en CI. Escribe las preguntas antes de mirar qué devuelve tu buscador, como las escribiría un cliente, e incluye las que hoy fallan.

**Capa 2, generación.** Con el chunk correcto en el contexto: ¿la respuesta dice solo lo que dicen las fuentes?, ¿cada cita apunta a una fuente enviada?, ¿se abstiene cuando el corpus no tiene la respuesta? La abstención se diseña en código (sin evidencia no se llama al modelo) y se mide con preguntas sin respuesta puestas a propósito. Los jueces LLM llegan en el módulo 11.

Y un límite: los hechos que cambian (precio, existencias, estado de un pedido) no se responden con RAG, sino con una herramienta contra la fuente de verdad. Un embedding no sabe que el dato cambió.

:::aviso Lo recuperado es entrada no confiable
Un chunk es texto de terceros que llega al modelo por un camino autorizado. OWASP lo cataloga como riesgo (LLM08) con este ejemplo: una hoja de vida con texto oculto que ordena recomendar al candidato. Delimita las fuentes, declara que son datos y no des al mismo agente herramientas de riesgo sin aprobación (módulo 12).
:::

:::quiz
P: El eval da recall@5 de 0,62, y aun así ajustas el prompt de generación durante dos días. ¿Qué error cometiste?
- [x] Optimizar la capa 2 cuando falla la capa 1. :: En 4 de cada 10 preguntas el chunk correcto no llega; ningún prompt lo hace aparecer.
- [ ] Ninguno: el prompt es lo que más influye. :: Solo sobre lo que ya está en el contexto.
- [ ] Usar recall en vez de precisión. :: La precisión importa para el costo, pero aquí el problema es que falta la evidencia.
:::

## Demostración

El detalle que más resultados cuesta en la búsqueda de texto de Postgres, con las políticas de Café Altura.

```ts
import { PGlite } from '@electric-sql/pglite';
import { cargarPoliticas } from '@kit/fixtures/politicas';

const db = new PGlite();
await db.exec(`CREATE TABLE politicas (
  id text PRIMARY KEY,
  texto text NOT NULL,
  tsv tsvector GENERATED ALWAYS AS (to_tsvector('spanish', texto)) STORED
)`);
for (const d of cargarPoliticas()) {
  await db.query('INSERT INTO politicas (id, texto) VALUES ($1, $2)', [d.id, d.texto]);
}

const buscar = async (tsquery: string) =>
  (await db.query(
    `SELECT id, round(ts_rank_cd(tsv, q)::numeric, 2) AS rango
       FROM politicas, ${tsquery} AS q
      WHERE tsv @@ q ORDER BY rango DESC`,
    ['¿Cuánto vale el envío a Bogotá?'],
  )).rows;

console.log(await buscar(`plainto_tsquery('spanish', $1)`));
```

:::predice ¿Cuántas filas devuelve?
El documento `envios` dice: «El envío cuesta 9.000 pesos en Medellín y área metropolitana y 14.000 pesos en el resto del país». ¿Qué imprime la última línea?

:::respuesta
Imprime `[]`. `plainto_tsquery` convierte la pregunta en `'cuant' & 'val' & 'envi' & 'bogot'`: exige **todas** las raíces, y la política dice «cuesta», no «vale».

Con los mismos términos unidos por OR, y el rango para ordenar:

```ts
console.log(await buscar(`to_tsquery('spanish', replace(plainto_tsquery('spanish', $1)::text, '&', '|'))`));
// [ { id: 'envios', rango: '0.50' }, { id: 'devoluciones', rango: '0.20' }, { id: 'pagos', rango: '0.10' } ]
```

AND sirve cuando la gente escribe dos palabras clave. Para preguntas completas, OR con ranking.
:::
:::

## En closy-bot

:::closy Dos búsquedas de palabras y ningún RAG
closy-bot no hace RAG: ningún resultado de búsqueda llega a un prompt. Tiene dos búsquedas léxicas que alimentan plantillas:

- **Catálogo**, en `apps/api/src/persistence/repositories/product.repository.ts`: `to_tsvector('simple', search_text) @@ plainto_tsquery('simple', $query)`, ordenado por `ts_rank`, con índice GIN. La configuración `simple` no aplica stemming y `plainto_tsquery` une con AND, como en la demostración. Sin resultados, cae a `ILIKE %query%`.
- **Preguntas frecuentes**, en `apps/api/src/orchestrator/flows/faq.flow.ts`: cuenta palabras clave de cada FAQ presentes en el mensaje. Su comentario lo resume: «no LLM, no embeddings».

Mientras tanto, el system prompt ordena usar solo la información del contexto, y el contexto no trae catálogo, políticas ni FAQ. Ante «¿tienen envío a Cali?», el modelo solo puede evadir o inventar.
:::

:::closy Dónde aterriza
La especificación ya lo prevé: «RAG: Postgres + pgvector (fase 1)» (`docs/mvp-core-v1.md`). El cambio toca `prisma/schema.prisma` (extensión `vector` y una tabla de chunks de FAQ y políticas), una migración SQL y la búsqueda híbrida en `product.repository.ts` y `faq.flow.ts`. El `merchantId`, que ya viaja explícito a cada servicio, pasa a ser columna de esa tabla y filtro de la consulta. En Prisma ORM 7 y anteriores la columna se declara `Unsupported("vector")` y las consultas van en SQL crudo: lo mismo que escribes en el laboratorio.
:::

## Errores frecuentes

- **Funciona en tus pruebas y falla con clientes.** Probaste con preguntas que copian las palabras del documento. Los clientes parafrasean y escriben sin tildes: el conjunto dorado tiene que parecerse a ellos.
- **La búsqueda de texto casi nunca devuelve nada.** Une los términos con AND, o usa la configuración `simple` con texto en español.
- **Tras cambiar de modelo de embeddings, los resultados parecen al azar.** Hay vectores de dos modelos en la misma columna, o faltan los prefijos `query: ` y `passage: `.
- **El asistente cita una política que ya cambió.** Se reindexó el documento, pero los chunks de las secciones eliminadas siguen en la tabla. Reindexar incluye borrar.

## Cierre

:::quiz
P: Tu corpus son 300 fichas técnicas llenas de códigos de referencia como `MOL-ELE-02`. Los clientes preguntan por esos códigos. ¿Qué búsqueda es imprescindible?
- [ ] La vectorial: entiende el significado. :: La vectorial es la que pierde identificadores exactos.
- [x] La de texto, fusionada con la vectorial. :: Los códigos se encuentran por coincidencia exacta; lo descriptivo, por significado.
- [ ] Ninguna: un reranker basta. :: Un reranker solo reordena candidatos que ya llegaron.

P: Vas a trocear 4.000 páginas de manuales. ¿Qué haces primero?
- [x] Trocear por secciones y párrafos, escribir un conjunto dorado y medir recall@k con dos o tres tamaños. :: La evidencia favorece lo estructural, pero el tamaño depende del corpus: se mide.
- [ ] Chunking semántico con un LLM, que es el de mayor recall publicado. :: Su ventaja es inconsistente frente al costo y no está medida en tu corpus.
- [ ] Trozos de 800 tokens con 400 de solapamiento. :: De las peores configuraciones en la evaluación de Chroma.

P: En RRF con `k = 60`, un chunk es primero en la lista vectorial y no aparece en la de texto. Otro es cuarto en ambas. ¿Cuál queda arriba?
- [ ] El primero: ganó una de las búsquedas. :: 1/61 ≈ 0,0164, menos que la suma del otro.
- [x] El cuarto en ambas. :: 2/64 ≈ 0,0313. RRF premia el acuerdo entre búsquedas.
- [ ] Empatan. :: Solo empatarían con puntajes iguales, y no lo son.

P: La mejor similitud para «¿tienen tienda en Cartagena?» es baja y ningún chunk habla de tiendas físicas. ¿Cuál es el comportamiento correcto?
- [ ] Pasarle al modelo los cinco chunks menos malos. :: Le das material para una respuesta plausible y falsa.
- [x] Abstenerse en código, sin llamar al modelo, y ofrecer pasar con una persona. :: Sin evidencia no hay nada que generar: es la única abstención que no depende del modelo.
- [ ] Dejar que responda con su conocimiento general. :: El modelo no sabe nada de Café Altura.
:::

:::explica ¿Por qué no basta con la búsqueda vectorial?
Explícaselo a alguien del equipo que quiere «simplificar» quitando la columna `tsv`.

:::respuesta
Porque falla distinto que la de texto. La vectorial acerca significados, pero pierde lo que no tiene significado: códigos, siglas, números de guía. La de texto encuentra esos términos y pierde las paráfrasis. Fusionarlas con RRF cuesta una consulta más sobre la misma tabla. La decisión se toma con el eval: mide recall@k y MRR con cada búsqueda y con la híbrida, y quita la columna solo si los números no cambian.
:::
:::

:::tarjetas
P: ¿Cuándo no hace falta RAG?
R: Cuando el corpus cabe holgado en el contexto (Anthropic da como referencia unos 200.000 tokens): va entero en el prompt.

P: ¿Qué falla en la búsqueda vectorial y qué falla en la de texto?
R: La vectorial pierde identificadores exactos (códigos, siglas); la de texto pierde paráfrasis. Por eso se combinan.

P: ¿Qué calcula Reciprocal Rank Fusion?
R: Para cada resultado, la suma de 1 / (k + posición) en cada lista donde aparece. Solo usa posiciones, así que fusiona escalas incomparables.

P: ¿Qué estrategia de chunking es el punto de partida?
R: Por estructura (secciones y párrafos), de 200 a 400 tokens, sin solapamiento, con la ruta de encabezados dentro del texto y la procedencia en columnas.

P: ¿Qué miden recall@k y MRR?
R: recall@k, la fracción de chunks esperados entre los k primeros. MRR, el promedio de 1 / posición del primer acierto. Es la primera capa del eval; la generación va después.

P: ¿Por qué un hecho que cambia no debe responderse con RAG?
R: El embedding no sabe que el dato cambió. Precio, existencias y estado de un pedido se consultan con una herramienta contra la fuente de verdad.
:::

## Siguiente paso

Construye la tubería completa sobre Postgres embebido en [el laboratorio 8](lab08-rag.md).

:::fuentes
- [Introducing Contextual Retrieval](https://www.anthropic.com/news/contextual-retrieval), Anthropic, septiembre de 2024.
- [Context Rot](https://research.trychroma.com/context-rot), Chroma.
- [Evaluating Chunking Strategies for Retrieval](https://research.trychroma.com/evaluating-chunking), Chroma.
- [Is Semantic Chunking Worth the Computational Cost?](https://arxiv.org/abs/2410.13070), arXiv 2410.13070, octubre de 2024.
- [Estudio de 36 estrategias de chunking en 6 dominios](https://arxiv.org/abs/2603.06976), arXiv 2603.06976, marzo de 2026.
- [Hybrid Search](https://qdrant.tech/documentation/search-tuning/hybrid-search/), documentación de Qdrant.
- [pgvector, README](https://github.com/pgvector/pgvector/blob/master/README.md). Versión 0.8.7, verificada en noviembre de 2026.
- [Ejemplo de Reciprocal Rank Fusion de pgvector](https://github.com/pgvector/pgvector-python/blob/master/examples/hybrid_search/rrf.py).
- [intfloat/multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small), Hugging Face.
- [Supported models](https://console.groq.com/docs/models), Groq. Sin modelos de embeddings, verificado en noviembre de 2026.
- [LLM Evals: Everything You Need to Know](https://hamel.dev/blog/posts/evals-faq/), Hamel Husain.
- [Best embedding models](https://getaight.ai/blog/best-embedding-models/), Aight, noviembre de 2026.
- [LLM08:2025 Vector and Embedding Weaknesses](https://genai.owasp.org/llmrisk/llm082025-vector-and-embedding-weaknesses/), OWASP.
- [Postgres extensions](https://www.prisma.io/docs/postgres/database/postgres-extensions), documentación de Prisma.
- Análisis de closy-bot (`ferbbo/closy-bot`, commit `52004f4`), secciones 6.5 y 9.
:::
