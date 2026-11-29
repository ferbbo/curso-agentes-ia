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

/**
 * Genera una respuesta y la somete a un evaluador con rúbrica.
 *
 * - Generador: `client.chat` con `DRAFT_SYSTEM`; el mensaje `user` lleva el mensaje del cliente y los hechos.
 * - Evaluador: `askJson` con `EVALUATOR_SYSTEM` y `Verdict`, en una petición propia que lleva el caso y el borrador.
 * - Si aprueba, termina. Si no, le pide al generador una versión nueva con el borrador anterior y los fallos,
 *   y vuelve a evaluar. Como máximo `maxRevisions` correcciones (2 por defecto).
 * - Un veredicto ilegible termina con `approved: false` y `reason: 'evaluacion_invalida'`.
 * - `history` guarda cada borrador con su veredicto, en orden.
 */
export async function draftWithReview(client: ChatClient, input: ReviewInput, opts: ReviewOptions = {}): Promise<ReviewResult> {
  throw new Error('TODO(hito 4): borrador, evaluación y revisiones con tope');
}
