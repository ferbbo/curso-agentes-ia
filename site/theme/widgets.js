// Componentes con estado propio: panel de hoy, repaso espaciado, progreso, calculadora de costos y selector de arquitectura.
(() => {
  'use strict';
  const { estado, guardar, hoy, $, $$, INTERVALOS, pendientes, widgets, CLAVE } = window.CAI;
  const h = (html) => {
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content;
  };
  const paginas = () => (window.CURSO?.paginas || []).filter((p) => p.parte !== 'apoyo');
  const usd = (n) => (n < 0.01 ? `US$ ${n.toFixed(4)}` : n < 10 ? `US$ ${n.toFixed(3)}` : `US$ ${n.toFixed(2)}`);
  const num = (n) => Math.round(n).toLocaleString('es-CO');

  // ---------- panel de hoy (portada) ----------
  widgets.hoy = (el) => {
    const todas = paginas();
    const hechas = todas.filter((p) => estado.hechas[p.id]).length;
    const labs = todas.filter((p) => p.tipo === 'lab');
    const labsHechos = labs.filter((p) => estado.hechas[p.id]).length;
    const sig = todas.find((p) => !estado.hechas[p.id]);
    const cont = estado.visto && !estado.hechas[estado.visto.id] ? estado.visto : sig;
    const n = pendientes();
    el.className = 'hoy';
    el.replaceChildren(
      h(`
      <div><h3>${hechas ? 'Sigue donde ibas' : 'Empieza aquí'}</h3>
        <p class="hoy__grande">${cont ? cont.titulo : 'Terminaste todas las páginas'}</p>
        ${cont ? `<p><a class="boton" href="${cont.archivo}.html">${hechas ? 'Continuar' : 'Abrir la preparación'}</a></p>` : '<p><a class="boton" href="proyecto-final.html">Ver el proyecto final</a></p>'}
      </div>
      <div><h3>Tu avance</h3>
        <p class="hoy__grande">${hechas} de ${todas.length} páginas</p>
        <div class="hoy__medidor" role="img" aria-label="${hechas} de ${todas.length} páginas completadas"><i style="width:${todas.length ? (100 * hechas) / todas.length : 0}%"></i></div>
        <p>${labsHechos} de ${labs.length} laboratorios terminados.</p>
      </div>
      <div><h3>Repaso de hoy</h3>
        <p class="hoy__grande">${n ? `${n} ${n === 1 ? 'tarjeta' : 'tarjetas'}` : 'Nada pendiente'}</p>
        <p>${n ? '<a href="repaso.html">Repasar ahora</a>. Toma unos cinco minutos.' : 'Las tarjetas aparecen al día siguiente de completar una página.'}</p>
      </div>`),
    );
  };

  // ---------- repaso espaciado (Leitner, 5 cajas) ----------
  widgets.repaso = (el) => {
    const mazo = new Map((window.MAZO || []).map((c) => [c.id, c]));
    const titulo = (id) => (window.CURSO?.paginas || []).find((p) => p.id === id)?.titulo || '';
    let cola = [];
    let vista = false;
    const armar = (todo) => {
      cola = Object.entries(estado.cartas)
        .filter(([id, c]) => mazo.has(id) && (todo || c.t <= hoy()))
        .map(([id]) => id)
        .sort(() => Math.random() - 0.5);
      vista = false;
    };
    const cajas = () => {
      const n = [0, 0, 0, 0, 0, 0];
      for (const [id, c] of Object.entries(estado.cartas)) if (mazo.has(id)) n[c.c]++;
      return `<div class="repaso__cajas" aria-label="Tarjetas por caja">${[1, 2, 3, 4, 5]
        .map((k) => `<div><strong>${n[k]}</strong>Caja ${k}<br>cada ${INTERVALOS[k]} ${INTERVALOS[k] === 1 ? 'día' : 'días'}</div>`)
        .join('')}</div>`;
    };
    const pintar = () => {
      const activas = Object.keys(estado.cartas).filter((id) => mazo.has(id)).length;
      if (!activas) {
        el.replaceChildren(
          h(`<h3>Todavía no tienes tarjetas</h3><p>El mazo tiene ${mazo.size} tarjetas repartidas por los módulos. Cada vez que marcas una página como completada, sus tarjetas entran aquí y te tocan al día siguiente.</p><p><a class="boton" href="index.html">Ir a la ruta del curso</a></p>`),
        );
        return;
      }
      if (!cola.length) {
        const manana = Object.values(estado.cartas).filter((c) => c.t === hoy() + 1).length;
        el.replaceChildren(
          h(`<h3>Nada pendiente por hoy</h3><p>Tienes ${activas} tarjetas activas. Mañana te tocan ${manana}.</p>${cajas()}<p><button type="button" class="boton boton--suave" data-r="todo">Repasar todo el mazo activo de todos modos</button></p>`),
        );
        $('[data-r=todo]', el).addEventListener('click', () => {
          armar(true);
          pintar();
        });
        return;
      }
      const c = mazo.get(cola[0]);
      el.replaceChildren(
        h(`<p class="w-nota">Quedan ${cola.length} en esta sesión. Responde en voz alta o por escrito antes de voltear.</p>
        <div class="repaso__carta"><p class="repaso__p">${c.p}</p>${vista ? `<p class="repaso__r">${c.r}</p>` : ''}<p class="repaso__origen">De: ${titulo(c.pagina)}</p></div>
        <div class="repaso__botones">${
          vista
            ? '<button type="button" class="boton boton--suave" data-r="no">No la sabía</button><button type="button" class="boton" data-r="si">La sabía</button>'
            : '<button type="button" class="boton" data-r="ver">Mostrar respuesta</button>'
        }</div>${cajas()}`),
      );
      $('[data-r]', el).focus({ preventScroll: true });
    };
    el.addEventListener('click', (e) => {
      const r = e.target.dataset?.r;
      if (!r || r === 'todo') return;
      const id = cola[0];
      if (r === 'ver') vista = true;
      else {
        const st = estado.cartas[id];
        if (r === 'si') {
          st.c = Math.min(5, st.c + 1);
          st.t = hoy() + INTERVALOS[st.c];
          cola.shift();
        } else {
          st.c = 1;
          st.t = hoy() + 1;
          cola.push(cola.shift());
          if (cola.length === 1) cola.shift();
        }
        vista = false;
        guardar();
        window.CAI.pintarProgreso();
      }
      pintar();
    });
    armar(false);
    pintar();
  };

  // ---------- progreso ----------
  widgets.progreso = (el) => {
    const pintar = () => {
      const todas = paginas();
      const hechas = todas.filter((p) => estado.hechas[p.id]);
      const horas = todas.reduce((s, p) => s + p.horas, 0);
      const horasHechas = hechas.reduce((s, p) => s + p.horas, 0);
      const partes = (window.CURSO?.partes || []).filter((pt) => todas.some((p) => p.parte === pt.id));
      el.replaceChildren(
        h(`<div class="prog__total">
          <div><strong>${hechas.length}/${todas.length}</strong><span>páginas completadas</span></div>
          <div><strong>${hechas.filter((p) => p.tipo === 'lab').length}/${todas.filter((p) => p.tipo === 'lab').length}</strong><span>laboratorios</span></div>
          <div><strong>${Math.round(horasHechas)}/${Math.round(horas)} h</strong><span>de trabajo estimado</span></div>
          <div><strong>${Object.keys(estado.cartas).length}</strong><span>tarjetas en repaso</span></div>
        </div>
        ${partes
          .map((pt) => {
            const ps = todas.filter((p) => p.parte === pt.id);
            const n = ps.filter((p) => estado.hechas[p.id]).length;
            return `<div class="prog__parte"><span>${pt.titulo}</span><div class="hoy__medidor" role="img" aria-label="${n} de ${ps.length}"><i style="width:${(100 * n) / ps.length}%"></i></div><strong>${n}/${ps.length}</strong></div>`;
          })
          .join('')}
        <p class="w-nota">Tu avance, tus respuestas y tus tarjetas se guardan solo en este navegador. Exporta un archivo si cambias de equipo o antes de borrar datos del sitio.</p>
        <div class="prog__acciones">
          <button type="button" class="boton" data-g="exportar">Exportar mi progreso</button>
          <label class="boton boton--suave">Importar un archivo<input type="file" accept="application/json" hidden></label>
          <button type="button" class="boton boton--suave" data-g="borrar">Borrar todo</button>
        </div><p class="w-nota" data-g="msg" aria-live="polite"></p>`),
      );
    };
    el.addEventListener('click', (e) => {
      const g = e.target.dataset?.g;
      if (g === 'exportar') {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(estado, null, 2)], { type: 'application/json' }));
        a.download = `agentes-con-codigo-progreso-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(a.href);
      }
      if (g === 'borrar') {
        if (e.target.dataset.seguro) {
          localStorage.removeItem(CLAVE);
          location.reload();
        } else {
          e.target.dataset.seguro = '1';
          e.target.textContent = 'Pulsa otra vez para borrar todo. No se puede deshacer.';
        }
      }
    });
    el.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const datos = JSON.parse(await f.text());
        if (typeof datos !== 'object' || !datos.hechas) throw new Error('formato');
        Object.assign(estado, datos);
        guardar();
        pintar();
        window.CAI.pintarProgreso();
        $('[data-g=msg]', el).textContent = 'Progreso importado.';
      } catch {
        $('[data-g=msg]', el).textContent = 'Ese archivo no es un progreso exportado desde este curso.';
      }
    });
    pintar();
  };

  // ---------- calculadora de costos de un agente ----------
  widgets.costos = (el) => {
    const P = window.PRECIOS || { verificado: '', modelos: [] };
    if (!P.modelos.length) {
      el.textContent = 'Faltan los precios de los modelos.';
      return;
    }
    el.replaceChildren(
      h(`<h3>¿Cuánto cuesta una ejecución del agente?</h3>
      <p class="w-nota">En cada paso del loop se reenvía toda la conversación. Por eso los tokens de entrada crecen con el cuadrado de los pasos y dominan la factura.</p>
      <div class="w-campos">
        <label>Modelo<select data-c="modelo">${P.modelos.map((m, i) => `<option value="${i}">${m.nombre}</option>`).join('')}</select></label>
        <label>Pasos del loop<input data-c="pasos" type="number" min="1" max="60" value="8"></label>
        <label>Prefijo estable (system + tools), tokens<input data-c="prefijo" type="number" min="0" step="100" value="2500"></label>
        <label>Tokens nuevos por paso (resultados de tools)<input data-c="nuevo" type="number" min="0" step="50" value="600"></label>
        <label>Tokens de salida por paso<input data-c="salida" type="number" min="0" step="10" value="150"></label>
        <label>Ejecuciones al día<input data-c="dia" type="number" min="1" step="50" value="1000"></label>
      </div>
      <div class="w-barras" data-c="barras"></div>
      <p class="w-nota" data-c="detalle"></p>
      <p class="w-nota">Precios por millón de tokens verificados el ${P.verificado}. Cambian seguido: confirma en la página de precios del proveedor antes de decidir.</p>`),
    );
    const v = (k) => Math.max(0, Number($(`[data-c=${k}]`, el).value) || 0);
    const calc = (m, pasos, prefijo, nuevo, salida, cache) => {
      let entrada = 0;
      let enCache = 0;
      for (let i = 0; i < pasos; i++) {
        const total = prefijo + i * (nuevo + salida);
        // con caché: desde el segundo paso, todo lo ya enviado se lee de caché
        const leido = cache && i > 0 ? prefijo + (i - 1) * (nuevo + salida) : 0;
        enCache += leido;
        entrada += total - leido;
      }
      const precioCache = m.cache ?? m.entrada;
      return {
        tokensEntrada: entrada + enCache,
        costo: (entrada * m.entrada + enCache * precioCache + pasos * salida * m.salida) / 1e6,
      };
    };
    const pintar = () => {
      const m = P.modelos[v('modelo')];
      const args = [v('pasos'), v('prefijo'), v('nuevo'), v('salida')];
      const base = calc(m, ...args, false);
      const filas = [{ n: `${m.nombre}, sin caché`, c: base.costo, k: '' }];
      if (m.cache != null) filas.push({ n: `${m.nombre}, con caché de prompt`, c: calc(m, ...args, true).costo, k: 'w-barra--c' });
      const barato = P.modelos.reduce((a, b) => (b.entrada < a.entrada ? b : a));
      if (barato !== m) filas.push({ n: `${barato.nombre}, sin caché`, c: calc(barato, ...args, false).costo, k: 'w-barra--b' });
      const max = Math.max(...filas.map((f) => f.c)) || 1;
      $('[data-c=barras]', el).innerHTML = filas
        .map((f) => `<div class="w-barra ${f.k}"><span>${f.n}</span><div class="w-barra__pista"><i style="width:${Math.max(2, (100 * f.c) / max)}%"></i></div><strong>${usd(f.c)}</strong></div>`)
        .join('');
      $('[data-c=detalle]', el).textContent = `Una ejecución envía ${num(base.tokensEntrada)} tokens de entrada en total y genera ${num(args[0] * args[3])} de salida. Con ${num(v('dia'))} ejecuciones al día: ${usd(base.costo * v('dia'))} diarios, ${usd(base.costo * v('dia') * 30)} al mes.`;
    };
    el.addEventListener('input', pintar);
    pintar();
  };

  // ---------- selector de arquitectura ----------
  const ARBOL = {
    inicio: {
      q: '¿Una sola llamada al modelo, con buen prompt y el contexto necesario, resuelve la tarea?',
      ops: [
        ['Sí, casi siempre', 'v:llamada'],
        ['No: hacen falta varios pasos o datos que el modelo no tiene', 'pasos'],
      ],
    },
    pasos: {
      q: '¿Puedes escribir de antemano la lista de pasos que resuelven la tarea?',
      ops: [
        ['Sí, el camino es conocido', 'categorias'],
        ['No: los pasos dependen de lo que se vaya encontrando', 'ventana'],
      ],
    },
    categorias: {
      q: '¿Las entradas caen en categorías que piden tratamientos distintos?',
      ops: [
        ['Sí (por ejemplo: consulta, compra, reclamo)', 'v:router'],
        ['No, todas siguen el mismo camino', 'independientes'],
      ],
    },
    independientes: {
      q: '¿Hay subtareas que no dependen entre sí y pueden correr a la vez?',
      ops: [
        ['Sí', 'v:paralelo'],
        ['No, cada paso necesita el resultado del anterior', 'criterio'],
      ],
    },
    criterio: {
      q: '¿Tienes criterios claros de calidad y la respuesta mejora de forma medible cuando alguien la revisa?',
      ops: [
        ['Sí', 'v:evaluador'],
        ['No', 'v:cadena'],
      ],
    },
    ventana: {
      q: '¿El trabajo cabe en una ventana de contexto y avanza sobre todo en secuencia?',
      ops: [
        ['Sí', 'v:agente'],
        ['No: es demasiada información o muchas líneas de búsqueda', 'lectura'],
      ],
    },
    lectura: {
      q: '¿Lo que desborda el contexto es trabajo de lectura que se puede repartir (investigar, explorar, revisar)?',
      ops: [
        ['Sí', 'v:orquestador'],
        ['No: hay estado compartido o varias partes que escriben', 'v:agente-largo'],
      ],
    },
  };
  const VEREDICTOS = {
    llamada: ['No necesitas un agente', 'Una llamada bien diseñada (con recuperación de datos si hace falta) es más barata, más rápida y más fácil de evaluar. Añade complejidad solo cuando midas que esto no alcanza.', 'm01-que-es-un-agente.html', 'Módulo 1'],
    router: ['Workflow con router', 'Clasifica la entrada y envíala a un camino especializado. Es la arquitectura de closy-bot. El riesgo está en el clasificador: mídelo con un conjunto de casos etiquetados.', 'm05-workflows.html', 'Módulo 5'],
    paralelo: ['Workflow en paralelo', 'Divide en secciones independientes o pide varias opiniones y agrega en código. Ganas latencia y enfoque; pagas más tokens.', 'm05-workflows.html', 'Módulo 5'],
    evaluador: ['Generador y evaluador', 'Un modelo propone, otro juzga contra criterios explícitos y se itera con un tope de vueltas. Solo vale si el evaluador es confiable: valídalo contra etiquetas humanas.', 'm05-workflows.html', 'Módulo 5'],
    cadena: ['Cadena de prompts', 'Pasos fijos donde cada llamada recibe la salida de la anterior, con validaciones en código entre uno y otro. Es el punto de partida más predecible.', 'm05-workflows.html', 'Módulo 5'],
    agente: ['Agente único con herramientas', 'Un loop en el que el modelo decide qué herramienta usar hasta terminar. Ponle límite de pasos y de costo, y aprobación humana para lo irreversible.', 'm03-loop-del-agente.html', 'Módulo 3'],
    orquestador: ['Orquestador con subagentes', 'Un agente reparte trabajo de lectura a subagentes con contexto propio y sintetiza. Regla práctica: muchos leen, uno solo escribe. Cuesta varias veces más tokens que un agente único.', 'm06-multiagente.html', 'Módulo 6'],
    'agente-largo': ['Agente único con compactación y notas', 'Con estado compartido, repartir entre agentes produce decisiones en conflicto. Mantén un solo agente y gestiona el contexto: compactación, notas en archivos y un plan como artefacto.', 'm04-contexto.html', 'Módulo 4'],
  };
  widgets['selector-patron'] = (el) => {
    let camino = [];
    const pintar = (nodo) => {
      const rastro = camino.length ? `<p class="w-camino">${camino.map((c) => `«${c}»`).join(' › ')}</p>` : '';
      if (nodo.startsWith('v:')) {
        const [t, d, url, mod] = VEREDICTOS[nodo.slice(2)];
        el.replaceChildren(
          h(`<h3>¿Qué arquitectura necesita tu problema?</h3>${rastro}<div class="w-veredicto"><h4>${t}</h4><p>${d}</p><p><a href="${url}">Se trabaja en el ${mod}</a></p></div><p><button type="button" class="boton boton--suave" data-s="inicio">Empezar de nuevo</button></p>`),
        );
        return;
      }
      const n = ARBOL[nodo];
      el.replaceChildren(
        h(`<h3>¿Qué arquitectura necesita tu problema?</h3>${rastro}<p><strong>${n.q}</strong></p><div class="w-opciones">${n.ops.map(([t, d]) => `<button type="button" data-s="${d}">${t}</button>`).join('')}</div>${camino.length ? '<p><button type="button" class="boton boton--suave" data-s="inicio">Empezar de nuevo</button></p>' : ''}`),
      );
    };
    el.addEventListener('click', (e) => {
      const s = e.target.closest('[data-s]')?.dataset.s;
      if (!s) return;
      if (s === 'inicio') camino = [];
      else camino.push(e.target.closest('[data-s]').textContent.split(' (')[0].split(':')[0]);
      pintar(s);
    });
    pintar('inicio');
  };
})();
