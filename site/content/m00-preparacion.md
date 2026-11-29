---
resumen: Deja el entorno funcionando, haz tu primera llamada real al modelo y aprende cómo se trabaja cada módulo.
horas: 1.5
dificultad: fácil
objetivos:
  - Instalar el repositorio de laboratorios y ejecutar sus pruebas
  - Configurar tu clave de GroqCloud sin exponerla
  - Explicar el ciclo de trabajo de un módulo y por qué está en ese orden
---

:::reto Escribe tu punto de partida
Describe en cinco líneas un agente que te gustaría tener en producción. Qué recibe, qué hace por su cuenta, qué no debería hacer nunca sin que una persona lo apruebe, y cómo sabrías que funciona bien.

No hay respuesta correcta todavía. Vas a volver a este texto en el [proyecto final](proyecto-final.md) y lo vas a corregir con lo que aprendas.

:::respuesta
Compara tu texto con estas cuatro preguntas, que son las que el curso te enseña a responder con código:

1. **¿Quién decide el camino?** Si puedes escribir los pasos de antemano, es un workflow. Si los decide el modelo sobre la marcha, es un agente.
2. **¿Qué puede tocar?** La lista de herramientas y sus permisos define el daño máximo posible.
3. **¿Cuándo se detiene?** Tope de pasos, de costo y de tiempo, y los puntos donde espera a una persona.
4. **¿Cómo lo mides?** Un conjunto de casos con resultado esperado que corre en cada cambio.

Si tu descripción no responde alguna, anótalo. Es normal: son los módulos 1, 2, 3 y 11.
:::
:::

## Qué necesitas

| Qué | Versión | Para qué |
|---|---|---|
| Node.js | 22 o superior | Ejecutar los laboratorios |
| pnpm | 10 | Instalar dependencias (`npm install -g pnpm`) |
| Git | cualquiera reciente | Clonar y versionar tu avance |
| Cuenta de GroqCloud | plan gratuito | El modelo de lenguaje de los laboratorios |
| Espacio en disco | cerca de 1 GB | Dependencias, incluido el modelo local de embeddings del módulo 8 |

No necesitas Docker ni una base de datos instalada. Los laboratorios de RAG usan PostgreSQL embebido en el propio proceso de Node.

## Instala el repositorio

```bash
git clone https://github.com/ferbbo/curso-agentes-ia.git
cd curso-agentes-ia
pnpm install
cd labs
pnpm test kit
```

El último comando ejecuta las pruebas del kit compartido. Debes ver siete pruebas en verde. Si es así, tu entorno sirve para todos los laboratorios.

:::nota Qué hay en el repositorio
- `labs/`: un laboratorio por carpeta, más `labs/kit/` con las piezas comunes (cliente del modelo, modelo simulado para pruebas, datos de la tienda).
- `site/`: el contenido de este sitio en Markdown y el generador que lo convierte en HTML.
- `docs/`: aparece cuando generas el sitio con `pnpm build`. La versión publicada vive en la rama `gh-pages`.
:::

## Configura tu clave de Groq

1. Crea una cuenta en [console.groq.com](https://console.groq.com) y genera una clave en la sección de API keys.
2. Copia el archivo de ejemplo y pega la clave:

```bash
cp .env.example .env
# edita .env y completa GROQ_API_KEY=
```

3. Haz tu primera llamada real:

```bash
pnpm lab 01 --solution
```

Ese comando ejecuta la solución de referencia del primer laboratorio contra el modelo. Si ves una respuesta y una línea con tokens y costo, todo funciona.

:::aviso La clave no se sube al repositorio
El archivo `.env` está en `.gitignore`. Nunca pegues una clave en el código, en una prueba ni en una captura de pantalla. Si se filtra, revócala en la consola de Groq y crea otra. El manejo de secretos en producción se trata en el [módulo 15](m15-despliegue.md).
:::

### Los límites del plan gratuito

El plan gratuito de Groq alcanza para todo el curso, con una condición: tiene un tope de tokens por minuto bajo, de unos 8.000 por modelo según la documentación consultada en noviembre de 2026. Por eso:

- Todas las pruebas de los laboratorios corren **sin red**, con un modelo simulado. No gastan cuota ni dinero.
- Solo los comandos `pnpm lab NN` llaman al modelo real, con prompts cortos.
- Si recibes un error 429, espera un minuto. Aprenderás a manejarlo con reintentos en el [módulo 14](m14-observabilidad-y-confiabilidad.md).

Los límites cambian: revisa los tuyos en la consola de Groq.

## Cómo se trabaja un módulo

Cada módulo tiene una página de teoría de una a dos horas y un laboratorio de dos a cuatro. El orden dentro del módulo es siempre el mismo y no es casual.

```mermaid
flowchart LR
  R["Reto: lo intentas antes de leer"] --> T["Teoría en tramos cortos con preguntas"]
  T --> L["Laboratorio con pruebas"]
  L --> C["Cierre: cuestionario y explicación"]
  C --> S["Repaso espaciado en los días siguientes"]
```

1. **Reto inicial.** Intentas resolver un problema antes de que te expliquen cómo. Equivocarte aquí prepara el terreno: después la explicación responde una pregunta que ya te hiciste.
2. **Teoría en tramos.** Secciones cortas, cada una con una pregunta, una predicción o una traza para recorrer paso a paso. Si ya dominas un tramo, sáltalo: el cuestionario de cierre te dirá si podías.
3. **Laboratorio.** Aquí ocurre la mayor parte del aprendizaje. Las pruebas definen cuándo terminaste.
4. **Cierre.** Un cuestionario con explicación en cada opción y una o dos preguntas para responder con tus palabras.
5. **Repaso.** Las tarjetas del módulo entran a tu [repaso espaciado](repaso.md) cuando marcas la página como completada. Cinco minutos al día.

Las razones de este diseño, con sus fuentes, están en [Por qué el curso es así](metodologia.md).

## Cómo funciona un laboratorio

Cada carpeta de `labs/` tiene la misma forma:

```text
labs/03-loop/
  src/        tu código. Lo repetitivo viene resuelto; lo que escribes lanza un error TODO.
  test/       las pruebas. Son el contrato: no las edites.
  solution/   la solución de referencia.
  run.ts      ejecución contra el modelo real.
```

Y se trabaja con tres comandos, desde `labs/`:

```bash
pnpm test 03-loop            # tus pruebas: empiezan en rojo y terminan en verde
pnpm lab 03                  # tu código contra el modelo real
pnpm test:solution 03-loop   # las mismas pruebas contra la solución de referencia
```

La página de cada laboratorio divide el trabajo en hitos. Cada hito dice qué pruebas deben pasar y trae pistas plegadas, de menos a más explícitas.

:::clave Escribe el código de los laboratorios a mano
Un asistente de programación resuelve cualquiera de estos laboratorios en segundos, y no aprenderías nada. Úsalo para que te explique un error o una API. El código que las pruebas piden, escríbelo tú. La solución de referencia es para comparar después de intentarlo, no antes.
:::

### Por qué las pruebas usan un modelo simulado

Un modelo real responde distinto cada vez, tarda y cuesta. Para probar tu loop, tus herramientas y tus límites no lo necesitas: basta un objeto que devuelva respuestas escritas de antemano y registre qué le pidieron. Eso es `ScriptedModel`, del kit:

```ts title="labs/kit/kit.test.ts (fragmento)"
const modelo = new ScriptedModel([
  callTool('consultar_pedido', { pedido_id: '4821' }),
  say('Llega el 3 de diciembre.'),
]);
const r = await runAgent({ client: modelo, input: '¿Cuándo llega el 4821?', tools });

expect(r.steps).toBe(2);
expect(modelo.calls[1].messages.at(-1)).toMatchObject({ role: 'tool' });
```

Probar la **calidad** de las respuestas del modelo real es otro problema, y tiene su propio módulo: el [11, sobre evals](m11-evals.md).

## El proyecto y el caso de estudio

Los laboratorios construyen por partes **Mostrador**, el asistente de una tienda ficticia de café de especialidad llamada Café Altura. Tiene catálogo, pedidos, clientes y políticas, y reglas de negocio que obligan a pensar: un pedido solo se cancela antes del despacho, y un reembolso grande necesita aprobación de una persona.

En paralelo, cada módulo mira cómo resuelve el mismo tema **closy-bot**, un bot real de comercio conversacional por WhatsApp. No lo vas a modificar durante el curso: lo vas a leer. Al final tiene su propio [caso de estudio](caso-closy-bot.md), junto a tres proyectos de código abierto con arquitecturas distintas.

## Un ritmo que funciona

- Sesiones de 60 a 90 minutos, repartidas en varios días. Un laboratorio sale mejor en dos sesiones que en una maratón.
- El curso completo son unas 100 horas: 27 de teoría, 48 de laboratorio, 10 de casos de estudio y 14 de proyecto final. Con cinco o seis horas a la semana, entre cuatro y cinco meses.
- Si necesitas una ruta corta, haz la parte 1, los módulos 5, 11 y 12 y el caso de closy-bot.
- Puedes detenerte al final de cualquier parte: cada una deja algo que funciona.
- Tu avance se guarda solo en este navegador. Expórtalo de vez en cuando desde [Tu progreso](progreso.md).

## Lista de arranque

:::checklist m00-arranque
- `pnpm test kit` muestra siete pruebas en verde
- `labs/.env` existe, tiene tu clave y no aparece en `git status`
- `pnpm lab 01 --solution` devuelve una respuesta del modelo
- Guardaste tu respuesta al reto inicial
- Abriste `labs/kit/types.ts` y leíste los tipos `Message`, `ChatRequest` y `ChatClient`
:::

:::fuentes
- [Documentación de GroqCloud: modelos](https://console.groq.com/docs/models) y [límites de uso](https://console.groq.com/docs/rate-limits), consultadas el 29 de noviembre de 2026.
:::
