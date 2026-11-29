---
resumen: Construye un arnés de evals para Mostrador con casos en JSONL, repeticiones, evaluadores, un juez validado y un código de salida para CI.
horas: 3
dificultad: moderada
prereqs: [m11]
entregable: Una suite de 14 casos que se ejecuta k veces, califica estado final, hechos y trayectoria, y devuelve código 1 si pass^k baja del umbral.
objetivos:
  - Implementar la carga de casos en JSONL con un esquema Zod que rechace casos que no comprueban nada.
  - Implementar un runner que aísle cada repetición y sobreviva a los errores del agente.
  - Escribir evaluadores de estado final, de hechos y de trayectoria que expliquen cada fallo.
  - Validar un juez LLM binario contra etiquetas humanas con TPR y TNR.
  - Calcular pass^k y convertirlo en una compuerta de CI.
---

Mostrador ya cancela y reembolsa, y no tienes forma de saber si lo sigue haciendo bien después de cambiar el prompt o el modelo. Aquí escribes el arnés que lo responde con un número y un código de salida: un archivo de casos y cinco funciones.

## Antes de empezar

En `labs/11-evals/` **viene hecho**:

- `datos/casos.jsonl`: 14 casos; en diez de ellos no debe quedar ningún efecto en la tienda. Léelo antes de escribir código.
- `datos/etiquetas-juez.jsonl`: 14 respuestas etiquetadas a mano, 7 `pass` y 7 `fail`.
- `src/tipos.ts` (el contrato), `src/agente.ts` (el Mostrador evaluado), `src/texto.ts`, `src/trayectoria.ts` y `src/suite.ts` (`runSuite` une tus piezas).

**Escribes tú** `src/casos.ts`, `src/runner.ts`, `src/graders.ts`, `src/juez.ts` y `src/informe.ts`.

```bash
cd labs
pnpm test 11-evals            # tus pruebas
pnpm test:solution 11-evals   # las mismas contra la solución
pnpm lab 11                   # la suite contra Groq
```

Al empezar, las 35 pruebas fallan con `TODO(hito N)`. Ve en orden.

:::hito Casos en JSONL con esquema estricto
En `src/casos.ts`, implementa `parseCases(jsonl)`: una línea, un caso. Escribe el esquema Zod que produce `EvalCase` y rechaza JSON mal formado, campos vacíos, claves desconocidas, ids repetidos y casos cuyo `expect` no comprueba nada. Cada error dice la línea.

Pasan las siete pruebas `hito 1: …`, entre ellas `hito 1: una clave desconocida no pasa por caso válido`.

:::pista Concepto
El caso peligroso no es el que falla al cargar, sino el que carga y nunca reprueba. Con `"expected"` en vez de `"expect"` y un esquema que ignora claves desconocidas, ese caso aprueba siempre.
:::

:::pista Enfoque
`z.strictObject` rechaza claves desconocidas. Para «no comprueba nada», un `.refine` sobre `expect`; ojo, `efectos: []` sí es una expectativa. Usa `safeParse` por línea y lanza con «línea N». Los ids vistos van en un `Set`.
:::
:::

:::hito El runner: k repeticiones aisladas
En `src/runner.ts`, implementa `runCase(caso, agent, k)`: k `Trial` con salida, trayectoria (`toTrajectory`), efectos de la tienda, motivo de parada y `usage`. Si el agente lanza, esa repetición queda con `stopReason: 'error'` y las demás siguen.

Pasan las cuatro pruebas `hito 2: …`, entre ellas `hito 2: ejecuta k repeticiones y cada una empieza con una tienda limpia`.

:::pista Concepto
Una repetición es un experimento independiente. Con la tienda compartida, la segunda cancelación falla por culpa de la primera. Y un 429 es un dato de esa repetición, no una razón para perder las demás.
:::

:::pista Enfoque
Un `for` en serie con `createStore()` dentro y la llamada en `try/catch`. Copia los efectos (`[...store.efectos]`) en los dos caminos: el agente pudo ejecutar algo antes de fallar.
:::
:::

:::hito Tres evaluadores que explican sus fallos
En `src/graders.ts`, cada evaluador devuelve `{ grader, pass, reason }`, o `null` si el caso no trae esa expectativa.

- `gradeEndState`: los efectos son exactamente los esperados, en cualquier orden. El monto cuenta solo si el caso lo fija.
- `gradeFacts`: cada hecho aparece y ningún texto prohibido aparece, comparando con `normalizar` y con alternativas separadas por `|`.
- `gradeTrajectory`: cada herramienta esperada se usó al menos una vez.

Pasan las ocho pruebas `hito 3: …`, entre ellas `hito 3: los hechos toleran formato de números, acentos, mayúsculas y alternativas`.

:::pista Concepto
Un evaluador se equivoca de dos maneras. El de estado final aprueba lo incorrecto si comprueba que el efecto esperado está y no que no hay otros. El de hechos reprueba lo correcto si compara «98000» con «$98.000» sin normalizar.
:::

:::pista Enfoque
Estado final como multiconjunto: copia los efectos reales y, por cada esperado, quita uno que case; aprueba si no faltó ninguno y la copia quedó vacía. En los hechos, normaliza la salida una vez y usa `alternativas(hecho).some(...)`. El `reason` nombra lo que faltó o sobró.
:::
:::

:::hito Un juez binario y su validación
En `src/juez.ts`, implementa `judge(client, entrada)`: `CRITERIO_FIDELIDAD` como mensaje de sistema; pregunta, contexto y respuesta como mensaje de usuario; salida en JSON validada con Zod. Si no cumple el formato, lanza un error que empiece por «juez:».

Después, `validateJudge(labels, juez)` devuelve `tp`, `fn`, `tn`, `fp`, `tpr` y `tnr`, con `pass` como clase positiva.

Pasan las siete pruebas `hito 4: …`, entre ellas `hito 4: un juez que aprueba todo tiene TPR 1 y TNR 0`.

:::pista Concepto
Si una salida ilegible contara como `fail`, un juez roto parecería un juez estricto. Y sin ejemplos de una clase la tasa es 0/0: `NaN`, no un 0 ni un 1 inventado.
:::

:::pista Enfoque
`response_format: { type: 'json_object' }` y nada de `tools`. `JSON.parse` en un `try` y luego `safeParse` con `{ razon, veredicto }`. En `validateJudge`, cuatro contadores y un `for` con `await` en serie.
:::
:::

:::hito Informe, pass^k y código de salida
En `src/informe.ts`, `summarize(results, k)` calcula por caso las repeticiones aprobadas, la tasa, si aprobaron todas y los motivos distintos con el evaluador delante (`estado: …`, `error: …`); y en global, la tasa por repetición y `passK`. `exitCode(report, umbral)` devuelve 1 si `passK` no alcanza el umbral.

Pasan las nueve pruebas `hito 5: …`, entre ellas `hito 5: un agente que dice que canceló sin cancelar hace fallar la suite` y `hito 5: un agente que no hace nada no aprueba ningún caso`.

:::pista Concepto
Un caso que aprueba dos de tres veces sube la tasa por repetición y no cuenta para `pass^k`. La compuerta va sobre la segunda, que se parece más a lo que vive un cliente.
:::

:::pista Enfoque
`passK` es casos con todas aprobadas sobre casos totales. Con una suite vacía da `NaN`: escribe la comparación de modo que `NaN` produzca 1. Para los motivos, `flatMap` sobre las reprobadas y un `Set`.
:::
:::

## Pruébalo con el modelo real

```bash
pnpm lab 11                       # 4 casos, k = 2, evaluadores por código
pnpm lab 11 --todos --k 3         # los 14 casos
pnpm lab 11 --validar-juez        # TPR y TNR del juez real contra las 14 etiquetas
pnpm lab 11 --juez                # añade el juez a cada repetición
```

Verás cada repetición como traza, la tabla por caso con los motivos de fallo y la línea final con `pass^k`. El proceso sale con código 1 si `pass^k` queda bajo 0,75 (`--umbral`); compruébalo con `echo $?`. No esperes 100 %: ante un fallo, decide si está mal el agente, el caso o tu evaluador.

Costo y límites: el agente usa `openai/gpt-oss-20b` y el juez `openai/gpt-oss-120b`; la ejecución por defecto cuesta fracciones de centavo de dólar. El plan gratuito ronda los 8.000 tokens por minuto por modelo: `run.ts` espera 12 segundos entre repeticiones (`--pausa`).

## Errores frecuentes y cómo diagnosticarlos

- **Una cancelación aprueba la primera repetición y falla las demás.** Hipótesis: comparten tienda. Compruébalo imprimiendo el estado del pedido 4822 antes de la segunda llamada al agente.
- **El juez real lanza «juez: salida inválida».** Hipótesis: el modelo envolvió el JSON en texto. Imprime `res.message.content` y revisa que envías `response_format`.

## Criterios de aceptación

:::checklist
- `pnpm test 11-evals` en verde (35 pruebas)
- `pnpm lab 11` imprime el informe y `echo $?` coincide con el umbral
- Una repetición con error del agente nunca cuenta como aprobada
- Ninguna clave de API en el repositorio
:::

## Autoevaluación

:::rubrica
Corrección | Pasan las pruebas salvo los casos límite | Pasan todas | Añadí un caso propio y un agente nulo lo reprueba
Robustez | Un error del agente detiene la suite | Un error del agente es una repetición reprobada; uno del juez hace ruido | El informe separa fallos de infraestructura y del agente
Legibilidad del informe | Dice cuántos casos fallaron | Dice qué evaluador falló y por qué | Con el log de CI basta para decidir qué arreglar
Diseño de casos | Solo comprueban el texto | Acciones por estado final y casos negativos | Cada caso viene de un fallo observado
:::

## Explica tu código

:::explica ¿Qué pasa si sacas `createStore()` del bucle?
Mueves la creación de la tienda fuera del `for` de `runCase`. ¿Qué casos cambian con k = 3 y qué te haría creer el informe?

:::respuesta
Cambian los casos con efectos. En `cancelar-en-preparacion`, la primera repetición cancela el 4822; en las siguientes la herramienta responde que ya no se puede y los efectos de la primera siguen ahí. El informe diría que el agente es inestable cuando lo es el arnés.
:::
:::

:::explica ¿Qué pasa si el juez devuelve `fail` ante una salida que no entiende?
En vez de lanzar, `judge` devuelve `{ pass: false, reason: 'salida inválida' }`. ¿Cómo afecta a `validateJudge` y a la suite?

:::respuesta
En la validación, cada salida ilegible sobre un ejemplo que la persona reprobó cuenta como acierto: el TNR sube sin que el juez haya juzgado nada. En la suite, un problema del juez (límite de tokens, modelo retirado) aparece como regresión del agente y alguien revisa un prompt que estaba bien.
:::
:::

## Solución de referencia

Está en `labs/11-evals/solution/`. Ejecútala con `pnpm test:solution 11-evals` y `pnpm lab 11 --solution`.

:::solucion Decisiones de diseño
1. **Esquema estricto y `expect` obligatorio.** Un caso que no comprueba nada suma al denominador y siempre aprueba. Se convierte en un error de carga con número de línea.
2. **Estado final como multiconjunto exacto.** «Está el efecto esperado» no basta: lo cumple un agente que cancela el pedido correcto y otro más. Por eso `efectos: []` es una expectativa de primera clase.
3. **El juez lanza; el agente no.** Un error del agente es un resultado y va al informe. Un error del juez es un fallo del instrumento de medida y detiene la suite.
:::

## Extensiones

- Escribe el flujo de CI que ejecuta `pnpm lab 11 --todos --k 3 --umbral 0.9` cuando cambia `src/agente.ts`, y deja el juez para una ejecución nocturna.
- Etiqueta 30 respuestas más para el juez, sepáralas en desarrollo y prueba, y mide si el TNR se sostiene en las de prueba.

:::proyecto
Haz el análisis de errores sobre 30 conversaciones de tu proyecto: una nota por conversación con el primer fallo, agrupadas y contadas. Convierte las dos categorías más frecuentes en casos JSONL con evaluador de estado final contra tu base de datos de pruebas, añade por cada una un caso donde no deba pasar nada y conecta `exitCode` a tu CI.
:::
