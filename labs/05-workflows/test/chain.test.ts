import { describe, expect, it } from 'vitest';
import { ScriptedModel, say } from '@kit/scripted';
import { createStore } from '@kit/fixtures/store';
import { answerOrderMessage } from '../src/chain';
import { DRAFT_SYSTEM, EXTRACT_SYSTEM, STOP_REPLIES } from '../src/shared';
import { json, textOf } from './helpers';

describe('cadena', () => {
  it('hito 1: la cadena completa hace exactamente dos llamadas al modelo', async () => {
    const modelo = new ScriptedModel([json({ pedido_id: '4821', tema: 'estado' }), say('Tu pedido 4821 va en camino y llega el 3 de diciembre.')]);
    const r = await answerOrderMessage(modelo, createStore(), 'Hola, ¿cuándo llega mi pedido 4821?');

    expect(r).toMatchObject({ status: 'answered', reply: 'Tu pedido 4821 va en camino y llega el 3 de diciembre.' });
    expect(modelo.turns).toBe(2);
    // La primera llamada extrae con salida estructurada; la segunda redacta en texto libre.
    expect(modelo.calls[0]!.messages[0]).toMatchObject({ role: 'system', content: EXTRACT_SYSTEM });
    expect(modelo.calls[0]!.response_format).toMatchObject({ type: 'json_schema' });
    expect(modelo.calls[1]!.messages[0]).toMatchObject({ role: 'system', content: DRAFT_SYSTEM });
    expect(modelo.calls[1]!.response_format).toBeUndefined();
  });

  it('hito 1: el redactor recibe hechos que trajo el código, no el pedido completo', async () => {
    const modelo = new ScriptedModel([json({ pedido_id: '#4821', tema: 'estado' }), say('ok')]);
    await answerOrderMessage(modelo, createStore(), '¿Dónde va el #4821?');

    const redaccion = textOf(modelo.calls[1]!);
    expect(redaccion).toContain('¿Dónde va el #4821?');
    expect(redaccion).toContain('en_transito');
    expect(redaccion).toContain('2026-12-03');
    expect(redaccion).not.toContain('cli_001');
    expect(redaccion).not.toContain('CAF-HUI-340');
  });

  it('hito 1: sin número de pedido la compuerta corta y no se redacta', async () => {
    const modelo = new ScriptedModel([json({ pedido_id: null, tema: 'estado' })]);
    const r = await answerOrderMessage(modelo, createStore(), 'Hola, ¿cuándo llega mi pedido?');

    expect(r).toEqual({ status: 'stopped', reason: 'sin_pedido', reply: STOP_REPLIES.sin_pedido });
    expect(modelo.turns).toBe(1);
  });

  it('hito 1: un pedido que no existe no llega al segundo paso', async () => {
    const modelo = new ScriptedModel([json({ pedido_id: '9999', tema: 'estado' })]);
    const r = await answerOrderMessage(modelo, createStore(), '¿Cómo va el pedido 9999?');

    expect(r).toEqual({ status: 'stopped', reason: 'pedido_inexistente', reply: STOP_REPLIES.pedido_inexistente });
    expect(modelo.turns).toBe(1);
  });

  it('hito 1: una extracción ilegible se detiene en la compuerta', async () => {
    for (const respuesta of [say('Claro, el pedido es el 4821.'), json({ pedido: '4821' }), json({ pedido_id: '4821', tema: 'saludo' })]) {
      const modelo = new ScriptedModel([respuesta]);
      const r = await answerOrderMessage(modelo, createStore(), '¿Cuándo llega el 4821?');

      expect(r).toEqual({ status: 'stopped', reason: 'extraccion_invalida', reply: STOP_REPLIES.extraccion_invalida });
      expect(modelo.turns).toBe(1);
    }
  });
});
