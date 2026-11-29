# Lab 2. Herramientas con contrato

Dos herramientas sobre la tienda definidas con Zod, tu propio `executeToolCall` (todo fallo vuelve al modelo como texto), un viaje de ida y vuelta modelo → herramienta → modelo sin loop y `extractIntent` con salida estructurada validada y un reintento.

Guía paso a paso: página «Lab 2. Herramientas con contrato» del curso (`site/content/lab02-tools.md`).

```bash
pnpm test 02-tools            # tus pruebas: rojas hasta que completes los TODO
pnpm lab 02                   # tu código contra Groq (necesita labs/.env)
pnpm test:solution 02-tools   # las mismas pruebas contra solution/
```
