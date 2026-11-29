// Hito 1. Una sola llamada al modelo, sin memoria.
import type { ChatClient } from '@kit/types';
import { SYSTEM_MOSTRADOR } from './prompt';
import { toReply, type AskOptions, type Reply } from './types';

/**
 * Envía `text` al modelo con las instrucciones de Mostrador y devuelve la respuesta.
 * Cada llamada es independiente: no guarda nada para la siguiente.
 */
export async function ask(client: ChatClient, text: string, opts: AskOptions = {}): Promise<Reply> {
  const res = await client.chat({
    model: opts.model,
    temperature: opts.temperature,
    max_tokens: opts.maxTokens,
    messages: [
      { role: 'system', content: opts.system ?? SYSTEM_MOSTRADOR },
      { role: 'user', content: text },
    ],
  });
  return toReply(res);
}
