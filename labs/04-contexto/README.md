# Lab 4. Presupuesto de tokens y compactación

Escribes `fitToBudget`: mide el contexto, retira resultados antiguos de herramientas y, si no alcanza, resume los turnos viejos con el modelo sin romper pares `tool_call`/`tool` ni tocar el mensaje de sistema.
Guía paso a paso: página «Lab 4. Presupuesto de tokens y compactación» del curso (`site/content/lab04-contexto.md`).

- `pnpm test 04-contexto` ejecuta las pruebas contra tu código de `src/` (sin red ni clave de API).
- `pnpm test:solution 04-contexto` las ejecuta contra la solución de referencia de `solution/`.
- `pnpm lab 04` corre una conversación de cuatro turnos contra el modelo real de Groq (`--solution` usa la referencia).
