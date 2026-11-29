// Hito 1. Cadena: extraer → compuerta en código → redactar.
import type { ChatClient } from '@kit/types';
import type { Store } from '@kit/fixtures/store';
import { DRAFT_SYSTEM, EXTRACT_SYSTEM, Extraction, STOP_REPLIES, askJson, orderFacts, type ChainResult } from './shared';

/**
 * Responde un mensaje sobre un pedido en dos pasos de modelo con una compuerta de código en medio.
 *
 * 1. Extrae `Extraction` del mensaje con `askJson` y `EXTRACT_SYSTEM`.
 * 2. Compuerta: si la extracción es inválida, no trae pedido o el pedido no existe en la tienda,
 *    devuelve `{ status: 'stopped', reason, reply: STOP_REPLIES[reason] }` SIN llamar otra vez al modelo.
 * 3. Redacta con `DRAFT_SYSTEM`, pasando el mensaje del cliente y `orderFacts(pedido)`.
 */
export async function answerOrderMessage(client: ChatClient, store: Store, message: string, model?: string): Promise<ChainResult> {
  throw new Error('TODO(hito 1): implementa la cadena extraer → compuerta → redactar');
}
