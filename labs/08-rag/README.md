# Lab 8. RAG híbrido en Postgres

Trocear las políticas de Café Altura, indexarlas con vector y texto en un Postgres embebido (PGlite + pgvector), buscar con fusión RRF, responder con citas y abstención, y medir la recuperación con recall@k y MRR.

Página del curso: `site/content/lab08-rag.md`.

```bash
pnpm test 08-rag            # tus hitos
pnpm test:solution 08-rag   # la solución de referencia
pnpm lab 08                 # modelo de embeddings local + Groq (usa -- --hash si no puedes descargar el modelo)
```
