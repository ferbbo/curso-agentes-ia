# Lab 10. El mismo agente con AI SDK y un servidor MCP

Reescribes Mostrador con Vercel AI SDK 7, expones las herramientas de la tienda en un servidor MCP,
las consumes desde un cliente MCP como herramientas del kit y compruebas que los tres caminos dejan el mismo estado final.

Página del curso: `site/content/lab10-ai-sdk-y-mcp.md`.

```bash
pnpm test 10-ai-sdk-y-mcp            # tus pruebas (fallan por los TODO hasta que completes los hitos)
pnpm test:solution 10-ai-sdk-y-mcp   # la solución de referencia
pnpm lab 10                          # contra Groq, con tu código (necesita GROQ_API_KEY en labs/.env)
pnpm lab 10 --solution               # contra Groq, con la solución
```
