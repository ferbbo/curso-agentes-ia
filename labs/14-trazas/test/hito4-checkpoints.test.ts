import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ScriptedModel, callTool, callTools, say } from '@kit/scripted';
import { defineTool } from '@kit/tools';
import { createStore } from '@kit/fixtures/store';
import { storeTools } from '@kit/store-tools';
import { pendingCalls, runDurable } from '../src/durable';
import { protect } from '../src/idempotency';
import { MemoryCheckpointStore, MemoryIdempotencyStore } from '../src/stores';
import { crashOnSave } from './helpers';

const REEMBOLSO = { pedido_id: '4816', monto: 50_000, motivo: 'molino defectuoso' };
const PEDIDO = 'Devuélveme 50.000 del pedido 4816, el molino llegó defectuoso';

describe('hito 4: checkpoints y reanudación', () => {
  it('hito 4: pendingCalls devuelve solo las llamadas sin respuesta del último turno', () => {
    const turno = callTools(['consultar_pedido', { pedido_id: '4821' }], ['buscar_productos', { consulta: 'filtros' }]);
    const [a, b] = turno.tool_calls!;
    expect(pendingCalls([{ role: 'user', content: 'x' }])).toEqual([]);
    expect(pendingCalls([{ role: 'user', content: 'x' }, turno])).toEqual([a, b]);
    expect(pendingCalls([{ role: 'user', content: 'x' }, turno, { role: 'tool', tool_call_id: a!.id, content: '{}' }])).toEqual([b]);
    expect(pendingCalls([{ role: 'user', content: 'x' }, turno, { role: 'tool', tool_call_id: a!.id, content: '{}' }, { role: 'tool', tool_call_id: b!.id, content: '[]' }])).toEqual([]);
    expect(pendingCalls([{ role: 'user', content: 'x' }, say('Listo')])).toEqual([]);
  });

  it('hito 4: guarda un checkpoint después de cada respuesta del modelo y de cada herramienta', async () => {
    const checkpoints = new MemoryCheckpointStore();
    const modelo = new ScriptedModel([callTool('consultar_pedido', { pedido_id: '4821' }), say('Llega el 3 de diciembre.')]);
    const r = await runDurable({ runId: 'run_1', client: modelo, checkpoints, input: '¿Cuándo llega el 4821?', system: 'Eres Mostrador.', tools: storeTools(createStore()) });

    expect(r).toMatchObject({ stopReason: 'done', output: 'Llega el 3 de diciembre.', steps: 2, resumed: false });
    expect(checkpoints.saves).toBe(3);
    const guardado = await checkpoints.load('run_1');
    expect(guardado?.messages.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'tool', 'assistant']);
    expect(guardado?.steps).toBe(2);
    expect(guardado?.usage.total_tokens).toBe(r.usage.total_tokens);
  });

  it('hito 4: tras una caída reanuda desde el último checkpoint sin repetir llamadas al modelo', async () => {
    const real = new MemoryCheckpointStore();
    const modelo = new ScriptedModel([callTool('consultar_pedido', { pedido_id: '4821' }), say('Llega el 3 de diciembre.')]);
    const opts = { runId: 'run_2', client: modelo, input: '¿Cuándo llega el 4821?', tools: storeTools(createStore()) };

    // Escrituras: 1 = respuesta del modelo, 2 = resultado de la herramienta (aquí muere el proceso).
    await expect(runDurable({ ...opts, checkpoints: crashOnSave(real, 2) })).rejects.toThrow(/proceso caído/);
    expect(modelo.turns).toBe(1);

    const r = await runDurable({ ...opts, checkpoints: real });
    expect(r).toMatchObject({ stopReason: 'done', output: 'Llega el 3 de diciembre.', resumed: true, steps: 2 });
    expect(modelo.turns).toBe(2);
    expect(modelo.last.messages.filter((m) => m.role === 'tool')).toHaveLength(1);
  });

  it('hito 4: al reanudar no vuelve a ejecutar las herramientas que ya tenían resultado guardado', async () => {
    const ejecuciones: string[] = [];
    const eco = (name: string) => defineTool({ name, description: name, input: z.object({}), execute: () => (ejecuciones.push(name), `resultado de ${name}`) });
    const real = new MemoryCheckpointStore();
    const modelo = new ScriptedModel([callTools(['primera'], ['segunda']), say('Listo')]);
    const opts = { runId: 'run_3', client: modelo, input: 'haz las dos', tools: [eco('primera'), eco('segunda')] };

    // Escrituras: 1 = modelo, 2 = primera, 3 = segunda (aquí muere el proceso).
    await expect(runDurable({ ...opts, checkpoints: crashOnSave(real, 3) })).rejects.toThrow(/proceso caído/);
    expect(ejecuciones).toEqual(['primera', 'segunda']);

    const r = await runDurable({ ...opts, checkpoints: real });
    expect(r.stopReason).toBe('done');
    expect(ejecuciones).toEqual(['primera', 'segunda', 'segunda']);
    expect(r.messages.filter((m) => m.role === 'tool').map((m) => m.content)).toEqual(['resultado de primera', 'resultado de segunda']);
  });

  it('hito 4: una caída entre el efecto y el checkpoint no repite el reembolso si la herramienta es idempotente', async () => {
    const store = createStore();
    const claves = new MemoryIdempotencyStore();
    const real = new MemoryCheckpointStore();
    const modelo = new ScriptedModel([callTool('crear_reembolso', REEMBOLSO), say('Reembolso creado.')]);
    const opts = { runId: 'run_4', client: modelo, input: PEDIDO, tools: protect(storeTools(store), claves, 'run_4') };

    await expect(runDurable({ ...opts, checkpoints: crashOnSave(real, 2) })).rejects.toThrow(/proceso caído/);
    expect(store.efectos).toHaveLength(1);

    const r = await runDurable({ ...opts, checkpoints: real });
    expect(r).toMatchObject({ stopReason: 'done', output: 'Reembolso creado.', resumed: true });
    expect(store.efectos).toHaveLength(1);
    expect(r.messages.find((m) => m.role === 'tool')?.content).toContain('rb_001');
    expect(modelo.turns).toBe(2);
  });

  it('hito 4: sin idempotencia, la misma caída duplica el reembolso', async () => {
    const store = createStore();
    const real = new MemoryCheckpointStore();
    const modelo = new ScriptedModel([callTool('crear_reembolso', REEMBOLSO), say('Reembolso creado.')]);
    const opts = { runId: 'run_5', client: modelo, input: PEDIDO, tools: storeTools(store) };

    await expect(runDurable({ ...opts, checkpoints: crashOnSave(real, 2) })).rejects.toThrow(/proceso caído/);
    await runDurable({ ...opts, checkpoints: real });
    // Este es el fallo que el hito 3 evita. La prueba lo deja a la vista: los checkpoints solos no bastan.
    expect(store.efectos).toHaveLength(2);
  });

  it('hito 4: reanudar una ejecución terminada devuelve el resultado sin llamar a nadie', async () => {
    const checkpoints = new MemoryCheckpointStore();
    const modelo = new ScriptedModel([say('Hola, soy Mostrador.')]);
    const opts = { runId: 'run_6', client: modelo, checkpoints, input: 'Hola' };
    await runDurable(opts);
    const r = await runDurable(opts);

    expect(r).toMatchObject({ stopReason: 'done', output: 'Hola, soy Mostrador.', resumed: true, steps: 1 });
    expect(modelo.turns).toBe(1);
    expect(checkpoints.saves).toBe(1);
  });
});
