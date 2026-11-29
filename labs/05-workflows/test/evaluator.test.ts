import { describe, expect, it } from 'vitest';
import { ScriptedModel, say } from '@kit/scripted';
import { draftWithReview } from '../src/evaluator';
import { DRAFT_SYSTEM, EVALUATOR_SYSTEM, RUBRIC } from '../src/shared';
import { json, textOf } from './helpers';

const CASO = { message: '¿Cuándo llega mi pedido 4821?', facts: 'pedido: 4821\nestado: en_transito\nentrega estimada: 2026-12-03' };
const aprueba = json({ aprobado: true, fallos: [] });
const rechaza = (comentario: string) => json({ aprobado: false, fallos: [{ criterio: 'hechos', comentario }] });

describe('evaluador-optimizador', () => {
  it('hito 4: un borrador aprobado a la primera cuesta dos llamadas', async () => {
    const modelo = new ScriptedModel([say('Tu pedido llega el 3 de diciembre.'), aprueba]);
    const r = await draftWithReview(modelo, CASO);

    expect(r).toMatchObject({ reply: 'Tu pedido llega el 3 de diciembre.', approved: true, revisions: 0 });
    expect(r.reason).toBeUndefined();
    expect(r.history).toHaveLength(1);
    expect(modelo.turns).toBe(2);
  });

  it('hito 4: el evaluador trabaja en su propio contexto, con la rúbrica, el caso y el borrador', async () => {
    const modelo = new ScriptedModel([say('BORRADOR-UNO'), aprueba]);
    await draftWithReview(modelo, CASO);

    const [generacion, evaluacion] = modelo.calls;
    expect(generacion!.messages[0]).toMatchObject({ role: 'system', content: DRAFT_SYSTEM });
    expect(textOf(generacion!)).toContain(CASO.message);
    expect(textOf(generacion!)).toContain(CASO.facts);

    expect(evaluacion!.messages).toHaveLength(2);
    expect(evaluacion!.messages[0]).toMatchObject({ role: 'system', content: EVALUATOR_SYSTEM });
    expect(evaluacion!.response_format).toMatchObject({ type: 'json_schema' });
    const visto = textOf(evaluacion!);
    for (const { id } of RUBRIC) expect(visto).toContain(id);
    expect(visto).toContain('BORRADOR-UNO');
    expect(visto).toContain(CASO.facts);
    expect(visto).not.toContain(DRAFT_SYSTEM);
  });

  it('hito 4: un rechazo vuelve al generador con el borrador anterior y los fallos', async () => {
    const modelo = new ScriptedModel([say('BORRADOR-UNO'), rechaza('La fecha no está en los hechos.'), say('BORRADOR-DOS'), aprueba]);
    const r = await draftWithReview(modelo, CASO);

    expect(r).toMatchObject({ reply: 'BORRADOR-DOS', approved: true, revisions: 1 });
    expect(r.history.map((h) => h.draft)).toEqual(['BORRADOR-UNO', 'BORRADOR-DOS']);
    expect(modelo.turns).toBe(4);

    const revision = textOf(modelo.calls[2]!);
    expect(modelo.calls[2]!.messages[0]).toMatchObject({ role: 'system', content: DRAFT_SYSTEM });
    expect(revision).toContain('BORRADOR-UNO');
    expect(revision).toContain('La fecha no está en los hechos.');
    expect(revision).toContain(CASO.facts);
    // El segundo veredicto se emite sobre el borrador nuevo.
    expect(textOf(modelo.calls[3]!)).toContain('BORRADOR-DOS');
  });

  it('hito 4: como máximo dos revisiones, aunque el evaluador nunca apruebe', async () => {
    // Seis respuestas exactas: si tu código pide una séptima, ScriptedModel lanza un error.
    const modelo = new ScriptedModel([say('v1'), rechaza('a'), say('v2'), rechaza('b'), say('v3'), rechaza('c')]);
    const r = await draftWithReview(modelo, CASO);

    expect(r).toMatchObject({ reply: 'v3', approved: false, revisions: 2, reason: 'limite_de_revisiones' });
    expect(r.history).toHaveLength(3);
    expect(modelo.turns).toBe(6);
  });

  it('hito 4: maxRevisions es configurable y cero significa evaluar sin corregir', async () => {
    const modelo = new ScriptedModel([say('v1'), rechaza('a')]);
    const r = await draftWithReview(modelo, CASO, { maxRevisions: 0 });

    expect(r).toMatchObject({ reply: 'v1', approved: false, revisions: 0, reason: 'limite_de_revisiones' });
    expect(modelo.turns).toBe(2);
  });

  it('hito 4: un veredicto ilegible no se toma como aprobación ni dispara más llamadas', async () => {
    const modelo = new ScriptedModel([say('v1'), say('Me parece bien.')]);
    const r = await draftWithReview(modelo, CASO);

    expect(r).toMatchObject({ reply: 'v1', approved: false, revisions: 0, reason: 'evaluacion_invalida' });
    expect(r.history).toEqual([{ draft: 'v1', verdict: null }]);
    expect(modelo.turns).toBe(2);
  });

  it('hito 4: el evaluador puede usar otro cliente', async () => {
    const generador = new ScriptedModel([say('v1')]);
    const evaluador = new ScriptedModel([aprueba]);
    const r = await draftWithReview(generador, CASO, { evaluatorClient: evaluador });

    expect(r.approved).toBe(true);
    expect(generador.turns).toBe(1);
    expect(evaluador.turns).toBe(1);
  });
});
