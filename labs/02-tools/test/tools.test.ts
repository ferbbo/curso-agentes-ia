import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ScriptedModel, callTool, callTools, say, toolCall } from '@kit/scripted';
import { defineTool, type Tool } from '@kit/tools';
import { storeTools } from '@kit/store-tools';
import { createStore } from '@kit/fixtures/store';
import type { AssistantMessage, ChatRequest } from '@kit/types';
import { IntentSchema, executeToolCall, extractIntent, orderTool, roundTrip, searchProductsTool, toJsonSchema, toToolSchema } from '../src/index';

/** Ejecuta una herramienta como lo haría `executeToolCall`: valida los argumentos y llama a `execute`. */
const run = (tool: Tool<any>, args: unknown) => tool.execute(tool.input.parse(args), { callId: 'call_prueba' });

describe('hito 1: dos herramientas con contrato', () => {
  // Las herramientas se crean dentro de cada prueba para que un TODO pendiente falle la prueba y no el archivo entero.
  const crear = () => {
    const store = createStore();
    return { buscar: searchProductsTool(store), pedido: orderTool(store) };
  };

  it('hito 1: las herramientas se llaman buscar_productos y consultar_pedido y tienen una descripción de verdad', () => {
    const { buscar, pedido } = crear();
    expect(buscar.name).toBe('buscar_productos');
    expect(pedido.name).toBe('consultar_pedido');
    for (const t of [buscar, pedido]) expect(t.description.length).toBeGreaterThanOrEqual(60);
  });

  it('hito 1: toToolSchema genera lo que ve el modelo a partir del esquema Zod', () => {
    const { buscar, pedido } = crear();
    const s = toToolSchema(buscar);
    expect(s.type).toBe('function');
    expect(s.function.name).toBe('buscar_productos');
    expect(s.function.description).toBe(buscar.description);
    expect(s.function.parameters).toMatchObject({ type: 'object', required: ['consulta'] });
    expect(Object.keys(s.function.parameters.properties as object).sort()).toEqual(['categoria', 'consulta', 'precio_max']);
    expect(toToolSchema(pedido).function.parameters).toMatchObject({ type: 'object', required: ['pedido_id'] });
    expect(toJsonSchema(buscar.input)).not.toHaveProperty('$schema');
  });

  it('hito 1: cada argumento lleva su descripción', () => {
    const { buscar, pedido } = crear();
    const props = (t: Tool<any>) => toToolSchema(t).function.parameters.properties as Record<string, { description?: string }>;
    for (const campo of ['consulta', 'categoria', 'precio_max']) expect(props(buscar)[campo]?.description, campo).toBeTruthy();
    expect(props(pedido).pedido_id?.description).toBeTruthy();
  });

  it('hito 1: los esquemas rechazan argumentos fuera de contrato', () => {
    const { buscar, pedido } = crear();
    expect(buscar.input.safeParse({ consulta: 'filtros' }).success).toBe(true);
    expect(buscar.input.safeParse({ consulta: 'filtros', categoria: 'filtros', precio_max: 30000 }).success).toBe(true);
    expect(buscar.input.safeParse({}).success).toBe(false);
    expect(buscar.input.safeParse({ consulta: 'filtros', categoria: 'televisores' }).success).toBe(false);
    expect(buscar.input.safeParse({ consulta: 'filtros', precio_max: -1 }).success).toBe(false);
    expect(buscar.input.safeParse({ consulta: 'filtros', precio_max: 'barato' }).success).toBe(false);
    expect(pedido.input.safeParse({ pedido_id: '4821' }).success).toBe(true);
    expect(pedido.input.safeParse({ pedido_id: 4821 }).success).toBe(false);
    expect(pedido.input.safeParse({}).success).toBe(false);
  });

  it('hito 1: buscar_productos devuelve pocos resultados y solo sku, nombre, precio y stock', async () => {
    const { buscar, pedido } = crear();
    const filtros = (await run(buscar, { consulta: 'filtros v60' })) as Array<Record<string, unknown>>;
    expect(filtros[0]).toEqual({ sku: 'FIL-V60-100', nombre: 'Filtros cónicos 02 x 100', precio: 28000, stock: 44 });
    const cafes = (await run(buscar, { consulta: 'café' })) as unknown[];
    expect(cafes.length).toBeGreaterThan(1);
    expect(cafes.length).toBeLessThanOrEqual(5);
  });

  it('hito 1: buscar_productos aplica categoria y precio_max', async () => {
    const { buscar, pedido } = crear();
    const baratos = (await run(buscar, { consulta: 'filtros', precio_max: 25000 })) as Array<{ sku: string; precio: number }>;
    expect(baratos.map((p) => p.sku)).toEqual(['FIL-AER-350']);
    const molinos = (await run(buscar, { consulta: 'espresso', categoria: 'molinos' })) as Array<{ sku: string }>;
    expect(molinos.map((p) => p.sku)).toEqual(['MOL-ELE-02']);
  });

  it('hito 1: sin resultados, buscar_productos lo dice y sugiere qué cambiar', async () => {
    const { buscar, pedido } = crear();
    const nada = await run(buscar, { consulta: 'televisor' });
    expect(typeof nada).toBe('string');
    expect(nada).toMatch(/sin resultados/i);
    expect((nada as string).length).toBeGreaterThan(30);
  });

  it('hito 1: consultar_pedido resume el pedido con nombres de producto', async () => {
    const { buscar, pedido } = crear();
    const texto = JSON.stringify(await run(pedido, { pedido_id: '4821' }));
    for (const dato of ['en_transito', '2026-12-03', 'Coordinadora', 'CO-8850016', '112000', 'Café Huila lavado 340 g', 'Filtros cónicos 02 x 100']) {
      expect(texto, dato).toContain(dato);
    }
    // Un pedido que no existe es un error de la tienda: la herramienta lo deja salir (lance o rechace).
    await expect((async () => run(pedido, { pedido_id: '9999' }))()).rejects.toThrow(/No existe el pedido 9999/);
  });
});

describe('hito 2: executeToolCall', () => {
  // Herramientas propias de la prueba: este hito no depende de las que escribiste en el hito 1.
  const tools = (): Tool<any>[] => {
    const store = createStore();
    return [
      defineTool({ name: 'consultar_pedido', description: 'Estado de un pedido', input: z.object({ pedido_id: z.string() }), execute: ({ pedido_id }) => store.getOrder(pedido_id) }),
      defineTool({ name: 'saludar', description: 'Saluda', input: z.object({ nombre: z.string(), veces: z.number().int().optional() }), execute: ({ nombre }) => `Hola, ${nombre}.` }),
      defineTool({ name: 'registrar', description: 'No devuelve nada', input: z.object({}), execute: () => undefined }),
    ];
  };

  it('hito 2: ejecuta la herramienta y responde con un mensaje tool emparejado por tool_call_id', async () => {
    const m = await executeToolCall(toolCall('consultar_pedido', { pedido_id: '4821' }, 'call_abc'), tools());
    expect(m.role).toBe('tool');
    expect(m.tool_call_id).toBe('call_abc');
    expect(JSON.parse(m.content)).toMatchObject({ id: '4821', estado: 'en_transito' });
  });

  it('hito 2: el resultado viaja como texto: tal cual si ya es texto, en JSON si no', async () => {
    expect((await executeToolCall(toolCall('saludar', { nombre: 'Laura' }), tools())).content).toBe('Hola, Laura.');
    expect(typeof (await executeToolCall(toolCall('registrar', {}), tools())).content).toBe('string');
  });

  it('hito 2: una herramienta que no existe vuelve como error con la lista de las disponibles', async () => {
    const m = await executeToolCall(toolCall('borrar_pedido', { pedido_id: '4821' }, 'call_x'), tools());
    expect(m).toMatchObject({ role: 'tool', tool_call_id: 'call_x' });
    expect(m.content).toMatch(/^Error/);
    expect(m.content).toContain('borrar_pedido');
    for (const nombre of ['consultar_pedido', 'saludar', 'registrar']) expect(m.content).toContain(nombre);
  });

  it('hito 2: argumentos que no son JSON vuelven como error, sin lanzar', async () => {
    const m = await executeToolCall(toolCall('consultar_pedido', "{'pedido_id': '4821'}", 'call_y'), tools());
    expect(m).toMatchObject({ role: 'tool', tool_call_id: 'call_y' });
    expect(m.content).toMatch(/^Error/);
    expect(m.content).toMatch(/JSON/);
  });

  it('hito 2: argumentos que no cumplen el esquema vuelven con el campo que falla', async () => {
    const falta = await executeToolCall(toolCall('consultar_pedido', {}), tools());
    expect(falta.content).toMatch(/^Error/);
    expect(falta.content).toContain('pedido_id');
    const tipo = await executeToolCall(toolCall('saludar', { nombre: 'Laura', veces: 'muchas' }), tools());
    expect(tipo.content).toMatch(/^Error/);
    expect(tipo.content).toContain('veces');
    expect(tipo.content).not.toContain('Hola');
  });

  it('hito 2: una excepción de la herramienta vuelve como error con su mensaje', async () => {
    const m = await executeToolCall(toolCall('consultar_pedido', { pedido_id: '9999' }, 'call_z'), tools());
    expect(m).toMatchObject({ role: 'tool', tool_call_id: 'call_z' });
    expect(m.content).toMatch(/^Error/);
    expect(m.content).toContain('No existe el pedido 9999');
  });
});

describe('hito 3: ida y vuelta sin loop', () => {
  // Herramientas del kit: este hito prueba el viaje, no tus definiciones.
  const tools = () => storeTools(createStore());

  it('hito 3: si el modelo no pide herramientas, responde con una sola llamada', async () => {
    const modelo = new ScriptedModel([say('Hola, ¿en qué te ayudo?')]);
    const r = await roundTrip({ client: modelo, tools: tools(), input: 'Hola' });
    expect(modelo.turns).toBe(1);
    expect(r.output).toBe('Hola, ¿en qué te ayudo?');
    expect(r.pending).toEqual([]);
    expect(r.messages.map((m) => m.role)).toEqual(['user', 'assistant']);
  });

  it('hito 3: la primera petición lleva system, user y los esquemas de las herramientas', async () => {
    const modelo = new ScriptedModel([say('ok')]);
    const disponibles = tools();
    await roundTrip({ client: modelo, tools: disponibles, system: 'Eres Mostrador.', input: '¿Hay filtros?', model: 'openai/gpt-oss-20b' });
    expect(modelo.last.model).toBe('openai/gpt-oss-20b');
    expect(modelo.last.messages).toEqual([
      { role: 'system', content: 'Eres Mostrador.' },
      { role: 'user', content: '¿Hay filtros?' },
    ]);
    expect(modelo.last.tools).toEqual(disponibles.map(toToolSchema));
  });

  it('hito 3: la segunda petición lleva el mensaje del modelo con su tool_call y después el resultado', async () => {
    const modelo = new ScriptedModel([callTool('consultar_pedido', { pedido_id: '4821' }, 'call_1'), say('Llega el 3 de diciembre.')]);
    const r = await roundTrip({ client: modelo, tools: tools(), input: '¿Cuándo llega el 4821?' });
    expect(modelo.turns).toBe(2);
    const enviados = modelo.calls[1]!.messages;
    expect(enviados.map((m) => m.role)).toEqual(['user', 'assistant', 'tool']);
    expect((enviados[1] as AssistantMessage).tool_calls?.[0]?.id).toBe('call_1');
    expect(enviados[2]).toMatchObject({ role: 'tool', tool_call_id: 'call_1' });
    expect(enviados[2]!.content).toContain('en_transito');
    expect(modelo.calls[1]!.tools).toEqual(modelo.calls[0]!.tools);
    expect(r.output).toBe('Llega el 3 de diciembre.');
    expect(r.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'assistant']);
    expect(r.pending).toEqual([]);
  });

  it('hito 3: responde todos los tool_calls de un turno, en el mismo orden', async () => {
    const pide = callTools(['consultar_pedido', { pedido_id: '4821' }], ['buscar_productos', { consulta: 'filtros v60' }]);
    const modelo = new ScriptedModel([pide, say('Listo.')]);
    await roundTrip({ client: modelo, tools: tools(), input: '¿Cuándo llega el 4821 y hay filtros V60?' });
    const resultados = modelo.calls[1]!.messages.filter((m) => m.role === 'tool');
    expect(resultados.map((m) => m.tool_call_id)).toEqual(pide.tool_calls!.map((c) => c.id));
    expect(resultados[0]!.content).toContain('en_transito');
    expect(resultados[1]!.content).toContain('FIL-V60-100');
  });

  it('hito 3: el error de una herramienta también viaja al modelo', async () => {
    const segunda = (req: ChatRequest) => say(String(req.messages.at(-1)!.content).includes('No existe el pedido 9999') ? 'No encuentro el pedido 9999.' : 'Tu pedido va en camino.');
    const modelo = new ScriptedModel([callTool('consultar_pedido', { pedido_id: '9999' }), segunda]);
    const r = await roundTrip({ client: modelo, tools: tools(), input: '¿Y mi pedido 9999?' });
    expect(r.output).toBe('No encuentro el pedido 9999.');
  });

  it('hito 3: no hay loop: lo que el modelo pida en la segunda respuesta queda pendiente', async () => {
    const store = createStore();
    const modelo = new ScriptedModel([callTool('consultar_pedido', { pedido_id: '4822' }), callTool('cancelar_pedido', { pedido_id: '4822' }, 'call_2')]);
    const r = await roundTrip({ client: modelo, tools: storeTools(store), input: 'Cancela mi pedido 4822' });
    expect(modelo.turns).toBe(2);
    expect(r.output).toBe('');
    expect(r.pending.map((c) => c.id)).toEqual(['call_2']);
    expect(store.efectos).toEqual([]);
  });

  it('hito 3: usage suma las llamadas que se hicieron', async () => {
    const modelo = new ScriptedModel([callTool('consultar_pedido', { pedido_id: '4821' }), say('Llega el 3 de diciembre.')]);
    const dos = await roundTrip({ client: modelo, tools: tools(), input: '¿Cuándo llega el 4821?' });
    const una = await roundTrip({ client: new ScriptedModel([say('Hola.')]), tools: tools(), input: 'Hola' });
    expect(dos.usage.total_tokens).toBeGreaterThan(una.usage.total_tokens);
    expect(dos.usage.total_tokens).toBe(dos.usage.prompt_tokens + dos.usage.completion_tokens);
  });
});

describe('hito 4: extractIntent', () => {
  const valido = { intencion: 'estado_pedido', pedido_id: '4821', consulta: null };

  it('hito 4: pide json_schema estricto generado desde IntentSchema, sin tools', async () => {
    const modelo = new ScriptedModel([say(JSON.stringify(valido))]);
    await extractIntent(modelo, '¿Dónde va mi pedido 4821?', { model: 'openai/gpt-oss-20b' });
    expect(modelo.last.model).toBe('openai/gpt-oss-20b');
    expect(modelo.last.tools).toBeUndefined();
    expect(modelo.last.messages.map((m) => m.role)).toEqual(['system', 'user']);
    expect(modelo.last.messages[1]!.content).toBe('¿Dónde va mi pedido 4821?');
    const rf = modelo.last.response_format;
    if (rf?.type !== 'json_schema') throw new Error('response_format debe ser de tipo json_schema');
    expect(rf.json_schema.strict).toBe(true);
    expect(rf.json_schema.name).toMatch(/^[a-zA-Z0-9_-]+$/);
    expect(rf.json_schema.schema).toEqual(toJsonSchema(IntentSchema));
    expect(rf.json_schema.schema).toMatchObject({ type: 'object', required: ['intencion', 'pedido_id', 'consulta'], additionalProperties: false });
  });

  it('hito 4: devuelve la intención validada al primer intento', async () => {
    const modelo = new ScriptedModel([say(JSON.stringify(valido))]);
    const r = await extractIntent(modelo, '¿Dónde va mi pedido 4821?');
    expect(r.intent).toEqual(valido);
    expect(r.attempts).toBe(1);
    expect(modelo.turns).toBe(1);
  });

  it('hito 4: si la respuesta no es JSON, pide una corrección mostrando qué devolvió y por qué falla', async () => {
    const mala = 'Claro: el cliente pregunta por su pedido 4821.';
    const modelo = new ScriptedModel([say(mala), say(JSON.stringify(valido))]);
    const r = await extractIntent(modelo, '¿Dónde va mi pedido 4821?');
    expect(r.attempts).toBe(2);
    expect(r.intent).toEqual(valido);
    const [primera, segunda] = modelo.calls as [ChatRequest, ChatRequest];
    expect(segunda.messages.slice(0, 2)).toEqual(primera.messages);
    expect(segunda.messages.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user']);
    expect(segunda.messages[2]!.content).toBe(mala);
    expect(segunda.messages[3]!.content).toMatch(/JSON/);
    expect(segunda.response_format).toEqual(primera.response_format);
  });

  it('hito 4: si el JSON no cumple el esquema, la corrección nombra el campo que falla', async () => {
    const fueraDeContrato = JSON.stringify({ intencion: 'rastrear', pedido_id: 4821, consulta: null });
    const modelo = new ScriptedModel([say(fueraDeContrato), say(JSON.stringify(valido))]);
    const r = await extractIntent(modelo, '¿Dónde va mi pedido 4821?');
    expect(r.attempts).toBe(2);
    const correccion = String(modelo.calls[1]!.messages.at(-1)!.content);
    expect(correccion).toContain('intencion');
    expect(correccion).toContain('pedido_id');
  });

  it('hito 4: un solo reintento: si la segunda respuesta tampoco sirve, lanza', async () => {
    const modelo = new ScriptedModel([], { fallback: say('{"intencion": "rastrear"}') });
    await expect(extractIntent(modelo, '¿Dónde va mi pedido 4821?')).rejects.toThrow(/intencion/);
    expect(modelo.turns).toBe(2);
  });

  it('hito 4: usage suma los intentos', async () => {
    const uno = await extractIntent(new ScriptedModel([say(JSON.stringify(valido))]), 'hola');
    const dos = await extractIntent(new ScriptedModel([say('nada'), say(JSON.stringify(valido))]), 'hola');
    expect(uno.usage.total_tokens).toBeGreaterThan(0);
    expect(dos.usage.total_tokens).toBeGreaterThan(uno.usage.total_tokens);
  });
});
