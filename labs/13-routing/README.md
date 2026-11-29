# Lab 13. Router de modelos con presupuesto

Un `RoutingClient` que implementa `ChatClient` y decide qué modelo atiende cada petición: router previo por complejidad, cascada con verificador, respaldo ante errores transitorios y presupuesto por cliente con contabilidad de costo.
Guía paso a paso: página «Lab 13. Router de modelos con presupuesto» del curso (`site/content/lab13-routing.md`).

```bash
pnpm test 13-routing            # tus hitos (src/)
pnpm test:solution 13-routing   # la solución de referencia (solution/)
pnpm lab 13                     # cuatro consultas contra Groq: qué modelo atendió cada una y cuánto costó
pnpm lab 13 --solution          # lo mismo con la solución
```
