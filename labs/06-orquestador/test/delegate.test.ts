import { describe, expect, it } from 'vitest';
import { ScriptedModel, callTool, say, toolCall } from '@kit/scripted';
import { createStore } from '@kit/fixtures/store';
import { executeToolCall, toSchema } from '@kit/tools';
import type { AssistantMessage, ChatRequest } from '@kit/types';
import { createDelegateTool, runSubagent } from '../src/delegate';
import { DEFAULT_LIMITS, condense, renderBrief, subagentTypes, type Brief, type SubagentType } from '../src/shared';
import { ConcurrencyProbe, hasToolResult, respondWith, textOf, toolNames } from './helpers';

const encargo = (agente: string, objetivo: string): Brief => ({ agente, objetivo, formato: 'una frase' });
const E_PEDIDO = encargo('pedidos', 'Averigua el estado y la fecha de entrega del pedido 4821.');
const E_CATALOGO = encargo('catalogo', 'Busca filtros compatibles con el dripper V60 02.');
const E_POLITICA = encargo('politicas', 'Averigua el plazo para devolver un producto ya entregado.');

/** Subagentes simulados: primer paso, una herramienta; segundo paso, un resumen corto. */
function workers(types: SubagentType[], onCall: (agente: string) => void = () => {}) {
  const agentOf = (req: ChatRequest): string => types.find((t) => t.system === req.messages[0]!.content)?.name ?? '?';
  const primerPaso: Record<string, AssistantMessage> = {
    pedidos: callTool('consultar_pedido', { pedido_id: '4821' }),
    catalogo: callTool('buscar_productos', { consulta: 'filtros v60' }),
    politicas: callTool('leer_politica', { tema: 'devoluciones' }),
  };
  const modelo = respondWith((req) => {
    const agente = agentOf(req);
    onCall(agente);
    return hasToolResult(req) ? say(`Resumen de ${agente}.`) : primerPaso[agente]!;
  });
  return { modelo, agentOf };
}

const delegate = async (tool: ReturnType<typeof createDelegateTool>, encargos: Brief[]): Promise<string> =>
  (await executeToolCall(toolCall('delegar', { encargos }), [tool])).content;

describe('subagente', () => {
  it('hito 1: arranca con contexto limpio: su system y el encargo, nada más', async () => {
    const [pedidos] = subagentTypes(createStore());
    const modelo = new ScriptedModel([callTool('consultar_pedido', { pedido_id: '4821' }), say('Pedido 4821: en tránsito, llega el 2026-12-03.')]);
    const r = await runSubagent(modelo, pedidos!, E_PEDIDO);

    expect(modelo.calls[0]!.messages).toEqual([
      { role: 'system', content: pedidos!.system },
      { role: 'user', content: renderBrief(E_PEDIDO, DEFAULT_LIMITS) },
    ]);
    expect(r).toMatchObject({ agente: 'pedidos', objetivo: E_PEDIDO.objetivo, resumen: 'Pedido 4821: en tránsito, llega el 2026-12-03.', steps: 2, stopReason: 'done' });
    expect(r.usage.total_tokens).toBeGreaterThan(0);
  });

  it('hito 1: solo ve y solo puede ejecutar las herramientas de su tipo', async () => {
    const store = createStore();
    const [pedidos] = subagentTypes(store);
    const modelo = new ScriptedModel([callTool('cancelar_pedido', { pedido_id: '4822' }), say('No tengo una herramienta para cancelar.')]);
    await runSubagent(modelo, pedidos!, encargo('pedidos', 'Cancela el pedido 4822.'));

    expect(toolNames(modelo.calls[0]!)).toEqual(['consultar_pedido']);
    expect(modelo.calls[1]!.messages.at(-1)).toMatchObject({ role: 'tool', content: expect.stringMatching(/no existe/) });
    expect(store.efectos).toEqual([]);
    expect(store.getOrder('4822').estado).toBe('preparando');
  });

  it('hito 1: el tope de pasos lo corta y el informe lo dice', async () => {
    const [pedidos] = subagentTypes(createStore());
    const modelo = new ScriptedModel([], { fallback: () => callTool('consultar_pedido', { pedido_id: '4821' }) });
    const r = await runSubagent(modelo, pedidos!, E_PEDIDO, { ...DEFAULT_LIMITS, maxStepsPerSubagent: 2 });

    expect(modelo.turns).toBe(2);
    expect(r).toMatchObject({ steps: 2, stopReason: 'max_steps' });
    expect(r.resumen).toContain('max_steps');
  });

  it('hito 1: el resumen que vuelve está acotado', async () => {
    const [politicas] = subagentTypes(createStore()).slice(2);
    const largo = 'La política dice muchas cosas. '.repeat(80);
    const modelo = new ScriptedModel([say(largo)]);
    const r = await runSubagent(modelo, politicas!, E_POLITICA, { ...DEFAULT_LIMITS, maxSummaryChars: 200 });

    expect(r.resumen).toBe(condense(largo, 200));
    expect(r.resumen.length).toBeLessThan(230);
  });

  it('hito 1: un error del modelo se convierte en informe, no en excepción', async () => {
    const [pedidos] = subagentTypes(createStore());
    const modelo = new ScriptedModel([
      () => {
        throw new Error('503 Service Unavailable');
      },
    ]);
    const r = await runSubagent(modelo, pedidos!, E_PEDIDO);

    expect(r).toMatchObject({ agente: 'pedidos', stopReason: 'error', steps: 0 });
    expect(r.resumen).toContain('503');
  });
});

describe('delegar', () => {
  it('hito 2: la herramienta se llama delegar y solo admite los tipos de subagente definidos', async () => {
    const types = subagentTypes(createStore());
    const { modelo } = workers(types);
    const delegar = createDelegateTool({ client: modelo, types });

    expect(delegar.name).toBe('delegar');
    expect(JSON.stringify(toSchema(delegar).function.parameters)).toContain('"enum":["pedidos","catalogo","politicas"]');
    expect(await delegate(delegar, [encargo('reembolsos', 'Reembolsa el pedido 4816.')])).toMatch(/inválidos/);
    expect(await delegate(delegar, [])).toMatch(/^Error/);
    expect(modelo.turns).toBe(0);
  });

  it('hito 2: lanza los encargos a la vez', async () => {
    const types = subagentTypes(createStore());
    const { modelo } = workers(types);
    const sonda = new ConcurrencyProbe(modelo);
    const delegar = createDelegateTool({ client: sonda, types });
    await delegate(delegar, [E_PEDIDO, E_CATALOGO, E_POLITICA]);

    expect(sonda.max).toBe(3);
    expect(modelo.turns).toBe(6); // tres subagentes de dos pasos
  });

  it('hito 2: los resúmenes vuelven en el orden de los encargos, termine quien termine primero', async () => {
    const types = subagentTypes(createStore());
    const { modelo, agentOf } = workers(types);
    const lento = new ConcurrencyProbe(modelo, (req) => (agentOf(req) === 'pedidos' ? 25 : 1));
    const vistos: string[] = [];
    const delegar = createDelegateTool({ client: lento, types, onReport: (r) => vistos.push(r.agente) });
    const salida = JSON.parse(await delegate(delegar, [E_PEDIDO, E_CATALOGO])) as Array<Record<string, string>>;

    expect(salida.map((s) => s.agente)).toEqual(['pedidos', 'catalogo']);
    expect(vistos).toEqual(['pedidos', 'catalogo']);
  });

  it('hito 2: devuelve resúmenes, no transcripciones', async () => {
    const types = subagentTypes(createStore());
    const { modelo } = workers(types);
    const delegar = createDelegateTool({ client: modelo, types });
    const texto = await delegate(delegar, [E_PEDIDO, E_POLITICA]);

    expect(JSON.parse(texto)).toEqual([
      { agente: 'pedidos', objetivo: E_PEDIDO.objetivo, resumen: 'Resumen de pedidos.' },
      { agente: 'politicas', objetivo: E_POLITICA.objetivo, resumen: 'Resumen de politicas.' },
    ]);
    // Los subagentes sí vieron la guía y el texto de la política; eso no sale de ellos.
    expect(modelo.calls.some((c) => textOf(c).includes('CO-8850016'))).toBe(true);
    expect(texto).not.toContain('CO-8850016');
    expect(texto).not.toContain('Derecho de retracto');
  });

  it('hito 2: pedir más subagentes que el tope devuelve un error accionable y no lanza ninguno', async () => {
    const types = subagentTypes(createStore());
    const { modelo } = workers(types);
    const delegar = createDelegateTool({ client: modelo, types, limits: { ...DEFAULT_LIMITS, maxSubagents: 2 } });
    const texto = await delegate(delegar, [E_PEDIDO, E_CATALOGO, E_POLITICA]);

    expect(texto).toMatch(/^Error/);
    expect(texto).toContain('quedan 2');
    expect(modelo.turns).toBe(0);
  });

  it('hito 2: el tope de subagentes es por ejecución, no por llamada', async () => {
    const types = subagentTypes(createStore());
    const { modelo } = workers(types);
    const delegar = createDelegateTool({ client: modelo, types, limits: { ...DEFAULT_LIMITS, maxSubagents: 3 } });

    expect(JSON.parse(await delegate(delegar, [E_PEDIDO, E_CATALOGO]))).toHaveLength(2);
    expect(await delegate(delegar, [E_PEDIDO, E_POLITICA])).toContain('quedan 1');
    expect(JSON.parse(await delegate(delegar, [E_POLITICA]))).toHaveLength(1);
    expect(await delegate(delegar, [E_PEDIDO])).toContain('quedan 0');
    expect(modelo.turns).toBe(6); // tres subagentes lanzados en total
  });

  it('hito 2: un subagente que falla no tumba a los demás', async () => {
    const types = subagentTypes(createStore());
    const { modelo } = workers(types, (agente) => {
      if (agente === 'catalogo') throw new Error('timeout');
    });
    const delegar = createDelegateTool({ client: modelo, types });
    const salida = JSON.parse(await delegate(delegar, [E_PEDIDO, E_CATALOGO])) as Array<Record<string, string>>;

    expect(salida[0]!.resumen).toBe('Resumen de pedidos.');
    expect(salida[1]!.resumen).toMatch(/Error del subagente.*timeout/);
  });
});
