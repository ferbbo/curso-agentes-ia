import { ScriptedModel } from '@kit/scripted';
import type { AssistantMessage, ChatClient, ChatRequest, ChatResponse } from '@kit/types';

/**
 * Modelo simulado que responde según la petición que recibe, no según el turno.
 * Hace falta cuando varios subagentes comparten cliente y corren a la vez: el orden de llegada no es un guion.
 */
export const respondWith = (respond: (req: ChatRequest) => AssistantMessage): ScriptedModel =>
  new ScriptedModel([], { fallback: (req) => respond(req) });

/** ¿La petición ya trae algún resultado de herramienta? Sirve para distinguir el primer paso del segundo. */
export const hasToolResult = (req: ChatRequest): boolean => req.messages.some((m) => m.role === 'tool');

/** Texto de todo lo que viajó en una petición: mensajes y argumentos de tool_calls. */
export const textOf = (req: ChatRequest): string => JSON.stringify(req.messages);

/** Nombres de las herramientas ofrecidas al modelo en una petición. */
export const toolNames = (req: ChatRequest): string[] => (req.tools ?? []).map((t) => t.function.name);

/**
 * Envuelve un cliente, mide cuántas llamadas hay en vuelo a la vez y permite retrasar algunas.
 * Con N subagentes lanzados con Promise.all, `max` vale N; uno tras otro, vale 1.
 */
export class ConcurrencyProbe implements ChatClient {
  max = 0;
  private enVuelo = 0;

  constructor(
    private readonly inner: ChatClient,
    private readonly delayMs: (req: ChatRequest) => number = () => 2,
  ) {}

  async chat(req: ChatRequest): Promise<ChatResponse> {
    this.enVuelo++;
    this.max = Math.max(this.max, this.enVuelo);
    try {
      const res = await this.inner.chat(req);
      await new Promise((r) => setTimeout(r, this.delayMs(req)));
      return res;
    } finally {
      this.enVuelo--;
    }
  }
}
