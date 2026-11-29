import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ScriptedModel, say } from '@kit/scripted';
import { MemoryInbox } from '../src/memory';
import { createService } from '../src/service';
import { FakeSender, SECRET, cuerpo, gated, post } from './helpers';

const LAURA = '+573005550101';
const ANDRES = '+573105550102';

describe('hito 5: health, apagado ordenado y contenedor', () => {
  it('hito 5: /health informa el estado, lo que está en curso y el outbox', async () => {
    const sender = new FakeSender();
    const compuerta = gated(new ScriptedModel([say('Hola')]));
    const service = createService({ secret: SECRET, client: compuerta.client, sender, tools: [] });

    const vacio = await service.app.request('/health');
    expect(vacio.status).toBe(200);
    expect(await vacio.json()).toEqual({ status: 'ok', inflight: 0, outbox: { pending: 0, sent: 0, dead: 0 } });

    await post(service.app, cuerpo({ id: 'm1', from: LAURA, text: 'Hola' }));
    await compuerta.esperar(1);
    expect(await (await service.app.request('/health')).json()).toMatchObject({ status: 'ok', inflight: 1 });

    compuerta.soltar();
    await service.worker.idle();
    expect(await (await service.app.request('/health')).json()).toEqual({ status: 'ok', inflight: 0, outbox: { pending: 0, sent: 1, dead: 0 } });
  });

  it('hito 5: el apagado deja de aceptar, termina lo que estaba en curso y entrega la respuesta', async () => {
    const inbox = new MemoryInbox();
    const sender = new FakeSender();
    const compuerta = gated(new ScriptedModel([say('Llega el 3 de diciembre.')]));
    const service = createService({ secret: SECRET, client: compuerta.client, sender, tools: [], inbox });

    await post(service.app, cuerpo({ id: 'm1', from: LAURA, text: '¿Cuándo llega el 4821?' }));
    await compuerta.esperar(1);

    let apagado = false;
    const fin = service.shutdown().then(() => (apagado = true));

    const health = await service.app.request('/health');
    expect(health.status).toBe(503);
    expect(await health.json()).toEqual({ status: 'draining' });
    // Lo que llega durante el apagado se rechaza con 503 para que el canal lo reintente: no se pierde.
    expect((await post(service.app, cuerpo({ id: 'm2', from: ANDRES, text: 'Hola' }))).status).toBe(503);
    expect(inbox.status('m2')).toBeUndefined();
    expect(apagado).toBe(false);

    compuerta.soltar();
    await fin;
    expect(apagado).toBe(true);
    expect(sender.sent.map((s) => s.dedupeKey)).toEqual(['reply:m1']);
    expect(inbox.status('m1')).toBe('processed');
  });

  it('hito 5: el apagado hace un último intento de entrega de lo que quedó en el outbox', async () => {
    const reloj = { t: 0 };
    const sender = new FakeSender();
    sender.failNext = 1;
    const service = createService({ secret: SECRET, client: new ScriptedModel([say('Hola')]), sender, tools: [], now: () => reloj.t });

    await post(service.app, cuerpo({ id: 'm1', from: LAURA, text: 'Hola' }));
    await service.worker.idle();
    expect(sender.sent).toEqual([]);

    reloj.t = 5_000;
    await service.shutdown();
    expect(sender.sent.map((s) => s.dedupeKey)).toEqual(['reply:m1']);
  });

  it('hito 5: recover reencola por timestamp lo que quedó recibido sin procesar', async () => {
    const inbox = new MemoryInbox();
    // Estado que dejó un proceso anterior que murió: dos mensajes recibidos y uno ya procesado.
    await inbox.add({ id: 'm3', conversationId: LAURA, from: LAURA, text: 'y filtros', timestamp: 30 });
    await inbox.add({ id: 'm2', conversationId: LAURA, from: LAURA, text: 'quiero un V60', timestamp: 20 });
    await inbox.add({ id: 'm1', conversationId: LAURA, from: LAURA, text: 'Hola', timestamp: 10 });
    await inbox.markProcessed('m1');
    const sender = new FakeSender();
    const modelo = new ScriptedModel([say('uno'), say('dos')]);
    const service = createService({ secret: SECRET, client: modelo, sender, tools: [], inbox });

    expect(await service.recover()).toBe(2);
    await service.worker.idle();

    expect(sender.sent.map((s) => s.dedupeKey)).toEqual(['reply:m2', 'reply:m3']);
    expect(inbox.status('m2')).toBe('processed');
    expect(await service.recover()).toBe(0);
  });

  it('hito 5: el Dockerfile no corre como root, no trae secretos y recibe las señales', () => {
    const ruta = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'Dockerfile');
    const lineas = fs
      .readFileSync(ruta, 'utf8')
      .split('\n')
      .filter((l) => l.trim() && !l.trim().startsWith('#'));
    const instrucciones = (nombre: string) => lineas.filter((l) => l.startsWith(nombre + ' '));

    const usuario = instrucciones('USER').at(-1);
    expect(usuario, 'falta USER').toBeDefined();
    expect(usuario).not.toMatch(/\b(root|0)\b/);
    // Los secretos se inyectan al arrancar; nunca quedan en una capa de la imagen.
    expect(lineas.join('\n')).not.toMatch(/(GROQ_API_KEY|WEBHOOK_SECRET)\s*=/);
    expect(lineas.join('\n')).not.toMatch(/COPY .*\.env/);
    // Forma exec: el proceso de Node es el que recibe SIGTERM, sin un shell en medio.
    expect(instrucciones('CMD').at(-1)).toMatch(/^CMD \[/);
    expect(instrucciones('HEALTHCHECK')).toHaveLength(1);
  });
});
