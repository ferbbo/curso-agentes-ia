// Señales de complejidad: cómo decide el router previo, antes de gastar nada, a qué modelo va una petición.
import type { ChatRequest, ChatResponse } from '@kit/types';
import type { Complexity } from './types';

// ---------- Dado: normalización y patrones ----------

/** Minúsculas y sin tildes, para que las reglas no dependan de cómo escribe cada cliente. */
export const plain = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Texto del último mensaje del usuario. Durante un loop de herramientas no cambia: la decisión es estable entre pasos. */
export function lastUserText(req: ChatRequest): string {
  const last = req.messages.findLast((m) => m.role === 'user');
  return last?.content ?? '';
}

/** Temas que tocan dinero, reglas de negocio o juicio: reembolsos, cancelaciones, garantías, reclamos, comparaciones. */
export const TEMA_DELICADO = /reembols|devol|retracto|cancel|garantia|reclam|defectuos|danad|compar|recomiend|diferencia/;
/** Saludos y consultas de un solo dato: precio, existencias, estado o fecha de un pedido. */
export const DATO_PUNTUAL = /^(hola|buenas|buenos dias|gracias)\b|cuanto (cuesta|vale)|precio|tienen |hay |stock|cuando llega|estado de(l| mi)? pedido|horario/;
export const MAX_CHARS_SIMPLE = 120;
export const MAX_CHARS_NORMAL = 280;

export const CLASSIFIER_SYSTEM =
  'Clasificas mensajes de clientes de una tienda de café. Responde con una sola palabra. ' +
  '"simple": un saludo o un dato puntual (precio, existencias, estado de un pedido). ' +
  '"complejo": varios pasos, políticas, dinero, comparaciones, reclamos o cualquier duda.';

// ---------- Hito 1 ----------

/**
 * Señal de complejidad sin llamar a ningún modelo, sobre el último mensaje del usuario (usa `plain` y `lastUserText`).
 * En este orden:
 *  1. sin texto → 'unsure';
 *  2. tema delicado, más de una pregunta (cuenta los «?») o más de MAX_CHARS_NORMAL caracteres → 'complex';
 *  3. dato puntual y como mucho MAX_CHARS_SIMPLE caracteres → 'simple';
 *  4. lo demás → 'unsure'.
 */
export function complexityByRules(_req: ChatRequest): Complexity {
  throw new Error('TODO(hito 1): reglas de complejidad');
}

/**
 * Resuelve una duda de las reglas con una llamada corta. `ask` la hace el router (modelo rápido, con su costo cargado al cliente).
 * Envía CLASSIFIER_SYSTEM y el último mensaje del usuario, sin herramientas, con `temperature: 0` y `max_tokens: 200`.
 * La salida del modelo es texto libre: solo «simple» (sin importar mayúsculas, comillas o punto final) es 'simple'; lo demás es 'complex'.
 */
export async function classifyWithModel(_req: ChatRequest, _ask: (r: ChatRequest) => Promise<ChatResponse>): Promise<'simple' | 'complex'> {
  throw new Error('TODO(hito 1): clasificador con lista blanca');
}
