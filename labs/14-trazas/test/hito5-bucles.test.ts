import { describe, expect, it } from 'vitest';
import { ScriptedModel, callTool, say } from '@kit/scripted';
import { createStore } from '@kit/fixtures/store';
import { storeTools } from '@kit/store-tools';
import type { Message } from '@kit/types';
import { findLoop, runDurable } from '../src/durable';
import { MemoryCheckpointStore } from '../src/stores';

const usuario: Message = { role: 'user', content: '¿Hay descafeinado?' };

describe('hito 5: detección de bucles', () => {
  it('hito 5: findLoop detecta la misma herramienta con los mismos argumentos repetida N veces', () => {
    const buscar = (consulta: string) => callTool('buscar_productos', { consulta });
    expect(findLoop([usuario, buscar('descafeinado'), buscar('descafeinado')], 3)).toBeUndefined();
    expect(findLoop([usuario, buscar('descafeinado'), buscar('descafeinado'), buscar('descafeinado')], 3)).toBe('buscar_productos({"consulta":"descafeinado"})');
    // Reformular la búsqueda no es un bucle.
    expect(findLoop([usuario, buscar('descafeinado'), buscar('cafe sin cafeina'), buscar('decaf')], 3)).toBeUndefined();
  });

  it('hito 5: el orden de las claves y las llamadas intercaladas no esconden el bucle', () => {
    const a = callTool('buscar_productos', { consulta: 'filtros', categoria: 'filtros' });
    const b = callTool('buscar_productos', { categoria: 'filtros', consulta: 'filtros' });
    const otra = callTool('consultar_pedido', { pedido_id: '4821' });
    expect(findLoop([usuario, a, otra, b, otra, a], 3)).toBe('buscar_productos({"categoria":"filtros","consulta":"filtros"})');
  });

  it('hito 5: argumentos mal formados también cuentan', () => {
    const rota = callTool('buscar_productos', '{consulta:');
    expect(findLoop([usuario, rota, rota], 2)).toBe('buscar_productos({consulta:)');
  });

  it('hito 5: la ejecución se detiene con stopReason loop sin ejecutar la llamada repetida', async () => {
    const store = createStore();
    const modelo = new ScriptedModel([], { fallback: () => callTool('buscar_productos', { consulta: 'descafeinado' }) });
    const r = await runDurable({ runId: 'run_b1', client: modelo, checkpoints: new MemoryCheckpointStore(), input: usuario.content, tools: storeTools(store), maxRepeats: 3, maxSteps: 10 });

    expect(r.stopReason).toBe('loop');
    expect(r.loop).toBe('buscar_productos({"consulta":"descafeinado"})');
    expect(modelo.turns).toBe(3);
    expect(r.messages.filter((m) => m.role === 'tool')).toHaveLength(2);
  });

  it('hito 5: una ejecución normal con llamadas distintas termina en done', async () => {
    const modelo = new ScriptedModel([
      callTool('buscar_productos', { consulta: 'descafeinado' }),
      callTool('ver_producto', { sku: 'CAF-DES-340' }),
      callTool('buscar_productos', { consulta: 'cafe suave' }),
      say('El descafeinado está agotado. Te recomiendo el Huila lavado.'),
    ]);
    const r = await runDurable({ runId: 'run_b2', client: modelo, checkpoints: new MemoryCheckpointStore(), input: usuario.content, tools: storeTools(createStore()), maxRepeats: 3 });

    expect(r.stopReason).toBe('done');
    expect(r.loop).toBeUndefined();
    expect(r.steps).toBe(4);
  });

  it('hito 5: sin bucle, el tope de pasos sigue cortando', async () => {
    let n = 0;
    const modelo = new ScriptedModel([], { fallback: () => callTool('buscar_productos', { consulta: `intento ${++n}` }) });
    const r = await runDurable({ runId: 'run_b3', client: modelo, checkpoints: new MemoryCheckpointStore(), input: usuario.content, tools: storeTools(createStore()), maxSteps: 4 });

    expect(r.stopReason).toBe('max_steps');
    expect(modelo.turns).toBe(4);
  });
});
