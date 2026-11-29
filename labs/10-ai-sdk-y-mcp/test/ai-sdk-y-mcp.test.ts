import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { runAgent } from '@kit/agent';
import { createStore } from '@kit/fixtures/store';
import { ScriptedModel, callTool, say, toolCall } from '@kit/scripted';
import { storeTools } from '@kit/store-tools';
import { defineTool, executeToolCall, toSchema } from '@kit/tools';
import { runWithAiSdk, toAiTools } from '../src/ai-agent';
import { CAMINOS, runScenario } from '../src/compare';
import { connectInMemory, mcpTools } from '../src/mcp-client';
import { SERVER_INFO, createStoreServer } from '../src/mcp-server';
import { SYSTEM, USO_POR_PASO, di, idDe, llama, toMockModel, type Escenario } from '../src/scenario';

const NOMBRES = ['buscar_productos', 'ver_producto', 'consultar_pedido', 'cancelar_pedido', 'crear_reembolso'];
const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Texto de los resultados de herramienta que el AI SDK le envió al modelo en una llamada. */
function resultadosEnviados(modelo: ReturnType<typeof toMockModel>, llamada: number): string[] {
  const prompt = modelo.doGenerateCalls[llamada]?.prompt ?? [];
  return prompt.flatMap((m) => (m.role === 'tool' ? m.content.map((parte) => JSON.stringify(parte)) : []));
}

const consulta: Escenario = {
  nombre: 'consulta de un pedido',
  entrada: '¿Cuándo llega el pedido 4821?',
  guion: [llama(['consultar_pedido', { pedido_id: '4821' }]), di('Tu pedido 4821 va en camino y llega el 3 de diciembre.')],
};

describe('hito 1: Mostrador con el AI SDK', () => {
  it('hito 1: toAiTools conserva nombre, descripción y esquema de cada herramienta', async () => {
    const tools = storeTools(createStore());
    expect(Object.keys(toAiTools(tools))).toEqual(NOMBRES);

    const modelo = toMockModel({ nombre: 'x', entrada: 'hola', guion: [di('Hola.')] });
    await runWithAiSdk({ model: modelo, input: 'hola', tools });
    const enviadas = modelo.doGenerateCalls[0]!.tools ?? [];
    const pedido = enviadas.find((t) => t.name === 'consultar_pedido');
    expect(pedido).toMatchObject({ type: 'function', description: expect.stringContaining('estado'), inputSchema: { type: 'object', required: ['pedido_id'] } });
  });

  it('hito 1: el loop ejecuta la herramienta y le devuelve el resultado al modelo', async () => {
    const modelo = toMockModel(consulta);
    const r = await runWithAiSdk({ model: modelo, system: SYSTEM, input: consulta.entrada, tools: storeTools(createStore()) });
    expect(r.output).toContain('3 de diciembre');
    expect(r.steps).toBe(2);
    expect(r.stopReason).toBe('done');
    expect(modelo.doGenerateCalls).toHaveLength(2);
    expect(resultadosEnviados(modelo, 1).join()).toContain('en_transito');
  });

  it('hito 1: las instrucciones viajan como mensaje de sistema y la entrada como mensaje de usuario', async () => {
    const modelo = toMockModel(consulta);
    await runWithAiSdk({ model: modelo, system: SYSTEM, input: consulta.entrada, tools: storeTools(createStore()) });
    const [sistema, usuario] = modelo.doGenerateCalls[0]!.prompt;
    expect(sistema).toMatchObject({ role: 'system', content: SYSTEM });
    expect(usuario).toMatchObject({ role: 'user', content: [{ type: 'text', text: consulta.entrada }] });
  });

  it('hito 1: stopWhen corta el loop en maxSteps', async () => {
    const modelo = toMockModel({ nombre: 'bucle', entrada: 'x', guion: [], bucle: llama(['buscar_productos', { consulta: 'café' }]) });
    const r = await runWithAiSdk({ model: modelo, input: 'x', tools: storeTools(createStore()), maxSteps: 3 });
    expect(r.stopReason).toBe('max_steps');
    expect(r.steps).toBe(3);
    expect(modelo.doGenerateCalls).toHaveLength(3);
  });

  it('hito 1: suma el uso de todos los pasos en el formato del kit', async () => {
    const r = await runWithAiSdk({ model: toMockModel(consulta), input: consulta.entrada, tools: storeTools(createStore()) });
    expect(r.usage).toEqual({
      prompt_tokens: 2 * USO_POR_PASO.entrada,
      completion_tokens: 2 * USO_POR_PASO.salida,
      total_tokens: 2 * (USO_POR_PASO.entrada + USO_POR_PASO.salida),
      cached_tokens: 0,
    });
  });

  it('hito 1: un error de la herramienta vuelve al modelo como observación, no como excepción', async () => {
    const store = createStore();
    const modelo = toMockModel({ nombre: 'x', entrada: 'x', guion: [llama(['cancelar_pedido', { pedido_id: '4821' }]), di('No se pudo cancelar.')] });
    const r = await runWithAiSdk({ model: modelo, input: 'Cancela el 4821', tools: storeTools(store) });
    expect(r.stopReason).toBe('done');
    expect(resultadosEnviados(modelo, 1).join()).toContain('ya no se puede cancelar');
    expect(store.efectos).toEqual([]);
  });

  it('hito 1: la herramienta recibe el id de la llamada como callId', async () => {
    const vistos: string[] = [];
    const eco = defineTool({ name: 'eco', description: 'Repite el texto.', input: z.object({ texto: z.string() }), execute: ({ texto }, ctx) => (vistos.push(ctx.callId), texto) });
    await runWithAiSdk({ model: toMockModel({ nombre: 'x', entrada: 'x', guion: [llama(['eco', { texto: 'hola' }]), di('hola')] }), input: 'x', tools: [eco] });
    expect(vistos).toEqual([idDe(0, 0)]);
  });
});

describe('hito 2: servidor MCP de la tienda', () => {
  it('hito 2: el servidor se identifica y anuncia las cinco herramientas con su esquema', async () => {
    const mcp = await connectInMemory(createStoreServer(createStore()));
    expect(mcp.getServerVersion()).toMatchObject(SERVER_INFO);
    const { tools } = await mcp.listTools();
    expect(tools.map((t) => t.name)).toEqual(NOMBRES);
    const pedido = tools.find((t) => t.name === 'consultar_pedido')!;
    expect(pedido.description).toContain('estado');
    expect(pedido.inputSchema).toMatchObject({ type: 'object', required: ['pedido_id'], properties: { pedido_id: { type: 'string' } } });
    await mcp.close();
  });

  it('hito 2: tools/call ejecuta contra la tienda y devuelve el resultado como texto', async () => {
    const mcp = await connectInMemory(createStoreServer(createStore()));
    const r = await mcp.callTool({ name: 'consultar_pedido', arguments: { pedido_id: '4821' } });
    expect(r.isError ?? false).toBe(false);
    const [parte] = r.content;
    expect(parte).toMatchObject({ type: 'text' });
    expect(JSON.parse((parte as { text: string }).text)).toMatchObject({ id: '4821', estado: 'en_transito', guia: 'CO-8850016' });
    await mcp.close();
  });

  it('hito 2: un error de negocio vuelve como isError con texto accionable', async () => {
    const store = createStore();
    const mcp = await connectInMemory(createStoreServer(store));
    const r = await mcp.callTool({ name: 'cancelar_pedido', arguments: { pedido_id: '4821' } });
    expect(r.isError).toBe(true);
    expect(JSON.stringify(r.content)).toMatch(/El pedido 4821 .* ya no se puede cancelar/);
    expect(store.efectos).toEqual([]);
    await mcp.close();
  });

  it('hito 2: las herramientas de riesgo se anuncian con destructiveHint y las de lectura con readOnlyHint', async () => {
    const mcp = await connectInMemory(createStoreServer(createStore()));
    const { tools } = await mcp.listTools();
    const pista = (nombre: string) => tools.find((t) => t.name === nombre)?.annotations;
    expect(pista('crear_reembolso')).toMatchObject({ destructiveHint: true, readOnlyHint: false });
    expect(pista('cancelar_pedido')).toMatchObject({ destructiveHint: true, readOnlyHint: false });
    expect(pista('buscar_productos')).toMatchObject({ destructiveHint: false, readOnlyHint: true });
    await mcp.close();
  });

  it('hito 2: los efectos ocurren en la tienda que recibió el servidor', async () => {
    const store = createStore();
    const mcp = await connectInMemory(createStoreServer(store));
    await mcp.callTool({ name: 'cancelar_pedido', arguments: { pedido_id: '4822' } });
    expect(store.efectos).toEqual([{ tipo: 'cancelacion', pedidoId: '4822' }]);
    await mcp.close();
  });
});

describe('hito 3: cliente MCP como herramientas del kit', () => {
  it('hito 3: mcpTools convierte cada herramienta remota en un Tool del kit', async () => {
    const mcp = await connectInMemory(createStoreServer(createStore()));
    const tools = await mcpTools(mcp);
    expect(tools.map((t) => t.name)).toEqual(NOMBRES);
    const buscar = tools.find((t) => t.name === 'buscar_productos')!;
    expect(buscar.description).toContain('catálogo');
    // El esquema que verá el modelo sale del JSON Schema que publicó el servidor.
    expect(toSchema(buscar).function.parameters).toMatchObject({
      type: 'object',
      required: ['consulta'],
      properties: { categoria: { enum: ['cafe', 'molinos', 'metodos', 'filtros', 'accesorios'] } },
    });
    await mcp.close();
  });

  it('hito 3: risky se reconstruye a partir de destructiveHint', async () => {
    const mcp = await connectInMemory(createStoreServer(createStore()));
    const tools = await mcpTools(mcp);
    expect(tools.filter((t) => t.risky).map((t) => t.name)).toEqual(['cancelar_pedido', 'crear_reembolso']);
    await mcp.close();
  });

  it('hito 3: los argumentos se validan antes de cruzar el transporte', async () => {
    const mcp = await connectInMemory(createStoreServer(createStore()));
    const tools = await mcpTools(mcp);
    const pedido = tools.find((t) => t.name === 'consultar_pedido')!;
    expect(pedido.input.safeParse({}).success).toBe(false);
    expect(pedido.input.safeParse({ pedido_id: '4821' }).success).toBe(true);
    expect((await executeToolCall(toolCall('consultar_pedido', {}), tools)).content).toMatch(/argumentos inválidos/);
    await mcp.close();
  });

  it('hito 3: runAgent del kit ejecuta herramientas a través de MCP', async () => {
    const store = createStore();
    const mcp = await connectInMemory(createStoreServer(store));
    const modelo = new ScriptedModel([callTool('cancelar_pedido', { pedido_id: '4822' }), say('Listo, cancelé el pedido 4822.')]);
    const r = await runAgent({ client: modelo, system: SYSTEM, input: 'Cancela el 4822', tools: await mcpTools(mcp) });
    expect(r.stopReason).toBe('done');
    expect(store.efectos).toEqual([{ tipo: 'cancelacion', pedidoId: '4822' }]);
    expect(modelo.last.messages.at(-1)).toMatchObject({ role: 'tool', content: expect.stringContaining('"estado":"cancelado"') });
    // El modelo recibió las cinco herramientas descubiertas en el servidor.
    expect(modelo.last.tools?.map((t) => t.function.name)).toEqual(NOMBRES);
    await mcp.close();
  });

  it('hito 3: un isError del servidor llega al modelo como observación de error', async () => {
    const store = createStore();
    const mcp = await connectInMemory(createStoreServer(store));
    const modelo = new ScriptedModel([callTool('cancelar_pedido', { pedido_id: '4821' }), say('No fue posible.')]);
    const r = await runAgent({ client: modelo, input: 'Cancela el 4821', tools: await mcpTools(mcp) });
    expect(r.stopReason).toBe('done');
    expect(modelo.last.messages.at(-1)!.content).toMatch(/^Error.*ya no se puede cancelar/);
    expect(store.efectos).toEqual([]);
    await mcp.close();
  });
});

const ESCENARIOS: Escenario[] = [
  consulta,
  {
    nombre: 'cancelación rechazada y reembolso',
    entrada: 'Cancela el 4821 y, si no se puede, devuélveme 28.000 del pedido 4819 por los filtros rotos.',
    guion: [
      llama(['cancelar_pedido', { pedido_id: '4821' }]),
      llama(['crear_reembolso', { pedido_id: '4819', monto: 28_000, motivo: 'filtros rotos' }]),
      di('El 4821 ya va en camino y no se puede cancelar. Te reembolsé 28.000 del pedido 4819.'),
    ],
  },
  {
    nombre: 'dos herramientas en un turno',
    entrada: 'Revisa el 4822 y cancélalo.',
    guion: [llama(['consultar_pedido', { pedido_id: '4822' }], ['cancelar_pedido', { pedido_id: '4822' }]), di('Cancelé el pedido 4822.')],
  },
  {
    nombre: 'argumentos inválidos',
    entrada: 'Cancela el 4823.',
    guion: [llama(['cancelar_pedido', {}]), llama(['anular_pedido', { pedido_id: '4823' }]), llama(['cancelar_pedido', { pedido_id: '4823' }]), di('Cancelé el pedido 4823.')],
  },
  {
    nombre: 'modelo que no para',
    entrada: 'Cancela el 4823 y busca café.',
    guion: [llama(['cancelar_pedido', { pedido_id: '4823' }])],
    bucle: llama(['buscar_productos', { consulta: 'café' }]),
    maxSteps: 4,
  },
];

describe('hito 4: el mismo guion por tres caminos', () => {
  it.each(ESCENARIOS)('hito 4: «$nombre» deja el mismo estado final por los tres caminos', async (escenario) => {
    const [kit, aiSdk, mcp] = await Promise.all(CAMINOS.map((camino) => runScenario(escenario, camino)));
    expect(aiSdk).toEqual(kit);
    expect(mcp).toEqual(kit);
  });

  it('hito 4: el estado final refleja lo que pasó en la tienda', async () => {
    const rechazo = await runScenario(ESCENARIOS[1]!, 'kit');
    expect(rechazo).toMatchObject({ steps: 3, stopReason: 'done', efectos: [{ tipo: 'reembolso', pedidoId: '4819', monto: 28_000 }] });
    expect(rechazo.pedidos['4821']).toBe('en_transito');

    const bucle = await runScenario(ESCENARIOS[4]!, 'ai-sdk');
    expect(bucle).toMatchObject({ output: '', steps: 4, stopReason: 'max_steps', efectos: [{ tipo: 'cancelacion', pedidoId: '4823' }] });
    expect(bucle.pedidos['4823']).toBe('cancelado');
  });

  it('hito 4: cada ejecución parte de una tienda nueva', async () => {
    const primera = await runScenario(ESCENARIOS[2]!, 'mcp');
    const segunda = await runScenario(ESCENARIOS[2]!, 'mcp');
    expect(segunda).toEqual(primera);
    expect(segunda.efectos).toHaveLength(1);
  });

  it('hito 4: el AI SDK ejecuta en orden las herramientas de un mismo turno', async () => {
    const bitacora: string[] = [];
    const lenta = defineTool({ name: 'lenta', description: 'Tarda 20 ms.', input: z.object({}), execute: async () => (bitacora.push('lenta:inicio'), await pausa(20), bitacora.push('lenta:fin'), 'ok') });
    const rapida = defineTool({ name: 'rapida', description: 'Responde de inmediato.', input: z.object({}), execute: () => (bitacora.push('rapida:inicio'), bitacora.push('rapida:fin'), 'ok') });
    const escenario: Escenario = { nombre: 'orden', entrada: 'x', guion: [llama(['lenta'], ['rapida']), di('fin')] };
    await runWithAiSdk({ model: toMockModel(escenario), input: 'x', tools: [lenta, rapida] });
    expect(bitacora).toEqual(['lenta:inicio', 'lenta:fin', 'rapida:inicio', 'rapida:fin']);
  });

  it('hito 4: la observación es una foto del momento de la llamada', async () => {
    const modelo = toMockModel(ESCENARIOS[2]!);
    await runWithAiSdk({ model: modelo, input: 'x', tools: storeTools(createStore()) });
    const [consultado, cancelado] = resultadosEnviados(modelo, 1);
    // `consultar_pedido` corrió antes que `cancelar_pedido`: el modelo debe ver el estado de ese instante.
    expect(consultado).toContain('"estado":"preparando"');
    expect(cancelado).toContain('"estado":"cancelado"');
  });
});
