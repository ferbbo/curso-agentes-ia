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

export function complexityByRules(req: ChatRequest): Complexity {
  const text = plain(lastUserText(req)).trim();
  if (!text) return 'unsure';
  const preguntas = text.match(/\?/g)?.length ?? 0;
  // Primero lo que obliga al modelo capaz: equivocarse aquí sale más caro que una llamada.
  if (TEMA_DELICADO.test(text) || preguntas > 1 || text.length > MAX_CHARS_NORMAL) return 'complex';
  if (DATO_PUNTUAL.test(text) && text.length <= MAX_CHARS_SIMPLE) return 'simple';
  return 'unsure';
}

/**
 * Resuelve una duda de las reglas con una llamada corta. `ask` la hace el router (modelo rápido, con su costo cargado al cliente).
 * La salida del modelo es texto libre: solo se acepta lo que está en la lista blanca; lo demás es «complejo».
 */
export async function classifyWithModel(req: ChatRequest, ask: (r: ChatRequest) => Promise<ChatResponse>): Promise<'simple' | 'complex'> {
  const res = await ask({
    messages: [
      { role: 'system', content: CLASSIFIER_SYSTEM },
      { role: 'user', content: lastUserText(req) },
    ],
    temperature: 0,
    max_tokens: 200,
  });
  return plain(res.message.content ?? '').trim().replace(/[".]/g, '') === 'simple' ? 'simple' : 'complex';
}
