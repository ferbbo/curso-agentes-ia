# Lab 11. Suite de evals en CI

Un arnés de evals para Mostrador: casos en JSONL, k repeticiones por caso, evaluadores de estado final, hechos y trayectoria, un juez LLM validado contra etiquetas humanas, y un informe con `pass^k` y código de salida.

Página del curso: `site/content/lab11-evals.md` (Lab 11 en el sitio).

```bash
pnpm test 11-evals            # tus pruebas (fallan por los TODO hasta que completes los hitos)
pnpm test:solution 11-evals   # las mismas pruebas contra la solución de referencia
pnpm lab 11                   # la suite contra Groq (necesita GROQ_API_KEY en labs/.env)
```
