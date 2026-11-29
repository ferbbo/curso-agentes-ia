---
resumen: Los términos que usa el curso, agrupados por tema, con una definición corta y el módulo donde se enseña cada uno.
---

Los términos van en inglés cuando así aparecen en el código y en la documentación, con su equivalente en español. Cada entrada termina con el módulo donde se enseña. Úsalo como índice: si una definición no te basta, el módulo tiene el ejemplo y el laboratorio.

## Modelo y API

- **LLM aumentado.** Un modelo de lenguaje al que tu código le añade herramientas, recuperación de información y memoria. Es la pieza con la que se arma todo lo demás. [Módulo 1][m01].
- **Mensajes y roles.** La entrada de la API de chat es una lista de mensajes, cada uno con un rol: `system`, `user`, `assistant` o `tool`. [Módulo 1][m01].
- **API sin estado.** La API no recuerda llamadas anteriores: en cada petición reenvías toda la conversación que quieres que el modelo vea. [Módulo 1][m01].
- **Token.** Unidad en la que el modelo lee y escribe texto, y en la que se miden la ventana de contexto, los límites de uso y el costo. [Módulo 1][m01].
- **`usage`.** Campo de la respuesta con los tokens de entrada y de salida de esa llamada. Con él y la tabla de precios calculas el costo. [Módulo 1][m01].
- **Temperature (temperatura).** Parámetro que regula cuánta variación hay al elegir cada token. Más baja, salidas más repetibles. [Módulo 1][m01].
- **Structured outputs (salidas estructuradas).** Pedir al modelo una respuesta que cumpla un esquema para poder procesarla con código. Siempre se valida al recibirla. [Módulo 2][m02].
- **`json_schema` estricto.** Formato de respuesta en el que el proveedor obliga a la salida a cumplir un esquema JSON. El modo JSON simple solo garantiza JSON válido, no tu esquema. [Módulo 2][m02].
- **Zod.** Librería de TypeScript para declarar esquemas y validar datos. En el curso es la única fuente de verdad del esquema de cada herramienta y de cada salida. [Módulo 2][m02].
- **`failed_generation`.** Error con el que Groq responde (HTTP 400) cuando el modelo genera una llamada a herramienta mal formada. El loop debe tratarlo como un fallo recuperable. [Módulo 2][m02].

## Herramientas

- **Tool (herramienta).** Función de tu código que el modelo puede pedir que se ejecute. La describes con un nombre, una descripción y un esquema de argumentos. [Módulo 2][m02].
- **Tool calling (llamada a herramientas).** Contrato por el que el modelo pide una o varias herramientas en el campo `tool_calls` y tu código las ejecuta y devuelve el resultado. El modelo pide; tu código ejecuta. [Módulo 2][m02].
- **`tool_call_id`.** Identificador que empareja cada resultado (mensaje con rol `tool`) con la llamada que lo originó. Un par roto invalida la conversación. [Módulo 3][m03].
- **`tool_choice`.** Parámetro para dejar que el modelo decida si usa herramientas, obligarlo a usar una o prohibirlas. [Módulo 2][m02].
- **Error accionable.** Resultado de herramienta que, al fallar, le dice al modelo qué salió mal y cómo corregirlo, en vez de lanzar una excepción. [Módulo 2][m02].
- **Parallel tool calls (llamadas en paralelo).** Varias llamadas a herramientas en un mismo turno. Los modelos GPT-OSS de Groq no las hacen (verificado en noviembre de 2026), pero el loop debe soportarlas. [Módulo 3][m03].
- **Idempotencia.** Propiedad de una operación que puede repetirse sin duplicar su efecto, normalmente gracias a una clave única. Imprescindible en herramientas con efecto y en webhooks. [Módulo 14][m14].

## Loop y contexto

- **Agente.** Sistema en el que el modelo decide, dentro de un loop, qué herramienta usar y cuándo terminar. Si el camino lo decide el código, es un workflow. [Módulo 1][m01].
- **Agent loop (loop del agente).** El ciclo de llamar al modelo, anexar su mensaje, ejecutar las herramientas que pidió, devolver los resultados y repetir. [Módulo 3][m03].
- **ReAct.** Patrón que alterna razonamiento, acción y observación. En producción sobrevive como loop de tool calling nativo. [Módulo 3][m03].
- **Condición de parada.** Lo que termina el loop: una respuesta sin `tool_calls`, el tope de pasos (`maxSteps`), el presupuesto de tokens o una cancelación. Todas son obligatorias. [Módulo 3][m03].
- **Ventana de contexto.** Todo lo que el modelo ve en una llamada: instrucciones, herramientas, historial, resultados y documentos. Es un recurso finito. [Módulo 4][m04].
- **Context engineering (ingeniería de contexto).** Decidir qué entra en la ventana en cada paso, buscando el conjunto más pequeño de tokens de alta señal. [Módulo 4][m04].
- **Context rot.** Degradación de la capacidad del modelo para usar bien la información a medida que la ventana se llena. [Módulo 4][m04].
- **Compactación.** Resumir los turnos antiguos para liberar ventana, sin dejar huérfano ningún par de llamada y resultado. [Módulo 4][m04].
- **Limpieza de resultados de herramientas.** Sustituir resultados viejos y voluminosos por una marca corta. Es la técnica más barata para recuperar ventana. [Módulo 4][m04].
- **Notas estructuradas.** Información que el agente escribe fuera del contexto (un archivo, una tabla) y vuelve a leer cuando la necesita. [Módulo 4][m04].
- **Prompt caching.** Descuento y aceleración que da el proveedor cuando el comienzo de la petición se repite. Depende de un prefijo estable: cualquier cambio al inicio lo invalida. [Módulo 4][m04].
- **Trace (traza).** Registro ordenado de lo que pasó en una ejecución: mensajes, llamadas, resultados y decisiones. Es la herramienta principal para depurar un agente. [Módulo 3][m03].

## Arquitecturas

- **Workflow.** Sistema en el que el código define de antemano los pasos y el modelo interviene en algunos. Más fácil de evaluar y de operar que un agente. [Módulo 5][m05].
- **Prompt chaining (cadena).** Workflow en el que la salida de una llamada al modelo alimenta la siguiente, con comprobaciones en medio. [Módulo 5][m05].
- **Gate (compuerta).** Comprobación en código entre dos pasos, que decide si el flujo sigue, se desvía o se detiene. [Módulo 5][m05].
- **Router.** Paso que clasifica la entrada y la envía a un camino especializado. El híbrido prueba primero con reglas y recurre al modelo solo si la confianza no llega a un umbral; así lo hace closy-bot. [Módulo 5][m05].
- **Lista blanca (whitelist).** Conjunto cerrado de valores que el código acepta de la salida del modelo. Lo que quede fuera se descarta. [Módulo 5][m05].
- **Paralelización.** Workflow que lanza varias llamadas a la vez, sea para partes independientes de una tarea o para votar sobre la misma. El código agrega los resultados. [Módulo 5][m05].
- **Evaluator-optimizer (evaluador y optimizador).** Una llamada genera, otra evalúa con criterios explícitos y el ciclo se repite hasta aprobar o agotar un tope de vueltas. [Módulo 5][m05].
- **Orquestador con subagentes.** Un agente principal reparte trabajo a otros agentes y sintetiza lo que devuelven. Rinde sobre todo en trabajo de lectura. [Módulo 6][m06].
- **Subagente.** Agente lanzado por otro con contexto limpio, herramientas restringidas y un encargo concreto, que devuelve un resumen condensado. [Módulo 6][m06].
- **Handoff.** Transferencia del control de la conversación a otro agente o a una persona. [Módulo 6][m06].
- **Plan como artefacto.** Lista de tareas que el agente escribe y mantiene durante el trabajo, visible para ti y para él. [Módulo 7][m07].
- **Verificador.** Paso separado del generador que comprueba el resultado contra criterios, con código o con otro modelo. [Módulo 7][m07].
- **Human-in-the-loop (humano en el circuito).** Punto del flujo en el que el loop se pausa en un estado serializable hasta que una persona aprueba, edita o rechaza. [Módulo 7][m07].
- **Fatiga de aprobación.** Lo que ocurre cuando se pide permiso para todo: la persona aprueba sin leer. Se evita clasificando el riesgo de cada acción. [Módulo 7][m07].

## Conocimiento

- **RAG (generación aumentada con recuperación).** Buscar fragmentos relevantes de tus documentos y ponerlos en el contexto para que el modelo responda con ellos. [Módulo 8][m08].
- **Chunking (troceado).** Dividir los documentos en fragmentos que se indexan y se recuperan por separado. [Módulo 8][m08].
- **Embedding.** Vector numérico que representa el significado de un texto, de modo que textos parecidos queden cerca. Groq no los ofrece (verificado en noviembre de 2026); los laboratorios usan un modelo local. [Módulo 8][m08].
- **pgvector.** Extensión de PostgreSQL para guardar vectores y buscar por similitud. Junto con la búsqueda de texto de Postgres basta para la mayoría de los casos. [Módulo 8][m08].
- **Búsqueda híbrida.** Combinar la búsqueda por significado (vectores) con la búsqueda por palabras (texto completo). [Módulo 8][m08].
- **RRF (fusión por rangos recíprocos).** Forma de unir dos listas de resultados sumando, para cada documento, el inverso de su posición (más una constante) en cada lista. [Módulo 8][m08].
- **Reranker.** Modelo que reordena los candidatos ya recuperados según su relevancia para la consulta. [Módulo 8][m08].
- **recall@k.** Proporción de los fragmentos relevantes que aparece entre los k primeros resultados. Mide la recuperación, no la respuesta. [Módulo 8][m08].
- **Fidelidad.** Grado en que la respuesta se apoya en lo recuperado y no en lo que el modelo supone. Se acompaña de citas y de abstención: decir «no lo sé» cuando la evidencia no alcanza. [Módulo 8][m08].
- **RAG agéntico.** La búsqueda es una herramienta: el agente decide cuándo buscar, reformula la consulta y vuelve a buscar. [Módulo 9][m09].
- **Memoria.** De corto plazo es lo que el agente conserva dentro de una conversación; de largo plazo, lo que persiste entre conversaciones: semántica (hechos), episódica (lo que pasó) o procedimental (cómo hacer algo). [Módulo 9][m09].

## Producción

- **Eval.** Prueba que mide el comportamiento del sistema con el modelo real sobre un conjunto de casos con resultado esperado. [Módulo 11][m11].
- **LLM-as-judge (juez LLM).** Un modelo que califica una salida con un veredicto binario. Solo es fiable si se valida contra etiquetas humanas, midiendo sus tasas de verdaderos positivos (TPR) y de verdaderos negativos (TNR). [Módulo 11][m11].
- **Estado final y trayectoria.** Dos cosas que se pueden evaluar: lo que el agente dejó hecho y el camino que siguió para lograrlo. [Módulo 11][m11].
- **`pass^k`.** Probabilidad de que un caso salga bien en las k ejecuciones. Baja al crecer k, y por eso mide consistencia. [Módulo 11][m11].
- **Prompt injection.** Instrucciones de un tercero que el modelo sigue como si fueran tuyas. Es directa si las escribe el usuario e indirecta si llegan en contenido que el agente lee. No tiene solución a nivel de modelo. [Módulo 12][m12].
- **Lethal trifecta.** Combinación de acceso a datos privados, exposición a contenido no confiable y capacidad de comunicarse hacia fuera. Con las tres, una inyección puede robar datos. [Módulo 12][m12].
- **Regla de dos.** Criterio de diseño: en una sesión, un agente cumple como máximo dos de tres propiedades (procesar entradas no confiables, acceder a datos sensibles, cambiar estado o comunicarse hacia fuera). [Módulo 12][m12].
- **Mínimo privilegio.** Dar al agente solo las herramientas y los permisos que la tarea necesita. La autorización se comprueba dentro de la herramienta, no en el prompt. [Módulo 12][m12].
- **Guardrails (guardas).** Comprobaciones sobre la entrada y la salida del modelo. Son una capa adicional, no un sustituto de las defensas de arquitectura. [Módulo 12][m12].
- **Routing de modelos.** Elegir el modelo según la tarea: un router previo, un modelo por paso o una cascada, que prueba con el barato y escala al capaz si una verificación no pasa. [Módulo 13][m13].
- **Fallback.** Camino alterno cuando un modelo o un proveedor falla: otro modelo, otro proveedor o una respuesta determinista. [Módulo 13][m13].
- **OpenTelemetry.** Estándar abierto para emitir trazas, formadas por spans: cada llamada al modelo o a una herramienta es uno. Sus convenciones para IA generativa siguen en desarrollo. [Módulo 14][m14].
- **Backoff exponencial con jitter.** Reintentar esperando cada vez más, con una parte aleatoria para que muchos clientes no reintenten a la vez. [Módulo 14][m14].
- **Ejecución durable.** Guardar un checkpoint tras cada paso de un proceso largo para retomarlo tras una caída sin repetir efectos. Lo ofrecen Temporal, Inngest, Restate y DBOS. [Módulo 14][m14].
- **Webhook con cola y worker.** Forma de despliegue en la que el webhook responde de inmediato y el trabajo se hace después, con una ejecución por conversación. [Módulo 15][m15].
- **HMAC.** Firma calculada con un secreto compartido sobre el cuerpo de la petición. Permite verificar que el webhook viene de quien dice. [Módulo 15][m15].
- **Outbox.** Tabla donde se encolan los mensajes por enviar; un proceso aparte los despacha con reintentos. Separa decidir la respuesta de entregarla. [Módulo 15][m15].
- **Feature flag.** Interruptor de configuración que enciende o apaga un comportamiento sin desplegar. Permite un canary: activar el cambio para una parte pequeña del tráfico antes que para todos. [Módulo 15][m15].

## Protocolos y ecosistema

- **Framework de agentes.** Librería que trae resueltos el loop, las herramientas y a veces el estado. Ahorra código y te quita control. [Módulo 10][m10].
- **Vercel AI SDK.** SDK de TypeScript para llamar modelos y construir loops de herramientas; `stopWhen` define su condición de parada. El laboratorio 10 rehace con él el agente del curso. [Módulo 10][m10].
- **MCP (Model Context Protocol).** Protocolo para conectar agentes con herramientas, recursos y prompts que expone un servidor, sobre distintos transportes. [Módulo 10][m10].
- **A2A (Agent2Agent).** Protocolo para que un agente se comunique con otros agentes. MCP conecta con herramientas; A2A, con agentes. [Módulo 10][m10].
- **AG-UI.** Protocolo basado en eventos que estandariza la conexión entre un agente y la aplicación que ve el usuario. [Módulo 10][m10].
- **Agent Skills.** Carpetas con instrucciones, scripts y recursos que un agente descubre y carga cuando los necesita. [Módulo 10][m10].

[m01]: m01-que-es-un-agente.md
[m02]: m02-tools-y-salidas-estructuradas.md
[m03]: m03-loop-del-agente.md
[m04]: m04-contexto.md
[m05]: m05-workflows.md
[m06]: m06-multiagente.md
[m07]: m07-planes-y-humanos.md
[m08]: m08-rag.md
[m09]: m09-rag-agentico-y-memoria.md
[m10]: m10-frameworks-y-protocolos.md
[m11]: m11-evals.md
[m12]: m12-seguridad.md
[m13]: m13-costos-y-routing.md
[m14]: m14-observabilidad-y-confiabilidad.md
[m15]: m15-despliegue.md
