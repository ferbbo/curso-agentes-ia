// Normalización del cuerpo del webhook (dado).
// El formato es una versión aplanada del de WhatsApp Cloud API, que anida los mensajes en
// `entry[].changes[].value.messages[]`. Solo se aceptan mensajes de texto; lo demás se descarta.
import { z } from 'zod';
import type { InboundMessage } from './ports';

const Mensaje = z.object({
  id: z.string().min(1),
  from: z.string().min(1),
  timestamp: z.coerce.number(),
  text: z.string().min(1),
});

/**
 * Devuelve los mensajes válidos del cuerpo, ordenados por `timestamp` (el canal no garantiza el orden de entrega).
 * Un cuerpo que no es JSON, o sin `messages`, produce una lista vacía: nunca lanza.
 */
export function parsePayload(rawBody: string): InboundMessage[] {
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return [];
  }
  const crudos = (json as { messages?: unknown } | null)?.messages;
  if (!Array.isArray(crudos)) return [];
  return crudos
    .flatMap((m) => {
      const r = Mensaje.safeParse(m);
      return r.success ? [{ ...r.data, conversationId: r.data.from }] : [];
    })
    .sort((a, b) => a.timestamp - b.timestamp);
}
