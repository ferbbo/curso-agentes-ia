# Lab 7. Aprobaciones con pausa y reanudación

Un loop de agente en el que las acciones de riesgo (cancelar, reembolsar) no se ejecutan sin la decisión de una persona: el loop devuelve un estado `paused` que es JSON puro y `resume` continúa con aprobar, rechazar o editar.
Guía paso a paso: página «Lab 7. Aprobaciones con pausa y reanudación» del curso (`site/content/lab07-aprobaciones.md`).

```bash
pnpm test 07-aprobaciones            # tus hitos (src/)
pnpm test:solution 07-aprobaciones   # la solución de referencia (solution/)
pnpm lab 07                          # modelo real: corre hasta la pausa y la guarda en un archivo
pnpm lab 07 aprobar                  # otro proceso la reanuda (también: rechazar "motivo")
```
