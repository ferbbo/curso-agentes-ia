// Generador estático del curso. Convierte site/content/*.md en docs/*.html.
// Sin framework: markdown-it + shiki + un preprocesador de bloques `:::`.
// Uso: node build.mjs   (desde site/)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import MarkdownIt from 'markdown-it';
import matter from 'gray-matter';
import { createHighlighter } from 'shiki';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const CONTENIDO = path.join(RAIZ, 'content');
const TEMA = path.join(RAIZ, 'theme');
const SALIDA = path.join(RAIZ, '..', 'docs');
const curso = JSON.parse(fs.readFileSync(path.join(RAIZ, 'curso.json'), 'utf8'));

const avisos = [];
const avisar = (pagina, msg) => avisos.push(`[${pagina}] ${msg}`);

// ---------- utilidades ----------
const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slug = (s) =>
  String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
const hash = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 8);
const textoPlano = (html) =>
  html
    .replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

// ---------- resaltado ----------
const LENGUAJES = ['ts', 'tsx', 'js', 'json', 'jsonc', 'bash', 'sql', 'yaml', 'python', 'diff', 'markdown', 'http', 'dockerfile', 'toml', 'html', 'css', 'prisma', 'xml'];
const ALIAS = { typescript: 'ts', javascript: 'js', sh: 'bash', shell: 'bash', zsh: 'bash', yml: 'yaml', py: 'python', md: 'markdown', txt: 'text', console: 'bash', env: 'bash', docker: 'dockerfile' };
const resaltador = await createHighlighter({ themes: ['github-light', 'github-dark-dimmed'], langs: LENGUAJES });

// ---------- markdown ----------
const md = new MarkdownIt({ html: true, linkify: true, typographer: false });

md.renderer.rules.fence = (tokens, idx, _o, env) => {
  const t = tokens[idx];
  const info = (t.info || '').trim();
  let lang = (info.split(/\s+/)[0] || 'text').toLowerCase();
  const titulo = (info.match(/title="([^"]+)"/) || [])[1];
  if (lang === 'mermaid') {
    env.mermaid = true;
    return `<figure class="diagrama"><pre class="mermaid" data-fuente="${esc(t.content)}">${esc(t.content)}</pre></figure>\n`;
  }
  lang = ALIAS[lang] || lang;
  let cuerpo;
  if (LENGUAJES.includes(lang)) {
    cuerpo = resaltador.codeToHtml(t.content.replace(/\n$/, ''), {
      lang,
      themes: { light: 'github-light', dark: 'github-dark-dimmed' },
      defaultColor: false,
    });
  } else {
    if (lang !== 'text') avisar(env.pagina, `lenguaje de código sin resaltado: ${lang}`);
    cuerpo = `<pre class="shiki"><code>${esc(t.content.replace(/\n$/, ''))}</code></pre>`;
  }
  const cab = titulo ? `<figcaption>${esc(titulo)}</figcaption>` : '';
  return `<figure class="codigo" data-lang="${esc(lang)}">${cab}${cuerpo}<button class="codigo__copiar" type="button">Copiar</button></figure>\n`;
};

md.renderer.rules.heading_open = (tokens, idx, _o, env) => {
  const t = tokens[idx];
  const nivel = Number(t.tag.slice(1));
  const contenido = tokens[idx + 1]?.content || '';
  let base = slug(md.renderInline(contenido)) || 'seccion';
  let id = base;
  let n = 2;
  while (env.ids.has(id)) id = `${base}-${n++}`;
  env.ids.add(id);
  if (nivel === 2 || nivel === 3) env.toc.push({ nivel, id, texto: md.renderInline(contenido) });
  return `<${t.tag} id="${id}">`;
};

const linkOpenBase = md.renderer.rules.link_open || ((tokens, idx, o, _e, self) => self.renderToken(tokens, idx, o));
md.renderer.rules.link_open = (tokens, idx, o, env, self) => {
  const t = tokens[idx];
  const i = t.attrIndex('href');
  if (i >= 0) {
    let href = t.attrs[i][1];
    if (/^https?:\/\//.test(href)) {
      t.attrSet('target', '_blank');
      t.attrSet('rel', 'noopener');
    } else if (/\.md(#.*)?$/.test(href)) {
      const [arch, ancla] = href.split('#');
      const nombre = path.basename(arch, '.md');
      if (!env.archivos.has(nombre)) avisar(env.pagina, `enlace a página inexistente: ${href}`);
      t.attrs[i][1] = `${nombre}.html${ancla ? '#' + ancla : ''}`;
    }
  }
  return linkOpenBase(tokens, idx, o, env, self);
};
md.renderer.rules.table_open = () => '<div class="tabla"><table>\n';
md.renderer.rules.table_close = () => '</table></div>\n';

// ---------- preprocesador de bloques ----------
const CRUDOS = new Set(['quiz', 'tarjetas', 'parsons', 'traza', 'widget', 'checklist', 'rubrica']);

function parsear(src) {
  const raiz = { tipo: 'raiz', hijos: [] };
  const pila = [raiz];
  let valla = null;
  let crudo = null;
  const texto = (linea) => {
    const actual = pila[pila.length - 1];
    const ultimo = actual.hijos[actual.hijos.length - 1];
    if (ultimo && ultimo.tipo === 'texto') ultimo.valor += linea + '\n';
    else actual.hijos.push({ tipo: 'texto', valor: linea + '\n' });
  };
  for (const linea of src.split('\n')) {
    if (crudo) {
      if (/^:::\s*$/.test(linea)) {
        pila[pila.length - 1].hijos.push(crudo);
        crudo = null;
      } else crudo.crudo += linea + '\n';
      continue;
    }
    if (valla) {
      texto(linea);
      const m = linea.match(/^\s*(`{3,}|~{3,})\s*$/);
      if (m && m[1][0] === valla[0] && m[1].length >= valla.length) valla = null;
      continue;
    }
    const v = linea.match(/^\s*(`{3,}|~{3,})/);
    if (v) {
      valla = v[1];
      texto(linea);
      continue;
    }
    const abre = linea.match(/^:::\s*([a-zA-Z][\w-]*)\s*(.*)$/);
    if (abre) {
      const nodo = { tipo: 'bloque', nombre: abre[1].toLowerCase(), args: abre[2].trim(), hijos: [], crudo: '' };
      if (CRUDOS.has(nodo.nombre)) crudo = nodo;
      else {
        pila[pila.length - 1].hijos.push(nodo);
        pila.push(nodo);
      }
      continue;
    }
    if (/^:::\s*$/.test(linea)) {
      if (pila.length > 1) pila.pop();
      continue;
    }
    texto(linea);
  }
  return raiz;
}

const ETIQUETAS = {
  nota: 'Nota',
  aviso: 'Cuidado',
  clave: 'Idea clave',
  closy: 'En closy-bot',
  proyecto: 'Llévalo a tu proyecto',
};
const ACTIVIDADES = {
  reto: { tipo: 'Reto inicial', campo: 'Tu respuesta, antes de leer', boton: 'Comparar con la respuesta modelo' },
  explica: { tipo: 'Explícalo con tus palabras', campo: 'Tu explicación', boton: 'Comparar con la respuesta modelo' },
  predice: { tipo: 'Predice antes de ejecutar', campo: 'Tu predicción', boton: 'Revelar qué pasa' },
};
const ACTORES = {
  usuario: 'Usuario',
  sistema: 'Sistema',
  modelo: 'Modelo',
  llamada: 'Llamada a herramienta',
  resultado: 'Resultado',
  humano: 'Humano',
  codigo: 'Código',
};

function barajar(arr, semilla) {
  let s = parseInt(hash(semilla), 16);
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const a = arr.map((v, i) => ({ v, i }));
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  if (a.length > 1 && a.every((x, i) => x.i === i)) a.push(a.shift());
  return a.map((x) => x.v);
}

function render(nodo, env) {
  if (nodo.tipo === 'texto') return md.render(nodo.valor, env);
  if (nodo.tipo === 'raiz') return nodo.hijos.map((h) => render(h, env)).join('');
  const { nombre, args } = nodo;
  const hijos = () => nodo.hijos.map((h) => render(h, env)).join('');
  const nuevoId = (pref) => `${env.pagina}-${pref}${++env.contador}`;

  if (ETIQUETAS[nombre]) {
    return `<aside class="nota nota--${nombre}"><p class="nota__titulo">${md.renderInline(args || ETIQUETAS[nombre])}</p>${hijos()}</aside>\n`;
  }
  if (nombre === 'pista' || nombre === 'solucion' || nombre === 'detalle') {
    const pref = nombre === 'pista' ? 'Pista' : nombre === 'solucion' ? 'Solución' : '';
    const t = [pref, args].filter(Boolean).join(': ') || 'Detalle';
    return `<details class="plegable plegable--${nombre}"><summary>${md.renderInline(t)}</summary><div class="plegable__cuerpo">${hijos()}</div></details>\n`;
  }
  if (ACTIVIDADES[nombre]) {
    const a = ACTIVIDADES[nombre];
    const id = nuevoId('a');
    const cuerpo = nodo.hijos.filter((h) => !(h.tipo === 'bloque' && h.nombre === 'respuesta')).map((h) => render(h, env)).join('');
    const resp = nodo.hijos.filter((h) => h.tipo === 'bloque' && h.nombre === 'respuesta').map((h) => h.hijos.map((x) => render(x, env)).join('')).join('');
    if (!resp) avisar(env.pagina, `:::${nombre} sin :::respuesta`);
    return `<section class="actividad actividad--${nombre}" data-actividad="${id}">
<p class="actividad__tipo">${a.tipo}</p>${args ? `<p class="actividad__titulo">${md.renderInline(args)}</p>` : ''}
<div class="actividad__cuerpo">${cuerpo}</div>
<label class="actividad__campo"><span>${a.campo}</span><textarea rows="4" placeholder="Escribe aquí. Se guarda solo en este navegador."></textarea></label>
<button type="button" class="boton actividad__revelar">${a.boton}</button>
<div class="actividad__respuesta" hidden><p class="actividad__rotulo">Respuesta modelo</p>${resp}
<fieldset class="actividad__auto"><legend>¿Qué tan cerca estuviste?</legend>
<label><input type="radio" name="${id}" value="si"> Acerté</label>
<label><input type="radio" name="${id}" value="parcial"> En parte</label>
<label><input type="radio" name="${id}" value="no"> No</label></fieldset></div>
</section>\n`;
  }
  if (nombre === 'respuesta') return hijos();
  if (nombre === 'hito') {
    const id = nuevoId('h');
    env.hitos++;
    return `<section class="hito" data-hito="${id}"><header class="hito__cab"><h3 id="${id}">Hito ${env.hitos}. ${md.renderInline(args)}</h3><label class="hito__hecho"><input type="checkbox" data-check="${id}"> Hecho</label></header>${hijos()}</section>\n`;
  }
  if (nombre === 'fuentes') {
    return `<section class="fuentes"><h2 id="fuentes">Fuentes</h2>${hijos()}</section>\n`;
  }
  if (nombre === 'quiz') {
    const id = nuevoId('q');
    const preguntas = [];
    for (const l of nodo.crudo.split('\n')) {
      const p = l.match(/^P:\s*(.+)$/);
      const o = l.match(/^-\s*\[( |x|X)\]\s*(.+)$/);
      if (p) preguntas.push({ p: p[1], ops: [] });
      else if (o && preguntas.length) {
        const [txt, ...exp] = o[2].split(' :: ');
        preguntas[preguntas.length - 1].ops.push({ ok: o[1] !== ' ', txt, exp: exp.join(' :: ') });
      } else if (l.trim() && preguntas.length && !o) {
        const u = preguntas[preguntas.length - 1];
        if (u.ops.length) u.ops[u.ops.length - 1].exp += ' ' + l.trim();
        else u.p += '\n' + l;
      }
    }
    for (const q of preguntas) {
      if (q.ops.filter((o) => o.ok).length !== 1) avisar(env.pagina, `quiz: la pregunta «${q.p.slice(0, 40)}» debe tener exactamente una opción correcta`);
      if (q.ops.some((o) => !o.exp)) avisar(env.pagina, `quiz: opción sin explicación en «${q.p.slice(0, 40)}»`);
    }
    env.quizzes += preguntas.length;
    return `<section class="quiz" data-quiz="${id}">${args ? `<p class="quiz__titulo">${md.renderInline(args)}</p>` : ''}${preguntas
      .map(
        (q, i) => `<fieldset class="quiz__p" data-p="${i}"><legend>${md.render(q.p, { ...env, toc: [], ids: new Set() })}</legend>
${barajar(q.ops, id + i + q.p)
  .map((o) => `<button type="button" class="quiz__op" data-ok="${o.ok ? 1 : 0}"><span class="quiz__txt">${md.renderInline(o.txt)}</span><span class="quiz__exp" hidden>${md.renderInline(o.exp || '')}</span></button>`)
  .join('\n')}</fieldset>`,
      )
      .join('\n')}<p class="quiz__nota" aria-live="polite"></p></section>\n`;
  }
  if (nombre === 'tarjetas') {
    const cartas = [];
    let actual = null;
    for (const l of nodo.crudo.split('\n')) {
      const p = l.match(/^P:\s*(.+)$/);
      const r = l.match(/^R:\s*(.+)$/);
      if (p) cartas.push((actual = { p: p[1], r: '' }));
      else if (r && actual) actual.r = r[1];
      else if (l.trim() && actual) actual.r += ' ' + l.trim();
    }
    const html = cartas.map((c) => {
      const id = `${env.pagina}-c${hash(c.p)}`;
      const carta = { id, pagina: env.pagina, p: md.renderInline(c.p), r: md.renderInline(c.r) };
      env.mazo.push(carta);
      return `<details class="tarjeta"><summary>${carta.p}</summary><div class="tarjeta__r">${carta.r}</div></details>`;
    });
    return `<section class="tarjetas"><p class="tarjetas__nota">Estas ${cartas.length} tarjetas entran a tu <a href="repaso.html">repaso espaciado</a> cuando marcas la página como completada.</p>${html.join('\n')}</section>\n`;
  }
  if (nombre === 'parsons') {
    const lineas = nodo.crudo.replace(/\n+$/, '').split('\n').filter((l) => l.trim());
    const id = nuevoId('p');
    return `<section class="parsons" data-parsons="${id}"><p class="parsons__titulo">${md.renderInline(args || 'Ordena las líneas')}</p><ol class="parsons__lista">${barajar(lineas, id)
      .map((l) => `<li data-linea="${esc(l)}"><code>${esc(l)}</code><span class="parsons__mov"><button type="button" data-mov="-1" aria-label="Subir línea">↑</button><button type="button" data-mov="1" aria-label="Bajar línea">↓</button></span></li>`)
      .join('')}</ol><button type="button" class="boton parsons__comprobar">Comprobar orden</button><p class="parsons__nota" aria-live="polite" data-orden="${esc(JSON.stringify(lineas))}"></p></section>\n`;
  }
  if (nombre === 'traza') {
    const pasos = [];
    let pregunta = null;
    for (const l of nodo.crudo.split('\n')) {
      if (!l.trim()) continue;
      const q = l.match(/^\?\s*(.+)$/);
      if (q) {
        const [p, ...r] = q[1].split(' :: ');
        pregunta = { p, r: r.join(' :: ') };
        continue;
      }
      const m = l.match(/^([a-záéíóú]+):\s?(.*)$/i);
      if (m && ACTORES[m[1].toLowerCase()]) {
        pasos.push({ actor: m[1].toLowerCase(), texto: m[2], pregunta });
        pregunta = null;
      } else if (pasos.length) pasos[pasos.length - 1].texto += '\n' + l;
      else avisar(env.pagina, `traza: línea sin actor válido: ${l.slice(0, 50)}`);
    }
    const cuerpo = (p) => {
      const t = p.texto.replace(/\\n/g, '\n');
      return p.actor === 'llamada' || p.actor === 'resultado' || p.actor === 'codigo'
        ? `<pre><code>${esc(t)}</code></pre>`
        : `<p>${md.renderInline(t).replace(/\n/g, '<br>')}</p>`;
    };
    return `<section class="traza" data-traza><p class="traza__titulo">${md.renderInline(args || 'Traza de ejecución')}</p><ol class="traza__pasos">${pasos
      .map(
        (p) =>
          `<li class="paso paso--${p.actor}"${p.pregunta ? ` data-pregunta="${esc(md.renderInline(p.pregunta.p))}" data-pista="${esc(md.renderInline(p.pregunta.r))}"` : ''}><span class="paso__actor">${ACTORES[p.actor]}</span>${cuerpo(p)}</li>`,
      )
      .join('')}</ol></section>\n`;
  }
  if (nombre === 'checklist') {
    const id = args || nuevoId('k');
    const items = nodo.crudo.split('\n').filter((l) => /^-\s+/.test(l)).map((l) => l.replace(/^-\s+/, ''));
    return `<ul class="checklist">${items.map((t, i) => `<li><label><input type="checkbox" data-check="${esc(id)}-${i}"> <span>${md.renderInline(t)}</span></label></li>`).join('')}</ul>\n`;
  }
  if (nombre === 'rubrica') {
    const id = nuevoId('r');
    const filas = nodo.crudo.split('\n').filter((l) => l.includes('|')).map((l) => l.split('|').map((c) => c.trim()));
    return `<div class="tabla"><table class="rubrica" data-rubrica="${id}"><thead><tr><th>Eje</th><th>Inicial</th><th>Sólido</th><th>Ejemplar</th></tr></thead><tbody>${filas
      .map(
        (f, i) =>
          `<tr><th scope="row">${md.renderInline(f[0] || '')}</th>${[1, 2, 3]
            .map((n) => `<td><label><input type="radio" name="${id}-${i}" value="${n}"> <span>${md.renderInline(f[n] || '')}</span></label></td>`)
            .join('')}</tr>`,
      )
      .join('')}</tbody></table></div>\n`;
  }
  if (nombre === 'widget') {
    const [w, ...resto] = (args || '').split(/\s+/);
    env.widgets = true;
    return `<div class="widget" data-widget="${esc(w)}" data-args="${esc(resto.join(' '))}"><noscript>Este componente necesita JavaScript.</noscript></div>\n`;
  }
  avisar(env.pagina, `bloque desconocido :::${nombre}`);
  return `<aside class="nota"><p class="nota__titulo">${esc(args || nombre)}</p>${hijos()}</aside>\n`;
}

// ---------- páginas ----------
const paginas = [];
for (const parte of curso.partes) for (const p of parte.paginas) paginas.push({ ...p, parte });
const porId = new Map(paginas.map((p) => [p.id, p]));
const archivos = new Set(paginas.map((p) => p.archivo).concat(['index', 'laboratorios']));
const mazo = [];
const indiceBusqueda = [];

function compilar(p) {
  const ruta = path.join(CONTENIDO, p.archivo + '.md');
  if (!fs.existsSync(ruta)) return null;
  const { data, content } = matter(fs.readFileSync(ruta, 'utf8'));
  const env = { pagina: p.id, ids: new Set(), toc: [], contador: 0, hitos: 0, quizzes: 0, mazo, archivos };
  const html = render(parsear(content), env);
  return { ...p, meta: data, html, env };
}

// Modo de comprobación: `node build.mjs --solo <archivo>` compila una sola página y no escribe nada.
const solo = process.argv.indexOf('--solo');
if (solo >= 0) {
  const nombre = (process.argv[solo + 1] || '').replace(/\.md$/, '');
  const p = paginas.find((x) => x.archivo === nombre);
  if (!p) {
    console.error(`«${nombre}» no está en curso.json`);
    process.exit(1);
  }
  const c = compilar(p);
  if (!c) {
    console.error(`No existe site/content/${nombre}.md`);
    process.exit(1);
  }
  const palabras = textoPlano(c.html.replace(/<figure class="codigo"[\s\S]*?<\/figure>/g, ' ')).split(/\s+/).length;
  console.log(`${nombre}: ${palabras} palabras sin código, ${c.env.quizzes} preguntas de quiz, ${mazo.length} tarjetas, ${c.env.hitos} hitos`);
  if (avisos.length) {
    console.log(`Avisos (${avisos.length}):`);
    for (const a of avisos) console.log('  ' + a);
    process.exit(1);
  }
  console.log('Sin avisos.');
  process.exit(0);
}

const compiladas = paginas.map((p) => ({ p, c: compilar(p) }));
const listas = compiladas.filter((x) => x.c).map((x) => x.c);
const existe = new Set(listas.map((c) => c.id));
const orden = listas.filter((c) => c.parte.id !== 'apoyo');

const ICONO = {
  modulo: '',
  lab: 'Lab',
  caso: 'Caso',
  pagina: '',
};

function navegacion(actual) {
  return curso.partes
    .map((parte) => {
      const items = parte.paginas
        .map((p) => {
          const hay = existe.has(p.id);
          const cls = ['ruta__item', `ruta__item--${p.tipo}`, p.id === actual ? 'es-actual' : '', hay ? '' : 'es-pendiente'].filter(Boolean).join(' ');
          const num = p.tipo === 'modulo' ? `<span class="ruta__num">${p.num}</span>` : '';
          const titulo = p.tipo === 'lab' ? p.titulo.replace(/^Lab \d+\.\s*/, '') : p.titulo;
          const marca = ICONO[p.tipo] ? `<span class="ruta__marca">${ICONO[p.tipo]}</span>` : '';
          const dentro = `${num}${marca}<span class="ruta__titulo">${esc(titulo)}</span>`;
          return hay
            ? `<li class="${cls}" data-pagina="${p.id}"><a href="${p.archivo}.html"${p.id === actual ? ' aria-current="page"' : ''}>${dentro}</a></li>`
            : `<li class="${cls}"><span>${dentro}</span></li>`;
        })
        .join('');
      return `<section class="ruta__parte"><h2>${esc(parte.titulo)}</h2><ol>${items}</ol></section>`;
    })
    .join('');
}

const version = hash(
  ['styles.css', 'app.js', 'widgets.js', 'datos.js'].map((f) => (fs.existsSync(path.join(TEMA, f)) ? fs.readFileSync(path.join(TEMA, f), 'utf8') : '')).join(''),
);

function plantilla({ id, tipo, titulo, descripcion, cuerpo, toc = [], mermaid = false, clase = '' }) {
  const indice = toc.length
    ? `<aside class="indice" aria-label="En esta página"><p class="indice__titulo">En esta página</p><ol>${toc
        .map((t) => `<li class="indice__n${t.nivel}"><a href="#${t.id}">${t.texto.replace(/<[^>]+>/g, '')}</a></li>`)
        .join('')}</ol></aside>`
    : '';
  return `<!doctype html>
<html lang="es" data-theme="auto">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)} | ${esc(curso.titulo)}</title>
<meta name="description" content="${esc(descripcion || curso.subtitulo)}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:ital,wght@0,400;0,600;0,700;1,400&family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="assets/styles.css?v=${version}">
<link rel="icon" href="assets/favicon.svg" type="image/svg+xml">
<script>(function(){try{var t=JSON.parse(localStorage.getItem('cai:v1')||'{}').tema;if(t)document.documentElement.dataset.theme=t}catch(e){}})()</script>
</head>
<body data-pagina="${id}" data-tipo="${tipo}"${mermaid ? ' data-mermaid="1"' : ''} class="${clase}">
<a class="salto" href="#contenido">Saltar al contenido</a>
<header class="barra">
  <button class="barra__menu" type="button" aria-controls="ruta" aria-expanded="false">Ruta</button>
  <a class="barra__marca" href="index.html"><svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true"><circle cx="16" cy="16" r="11" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="52 18" stroke-linecap="round"/><circle cx="25.5" cy="10.5" r="3.4" fill="var(--herramienta)"/></svg><span>${esc(curso.titulo)}</span></a>
  <nav class="barra__enlaces" aria-label="Accesos">
    <a href="laboratorios.html">Laboratorios</a>
    <a href="repaso.html">Repaso <span class="barra__pend" data-pendientes hidden></span></a>
    <a href="progreso.html">Progreso</a>
  </nav>
  <button class="barra__buscar" type="button" data-abrir-buscador>Buscar <kbd>/</kbd></button>
  <button class="barra__tema" type="button" data-tema aria-label="Cambiar entre tema claro y oscuro">Tema</button>
</header>
<div class="marco">
  <nav class="ruta" id="ruta" aria-label="Ruta del curso">${navegacion(id)}</nav>
  <main id="contenido" tabindex="-1">${cuerpo}</main>
  ${indice}
</div>
<dialog class="buscador" id="buscador" aria-label="Buscar en el curso">
  <form method="dialog"><label for="q">Buscar en el curso</label><input id="q" type="search" autocomplete="off" placeholder="compactación, tool calling, pgvector…"><button type="submit">Cerrar</button></form>
  <ol class="buscador__res" aria-live="polite"></ol>
</dialog>
<script src="assets/datos.js?v=${version}" defer></script>
<script src="assets/app.js?v=${version}" defer></script>
<script src="assets/widgets.js?v=${version}" defer></script>
</body>
</html>
`;
}

const horasTxt = (h) => String(h).replace('.', ',');
const DIFICULTAD = { facil: 'Fácil', fácil: 'Fácil', moderada: 'Moderada', dificil: 'Difícil', difícil: 'Difícil' };

function cabecera(c) {
  const m = c.meta;
  const rotulo =
    c.tipo === 'modulo' ? `Módulo ${c.num}` : c.tipo === 'lab' ? `Laboratorio ${c.num}` : c.tipo === 'caso' ? 'Caso de estudio' : '';
  const datos = [];
  if (m.horas) datos.push(`<div><dt>Tiempo</dt><dd>${esc(horasTxt(m.horas))} h</dd></div>`);
  if (m.dificultad) datos.push(`<div><dt>Dificultad</dt><dd>${esc(DIFICULTAD[String(m.dificultad).toLowerCase()] || m.dificultad)}</dd></div>`);
  if (m.prereqs?.length)
    datos.push(
      `<div><dt>Antes</dt><dd>${m.prereqs
        .map((r) => (porId.has(r) ? `<a href="${porId.get(r).archivo}.html">${porId.get(r).tipo === 'modulo' ? 'Módulo ' + porId.get(r).num : esc(porId.get(r).titulo)}</a>` : esc(r)))
        .join(', ')}</dd></div>`,
    );
  if (c.carpeta) datos.push(`<div><dt>Carpeta</dt><dd><code>${esc(c.carpeta)}</code></dd></div>`);
  if (m.entregable) datos.push(`<div><dt>Entregas</dt><dd>${md.renderInline(String(m.entregable))}</dd></div>`);
  const par =
    c.tipo === 'modulo' && porId.has(`lab${String(c.num).padStart(2, '0')}`)
      ? porId.get(`lab${String(c.num).padStart(2, '0')}`)
      : c.tipo === 'lab' && porId.has(`m${String(c.num).padStart(2, '0')}`)
        ? porId.get(`m${String(c.num).padStart(2, '0')}`)
        : null;
  if (par && existe.has(par.id))
    datos.push(`<div><dt>${par.tipo === 'lab' ? 'Laboratorio' : 'Teoría'}</dt><dd><a href="${par.archivo}.html">${esc(par.titulo)}</a></dd></div>`);
  const objetivos = m.objetivos?.length
    ? `<section class="objetivos"><h2 id="objetivos">Al terminar podrás</h2><ul>${m.objetivos.map((o) => `<li>${md.renderInline(String(o))}</li>`).join('')}</ul></section>`
    : '';
  return `<header class="cabecera cabecera--${c.tipo}">
${rotulo ? `<p class="cabecera__rotulo">${rotulo}</p>` : ''}
<h1>${esc(m.titulo || c.titulo.replace(/^Lab \d+\.\s*/, ''))}</h1>
${m.resumen ? `<p class="cabecera__resumen">${md.renderInline(String(m.resumen))}</p>` : ''}
${datos.length ? `<dl class="ficha">${datos.join('')}</dl>` : ''}
</header>${objetivos}`;
}

function pie(c) {
  const i = orden.findIndex((x) => x.id === c.id);
  const ant = i > 0 ? orden[i - 1] : null;
  const sig = i >= 0 && i < orden.length - 1 ? orden[i + 1] : null;
  const completar =
    c.parte.id !== 'apoyo'
      ? `<div class="completar"><label><input type="checkbox" data-completar="${c.id}"> <span>Marcar esta página como completada</span></label></div>`
      : '';
  return `<footer class="pie">${completar}<nav class="pie__nav" aria-label="Página anterior y siguiente">
${ant ? `<a class="pie__ant" href="${ant.archivo}.html"><span>Anterior</span>${esc(ant.titulo)}</a>` : '<span></span>'}
${sig ? `<a class="pie__sig" href="${sig.archivo}.html"><span>Siguiente</span>${esc(sig.titulo)}</a>` : '<span></span>'}
</nav></footer>`;
}

// ---------- salida ----------
fs.rmSync(SALIDA, { recursive: true, force: true });
fs.mkdirSync(path.join(SALIDA, 'assets'), { recursive: true });
fs.writeFileSync(path.join(SALIDA, '.nojekyll'), '');

for (const c of listas) {
  const cuerpo = `<article class="pagina pagina--${c.tipo}">${cabecera(c)}<div class="prosa">${c.html}</div>${pie(c)}</article>`;
  const toc = (c.meta.objetivos?.length ? [{ nivel: 2, id: 'objetivos', texto: 'Al terminar podrás' }] : []).concat(c.env.toc);
  fs.writeFileSync(
    path.join(SALIDA, c.archivo + '.html'),
    plantilla({ id: c.id, tipo: c.tipo, titulo: c.meta.titulo || c.titulo, descripcion: c.meta.resumen, cuerpo, toc, mermaid: !!c.env.mermaid }),
  );
  // índice de búsqueda por secciones h2
  const partes = c.html.split(/(?=<h2 id=")/);
  for (const trozo of partes) {
    const h = trozo.match(/^<h2 id="([^"]+)">([\s\S]*?)<\/h2>/);
    const texto = textoPlano(trozo);
    if (!texto) continue;
    indiceBusqueda.push({ u: `${c.archivo}.html${h ? '#' + h[1] : ''}`, t: c.meta.titulo || c.titulo, h: h ? textoPlano(h[2]) : '', x: texto.slice(0, 700) });
  }
}

// índice de laboratorios
{
  const labs = listas.filter((c) => c.tipo === 'lab');
  const filas = labs
    .map(
      (c) => `<li class="lablista__item" data-pagina="${c.id}"><a href="${c.archivo}.html"><span class="lablista__num">${c.num}</span><span class="lablista__txt"><strong>${esc(c.titulo.replace(/^Lab \d+\.\s*/, ''))}</strong><span>${md.renderInline(String(c.meta.resumen || ''))}</span></span><span class="lablista__meta">${c.meta.horas ? esc(horasTxt(c.meta.horas)) + ' h' : ''}${c.meta.dificultad ? `<br>${esc(DIFICULTAD[String(c.meta.dificultad).toLowerCase()] || c.meta.dificultad)}` : ''}</span></a></li>`,
    )
    .join('');
  const cuerpo = `<article class="pagina"><header class="cabecera"><h1>Laboratorios</h1><p class="cabecera__resumen">Cada laboratorio vive en una carpeta de <code>labs/</code> con código de partida, pruebas que definen cuándo terminaste y una solución de referencia. Dos tercios del curso ocurren aquí.</p></header><div class="prosa"><ol class="lablista">${filas}</ol></div></article>`;
  fs.writeFileSync(path.join(SALIDA, 'laboratorios.html'), plantilla({ id: 'laboratorios', tipo: 'pagina', titulo: 'Laboratorios', cuerpo }));
}

// portada
{
  const inicio = fs.readFileSync(path.join(TEMA, 'inicio.html'), 'utf8');
  const mods = listas.filter((c) => c.tipo === 'modulo' && c.num > 0);
  const horas = listas.reduce((s, c) => s + (Number(c.meta.horas) || 0), 0);
  const mapa = curso.partes
    .filter((pt) => !['inicio', 'apoyo'].includes(pt.id))
    .map((pt) => {
      const items = pt.paginas
        .filter((p) => p.tipo !== 'lab' && existe.has(p.id))
        .map((p) => {
          const c = listas.find((x) => x.id === p.id);
          const lab = p.tipo === 'modulo' ? listas.find((x) => x.id === `lab${String(p.num).padStart(2, '0')}`) : null;
          return `<li data-pagina="${p.id}"${lab ? ` data-lab="${lab.id}"` : ''}><a href="${p.archivo}.html">${p.tipo === 'modulo' ? `<span class="mapa__num">${p.num}</span>` : '<span class="mapa__num mapa__num--caso"></span>'}<span><strong>${esc(p.titulo)}</strong>${c?.meta.resumen ? `<span class="mapa__res">${md.renderInline(String(c.meta.resumen))}</span>` : ''}</span></a>${lab ? `<a class="mapa__lab" href="${lab.archivo}.html">${esc(lab.titulo)}</a>` : ''}</li>`;
        })
        .join('');
      return `<section class="mapa__parte"><h3>${esc(pt.titulo)}</h3>${pt.salida ? `<p class="mapa__salida">${esc(pt.salida)}</p>` : ''}<ol>${items}</ol></section>`;
    })
    .join('');
  const cuerpo = inicio
    .replace('{{MAPA}}', mapa)
    .replace(/{{N_MODULOS}}/g, String(mods.length))
    .replace(/{{N_LABS}}/g, String(listas.filter((c) => c.tipo === 'lab').length))
    .replace(/{{N_CASOS}}/g, String(listas.filter((c) => c.tipo === 'caso').length))
    .replace(/{{HORAS}}/g, String(Math.round(horas)));
  fs.writeFileSync(path.join(SALIDA, 'index.html'), plantilla({ id: 'index', tipo: 'inicio', titulo: 'Inicio', cuerpo, clase: 'es-inicio' }));
}

// assets
for (const f of fs.readdirSync(TEMA)) {
  if (f === 'inicio.html') continue;
  fs.copyFileSync(path.join(TEMA, f), path.join(SALIDA, 'assets', f));
}
fs.copyFileSync(path.join(RAIZ, 'node_modules', 'mermaid', 'dist', 'mermaid.min.js'), path.join(SALIDA, 'assets', 'mermaid.min.js'));
const manifiesto = {
  paginas: listas.map((c) => ({ id: c.id, archivo: c.archivo, tipo: c.tipo, num: c.num ?? null, titulo: c.titulo, parte: c.parte.id, horas: Number(c.meta.horas) || 0 })),
  partes: curso.partes.map((p) => ({ id: p.id, titulo: p.titulo })),
};
fs.writeFileSync(
  path.join(SALIDA, 'assets', 'datos.js'),
  `window.CURSO=${JSON.stringify(manifiesto)};window.MAZO=${JSON.stringify(mazo)};window.INDICE=${JSON.stringify(indiceBusqueda)};\n` +
    (fs.existsSync(path.join(TEMA, 'datos.js')) ? fs.readFileSync(path.join(TEMA, 'datos.js'), 'utf8') : ''),
);

const faltan = paginas.filter((p) => !existe.has(p.id)).map((p) => p.archivo);
console.log(`Páginas: ${listas.length}/${paginas.length} | tarjetas: ${mazo.length} | secciones indexadas: ${indiceBusqueda.length}`);
if (faltan.length) console.log(`Sin contenido todavía: ${faltan.join(', ')}`);
if (avisos.length) {
  console.log(`\nAvisos (${avisos.length}):`);
  for (const a of avisos) console.log('  ' + a);
}
if (process.argv.includes('--estricto') && (avisos.length || faltan.length)) process.exit(1);
