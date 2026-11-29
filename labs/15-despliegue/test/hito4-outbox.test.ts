import { describe, expect, it } from 'vitest';
import { ScriptedModel, say } from '@kit/scripted';
import { MemoryConversations, MemoryInbox, MemoryOutbox } from '../src/memory';
import { OutboxDispatcher, outboxBackoff } from '../src/outbox';
import { createService } from '../src/service';
import { createHandler } from '../src/worker';
import { FakeSender, SECRET, cuerpo, post } from './helpers';

const LAURA = '+573005550101';
const ANDRES = '+573105550102';

function montar(opts: { maxAttempts?: number } = {}) {
  const reloj = { t: 0 };
  const outbox = new MemoryOutbox();
  const sender = new FakeSender();
  const dispatcher = new OutboxDispatcher(outbox, sender, () => reloj.t, { maxAttempts: opts.maxAttempts ?? 5, baseDelayMs: 1_000, maxDelayMs: 60_000 });
  return { reloj, outbox, sender, dispatcher };
}

describe('hito 4: outbox con reintentos', () => {
  it('hito 4: outboxBackoff duplica la espera hasta el tope', () => {
    const o = { baseDelayMs: 1_000, maxDelayMs: 60_000 };
    expect([1, 2, 3, 4, 7, 8].map((n) => outboxBackoff(n, o))).toEqual([1_000, 2_000, 4_000, 8_000, 60_000, 60_000]);
  });

  it('hito 4: una pasada envía lo vencido, en orden, y lo marca como enviado', async () => {
    const { outbox, sender, dispatcher } = montar();
    await outbox.add({ dedupeKey: 'reply:m1', to: LAURA, text: 'uno' }, 0);
    await outbox.add({ dedupeKey: 'reply:m2', to: ANDRES, text: 'dos' }, 0);

    expect(await dispatcher.tick()).toEqual({ sent: 2, failed: 0, dead: 0 });
    expect(sender.sent).toEqual([
      { to: LAURA, text: 'uno', dedupeKey: 'reply:m1' },
      { to: ANDRES, text: 'dos', dedupeKey: 'reply:m2' },
    ]);
    expect(await outbox.stats()).toEqual({ pending: 0, sent: 2, dead: 0 });
    expect(await dispatcher.tick()).toEqual({ sent: 0, failed: 0, dead: 0 });
    expect(sender.attempts).toBe(2);
  });

  it('hito 4: un envío fallido se reintenta con backoff y se entrega una sola vez', async () => {
    const { reloj, outbox, sender, dispatcher } = montar();
    sender.failNext = 2;
    await outbox.add({ dedupeKey: 'reply:m1', to: LAURA, text: 'Llega el 3 de diciembre.' }, 0);

    expect(await dispatcher.tick()).toEqual({ sent: 0, failed: 1, dead: 0 });
    expect(outbox.items[0]).toMatchObject({ status: 'pending', attempts: 1, nextAttemptAt: 1_000, lastError: 'canal caído' });

    reloj.t = 999; // todavía no vence
    expect(await dispatcher.tick()).toEqual({ sent: 0, failed: 0, dead: 0 });
    expect(sender.attempts).toBe(1);

    reloj.t = 1_000;
    expect(await dispatcher.tick()).toEqual({ sent: 0, failed: 1, dead: 0 });
    expect(outbox.items[0]).toMatchObject({ attempts: 2, nextAttemptAt: 3_000 });

    reloj.t = 3_000;
    expect(await dispatcher.tick()).toEqual({ sent: 1, failed: 0, dead: 0 });
    expect(sender.sent).toHaveLength(1);
    expect(sender.attempts).toBe(3);
  });

  it('hito 4: al agotar los intentos la respuesta queda dead y no se vuelve a intentar', async () => {
    const { reloj, outbox, sender, dispatcher } = montar({ maxAttempts: 3 });
    sender.failTo = LAURA;
    await outbox.add({ dedupeKey: 'reply:m1', to: LAURA, text: 'uno' }, 0);

    const pasadas = [];
    for (const t of [0, 1_000, 3_000, 600_000]) {
      reloj.t = t;
      pasadas.push(await dispatcher.tick());
    }
    expect(pasadas).toEqual([
      { sent: 0, failed: 1, dead: 0 },
      { sent: 0, failed: 1, dead: 0 },
      { sent: 0, failed: 0, dead: 1 },
      { sent: 0, failed: 0, dead: 0 },
    ]);
    expect(sender.attempts).toBe(3);
    expect(await outbox.stats()).toEqual({ pending: 0, sent: 0, dead: 1 });
  });

  it('hito 4: el fallo de una respuesta no impide enviar las demás de la pasada', async () => {
    const { outbox, sender, dispatcher } = montar();
    sender.failTo = LAURA;
    await outbox.add({ dedupeKey: 'reply:m1', to: LAURA, text: 'uno' }, 0);
    await outbox.add({ dedupeKey: 'reply:m2', to: ANDRES, text: 'dos' }, 0);

    expect(await dispatcher.tick()).toEqual({ sent: 1, failed: 1, dead: 0 });
    expect(sender.sent.map((s) => s.to)).toEqual([ANDRES]);
  });

  it('hito 4: procesar dos veces el mismo mensaje encola una sola respuesta', async () => {
    const outbox = new MemoryOutbox();
    const handler = createHandler({
      client: new ScriptedModel([say('Hola, Laura.'), say('Hola otra vez.')]),
      system: 'Eres Mostrador.',
      tools: [],
      inbox: new MemoryInbox(),
      conversations: new MemoryConversations(),
      outbox,
      now: () => 0,
    });
    const msg = { id: 'm1', conversationId: LAURA, from: LAURA, text: 'Hola', timestamp: 1 };
    await handler(msg);
    await handler(msg);

    expect(outbox.items).toHaveLength(1);
    expect(outbox.items[0]).toMatchObject({ dedupeKey: 'reply:m1', to: LAURA, text: 'Hola, Laura.' });
  });

  it('hito 4: si el canal está caído al responder, el servicio entrega en una pasada posterior', async () => {
    const reloj = { t: 0 };
    const sender = new FakeSender();
    sender.failNext = 1;
    const service = createService({ secret: SECRET, client: new ScriptedModel([say('Llega el 3 de diciembre.')]), sender, tools: [], now: () => reloj.t });

    await post(service.app, cuerpo({ id: 'm1', from: LAURA, text: '¿Cuándo llega el 4821?' }));
    await service.worker.idle();
    expect(sender.sent).toEqual([]);
    expect(await service.outbox.stats()).toEqual({ pending: 1, sent: 0, dead: 0 });

    reloj.t = 1_000;
    await service.dispatcher.tick();
    expect(sender.sent).toEqual([{ to: LAURA, text: 'Llega el 3 de diciembre.', dedupeKey: 'reply:m1' }]);
  });
});
