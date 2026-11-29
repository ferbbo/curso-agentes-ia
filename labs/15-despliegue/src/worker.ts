// Hito 3. Un mensaje a la vez por conversación, varias conversaciones a la vez; y el manejador que llama al agente.
//
// Dado: los tipos y el texto de respaldo. Tú escribes: ConversationWorker (enqueue, size, idle) y createHandler.
import type { Tool } from '@kit/tools';
import type { ChatClient } from '@kit/types';
import type { Conversations, Inbox, InboundMessage, Outbox } from './ports';

export type Handler = (msg: InboundMessage) => Promise<void>;

/** Respuesta cuando el agente no pudo terminar. Degradación explícita: nunca silencio. */
export const FALLBACK = 'Tuvimos un problema para atender tu mensaje. Una persona del equipo te va a escribir.';

export class ConversationWorker {
  constructor(
    private readonly handler: Handler,
    private readonly onError: (msg: InboundMessage, error: unknown) => void = () => {},
  ) {}

  /**
   * Encola sin esperar. Los mensajes de una conversación se procesan en orden de llegada, uno tras otro;
   * conversaciones distintas avanzan a la vez. Si el manejador lanza, se avisa con `onError` y la cadena sigue.
   */
  enqueue(msg: InboundMessage): void {
    throw new Error('TODO(hito 3): encadena el mensaje detrás del último de su conversación');
  }

  /** Mensajes encolados o en curso. */
  size(): number {
    throw new Error('TODO(hito 3): cuenta lo encolado y lo que está en curso');
  }

  /** Resuelve cuando no queda nada encolado ni en curso (incluido lo que se encole mientras espera). */
  async idle(): Promise<void> {
    throw new Error('TODO(hito 3): espera a que todas las conversaciones terminen');
  }
}

export interface HandlerDeps {
  client: ChatClient;
  model?: string;
  system: string;
  tools: Tool<any>[];
  /** Por defecto, 6. */
  maxSteps?: number;
  inbox: Inbox;
  conversations: Conversations;
  outbox: Outbox;
  now: () => number;
}

/**
 * Procesa un mensaje:
 * 1. carga el historial de la conversación y llama a `runAgent` (@kit/agent) con historial + mensaje;
 * 2. la respuesta es la salida del agente si terminó en `done`; si lanzó o no terminó, es `FALLBACK`;
 * 3. guarda en el historial el mensaje del usuario y la respuesta;
 * 4. encola la respuesta en el outbox con la clave `reply:<id del mensaje>`;
 * 5. marca el mensaje como procesado, o como fallido si el agente lanzó.
 */
export function createHandler(deps: HandlerDeps): Handler {
  throw new Error('TODO(hito 3): devuelve el manejador que llama al agente y deja la respuesta en el outbox');
}
