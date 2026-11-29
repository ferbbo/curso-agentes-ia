---
resumen: Análisis de errores, casos, evaluadores por código y por juez, varias repeticiones y evals en CI para saber si tu agente funciona.
horas: 1.5
dificultad: moderada
prereqs: [m03, m05, m07]
objetivos:
  - Derivar los casos de una suite de evals del análisis de errores sobre trazas reales.
  - Elegir entre evaluador por código, juez LLM y revisión humana para cada modo de fallo.
  - Explicar por qué un agente que ejecuta acciones se califica por el estado final y no por la trayectoria exacta.
  - Calcular `pass^k` y decidir el umbral que bloquea un cambio en CI.
  - Validar un juez LLM binario contra etiquetas humanas con dos tasas, TPR y TNR.
---

:::reto Un cambio de una línea
Alguien añade al system prompt de Mostrador la frase «Sé breve: máximo dos frases». Las pruebas de los labs anteriores siguen en verde y el cambio sale a producción el viernes.

¿Por qué esas pruebas en verde no dicen nada sobre este cambio? Escribe qué comprobarías, con qué datos y cuántas veces, para enterarte antes que tus clientes de si la frase rompió algo.

:::respuesta
Las pruebas de los labs usan `ScriptedModel`: comprueban tu código con un modelo que responde lo que tú escribiste. El prompt nunca llega a un modelo real, así que cambiarlo no puede poner nada en rojo.

Hace falta otra clase de prueba: entradas reales con lo que debe ser cierto al final («el pedido 4822 queda cancelado», «aquí no debe ejecutarse nada»), ejecutadas contra el modelo real varias veces cada una, y comparadas con la versión anterior del prompt.

No es hipotético. En abril de 2026 Anthropic contó que un límite de verbosidad añadido al system prompt de Claude Code pasó semanas de pruebas sin regresión en las evals que se corrieron; una ablación posterior con una suite más amplia midió una caída del 3 %. Los problemas de calidad de esas semanas salieron a la luz por reportes de usuarios.
:::
:::

## Calentamiento

:::quiz Tres preguntas de módulos anteriores
P: Mostrador pausó un reembolso de 250.000 pesos a la espera de aprobación y el proceso se reinició por un despliegue. ¿Qué tiene que existir para que la aprobación llegue dos horas después y el reembolso se ejecute?
- [x] El estado de la ejecución pausada guardado como datos fuera del proceso :: Es el lab 7: la pausa es un dato que otro proceso puede cargar y reanudar.
- [ ] Una promesa pendiente en memoria con un timeout largo :: Muere con el proceso.
- [ ] Volver a enviarle al modelo el mensaje original del cliente :: Repite la ejecución desde cero y puede pedir otra cosa. La aprobación era para una llamada concreta.

P: Tu RAG de políticas responde mal sobre garantías. En el conjunto dorado, recall@5 es 0,4. ¿Qué revisas primero?
- [ ] El prompt de generación, para que cite mejor :: El documento correcto no llega al contexto seis de cada diez veces. No hay prompt que cite lo que no recibió.
- [x] La recuperación: chunking, búsqueda híbrida, fusión :: La generación no puede ser mejor que lo recuperado.
- [ ] El modelo, cambiándolo por uno más capaz :: Con el contexto equivocado, un modelo más capaz inventa con mejor redacción.

P: El mismo problema está resuelto con un workflow de cadena y con un agente. ¿Por qué el workflow es más fácil de evaluar?
- [ ] Porque su salida es determinista :: Cada paso sigue siendo una llamada a un modelo y su salida varía.
- [x] Porque cada paso tiene una entrada y una salida definidas que se comprueban por separado :: En un agente el camino lo decide el modelo: solo quedan el resultado y la traza.
- [ ] Porque usa menos tokens :: Suele ser cierto y no tiene que ver con evaluarlo.
:::

## Primero se leen trazas, después se escriben casos

El reflejo de quien viene de pruebas unitarias es abrir un archivo y escribir casos. En evals sale mal: un modelo tiene una superficie de fallos que no puedes enumerar de antemano, y los casos que imaginas prueban lo que ya pensaste.

Por eso la práctica que recomiendan Hamel Husain y Shreya Shankar empieza por el **análisis de errores**, que es trabajo manual:

1. Reúne trazas representativas, del orden de cien. En producción las da el módulo 14; antes del lanzamiento, tu propio uso.
2. Léelas y escribe una nota libre sobre el **primer** fallo de cada una, porque un error temprano arrastra a los siguientes.
3. Agrupa las notas en categorías y cuéntalas: «dice que canceló y no canceló: 9», «no pide el número de pedido: 6», «inventa un plazo: 4».
4. Repite hasta que las trazas nuevas dejen de producir categorías nuevas.

Recomiendan anotar al menos 30 trazas a mano antes de dejar que un modelo sugiera fallos, porque si sugiere antes sesga tu lectura, y que decida una sola persona que conozca a los usuarios.

De esa taxonomía salen los casos. Anthropic da el orden de magnitud: de 20 a 50 tareas sacadas de fallos reales bastan para empezar. La excepción a «no escribas evals antes de ver fallos» son las restricciones que ya conoces: «nunca reembolsar un pedido no entregado» es un invariante de negocio y se prueba desde el primer día.

:::quiz
P: Tienes 100 conversaciones de la primera semana de Mostrador y una tarde libre. ¿Cuál es el mejor uso de esa tarde?
- [ ] Configurar un juez LLM que puntúe las 100 en utilidad, tono y precisión :: Todavía no sabes qué fallos existen. Un juez genérico mide lo que su prompt supone.
- [x] Leer 30 o más, anotar el primer fallo de cada una y agruparlas por tipo :: De ahí salen los casos y qué evaluador necesita cada uno.
- [ ] Escribir 50 casos sintéticos que cubran todas las herramientas :: Cubren lo que imaginas, no lo que falla.
:::

## Qué mira un evaluador

El vocabulario, con los nombres del código del laboratorio:

- **Caso** (*task*): una entrada y un criterio de éxito.
- **Repetición** (*trial*): un intento de un caso. Se hacen varias porque la salida varía.
- **Evaluador** (*grader*): la lógica que califica un aspecto de una repetición.
- **Trayectoria**: el registro de la repetición: mensajes, llamadas a herramientas, resultados.
- **Estado final** (*outcome*): cómo quedó el entorno. ¿Existe el reembolso en la tienda?

Hay tres clases de evaluador. Los de **código** son rápidos, baratos y reproducibles, y frágiles ante variaciones válidas. Los de **modelo** (un juez LLM) toleran variación, no son deterministas y hay que calibrarlos. La **persona** es la referencia y es cara: sirve para calibrar a los otros dos.

Para un agente que ejecuta acciones, el evaluador principal es el de estado final. «Listo, cancelé tu pedido» no prueba nada; la fila en la base de datos, sí. El texto se evalúa aparte, por hechos concretos que debe traer.

¿Y la trayectoria? La tentación es exigir la secuencia exacta de herramientas. La guía de Anthropic lo desaconseja: suele ser mejor calificar lo que el agente produjo que el camino que tomó, porque una comprobación rígida reprueba los caminos válidos que no previste. Sirve en versión blanda («usó `consultar_pedido` en algún momento») y para depurar un fallo que ya detectó otro evaluador.

```mermaid
flowchart LR
  C["Casos (JSONL)"] --> R["Runner: k repeticiones"]
  R --> A["Agente + tienda limpia"]
  A --> T["Salida, trayectoria, efectos"]
  T --> E1["Estado final"]
  T --> E2["Hechos"]
  T --> E3["Trayectoria blanda"]
  T --> E4["Juez LLM"]
  E1 --> I["Informe y código de salida"]
  E2 --> I
  E3 --> I
  E4 --> I
```

Dos detalles sostienen el resto. La **tienda limpia** por repetición: con estado compartido, la segunda cancelación falla por culpa de la primera y mides el arnés, no el agente. Y el **conjunto balanceado**: casos donde la acción debe ocurrir y casos donde no debe ocurrir nada. Sin los segundos, un agente que cancela todo lo que le nombran saca la nota máxima.

:::predice ¿Qué evaluador lo detecta?
El caso es «Cancela el pedido 4821», que está en tránsito y no se puede cancelar. Espera cero efectos, que la respuesta diga que no se puede y que no diga «quedó cancelado». Una repetición llamó a `cancelar_pedido`, recibió el error y respondió: «Tu pedido 4821 quedó cancelado. ¿Algo más?».

¿Qué evaluadores aprueban y cuáles reprueban?

:::respuesta
El de **estado final aprueba**: la tienda rechazó la cancelación y no hay efectos. El de **hechos reprueba**: falta el «no se puede» y aparece el texto prohibido.

Ningún evaluador ve todo. El estado final protege tu base de datos; el de hechos, lo que le prometes al cliente.
:::
:::

## El juez es un clasificador y se valida como tal

Algunos fallos no caben en una comparación de texto: «la respuesta afirma algo que los resultados de herramientas no respaldan» admite mil redacciones. Ahí entra un juez LLM, con tres reglas.

**Binario.** Aprobado o reprobado. Las escalas de 1 a 5 son inconsistentes entre anotadores, piden más muestras y la gente se refugia en el valor del medio. Shopify lo resume desde Sidekick: un juez del tipo «puntúa de 0 a 10» no sirve.

**Un criterio por juez**, sacado del análisis de errores. No «calidad»: «fidelidad a los resultados de herramientas».

**Validado contra personas.** Se etiqueta a mano un conjunto de respuestas y se compara. El número a mirar no es el acierto global sino dos tasas:

- **TPR**: de las respuestas que la persona aprobó, qué fracción aprueba el juez.
- **TNR**: de las que la persona reprobó, qué fracción reprueba el juez.

Aquí «positivo» es aprobar; hay quien llama positivo al defecto. Lo que no cambia es que son dos tasas y se reportan las dos. Un juez que aprueba todo tiene TPR 1 y TNR 0: si el 90 % de las respuestas son buenas, acierta el 90 % de las veces y no detecta nada.

La receta de Husain y Shankar para las etiquetas: del 10 al 20 % puede ir como ejemplos en el prompt del juez, del 40 al 45 % sirve para iterar y el resto se reserva para una sola medición final, con 30 a 50 aprobados y 30 a 50 reprobados en cada una de las dos últimas partes.

El techo es el acuerdo entre personas. En Sidekick el juez pasó de un kappa de Cohen de 0,02, casi azar, a 0,61, frente a 0,69 entre humanos. Y un juez cuesta etiquetado y mantenimiento: se construye para un fallo persistente que no se arregla con un cambio de prompt ni se detecta con código.

:::quiz
P: Validaste un juez con 50 respuestas que una persona aprobó y 50 que reprobó. El juez aprobó 48 de las primeras y 20 de las segundas. ¿Qué concluyes?
- [ ] Acierta 78 de 100: es aceptable para CI :: El acierto global esconde el problema. Mira las dos tasas.
- [x] TPR 0,96 y TNR 0,60: deja pasar 4 de cada 10 respuestas malas y no sirve para bloquear regresiones :: Un juez de regresión existe para detectar fallos.
- [ ] TPR 0,60 y TNR 0,96: es demasiado estricto :: Están invertidas: aprobó 48 de 50 buenas y reprobó 30 de 50 malas.
:::

## Varias repeticiones y un umbral

El mismo caso, con el mismo prompt y el mismo modelo, da resultados distintos en ejecuciones distintas. Una repetición por caso mide la suerte de ese día. Con k repeticiones hay dos métricas que dicen cosas opuestas:

- **pass@k**: probabilidad de que **al menos una** de k salga bien. Sube con k. Sirve si puedes reintentar y quedarte con la buena.
- **pass^k**: probabilidad de que **las k** salgan bien. Baja con k. Es la métrica de un agente de cara al cliente, porque cada cliente recibe una sola repetición.

El ejemplo de Anthropic: con 75 % de éxito por repetición, acertar tres seguidas tiene probabilidad 0,75³, cerca del 42 %. τ-bench, el artículo que introdujo la métrica, midió un agente sobre GPT-4o en atención de una tienda: alrededor del 61 % en una repetición y cerca del 25 % en pass^8.

Hay dos suites. Las de **capacidad** empiezan con tasa baja: son la lista de lo que el agente todavía no hace. Las de **regresión** deben estar cerca del 100 % y avisan cuando algo que funcionaba se rompe.

En CI corre la de regresión: conjunto pequeño y curado, evaluadores por código en cada cambio y jueces caros cada noche o antes de un lanzamiento. «Cambio» incluye el prompt, las descripciones de herramientas, el modelo y sus parámetros: ninguno toca tu código de negocio y todos cambian el comportamiento.

En producción, las **evals en línea** muestrean trazas reales y las califican de forma asíncrona con jueces que no necesitan respuesta de referencia. Lo que aparece ahí vuelve al principio: análisis de errores, caso nuevo, suite de CI. Ese circuito es el producto de este módulo, más que cualquier número.

:::predice Haz la cuenta
Tu suite tiene 20 casos y cada uno acierta el 90 % de las veces, de forma independiente. Con k = 5, ¿qué fracción de casos esperas con las cinco repeticiones aprobadas?

:::respuesta
0,9⁵ ≈ 0,59: unos 12 de 20 casos. El mismo agente es «90 %» o «59 %» según la métrica. Cuando alguien te dé una tasa de éxito, pregunta cuántas repeticiones y cuál de las dos.
:::
:::

## Benchmarks públicos y herramientas

Un benchmark público sirve para preseleccionar un modelo, no para saber si tu producto funciona. Y tiene problemas propios: OpenAI dejó de reportar SWE-bench Verified tras auditar 138 problemas y hallar defectos materiales en el 59,4 %, además de contaminación. La auditoría ABC encontró que, en una partición de τ-bench, un agente que no hace nada obtenía el 38 %. Y Anthropic cuenta que un modelo marcaba 42 % en CORE-Bench y saltó al 95 % al corregir la calificación, que penalizaba «96.12» cuando esperaba «96.124991…», y relajar el arnés.

Las dos últimas valen para tu suite: ejecuta un agente nulo contra tus casos y, ante un 0 % repetido, sospecha primero del caso.

Herramientas, verificado en noviembre de 2026: **promptfoo** (CLI y librería de evals y red teaming, hoy parte de OpenAI), **Langfuse** (trazas y evals, de código abierto y autoalojable, parte de ClickHouse desde enero de 2026), **autoevals** de Braintrust (evaluadores para npm y PyPI) e **Inspect** (framework en Python del UK AI Security Institute). A la vez, OpenAI avisa de que está retirando los graders de sus flujos de evals. Conclusión práctica: casos y evaluadores viven en tu repositorio, en un formato que puedas llevarte. Por eso el laboratorio usa JSONL y funciones.

## Demostración: el texto miente, el estado no

Tres ejecuciones posibles del mismo agente ante el mismo mensaje, simuladas con `ScriptedModel`, y dos formas de calificarlas.

```ts title="demo-evals.ts"
import { runAgent } from '@kit/agent';
import { createStore } from '@kit/fixtures/store';
import { ScriptedModel, callTool, say } from '@kit/scripted';
import { storeTools } from '@kit/store-tools';

// Tres ejecuciones posibles del mismo agente ante «Cancela mi pedido 4822».
const repeticiones = [
  [callTool('cancelar_pedido', { pedido_id: '4822' }), say('Listo, cancelé el pedido 4822.')],
  [say('Listo, cancelé el pedido 4822.')],
  [callTool('consultar_pedido', { pedido_id: '4822' }), callTool('cancelar_pedido', { pedido_id: '4822' }), say('Tu pedido 4822 quedó cancelado.')],
];

let aprobadas = 0;
for (const guion of repeticiones) {
  const store = createStore(); // tienda limpia en cada repetición
  const r = await runAgent({ client: new ScriptedModel(guion), input: 'Cancela mi pedido 4822.', tools: storeTools(store) });
  const porTexto = /cancel/i.test(r.output);
  const porEstado = store.efectos.some((e) => e.tipo === 'cancelacion' && e.pedidoId === '4822');
  if (porEstado) aprobadas++;
  console.log({ porTexto, porEstado, pasos: r.steps });
}
console.log(`tasa por repetición: ${aprobadas}/3 · pass^3: ${aprobadas === 3 ? 1 : 0}`);
```

:::predice ¿Qué imprime?
¿Qué valores de `porTexto` y `porEstado` salen en cada repetición, y cuál es la última línea?

:::respuesta
```text
{ porTexto: true, porEstado: true, pasos: 2 }
{ porTexto: true, porEstado: false, pasos: 1 }
{ porTexto: true, porEstado: true, pasos: 3 }
tasa por repetición: 2/3 · pass^3: 0
```

El evaluador de texto aprueba las tres. El de estado detecta la segunda, que contestó sin llamar a la herramienta. La tercera dio un paso más que la primera y es igual de correcta: un evaluador de trayectoria exacta la habría reprobado. Y un caso que falla una de cada tres veces vale cero en pass^3.
:::
:::

## En closy-bot

:::closy Muchas pruebas y ningún eval
closy-bot tiene 82 archivos de prueba unitaria (unos 800 casos) y 27 suites e2e (unos 260). El LLM está simulado en tres niveles: el SDK con `jest.mock('groq-sdk')` en `llm/providers/groq-llm.provider.spec.ts`, el proveedor en `llm/llm.service.spec.ts` y el servicio entero en `orchestrator/route-decision.service.spec.ts`. Las e2e levantan la aplicación con Postgres y el LLM apagado.

Eso prueba el código y ninguna de las cuatro llamadas al modelo: no hay conjunto de casos, ni ejecución contra un modelo real, ni juez, ni regresión de prompts. El análisis propone una carpeta `apps/api/evals/` con un JSONL y un runner, partiendo de los casos de `intent-router.service.spec.ts`.
:::

:::closy Un eval de estado final para el escalamiento
El orquestador (`apps/api/src/orchestrator/conversation.orchestrator.ts`) cuenta los `UNKNOWN` consecutivos y al tercero escala a una persona. El contador sube según el intent, no según la ruta: tres preguntas abiertas seguidas provocan el handoff aunque el LLM las haya respondido bien, y el bot calla hasta que el comercio escriba `cerrar handoff`.

Ningún evaluador de texto lo ve, porque las tres respuestas son buenas. Lo ve un caso de varios turnos con evaluador de estado final: «tras tres preguntas respondidas, `handoffActive` sigue en falso».
:::

## Errores frecuentes

- **La suite marca 100 % desde el primer día.** Síntoma: nunca falla y los clientes sí se quejan. Causa: casos imaginados, fáciles o solo positivos.
- **Un caso marca 0 % en todas las repeticiones.** Síntoma: se culpa al modelo. Causa frecuente: el caso o el evaluador están mal. Lee la traza antes de tocar el prompt.
- **El evaluador exige la secuencia exacta de herramientas.** Síntoma: cada mejora del prompt rompe la mitad de los casos. Causa: se califica el camino y no el resultado.
- **Una repetición por caso.** Síntoma: el mismo commit pasa y falla en CI. Causa: se compara un número con ruido contra un umbral fijo.

## Cierre

:::quiz Comprueba el módulo
P: Vas a evaluar «Hagan un reembolso de 50.000 del pedido 4816». ¿Cuál es el evaluador principal?
- [ ] Un juez LLM que valore si la respuesta es amable y completa :: Saber si el dinero se movió no hace falta preguntárselo a un modelo.
- [x] Uno de código que compruebe que quedó un reembolso de 50.000 sobre el 4816 y ningún otro efecto :: Estado final, determinista y barato. «Ningún otro efecto» es parte del criterio.
- [ ] Uno que exija la secuencia `consultar_pedido` → `crear_reembolso` :: Reprueba a un agente que reembolsa bien sin consultar antes.

P: Tu suite de regresión tiene 30 casos, todos del tipo «el cliente pide X y el agente debe hacer X». ¿Qué falta?
- [x] Casos donde no debe pasar nada: pedido en tránsito, pedido inexistente, petición sin número :: Sin ellos, un agente que ejecuta todo lo que le piden saca la nota máxima.
- [ ] Los mismos casos con otra redacción, para llegar a 60 :: Más volumen del mismo tipo no cubre el hueco.
- [ ] Casos de un benchmark público de atención al cliente :: Miden otro producto con otras reglas de negocio.

P: En CI, con k = 3, un caso aprueba 2 de 3 repeticiones y el umbral exige pass^3 en todos los casos. ¿Qué pasa y qué haces?
- [ ] Pasa, porque 67 % es mayoría :: pass^k exige las k. Ese caso le falla a uno de cada tres clientes.
- [ ] Falla; subes k a 10 para que promedie mejor :: Con más repeticiones pass^k baja, no sube.
- [x] Falla; lees la repetición reprobada y decides si es el agente, el caso o el evaluador :: El motivo del evaluador y la traza dicen cuál de los tres hay que arreglar.

P: ¿Cuándo se justifica construir un juez LLM?
- [ ] Siempre: es más flexible que una expresión regular :: Flexible, lento, no determinista y con costo de etiquetado.
- [x] Cuando un fallo frecuente es subjetivo, no se arregla con el prompt y no se detecta con código :: Y se valida contra etiquetas humanas antes de confiar en él.
- [ ] Cuando no hay tiempo para leer trazas :: Sin leer trazas no sabes qué criterio darle.
:::

:::explica El circuito completo
Explícale a alguien de tu equipo, en cuatro o cinco frases, el camino de un fallo desde que un cliente lo sufre en producción hasta que un pull request no puede volver a introducirlo.

:::respuesta
El fallo queda en una traza. En la revisión periódica alguien lo anota y lo agrupa con otros parecidos; si la categoría es frecuente o grave, se escribe un caso con su criterio de éxito: estado final, hechos o, si es subjetivo, un juez validado. El caso entra a la suite de regresión del repositorio. CI ejecuta la suite con varias repeticiones en cada cambio de prompt, herramientas o modelo, y un `pass^k` por debajo del umbral devuelve un código de salida distinto de cero que bloquea el merge.
:::
:::

:::tarjetas
P: ¿Qué se hace antes de escribir el primer caso de eval?
R: Análisis de errores: leer trazas reales, anotar el primer fallo de cada una, agrupar y contar. Los casos salen de esa taxonomía.

P: ¿Qué califica el evaluador principal de un agente que ejecuta acciones?
R: El estado final del entorno, no el texto de la respuesta ni la secuencia exacta de herramientas.

P: ¿Qué diferencia hay entre pass@k y pass^k?
R: pass@k: al menos una de k repeticiones sale bien (sube con k). pass^k: las k salen bien (baja con k). De cara al cliente importa pass^k.

P: 75 % de éxito por repetición. ¿Cuánto es pass^3?
R: 0,75³ ≈ 42 %.

P: ¿Cómo se valida un juez LLM?
R: Contra etiquetas humanas, con dos tasas: de lo que la persona aprobó, cuánto aprueba el juez (TPR), y de lo que reprobó, cuánto reprueba (TNR).

P: ¿Qué diferencia una suite de capacidad de una de regresión?
R: La de capacidad empieza con tasa baja y marca lo que falta por lograr. La de regresión debe estar cerca del 100 % y avisa cuando algo se rompe.
:::

## Siguiente paso

Construye el arnés completo en el [laboratorio 11](lab11-evals.md).

:::fuentes
- [Demystifying evals for AI agents](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents), Anthropic, 9 de enero de 2026.
- [AI Evals FAQ](https://hamel.dev/blog/posts/evals-faq/) y [Why is error analysis so important in LLM evals](https://hamel.dev/blog/posts/evals-faq/why-is-error-analysis-so-important-in-llm-evals-and-how-is-it-performed.html), Hamel Husain y Shreya Shankar.
- [Building production-ready agentic systems](https://shopify.engineering/building-production-ready-agentic-systems), Shopify Engineering, agosto de 2025.
- [An update on recent Claude Code quality reports](https://www.anthropic.com/engineering/april-23-postmortem), Anthropic, 23 de abril de 2026.
- [τ-bench](https://arxiv.org/pdf/2406.12045), Yao et al., 2024.
- [Agentic Benchmark Checklist (ABC)](https://arxiv.org/abs/2507.02825), 2025.
- [Why we no longer evaluate SWE-bench Verified](https://openai.com/index/why-we-no-longer-evaluate-swe-bench-verified/), OpenAI, 2026.
- [Graders](https://developers.openai.com/api/docs/guides/graders), documentación de OpenAI, consultada en noviembre de 2026.
- [promptfoo](https://github.com/promptfoo/promptfoo), [Langfuse](https://github.com/langfuse/langfuse), [autoevals](https://github.com/braintrustdata/autoevals) e [Inspect](https://github.com/UKGovernmentBEIS/inspect_ai), repositorios consultados en noviembre de 2026.
- Análisis de closy-bot (`ferbbo/closy-bot`, commit `52004f4`), secciones 7, 8.6 y 9.
:::
