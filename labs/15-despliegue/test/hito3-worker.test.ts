import { describe, expect, it } from 'vitest';
import { ScriptedModel, callTool, say } from '@kit/scripted';
import { createStore } from '@kit/fixtures/store';
import { storeTools } from '@kit/store-tools';
import type { ChatClient } from '@kit/types';
import { MemoryInbox, MemoryOutbox } from '../src/memory';
import type { InboundMessage } from '../src/ports';
import { createService } from '../src/service';
import { ConversationWorker, FALLBACK } from '../src/worker';
import { FakeSender, SECRET, asentar, cuerpo, gated, post } from './helpers';

const LAURA = '+573005550101';
const ANDRES = '+573105550102';
const msg = (id: string, conversationId: string): InboundMessage => ({ id, conversationId, from: conversationId, text: id, timestamp: 0 });

describe('hito 3: worker por conversación', () => {
  it('hito 3: el worker serializa cada conversación y deja avanzar a las demás', async () => {
    const eventos: string[] = [];
    const soltar = new Map<string, () => void>();
    const worker = new ConversationWorker(
      (m) =>
        new Promise<void>((resolve) => {
          eventos.push(`inicio ${m.id}`);
          soltar.set(m.id, () => {
            eventos.push(`fin ${m.id}`);
            resolve();
          });
        }),
    );
    worker.enqueue(msg('a1', 'A'));
    worker.enqueue(msg('a2', 'A'));
    worker.enqueue(msg('b1', 'B'));
    expect(worker.size()).toBe(3);

    await asentar();
    // a2 espera a a1; b1 no espera a nadie.
    expect(eventos).toEqual(['inicio a1', 'inicio b1']);

    soltar.get('a1')!();
    await asentar();
    expect(eventos).toEqual(['inicio a1', 'inicio b1', 'fin a1', 'inicio a2']);
    expect(worker.size()).toBe(2);

    soltar.get('b1')!();
    soltar.get('a2')!();
    await worker.idle();
    expect(worker.size()).toBe(0);
    expect(eventos.slice(-2).sort()).toEqual(['fin a2', 'fin b1']);
  });

  it('hito 3: un error del manejador no rompe la cadena de la conversación', async () => {
    const hechos: string[] = [];
    const errores: string[] = [];
    const worker = new ConversationWorker(
      async (m) => {
        if (m.id === 'a1') throw new Error('falló a1');
        hechos.push(m.id);
      },
      (m, e) => errores.push(`${m.id}: ${(e as Error).message}`),
    );
    worker.enqueue(msg('a1', 'A'));
    worker.enqueue(msg('a2', 'A'));
    await worker.idle();

    expect(hechos).toEqual(['a2']);
    expect(errores).toEqual(['a1: falló a1']);
    expect(worker.size()).toBe(0);
  });

  it('hito 3: dos mensajes de la misma conversación llaman al agente uno tras otro y el segundo ve el historial', async () => {
    const outbox = new MemoryOutbox();
    const compuerta = gated(new ScriptedModel([say('Sí, el V60 cerámico cuesta 98.000.'), say('Los filtros 02 x 100 cuestan 28.000.')]));
    const service = createService({ secret: SECRET, client: compuerta.client, sender: new FakeSender(), tools: [], outbox });

    await post(service.app, cuerpo({ id: 'm1', from: LAURA, text: '¿Tienen V60?' }));
    await post(service.app, cuerpo({ id: 'm2', from: LAURA, text: '¿Y los filtros?' }));

    // El webhook ya respondió 200 dos veces y el agente todavía no ha contestado nada.
    await compuerta.esperar(1);
    await asentar();
    expect(compuerta.enCurso()).toEqual(['¿Tienen V60?']);
    expect(outbox.items).toEqual([]);

    compuerta.soltar();
    await compuerta.esperar(1);
    expect(compuerta.enCurso()).toEqual(['¿Y los filtros?']);
    compuerta.soltar();
    await service.worker.idle();

    expect(outbox.items.map((i) => [i.to, i.text])).toEqual([
      [LAURA, 'Sí, el V60 cerámico cuesta 98.000.'],
      [LAURA, 'Los filtros 02 x 100 cuestan 28.000.'],
    ]);
  });

  it('hito 3: el segundo turno recibe el historial de la conversación y no el de otra', async () => {
    const modelo = new ScriptedModel([say('Sí, el V60 cerámico cuesta 98.000.'), say('Hola, Andrés.'), say('Los filtros 02 x 100 cuestan 28.000.')]);
    const service = createService({ secret: SECRET, client: modelo, sender: new FakeSender(), tools: [], system: 'Eres Mostrador.' });

    await post(service.app, cuerpo({ id: 'm1', from: LAURA, text: '¿Tienen V60?' }));
    await service.worker.idle();
    await post(service.app, cuerpo({ id: 'm2', from: ANDRES, text: 'Hola' }));
    await service.worker.idle();
    await post(service.app, cuerpo({ id: 'm3', from: LAURA, text: '¿Y los filtros?' }));
    await service.worker.idle();

    expect(modelo.calls[2]!.messages).toEqual([
      { role: 'system', content: 'Eres Mostrador.' },
      { role: 'user', content: '¿Tienen V60?' },
      { role: 'assistant', content: 'Sí, el V60 cerámico cuesta 98.000.' },
      { role: 'user', content: '¿Y los filtros?' },
    ]);
  });

  it('hito 3: conversaciones distintas están en el modelo al mismo tiempo', async () => {
    const compuerta = gated(new ScriptedModel([say('uno'), say('dos')]));
    const service = createService({ secret: SECRET, client: compuerta.client, sender: new FakeSender(), tools: [] });

    await post(service.app, cuerpo({ id: 'm1', from: LAURA, text: 'Hola, soy Laura' }, { id: 'm2', from: ANDRES, text: 'Hola, soy Andrés' }));
    await compuerta.esperar(2);
    expect(compuerta.enCurso().sort()).toEqual(['Hola, soy Andrés', 'Hola, soy Laura']);

    compuerta.soltar();
    compuerta.soltar();
    await service.worker.idle();
  });

  it('hito 3: el agente usa las herramientas de la tienda y responde con su resultado', async () => {
    const inbox = new MemoryInbox();
    const outbox = new MemoryOutbox();
    const modelo = new ScriptedModel([callTool('consultar_pedido', { pedido_id: '4821' }), say('Tu pedido 4821 va en tránsito y llega el 3 de diciembre.')]);
    const service = createService({ secret: SECRET, client: modelo, sender: new FakeSender(), tools: storeTools(createStore()), inbox, outbox });

    await post(service.app, cuerpo({ id: 'm1', from: LAURA, text: '¿Cuándo llega el 4821?' }));
    await service.worker.idle();

    expect(modelo.calls[1]!.messages.at(-1)).toMatchObject({ role: 'tool' });
    expect(outbox.items[0]).toMatchObject({ dedupeKey: 'reply:m1', to: LAURA, text: 'Tu pedido 4821 va en tránsito y llega el 3 de diciembre.' });
    expect(inbox.status('m1')).toBe('processed');
  });

  it('hito 3: si el agente lanza, se responde con el mensaje de respaldo y la conversación sigue', async () => {
    const inbox = new MemoryInbox();
    const outbox = new MemoryOutbox();
    const bueno = new ScriptedModel([say('Ya estoy de vuelta.')]);
    let llamadas = 0;
    const inestable: ChatClient = { chat: (req) => (++llamadas === 1 ? Promise.reject(new Error('proveedor caído')) : bueno.chat(req)) };
    const service = createService({ secret: SECRET, client: inestable, sender: new FakeSender(), tools: [], inbox, outbox });

    await post(service.app, cuerpo({ id: 'm1', from: LAURA, text: 'Hola' }, { id: 'm2', from: LAURA, text: '¿Siguen ahí?' }));
    await service.worker.idle();

    expect(outbox.items.map((i) => i.text)).toEqual([FALLBACK, 'Ya estoy de vuelta.']);
    expect(inbox.status('m1')).toBe('failed');
    expect(inbox.status('m2')).toBe('processed');
  });

  it('hito 3: si el agente no termina, también se responde con el mensaje de respaldo', async () => {
    const inbox = new MemoryInbox();
    const outbox = new MemoryOutbox();
    const enBucle = new ScriptedModel([], { fallback: () => callTool('buscar_productos', { consulta: 'descafeinado' }) });
    const service = createService({ secret: SECRET, client: enBucle, sender: new FakeSender(), tools: storeTools(createStore()), inbox, outbox });

    await post(service.app, cuerpo({ id: 'm1', from: LAURA, text: '¿Hay descafeinado?' }));
    await service.worker.idle();

    expect(outbox.items.map((i) => i.text)).toEqual([FALLBACK]);
    expect(inbox.status('m1')).toBe('processed');
  });
});
