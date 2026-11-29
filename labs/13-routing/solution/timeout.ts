// Llamada a un destino con tiempo máximo. Viene resuelta.
import type { ChatRequest, ChatResponse } from '@kit/types';
import { TimeoutError, type Target } from './types';

/**
 * Llama a `target` con SU modelo (ignora el `model` que traiga la petición: decide el router) y,
 * si pasan `timeoutMs` sin respuesta, cancela la petición y lanza `TimeoutError`.
 */
export async function callWithTimeout(target: Target, req: ChatRequest, timeoutMs?: number): Promise<ChatResponse> {
  const request: ChatRequest = { ...req, model: target.model };
  if (!timeoutMs) return target.client.chat(request);

  const ctrl = new AbortController();
  // Si quien llama ya traía su propia señal de cancelación, se respetan las dos.
  const signal = req.signal ? AbortSignal.any([req.signal, ctrl.signal]) : ctrl.signal;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      ctrl.abort();
      reject(new TimeoutError(target.model, timeoutMs));
    }, timeoutMs);
  });
  try {
    return await Promise.race([target.client.chat({ ...request, signal }), expired]);
  } finally {
    clearTimeout(timer);
  }
}
