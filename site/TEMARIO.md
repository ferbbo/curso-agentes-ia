# Temario detallado

Qué cubre cada módulo y cada laboratorio, para que las páginas no se pisen y los calentamientos sepan qué se vio antes. La lista de archivos está en `curso.json`; las reglas de escritura, en `AUTORIA.md`.

## Hechos comunes a todo el curso

- **Lenguaje:** TypeScript sobre Node 22, pnpm, Vitest. Sin frameworks de agentes hasta el módulo 10.
- **Proveedor:** GroqCloud (Groq con q). Modelo rápido `openai/gpt-oss-20b`, modelo capaz `openai/gpt-oss-120b`. Detalles, límites y trampas en la nota de investigación `groq_api.md`. Los que más afectan a los laboratorios:
  - Los modelos GPT-OSS no hacen llamadas a herramientas en paralelo; el loop igual debe soportar varios `tool_calls` por turno (otros modelos sí lo hacen).
  - Una llamada a herramienta mal generada devuelve HTTP 400 con `failed_generation`.
  - `response_format: json_schema` no se combina con `tools` ni con streaming; el modo estricto exige todos los campos como requeridos (usa `.nullable()`).
  - Groq no ofrece embeddings: los laboratorios de RAG usan `@huggingface/transformers` con `Xenova/multilingual-e5-small` (384 dimensiones, prefijos `query: ` y `passage: `) en vivo, y un embedder determinista en las pruebas.
  - El plan gratuito limita a unos 8.000 tokens por minuto por modelo: los `run.ts` usan prompts cortos y pocas vueltas.
  - `llama-3.1-70b-versatile`, el modelo que closy-bot tiene por defecto, está retirado.
- **Proyecto incremental:** «Mostrador», el asistente de la tienda ficticia Café Altura (café de especialidad y equipos, Colombia). Datos en `labs/kit/fixtures/`: 14 productos, 6 pedidos, 3 clientes, 5 documentos de políticas. Fecha fija `HOY = 2026-12-01`. Reglas de negocio que dan juego: un pedido solo se cancela antes del despacho; el reembolso solo aplica a pedidos entregados; los reembolsos de más de 200.000 pesos los aprueba una persona.
- **Caso de estudio transversal:** closy-bot (`ferbbo/closy-bot`), bot de comercio conversacional por WhatsApp en NestJS + Prisma + PostgreSQL. Es un workflow de routing con flujos deterministas, no un agente. Cada módulo de teoría conecta su tema con él en `:::closy`, usando solo hechos del análisis `closy_bot_analisis.md`.
- **Código de actores:** modelo, herramienta (llamada), resultado, humano, código. Las trazas (`:::traza`) usan siempre esos nombres.
- **Las cuatro arquitecturas más usadas** según la investigación: (1) workflows deterministas con pasos de LLM (cadena y router), (2) agente único con loop de herramientas y autonomía acotada, (3) orquestador con subagentes de contexto aislado para trabajo de lectura, (4) generador con evaluador o verificador. Todas con humano en el circuito y observabilidad.

## Módulo 0. Preparación y forma de trabajo

Instalación, clave de Groq, cómo se usan las páginas, las pruebas y el repaso. Sin laboratorio.

## Parte 1. Fundamentos sin framework

### Módulo 1. Qué es un agente y cuándo no usarlo
- Anatomía: modelo, instrucciones, herramientas, loop, estado, contexto, guardas, condición de parada. El «LLM aumentado».
- Workflow frente a agente (Anthropic, «Building effective agents»): quién decide el camino. Espectro de autonomía.
- Cuándo no usar un agente: costo, latencia, error compuesto por pasos. Empezar por lo más simple que funcione.
- Mapa de las cuatro arquitecturas más usadas (solo vista general; se desarrollan en la parte 2). Aquí va `:::widget selector-patron`.
- La API de chat: mensajes y roles, que la API no guarda estado, tokens y `usage`, temperatura, streaming.
- **Lab 1 (`01-primer-contacto`):** una llamada con system prompt; una clase `Conversation` que mantiene el historial y demuestra que la API no recuerda; cálculo de costo a partir de `usage` y la tabla de precios; ejecución real con Groq.

### Módulo 2. Herramientas y salidas estructuradas
- El contrato de tool calling: esquema que ve el modelo, `tool_calls` que devuelve, mensaje `tool` que le respondes. El modelo pide; tu código ejecuta.
- Diseño de herramientas: nombre y descripción como prompt, pocas herramientas de alto nivel, resultados cortos, errores accionables que el modelo pueda corregir.
- Salidas estructuradas: `json_schema` estricto frente a modo JSON; Zod como única fuente de verdad; validar siempre y reparar con un reintento.
- `tool_choice`. Idempotencia como idea (se desarrolla en el 14). MCP solo mencionado (va en el 10).
- **Lab 2 (`02-tools`):** escribir `executeToolCall` (herramienta inexistente, JSON mal formado, argumentos inválidos, excepción: todo vuelve como texto accionable); definir dos herramientas sobre la tienda con Zod; `extractIntent` con salida estructurada validada y un reintento; un viaje de ida y vuelta manual modelo → herramienta → modelo, sin loop.

### Módulo 3. El loop del agente desde cero
- De ReAct al loop de tool calling nativo. Qué sobrevive en producción y qué quedó en la academia.
- Anatomía del loop: llamar, anexar, ejecutar herramientas, devolver resultados, repetir.
- Condiciones de parada: sin `tool_calls`, tope de pasos, presupuesto de tokens, cancelación. Por qué todas son obligatorias.
- Varios `tool_calls` por turno y el emparejamiento por `tool_call_id`. Errores de herramienta como observaciones.
- El system prompt de un agente: rol, límites, cuándo parar, cuándo preguntar.
- Leer trazas para depurar.
- **Lab 3 (`03-loop`):** escribir `runAgent` propio: loop, varios `tool_calls`, `maxSteps`, presupuesto de tokens, `AbortSignal`, acumulación de `usage`, `onStep` para trazas.

### Módulo 4. Ingeniería de contexto
- La ventana como recurso finito; «context rot»; el conjunto más pequeño de tokens de alta señal.
- Qué ocupa el contexto: instrucciones, herramientas, historial, resultados de herramientas, documentos.
- Técnicas: recorte, limpieza de resultados viejos de herramientas, compactación (resumen), notas estructuradas, recuperación justo a tiempo, aislamiento en subagentes (adelanto del 6).
- Prefijo estable y prompt caching: qué lo rompe.
- Memoria de corto y de largo plazo (adelanto del 9).
- **Lab 4 (`04-contexto`):** `fitToBudget`: medir, limpiar resultados antiguos de herramientas, compactar turnos viejos con el modelo sin dejar huérfano ningún par `tool_call`/`tool`, mantener intacto el prefijo; integrarlo en el loop.

## Parte 2. Arquitecturas

### Módulo 5. Workflows: cadena, router, paralelo y evaluador
- Los cuatro patrones de workflow y cuándo conviene cada uno. Compuertas en código entre pasos.
- Router: reglas, clasificador LLM o híbrido con umbral de confianza y lista blanca (así lo hace closy-bot).
- Paralelización: secciones independientes y votación. Agregación en código.
- Evaluador y optimizador: criterios explícitos y tope de vueltas.
- Por qué un workflow es más fácil de evaluar y de operar que un agente.
- **Lab 5 (`05-workflows`):** el mismo problema (atender mensajes entrantes) resuelto con cadena (extraer → compuerta → redactar), router híbrido (reglas, y LLM con lista blanca y umbral si las reglas dudan), paralelo (votación de tres clasificadores) y evaluador-optimizador (borrador → evaluación con rúbrica → máximo dos revisiones).

### Módulo 6. Orquestador, subagentes y handoffs
- Topologías: orquestador con subagentes como herramientas, handoffs (transferencia de control), jerarquías.
- Para qué sirve un subagente de verdad: aislar contexto y paralelizar lectura. «Muchos leen, uno escribe».
- Cuándo ayuda y cuándo perjudica (Anthropic, Cognition, estudio MAST). El costo en tokens.
- Cómo se le encarga trabajo a un subagente: objetivo, formato de salida, límites, herramientas.
- Lectura guiada del ejemplo de handoffs de `openai-agents-js` (unas 200 líneas).
- **Lab 6 (`06-orquestador`):** herramienta `delegar` que lanza subagentes con contexto limpio y herramientas restringidas, en paralelo, y devuelve resúmenes condensados; síntesis del orquestador; límites de subagentes y de pasos; un handoff mínimo de triaje a especialista.

### Módulo 7. Planes, verificación y humano en el circuito
- El plan como artefacto (lista de tareas que el agente mantiene). Verificador separado del generador.
- Humano en el circuito: aprobación por riesgo, interrupciones con edición, escalamiento, pausa y reanudación durable.
- Fatiga de aprobación: clasificar el riesgo de la acción, no pedir permiso para todo.
- **Lab 7 (`07-aprobaciones`):** las herramientas marcadas `risky` no se ejecutan sin decisión; el loop devuelve un estado `paused` serializable a JSON; `resume(state, decision)` con aprobar, rechazar o editar argumentos; política por monto (reembolsos sobre 200.000 requieren humano); el estado sobrevive a un viaje de ida y vuelta por JSON.

## Parte 3. Conocimiento

### Módulo 8. RAG de punta a punta
- Cuándo no hace falta RAG. La escalera: contexto completo → búsqueda híbrida → reranker → contexto por chunk → búsqueda como herramienta.
- Ingesta, chunking (qué dice la evidencia), embeddings, índices.
- PostgreSQL con pgvector más búsqueda de texto: suficiente para la mayoría. Fusión por rangos (RRF).
- Evaluación en dos capas: recuperación (recall@k, MRR) y generación (fidelidad, citas, abstención).
- Lo recuperado es entrada no confiable (adelanto del 12).
- **Lab 8 (`08-rag`):** con PGlite (Postgres embebido) y la extensión `vector`: trocear las políticas, indexar vector y texto, búsqueda híbrida con RRF, respuesta con citas y abstención, y un eval de recuperación (recall@k) sobre un conjunto dorado de preguntas.

### Módulo 9. RAG agéntico y memoria
- La búsqueda como herramienta: el agente decide cuándo buscar, reformula y vuelve a buscar.
- Búsqueda agéntica sobre archivos (grep, lectura) frente a vectores: no es binario.
- Memoria: ventana, resumen, y memoria de largo plazo (semántica, episódica, procedimental). Por qué los archivos y notas que el agente escribe funcionan mejor que una base vectorial como pieza central.
- Qué recordar, cuándo, de quién: aislamiento por cliente, datos personales, derecho al olvido.
- Productos de memoria (Mem0, Zep, Letta) con mirada crítica.
- **Lab 9 (`09-memoria`):** herramienta `buscar_politicas` (el buscador viene resuelto) con la que el agente decide cuándo buscar; memoria de largo plazo por cliente con herramientas `recordar` y `consultar_memoria`; carga justo a tiempo al iniciar la conversación; aislamiento entre clientes; borrado.

## Parte 4. Ecosistema

### Módulo 10. Frameworks, SDK y protocolos
- Qué te ahorra un framework y qué te quita. Criterios para elegir.
- Mapa en TypeScript: Vercel AI SDK, LangGraph.js, Mastra, OpenAI Agents SDK, Claude Agent SDK, Google ADK. En Python: LangGraph, Pydantic AI. Qué ya no se enseña como vigente (AutoGen y otros).
- Protocolos: MCP (herramientas, recursos, prompts, transportes, cambios de 2026), A2A, AG-UI, Agent Skills.
- Ejecución durable y gateways solo como mapa (se usan en el 13 y el 14).
- **Lab 10 (`10-ai-sdk-y-mcp`):** el mismo agente de Mostrador con Vercel AI SDK 7 (`tool`, `stopWhen`, modelo simulado de `ai/test` en las pruebas) y un servidor MCP que expone las herramientas de la tienda, consumido desde un cliente MCP con transporte en memoria.

## Parte 5. Producción

### Módulo 11. Evals: saber si funciona
- Primero análisis de errores sobre trazas reales. Luego el conjunto de casos.
- Evaluadores: por código, juez LLM binario validado contra etiquetas humanas (TPR y TNR), estado final frente a trayectoria.
- Varias ejecuciones por caso y `pass^k`. Evals en CI como prueba de regresión. Evals en línea.
- Para qué sirven y para qué no los benchmarks públicos. Herramientas (promptfoo, Braintrust, Langfuse, Inspect).
- **Lab 11 (`11-evals`):** un arnés de evals: casos en JSONL, ejecución con varias repeticiones, evaluadores de estado final (efectos en la tienda), de hechos en la respuesta y de trayectoria; juez LLM binario con su validación contra etiquetas; informe y código de salida para CI.

### Módulo 12. Guardas y seguridad
- Modelo de amenazas de un agente. Prompt injection directa e indirecta: sin solución a nivel de modelo.
- La «lethal trifecta» y la regla de dos. OWASP para aplicaciones LLM y agénticas.
- Defensas de arquitectura: mínimo privilegio, autorización dentro de la herramienta, separación de contenido no confiable, aprobación humana. Guardas de entrada y salida como capa adicional.
- Riesgos propios de MCP. Secretos. Aislamiento entre clientes.
- **Lab 12 (`12-guardas`):** un agente vulnerable (lee reseñas de productos con una inyección que pide un reembolso): escribir los ataques que lo demuestran y luego las defensas: seguimiento de contenido no confiable que bloquea herramientas de riesgo, autorización por cliente dentro de la herramienta, guarda de entrada y guarda de salida (datos personales y enlaces).

### Módulo 13. Costos, latencia y elección de modelo
- Anatomía del costo: los tokens de entrada reenviados en cada paso dominan. Aquí va `:::widget costos`.
- Prompt caching y qué lo invalida. Batch. Streaming y latencia percibida.
- Routing de modelos: router previo, cascada con verificador, modelo por paso o rol. Fallback entre modelos y proveedores.
- Presupuestos por usuario o cliente. Caché semántica y sus riesgos. Gateways.
- **Lab 13 (`13-routing`):** un `RoutingClient` que implementa `ChatClient`: router por complejidad entre modelo rápido y capaz, cascada con verificación y escalamiento, fallback ante errores y timeouts, y presupuesto por cliente con contabilidad de costo.

### Módulo 14. Observabilidad y confiabilidad
- Trazas: spans de llamadas al modelo y a herramientas; OpenTelemetry y las convenciones GenAI (aún en desarrollo); qué registrar y qué enmascarar; costo por cliente.
- Confiabilidad: timeouts, reintentos con espera exponencial y jitter, herramientas idempotentes, detección de bucles, checkpoints y ejecución durable (Temporal, Inngest, Restate, DBOS), una ejecución por conversación.
- **Lab 14 (`14-trazas`):** instrumentar modelo y herramientas con la API de OpenTelemetry (exportador en memoria en las pruebas); reintentos con backoff que respetan `retry-after`; idempotencia de herramientas de riesgo por clave; checkpoint por paso y reanudación tras una caída sin repetir efectos; detección de bucles.

### Módulo 15. Despliegue y operación
- Formas de desplegar: petición y respuesta, streaming, y webhook con cola y worker (el caso de WhatsApp: responder 200 de inmediato, duplicados, desorden, una ejecución por conversación, outbox).
- Límites de serverless; runtimes gestionados de agentes: cuándo sí.
- Prompts y herramientas como código: versionado, evals como compuerta, canary, rollback, feature flags.
- Operación: secretos, retención y datos personales, incidentes, del fallo en producción al conjunto de evals.
- **Lab 15 (`15-despliegue`):** servicio con Hono: webhook con firma HMAC, respuesta inmediata, deduplicación por id de mensaje, cola con una ejecución por conversación, outbox de respuestas con reintentos, `/health`, apagado ordenado y Dockerfile.

## Parte 6. Casos de estudio y proyecto final

Cada caso es un laboratorio de lectura de código: qué arquitectura es, dónde está el loop o el router, cómo se definen las herramientas, cómo se maneja el contexto, qué guardas hay, qué le falta, y preguntas que se responden abriendo archivos concretos.

- **closy-bot**: workflow con router y flujos deterministas, handoff a humano, outbox.
- **Pi**: agente único con loop de herramientas y compactación (TypeScript).
- **Open Deep Research** (LangChain): orquestador con subagentes (Python, repositorio archivado como referencia).
- **Knowledge Agent** (vercel-labs/knowledge-agent-template): búsqueda agéntica sin embeddings y router de complejidad (TypeScript).
- **Proyecto final**: llevar un agente propio a producción, con rúbrica. La opción recomendada es extender closy-bot.
