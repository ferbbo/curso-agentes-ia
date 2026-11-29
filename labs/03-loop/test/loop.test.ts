import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { ChatClient, ChatRequest, Message, Usage } from '@kit/types';
import { ZERO_USAGE } from '@kit/types';
import { ScriptedModel, callTool, callTools, say, toolCall } from '@kit/scripted';
import { defineTool } from '@kit/tools';
import { createStore } from '@kit/fixtures/store';
import { storeTools } from '@kit/store-tools';
import { CANCELLED_RESULT, DEFAULT_MAX_STEPS, checkStop, describeStep, runAgent, runToolCalls, type AgentStep } from '../src/index';

const SYSTEM = 'Eres Mostrador, el asistente de Café Altura.';
const roles = (mensajes: Message[]) => mensajes.map((m) => m.role);
const uso = (total: number): Usage => ({ ...ZERO_USAGE, total_tokens: total });

/**
 * Un modelo que nunca deja de pedir herramientas: sin condición de parada, el loop no termina.
 * A las 200 llamadas lanza un error para que una prueba en rojo no deje colgada la suite.
 */
const modeloInsistente = () =>
  new ScriptedModel([], {
    fallback: (_req, turno) => {
      if (turno >= 200) throw new Error('El loop no se detuvo: van 200 llamadas al modelo. ¿Falta una condición de parada?');
      return callTool('buscar_productos', { consulta: 'café' });
    },
  });

describe('hito 1: el loop básico', () => {
  it('hito 1: responde sin herramientas en una sola llamada', async () => {
    const modelo = new ScriptedModel([say('Hola, ¿en qué te ayudo?')]);
    const r = await runAgent({ client: modelo, system: SYSTEM, input: 'Hola' });
    expect(r.stopReason).toBe('done');
    expect(r.steps).toBe(1);
    expect(r.output).toBe('Hola, ¿en qué te ayudo?');
    expect(roles(r.messages)).toEqual(['system', 'user', 'assistant']);
  });

  it('hito 1: ejecuta la herramienta y vuelve al modelo con el resultado', async () => {
    const modelo = new ScriptedModel([callTool('consultar_pedido', { pedido_id: '4821' }, 'call_a'), say('Llega el 3 de diciembre.')]);
    const r = await runAgent({ client: modelo, system: SYSTEM, input: '¿Cuándo llega el 4821?', tools: storeTools(createStore()) });
    expect(r.stopReason).toBe('done');
    expect(r.steps).toBe(2);
    expect(r.output).toContain('3 de diciembre');
    const segunda = modelo.calls[1]!.messages;
    expect(roles(segunda)).toEqual(['system', 'user', 'assistant', 'tool']);
    expect(segunda[2]).toMatchObject({ role: 'assistant', tool_calls: [{ id: 'call_a' }] });
    expect(segunda[3]).toMatchObject({ role: 'tool', tool_call_id: 'call_a' });
    expect(segunda[3]!.content).toContain('en_transito');
  });

  it('hito 1: encadena vueltas hasta que el modelo deja de pedir herramientas', async () => {
    const modelo = new ScriptedModel([
      callTool('buscar_productos', { consulta: 'filtros v60' }),
      callTool('ver_producto', { sku: 'FIL-V60-100' }),
      callTool('ver_producto', { sku: 'MET-V60-02' }),
      say('Sí: los filtros cónicos 02 sirven para el dripper V60 02.'),
    ]);
    const r = await runAgent({ client: modelo, input: '¿Qué filtros le sirven al V60?', tools: storeTools(createStore()) });
    expect(r.steps).toBe(4);
    expect(modelo.turns).toBe(4);
    expect(roles(r.messages)).toEqual(['user', 'assistant', 'tool', 'assistant', 'tool', 'assistant', 'tool', 'assistant']);
  });

  it('hito 1: envía el modelo, el mensaje de sistema y los esquemas de herramientas en cada petición', async () => {
    const modelo = new ScriptedModel([callTool('consultar_pedido', { pedido_id: '4821' }), say('Listo.')]);
    await runAgent({ client: modelo, model: 'modelo-de-prueba', system: SYSTEM, input: 'x', tools: storeTools(createStore()), temperature: 0 });
    for (const peticion of modelo.calls) {
      expect(peticion.model).toBe('modelo-de-prueba');
      expect(peticion.temperature).toBe(0);
      expect(peticion.messages[0]).toEqual({ role: 'system', content: SYSTEM });
      expect(peticion.tools!.map((t) => t.function.name)).toContain('consultar_pedido');
    }
  });

  it('hito 1: no envía una lista de herramientas vacía', async () => {
    const modelo = new ScriptedModel([say('Hola')]);
    await runAgent({ client: modelo, input: 'Hola' });
    expect(modelo.last.tools).toBeUndefined();
  });

  it('hito 1: acepta una conversación ya iniciada como input', async () => {
    const previa: Message[] = [
      { role: 'user', content: 'Hola' },
      { role: 'assistant', content: 'Hola, ¿en qué te ayudo?' },
      { role: 'user', content: '¿Venden molinos?' },
    ];
    const modelo = new ScriptedModel([say('Sí, dos modelos.')]);
    const r = await runAgent({ client: modelo, system: SYSTEM, input: previa });
    expect(roles(modelo.last.messages)).toEqual(['system', 'user', 'assistant', 'user']);
    expect(roles(r.messages)).toEqual(['system', 'user', 'assistant', 'user', 'assistant']);
    expect(previa).toHaveLength(3); // el input no se modifica
  });
});

describe('hito 2: varios tool_calls en un turno', () => {
  it('hito 2: runToolCalls devuelve un mensaje por llamada, con su tool_call_id y en el mismo orden', async () => {
    const calls = [toolCall('ver_producto', { sku: 'MOL-MAN-01' }, 'call_1'), toolCall('consultar_pedido', { pedido_id: '4816' }, 'call_2'), toolCall('ver_producto', { sku: 'MET-V60-02' }, 'call_3')];
    const resultados = await runToolCalls(calls, storeTools(createStore()));
    expect(resultados.map((m) => m.tool_call_id)).toEqual(['call_1', 'call_2', 'call_3']);
    expect(resultados.every((m) => m.role === 'tool')).toBe(true);
    expect(resultados[0]!.content).toContain('Molino manual Cumbre');
    expect(resultados[1]!.content).toContain('entregado');
    expect(resultados[2]!.content).toContain('Dripper V60');
    expect(await runToolCalls([], storeTools(createStore()))).toEqual([]);
  });

  it('hito 2: no vuelve al modelo hasta responder todas las llamadas del turno', async () => {
    const modelo = new ScriptedModel([callTools(['consultar_pedido', { pedido_id: '4821' }], ['consultar_pedido', { pedido_id: '4822' }]), say('El 4821 va en camino y el 4822 se está preparando.')]);
    const r = await runAgent({ client: modelo, input: '¿Cómo van el 4821 y el 4822?', tools: storeTools(createStore()) });
    expect(r.steps).toBe(2);
    const pedidas = modelo.calls[1]!.messages[1]!;
    const ids = pedidas.role === 'assistant' ? pedidas.tool_calls!.map((c) => c.id) : [];
    expect(ids).toHaveLength(2);
    const respuestas = modelo.calls[1]!.messages.slice(2);
    expect(respuestas.map((m) => (m.role === 'tool' ? m.tool_call_id : m.role))).toEqual(ids);
    expect(respuestas[0]!.content).toContain('en_transito');
    expect(respuestas[1]!.content).toContain('preparando');
  });

  it('hito 2: el error de una herramienta vuelve como observación y el turno continúa', async () => {
    const modelo = new ScriptedModel([
      callTools(['consultar_pedido', { pedido_id: '9999' }], ['rastrear_envio', { guia: 'CO-1' }], ['consultar_pedido', '{pedido_id: 4821'], ['consultar_pedido', { pedido_id: '4821' }]),
      say('El 9999 no existe; el 4821 va en camino.'),
    ]);
    const r = await runAgent({ client: modelo, input: 'Revisa el 9999 y el 4821', tools: storeTools(createStore()) });
    expect(r.stopReason).toBe('done');
    const [a, b, c, d] = modelo.calls[1]!.messages.slice(2).map((m) => m.content ?? '');
    expect(a).toMatch(/No existe el pedido/);
    expect(b).toMatch(/no existe/);
    expect(c).toMatch(/JSON válido/);
    expect(d).toContain('en_transito');
  });
});

describe('hito 3: condiciones de parada', () => {
  const limites = { maxSteps: 5, maxTotalTokens: 1000 };

  it('hito 3: checkStop devuelve null mientras hay margen', () => {
    expect(checkStop({ steps: 0, usage: ZERO_USAGE }, limites)).toBeNull();
    expect(checkStop({ steps: 4, usage: uso(999), signal: new AbortController().signal }, limites)).toBeNull();
  });

  it('hito 3: checkStop distingue max_steps, max_tokens y aborted', () => {
    expect(checkStop({ steps: 5, usage: uso(10) }, limites)).toBe('max_steps');
    expect(checkStop({ steps: 1, usage: uso(1000) }, limites)).toBe('max_tokens');
    expect(checkStop({ steps: 1, usage: uso(10), signal: AbortSignal.abort() }, limites)).toBe('aborted');
  });

  it('hito 3: la cancelación gana a los demás límites', () => {
    expect(checkStop({ steps: 9, usage: uso(5000), signal: AbortSignal.abort() }, limites)).toBe('aborted');
  });

  it('hito 3: un guion que nunca deja de pedir herramientas se corta en maxSteps', async () => {
    const modelo = modeloInsistente();
    const r = await runAgent({ client: modelo, input: 'x', tools: storeTools(createStore()), maxSteps: 3 });
    expect(r.stopReason).toBe('max_steps');
    expect(r.steps).toBe(3);
    expect(modelo.turns).toBe(3);
    expect(r.output).toBe('');
    expect(r.messages.at(-1)!.role).toBe('tool'); // el historial queda completo: cada llamada tiene su resultado
  });

  it('hito 3: sin maxSteps se aplica el tope por defecto', async () => {
    const modelo = modeloInsistente();
    const r = await runAgent({ client: modelo, input: 'x', tools: storeTools(createStore()) });
    expect(r.stopReason).toBe('max_steps');
    expect(modelo.turns).toBe(DEFAULT_MAX_STEPS);
  });

  it('hito 3: el presupuesto de tokens corta la ejecución con max_tokens', async () => {
    const modelo = modeloInsistente();
    const r = await runAgent({ client: modelo, input: 'x', tools: storeTools(createStore()), maxSteps: 50, maxTotalTokens: 2500 });
    expect(r.stopReason).toBe('max_tokens');
    expect(r.usage.total_tokens).toBeGreaterThanOrEqual(2500);
    expect(modelo.turns).toBeGreaterThan(1);
    expect(modelo.turns).toBeLessThan(50);
  });

  it('hito 3: con una señal ya abortada no llega a llamar al modelo', async () => {
    const modelo = new ScriptedModel([say('no debería llegar aquí')]);
    const r = await runAgent({ client: modelo, input: 'x', signal: AbortSignal.abort() });
    expect(r.stopReason).toBe('aborted');
    expect(r.steps).toBe(0);
    expect(modelo.turns).toBe(0);
  });

  it('hito 3: abortar durante la llamada al modelo devuelve aborted en vez de lanzar', async () => {
    const controlador = new AbortController();
    // Se comporta como el SDK real: la promesa se rechaza cuando la señal se aborta.
    const colgado: ChatClient = {
      chat: (req: ChatRequest) =>
        new Promise((_, rechazar) => {
          if (!req.signal) return rechazar(new Error('runAgent no le pasó `signal` a client.chat: la llamada no se puede cancelar'));
          req.signal.addEventListener('abort', () => rechazar(new DOMException('Aborted', 'AbortError')));
          setTimeout(() => controlador.abort(), 5);
        }),
    };
    const r = await runAgent({ client: colgado, input: 'x', signal: controlador.signal });
    expect(r.stopReason).toBe('aborted');
    expect(r.steps).toBe(0);
    expect(roles(r.messages)).toEqual(['user']);
  });

  it('hito 3: un error del modelo que no es una cancelación se propaga', async () => {
    const roto: ChatClient = { chat: () => Promise.reject(new Error('503 del proveedor')) };
    await expect(runAgent({ client: roto, input: 'x' })).rejects.toThrow('503 del proveedor');
  });

  it('hito 3: al abortar a mitad de turno no ejecuta las herramientas pendientes, pero las responde', async () => {
    const store = createStore();
    const controlador = new AbortController();
    const detener = defineTool({
      name: 'detener',
      description: 'Simula que el usuario cancela mientras se ejecuta esta herramienta.',
      input: z.object({}),
      execute: () => {
        controlador.abort();
        return 'ok';
      },
    });
    const modelo = new ScriptedModel([callTools(['detener'], ['cancelar_pedido', { pedido_id: '4822' }]), say('no debería llegar aquí')]);
    const r = await runAgent({ client: modelo, input: 'x', tools: [detener, ...storeTools(store)], signal: controlador.signal });
    expect(r.stopReason).toBe('aborted');
    expect(modelo.turns).toBe(1);
    expect(store.efectos).toEqual([]); // la cancelación del pedido no llegó a ejecutarse
    expect(roles(r.messages)).toEqual(['user', 'assistant', 'tool', 'tool']);
    expect(r.messages.at(-1)!.content).toBe(CANCELLED_RESULT);
  });
});

describe('hito 4: consumo y trazas', () => {
  const paso: AgentStep = {
    index: 2,
    request: { messages: [] },
    response: { role: 'assistant', content: 'Reviso los dos pedidos.', tool_calls: [toolCall('consultar_pedido', { pedido_id: '4821' }, 'call_a'), toolCall('consultar_pedido', { pedido_id: '9999' }, 'call_b')] },
    // A propósito en orden distinto al de las llamadas: el emparejamiento es por id.
    toolResults: [
      { role: 'tool', tool_call_id: 'call_b', content: 'Error al ejecutar consultar_pedido: No existe el pedido 9999.' },
      { role: 'tool', tool_call_id: 'call_a', content: '{"id":"4821","estado":"en_transito"}' },
    ],
    usage: { prompt_tokens: 812, completion_tokens: 41, total_tokens: 853 },
  };

  it('hito 4: usage suma el consumo de todos los pasos', async () => {
    const guion = new ScriptedModel([callTool('consultar_pedido', { pedido_id: '4821' }), say('Listo.')]);
    const fijo: ChatClient = {
      chat: async (req) => ({ ...(await guion.chat(req)), usage: { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110, cached_tokens: 40 } }),
    };
    const r = await runAgent({ client: fijo, input: 'x', tools: storeTools(createStore()) });
    expect(r.usage).toEqual({ prompt_tokens: 200, completion_tokens: 20, total_tokens: 220, cached_tokens: 80 });
  });

  it('hito 4: onStep recibe un paso por llamada al modelo, con sus resultados', async () => {
    const pasos: AgentStep[] = [];
    const modelo = new ScriptedModel([callTools(['consultar_pedido', { pedido_id: '4821' }], ['consultar_pedido', { pedido_id: '4822' }]), say('Listo.')]);
    const r = await runAgent({ client: modelo, input: 'x', tools: storeTools(createStore()), onStep: (p) => void pasos.push(p) });
    expect(pasos.map((p) => p.index)).toEqual([1, 2]);
    expect(pasos[0]!.response.tool_calls).toHaveLength(2);
    expect(pasos[0]!.toolResults).toHaveLength(2);
    expect(roles(pasos[0]!.request.messages)).toEqual(['user']);
    expect(pasos[1]!.response.content).toBe('Listo.');
    expect(pasos[1]!.toolResults).toEqual([]);
    expect(roles(pasos[1]!.request.messages)).toEqual(['user', 'assistant', 'tool', 'tool']);
    expect(pasos[0]!.usage.total_tokens + pasos[1]!.usage.total_tokens).toBe(r.usage.total_tokens);
  });

  it('hito 4: espera a un onStep asíncrono antes de seguir', async () => {
    const orden: string[] = [];
    const modelo = new ScriptedModel([
      () => (orden.push('modelo 1'), callTool('consultar_pedido', { pedido_id: '4821' })),
      () => (orden.push('modelo 2'), say('Listo.')),
    ]);
    await runAgent({
      client: modelo,
      input: 'x',
      tools: storeTools(createStore()),
      onStep: async (p) => {
        await new Promise((r) => setTimeout(r, 5));
        orden.push(`traza ${p.index}`);
      },
    });
    expect(orden).toEqual(['modelo 1', 'traza 1', 'modelo 2', 'traza 2']);
  });

  it('hito 4: describeStep empareja cada llamada con su resultado por tool_call_id', () => {
    expect(describeStep(paso).slice(0, 5)).toEqual([
      { actor: 'modelo', texto: 'Reviso los dos pedidos.' },
      { actor: 'llamada', texto: 'consultar_pedido({"pedido_id":"4821"})' },
      { actor: 'resultado', texto: '{"id":"4821","estado":"en_transito"}' },
      { actor: 'llamada', texto: 'consultar_pedido({"pedido_id":"9999"})' },
      { actor: 'resultado', texto: 'Error al ejecutar consultar_pedido: No existe el pedido 9999.' },
    ]);
  });

  it('hito 4: describeStep cierra con el consumo del paso', () => {
    expect(describeStep(paso).at(-1)).toEqual({ actor: 'codigo', texto: 'paso 2: 812 tokens de entrada, 41 de salida' });
  });

  it('hito 4: describeStep omite la línea del modelo cuando no hay texto', () => {
    const sinTexto: AgentStep = { ...paso, response: { ...paso.response, content: null } };
    expect(describeStep(sinTexto).map((l) => l.actor)).toEqual(['llamada', 'resultado', 'llamada', 'resultado', 'codigo']);
  });

  it('hito 4: describeStep recorta los resultados largos', () => {
    const largo: AgentStep = { ...paso, response: { role: 'assistant', content: null, tool_calls: [toolCall('ver_producto', { sku: 'X' }, 'call_x')] }, toolResults: [{ role: 'tool', tool_call_id: 'call_x', content: 'a'.repeat(500) }] };
    const [, resultado] = describeStep(largo, 50);
    expect(resultado!.texto).toBe('a'.repeat(50) + '…');
    expect(describeStep(largo)[1]!.texto).toHaveLength(201);
  });
});
