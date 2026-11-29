// Hitos 1, 2 y 5. La aplicación HTTP: webhook y health.
import { Hono } from 'hono';
import { parsePayload } from './payload';
import type { Inbox, InboundMessage, Outbox } from './ports';
import { SIGNATURE_HEADER, verifySignature } from './signature';

export interface AppDeps {
  /** Secreto compartido con el canal para la firma HMAC. */
  secret: string;
  inbox: Inbox;
  outbox: Outbox;
  worker: { enqueue(msg: InboundMessage): void; size(): number };
  /** `true` desde que empieza el apagado. */
  isDraining: () => boolean;
}

export function createApp(deps: AppDeps): Hono {
  // Falla cerrado: sin secreto no hay forma de verificar a nadie, así que el servicio no arranca.
  if (!deps.secret) throw new Error('Falta el secreto del webhook: el servicio no arranca sin él.');
  const app = new Hono();

  app.post('/webhook', async (c) => {
    if (deps.isDraining()) return c.json({ error: 'apagando' }, 503);
    // La firma se calcula sobre los bytes recibidos, no sobre el JSON vuelto a serializar.
    const raw = await c.req.text();
    if (!verifySignature(raw, c.req.header(SIGNATURE_HEADER), deps.secret)) return c.json({ error: 'firma inválida' }, 401);

    let accepted = 0;
    let duplicates = 0;
    for (const msg of parsePayload(raw)) {
      // Guardar y deduplicar son una sola operación. Solo lo nuevo llega a la cola.
      if (await deps.inbox.add(msg)) {
        deps.worker.enqueue(msg);
        accepted++;
      } else duplicates++;
    }
    // 200 sin esperar al agente: el trabajo sigue en el worker.
    return c.json({ accepted, duplicates }, 200);
  });

  app.get('/health', async (c) => {
    if (deps.isDraining()) return c.json({ status: 'draining' }, 503);
    return c.json({ status: 'ok', inflight: deps.worker.size(), outbox: await deps.outbox.stats() }, 200);
  });

  return app;
}
