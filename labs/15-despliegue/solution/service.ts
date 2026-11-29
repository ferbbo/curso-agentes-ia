// Composición del servicio (dado) y su ciclo de vida (hito 5: shutdown y recover).
import type { Hono } from 'hono';
import type { Tool } from '@kit/tools';
import type { ChatClient } from '@kit/types';
import { createApp } from './app';
import { MemoryConversations, MemoryInbox, MemoryOutbox } from './memory';
import { OutboxDispatcher, type DispatchOptions } from './outbox';
import type { Conversations, Inbox, Outbox, Sender } from './ports';
import { ConversationWorker, createHandler } from './worker';

export const SYSTEM =
  'Eres Mostrador, el asistente de la tienda Café Altura. Atiendes por chat: responde en español, en tres frases como máximo. ' +
  'Usa las herramientas para consultar productos y pedidos; no inventes datos. Si no puedes resolver algo, dilo y ofrece pasar el caso a una persona.';

export interface ServiceConfig {
  secret: string;
  client: ChatClient;
  sender: Sender;
  tools: Tool<any>[];
  model?: string;
  system?: string;
  inbox?: Inbox;
  conversations?: Conversations;
  outbox?: Outbox;
  now?: () => number;
  dispatch?: DispatchOptions;
  /** Se llama cuando el manejador de un mensaje lanza un error inesperado. */
  onError?: (error: unknown) => void;
}

export interface Service {
  app: Hono;
  worker: ConversationWorker;
  dispatcher: OutboxDispatcher;
  inbox: Inbox;
  outbox: Outbox;
  /** Reencola los mensajes guardados que no terminaron de procesarse. Devuelve cuántos. */
  recover(): Promise<number>;
  /** Apagado ordenado: deja de aceptar, vacía la cola y hace un último despacho del outbox. */
  shutdown(): Promise<void>;
}

export function createService(config: ServiceConfig): Service {
  const now = config.now ?? Date.now;
  const inbox = config.inbox ?? new MemoryInbox();
  const conversations = config.conversations ?? new MemoryConversations();
  const outbox = config.outbox ?? new MemoryOutbox();
  const dispatcher = new OutboxDispatcher(outbox, config.sender, now, config.dispatch);
  const handle = createHandler({ client: config.client, model: config.model, system: config.system ?? SYSTEM, tools: config.tools, inbox, conversations, outbox, now });
  // Después de cada mensaje se intenta el envío de inmediato; los reintentos los hace el temporizador de main.ts.
  const worker = new ConversationWorker(
    async (msg) => {
      await handle(msg);
      await dispatcher.tick();
    },
    (_msg, error) => config.onError?.(error),
  );
  let draining = false;
  const app = createApp({ secret: config.secret, inbox, outbox, worker, isDraining: () => draining });

  return {
    app,
    worker,
    dispatcher,
    inbox,
    outbox,

    async recover() {
      const pendientes = (await inbox.pending()).sort((a, b) => a.timestamp - b.timestamp);
      for (const msg of pendientes) worker.enqueue(msg);
      return pendientes.length;
    },

    async shutdown() {
      // El orden importa: primero se cierra la entrada, luego se termina lo aceptado, al final se intenta entregar.
      draining = true;
      await worker.idle();
      await dispatcher.tick();
    },
  };
}
