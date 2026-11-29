import { describe, expect, it } from 'vitest';
import { ScriptedModel, callTool, say } from '@kit/scripted';
import { createStore } from '@kit/fixtures/store';
import { sumUsage, ZERO_USAGE, type ChatRequest } from '@kit/types';
import { runOrchestrator } from '../src/orchestrator';
import { DEFAULT_LIMITS, orchestratorSystem, subagentTypes, type SubagentType } from '../src/shared';
import { hasToolResult, respondWith, textOf, toolNames } from './helpers';

const PREGUNTA = 'Soy Laura Restrepo. ¿Cuándo llega mi pedido 4821 y hasta cuándo puedo devolver el molino del pedido 4816?';
const PLAN = {
  encargos: [
    { agente: 'pedidos', objetivo: 'Estado y fecha de entrega estimada del pedido 4821.', formato: 'una frase' },
    { agente: 'politicas', objetivo: 'Plazo de retracto para devolver un producto ya entregado.', formato: 'una frase con el plazo' },
  ],
};
const SINTESIS = 'Laura, tu pedido 4821 llega el 3 de diciembre. Para devolver el molino tienes 10 días calendario desde la entrega.';

function workerModel(types: SubagentType[]) {
  const agentOf = (req: ChatRequest) => types.find((t) => t.system === req.messages[0]!.content)?.name;
  return respondWith((req) => {
    if (agentOf(req) === 'pedidos') {
      return hasToolResult(req) ? say('Pedido 4821: en tránsito, entrega estimada 2026-12-03.') : callTool('consultar_pedido', { pedido_id: '4821' });
    }
    return hasToolResult(req) ? say('Retracto: 10 días calendario desde la entrega, sin usar y en su empaque.') : callTool('leer_politica', { tema: 'devoluciones' });
  });
}

function setup() {
  const store = createStore();
  const types = subagentTypes(store);
  const orquestador = new ScriptedModel([callTool('delegar', PLAN), say(SINTESIS)]);
  const worker = workerModel(types);
  return { store, types, orquestador, worker };
}

describe('orquestador', () => {
  it('hito 3: el orquestador solo tiene la herramienta delegar', async () => {
    const { types, orquestador, worker } = setup();
    await runOrchestrator({ client: orquestador, workerClient: worker, types, input: PREGUNTA });

    expect(toolNames(orquestador.calls[0]!)).toEqual(['delegar']);
    expect(orquestador.calls[0]!.messages).toEqual([
      { role: 'system', content: orchestratorSystem(types, DEFAULT_LIMITS) },
      { role: 'user', content: PREGUNTA },
    ]);
  });

  it('hito 3: sintetiza con los resúmenes e informa de cada subagente', async () => {
    const { types, orquestador, worker } = setup();
    const r = await runOrchestrator({ client: orquestador, workerClient: worker, types, input: PREGUNTA });

    expect(r).toMatchObject({ output: SINTESIS, stopReason: 'done', steps: 2 });
    expect(r.reports.map((x) => [x.agente, x.steps, x.stopReason])).toEqual([
      ['pedidos', 2, 'done'],
      ['politicas', 2, 'done'],
    ]);
    const resultado = orquestador.calls[1]!.messages.at(-1)!;
    expect(resultado.role).toBe('tool');
    expect(resultado.content).toContain('entrega estimada 2026-12-03');
    expect(resultado.content).toContain('10 días calendario');
  });

  it('hito 3: los mensajes de los subagentes nunca entran al contexto del orquestador', async () => {
    const { types, orquestador, worker } = setup();
    const r = await runOrchestrator({ client: orquestador, workerClient: worker, types, input: PREGUNTA });

    // Los subagentes sí manejaron los datos crudos…
    const crudo = worker.calls.map(textOf).join('\n');
    expect(crudo).toContain('CO-8850016');
    expect(crudo).toContain('Derecho de retracto');
    // …pero al orquestador solo le llegó el resultado de `delegar`: system, user, tool_call, tool y respuesta.
    expect(r.messages).toHaveLength(5);
    for (const peticion of orquestador.calls) {
      const visto = textOf(peticion);
      expect(visto).not.toContain('CO-8850016');
      expect(visto).not.toContain('Derecho de retracto');
      expect(visto).not.toContain('consultar_pedido');
      expect(visto).not.toContain('leer_politica');
    }
  });

  it('hito 3: un subagente no ve el historial del orquestador', async () => {
    const { types, orquestador, worker } = setup();
    await runOrchestrator({ client: orquestador, workerClient: worker, types, input: PREGUNTA });

    expect(worker.turns).toBe(4);
    for (const peticion of worker.calls) {
      const visto = textOf(peticion);
      expect(visto).not.toContain('Laura');
      expect(visto).not.toContain('4816');
      expect(visto).not.toContain('delegar');
      expect(peticion.messages.filter((m) => m.role === 'system')).toHaveLength(1);
      expect(toolNames(peticion)).not.toContain('delegar');
    }
    expect(worker.calls[0]!.messages[1]!.content).toContain(PLAN.encargos[0]!.objetivo);
  });

  it('hito 3: el uso de tokens se informa por separado', async () => {
    const { types, orquestador, worker } = setup();
    const r = await runOrchestrator({ client: orquestador, workerClient: worker, types, input: PREGUNTA });

    expect(r.usage.orchestrator.total_tokens).toBeGreaterThan(0);
    expect(r.usage.workers).toEqual(r.reports.reduce((suma, x) => sumUsage(suma, x.usage), ZERO_USAGE));
    expect(r.usage.workers.total_tokens).toBeGreaterThan(0);
  });

  it('hito 3: el orquestador no puede saltarse a los subagentes ni tocar la tienda', async () => {
    const { store, types, worker } = setup();
    const orquestador = new ScriptedModel([callTool('cancelar_pedido', { pedido_id: '4822' }), say('No puedo cancelar pedidos desde aquí.')]);
    await runOrchestrator({ client: orquestador, workerClient: worker, types, input: 'Cancela el pedido 4822.' });

    expect(orquestador.calls[1]!.messages.at(-1)!.content).toMatch(/no existe/);
    expect(store.efectos).toEqual([]);
    expect(worker.turns).toBe(0);
  });

  it('hito 3: los topes de pasos y de subagentes se cumplen aunque el modelo insista', async () => {
    const { types, worker } = setup();
    const insistente = new ScriptedModel([], { fallback: () => callTool('delegar', { encargos: [PLAN.encargos[0]] }) });
    const limits = { ...DEFAULT_LIMITS, maxSubagents: 2, maxOrchestratorSteps: 4 };
    const r = await runOrchestrator({ client: insistente, workerClient: worker, types, input: PREGUNTA, limits });

    expect(r.stopReason).toBe('max_steps');
    expect(insistente.turns).toBe(4);
    expect(r.reports).toHaveLength(2);
    expect(worker.turns).toBe(4); // dos subagentes de dos pasos; los otros dos intentos no lanzaron nada
    expect(insistente.calls[3]!.messages.at(-1)!.content).toMatch(/^Error.*quedan 0/);
  });

  it('hito 3: si no se pasa workerClient, los subagentes usan el mismo cliente', async () => {
    const { types, orquestador, worker } = setup();
    const sistema = orchestratorSystem(types, DEFAULT_LIMITS);
    // Un solo cliente para los dos roles: reparte según el system de la petición.
    const compartido = { chat: (req: ChatRequest) => (req.messages[0]!.content === sistema ? orquestador.chat(req) : worker.chat(req)) };
    const r = await runOrchestrator({ client: compartido, types, input: PREGUNTA });

    expect(r.output).toBe(SINTESIS);
    expect(worker.turns).toBe(4);
  });
});
