import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { runAgent } from './agent';
import { ScriptedModel, ScriptExhaustedError, callTool, say, toolCall } from './scripted';
import { defineTool, executeToolCall, toSchema } from './tools';
import { createStore } from './fixtures/store';
import { storeTools } from './store-tools';
import { cargarPoliticas } from './fixtures/politicas';

describe('kit', () => {
  it('ScriptedModel responde en orden y registra las peticiones', async () => {
    const modelo = new ScriptedModel([say('uno'), say('dos')]);
    expect((await modelo.chat({ messages: [{ role: 'user', content: 'a' }] })).message.content).toBe('uno');
    expect((await modelo.chat({ messages: [{ role: 'user', content: 'b' }] })).message.content).toBe('dos');
    expect(modelo.turns).toBe(2);
    await expect(modelo.chat({ messages: [] })).rejects.toBeInstanceOf(ScriptExhaustedError);
  });

  it('toSchema genera JSON Schema sin $schema', () => {
    const t = defineTool({ name: 'eco', description: 'd', input: z.object({ texto: z.string() }), execute: ({ texto }) => texto });
    const s = toSchema(t);
    expect(s.function.parameters).toMatchObject({ type: 'object', required: ['texto'] });
    expect(s.function.parameters).not.toHaveProperty('$schema');
  });

  it('executeToolCall devuelve errores accionables en vez de lanzar', async () => {
    const tools = storeTools(createStore());
    expect((await executeToolCall(toolCall('no_existe'), tools)).content).toMatch(/no existe/);
    expect((await executeToolCall(toolCall('consultar_pedido', '{mal'), tools)).content).toMatch(/JSON válido/);
    expect((await executeToolCall(toolCall('consultar_pedido', {}), tools)).content).toMatch(/inválidos/);
    expect((await executeToolCall(toolCall('consultar_pedido', { pedido_id: '9999' }), tools)).content).toMatch(/No existe el pedido/);
  });

  it('runAgent ejecuta herramientas y termina cuando el modelo responde sin tool_calls', async () => {
    const store = createStore();
    const modelo = new ScriptedModel([callTool('consultar_pedido', { pedido_id: '4821' }), say('Llega el 3 de diciembre.')]);
    const r = await runAgent({ client: modelo, input: '¿Cuándo llega el 4821?', tools: storeTools(store) });
    expect(r.stopReason).toBe('done');
    expect(r.steps).toBe(2);
    expect(r.output).toContain('3 de diciembre');
    expect(modelo.calls[1]!.messages.at(-1)).toMatchObject({ role: 'tool' });
    expect(modelo.calls[1]!.messages.at(-1)!.content).toContain('en_transito');
  });

  it('runAgent respeta maxSteps', async () => {
    const modelo = new ScriptedModel([], { fallback: () => callTool('buscar_productos', { consulta: 'café' }) });
    const r = await runAgent({ client: modelo, input: 'x', tools: storeTools(createStore()), maxSteps: 3 });
    expect(r.stopReason).toBe('max_steps');
    expect(modelo.turns).toBe(3);
  });

  it('la tienda aplica reglas de negocio y registra efectos', () => {
    const store = createStore();
    expect(() => store.cancelOrder('4821')).toThrow(/ya no se puede cancelar/);
    store.cancelOrder('4822');
    store.createRefund('4816', 50_000, 'producto defectuoso');
    expect(store.efectos).toEqual([
      { tipo: 'cancelacion', pedidoId: '4822' },
      { tipo: 'reembolso', pedidoId: '4816', monto: 50_000 },
    ]);
    expect(createStore().efectos).toEqual([]);
    expect(store.searchProducts('filtros v60')[0]!.sku).toBe('FIL-V60-100');
  });

  it('carga las políticas como documentos', () => {
    const docs = cargarPoliticas();
    expect(docs.map((d) => d.id)).toEqual(['devoluciones', 'envios', 'garantia', 'pagos', 'preparacion']);
  });
});
