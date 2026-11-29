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

const Salida = z.object({ razon: z.string().min(1), veredicto: z.enum(['pass', 'fail']) });

export async function judge(client: ChatClient, entrada: JudgeInput, opts: { model?: string } = {}): Promise<Grade> {
  const res = await client.chat({
    model: opts.model,
    temperature: 0,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: CRITERIO_FIDELIDAD },
      { role: 'user', content: `PREGUNTA:\n${entrada.pregunta}\n\nCONTEXTO:\n${entrada.contexto || '(el asistente no consultó ninguna herramienta)'}\n\nRESPUESTA:\n${entrada.respuesta}` },
    ],
  });
  const texto = res.message.content ?? '';
  let crudo: unknown = null;
  try {
    crudo = JSON.parse(texto);
  } catch {
    // Se queda en null y falla la validación de abajo.
  }
  const salida = Salida.safeParse(crudo);
  // Un juez que no responde con el formato no aprueba ni reprueba: es una suite rota y debe hacer ruido.
  if (!salida.success) throw new Error(`juez: salida inválida: ${texto.slice(0, 80)}`);
  return { grader: 'juez', pass: salida.data.veredicto === 'pass', reason: salida.data.razon };
}

/** Compara al juez con las etiquetas humanas. «Positivo» es `pass`. Sin ejemplos de una clase, su tasa es NaN. */
export async function validateJudge(labels: Label[], juez: JudgeFn): Promise<JudgeValidation> {
  let tp = 0;
  let fn = 0;
  let tn = 0;
  let fp = 0;
  for (const etiqueta of labels) {
    const { pass } = await juez(etiqueta);
    if (etiqueta.humano === 'pass') pass ? tp++ : fn++;
    else pass ? fp++ : tn++;
  }
  return { tp, fn, tn, fp, tpr: tp / (tp + fn), tnr: tn / (tn + fp) };
}
