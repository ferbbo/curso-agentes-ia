import { describe, expect, it } from 'vitest';
import { ScriptedModel, say } from '@kit/scripted';
import { tally, voteRoute } from '../src/parallel';
import { VOTER_SYSTEMS } from '../src/shared';
import { ConcurrencyProbe, json } from './helpers';

const TEXTO = 'Llevo una semana esperando y nadie me responde por el molino';

describe('votación en paralelo', () => {
  it('hito 3: tally exige mayoría sobre el total de votantes', () => {
    expect(tally(['faq', 'pedido', 'faq'])).toEqual({ route: 'faq', source: 'vote', votes: ['faq', 'pedido', 'faq'], agreement: 2 });
    expect(tally(['pedido', 'pedido', 'pedido'])).toMatchObject({ route: 'pedido', agreement: 3 });
    expect(tally(['faq', 'pedido', 'producto'])).toEqual({ route: 'humano', source: 'fallback', votes: ['faq', 'pedido', 'producto'], agreement: 0 });
    // Las abstenciones cuentan en el total: un solo voto válido de tres no es mayoría.
    expect(tally(['faq', null, null])).toMatchObject({ route: 'humano', source: 'fallback' });
    expect(tally(['faq', null, 'faq'])).toMatchObject({ route: 'faq', source: 'vote', agreement: 2 });
  });

  it('hito 3: los tres votos se piden a la vez, uno por cada prompt', async () => {
    const modelo = new ScriptedModel([json({ ruta: 'humano' }), json({ ruta: 'pedido' }), json({ ruta: 'humano' })]);
    const sonda = new ConcurrencyProbe(modelo);
    const r = await voteRoute(sonda, TEXTO);

    expect(sonda.max).toBe(3);
    expect(modelo.turns).toBe(3);
    expect(modelo.calls.map((c) => c.messages[0]!.content)).toEqual([...VOTER_SYSTEMS]);
    expect(modelo.calls.every((c) => c.messages.at(-1)!.content === TEXTO)).toBe(true);
    expect(r).toEqual({ route: 'humano', source: 'vote', votes: ['humano', 'pedido', 'humano'], agreement: 2 });
  });

  it('hito 3: sin mayoría decide una persona', async () => {
    const modelo = new ScriptedModel([json({ ruta: 'faq' }), json({ ruta: 'pedido' }), json({ ruta: 'producto' })]);
    const r = await voteRoute(modelo, TEXTO);

    expect(r).toMatchObject({ route: 'humano', source: 'fallback', agreement: 0 });
  });

  it('hito 3: un voto ilegible o fuera de la lista blanca se descarta', async () => {
    const modelo = new ScriptedModel([json({ ruta: 'pedido' }), say('pedido, creo'), json({ ruta: 'pedido' })]);
    expect(await voteRoute(modelo, TEXTO)).toMatchObject({ route: 'pedido', votes: ['pedido', null, 'pedido'], agreement: 2 });

    const otro = new ScriptedModel([json({ ruta: 'pedido' }), json({ ruta: 'cancelacion' }), json({ ruta: 'descuentos' })]);
    expect(await voteRoute(otro, TEXTO)).toMatchObject({ route: 'humano', source: 'fallback', votes: ['pedido', null, null] });
  });

  it('hito 3: una llamada que falla no tumba a las otras dos', async () => {
    const modelo = new ScriptedModel([
      json({ ruta: 'faq' }),
      () => {
        throw new Error('timeout');
      },
      json({ ruta: 'faq' }),
    ]);
    const r = await voteRoute(modelo, TEXTO);

    expect(r).toMatchObject({ route: 'faq', source: 'vote', votes: ['faq', null, 'faq'], agreement: 2 });
    expect(modelo.turns).toBe(3);
  });
});
