// Utilidades de las pruebas: remitente firmado, canal falso y un modelo con compuerta.
import type { Hono } from 'hono';
import type { ChatClient, ChatRequest, ChatResponse } from '@kit/types';
import { createApp } from '../src/app';
import { MemoryInbox, MemoryOutbox } from '../src/memory';
import type { InboundMessage, Sender } from '../src/ports';
import { SIGNATURE_HEADER, sign } from '../src/signature';

export const SECRET = 'secreto-de-prueba';

export interface Entrante {
  id: string;
  from: string;
  text: string;
  timestamp?: number;
}

let reloj = 1_764_600_000;
export const cuerpo = (...mensajes: Entrante[]): string => JSON.stringify({ messages: mensajes.map((m) => ({ timestamp: ++reloj, ...m })) });

/** Hace de canal: firma el cuerpo y lo envía al webhook. */
export async function post(app: Hono, body: string, opts: { secret?: string; signature?: string | null } = {}): Promise<Response> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const firma = opts.signature === undefined ? sign(body, opts.secret ?? SECRET) : opts.signature;
  if (firma !== null) headers[SIGNATURE_HEADER] = firma;
  return app.request('/webhook', { method: 'POST', body, headers });
}

/** La aplicación HTTP sola, con un worker espía: sirve para probar el webhook sin agente. */
export function appSola(opts: { secret?: string; draining?: () => boolean } = {}) {
  const inbox = new MemoryInbox();
  const outbox = new MemoryOutbox();
  const encolados: InboundMessage[] = [];
  const worker = { enqueue: (m: InboundMessage) => void encolados.push(m), size: () => encolados.length };
  const app = createApp({ secret: opts.secret ?? SECRET, inbox, outbox, worker, isDraining: opts.draining ?? (() => false) });
  return { app, inbox, outbox, encolados };
}

/** Canal de salida falso. `failNext` hace fallar los próximos N envíos; `failTo` hace fallar siempre a un destinatario. */
export class FakeSender implements Sender {
  readonly sent: Array<{ to: string; text: string; dedupeKey: string }> = [];
  attempts = 0;
  failNext = 0;
  failTo?: string;

  async send(to: string, text: string, dedupeKey: string): Promise<void> {
    this.attempts++;
    if (this.failTo === to || this.failNext-- > 0) throw new Error('canal caído');
    this.sent.push({ to, text, dedupeKey });
  }
}

const vuelta = () => new Promise<void>((resolve) => setImmediate(resolve));

/** Deja correr el event loop unas vueltas, para que todo lo que podía avanzar haya avanzado. */
export async function asentar(vueltas = 5): Promise<void> {
  for (let i = 0; i < vueltas; i++) await vuelta();
}

/**
 * Envuelve un modelo: cada llamada queda detenida hasta que la prueba la suelta.
 * Así se puede observar qué está «en curso» en un momento dado.
 */
export function gated(inner: ChatClient) {
  const detenidas: Array<{ req: ChatRequest; soltar: () => void }> = [];
  const client: ChatClient = {
    chat: (req) =>
      new Promise<ChatResponse>((resolve, reject) => {
        detenidas.push({ req, soltar: () => inner.chat(req).then(resolve, reject) });
      }),
  };
  return {
    client,
    /** Texto del último mensaje de usuario de cada llamada detenida. */
    enCurso: () => detenidas.map((d) => d.req.messages.findLast((m) => m.role === 'user')?.content ?? ''),
    /** Espera hasta que haya `n` llamadas detenidas. Falla si no llegan. */
    async esperar(n: number): Promise<void> {
      for (let i = 0; i < 200 && detenidas.length < n; i++) await vuelta();
      if (detenidas.length < n) throw new Error(`Se esperaban ${n} llamadas al modelo en curso y hay ${detenidas.length}`);
    },
    /** Suelta la llamada detenida más antigua. */
    soltar(): void {
      const d = detenidas.shift();
      if (!d) throw new Error('No hay llamadas detenidas');
      d.soltar();
    },
  };
}
