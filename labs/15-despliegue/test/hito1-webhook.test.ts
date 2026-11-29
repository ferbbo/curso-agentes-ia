import { describe, expect, it } from 'vitest';
import { sign, verifySignature } from '../src/signature';
import { SECRET, appSola, cuerpo, post } from './helpers';

const LAURA = '+573005550101';

describe('hito 1: webhook firmado y respuesta inmediata', () => {
  it('hito 1: verifySignature acepta la firma correcta y rechaza todo lo demás', () => {
    const body = cuerpo({ id: 'm1', from: LAURA, text: 'Hola' });
    const firma = sign(body, SECRET);
    expect(verifySignature(body, firma, SECRET)).toBe(true);
    expect(verifySignature(body + ' ', firma, SECRET)).toBe(false);
    expect(verifySignature(body, firma, 'otro-secreto')).toBe(false);
    expect(verifySignature(body, undefined, SECRET)).toBe(false);
    expect(verifySignature(body, firma.replace('sha256=', ''), SECRET)).toBe(false);
    expect(verifySignature(body, 'sha256=abc', SECRET)).toBe(false);
    expect(verifySignature(body, 'sha256=' + 'zz'.repeat(32), SECRET)).toBe(false);
  });

  it('hito 1: sin firma válida responde 401 y no guarda ni encola nada', async () => {
    const { app, inbox, encolados } = appSola();
    const body = cuerpo({ id: 'm1', from: LAURA, text: 'Hola' });

    expect((await post(app, body, { signature: null })).status).toBe(401);
    expect((await post(app, body, { secret: 'otro-secreto' })).status).toBe(401);
    expect((await post(app, body, { signature: 'sha256=00' })).status).toBe(401);
    expect(inbox.rows.size).toBe(0);
    expect(encolados).toEqual([]);
  });

  it('hito 1: con firma válida responde 200 de inmediato y deja el mensaje en manos del worker', async () => {
    const { app, encolados } = appSola();
    const res = await post(app, cuerpo({ id: 'm1', from: LAURA, text: '¿Hay café de Nariño?', timestamp: 1_764_600_001 }));

    // El worker espía nunca procesa nada: si la respuesta llegó, es que el webhook no esperó al agente.
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ accepted: 1 });
    expect(encolados).toEqual([{ id: 'm1', conversationId: LAURA, from: LAURA, text: '¿Hay café de Nariño?', timestamp: 1_764_600_001 }]);
  });

  it('hito 1: la firma se comprueba sobre el cuerpo crudo, no sobre el JSON vuelto a serializar', async () => {
    const { app, encolados } = appSola();
    // Mismo JSON, otros bytes: espacios y caracteres fuera de ASCII.
    const crudo = '{ "messages" : [ { "id":"m1", "from":"+573005550101", "timestamp": 1764600001, "text":"¿Tienen café de Nariño?" } ] }';
    expect((await post(app, crudo)).status).toBe(200);
    expect(encolados).toHaveLength(1);

    const reserializado = JSON.stringify(JSON.parse(crudo));
    expect(reserializado).not.toBe(crudo);
    expect((await post(app, reserializado, { signature: sign(crudo, SECRET) })).status).toBe(401);
  });

  it('hito 1: un cuerpo firmado sin mensajes válidos responde 200 y no encola', async () => {
    const { app, encolados } = appSola();
    for (const body of ['{"statuses":[{"id":"m0","status":"delivered"}]}', 'esto no es json', '{"messages":[{"id":"m1","from":"+57300","type":"image"}]}']) {
      const res = await post(app, body);
      expect(res.status, body).toBe(200);
      expect(await res.json()).toMatchObject({ accepted: 0 });
    }
    expect(encolados).toEqual([]);
  });

  it('hito 1: sin secreto la aplicación no arranca', () => {
    expect(() => appSola({ secret: '' })).toThrow(/secreto/);
  });
});
