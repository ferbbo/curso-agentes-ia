import { describe, expect, it } from 'vitest';
import { appSola, cuerpo, post } from './helpers';

const LAURA = '+573005550101';
const ANDRES = '+573105550102';

describe('hito 2: deduplicación y encolado', () => {
  it('hito 2: un mensaje reentregado se acepta una vez; la reentrega también responde 200', async () => {
    const { app, encolados } = appSola();
    const body = cuerpo({ id: 'wamid.A1', from: LAURA, text: '¿Cuándo llega el 4821?' });

    expect(await (await post(app, body)).json()).toEqual({ accepted: 1, duplicates: 0 });
    const reentrega = await post(app, body);
    expect(reentrega.status).toBe(200);
    expect(await reentrega.json()).toEqual({ accepted: 0, duplicates: 1 });
    expect(encolados.map((m) => m.id)).toEqual(['wamid.A1']);
  });

  it('hito 2: un duplicado dentro del mismo POST también se descarta', async () => {
    const { app, encolados } = appSola();
    const res = await post(app, cuerpo({ id: 'm1', from: LAURA, text: 'Hola' }, { id: 'm1', from: LAURA, text: 'Hola' }, { id: 'm2', from: ANDRES, text: '¿Hay filtros?' }));

    expect(await res.json()).toEqual({ accepted: 2, duplicates: 1 });
    expect(encolados.map((m) => m.id)).toEqual(['m1', 'm2']);
  });

  it('hito 2: el mensaje queda guardado en la bandeja antes de encolarse', async () => {
    const { app, inbox, encolados } = appSola();
    await post(app, cuerpo({ id: 'm1', from: LAURA, text: 'Hola' }));

    expect(inbox.status('m1')).toBe('received');
    expect(await inbox.pending()).toEqual(encolados);
  });

  it('hito 2: los mensajes de un POST se encolan por timestamp, no por posición', async () => {
    const { app, encolados } = appSola();
    await post(app, cuerpo({ id: 'm2', from: LAURA, text: 'y también filtros', timestamp: 1_764_600_020 }, { id: 'm1', from: LAURA, text: 'quiero un V60', timestamp: 1_764_600_010 }));

    expect(encolados.map((m) => m.text)).toEqual(['quiero un V60', 'y también filtros']);
  });

  it('hito 2: si la bandeja falla, el webhook no responde 200 y el canal reintentará', async () => {
    const { app, inbox, encolados } = appSola();
    inbox.add = async () => {
      throw new Error('base de datos no disponible');
    };
    const res = await post(app, cuerpo({ id: 'm1', from: LAURA, text: 'Hola' }));

    expect(res.status).toBe(500);
    expect(encolados).toEqual([]);
  });
});
