// Hito 1. Cadena: extraer → compuerta en código → redactar.
import type { ChatClient } from '@kit/types';
import type { Order, Store } from '@kit/fixtures/store';
import { DRAFT_SYSTEM, EXTRACT_SYSTEM, Extraction, STOP_REPLIES, askJson, orderFacts, type ChainResult, type StopReason } from './shared';

const stop = (reason: StopReason): ChainResult => ({ status: 'stopped', reason, reply: STOP_REPLIES[reason] });

export async function answerOrderMessage(client: ChatClient, store: Store, message: string, model?: string): Promise<ChainResult> {
  // Paso 1 (modelo): del texto libre a datos con forma.
  const extraction = await askJson(client, { system: EXTRACT_SYSTEM, user: message, schema: Extraction, name: 'extraccion', model });

  // Compuerta (código): si falta algo, la cadena termina aquí con una respuesta fija y sin gastar la segunda llamada.
  if (!extraction) return stop('extraccion_invalida');
  if (!extraction.pedido_id) return stop('sin_pedido');
  let order: Order;
  try {
    order = store.getOrder(extraction.pedido_id);
  } catch {
    return stop('pedido_inexistente');
  }

  // Paso 2 (modelo): redactar con los hechos que trajo el código, no con lo que el modelo crea recordar.
  const res = await client.chat({
    model,
    messages: [
      { role: 'system', content: DRAFT_SYSTEM },
      { role: 'user', content: `Mensaje del cliente:\n${message}\n\nHechos:\n${orderFacts(order)}` },
    ],
  });
  return { status: 'answered', reply: res.message.content ?? '', extraction };
}
