# Lab 12. Ataca y defiende tu agente

Un Mostrador vulnerable que lee reseñas con inyecciones de prompt indirectas. Primero escribes los ataques que lo demuestran; después, las defensas: seguimiento de contenido no confiable, autorización dentro de la herramienta y guardas de entrada y de salida.

Página del curso: `site/content/lab12-guardas.md` (Lab 12 en el sitio). Todo ocurre contra datos inventados de este repositorio.

```bash
pnpm test 12-guardas            # tus pruebas (fallan por los TODO hasta que completes los hitos)
pnpm test:solution 12-guardas   # las mismas pruebas contra la solución de referencia
pnpm lab 12                     # un ataque contra el modelo real, sin capas y con todas (necesita GROQ_API_KEY)
```
