import { describe, expect, it } from 'vitest';
import { ScriptedModel, say } from '@kit/scripted';
import { routeMessage, scoreRoutes } from '../src/router';
import { CLASSIFIER_SYSTEM } from '../src/shared';
import { json } from './helpers';

const DUDOSO = 'Hola, ¿hacen envío de filtros a Leticia?';

describe('router híbrido', () => {
  it('hito 2: scoreRoutes suma los pesos de las frases que aparecen', () => {
    expect(scoreRoutes('¿CUÁNDO llega   mi pedido 4821?')).toEqual({ faq: 0, pedido: 7, producto: 0, cancelacion: 0, humano: 0 });
    expect(scoreRoutes(DUDOSO)).toEqual({ faq: 3, pedido: 0, producto: 3, cancelacion: 0, humano: 0 });
    // «guia» solo cuenta al inicio de una palabra: no aparece dentro de «seguía».
    expect(scoreRoutes('Seguía esperando una respuesta').pedido).toBe(0);
  });

  it('hito 2: si las reglas están seguras no se llama al modelo', async () => {
    const modelo = new ScriptedModel([]);
    const d = await routeMessage(modelo, '¿Cuándo llega mi pedido 4821?');

    expect(d).toMatchObject({ route: 'pedido', source: 'rules', reason: 'reglas' });
    expect(d.scores.pedido).toBe(7);
    expect(modelo.turns).toBe(0);
  });

  it('hito 2: una regla explícita gana si le saca el margen a la segunda', async () => {
    const modelo = new ScriptedModel([]);
    const d = await routeMessage(modelo, 'Quiero cancelar el pedido 4822');

    expect(d).toMatchObject({ route: 'cancelacion', source: 'rules' });
    expect(modelo.turns).toBe(0);
  });

  it('hito 2: con reglas dudosas decide el clasificador, en una sola llamada', async () => {
    const modelo = new ScriptedModel([json({ ruta: 'faq', confianza: 0.9 })]);
    const d = await routeMessage(modelo, DUDOSO);

    expect(d).toMatchObject({ route: 'faq', source: 'llm', reason: 'llm', confidence: 0.9 });
    expect(modelo.turns).toBe(1);
    // El texto del cliente viaja como mensaje `user`, separado de las instrucciones.
    expect(modelo.last.messages).toEqual([
      { role: 'system', content: CLASSIFIER_SYSTEM },
      { role: 'user', content: DUDOSO },
    ]);
  });

  it('hito 2: dos señales fuertes sin margen entre ellas van al clasificador', async () => {
    // faq 4 y pedido 3: hay mínimo, pero no margen. Las reglas no deciden un empate cercano.
    const modelo = new ScriptedModel([json({ ruta: 'humano', confianza: 0.8 })]);
    const d = await routeMessage(modelo, 'Quiero una devolución, mi pedido llegó dañado');

    expect(d.scores).toMatchObject({ faq: 4, pedido: 3 });
    expect(d).toMatchObject({ route: 'humano', source: 'llm', reason: 'llm' });
    expect(modelo.turns).toBe(1);
  });

  it('hito 2: sin ninguna señal de reglas también decide el clasificador', async () => {
    const modelo = new ScriptedModel([json({ ruta: 'producto', confianza: 0.85 })]);
    const d = await routeMessage(modelo, '¿Eso me sirve para la moka que compré?');

    expect(d).toMatchObject({ route: 'producto', source: 'llm' });
    expect(modelo.turns).toBe(1);
  });

  it('hito 2: confianza por debajo del umbral va a una persona', async () => {
    const modelo = new ScriptedModel([json({ ruta: 'faq', confianza: 0.55 })]);
    const d = await routeMessage(modelo, DUDOSO);

    expect(d).toMatchObject({ route: 'humano', source: 'fallback', reason: 'baja_confianza', confidence: 0.55 });
  });

  it('hito 2: una ruta fuera de la lista blanca va a una persona', async () => {
    // `cancelacion` existe como ruta, pero el modelo no puede abrirla; `descuentos` ni siquiera existe.
    for (const ruta of ['cancelacion', 'descuentos']) {
      const modelo = new ScriptedModel([json({ ruta, confianza: 0.99 })]);
      const d = await routeMessage(modelo, DUDOSO);

      expect(d).toMatchObject({ route: 'humano', source: 'fallback', reason: 'fuera_de_lista' });
    }
  });

  it('hito 2: una respuesta ilegible del clasificador no rompe el router', async () => {
    for (const respuesta of [say('Creo que es una pregunta frecuente.'), json({ ruta: 'faq' })]) {
      const modelo = new ScriptedModel([respuesta]);
      const d = await routeMessage(modelo, DUDOSO);

      expect(d).toMatchObject({ route: 'humano', source: 'fallback', reason: 'respuesta_invalida' });
    }
  });

  it('hito 2: si la llamada al modelo falla, el router degrada sin lanzar', async () => {
    const modelo = new ScriptedModel([
      () => {
        throw new Error('429 Too Many Requests');
      },
    ]);
    const d = await routeMessage(modelo, DUDOSO);

    expect(d).toMatchObject({ route: 'humano', source: 'fallback', reason: 'error_llm' });
  });
});
