# Lab 14. Trazas, reintentos e idempotencia

Instrumentas el modelo y las herramientas con OpenTelemetry, añades reintentos con backoff, idempotencia por clave, checkpoints con reanudación y detección de bucles.
Página del curso: `site/content/lab14-trazas.md` (publicada como `lab14-trazas.html`).

```bash
pnpm test 14-trazas            # tus hitos (empieza en rojo por los TODO)
pnpm test:solution 14-trazas   # la solución de referencia
pnpm lab 14 -- --caida         # contra Groq, con una caída simulada y reanudación
```
