import { describe, expect, it } from 'vitest';
import { ScriptedModel, say } from '@kit/scripted';
import type { ChatClient, ChatRequest, Usage } from '@kit/types';
import { Conversation, SYSTEM_MOSTRADOR, ask, costOf } from '../src/index';

const RAPIDO = 'openai/gpt-oss-20b';
const CAPAZ = 'openai/gpt-oss-120b';

/** Simula lo que haría un modelo real: solo «sabe» lo que viene en los mensajes de esta petición. */
const recuerdaSoloLoQueLee = (req: ChatRequest) =>
  say(req.messages.some((m) => m.role === 'user' && m.content.includes('Laura')) ? 'Te llamas Laura.' : 'No sé cómo te llamas.');

/** Cliente que responde siempre lo mismo con un `usage` fijo, para que las cuentas sean exactas. */
const clienteFijo = (usage: Usage, modelos: string[]): ChatClient => {
  let i = 0;
  return {
    chat: async () => ({ message: say('ok'), finish_reason: 'stop', usage, model: modelos[i++ % modelos.length]!, latency_ms: 0 }),
  };
};

describe('hito 1: una llamada', () => {
  it('hito 1: envía las instrucciones de sistema y después el mensaje del usuario', async () => {
    const modelo = new ScriptedModel([say('Hola, soy Mostrador.')]);
    await ask(modelo, '¿Qué venden?');
    expect(modelo.last.messages).toEqual([
      { role: 'system', content: SYSTEM_MOSTRADOR },
      { role: 'user', content: '¿Qué venden?' },
    ]);
  });

  it('hito 1: devuelve el texto, el usage y el modelo de la respuesta', async () => {
    const modelo = new ScriptedModel([say('Café y equipos para prepararlo.')], { model: RAPIDO });
    const r = await ask(modelo, '¿Qué venden?');
    expect(r.text).toBe('Café y equipos para prepararlo.');
    expect(r.model).toBe(RAPIDO);
    expect(r.usage.prompt_tokens).toBeGreaterThan(0);
    expect(r.usage.total_tokens).toBe(r.usage.prompt_tokens + r.usage.completion_tokens);
  });

  it('hito 1: respeta system, model, temperature y maxTokens cuando se indican', async () => {
    const modelo = new ScriptedModel([say('ok')]);
    await ask(modelo, 'hola', { system: 'Responde solo «ok».', model: CAPAZ, temperature: 0.2, maxTokens: 50 });
    expect(modelo.last.messages[0]).toEqual({ role: 'system', content: 'Responde solo «ok».' });
    expect(modelo.last).toMatchObject({ model: CAPAZ, temperature: 0.2, max_tokens: 50 });
  });
});

describe('hito 2: una conversación', () => {
  it('hito 2: el segundo turno reenvía todo el historial, en orden', async () => {
    const modelo = new ScriptedModel([say('Hola, Laura.'), say('Molienda media.')]);
    const conv = new Conversation(modelo);
    await conv.send('Hola, soy Laura.');
    await conv.send('¿Qué molienda uso para V60?');
    expect(modelo.calls[1]!.messages).toEqual([
      { role: 'system', content: SYSTEM_MOSTRADOR },
      { role: 'user', content: 'Hola, soy Laura.' },
      { role: 'assistant', content: 'Hola, Laura.' },
      { role: 'user', content: '¿Qué molienda uso para V60?' },
    ]);
  });

  it('hito 2: dos llamadas sueltas no comparten memoria; la conversación sí', async () => {
    const suelto = new ScriptedModel([], { fallback: recuerdaSoloLoQueLee });
    await ask(suelto, 'Hola, soy Laura.');
    expect((await ask(suelto, '¿Cómo me llamo?')).text).toBe('No sé cómo te llamas.');

    const conv = new Conversation(new ScriptedModel([], { fallback: recuerdaSoloLoQueLee }));
    await conv.send('Hola, soy Laura.');
    expect((await conv.send('¿Cómo me llamo?')).text).toBe('Te llamas Laura.');
  });

  it('hito 2: messages contiene el historial completo, con las respuestas del modelo', async () => {
    const conv = new Conversation(new ScriptedModel([say('uno'), say('dos')]), { system: 'Sé breve.' });
    await conv.send('a');
    await conv.send('b');
    expect(conv.messages.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user', 'assistant']);
    expect(conv.messages[0]).toEqual({ role: 'system', content: 'Sé breve.' });
    expect(conv.messages.at(-1)).toEqual({ role: 'assistant', content: 'dos' });
  });

  it('hito 2: cada turno envía más tokens de entrada que el anterior', async () => {
    const conv = new Conversation(new ScriptedModel([say('Claro que sí.'), say('Claro que sí.'), say('Claro que sí.')]));
    const entradas = [];
    for (const t of ['Primera pregunta.', 'Segunda pregunta.', 'Tercera pregunta.']) entradas.push((await conv.send(t)).usage.prompt_tokens);
    expect(entradas[1]!).toBeGreaterThan(entradas[0]!);
    expect(entradas[2]!).toBeGreaterThan(entradas[1]!);
  });

  it('hito 2: si la llamada falla, el historial queda como estaba y el turno se puede reintentar', async () => {
    let fallar = true;
    const modelo = new ScriptedModel([], { fallback: say('Ahora sí.') });
    const inestable: ChatClient = {
      chat: (req) => {
        if (fallar) return Promise.reject(new Error('503 Service Unavailable'));
        return modelo.chat(req);
      },
    };
    const conv = new Conversation(inestable);
    await expect(conv.send('¿Hay filtros?')).rejects.toThrow('503');
    expect(conv.messages).toHaveLength(1);

    fallar = false;
    await conv.send('¿Hay filtros?');
    expect(modelo.last.messages.filter((m) => m.role === 'user')).toHaveLength(1);
    expect(conv.messages).toHaveLength(3);
  });
});

describe('hito 3: de tokens a dólares', () => {
  it('hito 3: aplica el precio de entrada y el de salida por millón de tokens', () => {
    // 1.000 × 0,075 + 500 × 0,30 = 225 dólares por millón → 0,000225
    expect(costOf({ prompt_tokens: 1000, completion_tokens: 500, total_tokens: 1500 }, RAPIDO)).toBeCloseTo(0.000225, 12);
    // 1.000 × 0,15 + 500 × 0,60 = 450 → 0,00045
    expect(costOf({ prompt_tokens: 1000, completion_tokens: 500, total_tokens: 1500 }, CAPAZ)).toBeCloseTo(0.00045, 12);
  });

  it('hito 3: los tokens servidos desde caché pagan la tarifa de caché', () => {
    // 400 × 0,075 + 600 × 0,037 + 0 = 52,2 → 0,0000522
    expect(costOf({ prompt_tokens: 1000, completion_tokens: 0, total_tokens: 1000, cached_tokens: 600 }, RAPIDO)).toBeCloseTo(0.0000522, 12);
    // Sin tarifa de caché en la tabla, la entrada en caché paga el precio normal.
    const precios = { demo: { entrada: 1, salida: 2 } };
    expect(costOf({ prompt_tokens: 1000, completion_tokens: 0, total_tokens: 1000, cached_tokens: 600 }, 'demo', precios)).toBeCloseTo(0.001, 12);
  });

  it('hito 3: un modelo que no está en la tabla cuesta 0 y no lanza', () => {
    expect(costOf({ prompt_tokens: 1000, completion_tokens: 500, total_tokens: 1500 }, 'scripted')).toBe(0);
  });
});

describe('hito 4: la cuenta de la conversación', () => {
  const usage: Usage = { prompt_tokens: 1000, completion_tokens: 200, total_tokens: 1200 };

  it('hito 4: acumula el usage de todos los turnos', async () => {
    const conv = new Conversation(clienteFijo(usage, [RAPIDO]));
    expect(conv.usage.total_tokens).toBe(0);
    await conv.send('a');
    await conv.send('b');
    expect(conv.usage).toMatchObject({ prompt_tokens: 2000, completion_tokens: 400, total_tokens: 2400 });
  });

  it('hito 4: el costo usa el modelo que informa cada respuesta', async () => {
    // Turno 1 con el modelo rápido: (75 + 60) / 1e6. Turno 2 con el capaz: (150 + 120) / 1e6.
    const conv = new Conversation(clienteFijo(usage, [RAPIDO, CAPAZ]));
    expect(conv.costUSD).toBe(0);
    await conv.send('a');
    expect(conv.costUSD).toBeCloseTo(0.000135, 12);
    await conv.send('b');
    expect(conv.costUSD).toBeCloseTo(0.000405, 12);
  });

  it('hito 4: un turno que falla no suma tokens ni costo', async () => {
    const conv = new Conversation({ chat: () => Promise.reject(new Error('429 Too Many Requests')) });
    await expect(conv.send('a')).rejects.toThrow('429');
    expect(conv.usage.total_tokens).toBe(0);
    expect(conv.costUSD).toBe(0);
  });
});
