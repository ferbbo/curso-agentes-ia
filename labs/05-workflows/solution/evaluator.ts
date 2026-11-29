// Hito 4. Evaluador-optimizador: borrador → evaluación con rúbrica → como máximo dos revisiones.
import type { ChatClient } from '@kit/types';
import { DRAFT_SYSTEM, EVALUATOR_SYSTEM, Verdict, askJson, type ReviewInput, type ReviewResult } from './shared';

export interface ReviewOptions {
  /** Tope de correcciones que se le piden al generador. */
  maxRevisions?: number;
  /** Cliente del evaluador. Por defecto, el mismo del generador. */
  evaluatorClient?: ChatClient;
  model?: string;
}

export async function draftWithReview(client: ChatClient, input: ReviewInput, opts: ReviewOptions = {}): Promise<ReviewResult> {
  const { maxRevisions = 2, evaluatorClient = client, model } = opts;
  const caso = `Mensaje del cliente:\n${input.message}\n\nHechos:\n${input.facts}`;
  const history: ReviewResult['history'] = [];

  const generate = async (user: string): Promise<string> => {
    const res = await client.chat({ model, messages: [{ role: 'system', content: DRAFT_SYSTEM }, { role: 'user', content: user }] });
    return res.message.content ?? '';
  };

  let draft = await generate(caso);
  for (let revisions = 0; ; revisions++) {
    // El evaluador tiene su propio contexto: la rúbrica, el caso y el borrador. No ve el prompt del generador.
    const verdict = await askJson(evaluatorClient, { system: EVALUATOR_SYSTEM, user: `${caso}\n\nBorrador:\n${draft}`, schema: Verdict, name: 'veredicto', model });
    history.push({ draft, verdict });

    if (!verdict) return { reply: draft, approved: false, revisions, reason: 'evaluacion_invalida', history };
    if (verdict.aprobado) return { reply: draft, approved: true, revisions, history };
    // El tope es la condición de parada que no depende del modelo.
    if (revisions >= maxRevisions) return { reply: draft, approved: false, revisions, reason: 'limite_de_revisiones', history };

    const fallos = verdict.fallos.map((f) => `- ${f.criterio}: ${f.comentario}`).join('\n');
    draft = await generate(`${caso}\n\nTu borrador anterior:\n${draft}\n\nCorrige estos fallos y devuelve solo la respuesta nueva:\n${fallos}`);
  }
}
