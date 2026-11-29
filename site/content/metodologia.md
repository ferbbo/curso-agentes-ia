---
resumen: La crítica al pedido original, las decisiones que salieron de ella y la evidencia detrás de la forma de enseñar.
---

Este curso nació de un pedido concreto: aprender a construir agentes con código, de punta a punta, con mucha práctica y usando closy-bot como referencia. Antes de escribir una línea se revisó ese pedido con ojo crítico. Esta página deja constancia de lo que se cambió y por qué, para que puedas juzgar el curso y mantenerlo.

## Lo que el pedido original no decía

| El pedido decía | El problema | Lo que hace el curso |
|---|---|---|
| «Todos los tipos de arquitecturas» | El campo cambia cada trimestre; un catálogo completo caduca antes de terminarlo | Una taxonomía estable (workflows frente a agentes, cuatro arquitecturas dominantes) y criterio para elegir, incluido cuándo no usar un agente |
| «Aprender a crear agentes» | No es verificable | Un resultado observable por parte y un [proyecto final](proyecto-final.md) con rúbrica |
| Construir, desplegar, producción | No mencionaba evaluar | Las pruebas son el contrato desde el laboratorio 1 y los evals tienen [módulo propio](m11-evals.md) |
| «Las mejores tecnologías» | Empuja a un curso sobre un framework, que caduca | Primero fundamentos sin framework; el mapa de frameworks llega en el [módulo 10](m10-frameworks-y-protocolos.md), cuando ya sabes qué te ahorran |
| RAG, guardas, contexto y routing como lista | Faltaban piezas de producción | Se añadieron diseño de herramientas, salidas estructuradas, humano en el circuito, memoria, MCP, observabilidad, confiabilidad, costos y despliegue |
| «Routing para elegir modelo barato o caro» | Es una parte de un tema mayor | Se trata como economía del agente: caché de prompt, cascadas, fallback y presupuestos ([módulo 13](m13-costos-y-routing.md)) |
| «Tres proyectos con las arquitecturas más usadas» | closy-bot ya cubre una | Los tres externos se eligieron para cubrir las otras: agente único, orquestador con subagentes y búsqueda agéntica |
| «Curso interactivo» en GitHub Pages | Un sitio estático no puede ejecutar agentes sin exponer claves | La interacción del sitio es de estudio (preguntas, trazas, repaso, progreso). Los agentes corren en tu máquina |

## Decisiones tomadas contigo

- **TypeScript.** Es tu lenguaje y el de closy-bot. Donde el ecosistema es de Python se dice, y un caso de estudio está en Python a propósito.
- **GroqCloud como proveedor.** El kit aísla al proveedor detrás de una interfaz (`ChatClient`): cambiarlo es reescribir un archivo.
- **closy-bot solo como caso de estudio.** Se lee, no se modifica durante el curso. Los laboratorios construyen un proyecto aparte, Mostrador, con el mismo dominio para que la transferencia sea directa. Modificar closy-bot es la opción recomendada del proyecto final.

## Cómo está diseñado y con qué evidencia

### Dos tercios del tiempo se pasan haciendo

Un metaanálisis de 225 estudios en ciencias e ingeniería encontró que el aprendizaje activo mejora el rendimiento y que con clase magistral la probabilidad de reprobar es 1,5 veces mayor. Por eso cada módulo dedica una o dos horas a la teoría y entre dos y cuatro al laboratorio.

### El reto va antes que la explicación

Intentar un problema antes de recibir la instrucción supera a recibir primero la instrucción, según un metaanálisis de 53 estudios sobre «fracaso productivo». El efecto exige conocimiento previo, y tú lo tienes: eres ingeniero. Cada página abre con un reto.

### La guía es opcional porque ya tienes experiencia

Las ayudas que sirven a un principiante estorban a quien ya tiene esquemas formados; se conoce como efecto de inversión por pericia. Aquí las pistas y las soluciones están plegadas, y un tramo de teoría que ya dominas se puede saltar.

### Recuperar y espaciar, las dos técnicas con mejor respaldo

De diez técnicas de estudio evaluadas en una revisión muy citada, solo dos obtuvieron utilidad alta: ponerse a prueba y distribuir la práctica en el tiempo. Releer y subrayar quedaron en utilidad baja. De ahí salen tres piezas del sitio:

- Los cuestionarios, con explicación en cada opción.
- El calentamiento de cada módulo, que pregunta por módulos anteriores.
- El [repaso espaciado](repaso.md), con intervalos crecientes de 1, 2, 4, 8 y 16 días. Los intervalos exactos son una decisión de diseño; la investigación solo fija que deben crecer.

### Leer y predecir antes de escribir

En enseñanza de la programación, predecir qué hace un código antes de ejecutarlo y ordenar líneas dadas (problemas de Parsons) tienen respaldo, aunque casi toda la evidencia es con principiantes. Por eso se usan en dosis pequeñas y solo donde el orden de las operaciones es la idea que hay que fijar, como en el loop del agente.

### Las pruebas son el contrato

Los laboratorios siguen el formato de cursos de sistemas como el 6.5840 del MIT: código de partida con lo repetitivo resuelto, hitos, pruebas automáticas que definen cuándo terminaste y la recomendación de escribir el código a mano.

### Lo que no se construyó

Sin servidor no hay foros, tabla de posiciones ni calificación de código en línea. Tampoco video. Las pruebas locales y las rúbricas de autoevaluación cubren esa parte.

## Cómo se construyó

1. **Investigación.** Siete líneas en paralelo: arquitecturas y patrones, tecnologías, RAG y memoria, producción, proyectos de código abierto, metodología didáctica y la API de Groq. Cada nota guarda sus fuentes.
2. **Análisis de closy-bot** sobre su código, separando lo que está en el código de lo que solo dicen sus documentos.
3. **Crítica del pedido** y temario refinado (la tabla de arriba).
4. **Motor del sitio y kit de laboratorios**, antes que el contenido, para que todas las páginas y laboratorios compartan formato y piezas.
5. **Redacción por módulos** contra una guía de autoría y un temario comunes.
6. **Verificación**: cada laboratorio pasa sus pruebas con la solución de referencia y falla con el código de partida; cada página compila sin avisos; el sitio se revisó en escritorio y en móvil.

## Límites que debes conocer

:::aviso Lo que no se pudo verificar al construir el curso
- **Las ejecuciones contra el modelo real.** El entorno donde se construyó no tenía clave de Groq ni salida a su API. Los scripts `run.ts` compilan y siguen la documentación, pero no se ejecutaron. Las pruebas con el modelo simulado sí.
- **El modelo local de embeddings** del módulo 8 no se pudo descargar en ese entorno. Su ruta en vivo tampoco se ejecutó.
- **La imagen Docker** del módulo 15 no se construyó.

Si algo de esto falla en tu máquina, el fallo es del curso: abre un issue en el repositorio.
:::

Además, este campo envejece rápido. Precios, nombres de modelos, versiones de librerías y el estado de los proyectos se verificaron en noviembre de 2026 y cada página enlaza sus fuentes. Lo que más dura es la primera mitad del curso; lo que primero caduca es el [módulo 10](m10-frameworks-y-protocolos.md) y la tabla de precios.

## Cómo mantenerlo

- El temario está en `site/TEMARIO.md` y las reglas de escritura en `site/AUTORIA.md`.
- El contenido es Markdown en `site/content/`. Se regenera con `pnpm build` desde la raíz y se publica con `pnpm publicar`.
- Los modelos por defecto están en `labs/kit/models.ts` y los precios en `labs/kit/pricing.ts` y `site/theme/datos.js`.

:::fuentes
- [Freeman et al. 2014, «Active learning increases student performance in science, engineering, and mathematics», PNAS](https://pubmed.ncbi.nlm.nih.gov/24821756/)
- [Sinha y Kapur 2021, «When problem solving followed by instruction works», Review of Educational Research](https://doi.org/10.3102/00346543211019105)
- [Kalyuga 2007, «Expertise reversal effect and its implications for learner-tailored instruction», Educational Psychology Review](https://link.springer.com/article/10.1007/s10648-007-9054-3)
- [Dunlosky et al. 2013, «Improving students' learning with effective learning techniques», Psychological Science in the Public Interest](https://pubmed.ncbi.nlm.nih.gov/26173288/)
- [Cepeda et al. 2008, «Spacing effects in learning», Psychological Science](https://pubmed.ncbi.nlm.nih.gov/19076480/)
- [Sentance, Waite y Kallia 2019, sobre PRIMM, Computer Science Education](https://qmro.qmul.ac.uk/xmlui/handle/123456789/57800)
- [Brown y Wilson 2018, «Ten quick tips for teaching programming», PLOS Computational Biology](https://journals.plos.org/ploscompbiol/article?id=10.1371/journal.pcbi.1006023)
- [Wilson 2019, «Ten quick tips for creating an effective lesson», PLOS Computational Biology](https://journals.plos.org/ploscompbiol/article?id=10.1371/journal.pcbi.1006915)
- [Greg Wilson, «Teaching Tech Together»](https://teachtogether.tech/en/index.html)
- [MIT 6.5840, guía de laboratorios](https://pdos.csail.mit.edu/6.824/labs/guidance.html)
- [Anthropic, «Building effective agents», diciembre de 2024](https://www.anthropic.com/engineering/building-effective-agents)
:::
