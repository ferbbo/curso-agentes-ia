// Hito 1. Una sola llamada al modelo, sin memoria.
import type { ChatClient } from '@kit/types';
import { SYSTEM_MOSTRADOR } from './prompt';
import { toReply, type AskOptions, type Reply } from './types';

/**
 * Envía `text` al modelo con las instrucciones de Mostrador y devuelve la respuesta.
 * Cada llamada es independiente: no guarda nada para la siguiente.
 */
export async function ask(client: ChatClient, text: string, opts: AskOptions = {}): Promise<Reply> {
  // Lo que necesitas ya está importado: SYSTEM_MOSTRADOR y toReply().
  throw new Error('TODO(hito 1): arma los mensajes system y user, llama a client.chat() y devuelve toReply(respuesta)');
}
