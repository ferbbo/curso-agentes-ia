# Lab 3. Tu propio runAgent

Escribes el loop de un agente desde cero: llamar al modelo, ejecutar sus `tool_calls`, devolver los resultados y repetir, con topes de pasos y de tokens, cancelación y trazas.
Guía paso a paso: página «Lab 3. Tu propio runAgent» del curso (`site/content/lab03-loop.md`).

- `pnpm test 03-loop` ejecuta las pruebas contra tu código de `src/` (sin red ni clave de API).
- `pnpm test:solution 03-loop` las ejecuta contra la solución de referencia de `solution/`.
- `pnpm lab 03` corre tu loop contra el modelo real de Groq (`--solution` usa la referencia).
