---
resumen: Cuatro patrones de workflow, las compuertas en código que van entre sus pasos y por qué se evalúan y operan con menos esfuerzo que un agente.
horas: 1.5
dificultad: moderada
prereqs: [m02, m03]
objetivos:
  - Elegir entre cadena, router, paralelización y evaluador-optimizador para un problema dado
  - Diseñar la compuerta en código que va entre dos llamadas al modelo
  - Explicar cómo decide un router híbrido con reglas, lista blanca y umbral de confianza
  - Calcular de antemano cuántas llamadas al modelo hace un workflow en el peor caso
---

:::reto Atiende estos mensajes sin un agente
A Mostrador le llegan mensajes como estos:

1. «¿Cuándo llega mi pedido 4821?»
2. «Hola, ¿hacen envío de filtros a Leticia?»
3. «Quiero cancelar el pedido 4822»
4. «Llevo una semana esperando y nadie me responde»
5. «Buenas, ¿cómo va mi pedido?»

El equipo propone «un agente con todas las herramientas». Diseña la alternativa: un camino fijo en código para cada mensaje. Marca dónde hace falta un modelo, dónde basta un `if` y qué pasa cuando el sistema duda.

:::respuesta
- **Un router** elige el camino. Los mensajes 1 y 3 traen palabras inequívocas: una tabla de frases con pesos los resuelve sin modelo. El 2 mezcla «envío» y «filtros»: solo ahí conviene un clasificador LLM.
- **Un camino por ruta.** Para el 1: extraer el número de pedido (modelo), consultar la tienda (código) y redactar con esos datos (modelo). Al 5 le falta el número: el código corta y lo pide.
- **Una salida segura.** El 4 no encaja en ninguna ruta: va a una persona, como todo lo que el clasificador no reconozca con confianza.

El modelo entiende texto libre y redacta; el resto lo hace mejor el código.
:::
:::

## Calentamiento

:::quiz Lo que ya viste
P: Tu loop recibe un mensaje con dos `tool_calls` y la segunda herramienta lanza una excepción. ¿Qué le devuelves al modelo?
- [x] Dos mensajes `tool`, cada uno con su `tool_call_id`; el segundo lleva el error como texto :: Todo `tool_call` necesita respuesta, y con un error accionable el modelo se corrige.
- [ ] Solo el resultado de la primera :: Dejas un `tool_call` sin pareja.
- [ ] Nada: propagas la excepción :: Un fallo de herramienta es una observación más.

P: En `json_schema` estricto, ¿cómo declaras con Zod un campo que a veces no existe?
- [ ] Con `.optional()` :: En modo estricto todos los campos van en `required`.
- [x] Con `.nullable()` :: El campo siempre viene, a veces con `null`.
- [ ] Lo dejas fuera del esquema :: Pierdes la validación justo en el dato incierto.

P: Alguien antepone la fecha y la hora al system prompt en cada llamada. ¿Qué efecto tiene?
- [ ] Ninguno: son pocos tokens :: Importa la posición, no el tamaño.
- [x] Rompe el prefijo estable y el prompt caching deja de aplicar :: La caché reutiliza un prefijo idéntico.
- [ ] Reduce el costo :: La hora no ahorra pasos.
:::

## Cuatro patrones, cuatro construcciones de control

En el [módulo 1](m01-que-es-un-agente.md) viste la distinción de Anthropic: en un workflow, modelos y herramientas se orquestan por caminos de código definidos de antemano; en un agente, el modelo dirige su propio proceso. Los cuatro patrones de workflow se leen mejor por la construcción de control que los implementa.

| Patrón | En tu código | Conviene cuando | Lo que pagas |
|---|---|---|---|
| Cadena | `await` tras `await`, con un `if` en medio | La tarea se descompone en subtareas fijas | Más latencia, a cambio de llamadas más fáciles |
| Router | Un `switch` | Hay categorías que se atienden mejor por separado | Clasificar mal manda todo por el camino equivocado |
| Paralelización | `Promise.all` y una función que agrega | Hay subtareas independientes o quieres varias miradas | El costo de todas las ramas |
| Evaluador-optimizador | Un `for` con tope | Hay criterios claros y la iteración mejora de forma medible | Varias llamadas por respuesta |

Los patrones se componen: una ruta del router puede terminar en una cadena. Quien decide el camino es siempre tu código. Para elegir entre arquitecturas, vuelve al selector de patrones del [módulo 1](m01-que-es-un-agente.md).

Fijar el camino hace que un workflow sea más fácil de evaluar y de operar que un agente:

- **El número de llamadas se conoce antes de ejecutar.** La cadena, 2; el router, 0 o 1; una votación de tres, 3; el evaluador con dos revisiones, 6. En un agente solo conoces el tope.
- **Cada paso se evalúa por separado.** El clasificador se mide con casos etiquetados, y reglas, compuertas y topes se prueban sin modelo.
- **El fallo tiene dirección.** La traza tiene siempre la misma forma: falló el primer paso cuya salida no cuadra con su entrada.

A cambio pierdes flexibilidad: un workflow solo recorre los caminos que escribiste.

:::quiz
P: Cada reseña nueva se revisa con tres criterios independientes: lenguaje ofensivo, datos personales y promesas que la tienda no hace. Se bloquea si cualquiera salta. ¿Qué patrón?
- [ ] Cadena :: Los criterios no dependen entre sí: sumas latencias sin ganar nada.
- [x] Paralelización, agregando con «basta que uno diga que sí» :: Subtareas independientes y una regla de agregación en código.
- [ ] Evaluador-optimizador :: No hay nada que corregir en bucle.
:::

## La cadena y sus compuertas

En una cadena, cada llamada procesa la salida de la anterior. Lo interesante es lo que pones entre ellas. Anthropic lo llama *gate*: una comprobación programática en un paso intermedio. Aquí la llamamos **compuerta**, y hace hasta tres cosas, todas en código:

- **Valida la forma.** La salida del paso anterior pasa por un esquema Zod, como cualquier dato que cruza un puerto de tu aplicación.
- **Trae hechos.** Con el número de pedido extraído, tu código consulta la tienda. El siguiente paso redacta con esos datos, no con lo que el modelo crea saber.
- **Corta.** Si falta un dato o no se cumple una regla de negocio, la cadena termina con una respuesta fija y la segunda llamada no se paga.

```mermaid
flowchart LR
  M["Mensaje"] --> E["Extraer: modelo"]
  E --> G{"Compuerta: código"}
  G -->|"hay pedido y existe"| R["Redactar: modelo"]
  G -->|"falta o no existe"| F["Respuesta fija"]
```

¿Por qué dos llamadas y no una? Porque cada una queda con una tarea más fácil y porque el punto intermedio es un lugar donde mirar. Si cada paso acertara el 95 % de las veces, tres pasos sin comprobaciones acertarían cerca del 86 % (0,95 × 0,95 × 0,95). La compuerta convierte parte de esos fallos silenciosos en paradas explícitas, que se cuentan y se corrigen.

:::traza La cadena ante un mensaje sin número de pedido
usuario: Buenas, ¿cómo va mi pedido?
modelo: {"pedido_id": null, "tema": "estado"}
? ¿Cuántas llamadas más al modelo hará la cadena? :: Ninguna. La compuerta ve que no hay número de pedido y corta.
codigo: compuerta: pedido_id es null → detener, motivo "sin_pedido"
codigo: respuesta fija: «Con gusto lo reviso. ¿Me das el número de tu pedido?»
:::

## El router: reglas, clasificador o las dos cosas

Un router clasifica la entrada y la dirige a un camino especializado. Con reglas cuesta cero llamadas, pero falla cuando el cliente no usa tus palabras. Un clasificador LLM entiende cualquier redacción, pero cuesta una llamada, puede inventar una etiqueta y puede ser manipulado. El híbrido usa cada uno donde rinde:

1. **Reglas con pesos.** El puntaje de una ruta es la suma de los pesos de sus frases que aparecen en el mensaje. Las reglas deciden solas si la mejor ruta supera un mínimo y le saca un margen a la segunda. El margen detecta la ambigüedad.
2. **Clasificador LLM, solo si las reglas dudan.** Devuelve una ruta y una confianza como salida estructurada.
3. **Compuertas sobre la propuesta.** La ruta debe estar en una **lista blanca** y la confianza debe llegar a un **umbral**. Si algo falla, incluida la llamada, el mensaje va a una persona.

```mermaid
flowchart TD
  T["Mensaje"] --> P["Puntaje por reglas"]
  P --> Q{"¿Mínimo y margen?"}
  Q -->|"sí"| H["Manejador de la ruta"]
  Q -->|"no"| C["Clasificador LLM"]
  C --> L{"¿Lista blanca y umbral?"}
  L -->|"sí"| H
  L -->|"no, ilegible o error"| U["Persona"]
```

Dos advertencias. La lista blanca no tiene por qué incluir todas las rutas: las que abren un flujo con efectos, como cancelar, pueden reservarse a una regla explícita. Y la confianza que declara un modelo no es una probabilidad calibrada: el umbral se ajusta con casos etiquetados ([módulo 11](m11-evals.md)), no a ojo. El mismo patrón sirve para elegir modelo en vez de camino ([módulo 13](m13-costos-y-routing.md)).

:::predice ¿Quién decide?
Con mínimo 4 y margen 2, las reglas puntúan así: «Quiero cancelar el pedido 4822» da `cancelacion` 5 y `pedido` 3; «Hola, ¿hacen envío de filtros a Leticia?» da `faq` 3 y `producto` 3.

¿Cuál llega al clasificador? Si este responde `{"ruta": "cancelacion", "confianza": 0.99}` y `cancelacion` no está en la lista blanca, ¿qué hace el router?

:::respuesta
El primero lo deciden las reglas: 5 supera el mínimo y le saca 2 a la segunda. El segundo llega al clasificador: ninguna ruta alcanza 4 y hay empate.

Con `cancelacion` y confianza 0,99, el mensaje va a una persona. La lista dice qué puede abrir el modelo, y eso no lo decide el modelo.
:::
:::

## Paralelizar y evaluar

**Paralelización** tiene dos variantes. Por *secciones*: subtareas independientes lanzadas a la vez. Por *votación*: la misma tarea varias veces, con prompts o criterios distintos. En las dos, la agregación es código: mayoría, «basta que uno diga que sí» o un mínimo de votos.

- El paralelismo vive en tu `Promise.all`. No depende de que el modelo emita varias llamadas a herramientas en un turno; los modelos GPT-OSS de Groq no lo hacen (documentación de Groq, verificado en noviembre de 2026).
- Cada rama captura su propio error: si una llamada falla, las demás siguen valiendo.
- La latencia es la de la rama más lenta; el costo y la cuota de tokens por minuto son la suma.
- El acuerdo entre votos es una señal de confianza que no depende de que el modelo se califique a sí mismo.

**Evaluador-optimizador** es un bucle: un modelo genera, otro evalúa y comenta, y el primero corrige. Según Anthropic vale la pena cuando hay criterios de evaluación claros y la iteración mejora el resultado de forma medible. Sus reglas de diseño:

- **Rúbrica explícita.** Criterios con nombre y un veredicto estructurado: aprobado o no, y qué criterio falló.
- **Contexto propio.** El evaluador ve el caso y el borrador, no el prompt del generador.
- **Tope de vueltas.** La condición de parada que no depende del modelo. Con dos revisiones, el peor caso son 6 llamadas.
- **Primero el código.** La guía del Claude Agent SDK pone las reglas bien definidas como la mejor retroalimentación y dice del juez LLM que en general no es muy robusto. La longitud se revisa con un `if`.

:::quiz
P: Tu evaluador devuelve texto libre en vez del veredicto en JSON. ¿Qué hace el bucle?
- [ ] Lo toma como aprobado :: Un veredicto ilegible no aprueba nada.
- [x] Termina sin aprobar y deja que quien llama decida :: Es la salida segura y acota el costo.
- [ ] Pide otra revisión al generador :: Sin comentarios, gastas una vuelta a ciegas.
:::

## Demostración: tres revisores en paralelo

Paralelización por secciones con el modelo simulado del kit, que aquí tarda 200 ms por llamada.

```ts title="revisar.ts"
import { ScriptedModel, say } from '@kit/scripted';
import type { ChatClient } from '@kit/types';

const CRITERIOS = [
  '¿Promete una fecha que no está en los hechos?',
  '¿Incluye datos personales de otro cliente?',
  '¿Ofrece un descuento?',
];

async function revisar(client: ChatClient, borrador: string) {
  const inicio = performance.now();
  const alertas = await Promise.all(
    CRITERIOS.map(async (criterio) => {
      try {
        const res = await client.chat({
          messages: [
            { role: 'system', content: `Responde solo SI o NO. ${criterio}` },
            { role: 'user', content: borrador },
          ],
        });
        return res.message.content?.trim().toUpperCase() === 'SI';
      } catch {
        return true; // un revisor caído cuenta como alerta: aquí lo seguro es no enviar
      }
    }),
  );
  return { bloquear: alertas.some(Boolean), ms: Math.round(performance.now() - inicio) };
}

const modelo = new ScriptedModel([say('NO'), say('NO'), say('SI')], { latencyMs: 200 });
console.log(await revisar(modelo, 'Tu pedido llega mañana y te damos 10 % de descuento.'), modelo.turns);
```

:::predice ¿Qué imprime?
Predice `bloquear`, el orden de magnitud de `ms` y el número de llamadas. Si la segunda llamada lanzara un error y las otras dijeran NO, ¿qué valdría `bloquear`?

:::respuesta
Imprime `{ bloquear: true, ms: 201 } 3`, con un par de milisegundos de variación. Tres llamadas que tardan lo que una, porque las promesas se crean antes de esperar a ninguna.

Con la segunda llamada caída, `bloquear` sigue en `true`: el `catch` devuelve una alerta. En la votación del laboratorio la misma falla vale como abstención, porque allí el camino seguro es otro: una persona.
:::
:::

## En closy-bot

:::closy El router de closy-bot es este diseño, con sus huecos a la vista
`apps/api/src/orchestrator/intent/intent-router.service.ts` puntúa 15 intents con frases de peso 1 a 5 (`keyword-configs.ts`): 5 puntos o más es confianza `HIGH`, 2 o más es `MED`, y si las dos mejores difieren en menos de 2 el resultado es `AMBIGUOUS`. Con `HIGH` o `MED`, `route-decision.service.ts` (L61–L148) ejecuta un flujo determinista sin modelo; con `UNKNOWN` o `AMBIGUOUS`, y si `LLM_INTENT_ASSIST` está activo, un LLM reclasifica contra una lista blanca de 10 intents. Si el LLM falla, el árbol sigue.

Tres diferencias con lo que vas a construir:

- Compara con `text.includes(phrase)`: «ver» casa dentro de «conversar».
- La salida del LLM es texto libre leído con `/intent:\s*(\w+)/i` y su confianza es siempre `MED`: no hay esquema ni umbral.
- En la lista blanca faltan `CONFIRM_PAYMENT`, `ORDER_STATUS` y `CREATE_TICKET`: el LLM no puede rescatar un mensaje de postventa.
:::

:::closy Lo transaccional nunca pasa por el modelo
El LLM de closy-bot solo clasifica y genera texto, en cuatro puntos con respaldo determinista. Precio, stock, carrito, pedido y pago los deciden el código y PostgreSQL. No hay paralelización ni evaluador: la salida solo pasa por 6 expresiones regulares (`llm/prompts/base-system-prompt.ts`, L61–L77). Más en el [caso de estudio](caso-closy-bot.md).
:::

## Errores frecuentes

- **Casi todo termina en `humano`.** Causa: un umbral de confianza o un mínimo de reglas puestos a ojo en vez de ajustados con casos etiquetados.
- **La cadena responde con datos inventados.** Causa: el redactor recibe el mensaje del cliente pero no los hechos que trajo la compuerta.
- **Un 429 en un voto tumba toda la votación.** Causa: `Promise.all` rechaza con el primer error; cada rama debe capturar el suyo.
- **El evaluador nunca aprueba.** Causa: una rúbrica vaga, o pedirle «mejorar» en vez de comprobar criterios.

## Cierre

:::quiz Comprueba lo aprendido
P: Llega un formulario de garantía en texto libre. Hay que extraer referencia y fecha de compra, comprobar la vigencia y redactar la respuesta. ¿Qué diseño?
- [x] Cadena: extraer, compuerta que calcula la vigencia en código, redactar :: Subtareas fijas, y la regla es aritmética de fechas.
- [ ] Un agente con herramientas de consulta y cálculo :: Los pasos son conocidos: la autonomía solo añade variabilidad.
- [ ] Evaluador-optimizador :: La vigencia se calcula; no hay nada que iterar.

P: Un router híbrido tiene una ruta que termina en una cadena de dos pasos. ¿Cuántas llamadas hace un mensaje en el peor caso?
- [ ] 2 :: Falta la del clasificador cuando las reglas dudan.
- [x] 3 :: Una del clasificador y dos de la cadena.
- [ ] No se sabe antes de ejecutar :: Sí se sabe: es lo que distingue a un workflow.

P: Tres clasificadores votan `faq`, `pedido` y una respuesta ilegible. La regla exige mayoría sobre el total. ¿Qué sale?
- [ ] `faq`, el primer voto válido :: El orden de llegada no es un criterio.
- [x] `humano`: ningún voto llega a dos de tres :: El voto ilegible es una abstención que sigue contando en el total.
- [ ] Se repite hasta que haya mayoría :: Eso es un bucle sin tope.

P: ¿Cuál es la señal para convertir un paso de tu workflow en un agente con loop?
- [ ] Que falle en algunos casos :: Primero se localiza y se corrige el paso que falla.
- [x] Que no puedas predecir cuántos pasos necesita :: Un problema abierto no cabe en un camino fijo.
- [ ] Que quieras respuestas más naturales :: Eso es redacción, no control.
:::

:::explica La lista blanca frente a la salida estructurada
Tu clasificador usa `json_schema` estricto. Un colega dice que entonces la lista blanca sobra. Explica por qué no.

:::respuesta
La salida estructurada garantiza la forma del dato; la lista blanca expresa un permiso. Es una decisión de negocio sobre qué caminos puede abrir el modelo, y puede ser un subconjunto de las rutas que existen. Además, el texto del cliente llega al clasificador y puede intentar manipularlo: si el permiso vive en código, el daño queda acotado.
:::
:::

:::tarjetas
P: ¿Qué construcción de control implementa cada patrón de workflow?
R: Cadena: secuencia con un `if`. Router: `switch`. Paralelización: `Promise.all` más agregación. Evaluador-optimizador: `for` con tope.

P: ¿Qué tres cosas hace una compuerta entre dos llamadas al modelo?
R: Valida la forma, trae hechos con código y corta con una respuesta fija si falta algo.

P: ¿En qué orden decide un router híbrido?
R: Reglas con mínimo y margen; si dudan, clasificador LLM; su propuesta pasa por lista blanca y umbral; lo demás va a una persona.

P: ¿Qué dos condiciones justifican un evaluador-optimizador?
R: Criterios de evaluación claros y una mejora medible al iterar.

P: ¿Cuántas llamadas hace, en el peor caso, un evaluador-optimizador con N revisiones?
R: 2N + 2: N + 1 borradores y N + 1 evaluaciones.
:::

## Siguiente paso

Construye los cuatro patrones en el [Lab 5. Cuatro workflows sobre el mismo problema](lab05-workflows.md).

:::fuentes
- [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents), Anthropic, 19 de diciembre de 2024.
- [Building agents with the Claude Agent SDK](https://claude.com/blog/building-agents-with-the-claude-agent-sdk), Anthropic, 29 de septiembre de 2025.
- [Tool use overview](https://console.groq.com/docs/tool-use/overview) y [Structured outputs](https://console.groq.com/docs/structured-outputs), GroqCloud, consultados en noviembre de 2026.
- closy-bot (`ferbbo/closy-bot`), commit `52004f4` del 26 de febrero de 2026; ver el [caso de estudio](caso-closy-bot.md).
:::
