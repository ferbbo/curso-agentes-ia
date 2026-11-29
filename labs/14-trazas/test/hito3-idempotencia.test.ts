import { describe, expect, it } from 'vitest';
import { runAgent } from '@kit/agent';
import { ScriptedModel, callTool, say, toolCall } from '@kit/scripted';
import { executeToolCall } from '@kit/tools';
import { createStore } from '@kit/fixtures/store';
import { storeTools } from '@kit/store-tools';
import { signature } from '../src/canonical';
import { protect } from '../src/idempotency';
import { MemoryIdempotencyStore } from '../src/stores';

const REEMBOLSO = { pedido_id: '4816', monto: 50_000, motivo: 'molino defectuoso' };

function montar(scope = 'msg_1') {
  const store = createStore();
  const claves = new MemoryIdempotencyStore();
  const tools = protect(storeTools(store), claves, scope);
  return { store, claves, tools };
}

describe('hito 3: idempotencia', () => {
  it('hito 3: la misma operación pedida dos veces produce un solo efecto y la misma respuesta', async () => {
    const { store, tools } = montar();
    const a = await executeToolCall(toolCall('crear_reembolso', REEMBOLSO, 'call_1'), tools);
    // Otro id de llamada y otro orden de claves: sigue siendo la misma operación.
    const b = await executeToolCall(toolCall('crear_reembolso', { motivo: REEMBOLSO.motivo, monto: 50_000, pedido_id: '4816' }, 'call_2'), tools);

    expect(store.efectos).toEqual([{ tipo: 'reembolso', pedidoId: '4816', monto: 50_000 }]);
    expect(a.content).toContain('rb_001');
    expect(JSON.parse(b.content)).toEqual(JSON.parse(a.content));
  });

  it('hito 3: otros argumentos u otro scope son otra operación', async () => {
    const store = createStore();
    const claves = new MemoryIdempotencyStore();
    const deMensaje = (scope: string) => protect(storeTools(store), claves, scope);

    await executeToolCall(toolCall('crear_reembolso', REEMBOLSO), deMensaje('msg_1'));
    await executeToolCall(toolCall('crear_reembolso', { ...REEMBOLSO, monto: 20_000 }), deMensaje('msg_1'));
    await executeToolCall(toolCall('crear_reembolso', REEMBOLSO), deMensaje('msg_2'));

    expect(store.efectos.map((e) => e.monto)).toEqual([50_000, 20_000, 50_000]);
  });

  it('hito 3: solo se envuelven las herramientas de riesgo', async () => {
    const { claves, tools } = montar();
    await executeToolCall(toolCall('consultar_pedido', { pedido_id: '4821' }), tools);
    await executeToolCall(toolCall('buscar_productos', { consulta: 'filtros' }), tools);
    expect(claves.records.size).toBe(0);

    await executeToolCall(toolCall('cancelar_pedido', { pedido_id: '4822' }), tools);
    expect(claves.records.size).toBe(1);
    expect(tools.map((t) => t.name)).toEqual(storeTools(createStore()).map((t) => t.name));
  });

  it('hito 3: un fallo sin efecto libera la clave y permite reintentar', async () => {
    const { store, claves, tools } = montar();
    const a = await executeToolCall(toolCall('cancelar_pedido', { pedido_id: '4821' }), tools);
    expect(a.content).toMatch(/ya no se puede cancelar/);
    expect(claves.records.size).toBe(0);

    const b = await executeToolCall(toolCall('cancelar_pedido', { pedido_id: '4821' }), tools);
    expect(b.content).toMatch(/ya no se puede cancelar/);
    expect(store.efectos).toEqual([]);
  });

  it('hito 3: una operación que quedó en curso no se repite: se informa para escalar', async () => {
    const { store, claves, tools } = montar();
    // Un proceso anterior reservó la clave y murió antes de anotar el resultado.
    await claves.claim(`msg_1:${signature('crear_reembolso', REEMBOLSO)}`);

    const r = await executeToolCall(toolCall('crear_reembolso', REEMBOLSO), tools);
    expect(r.content).toMatch(/en curso/);
    expect(r.content).toMatch(/persona/);
    expect(store.efectos).toEqual([]);
  });

  it('hito 3: si falla guardar el resultado, el efecto no se repite en el reintento', async () => {
    const store = createStore();
    const claves = new MemoryIdempotencyStore();
    let caidas = 1;
    const original = claves.complete.bind(claves);
    claves.complete = async (key, result) => {
      if (caidas-- > 0) throw new Error('base de datos no disponible');
      return original(key, result);
    };
    const tools = protect(storeTools(store), claves, 'msg_1');

    const a = await executeToolCall(toolCall('crear_reembolso', REEMBOLSO), tools);
    expect(a.content).toMatch(/base de datos no disponible/);
    const b = await executeToolCall(toolCall('crear_reembolso', REEMBOLSO), tools);
    expect(b.content).toMatch(/en curso/);
    expect(store.efectos).toHaveLength(1);
  });

  it('hito 3: un modelo que repite la llamada dentro del loop no duplica el reembolso', async () => {
    const { store, tools } = montar();
    const modelo = new ScriptedModel([callTool('crear_reembolso', REEMBOLSO), callTool('crear_reembolso', REEMBOLSO), say('Reembolso creado.')]);
    const r = await runAgent({ client: modelo, input: 'Devuélveme 50.000 del pedido 4816, el molino llegó defectuoso', tools });

    expect(r.stopReason).toBe('done');
    expect(store.efectos).toHaveLength(1);
    expect(store.reembolsos).toHaveLength(1);
    const respuestas = r.messages.filter((m) => m.role === 'tool').map((m) => m.content);
    expect(respuestas[1]).toBe(respuestas[0]);
  });
});
