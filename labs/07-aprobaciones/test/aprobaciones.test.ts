import { describe, expect, it } from 'vitest';
import { ScriptedModel, callTool, callTools, say, type ScriptStep } from '@kit/scripted';
import { createStore, type Store } from '@kit/fixtures/store';
import { storeTools } from '@kit/store-tools';
import type { Tool } from '@kit/tools';
import type { ToolCall } from '@kit/types';
import { mostradorPolicy } from '../src/policy';
import { decide, resume, runWithApprovals } from '../src/loop';
import { ApprovalInbox } from '../src/inbox';
import type { Deps, PausedState, RunState } from '../src/types';

// ---------- ayudas de las pruebas ----------

/** La tienda de siempre, pero con el pedido 4822 (molino eléctrico, 640.000 pesos) ya entregado: admite reembolsos grandes. */
function storeWithDeliveredGrinder(): Store {
  const store = createStore();
  const pedido = store.getOrder('4822');
  pedido.estado = 'entregado';
  pedido.entregado = '2026-12-01';
  return store;
}

/** Dependencias nuevas en cada llamada, como las construiría un proceso recién arrancado. */
const deps = (store: Store, script: ScriptStep[]): Deps & { client: ScriptedModel } => ({
  client: new ScriptedModel(script),
  tools: storeTools(store),
  policy: mostradorPolicy,
});

const tool = (store: Store, name: string): Tool<any> => storeTools(store).find((t) => t.name === name)!;

function expectPaused(state: RunState): asserts state is PausedState {
  expect(state.status).toBe('paused');
}

const argsOf = (call: ToolCall) => JSON.parse(call.function.arguments) as Record<string, unknown>;
const roundTrip = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const laura = { by: 'laura@cafealtura.example' };

// ---------- hito 1 ----------

describe('hito 1: política de riesgo', () => {
  const store = createStore();

  it('hito 1: las herramientas de solo lectura no piden aprobación', () => {
    expect(mostradorPolicy({ name: 'consultar_pedido', args: { pedido_id: '4821' } }, tool(store, 'consultar_pedido')).requiresApproval).toBe(false);
    expect(mostradorPolicy({ name: 'buscar_productos', args: { consulta: 'filtros' } }, tool(store, 'buscar_productos')).requiresApproval).toBe(false);
  });

  it('hito 1: un reembolso de hasta 200.000 pesos se ejecuta solo y uno mayor requiere una persona', () => {
    const reembolso = (monto: number) => mostradorPolicy({ name: 'crear_reembolso', args: { pedido_id: '4816', monto, motivo: 'retracto' } }, tool(store, 'crear_reembolso'));
    expect(reembolso(50_000).requiresApproval).toBe(false);
    expect(reembolso(200_000).requiresApproval).toBe(false);
    expect(reembolso(200_001).requiresApproval).toBe(true);
    expect(reembolso(640_000).reason).toMatch(/640.?000/);
  });

  it('hito 1: cancelar un pedido siempre requiere una persona', () => {
    const veredicto = mostradorPolicy({ name: 'cancelar_pedido', args: { pedido_id: '4823' } }, tool(store, 'cancelar_pedido'));
    expect(veredicto.requiresApproval).toBe(true);
    expect(veredicto.reason.length).toBeGreaterThan(10);
  });

  it('hito 1: una herramienta de riesgo sin regla propia requiere una persona', () => {
    const nueva = { name: 'cambiar_direccion', description: 'd', input: tool(store, 'cancelar_pedido').input, execute: () => 'ok', risky: true } as Tool<any>;
    expect(mostradorPolicy({ name: 'cambiar_direccion', args: { pedido_id: '4821' } }, nueva).requiresApproval).toBe(true);
  });
});

// ---------- hito 2 ----------

describe('hito 2: pausar en vez de ejecutar', () => {
  it('hito 2: una consulta de solo lectura termina sin pausar', async () => {
    const store = createStore();
    const d = deps(store, [callTool('consultar_pedido', { pedido_id: '4821' }), say('Llega el 3 de diciembre.')]);
    const state = await runWithApprovals({ ...d, system: 'Eres Mostrador.', input: '¿Cuándo llega el 4821?' });
    expect(state.status).toBe('done');
    expect(state.status === 'done' && state.output).toContain('3 de diciembre');
    expect(state.steps).toBe(2);
    expect(state.messages.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'tool', 'assistant']);
    expect(state.usage.total_tokens).toBeGreaterThan(0);
  });

  it('hito 2: un reembolso por debajo del tope se ejecuta sin pausar', async () => {
    const store = createStore();
    const d = deps(store, [callTool('crear_reembolso', { pedido_id: '4816', monto: 50_000, motivo: 'empaque dañado' }), say('Listo.')]);
    const state = await runWithApprovals({ ...d, input: 'El molino llegó con la caja rota.' });
    expect(state.status).toBe('done');
    expect(store.efectos).toEqual([{ tipo: 'reembolso', pedidoId: '4816', monto: 50_000 }]);
  });

  it('hito 2: una cancelación pausa antes de ejecutarse y no deja efectos', async () => {
    const store = createStore();
    const d = deps(store, [callTool('consultar_pedido', { pedido_id: '4822' }), callTool('cancelar_pedido', { pedido_id: '4822' }, 'call_cancelar')]);
    const state = await runWithApprovals({ ...d, input: 'Cancela mi pedido 4822.' });
    expectPaused(state);
    expect(state.pending.call.id).toBe('call_cancelar');
    expect(state.pending.call.function.name).toBe('cancelar_pedido');
    expect(state.pending.reason).not.toBe('');
    expect(store.efectos).toEqual([]);
    expect(store.getOrder('4822').estado).toBe('preparando');
    // El modelo no vuelve a ser consultado mientras la decisión está pendiente.
    expect(d.client.turns).toBe(2);
    expect(state.steps).toBe(2);
  });

  it('hito 2: el estado pausado es JSON puro y deja la llamada pendiente sin responder', async () => {
    const store = createStore();
    const d = deps(store, [callTool('cancelar_pedido', { pedido_id: '4822' }, 'call_cancelar')]);
    const state = await runWithApprovals({ ...d, input: 'Cancela mi pedido 4822.' });
    expectPaused(state);
    expect(roundTrip(state)).toEqual(state);
    const ultimo = state.messages.at(-1)!;
    expect(ultimo.role).toBe('assistant');
    expect(state.messages.some((m) => m.role === 'tool' && m.tool_call_id === 'call_cancelar')).toBe(false);
  });

  it('hito 2: una llamada de riesgo con argumentos inválidos no pausa: el error vuelve al modelo', async () => {
    const store = createStore();
    const d = deps(store, [callTool('crear_reembolso', { pedido_id: '4816' }), say('Necesito el monto y el motivo.')]);
    const state = await runWithApprovals({ ...d, input: 'Quiero un reembolso del 4816.' });
    expect(state.status).toBe('done');
    expect(d.client.calls[1]!.messages.at(-1)).toMatchObject({ role: 'tool' });
    expect(d.client.calls[1]!.messages.at(-1)!.content).toMatch(/inválidos/);
    expect(store.efectos).toEqual([]);
  });

  it('hito 2: se detiene en maxSteps si el modelo no deja de pedir herramientas', async () => {
    const store = createStore();
    const client = new ScriptedModel([], { fallback: () => callTool('buscar_productos', { consulta: 'café' }) });
    const state = await runWithApprovals({ client, tools: storeTools(store), policy: mostradorPolicy, maxSteps: 3, input: 'x' });
    expect(state.status).toBe('max_steps');
    expect(client.turns).toBe(3);
  });
});

// ---------- hito 3 ----------

describe('hito 3: reanudar con aprobar o rechazar', () => {
  const pausarCancelacion = async (store: Store) => {
    const d = deps(store, [callTool('cancelar_pedido', { pedido_id: '4822' }, 'call_cancelar')]);
    const state = await runWithApprovals({ ...d, system: 'Eres Mostrador.', input: 'Cancela mi pedido 4822.' });
    expectPaused(state);
    return state;
  };

  it('hito 3: aprobar ejecuta la acción exactamente una vez y el modelo continúa', async () => {
    const store = createStore();
    const paused = await pausarCancelacion(store);
    expect(store.efectos).toEqual([]);

    const d = deps(store, [say('Tu pedido 4822 quedó cancelado.')]);
    const final = await resume(paused, { type: 'approve', ...laura }, d);

    expect(final.status).toBe('done');
    expect(final.status === 'done' && final.output).toContain('cancelado');
    expect(store.efectos).toEqual([{ tipo: 'cancelacion', pedidoId: '4822' }]);
    const resultado = d.client.calls[0]!.messages.at(-1)!;
    expect(resultado).toMatchObject({ role: 'tool', tool_call_id: 'call_cancelar' });
    expect(resultado.content).toContain('cancelado');
    expect(final.steps).toBe(2);
  });

  it('hito 3: el estado se reanuda después de un viaje por JSON, con cliente y herramientas nuevos', async () => {
    const store = createStore();
    const guardado = JSON.stringify(await pausarCancelacion(store));

    // «Otro proceso»: solo conserva el texto guardado. Cliente, herramientas y política se construyen de nuevo.
    const d = deps(store, [say('Cancelado.')]);
    const final = await resume(JSON.parse(guardado) as PausedState, { type: 'approve', ...laura }, d);

    expect(final.status).toBe('done');
    expect(store.efectos).toEqual([{ tipo: 'cancelacion', pedidoId: '4822' }]);
    expect(final.messages[0]).toEqual({ role: 'system', content: 'Eres Mostrador.' });
    expect(final.usage.total_tokens).toBeGreaterThan((JSON.parse(guardado) as PausedState).usage.total_tokens);
  });

  it('hito 3: rechazar no ejecuta nada y el modelo recibe el motivo', async () => {
    const store = createStore();
    const paused = await pausarCancelacion(store);

    const d = deps(store, [say('No pude cancelarlo: el equipo ya lo está alistando.')]);
    const final = await resume(paused, { type: 'reject', ...laura, reason: 'El molino ya está en la zona de despacho' }, d);

    expect(final.status).toBe('done');
    expect(store.efectos).toEqual([]);
    expect(store.getOrder('4822').estado).toBe('preparando');
    const resultado = d.client.calls[0]!.messages.at(-1)!;
    expect(resultado).toMatchObject({ role: 'tool', tool_call_id: 'call_cancelar' });
    expect(resultado.content).toMatch(/rechaz/i);
    expect(resultado.content).toContain('zona de despacho');
  });

  it('hito 3: reanudar no modifica el estado recibido', async () => {
    const store = createStore();
    const paused = await pausarCancelacion(store);
    const copia = roundTrip(paused);
    await resume(paused, { type: 'approve', ...laura }, deps(store, [say('Cancelado.')]));
    expect(paused).toEqual(copia);
  });
});

// ---------- hito 4 ----------

describe('hito 4: editar, varias llamadas por turno y decisión única', () => {
  it('hito 4: editar ejecuta con los argumentos corregidos y se lo cuenta al modelo', async () => {
    const store = storeWithDeliveredGrinder();
    const d1 = deps(store, [callTool('crear_reembolso', { pedido_id: '4822', monto: 640_000, motivo: 'no era lo esperado' }, 'call_reembolso')]);
    const paused = await runWithApprovals({ ...d1, input: 'Devuélveme todo el molino.' });
    expectPaused(paused);
    expect(argsOf(paused.pending.call).monto).toBe(640_000);

    const d2 = deps(store, [say('Aprobamos un reembolso parcial de 320.000 pesos.')]);
    const final = await resume(paused, { type: 'edit', ...laura, args: { pedido_id: '4822', monto: 320_000, motivo: 'reembolso parcial: equipo usado' } }, d2);

    expect(final.status).toBe('done');
    expect(store.efectos).toEqual([{ tipo: 'reembolso', pedidoId: '4822', monto: 320_000 }]);
    const resultado = d2.client.calls[0]!.messages.at(-1)!;
    expect(resultado).toMatchObject({ role: 'tool', tool_call_id: 'call_reembolso' });
    // El modelo propuso 640.000: tiene que enterarse de que se ejecutó otra cosa.
    expect(resultado.content).toContain('320000');
    expect(resultado.content).toContain(laura.by);
  });

  it('hito 4: unos argumentos editados que no pasan el esquema no ejecutan nada', async () => {
    const store = storeWithDeliveredGrinder();
    const paused = await runWithApprovals({ ...deps(store, [callTool('crear_reembolso', { pedido_id: '4822', monto: 640_000, motivo: 'no era lo esperado' })]), input: 'x' });
    expectPaused(paused);
    const d = deps(store, [say('Hubo un problema con el reembolso.')]);
    await resume(paused, { type: 'edit', ...laura, args: { pedido_id: '4822', monto: -5, motivo: 'error de digitación' } }, d);
    expect(store.efectos).toEqual([]);
    expect(d.client.calls[0]!.messages.at(-1)!.content).toMatch(/inválidos/);
  });

  it('hito 4: con varias llamadas en un turno pausa en la de riesgo y después sigue con las demás', async () => {
    const store = createStore();
    const turno = callTools(
      ['consultar_pedido', { pedido_id: '4816' }],
      ['cancelar_pedido', { pedido_id: '4822' }],
      ['crear_reembolso', { pedido_id: '4816', monto: 50_000, motivo: 'empaque dañado' }],
    );
    const ids = turno.tool_calls!.map((c) => c.id);
    const paused = await runWithApprovals({ ...deps(store, [turno]), input: 'Cancela el 4822 y compénsame por el 4816.' });
    expectPaused(paused);

    // La primera ya se ejecutó, la segunda espera y la tercera todavía no corre.
    expect(paused.pending.call.id).toBe(ids[1]);
    expect(paused.messages.at(-1)).toMatchObject({ role: 'tool', tool_call_id: ids[0] });
    expect(store.efectos).toEqual([]);

    const d = deps(store, [say('Hecho: cancelado y compensado.')]);
    const final = await resume(roundTrip(paused), { type: 'approve', ...laura }, d);

    expect(final.status).toBe('done');
    expect(store.efectos).toEqual([
      { tipo: 'cancelacion', pedidoId: '4822' },
      { tipo: 'reembolso', pedidoId: '4816', monto: 50_000 },
    ]);
    // Cada tool_call tiene su respuesta, en el mismo orden en que el modelo las pidió.
    const respuestas = d.client.calls[0]!.messages.filter((m) => m.role === 'tool').map((m) => m.tool_call_id);
    expect(respuestas).toEqual(ids);
  });

  it('hito 4: dos acciones de riesgo en un turno piden dos decisiones', async () => {
    const store = createStore();
    const turno = callTools(['cancelar_pedido', { pedido_id: '4822' }], ['cancelar_pedido', { pedido_id: '4823' }]);
    const primera = await runWithApprovals({ ...deps(store, [turno]), input: 'Cancela mis dos pedidos.' });
    expectPaused(primera);

    const d = deps(store, [say('Cancelé el 4822; el 4823 no fue autorizado.')]);
    const segunda = await resume(primera, { type: 'approve', ...laura }, d);
    expectPaused(segunda);
    expect(argsOf(segunda.pending.call).pedido_id).toBe('4823');
    expect(d.client.turns).toBe(0);

    const final = await resume(segunda, { type: 'reject', ...laura, reason: 'ya tiene pago en proceso' }, d);
    expect(final.status).toBe('done');
    expect(store.efectos).toEqual([{ tipo: 'cancelacion', pedidoId: '4822' }]);
  });

  it('hito 4: la bandeja entrega cada pausa una sola vez', async () => {
    const store = storeWithDeliveredGrinder();
    const inbox = new ApprovalInbox();
    const paused = await runWithApprovals({ ...deps(store, [callTool('crear_reembolso', { pedido_id: '4822', monto: 250_000, motivo: 'retracto parcial' })]), input: 'x' });
    expectPaused(paused);
    const id = inbox.park(paused);
    expect(inbox.list()).toMatchObject([{ id, tool: 'crear_reembolso' }]);

    const d = deps(store, [say('Reembolso hecho.'), say('Reembolso hecho.')]);
    const { state, nextId } = await decide(inbox, id, { type: 'approve', ...laura }, d);
    expect(state.status).toBe('done');
    expect(nextId).toBeUndefined();

    // Doble clic, reintento del webhook o dos personas aprobando a la vez: la segunda decisión no encuentra la pausa.
    await expect(decide(inbox, id, { type: 'approve', ...laura }, d)).rejects.toThrow(/No hay una aprobación pendiente/);
    expect(store.efectos).toEqual([{ tipo: 'reembolso', pedidoId: '4822', monto: 250_000 }]);
    expect(inbox.list()).toEqual([]);
  });

  it('hito 4: si la ejecución vuelve a pausar, la bandeja guarda la nueva pausa', async () => {
    const store = createStore();
    const inbox = new ApprovalInbox();
    const turno = callTools(['cancelar_pedido', { pedido_id: '4822' }], ['cancelar_pedido', { pedido_id: '4823' }]);
    const paused = await runWithApprovals({ ...deps(store, [turno]), input: 'Cancela mis dos pedidos.' });
    expectPaused(paused);

    const { state, nextId } = await decide(inbox, inbox.park(paused), { type: 'approve', ...laura }, deps(store, []));
    expect(state.status).toBe('paused');
    expect(nextId).toBeDefined();
    expect(inbox.list()).toMatchObject([{ id: nextId, args: JSON.stringify({ pedido_id: '4823' }) }]);
  });
});
