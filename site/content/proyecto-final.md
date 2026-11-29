---
resumen: Lleva un agente a producción en tu propio proyecto, con evals, guardas, trazas, routing de modelos y aprobación humana, y defiende el diseño.
horas: 14
dificultad: difícil
objetivos:
  - Convertir una ruta de un sistema real en un agente acotado, con herramientas y condiciones de parada
  - Medir el cambio con evals antes y después, y usarlas como compuerta en CI
  - Proteger el agente con mínimo privilegio, guardas y una aprobación humana para la acción con efecto
  - Operarlo con trazas, presupuesto de costo, routing de modelos y un plan de rollback
---

El proyecto final no trae conceptos nuevos. Te pide juntar los laboratorios en un sistema que atiende a personas reales y dejar por escrito por qué lo diseñaste así. Calcula entre 12 y 15 horas en varias sesiones. Antes de empezar, relee tu texto del reto del [módulo 0](m00-preparacion.md): al final lo vas a corregir.

## Dos caminos

**Recomendado: extender closy-bot en una rama.** Hoy un mensaje que el router no entiende termina en un texto fijo o en una respuesta generada sin contexto ([caso de estudio](caso-closy-bot.md)). Conviertes esa ruta `UNKNOWN` en un agente acotado: un loop de tool calling que consulta catálogo, carrito, pedidos y preguntas frecuentes con los servicios que ya existen, y que escala a una persona cuando no puede resolver. Checkout y pago siguen siendo flujos deterministas.

**Alternativa: terminar Mostrador como servicio desplegado.** Tomas el servicio del [laboratorio 15](lab15-despliegue.md) y le montas el agente de Café Altura con todo lo de la parte 5. Las etapas son las mismas: donde dice «closy-bot», lee «tu servicio».

:::aviso Rama y flag desde el primer commit
Nada toca `main` ni el tráfico real hasta la última etapa. La ruta nueva nace apagada y se enciende por comercio.
:::

## Qué entregas

1. Una rama con el agente, sus pruebas deterministas (modelo simulado) y sus evals (modelo real).
2. `DISENO.md`: qué decide el modelo y qué decide el código, herramientas y permisos, condiciones de parada, modelo de amenazas y umbrales de evals con su justificación.
3. Un informe de evals: línea base y resultado final sobre el mismo conjunto de casos.
4. La traza exportada de una conversación completa, con el costo de cada turno.
5. `OPERACION.md`: cómo se enciende, se apaga y se revierte, y qué mirar cuando falla.
6. La rúbrica diligenciada y tus cuatro respuestas de defensa.

## Alcance mínimo

Sin esto el proyecto no está terminado:

- Un agente en una sola ruta, con herramientas de lectura, una sola herramienta con efecto, tope de pasos y presupuesto de tokens.
- Identificadores de comercio y de cliente puestos por el servidor, nunca por el modelo.
- Evals versionadas en CI, con un umbral que tú eliges y justificas.
- Una aprobación humana antes de la acción con efecto.
- Trazas con un id por turno y costo por comercio.
- Un flag de apagado y un fallback determinista probado.

## Alcance extendido

Opcional. Cada extensión también hay que evaluarla.

- Búsqueda híbrida de catálogo y políticas como herramienta ([laboratorio 8](lab08-rag.md)).
- Memoria de largo plazo por cliente, aislada y con borrado ([laboratorio 9](lab09-memoria.md)).
- Las herramientas expuestas por un servidor MCP ([laboratorio 10](lab10-ai-sdk-y-mcp.md)).
- Un juez LLM binario validado contra tus etiquetas ([laboratorio 11](lab11-evals.md)).
- Proveedor de respaldo ante errores y timeouts ([laboratorio 13](lab13-routing.md)).

## Plan por etapas

Siete etapas en orden. No avances con un criterio en rojo.

:::hito Línea base medible
Antes de cambiar nada, mide lo que hay. En closy-bot corrige primero las dos brechas que falsean lo que ejecutas: los flags de LLM en `common/config/env.validation.ts` y el id del modelo. Luego etiqueta mensajes realistas con su resultado esperado y corre el sistema actual sobre ellos. Repasa los módulos [11](m11-evals.md) y [15](m15-despliegue.md).

:::checklist
- Con el flag en `false`, una prueba con el `ConfigModule` real comprueba que no se llama al modelo
- El id del modelo vive en un solo lugar y está vigente
- Casos versionados e informe de línea base guardado en la rama
:::
:::

:::hito Contexto real
Que el modelo reciba lo que necesita y nada más: historial reciente con roles, resumen y estado del carrito, dentro de un presupuesto. Repasa el [módulo 4](m04-contexto.md) y el [laboratorio 4](lab04-contexto.md).

:::checklist
- Una prueba sobre los argumentos del proveedor simulado confirma que llegan el historial con sus roles y el resumen
- El historial respeta un presupuesto de tokens, con prueba
- Instrucciones y herramientas forman un prefijo que no cambia entre turnos
:::
:::

:::hito Agente acotado en la ruta `UNKNOWN`
Amplía el puerto del proveedor para herramientas, escribe el registro y el loop en un módulo aparte y añade una ruta al router. Empieza con herramientas de lectura sobre lo que ya existe (`CatalogService.searchProducts`, `CartService.getCartSummary`, `PostSaleService.getOrderStatus`, `FaqFlow`) y una para pedir el handoff. Repasa los módulos [2](m02-tools-y-salidas-estructuradas.md) y [3](m03-loop-del-agente.md).

:::checklist
- Para por tope de pasos, presupuesto de tokens y cancelación, y siempre responde el fallback
- Un error de herramienta vuelve al modelo como observación y no rompe el turno
- Un argumento del modelo que apunte a otro comercio o cliente se ignora, con prueba
- Checkout y pago no están en el registro de herramientas
:::
:::

:::hito Evals del agente
Evalúa lo que el agente deja hecho, no lo bien que suena: estado final, hechos de la respuesta y trayectoria. Repasa el [módulo 11](m11-evals.md) y su [laboratorio](lab11-evals.md).

:::checklist
- Evaluador de estado final sobre los efectos en la base de datos
- Todo precio o disponibilidad de la respuesta aparece en algún resultado de herramienta
- Cada caso corre varias veces y reportas `pass^k`; justificas k y el umbral en `DISENO.md`
- CI falla por debajo del umbral
- Los casos de la línea base no empeoran
:::
:::

:::hito Guardas y aprobación humana
Escribe el modelo de amenazas antes que las defensas. Luego añade la herramienta con efecto y hazla pausar. En closy-bot el candidato natural es la confirmación de pago: el cliente crea una solicitud y solo el comando del comercio cambia el pedido. Repasa los módulos [7](m07-planes-y-humanos.md) y [12](m12-seguridad.md) y sus laboratorios.

:::checklist
- Suite de ataques versionada; cada ataque anota qué defensa lo detiene
- La autorización está dentro de la herramienta, no en el prompt
- Con contenido no confiable en el contexto, la herramienta con efecto queda bloqueada
- La pausa es un estado serializable que sobrevive a un reinicio; aprobar, rechazar y editar tienen prueba
:::
:::

:::hito Trazas, costo y routing de modelos
Instrumenta antes de optimizar. Después reparte: modelo rápido para clasificar, modelo capaz para el loop. Repasa los módulos [13](m13-costos-y-routing.md) y [14](m14-observabilidad-y-confiabilidad.md) y sus laboratorios.

:::checklist
- Cada llamada al modelo o a una herramienta es un span con el id del turno, sin datos personales en claro
- Con el presupuesto del comercio agotado, el proveedor recibe cero llamadas
- El timeout por llamada se cumple, probado con temporizadores simulados
- Los reintentos deciden por código de estado; un 400 o un 401 no se reintenta
:::
:::

:::hito Puesta en producción
El agente tarda más que un flujo: saca el trabajo de la petición del webhook. Repasa el [módulo 15](m15-despliegue.md) y su [laboratorio](lab15-despliegue.md).

:::checklist
- El webhook responde de inmediato y un worker procesa, con una ejecución por conversación
- Un mensaje cuyo procesamiento falla se reintenta sin duplicar efectos
- Flag por comercio: apagarlo no requiere desplegar
- Criterios de avance y de rollback del canary escritos antes de encender
:::
:::

## Rúbrica

Evalúate al terminar, con los entregables a la vista.

:::rubrica
Corrección medida con evals | Hay casos, pero sin línea base ni umbral | Línea base, umbral justificado y evals en CI | Además trayectoria, `pass^k` y casos tomados de fallos reales
Robustez | El loop termina en el camino feliz | Topes de pasos y tokens, errores de herramienta como observaciones, fallback probado | Reanuda tras una caída sin repetir efectos
Seguridad | Las reglas viven solo en el prompt | Mínimo privilegio, autorización dentro de la herramienta, ids del servidor, suite de ataques | Además contenido no confiable rastreado y aprobación humana con estado durable
Observabilidad | Logs sin correlación | Una traza por turno con spans de modelo y herramientas | Además costo por comercio y datos personales enmascarados
Costo | No sabes cuánto cuesta un turno | Costo por turno medido y presupuesto por comercio | Routing por paso y elección de modelo sustentada con tus evals
Operación | Se enciende y se apaga desplegando | Flag por comercio, fallback y rollback documentados | Canary con criterios escritos e incidente simulado resuelto con `OPERACION.md`
:::

## Preguntas de defensa

Respóndelas por escrito, como ante quien aprueba o rechaza el despliegue. Las respuestas modelo dicen qué debe contener una buena respuesta.

:::explica ¿Por qué un agente y no otro flujo?
Tu sistema ya resolvía casos con flujos deterministas. Justifica dónde pusiste la frontera.

:::respuesta
Nombra los casos que los flujos no cubrían, con datos de tu línea base, y por qué no se podían enumerar de antemano. Dice qué decide el modelo (qué consultar, en qué orden, cuándo parar) y qué sigue decidiendo el código (permisos, topes, toda acción con efecto). Reconoce el precio en latencia, costo y varianza.
:::
:::

:::explica ¿Qué es lo peor que puede pasar con un mensaje malicioso?
Describe el peor resultado posible y qué lo impide.

:::respuesta
Parte de lo que el agente puede tocar, no de lo que el prompt le prohíbe. Enumera qué datos privados ve, qué contenido no confiable lee y qué acciones con efecto tiene, y qué combinación está cortada por diseño. Cita defensas que no dependen del modelo: ids del servidor, autorización dentro de la herramienta, aprobación humana. «El system prompt lo impide» no es una defensa.
:::
:::

:::explica ¿Cómo sabes que mejoró y que no rompió nada?
Te piden evidencia de que el cambio vale el riesgo.

:::respuesta
Compara línea base y resultado actual sobre los mismos casos, separa los nuevos de los que ya pasaban y reporta varias repeticiones, no la mejor. Explica por qué ese umbral y qué pasa en CI si no se alcanza. Dice qué no miden tus evals todavía.
:::
:::

:::explica El proveedor de modelos falla de madrugada. ¿Qué ve el cliente y qué ves tú?
Recorre el incidente de principio a fin.

:::respuesta
El cliente recibe la respuesta determinista o el handoff, no un silencio. Tú ves en las trazas qué llamada falló, con qué código y para qué comercios. La respuesta dice qué se reintenta solo, cuándo deja de reintentarse, cómo se apaga la ruta sin desplegar y qué caso nuevo entra a las evals.
:::
:::

## Lista final antes de publicar

:::checklist
- Las pruebas deterministas y las evals pasan en CI sobre la rama
- Sin secretos ni datos personales reales en el repositorio, los casos de eval o las trazas
- La ruta del agente está apagada por defecto y encenderla es un cambio de configuración
- El id del modelo está en un solo lugar y comprobaste que sigue vigente
- `DISENO.md` y `OPERACION.md` describen lo que hay en la rama
- Cada umbral tiene una frase que explica por qué ese valor
- Reescribiste tu texto del módulo 0 con lo que ahora sabes
:::
