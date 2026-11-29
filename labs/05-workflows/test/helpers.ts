import type { ChatClient, ChatRequest, ChatResponse } from '@kit/types';

/**
 * Envuelve un cliente y mide cuántas llamadas hay en vuelo a la vez.
 * Con tres llamadas lanzadas con Promise.all, `max` vale 3; si se hacen una tras otra, vale 1.
 */
export class ConcurrencyProbe implements ChatClient {
  max = 0;
  private enVuelo = 0;

  constructor(private readonly inner: ChatClient) {}

  async chat(req: ChatRequest): Promise<ChatResponse> {
    this.enVuelo++;
    this.max = Math.max(this.max, this.enVuelo);
    try {
      const res = await this.inner.chat(req);
      await new Promise((r) => setTimeout(r, 5));
      return res;
    } finally {
      this.enVuelo--;
    }
  }
}

/** Texto de todos los mensajes de una petición, para buscar qué viajó al modelo. */
export const textOf = (req: ChatRequest): string => req.messages.map((m) => m.content ?? '').join('\n');

/** Respuesta JSON del modelo simulado. */
export const json = (valor: unknown) => ({ role: 'assistant' as const, content: JSON.stringify(valor) });
