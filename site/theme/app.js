// Agentes con código — comportamiento del sitio. Sin dependencias.
// Todo el estado vive en localStorage bajo una sola clave y se puede exportar desde «Tu progreso».
(() => {
  'use strict';
  const CLAVE = 'cai:v1';
  const BASE = { hechas: {}, checks: {}, quiz: {}, texto: {}, auto: {}, rubrica: {}, cartas: {}, visto: null, tema: null };
  let estado;
  try {
    estado = Object.assign({}, BASE, JSON.parse(localStorage.getItem(CLAVE) || '{}'));
  } catch {
    estado = { ...BASE };
  }
  const guardar = () => {
    try {
      localStorage.setItem(CLAVE, JSON.stringify(estado));
    } catch {
      /* almacenamiento no disponible: el sitio sigue funcionando sin memoria */
    }
  };
  const hoy = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const INTERVALOS = [0, 1, 2, 4, 8, 16];

  const pendientes = () => Object.values(estado.cartas).filter((c) => c.t <= hoy()).length;
  const activarCartas = (pagina) => {
    for (const c of window.MAZO || []) if (c.pagina === pagina && !estado.cartas[c.id]) estado.cartas[c.id] = { c: 1, t: hoy() + 1 };
  };

  const CAI = (window.CAI = { estado, guardar, hoy, $, $$, norm, INTERVALOS, pendientes, widgets: {}, CLAVE });

  // ---------- tema ----------
  const oscuro = () => {
    const t = document.documentElement.dataset.theme;
    return t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  };
  function iniciarTema() {
    const b = $('[data-tema]');
    if (!b) return;
    const pintar = () => (b.textContent = oscuro() ? 'Claro' : 'Oscuro');
    pintar();
    b.addEventListener('click', () => {
      const nuevo = oscuro() ? 'light' : 'dark';
      document.documentElement.dataset.theme = nuevo;
      estado.tema = nuevo;
      guardar();
      pintar();
      document.dispatchEvent(new CustomEvent('cai:tema'));
    });
  }

  // ---------- navegación y progreso ----------
  function pintarProgreso() {
    for (const li of $$('[data-pagina]')) li.classList.toggle('es-hecha', !!estado.hechas[li.dataset.pagina]);
    for (const li of $$('[data-lab]')) li.classList.toggle('es-lab-hecho', !!estado.hechas[li.dataset.lab]);
    const n = pendientes();
    for (const el of $$('[data-pendientes]')) {
      el.hidden = n === 0;
      el.textContent = n;
      el.setAttribute('aria-label', `${n} tarjetas para repasar hoy`);
    }
  }
  function iniciarNavegacion() {
    const ruta = $('#ruta');
    const menu = $('.barra__menu');
    if (ruta && menu) {
      const cerrar = () => {
        ruta.classList.remove('es-abierta');
        menu.setAttribute('aria-expanded', 'false');
      };
      menu.addEventListener('click', () => {
        const abierta = ruta.classList.toggle('es-abierta');
        menu.setAttribute('aria-expanded', String(abierta));
      });
      document.addEventListener('keydown', (e) => e.key === 'Escape' && cerrar());
      document.addEventListener('click', (e) => {
        if (ruta.classList.contains('es-abierta') && !ruta.contains(e.target) && e.target !== menu) cerrar();
      });
      const actual = $('.es-actual', ruta);
      if (actual) ruta.scrollTop = Math.max(0, actual.offsetTop - ruta.clientHeight / 3);
    }
    const id = document.body.dataset.pagina;
    const pag = (window.CURSO?.paginas || []).find((p) => p.id === id);
    if (pag && pag.parte !== 'apoyo') {
      estado.visto = { id: pag.id, archivo: pag.archivo, titulo: pag.titulo };
      guardar();
    }
    for (const c of $$('[data-completar]')) {
      c.checked = !!estado.hechas[c.dataset.completar];
      c.addEventListener('change', () => {
        if (c.checked) {
          estado.hechas[c.dataset.completar] = Date.now();
          activarCartas(c.dataset.completar);
        } else delete estado.hechas[c.dataset.completar];
        guardar();
        pintarProgreso();
      });
    }
    pintarProgreso();
  }
  function iniciarIndice() {
    const enlaces = $$('.indice a');
    if (!enlaces.length || !('IntersectionObserver' in window)) return;
    const porId = new Map(enlaces.map((a) => [a.getAttribute('href').slice(1), a]));
    const obs = new IntersectionObserver(
      (es) => {
        for (const e of es) {
          if (!e.isIntersecting) continue;
          enlaces.forEach((a) => a.classList.remove('es-visible'));
          porId.get(e.target.id)?.classList.add('es-visible');
        }
      },
      { rootMargin: '-15% 0px -70% 0px' },
    );
    for (const id of porId.keys()) {
      const el = document.getElementById(id);
      if (el) obs.observe(el);
    }
  }

  // ---------- código ----------
  function iniciarCodigo() {
    for (const b of $$('.codigo__copiar')) {
      b.addEventListener('click', async () => {
        const txt = $('pre', b.parentElement).innerText;
        try {
          await navigator.clipboard.writeText(txt);
          b.textContent = 'Copiado';
        } catch {
          b.textContent = 'No se pudo copiar';
        }
        setTimeout(() => (b.textContent = 'Copiar'), 1600);
      });
    }
  }

  // ---------- quiz ----------
  function iniciarQuiz() {
    for (const quiz of $$('[data-quiz]')) {
      const id = quiz.dataset.quiz;
      const nota = $('.quiz__nota', quiz);
      const preguntas = $$('.quiz__p', quiz);
      const resolver = (fs, indice) => {
        const ops = $$('.quiz__op', fs);
        ops.forEach((o, i) => {
          o.disabled = true;
          const ok = o.dataset.ok === '1';
          if (i === indice || ok) {
            o.classList.add(ok ? 'es-correcta' : 'es-incorrecta');
            $('.quiz__exp', o).hidden = false;
          }
        });
      };
      const resumen = () => {
        const r = preguntas.map((_, i) => estado.quiz[`${id}:${i}`]);
        if (r.some((x) => x === undefined)) return (nota.textContent = '');
        const bien = preguntas.filter((fs, i) => $$('.quiz__op', fs)[r[i]]?.dataset.ok === '1').length;
        nota.innerHTML = `${bien} de ${preguntas.length} a la primera. `;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'boton boton--suave';
        b.textContent = 'Reintentar sin mirar';
        b.addEventListener('click', () => {
          preguntas.forEach((fs, i) => {
            delete estado.quiz[`${id}:${i}`];
            $$('.quiz__op', fs).forEach((o) => {
              o.disabled = false;
              o.classList.remove('es-correcta', 'es-incorrecta');
              $('.quiz__exp', o).hidden = true;
            });
          });
          guardar();
          nota.textContent = '';
        });
        nota.append(b);
      };
      preguntas.forEach((fs, i) => {
        const previo = estado.quiz[`${id}:${i}`];
        if (previo !== undefined) resolver(fs, previo);
        $$('.quiz__op', fs).forEach((o, j) =>
          o.addEventListener('click', () => {
            estado.quiz[`${id}:${i}`] = j;
            guardar();
            resolver(fs, j);
            resumen();
          }),
        );
      });
      resumen();
    }
  }

  // ---------- actividades de respuesta abierta ----------
  function iniciarActividades() {
    for (const a of $$('[data-actividad]')) {
      const id = a.dataset.actividad;
      const area = $('textarea', a);
      const boton = $('.actividad__revelar', a);
      const resp = $('.actividad__respuesta', a);
      const original = boton.textContent;
      area.value = estado.texto[id] || '';
      let t;
      area.addEventListener('input', () => {
        clearTimeout(t);
        t = setTimeout(() => {
          estado.texto[id] = area.value;
          guardar();
        }, 400);
      });
      let avisado = false;
      boton.addEventListener('click', () => {
        if (!area.value.trim() && !avisado) {
          avisado = true;
          boton.textContent = 'Escribe algo primero, aunque sea una línea. O pulsa otra vez para ver la respuesta.';
          area.focus();
          return;
        }
        resp.hidden = !resp.hidden;
        boton.textContent = resp.hidden ? original : 'Ocultar la respuesta modelo';
      });
      for (const r of $$('input[type=radio]', a)) {
        r.checked = estado.auto[id] === r.value;
        r.addEventListener('change', () => {
          estado.auto[id] = r.value;
          guardar();
        });
      }
    }
  }

  // ---------- checks, hitos, rúbricas ----------
  function iniciarChecks() {
    for (const c of $$('[data-check]')) {
      c.checked = !!estado.checks[c.dataset.check];
      const hito = c.closest('.hito');
      hito?.classList.toggle('es-hecho', c.checked);
      c.addEventListener('change', () => {
        if (c.checked) estado.checks[c.dataset.check] = 1;
        else delete estado.checks[c.dataset.check];
        hito?.classList.toggle('es-hecho', c.checked);
        guardar();
      });
    }
    for (const r of $$('[data-rubrica] input[type=radio]')) {
      r.checked = estado.rubrica[r.name] === r.value;
      r.addEventListener('change', () => {
        estado.rubrica[r.name] = r.value;
        guardar();
      });
    }
  }

  // ---------- Parsons ----------
  function iniciarParsons() {
    for (const p of $$('[data-parsons]')) {
      const lista = $('.parsons__lista', p);
      const nota = $('.parsons__nota', p);
      const orden = JSON.parse(nota.dataset.orden);
      lista.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-mov]');
        if (!b) return;
        const li = b.closest('li');
        if (b.dataset.mov === '-1' && li.previousElementSibling) lista.insertBefore(li, li.previousElementSibling);
        if (b.dataset.mov === '1' && li.nextElementSibling) lista.insertBefore(li.nextElementSibling, li);
        b.focus();
        nota.textContent = '';
      });
      $('.parsons__comprobar', p).addEventListener('click', () => {
        const actual = $$('li', lista).map((li) => li.dataset.linea);
        const mal = actual.findIndex((l, i) => l !== orden[i]);
        nota.className = 'parsons__nota ' + (mal < 0 ? 'es-bien' : 'es-mal');
        nota.textContent = mal < 0 ? 'Orden correcto.' : `Todavía no: revisa desde la línea ${mal + 1}.`;
      });
    }
  }

  // ---------- trazas ----------
  function iniciarTrazas() {
    for (const tz of $$('[data-traza]')) {
      const pasos = $$('.paso', tz);
      if (pasos.length < 2) continue;
      let i = 1;
      let reloj = null;
      const ctrl = document.createElement('div');
      ctrl.className = 'traza__ctrl';
      ctrl.innerHTML =
        '<button type="button" class="boton" data-t="sig">Siguiente paso</button><button type="button" class="boton boton--suave" data-t="todo">Ver todo</button><button type="button" class="boton boton--suave" data-t="ini">Reiniciar</button><span class="traza__cuenta" aria-live="polite"></span>';
      const caja = document.createElement('div');
      caja.className = 'traza__pregunta';
      caja.hidden = true;
      tz.append(caja, ctrl);
      const cuenta = $('.traza__cuenta', ctrl);
      const sig = $('[data-t=sig]', ctrl);
      const pintar = (nuevo) => {
        pasos.forEach((p, k) => {
          p.hidden = k >= i;
          p.classList.toggle('es-nuevo', k === nuevo);
        });
        cuenta.textContent = `Paso ${i} de ${pasos.length}`;
        sig.disabled = i >= pasos.length;
        caja.hidden = true;
      };
      const avanzar = (saltarPregunta) => {
        if (i >= pasos.length) return;
        const p = pasos[i];
        if (p.dataset.pregunta && !saltarPregunta && caja.hidden) {
          caja.innerHTML = `<strong>Antes de seguir: ${p.dataset.pregunta}</strong><span hidden>${p.dataset.pista}</span><br><button type="button" class="boton boton--suave">Ver respuesta y continuar</button>`;
          caja.hidden = false;
          $('button', caja).addEventListener('click', () => {
            const s = $('span', caja);
            if (s.hidden) {
              s.hidden = false;
              $('button', caja).textContent = 'Continuar';
            } else avanzar(true);
          });
          return;
        }
        i++;
        pintar(i - 1);
      };
      ctrl.addEventListener('click', (e) => {
        const t = e.target.dataset?.t;
        if (!t) return;
        clearInterval(reloj);
        if (t === 'sig') avanzar(false);
        if (t === 'todo') {
          i = pasos.length;
          pintar(-1);
        }
        if (t === 'ini') {
          i = 1;
          pintar(-1);
        }
      });
      pintar(-1);
      if (tz.hasAttribute('data-auto') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        reloj = setInterval(() => {
          if (i >= pasos.length) return clearInterval(reloj);
          i++;
          pintar(i - 1);
        }, 1300);
      } else if (tz.hasAttribute('data-auto')) {
        i = pasos.length;
        pintar(-1);
      }
    }
  }

  // ---------- buscador ----------
  function iniciarBuscador() {
    const dlg = $('#buscador');
    if (!dlg || !dlg.showModal) return;
    const q = $('#q', dlg);
    const res = $('.buscador__res', dlg);
    const indice = (window.INDICE || []).map((s) => ({ ...s, nt: norm(s.t), nh: norm(s.h), nx: norm(s.x) }));
    const abrir = () => {
      dlg.showModal();
      q.select();
    };
    for (const b of $$('[data-abrir-buscador]')) b.addEventListener('click', abrir);
    document.addEventListener('keydown', (e) => {
      if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && !dlg.open) {
        e.preventDefault();
        abrir();
      }
    });
    dlg.addEventListener('click', (e) => e.target === dlg && dlg.close());
    const escapar = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    q.addEventListener('input', () => {
      const terminos = norm(q.value).split(/\s+/).filter((t) => t.length > 1);
      if (!terminos.length) return (res.innerHTML = '');
      const hallados = [];
      for (const s of indice) {
        let p = 0;
        for (const t of terminos) {
          const en = (s.nt.includes(t) ? 5 : 0) + (s.nh.includes(t) ? 4 : 0) + (s.nx.includes(t) ? 1 : 0);
          if (!en) {
            p = 0;
            break;
          }
          p += en;
        }
        if (p) hallados.push({ s, p });
      }
      hallados.sort((a, b) => b.p - a.p);
      res.innerHTML = hallados.length
        ? hallados
            .slice(0, 12)
            .map(({ s }) => {
              const pos = Math.max(0, s.nx.indexOf(terminos[0]) - 50);
              const frag = escapar(s.x.slice(pos, pos + 150));
              return `<li><a href="${s.u}"><strong>${escapar(s.h || s.t)}</strong><small>${escapar(s.t)}</small><span>${pos ? '…' : ''}${frag}…</span></a></li>`;
            })
            .join('')
        : '<li class="buscador__vacio">Nada con esas palabras. Prueba con un término más corto o en inglés (por ejemplo «tool», «eval»).</li>';
    });
  }

  // ---------- diagramas ----------
  async function iniciarDiagramas() {
    const nodos = $$('pre.mermaid');
    if (!nodos.length) return;
    let mermaid;
    try {
      await new Promise((ok, mal) => {
        const s = document.createElement('script');
        s.src = 'assets/mermaid.min.js';
        s.onload = ok;
        s.onerror = mal;
        document.head.append(s);
      });
      mermaid = window.mermaid;
    } catch {
      return; // si no carga, queda el texto del diagrama, que sigue siendo legible
    }
    const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
    const dibujar = async () => {
      for (const n of nodos) {
        n.removeAttribute('data-processed');
        n.textContent = n.dataset.fuente;
      }
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: 'base',
        fontFamily: css('--f-texto'),
        themeVariables: {
          darkMode: oscuro(),
          background: css('--superficie'),
          primaryColor: css('--modelo-suave'),
          primaryTextColor: css('--tinta'),
          primaryBorderColor: css('--modelo'),
          secondaryColor: css('--herramienta-suave'),
          secondaryBorderColor: css('--herramienta'),
          secondaryTextColor: css('--tinta'),
          tertiaryColor: css('--resultado-suave'),
          tertiaryBorderColor: css('--resultado'),
          tertiaryTextColor: css('--tinta'),
          lineColor: css('--tinta-3'),
          textColor: css('--tinta'),
          mainBkg: css('--modelo-suave'),
          nodeBorder: css('--modelo'),
          clusterBkg: css('--hundido'),
          clusterBorder: css('--linea-fuerte'),
          edgeLabelBackground: css('--superficie'),
          actorBkg: css('--modelo-suave'),
          actorBorder: css('--modelo'),
          actorTextColor: css('--tinta'),
          signalColor: css('--tinta-2'),
          signalTextColor: css('--tinta'),
          labelBoxBkgColor: css('--hundido'),
          labelTextColor: css('--tinta'),
          noteBkgColor: css('--herramienta-suave'),
          noteBorderColor: css('--herramienta'),
          noteTextColor: css('--tinta'),
          fontSize: '15px',
        },
      });
      for (const n of nodos) {
        try {
          await mermaid.run({ nodes: [n] });
        } catch (e) {
          n.dataset.error = String(e?.message || e);
          n.textContent = n.dataset.fuente;
        }
      }
    };
    await dibujar();
    document.addEventListener('cai:tema', dibujar);
  }

  function iniciarWidgets() {
    for (const el of $$('[data-widget]')) {
      const f = CAI.widgets[el.dataset.widget];
      if (f) f(el, el.dataset.args || '');
      else el.textContent = `Componente desconocido: ${el.dataset.widget}`;
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    iniciarTema();
    iniciarNavegacion();
    iniciarIndice();
    iniciarCodigo();
    iniciarQuiz();
    iniciarActividades();
    iniciarChecks();
    iniciarParsons();
    iniciarTrazas();
    iniciarBuscador();
    iniciarWidgets();
    iniciarDiagramas();
  });
  CAI.pintarProgreso = pintarProgreso;
})();
