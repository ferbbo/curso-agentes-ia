// Comprobaciones por código: el verificador de la cascada y la clasificación de errores para el respaldo.
import type { ChatRequest, ChatResponse } from '@kit/types';
import { plain } from './signals';
import { TimeoutError, type Verifier } from './types';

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

/** Verificación por código: barata, determinista y sin otra llamada al modelo. */
export const basicVerifier: Verifier = (req: ChatRequest, res: ChatResponse) => {
  const { content, tool_calls } = res.message;
  if (res.finish_reason === 'length') return false;
  // Una petición de herramienta se acepta si sus argumentos son JSON: el loop se encargará de validarlos.
  if (tool_calls?.length) return tool_calls.every((c) => isJson(c.function.arguments || '{}'));
  if (!content?.trim()) return false;
  if (req.response_format && !isJson(content)) return false;
  return !ABSTENCION.test(plain(content));
};

// ---------- Hito 3 ----------

/** ¿Tiene sentido intentarlo en otro destino? Solo si el fallo no depende de la petición. */
export function isRetryable(error: unknown): boolean {
  if (error instanceof TimeoutError) return true;
  if (!(error instanceof Error)) return false;
  const status = (error as { status?: unknown }).status;
  if (typeof status === 'number') return TRANSIENT_STATUS.has(status) || status >= 500;
  // Los SDK de Groq y OpenAI lanzan APIConnectionError / APIConnectionTimeoutError sin `status` cuando falla la red.
  return /^APIConnection/.test(error.constructor.name);
}
