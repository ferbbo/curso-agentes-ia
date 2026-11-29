# Guía de autoría

Cómo se escribe una página y un laboratorio de «Agentes con código». Quien edite contenido debe leer esto entero antes de tocar nada.

## A quién le escribes

A una persona ingeniera de software sénior (JavaScript, TypeScript, Node, React) que nunca ha construido un agente. Sabe qué es un webhook, una cola, una prueba unitaria y un patrón de puertos y adaptadores. No necesita que le expliques programación; necesita modelos mentales nuevos y práctica.

- Español de Colombia, tratando de «tú», en caja de frase (solo la primera palabra en mayúscula en títulos).
- Términos técnicos en inglés cuando así aparecen en el código y la documentación (`tool calling`, `prompt caching`, `handoff`); se explican la primera vez.
- Sin emoji. Sin entusiasmo de mercadeo («potente», «revolucionario», «increíble»). Sin frases de relleno.
- Analogías con lo que ya sabe: puertos y adaptadores, máquinas de estados, colas, idempotencia, circuit breakers.
- **No inventes datos.** Toda cifra, versión, precio, nombre de modelo o afirmación sobre un proyecto sale de las notas de investigación o de algo que verificaste, y lleva su enlace en `:::fuentes`. Si un dato no está verificado, no se escribe. Nunca «por confirmar».
- Lo que cambia rápido (precios, ids de modelos, versiones) se marca con «verificado en noviembre de 2026».

## Archivos

| Qué | Dónde |
|---|---|
| Página de teoría | `site/content/mNN-….md` (el nombre exacto está en `site/curso.json`) |
| Página de laboratorio | `site/content/labNN-….md` |
| Código del laboratorio | `labs/NN-nombre/` (la carpeta exacta está en `site/curso.json`, campo `carpeta`) |

No crees páginas que no estén en `site/curso.json`. No edites `site/build.mjs`, `site/theme/**`, `site/curso.json`, `labs/kit/**`, `labs/package.json` ni los archivos de configuración.

## Front matter

```yaml
---
resumen: Una frase (máx. 160 caracteres) que diga qué se aprende o se construye.
horas: 1.5            # teoría: 1 a 2; laboratorio: 2 a 4
dificultad: moderada  # fácil | moderada | difícil
prereqs: [m02]        # ids de curso.json
entregable: Texto corto de lo que queda hecho (solo laboratorios).
objetivos:
  - Verbo observable + qué (3 a 5). «Implementar…», «Explicar por qué…», «Elegir entre…».
---
```

El título sale de `curso.json`; no pongas `# título` en el contenido. Usa solo `##` y `###`.

## Plantilla de una página de teoría (1.800 a 2.600 palabras sin contar código)

En este orden. La regla: nada entra si no sirve al laboratorio o al cuestionario de cierre.

1. **`:::reto`** inicial. Un problema realista que se intenta resolver antes de leer (diseñar, predecir o decidir). Con `:::respuesta` modelo.
2. **`## Calentamiento`** (desde el módulo 2). Un `:::quiz` de 3 preguntas sobre módulos anteriores, mezcladas. Usa el temario para saber qué se vio.
3. **Modelo mental**: de 3 a 5 secciones `##`, cada una de 300 a 500 palabras. En total, como máximo 5 a 7 conceptos nuevos. Al menos un diagrama `mermaid` en la página. Cada sección termina con una microactividad: un `:::quiz` de 1 o 2 preguntas, un `:::predice` o una `:::traza`.
4. **Demostración**: código real en TypeScript, corto, con un `:::predice` antes de mostrar qué pasa. Usa el kit (`@kit/...`) y la tienda Café Altura.
5. **`:::parsons`** si el orden de las operaciones es parte de lo que se aprende (opcional, máximo uno).
6. **`## En closy-bot`**: uno o dos bloques `:::closy` que conectan el tema con el código real del caso de estudio. Solo hechos que estén en el análisis de closy-bot, con ruta de archivo.
7. **`## Errores frecuentes`**: de 3 a 5, cada uno con síntoma y causa.
8. **`## Cierre`**: un `:::quiz` de 4 a 6 preguntas, uno o dos `:::explica`, y `:::tarjetas` con 5 a 8 tarjetas.
9. **`## Siguiente paso`**: una línea con el enlace al laboratorio.
10. **`:::fuentes`**: lista de enlaces realmente usados, con fecha de la fuente si se conoce.

## Plantilla de una página de laboratorio (900 a 1.500 palabras)

1. **Contexto**: dos o tres frases con el problema real y el resultado observable.
2. **`## Antes de empezar`**: qué se entrega hecho y qué escribes; los comandos; qué fallo inicial esperar.
3. **De 3 a 5 bloques `:::hito`**. Cada uno dice qué implementar, en qué archivo, qué pruebas pasan a verde (por nombre) y trae dos `:::pista` progresivas (primero conceptual, luego de enfoque). No pegues la solución en el hito.
4. **`## Pruébalo con el modelo real`**: `pnpm lab NN`, qué deberías ver y una nota de costo y límites.
5. **`## Errores frecuentes y cómo diagnosticarlos`**: síntoma → hipótesis → cómo comprobarla.
6. **`## Criterios de aceptación`**: un `:::checklist` (pruebas en verde, límites respetados, sin secretos en el repositorio…).
7. **`## Autoevaluación`**: un `:::rubrica` de 4 ejes (corrección, robustez, legibilidad de trazas, diseño de prompts y herramientas, o los que apliquen).
8. **`## Explica tu código`**: dos o tres `:::explica` del tipo «¿qué pasa si…?».
9. **`## Solución de referencia`**: dónde está, cómo ejecutarla (`pnpm test:solution NN-nombre`) y, dentro de `:::solucion`, las dos o tres decisiones de diseño que importan.
10. **`## Extensiones`** opcionales y un bloque **`:::proyecto`** con la tarea de transferencia al proyecto propio.

## Bloques disponibles

Los bloques abren con `:::nombre título opcional` y cierran con `:::` en una línea sola. Se pueden anidar (`:::respuesta` dentro de `:::reto`, `:::pista` dentro de `:::hito`). No pongas bloques dentro de listas.

### Notas

```
:::clave Título opcional
Idea que hay que llevarse.
:::
```

Variantes: `:::nota` (aclaración), `:::aviso` (riesgo, error caro), `:::clave` (idea central), `:::closy` (conexión con closy-bot), `:::proyecto` (transferencia a tu proyecto).

### Plegables

`:::pista Título`, `:::solucion Título`, `:::detalle Título`. Contenido en Markdown normal.

### Actividades de respuesta abierta

`:::reto Título`, `:::predice Título`, `:::explica Título`. Llevan dentro un `:::respuesta`:

```
:::predice ¿Qué imprime?
(código o pregunta)

:::respuesta
(respuesta modelo)
:::
:::
```

### Cuestionario

```
:::quiz Título opcional
P: ¿Texto de la pregunta con `código`?
- [ ] Opción incorrecta :: Por qué no. Explica el malentendido.
- [x] Opción correcta :: Por qué sí.
- [ ] Otra incorrecta :: Por qué no.

P: Siguiente pregunta…
:::
```

Exactamente una correcta por pregunta. Toda opción lleva explicación después de ` :: `. De 3 a 4 opciones. Las opciones se barajan solas. Las preguntas piden aplicar o decidir, no recordar definiciones. Una pregunta puede llevar un bloque de código entre `P:` y las opciones solo si es de una línea en `código en línea`; para código largo usa `:::predice`.

### Tarjetas de repaso

```
:::tarjetas
P: Pregunta corta.
R: Respuesta de una o dos frases.

P: …
R: …
:::
```

### Parsons (ordenar líneas)

```
:::parsons Ordena el cuerpo del loop
línea en el orden correcto 1
línea 2
línea 3
:::
```

Entre 4 y 8 líneas, sin líneas repetidas ni vacías.

### Traza paso a paso

Una línea por paso con el actor al inicio. Actores: `usuario`, `sistema`, `modelo`, `llamada`, `resultado`, `humano`, `codigo`. Una línea `? pregunta :: respuesta` antes de un paso hace una pausa para predecir.

```
:::traza Un turno con herramienta
usuario: ¿Hay filtros para V60?
? ¿Qué hará el modelo con esta pregunta? :: Pedir la herramienta de catálogo; no conoce el inventario.
modelo: Busco en el catálogo.
llamada: buscar_productos({"consulta":"filtros v60"})
resultado: [{"sku":"FIL-V60-100","stock":44}]
modelo: Sí, hay filtros cónicos 02 en caja de 100.
:::
```

### Hitos, listas de verificación y rúbricas

```
:::hito Título del hito
Qué hacer. Las pruebas `hito 1: …` pasan a verde.

:::pista Concepto
…
:::
:::

:::checklist
- `pnpm test 03-loop` en verde
- Ningún secreto en el repositorio
:::

:::rubrica
Corrección | descriptor inicial | descriptor sólido | descriptor ejemplar
Robustez | … | … | …
:::
```

### Componentes

`:::widget selector-patron` y `:::widget costos` (cierran con `:::`). Úsalos solo donde el temario lo indica.

### Fuentes

```
:::fuentes
- [Título de la fuente](https://…), autor u organización, fecha.
:::
```

### Código y diagramas

- Vallas con lenguaje: `ts`, `bash`, `json`, `sql`, `yaml`, `diff`, `python`, `http`, `dockerfile`, `text`. Título opcional: ` ```ts title="labs/03-loop/src/index.ts" `.
- Diagramas con ` ```mermaid `. Solo `flowchart` y `sequenceDiagram`. Pon entre comillas dobles toda etiqueta que tenga paréntesis, comas, dos puntos o signos: `A["runAgent()"]`. No uses colores ni `classDef`: el tema los pone. Máximo unos 10 nodos.
- Enlaces internos por nombre de archivo: `[el laboratorio](lab03-loop.md)`, con ancla si hace falta.

## Código de laboratorio

```
labs/NN-nombre/
  src/         código de partida: lo dado está resuelto; lo que se escribe lanza `throw new Error('TODO(hito N): …')`
  solution/    solución de referencia con los mismos archivos y exports que src/
  test/        pruebas Vitest; importan SIEMPRE de `../src/...`
  run.ts       ejecución contra el modelo real (opcional si el lab no tiene parte en vivo)
  README.md    cinco líneas: qué es, enlace a la página del curso y comandos
```

Reglas:

- **Las pruebas son el contrato.** Sin red, sin clave de API, sin esperas de más de un segundo, deterministas. El modelo se simula con `ScriptedModel` de `@kit/scripted`. Cada prueba se llama `hito N: …` para poder citarla en la página.
- `pnpm test:solution NN-nombre` debe pasar al 100 %. `pnpm test NN-nombre` debe **fallar por los `TODO`**, no por errores de sintaxis o de tipos. `pnpm typecheck` debe pasar con `src/` y `solution/`.
- Pocas líneas y mucha decisión: la solución completa no supera unas 250 líneas. El código repetitivo va resuelto en `src/`.
- Importa el kit con `@kit/...`: `types`, `scripted`, `tools`, `agent`, `tokens`, `groq`, `models`, `pricing`, `lab`, `store-tools`, `fixtures/store`, `fixtures/politicas`. Léelo antes de escribir. Si te falta algo, ponlo dentro de la carpeta del lab; no toques el kit.
- No añadas dependencias. Las instaladas están en `labs/package.json`.
- Identificadores de código en inglés (`runAgent`, `ChatClient`); nombres de herramientas, datos del dominio, textos al usuario y comentarios en español.
- Cada laboratorio es autónomo: no importa código de otros laboratorios. Si necesitas algo de un lab anterior, usa la versión del kit o inclúyelo resuelto en `src/`.
- `run.ts` usa `GroqClient` (`@kit/groq`), `MODELOS` (`@kit/models`), `cargar` y `traza` (`@kit/lab`). Debe funcionar con `pnpm lab NN` y con `pnpm lab NN --solution`.

## Comprobación antes de entregar

```bash
cd site && node build.mjs --solo mNN-nombre      # sin avisos
cd site && node build.mjs --solo labNN-nombre    # sin avisos
cd labs && pnpm test:solution NN-nombre          # todo verde
cd labs && pnpm test NN-nombre                   # rojo por los TODO
cd labs && pnpm typecheck                        # sin errores en tus archivos
```

No ejecutes `node build.mjs` sin `--solo`: reescribe `docs/` y otras personas pueden estar trabajando a la vez.
