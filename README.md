# Agentes con código

Curso práctico para construir agentes de IA en TypeScript, del primer loop a producción. Sin constructores visuales.

**Sitio del curso:** https://ferbbo.github.io/curso-agentes-ia/

## Qué hay aquí

| Carpeta | Contenido |
|---|---|
| `labs/` | Un laboratorio por carpeta, con código de partida (`src/`), pruebas (`test/`) y solución de referencia (`solution/`). `labs/kit/` tiene las piezas comunes. |
| `site/` | El contenido del curso en Markdown (`site/content/`), el tema y el generador estático. |
| `docs/` | El sitio generado (no se versiona en `main`; se publica en la rama `gh-pages`). |

## Empezar

Necesitas Node 22 o superior y pnpm 10.

```bash
pnpm install
cd labs
pnpm test kit              # siete pruebas en verde: el entorno sirve
cp .env.example .env       # pon tu clave de GroqCloud
pnpm lab 01 --solution     # primera llamada real al modelo
```

Después abre el sitio y sigue desde «Preparación y forma de trabajo».

## Comandos de los laboratorios (desde `labs/`)

```bash
pnpm test 03-loop            # tus pruebas
pnpm test:solution 03-loop   # las mismas pruebas contra la solución
pnpm lab 03                  # tu código contra el modelo real
pnpm typecheck
```

## Regenerar el sitio

```bash
pnpm build      # site/content/*.md → docs/
pnpm preview    # http://localhost:4173
pnpm publicar   # genera y sube docs/ a la rama gh-pages
```

Las reglas para escribir contenido están en `site/AUTORIA.md` y el temario en `site/TEMARIO.md`.

## Publicar en GitHub Pages

El sitio se sirve desde la rama `gh-pages`. Si Pages no está activo en el repositorio: Settings → Pages → «Deploy from a branch» → rama `gh-pages`, carpeta `/ (root)`.

## Estado de verificación

Las pruebas de todos los laboratorios pasan con la solución de referencia usando un modelo simulado. Las ejecuciones contra la API real de Groq (`pnpm lab NN`) no se pudieron ejecutar en el entorno donde se construyó el curso. El detalle está en la página «Por qué el curso es así».
