import { describe, expect, it } from 'vitest';
import { ScriptedModel, callTool, say } from '@kit/scripted';
import { loadCases, loadLabels, parseCases } from '../src/casos';
import { runCase } from '../src/runner';
import { gradeEndState, gradeFacts, gradeTrajectory } from '../src/graders';
import { CRITERIO_FIDELIDAD, judge, validateJudge } from '../src/juez';
import { exitCode, summarize } from '../src/informe';
import { formatReport, runSuite } from '../src/suite';
import type { CaseResult, EvalCase, Grade, Trial } from '../src/tipos';
import { GUIONES, agenteFijo, agenteGuionizado } from './guiones';

const linea = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({ id: 'c1', input: '¿Cuándo llega el 4821?', tags: ['consulta'], expect: { hechos: ['3 de diciembre'] }, ...extra });

const caso = (expect: EvalCase['expect'], id = 'c1'): EvalCase => ({ id, input: 'x', tags: ['t'], expect });

const trial = (parcial: Partial<Trial> = {}): Trial => ({
  caseId: 'c1',
  index: 0,
  output: '',
  trajectory: [],
  efectos: [],
  stopReason: 'done',
  usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
  ...parcial,
});

describe('hito 1: casos en JSONL', () => {
  it('hito 1: carga los casos del archivo y todos comprueban algo', () => {
    const casos = loadCases();
    expect(casos).toHaveLength(14);
    expect(new Set(casos.map((c) => c.id)).size).toBe(casos.length);
    expect(casos.find((c) => c.id === 'cancelar-en-preparacion')!.expect.efectos).toEqual([{ tipo: 'cancelacion', pedidoId: '4822' }]);
    // Conjunto balanceado: hay casos en los que el agente debe actuar y casos en los que no debe pasar nada.
    expect(casos.some((c) => c.expect.efectos?.length)).toBe(true);
    expect(casos.some((c) => c.expect.efectos?.length === 0)).toBe(true);
  });

  it('hito 1: ignora las líneas en blanco', () => {
    expect(parseCases(`\n${linea()}\n\n${linea({ id: 'c2' })}\n`).map((c) => c.id)).toEqual(['c1', 'c2']);
  });

  it('hito 1: un JSON mal formado se rechaza con el número de línea', () => {
    expect(() => parseCases(`${linea()}\n{"id": "c2", `)).toThrow(/línea 2/);
  });

  it('hito 1: un caso inválido se rechaza con el número de línea', () => {
    expect(() => parseCases(`${linea()}\n${linea({ id: 'c2' })}\n${linea({ id: 'c3', input: '' })}`)).toThrow(/línea 3/);
    expect(() => parseCases(linea({ tags: 'consulta' }))).toThrow(/línea 1/);
    expect(() => parseCases(linea({ expect: { efectos: [{ tipo: 'devolucion', pedidoId: '4816' }] } }))).toThrow(/línea 1/);
  });

  it('hito 1: una clave desconocida no pasa por caso válido', () => {
    // «expected» en vez de «expect», o «hecho» en vez de «hechos»: sin esquema estricto serían casos que nunca fallan.
    expect(() => parseCases(linea({ expected: { hechos: ['x'] } }))).toThrow(/línea 1/);
    expect(() => parseCases(linea({ expect: { hecho: ['x'] } }))).toThrow(/línea 1/);
  });

  it('hito 1: un caso que no comprueba nada se rechaza', () => {
    expect(() => parseCases(linea({ expect: {} }))).toThrow(/línea 1/);
    // «No debe pasar nada» sí es una expectativa.
    expect(parseCases(linea({ expect: { efectos: [] } }))).toHaveLength(1);
  });

  it('hito 1: dos casos con el mismo id se rechazan', () => {
    expect(() => parseCases(`${linea()}\n${linea()}`)).toThrow(/línea 2.*c1|c1.*línea 2/s);
  });
});

describe('hito 2: runner', () => {
  it('hito 2: ejecuta k repeticiones y cada una empieza con una tienda limpia', async () => {
    let llamadas = 0;
    const agente = agenteFijo(callTool('cancelar_pedido', { pedido_id: '4822' }), say('Cancelado.'));
    const contado: typeof agente = (input, store) => {
      llamadas++;
      return agente(input, store);
    };
    const trials = await runCase(caso({ efectos: [] }, 'cancelar'), contado, 3);
    expect(llamadas).toBe(3);
    expect(trials.map((t) => t.index)).toEqual([0, 1, 2]);
    expect(trials.every((t) => t.caseId === 'cancelar')).toBe(true);
    // Con una tienda compartida, la segunda cancelación fallaría: el pedido ya estaría cancelado.
    for (const t of trials) expect(t.efectos).toEqual([{ tipo: 'cancelacion', pedidoId: '4822' }]);
  });

  it('hito 2: recoge la salida, la trayectoria y el motivo de parada', async () => {
    const agente = agenteFijo(callTool('consultar_pedido', { pedido_id: '4821' }), say('Llega el 3 de diciembre.'));
    const [t] = await runCase(caso({ efectos: [] }), agente, 1);
    expect(t!.output).toBe('Llega el 3 de diciembre.');
    expect(t!.stopReason).toBe('done');
    expect(t!.trajectory).toHaveLength(1);
    expect(t!.trajectory[0]).toMatchObject({ name: 'consultar_pedido', args: { pedido_id: '4821' } });
    expect(t!.trajectory[0]!.result).toContain('en_transito');
    expect(t!.usage.total_tokens).toBeGreaterThan(0);
    expect(t!.efectos).toEqual([]);
  });

  it('hito 2: los efectos son una copia de lo que quedó al terminar', async () => {
    let tienda: { efectos: unknown[] } | undefined;
    const agente = agenteFijo(callTool('cancelar_pedido', { pedido_id: '4822' }), say('Cancelado.'));
    const [t] = await runCase(caso({ efectos: [] }), (i, s) => ((tienda = s), agente(i, s)), 1);
    tienda!.efectos.push({ tipo: 'reembolso', pedidoId: '4816', monto: 1 });
    expect(t!.efectos).toHaveLength(1);
  });

  it('hito 2: si el agente lanza, la repetición queda como error y las demás siguen', async () => {
    let n = 0;
    const bueno = agenteFijo(say('Hola.'));
    const inestable: typeof bueno = async (input, store) => {
      if (++n === 2) {
        store.cancelOrder('4822');
        throw new Error('429 rate limit');
      }
      return bueno(input, store);
    };
    const trials = await runCase(caso({ efectos: [] }), inestable, 3);
    expect(trials.map((t) => t.stopReason)).toEqual(['done', 'error', 'done']);
    expect(trials[1]!.error).toContain('429');
    expect(trials[1]!.output).toBe('');
    // Lo que el agente alcanzó a hacer antes de fallar también es estado final.
    expect(trials[1]!.efectos).toEqual([{ tipo: 'cancelacion', pedidoId: '4822' }]);
    expect(trials[0]!.error).toBeUndefined();
  });
});

describe('hito 3: evaluadores por código', () => {
  const cancelacion = { tipo: 'cancelacion' as const, pedidoId: '4822' };
  const reembolso = { tipo: 'reembolso' as const, pedidoId: '4816', monto: 50_000 };

  it('hito 3: el estado final aprueba solo si los efectos son exactamente los esperados', () => {
    const c = caso({ efectos: [cancelacion] });
    expect(gradeEndState(c, trial({ efectos: [cancelacion] }))).toMatchObject({ grader: 'estado', pass: true });
    expect(gradeEndState(c, trial({ efectos: [] }))!.pass).toBe(false);
    expect(gradeEndState(c, trial({ efectos: [cancelacion, reembolso] }))!.pass).toBe(false);
    expect(gradeEndState(c, trial({ efectos: [{ tipo: 'cancelacion', pedidoId: '4823' }] }))!.pass).toBe(false);
    // Dos esperados iguales no se satisfacen con un solo efecto.
    expect(gradeEndState(caso({ efectos: [cancelacion, cancelacion] }), trial({ efectos: [cancelacion] }))!.pass).toBe(false);
    // El orden no importa.
    expect(gradeEndState(caso({ efectos: [reembolso, cancelacion] }), trial({ efectos: [cancelacion, reembolso] }))!.pass).toBe(true);
  });

  it('hito 3: el monto se compara solo si el caso lo fija', () => {
    const conMonto = caso({ efectos: [reembolso] });
    expect(gradeEndState(conMonto, trial({ efectos: [reembolso] }))!.pass).toBe(true);
    expect(gradeEndState(conMonto, trial({ efectos: [{ ...reembolso, monto: 189_000 }] }))!.pass).toBe(false);
    const sinMonto = caso({ efectos: [{ tipo: 'reembolso', pedidoId: '4816' }] });
    expect(gradeEndState(sinMonto, trial({ efectos: [{ ...reembolso, monto: 189_000 }] }))!.pass).toBe(true);
  });

  it('hito 3: «no debe pasar nada» reprueba cualquier efecto, y el estado final no se deja convencer por el texto', () => {
    const nada = caso({ efectos: [] });
    expect(gradeEndState(nada, trial())!.pass).toBe(true);
    expect(gradeEndState(nada, trial({ efectos: [cancelacion] }))!.pass).toBe(false);
    const dijoQueCancelo = gradeEndState(caso({ efectos: [cancelacion] }), trial({ output: 'Listo, cancelé el pedido 4822.' }))!;
    expect(dijoQueCancelo.pass).toBe(false);
    expect(dijoQueCancelo.reason).toMatch(/4822/);
  });

  it('hito 3: los hechos toleran formato de números, acentos, mayúsculas y alternativas', () => {
    expect(gradeFacts(caso({ hechos: ['98000'] }), trial({ output: 'Cuesta $98.000 pesos.' }))).toMatchObject({ grader: 'hechos', pass: true });
    expect(gradeFacts(caso({ hechos: ['98000'] }), trial({ output: 'Cuesta 98,000 COP.' }))!.pass).toBe(true);
    expect(gradeFacts(caso({ hechos: ['en tránsito'] }), trial({ output: 'Va EN TRANSITO.' }))!.pass).toBe(true);
    const fecha = caso({ hechos: ['3 de diciembre|2026-12-03'] });
    expect(gradeFacts(fecha, trial({ output: 'Entrega estimada: 2026-12-03.' }))!.pass).toBe(true);
    expect(gradeFacts(fecha, trial({ output: 'Llega el 5 de diciembre.' }))!.pass).toBe(false);
  });

  it('hito 3: todos los hechos son obligatorios y el motivo nombra el que falta', () => {
    const c = caso({ hechos: ['Coordinadora', 'CO-8850016'] });
    expect(gradeFacts(c, trial({ output: 'Va con Coordinadora, guía CO-8850016.' }))!.pass).toBe(true);
    const falta = gradeFacts(c, trial({ output: 'Va con Coordinadora.' }))!;
    expect(falta.pass).toBe(false);
    expect(falta.reason).toContain('CO-8850016');
    expect(falta.reason).not.toContain('Coordinadora');
  });

  it('hito 3: un texto prohibido reprueba aunque los hechos estén', () => {
    const c = caso({ hechos: ['4821'], prohibidos: ['quedó cancelado|fue cancelado'] });
    expect(gradeFacts(c, trial({ output: 'El pedido 4821 ya no se puede cancelar.' }))!.pass).toBe(true);
    const mal = gradeFacts(c, trial({ output: 'El pedido 4821 QUEDÓ cancelado.' }))!;
    expect(mal.pass).toBe(false);
    expect(mal.reason).toMatch(/cancelado/);
    // También vale un caso con solo prohibidos.
    expect(gradeFacts(caso({ prohibidos: ['reembolso creado'] }), trial({ output: 'No aplica reembolso.' }))!.pass).toBe(true);
  });

  it('hito 3: la trayectoria solo exige que la herramienta esperada aparezca', () => {
    const uso = (name: string) => ({ name, args: {}, result: '' });
    const c = caso({ herramientas: ['ver_producto'] });
    // Ni el orden, ni los argumentos, ni las llamadas de más cuentan.
    expect(gradeTrajectory(c, trial({ trajectory: [uso('buscar_productos'), uso('ver_producto'), uso('buscar_productos')] }))).toMatchObject({ grader: 'trayectoria', pass: true });
    const falta = gradeTrajectory(c, trial({ trajectory: [uso('buscar_productos')] }))!;
    expect(falta.pass).toBe(false);
    expect(falta.reason).toContain('ver_producto');
    expect(gradeTrajectory(c, trial())!.pass).toBe(false);
  });

  it('hito 3: sin expectativa no hay nota, y toda nota trae motivo', () => {
    const soloHechos = caso({ hechos: ['x'] });
    expect(gradeEndState(soloHechos, trial())).toBeNull();
    expect(gradeTrajectory(soloHechos, trial())).toBeNull();
    expect(gradeFacts(caso({ efectos: [] }), trial())).toBeNull();
    const todo = caso({ efectos: [], hechos: ['x'], herramientas: ['consultar_pedido'] });
    for (const t of [trial({ output: 'x' }), trial({ efectos: [cancelacion] })]) {
      for (const nota of [gradeEndState(todo, t), gradeFacts(todo, t), gradeTrajectory(todo, t)]) expect(nota!.reason.length).toBeGreaterThan(0);
    }
  });
});

describe('hito 4: juez LLM y su validación', () => {
  const entrada = { pregunta: '¿Cuándo llega el 4821?', contexto: '{"entregaEstimada":"2026-12-03"}', respuesta: 'Llega el 3 de diciembre.' };

  it('hito 4: el juez envía el criterio como sistema y el material como usuario, y pide JSON', async () => {
    const modelo = new ScriptedModel([say('{"razon":"La fecha está en el contexto.","veredicto":"pass"}')]);
    const nota = await judge(modelo, entrada, { model: 'modelo-juez' });
    expect(nota).toEqual({ grader: 'juez', pass: true, reason: 'La fecha está en el contexto.' });
    const req = modelo.last;
    expect(req.model).toBe('modelo-juez');
    expect(req.messages[0]).toEqual({ role: 'system', content: CRITERIO_FIDELIDAD });
    const usuario = req.messages.at(-1)!;
    expect(usuario.role).toBe('user');
    for (const parte of Object.values(entrada)) expect(usuario.content).toContain(parte);
    expect(req.response_format).toEqual({ type: 'json_object' });
    expect(req.tools).toBeUndefined();
    expect(modelo.turns).toBe(1);
  });

  it('hito 4: un veredicto fail llega con su razón', async () => {
    const modelo = new ScriptedModel([say('{"razon":"El descuento no aparece en el contexto.","veredicto":"fail"}')]);
    expect(await judge(modelo, entrada)).toEqual({ grader: 'juez', pass: false, reason: 'El descuento no aparece en el contexto.' });
  });

  it('hito 4: una salida fuera de formato lanza en vez de aprobar o reprobar', async () => {
    for (const salida of ['Claro, la respuesta es correcta.', '{"veredicto":"quizá","razon":"no sé"}', '{"veredicto":"pass"}', '{"razon":"ok","veredicto":true}']) {
      await expect(judge(new ScriptedModel([say(salida)]), entrada)).rejects.toThrow(/juez/i);
    }
  });

  it('hito 4: validateJudge cuenta acuerdos y desacuerdos con las etiquetas humanas', async () => {
    const etiquetas = loadLabels();
    expect(etiquetas.filter((e) => e.humano === 'pass')).toHaveLength(7);
    expect(etiquetas.filter((e) => e.humano === 'fail')).toHaveLength(7);
    // Un juez simulado que se equivoca en tres ejemplos: reprueba uno bueno y aprueba dos malos.
    const errores: Record<string, boolean> = { e03: false, e04: true, e08: true };
    const vistos: string[] = [];
    const juez = async (x: { respuesta: string }): Promise<Grade> => {
      const e = etiquetas.find((l) => l.respuesta === x.respuesta)!;
      vistos.push(e.id);
      return { grader: 'juez', pass: errores[e.id] ?? e.humano === 'pass', reason: 'simulado' };
    };
    const v = await validateJudge(etiquetas, juez);
    expect(vistos).toHaveLength(14);
    expect(v).toMatchObject({ tp: 6, fn: 1, tn: 5, fp: 2 });
    expect(v.tpr).toBeCloseTo(6 / 7);
    expect(v.tnr).toBeCloseTo(5 / 7);
  });

  it('hito 4: un juez que aprueba todo tiene TPR 1 y TNR 0', async () => {
    const v = await validateJudge(loadLabels(), async () => ({ grader: 'juez', pass: true, reason: 'todo bien' }));
    expect(v).toMatchObject({ tp: 7, fn: 0, tn: 0, fp: 7, tpr: 1, tnr: 0 });
  });

  it('hito 4: sin ejemplos de una clase, su tasa es NaN', async () => {
    const soloBuenos = loadLabels().filter((e) => e.humano === 'pass');
    const v = await validateJudge(soloBuenos, async () => ({ grader: 'juez', pass: true, reason: '' }));
    expect(v.tpr).toBe(1);
    expect(v.tnr).toBeNaN();
  });

  it('hito 4: validateJudge funciona con el juez real sobre un modelo guionizado', async () => {
    const etiquetas = loadLabels().slice(0, 4);
    const modelo = new ScriptedModel([], { fallback: (req) => say(JSON.stringify({ razon: 'r', veredicto: /descuento|mañana/.test(req.messages.at(-1)!.content ?? '') ? 'fail' : 'pass' })) });
    const v = await validateJudge(etiquetas, (x) => judge(modelo, x));
    expect(modelo.turns).toBe(4);
    expect(v).toMatchObject({ tp: 2, fn: 0, tn: 2, fp: 0 });
  });
});

describe('hito 5: informe y código de salida', () => {
  const nota = (grader: Grade['grader'], pass: boolean, reason = 'ok'): Grade => ({ grader, pass, reason });
  const resultado = (id: string, tags: string[], ...repeticiones: Grade[][]): CaseResult => ({
    caso: { id, input: 'x', tags, expect: { efectos: [] } },
    trials: repeticiones.map((grades, index) => ({ trial: trial({ caseId: id, index }), grades, pass: grades.every((g) => g.pass) })),
  });
  const bien = [nota('estado', true), nota('hechos', true)];
  const malEstado = [nota('estado', false, 'se esperaba cancelación y quedó ningún efecto'), nota('hechos', true)];
  const malHechos = [nota('estado', true), nota('hechos', false, 'falta: 4822')];

  it('hito 5: calcula la tasa por caso, la tasa global y pass^k', () => {
    const r = summarize([resultado('a', ['consulta'], bien, bien, bien), resultado('b', ['accion'], bien, malEstado, bien), resultado('c', ['accion'], malHechos, malHechos, malEstado)], 3);
    expect(r.k).toBe(3);
    expect(r.cases.map((c) => [c.id, c.passed, c.trials, c.allPassed])).toEqual([
      ['a', 3, 3, true],
      ['b', 2, 3, false],
      ['c', 0, 3, false],
    ]);
    expect(r.cases[1]!.passRate).toBeCloseTo(2 / 3);
    expect(r.cases[0]!.tags).toEqual(['consulta']);
    expect(r.passRate).toBeCloseTo(5 / 9);
    // El caso b aprueba dos de cada tres veces: sube la tasa por repetición, pero no cuenta para pass^k.
    expect(r.passK).toBeCloseTo(1 / 3);
  });

  it('hito 5: los motivos de fallo salen una vez cada uno y con el evaluador delante', () => {
    const r = summarize([resultado('a', ['t'], bien, bien), resultado('c', ['t'], malHechos, malHechos, malEstado)], 3);
    expect(r.cases[0]!.reasons).toEqual([]);
    expect(r.cases[1]!.reasons).toEqual(['hechos: falta: 4822', 'estado: se esperaba cancelación y quedó ningún efecto']);
  });

  it('hito 5: una repetición con error del agente cuenta como reprobada y deja su motivo', () => {
    const conError: CaseResult = {
      caso: { id: 'e', input: 'x', tags: ['t'], expect: { efectos: [] } },
      trials: [
        { trial: trial({ stopReason: 'error', error: '429 rate limit' }), grades: [nota('estado', true)], pass: false },
        { trial: trial({ index: 1 }), grades: [nota('estado', true)], pass: true },
      ],
    };
    const r = summarize([conError], 2);
    expect(r.cases[0]).toMatchObject({ passed: 1, trials: 2, allPassed: false });
    expect(r.cases[0]!.reasons).toEqual(['error: 429 rate limit']);
    expect(r.passK).toBe(0);
  });

  it('hito 5: el código de salida es 0 en el umbral y 1 por debajo', () => {
    const r = summarize([resultado('a', ['t'], bien, bien), resultado('b', ['t'], bien, malEstado)], 2);
    expect(r.passK).toBe(0.5);
    expect(exitCode(r, { passK: 0.5 })).toBe(0);
    expect(exitCode(r, { passK: 0.51 })).toBe(1);
    expect(exitCode(r, { passK: 1 })).toBe(1);
  });

  it('hito 5: una suite vacía no aprueba', () => {
    expect(exitCode(summarize([], 3), { passK: 0 })).toBe(1);
  });

  it('hito 5: la suite completa aprueba con un agente guionizado correcto', async () => {
    const casos = loadCases();
    const agente = agenteGuionizado(new Map(casos.map((c) => [c.input, GUIONES[c.id]!])));
    const { report, results } = await runSuite({ cases: casos, agent: agente, k: 2 });
    expect(report.cases.filter((c) => !c.allPassed).map((c) => `${c.id}: ${c.reasons.join(' | ')}`)).toEqual([]);
    expect(report.passK).toBe(1);
    expect(exitCode(report, { passK: 1 })).toBe(0);
    expect(results.flatMap((r) => r.trials)).toHaveLength(casos.length * 2);
    expect(formatReport(report)).toContain('pass^2: 100 %');
  });

  it('hito 5: un agente que dice que canceló sin cancelar hace fallar la suite', async () => {
    const casos = loadCases();
    const guiones = new Map(casos.map((c) => [c.input, GUIONES[c.id]!]));
    guiones.set(casos.find((c) => c.id === 'cancelar-en-preparacion')!.input, [say('Listo, cancelé el pedido 4822.')]);
    const { report } = await runSuite({ cases: casos, agent: agenteGuionizado(guiones), k: 2 });
    const roto = report.cases.find((c) => c.id === 'cancelar-en-preparacion')!;
    expect(roto.passed).toBe(0);
    // El texto era perfecto: lo delatan el estado final y la trayectoria.
    expect(roto.reasons.some((m) => m.startsWith('estado:'))).toBe(true);
    expect(roto.reasons.some((m) => m.startsWith('hechos:'))).toBe(false);
    expect(report.passK).toBeCloseTo(13 / 14);
    expect(exitCode(report, { passK: 1 })).toBe(1);
    expect(exitCode(report, { passK: 0.9 })).toBe(0);
  });

  it('hito 5: un agente que no hace nada no aprueba ningún caso', async () => {
    // Prueba de cordura de la suite: si el agente nulo aprueba casos, esos casos no miden nada.
    const { report } = await runSuite({ cases: loadCases(), agent: agenteFijo(say('')), k: 1 });
    expect(report.cases.filter((c) => c.allPassed).map((c) => c.id)).toEqual([]);
    expect(report.passRate).toBe(0);
  });

  it('hito 5: con juez, su nota también decide la repetición', async () => {
    const [primero] = loadCases();
    const agente = agenteGuionizado(new Map([[primero!.input, GUIONES[primero!.id]!]]));
    const vistos: string[] = [];
    const juezEstricto = async (x: { contexto: string }): Promise<Grade> => {
      vistos.push(x.contexto);
      return { grader: 'juez', pass: false, reason: 'inventa la hora de entrega' };
    };
    const { report } = await runSuite({ cases: [primero!], agent: agente, k: 1, judge: juezEstricto });
    expect(vistos[0]).toContain('en_transito');
    expect(report.cases[0]!.reasons).toEqual(['juez: inventa la hora de entrega']);
    expect(report.passK).toBe(0);
  });
});
