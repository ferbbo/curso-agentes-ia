// Comprobaciones por código: el verificador de la cascada y la clasificación de errores para el respaldo.
import type { ChatRequest, ChatResponse } from '@kit/types';
import type { Verifier } from './types';

// ---------- Dado ----------

/** Frases con las que un modelo admite que no pudo: se toman como señal para escalar. */
export const ABSTENCION = /no (estoy segur|lo se|tengo (esa |la )?informacion|puedo (ayudar|responder|determinar))|no se puede determinar/;

export const isJson = (text: string): boolean => {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
};

/** Códigos HTTP que indican un problema del proveedor o de capacidad, no de tu petición. */
export const TRANSIENT_STATUS = new Set([408, 429, 498]);

// ---------- Hito 2 ----------
// Vas a necesitar `plain` de ./signals.

/**
 * Verificación por código: barata, determinista y sin otra llamada al modelo. Devuelve `false` (escalar) si:
 *  - la respuesta se cortó (`finish_reason === 'length'`);
 *  - pide herramientas y algún `arguments` no es JSON (si todos lo son, se acepta sin mirar el texto);
 *  - no trae texto;
 *  - la petición pedía `response_format` y el texto no es JSON;
 *  - el texto es una abstención (ABSTENCION, sobre el texto normalizado con `plain`).
 */
export const basicVerifier: Verifier = (_req: ChatRequest, _res: ChatResponse) => {
  throw new Error('TODO(hito 2): verificador por código');
};

// ---------- Hito 3 ----------
// Vas a necesitar `TimeoutError` de ./types.

/**
 * ¿Tiene sentido intentarlo en otro destino? Solo si el fallo no depende de la petición:
 *  - `TimeoutError` del router → sí;
 *  - error con `status` numérico → sí para TRANSIENT_STATUS y para 500 o más; no para el resto (400, 401, 404, 413, 422…);
 *  - error sin `status` cuya clase empieza por «APIConnection» (así fallan los SDK cuando se cae la red) → sí;
 *  - cualquier otra cosa (un bug tuyo, una cancelación de quien llama) → no.
 */
export function isRetryable(_error: unknown): boolean {
  throw new Error('TODO(hito 3): clasificar el error');
}
