# Lab 15. Webhook, cola y worker

Un servicio Hono que recibe webhooks firmados, responde 200 de inmediato, deduplica, procesa una conversación a la vez y entrega las respuestas por un outbox con reintentos.
Página del curso: `site/content/lab15-despliegue.md` (publicada como `lab15-despliegue.html`).

```bash
pnpm test 15-despliegue            # tus hitos (empieza en rojo por los TODO)
pnpm test:solution 15-despliegue   # la solución de referencia
pnpm lab 15                        # el servicio completo contra Groq, en un solo proceso
```
