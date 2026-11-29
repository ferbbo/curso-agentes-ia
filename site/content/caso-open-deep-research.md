---
resumen: Lees Open Deep Research, un supervisor que delega investigación a subagentes en paralelo, y sigues cómo se comprime la información hasta el informe.
horas: 2.5
dificultad: moderada
prereqs: [m04, m05, m06]
objetivos:
  - Localizar los tres grafos anidados y distinguir qué transiciones son fijas y cuáles decide el modelo.
  - Explicar cómo el supervisor lanza subagentes con contexto aislado y qué vuelve de cada uno.
  - Contar las compresiones que sufre la información entre una página web y el informe final.
  - Identificar los límites que solo están en el prompt y los errores que el código absorbe en silencio.
---

:::aviso Repositorio archivado
LangChain archivó este repositorio el 21 de agosto de 2026: es de solo lectura y no recibe correcciones. Aquí se usa como referencia congelada para leer, no como base para un proyecto nuevo. Está en Python; para leerlo te basta saber que Pydantic cumple el papel de Zod y `asyncio.gather` el de `Promise.all`.
:::

## Ficha

| Dato | Valor |
|---|---|
| Repositorio | [langchain-ai/open_deep_research](https://github.com/langchain-ai/open_deep_research) |
| Licencia | MIT |
| Lenguaje | Python sobre LangGraph (`langgraph>=0.5.4`) |
| Commit leído | [`1b7d2e8`](https://github.com/langchain-ai/open_deep_research/commit/1b7d2e80db9faa586165c60e09096dbbfd483a64), del 10 de agosto de 2026, el último antes del archivo |
| Tamaño del núcleo | 2.356 líneas en cinco archivos de `src/open_deep_research`: `deep_researcher.py` 718, `utils.py` 925, `prompts.py` 367, `configuration.py` 251, `state.py` 95 |
| Mantenimiento | Archivado. Dependencias y modelos por defecto (`openai:gpt-4.1`) quedaron fijos |
| Arquitectura del curso | La 3 del [módulo 1](m01-que-es-un-agente.md), orquestador con subagentes de contexto aislado, dentro de una cadena fija (la 1) |

## Por qué este proyecto

closy-bot tiene una clase llamada `ConversationOrchestrator`, pero es código con `if` y `switch`: ningún modelo descompone una tarea ni delega. En el [laboratorio 6](lab06-orquestador.md) escribiste una herramienta `delegar` con subagentes simulados. Aquí ves el patrón completo en 718 líneas: un supervisor que decide cuántos investigadores lanzar, investigadores que buscan en la web con su propio loop, y un único redactor al final.

Enseña dos cosas que tu laboratorio no muestra: cuánta información se pierde a propósito en cada salto entre agentes, y qué pasa con los errores cuando hay tres niveles de anidamiento.

## Mapa de la arquitectura

```mermaid
flowchart TD
  A["clarify_with_user"] --> B["write_research_brief"]
  B --> S["supervisor"]
  S --> T["supervisor_tools"]
  T -- "ConductResearch, hasta 5 en paralelo" --> R["researcher y researcher_tools"]
  R --> C["compress_research"]
  C -- "compressed_research" --> T
  T -- "continúa" --> S
  T -- "ResearchComplete, tope o excepción" --> F["final_report_generation"]
```

Las rutas y líneas están fijadas al commit de la ficha.

| Concepto del curso | Archivo y función | Módulo |
|---|---|---|
| Grafo principal | Cuatro nodos en [`deep_researcher.py` L701-L719](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/src/open_deep_research/deep_researcher.py#L701-L719) | [5](m05-workflows.md) |
| Loop del orquestador | `supervisor()` y `supervisor_tools()`, [L178-L363](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/src/open_deep_research/deep_researcher.py#L178-L363) | [6](m06-multiagente.md) |
| Herramientas | `ConductResearch` y `ResearchComplete` en [`state.py` L15-L22](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/src/open_deep_research/state.py#L15-L22); `tavily_search` y `think_tool` en [`utils.py`](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/src/open_deep_research/utils.py#L43-L244) | [2](m02-tools-y-salidas-estructuradas.md) |
| Lanzar subagentes y reunir resultados | `supervisor_tools()`, [L288-L330](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/src/open_deep_research/deep_researcher.py#L288-L330) | [6](m06-multiagente.md) |
| Loop del subagente | `researcher()`, `researcher_tools()` y `compress_research()`, [L365-L605](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/src/open_deep_research/deep_researcher.py#L365-L605) | [3](m03-loop-del-agente.md) |
| System prompts | `lead_researcher_prompt` y `research_system_prompt` en [`prompts.py` L79-L183](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/src/open_deep_research/prompts.py#L79-L183) | [6](m06-multiagente.md) |
| Manejo de contexto | `summarize_webpage()` en [`utils.py` L175-L213](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/src/open_deep_research/utils.py#L175-L213); `compress_research()`; `remove_up_to_last_ai_message()` | [4](m04-contexto.md) |
| Límites | Valores por defecto en [`configuration.py`](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/src/open_deep_research/configuration.py#L42-L110) | [3](m03-loop-del-agente.md) |
| Modelo por rol | Cuatro modelos configurables en [`configuration.py` L121-L204](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/src/open_deep_research/configuration.py#L121-L204) | [13](m13-costos-y-routing.md) |
| Evals | [`tests/run_evaluate.py`](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/tests/run_evaluate.py): LangSmith sobre el conjunto «Deep Research Bench» | [11](m11-evals.md) |
| Despliegue | [`langgraph.json`](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/langgraph.json) expone el grafo a LangGraph Server, con autenticación en `src/security/auth.py` | [15](m15-despliegue.md) |

## Recorrido guiado

Lee `deep_researcher.py` de abajo hacia arriba: primero el grafo principal, luego los dos subgrafos.

:::hito `src/open_deep_research/deep_researcher.py`: tres grafos, pocas aristas
Abre el final del archivo, [L701-L719](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/src/open_deep_research/deep_researcher.py#L701-L719), y localiza los otros dos `StateGraph` (L353-L363 y L589-L605).

:::explica ¿Qué transiciones están escritas como aristas fijas y cuáles se deciden en ejecución?
:::respuesta
El grafo principal solo declara tres aristas:

```python title="src/open_deep_research/deep_researcher.py, L714-L716 (commit 1b7d2e8)"
deep_researcher_builder.add_edge(START, "clarify_with_user")                       # Entry point
deep_researcher_builder.add_edge("research_supervisor", "final_report_generation") # Research to report
deep_researcher_builder.add_edge("final_report_generation", END)                   # Final exit point
```

El resto de transiciones las devuelve cada nodo con `Command(goto=...)`. Por fuera es una cadena del [módulo 5](m05-workflows.md): aclarar, escribir el encargo, investigar, redactar. La autonomía está encerrada en el tercer paso, que es un subgrafo con el loop `supervisor` y `supervisor_tools`, y dentro de este vive el subgrafo de cada investigador.
:::
:::
:::

:::hito `src/open_deep_research/state.py`: herramientas que no hacen nada
Lee [L15-L22](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/src/open_deep_research/state.py#L15-L22) y la lista de herramientas del supervisor en `deep_researcher.py` (L202).

:::explica ¿Qué código se ejecuta cuando el supervisor llama a `ConductResearch`?
:::respuesta
Ninguno dentro de la herramienta: es un esquema sin implementación.

```python title="src/open_deep_research/state.py, L15-L22 (commit 1b7d2e8)"
class ConductResearch(BaseModel):
    """Call this tool to conduct research on a specific topic."""
    research_topic: str = Field(
        description="The topic to research. Should be a single topic, and should be described in high detail (at least a paragraph).",
    )

class ResearchComplete(BaseModel):
    """Call this tool to indicate that the research is complete."""
```

Son señales de control. El modelo las emite como `tool_calls` y el nodo `supervisor_tools()` las interpreta: lanza investigadores o termina. El supervisor no puede buscar; solo delega, declara que terminó o reflexiona con `think_tool`, que solo devuelve la reflexión recibida. La descripción del campo ya exige un encargo detallado, como pide el [módulo 6](m06-multiagente.md).
:::
:::
:::

:::hito `src/open_deep_research/deep_researcher.py`: lanzar y reunir
Lee `supervisor_tools()`, [L288-L330](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/src/open_deep_research/deep_researcher.py#L288-L330).

:::predice El supervisor emite siete `ConductResearch` en un solo mensaje y `max_concurrent_research_units` vale 5. ¿Qué pasa con cada una y qué sabe cada investigador de la conversación?
:::respuesta
Las cinco primeras corren en paralelo. Cada investigador arranca con un único mensaje: el tema. No ve el historial del supervisor ni el trabajo de los demás.

```python title="src/open_deep_research/deep_researcher.py, L295-L305 (commit 1b7d2e8)"
research_tasks = [
    researcher_subgraph.ainvoke({
        "researcher_messages": [
            HumanMessage(content=tool_call["args"]["research_topic"])
        ],
        "research_topic": tool_call["args"]["research_topic"]
    }, config) 
    for tool_call in allowed_conduct_research_calls
]

tool_results = await asyncio.gather(*research_tasks)
```

Las dos restantes no se ejecutan: reciben un `ToolMessage` de error que pide reintentar con cinco o menos (L316-L321), un error devuelto como observación. De cada investigador vuelve al supervisor solo `compressed_research`.
:::
:::
:::

:::hito `src/open_deep_research/utils.py` y `deep_researcher.py`: cuenta las compresiones
Sigue un dato desde la web hasta el informe: `tavily_search()` ([`utils.py` L43-L136](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/src/open_deep_research/utils.py#L43-L136)), `compress_research()` (L511-L585) y `final_report_generation()` (L607-L697).

:::explica ¿Cuántas veces resume un modelo la información antes de que llegue al informe, y qué texto recibe el redactor?
:::respuesta
Tres. Cada página se recorta a `max_content_length` (50.000 caracteres) y un modelo barato la reduce a resumen y extractos (`summarize_webpage()`). Cada investigador comprime su conversación completa en `compress_research()`. Y el redactor produce el informe en una sola llamada a partir de `notes`, que son los contenidos de los mensajes de herramienta del supervisor (`get_notes_from_tool_calls()`, `utils.py` L599-L601).

```python title="src/open_deep_research/deep_researcher.py, L621-L623 (commit 1b7d2e8)"
notes = state.get("notes", [])
cleared_state = {"notes": {"type": "override", "value": []}}
findings = "\n".join(notes)
```

El estado también acumula `raw_notes`, sin comprimir, pero en estos cinco archivos nadie las lee. Cada resumen protege la ventana del agente siguiente ([módulo 4](m04-contexto.md)) y descarta detalle que ya no se recupera.
:::
:::
:::

:::hito `src/open_deep_research/deep_researcher.py`: revisión de código de un `except`
Lee [L332-L342](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/src/open_deep_research/deep_researcher.py#L332-L342) como si revisaras un PR.

:::predice La llamada al modelo de un investigador falla con un error de autenticación. ¿Qué ve quien pidió el informe?
:::respuesta
Un informe normal, escrito con lo que hubiera hasta ese momento.

```python title="src/open_deep_research/deep_researcher.py, L332-L337 (commit 1b7d2e8)"
except Exception as e:
    # Handle research execution errors
    if is_token_limit_exceeded(e, configurable.research_model) or True:
        # Token limit exceeded or other error - end research phase
        return Command(
            goto=END,
```

El `or True` vuelve la condición siempre cierta: cualquier excepción termina la fase de investigación sin registrar nada, se pierden los resultados de los investigadores de ese lote y el grafo pasa a redactar. Los errores de una herramienta siguen otro camino: `execute_tool_safely()` (L427-L432) los devuelve como texto al investigador. Y `final_report_generation()` sí distingue: ante el límite de tokens recorta y reintenta; ante otro error devuelve un mensaje explícito (L661-L690). Un error absorbido en un nivel se convierte arriba en un resultado incompleto que nadie puede detectar ([módulo 14](m14-observabilidad-y-confiabilidad.md)).
:::
:::
:::

:::hito `src/open_deep_research/prompts.py` y `configuration.py`: límites pedidos y límites impuestos
Lee los «Hard Limits» del supervisor ([`prompts.py` L103-L110](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/src/open_deep_research/prompts.py#L103-L110)) y del investigador (L164-L174), y busca en `deep_researcher.py` dónde se comprueba cada uno.

:::explica ¿Qué límites garantiza el código y cuáles son solo una petición al modelo?
:::respuesta
El código garantiza tres: las vueltas del supervisor (`research_iterations > max_researcher_iterations`, 6 por defecto, L247), los investigadores simultáneos (5, L291) y las vueltas de cada investigador (`tool_call_iterations >= max_react_tool_calls`, 10, L492).

```text title="src/open_deep_research/prompts.py, L105 y L168 (commit 1b7d2e8)"
- **Bias towards single agent** - Use single agent for simplicity unless the user request has clear opportunity for parallelization
- **Always stop**: After 5 search tool calls if you cannot find the right sources
```

Esas dos líneas son solo prompt: nada en el código prefiere un único agente, y el investigador puede dar diez vueltas aunque su prompt diga cinco búsquedas. El prompt orienta; el límite que cuenta es el del código ([módulo 3](m03-loop-del-agente.md)).
:::
:::
:::

## Decisiones de diseño y sus costos

**Muchos investigan, uno redacta.** El prompt del supervisor lo dice: «A separate agent will write the final report». `src/legacy/` conserva la versión anterior, en la que cada investigador también escribía su sección en paralelo; el README la califica de «less performant». Gana un informe integrado por un solo autor. Cede velocidad al redactar. Es «muchos leen, uno escribe» del [módulo 6](m06-multiagente.md).

**Contexto aislado por subagente.** Gana ventanas limpias y paralelismo. Cede tokens y obliga a encargos autosuficientes: «sub-agents can't see other agents' work». El README publica el costo de las 100 tareas de Deep Research Bench en la fila «Defaults»: 58.015.332 tokens y 45,98 dólares, unos 580.000 tokens por informe en promedio.

**Compresión en cascada.** Gana que ningún agente reciba páginas crudas. Cede fidelidad y gasta llamadas adicionales en cada salto ([módulo 4](m04-contexto.md)).

**Un modelo por rol.** Resumir páginas usa por defecto `openai:gpt-4.1-mini`; investigar, comprimir y redactar, `openai:gpt-4.1`. Gana costo en el paso más repetido. Cede simplicidad: cuatro modelos y cuatro límites de tokens que configurar ([módulo 13](m13-costos-y-routing.md)).

## Debilidades y críticas

- **Está archivado.** Sin correcciones ni actualización de dependencias desde agosto de 2026.
- **El supervisor absorbe cualquier excepción** con el `or True` de la parada anterior.
- **El límite de tokens se detecta leyendo el error.** `is_token_limit_exceeded()` tiene una función por proveedor que inspecciona el tipo y el texto de la excepción ([`utils.py` L665-L759](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/src/open_deep_research/utils.py#L665-L759)). En la de OpenAI, cualquier error de tipo `invalid_request_error` cuenta como límite de tokens (L730-L732).
- **Una inconsistencia en `compress_research()`.** Invoca `compression_model`, pero clasifica el error con `research_model` (L527-L530 y L569).
- **Sin pruebas unitarias del grafo actual.** `tests/` contiene evals que dependen de LangSmith.

## Compáralo con closy-bot y con Mostrador

| | Open Deep Research | closy-bot | Mostrador |
|---|---|---|---|
| Quién reparte el trabajo | Un modelo supervisor, con `ConductResearch` | Código: router de reglas con un clasificador opcional | El modelo, con tu herramienta `delegar` |
| Paralelismo | Hasta 5 subagentes con `asyncio.gather` | Ninguno: las llamadas al modelo son secuenciales | Subagentes en paralelo con límite |
| Qué vuelve del subagente | Un resumen comprimido | No aplica | Un resumen condensado |
| Errores | Se absorben y el informe sale igual | Cada llamada tiene un fallback determinista | Vuelven al modelo como observación |
| Quién escribe la respuesta | Un único redactor al final | Plantillas, o el modelo en la ruta `UNKNOWN` | El orquestador sintetiza |

## Cierre

:::quiz
P: Tu orquestador recibe de un subagente un resumen sin la cifra que necesitas, y la página original ya no está en ningún contexto. ¿Qué decisión de diseño lo explica?
- [x] La compresión antes de devolver al orquestador :: Protege la ventana del orquestador a cambio de detalle que no se recupera sin volver a buscar.
- [ ] El límite de subagentes simultáneos :: Ese límite decide cuántos corren a la vez, no qué devuelve cada uno.
- [ ] El uso de `think_tool` :: `think_tool` solo devuelve la reflexión; no altera los resultados.

P: Quieres garantizar que un investigador haga como máximo cinco búsquedas. ¿Dónde lo pones?
- [ ] En su system prompt, como «Hard Limit» :: Es lo que hace el proyecto, y el código igual permite diez vueltas.
- [x] En el código que decide si el loop continúa :: Solo un contador comprobado en código es una garantía; el prompt lo complementa.
- [ ] En la descripción de la herramienta de búsqueda :: Sigue siendo texto que el modelo puede ignorar.

P: En producción ves informes que ignoran la mitad de los subtemas y ningún error en los registros. ¿Qué parte del código revisas primero?
- [ ] `execute_tool_safely()` :: Devuelve el error como texto al investigador, que lo ve y puede reaccionar.
- [ ] El recorte de llamadas por `max_concurrent_research_units` :: Las llamadas sobrantes reciben un error visible para el supervisor, que puede reintentar.
- [x] El `except` de `supervisor_tools()` :: Con `or True`, cualquier excepción salta a la redacción sin registrar la causa.

P: ¿Por qué `ConductResearch` es un modelo Pydantic sin función asociada?
- [ ] Porque LangGraph no permite herramientas con implementación en un supervisor :: `think_tool` tiene implementación y está en la misma lista.
- [x] Porque es una señal: el nodo siguiente la lee y decide lanzar subgrafos :: El despacho queda en código del orquestador, que aplica límites y paralelismo.
- [ ] Porque así el modelo no gasta tokens al llamarla :: La llamada cuesta lo mismo; lo que cambia es quién la ejecuta.
:::

:::tarjetas
P: ¿Qué recibe un investigador de Open Deep Research al arrancar?
R: Un único mensaje con el tema que redactó el supervisor; no ve el historial ni el trabajo de otros subagentes.

P: ¿Cuáles son las tres compresiones entre una página web y el informe?
R: Resumen de cada página, compresión de la conversación de cada investigador y redacción final a partir de las notas.

P: ¿Qué hace el `or True` de `supervisor_tools()`?
R: Convierte cualquier excepción de la investigación en un fin silencioso de la fase; el informe se escribe con lo que haya.

P: ¿Qué límites de Open Deep Research están garantizados en código?
R: Vueltas del supervisor (6), subagentes simultáneos (5) y vueltas por investigador (10), con los valores por defecto.

P: ¿Por qué el informe lo escribe un solo agente?
R: Para que sea coherente: los subagentes solo reúnen información y un redactor final la integra en una llamada.
:::

:::checklist
- Dibujo los tres grafos y digo cuál es cadena y cuál es loop
- Explico qué recibe y qué devuelve un investigador
- Enumero las compresiones entre una página y el informe
- Señalo el `or True` y digo cómo lo corregiría
- Distingo los límites del prompt de los del código
:::

:::proyecto Qué te llevarías a tu proyecto
Antes de añadir subagentes a tu agente, escribe tres cosas: el encargo autosuficiente que recibiría cada uno, el formato exacto de lo que devuelve y qué pasa cuando uno falla. Si la respuesta a lo último es «se ignora», registra el fallo y márcalo en el resultado, que es justo lo que este proyecto no hace.

Y aplica su propio consejo: un solo agente mientras la tarea no tenga partes claramente independientes.
:::

:::fuentes
- [langchain-ai/open_deep_research en el commit 1b7d2e8](https://github.com/langchain-ai/open_deep_research/tree/1b7d2e80db9faa586165c60e09096dbbfd483a64), LangChain, 10 de agosto de 2026: código citado. La [página del repositorio](https://github.com/langchain-ai/open_deep_research) muestra el aviso de archivo del 21 de agosto de 2026.
- [README](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/README.md) y [`src/legacy/legacy.md`](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/src/legacy/legacy.md), mismo commit: resultados, costos y versiones anteriores.
:::
