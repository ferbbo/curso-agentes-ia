// Hito 3. Un mensaje a la vez por conversación, varias conversaciones a la vez; y el manejador que llama al agente.
import { runAgent } from '@kit/agent';
import type { Tool } from '@kit/tools';
import type { ChatClient } from '@kit/types';
import type { Conversations, Inbox, InboundMessage, Outbox } from './ports';

export type Handler = (msg: InboundMessage) => Promise<void>;

/** Respuesta cuando el agente no pudo terminar. Degradación explícita: nunca silencio. */
export const FALLBACK = 'Tuvimos un problema para atender tu mensaje. Una persona del equipo te va a escribir.';

export class ConversationWorker {
  /** Última promesa encolada de cada conversación. La siguiente se encadena a ella. */
  private readonly tails = new Map<string, Promise<void>>();
  private inflight = 0;

  constructor(
    private readonly handler: Handler,
    private readonly onError: (msg: InboundMessage, error: unknown) => void = () => {},
  ) {}

  /** Encola sin esperar. Los mensajes de una conversación se procesan en orden de llegada, uno tras otro. */
  enqueue(msg: InboundMessage): void {
    this.inflight++;
    const anterior = this.tails.get(msg.conversationId) ?? Promise.resolve();
    const esta = anterior
      .then(() => this.handler(msg))
      .catch((e) => this.onError(msg, e))
      .finally(() => {
        this.inflight--;
        if (this.tails.get(msg.conversationId) === esta) this.tails.delete(msg.conversationId);
      });
    this.tails.set(msg.conversationId, esta);
  }

  /** Mensajes encolados o en curso. */
  size(): number {
    return this.inflight;
  }

  /** Resuelve cuando no queda nada encolado ni en curso. */
  async idle(): Promise<void> {
    while (this.tails.size > 0) await Promise.all(this.tails.values());
  }
}

export interface HandlerDeps {
  client: ChatClient;
  model?: string;
  system: string;
  tools: Tool<any>[];
  maxSteps?: number;
  inbox: Inbox;
  conversations: Conversations;
  outbox: Outbox;
  now: () => number;
}

/**
 * Procesa un mensaje: historial + mensaje → agente → respuesta al outbox → mensaje marcado.
 * Si el agente lanza o no termina en `done`, la respuesta es `FALLBACK`. Si lanzó, el mensaje queda `failed`.
 */
export function createHandler(deps: HandlerDeps): Handler {
  return async (msg) => {
    const history = await deps.conversations.history(msg.conversationId);
    let reply = FALLBACK;
    let error: unknown;
    try {
      const r = await runAgent({
        client: deps.client,
        model: deps.model,
        system: deps.system,
        input: [...history, { role: 'user', content: msg.text }],
        tools: deps.tools,
        maxSteps: deps.maxSteps ?? 6,
      });
      if (r.stopReason === 'done' && r.output) reply = r.output;
    } catch (e) {
      error = e;
    }
    await deps.conversations.append(msg.conversationId, [
      { role: 'user', content: msg.text },
      { role: 'assistant', content: reply },
    ]);
    // La clave sale del mensaje entrante: reprocesarlo nunca encola una segunda respuesta.
    await deps.outbox.add({ dedupeKey: `reply:${msg.id}`, to: msg.from, text: reply }, deps.now());
    if (error) await deps.inbox.markFailed(msg.id, error instanceof Error ? error.message : String(error));
    else await deps.inbox.markProcessed(msg.id);
  };
}
