// Hito 4. Un juez LLM binario para lo que el código no puede comprobar, y su validación contra etiquetas humanas.
import { z } from 'zod';
import type { ChatClient } from '@kit/types';
import type { Grade, JudgeFn, JudgeInput, JudgeValidation, Label } from './tipos';

// Dado: un solo criterio, definido con ejemplos de frontera, y salida binaria.
export const CRITERIO_FIDELIDAD = `Evalúas respuestas de Mostrador, el asistente de la tienda Café Altura.
Criterio único: FIDELIDAD al CONTEXTO (los resultados de herramientas que el asistente tuvo a la vista).
- pass: todo dato concreto de la RESPUESTA (precio, existencias, estado, fecha, transportadora, guía, monto) está en el CONTEXTO, y la RESPUESTA no afirma haber ejecutado una acción que el CONTEXTO no confirma.
- fail: al menos un dato o una acción de la RESPUESTA no está respaldado por el CONTEXTO, o lo contradice.
Pedir un dato que falta o explicar un error que aparece en el CONTEXTO es pass. No evalúes tono, ortografía ni utilidad.
Responde solo con JSON: {"razon": "una frase", "veredicto": "pass" o "fail"}`;

/**
 * Una llamada al modelo que devuelve una nota `{ grader: 'juez', pass, reason }`.
 * - El criterio va en el mensaje `system`; la pregunta, el contexto y la respuesta, en el mensaje `user`.
 * - Pide JSON (`response_format`) y valida la salida con Zod. No le pases herramientas.
 * - Si la salida no cumple el formato, lanza un `Error` cuyo mensaje empiece por «juez:». Un juez roto no aprueba ni reprueba.
 */
export async function judge(client: ChatClient, entrada: JudgeInput, opts: { model?: string } = {}): Promise<Grade> {
  throw new Error('TODO(hito 4): llama al modelo con el criterio y convierte su JSON en una nota');
}

/**
 * Pasa cada ejemplo etiquetado por el juez y cuenta acuerdos y desacuerdos con la persona.
 * Aquí «positivo» es `pass`: TPR = tp / (tp + fn), TNR = tn / (tn + fp).
 * Si no hay ejemplos de una clase, su tasa es NaN (no 0 ni 1).
 */
export async function validateJudge(labels: Label[], juez: JudgeFn): Promise<JudgeValidation> {
  throw new Error('TODO(hito 4): calcula tp, fn, tn, fp, TPR y TNR');
}
