import { describe, expect, it } from 'vitest';
import { ScriptedModel, callTool, callTools, say } from '@kit/scripted';
import { createStore } from '@kit/fixtures/store';
import type { Message } from '@kit/types';
import { runWithHandoffs } from '../src/handoff';
import { serviceAgents } from '../src/shared';
import { toolNames } from './helpers';

const PREGUNTA = 'Hola, ¿dónde está mi pedido 4821?';
const transferir = (agente: string) => callTool(`transferir_a_${agente}`, { motivo: 'corresponde a ese especialista' });

/** Todo tool_call del historial tiene su mensaje `tool`. */
function huerfanos(messages: Message[]): string[] {
  const respondidos = new Set(messages.flatMap((m) => (m.role === 'tool' ? [m.tool_call_id] : [])));
  return messages.flatMap((m) => (m.role === 'assistant' ? (m.tool_calls ?? []).map((c) => c.id) : [])).filter((id) => !respondidos.has(id));
}

function setup() {
  const agents = serviceAgents(createStore());
  const [triaje, pedidos, productos] = agents;
  return { agents, triaje: triaje!, pedidos: pedidos!, productos: productos! };
}

describe('handoff', () => {
  it('hito 4: triaje transfiere y el especialista hereda la conversación', async () => {
    const { agents, triaje, pedidos } = setup();
    const modelo = new ScriptedModel([transferir('pedidos'), callTool('consultar_pedido', { pedido_id: '4821' }), say('Tu pedido 4821 va en camino y llega el 3 de diciembre.')]);
    const r = await runWithHandoffs({ client: modelo, agents, start: 'triaje', input: PREGUNTA });

    expect(r).toMatchObject({
      output: 'Tu pedido 4821 va en camino y llega el 3 de diciembre.',
      lastAgent: 'pedidos',
      handoffs: [{ from: 'triaje', to: 'pedidos' }],
      steps: 3,
      stopReason: 'done',
    });
    expect(modelo.calls[0]!.messages[0]).toEqual({ role: 'system', content: triaje.system });
    // Segundo paso: cambia el system, pero el historial es el mismo. Eso es lo que distingue un handoff de un subagente.
    const segunda = modelo.calls[1]!.messages;
    expect(segunda[0]).toEqual({ role: 'system', content: pedidos.system });
    expect(segunda.filter((m) => m.role === 'system')).toHaveLength(1);
    expect(segunda[1]).toEqual({ role: 'user', content: PREGUNTA });
    expect(segunda.at(-1)).toMatchObject({ role: 'tool', content: expect.stringContaining('pedidos') });
    expect(modelo.calls[2]!.messages.at(-1)!.content).toContain('en_transito');
    expect(huerfanos(r.messages)).toEqual([]);
  });

  it('hito 4: cada agente ve solo sus herramientas y sus transferencias', async () => {
    const { agents } = setup();
    const modelo = new ScriptedModel([transferir('pedidos'), say('¿Me das el número del pedido?')]);
    await runWithHandoffs({ client: modelo, agents, start: 'triaje', input: 'Tengo un problema con un pedido' });

    expect(toolNames(modelo.calls[0]!)).toEqual(['transferir_a_pedidos', 'transferir_a_productos']);
    expect(toolNames(modelo.calls[1]!)).toEqual(['consultar_pedido', 'transferir_a_triaje']);
  });

  it('hito 4: una herramienta de otro agente no se puede llamar', async () => {
    const { agents } = setup();
    const modelo = new ScriptedModel([callTool('consultar_pedido', { pedido_id: '4821' }), say('¿Me confirmas qué necesitas?')]);
    const r = await runWithHandoffs({ client: modelo, agents, start: 'triaje', input: PREGUNTA });

    expect(modelo.calls[1]!.messages.at(-1)).toMatchObject({ role: 'tool', content: expect.stringMatching(/no existe/) });
    expect(r).toMatchObject({ lastAgent: 'triaje', handoffs: [] });
  });

  it('hito 4: el siguiente mensaje lo atiende el último agente', async () => {
    const { agents, pedidos } = setup();
    const primero = new ScriptedModel([transferir('pedidos'), say('Va en camino.')]);
    const r1 = await runWithHandoffs({ client: primero, agents, start: 'triaje', input: PREGUNTA });
    expect(r1.messages.some((m) => m.role === 'system')).toBe(false);

    const segundo = new ScriptedModel([say('Viene con Coordinadora.')]);
    const r2 = await runWithHandoffs({
      client: segundo,
      agents,
      start: r1.lastAgent,
      input: [...r1.messages, { role: 'user', content: '¿Y con qué transportadora viene?' }],
    });

    expect(segundo.calls[0]!.messages[0]).toEqual({ role: 'system', content: pedidos.system });
    expect(segundo.calls[0]!.messages).toHaveLength(r1.messages.length + 2);
    expect(r2).toMatchObject({ output: 'Viene con Coordinadora.', lastAgent: 'pedidos', handoffs: [] });
  });

  it('hito 4: el límite de transferencias corta el ping-pong', async () => {
    const { agents, triaje } = setup();
    const modelo = new ScriptedModel([], { fallback: (req) => transferir(req.messages[0]!.content === triaje.system ? 'pedidos' : 'triaje') });
    const r = await runWithHandoffs({ client: modelo, agents, start: 'triaje', input: PREGUNTA, maxHandoffs: 2 });

    expect(r.stopReason).toBe('max_handoffs');
    expect(r.handoffs).toEqual([
      { from: 'triaje', to: 'pedidos' },
      { from: 'pedidos', to: 'triaje' },
    ]);
    expect(modelo.turns).toBe(3);
    expect(huerfanos(r.messages)).toEqual([]);
  });

  it('hito 4: solo una transferencia por turno', async () => {
    const { agents, pedidos } = setup();
    const doble = callTools(['transferir_a_pedidos', { motivo: 'a' }], ['transferir_a_productos', { motivo: 'b' }]);
    const modelo = new ScriptedModel([doble, say('¿Me das el número del pedido?')]);
    const r = await runWithHandoffs({ client: modelo, agents, start: 'triaje', input: 'Necesito ayuda' });

    expect(r.handoffs).toEqual([{ from: 'triaje', to: 'pedidos' }]);
    expect(r.lastAgent).toBe('pedidos');
    const segunda = modelo.calls[1]!.messages;
    expect(segunda[0]).toEqual({ role: 'system', content: pedidos.system });
    expect(segunda.at(-1)).toMatchObject({ role: 'tool', content: expect.stringMatching(/^Error/) });
    expect(huerfanos(r.messages)).toEqual([]);
  });

  it('hito 4: maxSteps corta a un agente que no termina', async () => {
    const { agents } = setup();
    const modelo = new ScriptedModel([], { fallback: () => callTool('consultar_pedido', { pedido_id: '4821' }) });
    const r = await runWithHandoffs({ client: modelo, agents, start: 'pedidos', input: PREGUNTA, maxSteps: 3 });

    expect(r).toMatchObject({ stopReason: 'max_steps', steps: 3, lastAgent: 'pedidos' });
    expect(modelo.turns).toBe(3);
  });
});
