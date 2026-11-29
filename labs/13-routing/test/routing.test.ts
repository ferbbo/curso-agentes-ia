import { describe, expect, it, vi } from 'vitest';
import { ScriptedModel, callTool, say, type ScriptStep } from '@kit/scripted';
import { PRECIOS, costUSD } from '@kit/pricing';
import { runAgent } from '@kit/agent';
import { createStore } from '@kit/fixtures/store';
import { storeTools } from '@kit/store-tools';
import type { ChatClient, ChatRequest, ChatResponse } from '@kit/types';
import { RoutingClient } from '../src/router';
import { classifyWithModel, complexityByRules } from '../src/signals';
import { basicVerifier, isRetryable } from '../src/checks';
import { BudgetExceededError, TimeoutError, type RoutingOptions } from '../src/types';

// ---------- ayudas de las pruebas ----------

const RAPIDO = 'openai/gpt-oss-20b';
const CAPAZ = 'openai/gpt-oss-120b';
const RESPALDO = 'qwen/qwen3.8-27b';

const SIMPLE = '¿Cuánto cuesta el dripper V60?';
const COMPLEJA = 'El molino llegó defectuoso y quiero un reembolso.';
const DUDOSA = 'Voy a regalarle algo a mi papá, que toma café todas las mañanas.';

const ask = (texto: string, extra: Partial<ChatRequest> = {}): ChatRequest => ({ messages: [{ role: 'user', content: texto }], ...extra });

/** Un modelo guionizado que además guarda cada respuesta, para poder sumar su costo real. */
function spy(steps: ScriptStep[], opts: { latencyMs?: number } = {}) {
  const model = new ScriptedModel(steps, opts);
  const responses: ChatResponse[] = [];
  const client: ChatClient = {
    chat: async (req) => {
      const res = await model.chat(req);
      responses.push(res);
      return res;
    },
  };
  const cost = (precios = PRECIOS) => responses.reduce((s, r) => s + costUSD(r.usage, r.model, precios), 0);
  return { client, model, responses, cost };
}

function setup(script: { fast?: ScriptStep[]; smart?: ScriptStep[]; backup?: ScriptStep[] }, opts: Partial<RoutingOptions> = {}, latency: { fast?: number } = {}) {
  const fast = spy(script.fast ?? [], { latencyMs: latency.fast });
  const smart = spy(script.smart ?? []);
  const backup = spy(script.backup ?? []);
  const router = new RoutingClient({
    fast: { client: fast.client, model: RAPIDO },
    smart: { client: smart.client, model: CAPAZ },
    ...(script.backup ? { backup: { client: backup.client, model: RESPALDO } } : {}),
    ...opts,
  });
  return { router, fast, smart, backup };
}

const httpError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status });
const fails = (error: Error): ScriptStep => () => {
  throw error;
};

/** Precios inflados (un dólar por token el rápido, diez el capaz) para que los presupuestos de las pruebas se lean sin notación científica. */
const CAROS = { [RAPIDO]: { entrada: 1e6, salida: 1e6 }, [CAPAZ]: { entrada: 10e6, salida: 10e6 } };

// ---------- hito 1 ----------

describe('hito 1: router previo', () => {
  it('hito 1: las reglas separan lo simple, lo complejo y lo dudoso', () => {
    expect(complexityByRules(ask(SIMPLE))).toBe('simple');
    expect(complexityByRules(ask('Hola, buenas tardes'))).toBe('simple');
    expect(complexityByRules(ask('¿Cuándo llega mi pedido 4821?'))).toBe('simple');
    expect(complexityByRules(ask(COMPLEJA))).toBe('complex');
    expect(complexityByRules(ask('Quiero CANCELAR el pedido 4822'))).toBe('complex');
    expect(complexityByRules(ask('¿Tienen filtros para V60? ¿Y cuánto cuesta el envío a Cali?'))).toBe('complex');
    expect(complexityByRules(ask('¿Cuánto cuesta el dripper? ' + 'Les cuento mi caso con detalle. '.repeat(10)))).toBe('complex');
    expect(complexityByRules(ask(DUDOSA))).toBe('unsure');
    expect(complexityByRules({ messages: [{ role: 'system', content: 'Eres Mostrador.' }] })).toBe('unsure');
  });

  it('hito 1: las reglas miran el último mensaje del usuario, no los resultados de herramientas', () => {
    const req: ChatRequest = {
      messages: [
        { role: 'user', content: COMPLEJA },
        { role: 'assistant', content: 'Lo reviso.' },
        { role: 'user', content: SIMPLE },
        { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'buscar_productos', arguments: '{"consulta":"v60"}' } }] },
        { role: 'tool', tool_call_id: 'c1', content: '[{"sku":"MET-V60-02","descripcion":"política de reembolso y garantía"}]' },
      ],
    };
    expect(complexityByRules(req)).toBe('simple');
  });

  it('hito 1: lo simple lo atiende el modelo rápido y lo complejo el capaz, pida lo que pida quien llama', async () => {
    const { router, fast, smart } = setup({ fast: [say('Cuesta 98.000 pesos.')], smart: [say('Lamento lo del molino.')] });

    const r1 = await router.chat(ask(SIMPLE, { model: CAPAZ }));
    expect(r1.model).toBe(RAPIDO);
    expect(r1.message.content).toBe('Cuesta 98.000 pesos.');
    expect(fast.model.last.model).toBe(RAPIDO);

    const r2 = await router.chat(ask(COMPLEJA, { model: RAPIDO }));
    expect(r2.model).toBe(CAPAZ);
    expect(smart.model.last.model).toBe(CAPAZ);

    expect(fast.model.turns).toBe(1);
    expect(smart.model.turns).toBe(1);
    expect(router.log).toMatchObject([
      { picked: 'fast', via: 'rules', served: RAPIDO },
      { picked: 'smart', via: 'rules', served: CAPAZ },
    ]);
  });

  it('hito 1: si las reglas dudan y no hay clasificador, gana el modelo capaz', async () => {
    const { router, fast, smart } = setup({ smart: [say('Un V60 con filtros es buen regalo.')] });
    const res = await router.chat(ask(DUDOSA));
    expect(res.model).toBe(CAPAZ);
    expect(fast.model.turns).toBe(0);
    expect(smart.model.last.messages).toEqual(ask(DUDOSA).messages);
  });

  it('hito 1: el clasificador pregunta en corto y solo acepta la lista blanca', async () => {
    const pregunta = new ScriptedModel([say('Simple.'), say('"complejo"'), say('Depende de varios factores, pero diría que simple.'), say('')]);
    const req = ask(DUDOSA, { tools: [{ type: 'function', function: { name: 'x', description: 'd', parameters: {} } }] });
    expect(await classifyWithModel(req, (r) => pregunta.chat(r))).toBe('simple');
    expect(await classifyWithModel(req, (r) => pregunta.chat(r))).toBe('complex');
    expect(await classifyWithModel(req, (r) => pregunta.chat(r))).toBe('complex');
    expect(await classifyWithModel(req, (r) => pregunta.chat(r))).toBe('complex');

    const enviada = pregunta.calls[0]!;
    expect(enviada.messages.map((m) => m.role)).toEqual(['system', 'user']);
    expect(enviada.messages[1]!.content).toBe(DUDOSA);
    expect(enviada.tools).toBeUndefined();
    expect(enviada.temperature).toBe(0);
    expect(enviada.max_tokens).toBeLessThanOrEqual(200);
  });

  it('hito 1: con clasificador, la duda se resuelve con una llamada extra al modelo rápido', async () => {
    const { router, fast, smart } = setup({ fast: [say('simple'), say('Un V60 es buen regalo.')] }, { classify: true });
    const res = await router.chat(ask(DUDOSA));
    expect(res.model).toBe(RAPIDO);
    expect(res.message.content).toBe('Un V60 es buen regalo.');
    expect(fast.model.turns).toBe(2);
    expect(fast.model.calls[1]!.messages).toEqual(ask(DUDOSA).messages);
    expect(smart.model.turns).toBe(0);
    expect(router.log).toMatchObject([{ picked: 'fast', via: 'classifier', served: RAPIDO }]);
  });

  it('hito 1: el clasificador no se consulta cuando las reglas ya decidieron', async () => {
    const { router, fast } = setup({ fast: [say('Cuesta 98.000 pesos.')] }, { classify: true });
    await router.chat(ask(SIMPLE));
    expect(fast.model.turns).toBe(1);
    expect(router.log[0]).toMatchObject({ via: 'rules' });
  });
});

// ---------- hito 2 ----------

describe('hito 2: cascada con verificador', () => {
  const res = (message: ChatResponse['message'], finish_reason = 'stop'): ChatResponse => ({
    message,
    finish_reason,
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    model: RAPIDO,
    latency_ms: 0,
  });

  it('hito 2: el verificador rechaza respuestas vacías, cortadas, abstenciones y JSON inválido', () => {
    expect(basicVerifier(ask(SIMPLE), res(say('Cuesta 98.000 pesos.')))).toBe(true);
    expect(basicVerifier(ask(SIMPLE), res(say('   ')))).toBe(false);
    expect(basicVerifier(ask(SIMPLE), res({ role: 'assistant', content: null }))).toBe(false);
    expect(basicVerifier(ask(SIMPLE), res(say('Cuesta 98.000 pesos y además'), 'length'))).toBe(false);
    expect(basicVerifier(ask(SIMPLE), res(say('No tengo esa información en este momento.')))).toBe(false);
    expect(basicVerifier(ask(SIMPLE), res(say('No estoy seguro, pero creo que 90.000.')))).toBe(false);
    const json = ask(SIMPLE, { response_format: { type: 'json_object' } });
    expect(basicVerifier(json, res(say('{"precio":98000}')))).toBe(true);
    expect(basicVerifier(json, res(say('El precio es {"precio":98000}')))).toBe(false);
  });

  it('hito 2: el verificador acepta una petición de herramienta bien formada y rechaza una con JSON roto', () => {
    expect(basicVerifier(ask(SIMPLE), res(callTool('buscar_productos', { consulta: 'v60' })))).toBe(true);
    expect(basicVerifier(ask(SIMPLE), res(callTool('buscar_productos', '{"consulta": "v60"')))).toBe(false);
  });

  it('hito 2: si la respuesta rápida pasa el verificador no se llama al modelo capaz', async () => {
    const { router, smart } = setup({ fast: [say('Cuesta 98.000 pesos.')] }, { verify: basicVerifier });
    const r = await router.chat(ask(SIMPLE));
    expect(r.model).toBe(RAPIDO);
    expect(smart.model.turns).toBe(0);
    expect(router.log[0]).toMatchObject({ picked: 'fast', escalated: false, served: RAPIDO });
  });

  it('hito 2: si no pasa, escala al capaz con la petición original y devuelve su respuesta', async () => {
    const { router, fast, smart } = setup({ fast: [say('No tengo esa información.')], smart: [say('Cuesta 98.000 pesos.')] }, { verify: basicVerifier });
    const r = await router.chat(ask(SIMPLE));
    expect(r.model).toBe(CAPAZ);
    expect(r.message.content).toBe('Cuesta 98.000 pesos.');
    expect(fast.model.turns).toBe(1);
    expect(smart.model.turns).toBe(1);
    // El capaz no ve el intento fallido: recibe lo mismo que recibió el rápido.
    expect(smart.model.last.messages).toEqual(ask(SIMPLE).messages);
    expect(router.log[0]).toMatchObject({ picked: 'fast', escalated: true, served: CAPAZ });
  });

  it('hito 2: lo que el router previo manda al capaz no pasa por el verificador', async () => {
    const verify = vi.fn(() => false);
    const { router, smart } = setup({ smart: [say('No tengo esa información.')] }, { verify });
    const r = await router.chat(ask(COMPLEJA));
    expect(r.model).toBe(CAPAZ);
    expect(verify).not.toHaveBeenCalled();
    expect(smart.model.turns).toBe(1);
  });

  it('hito 2: el verificador puede ser asíncrono (por ejemplo, otra llamada corta a un modelo)', async () => {
    const verify = vi.fn(async () => false);
    const { router } = setup({ fast: [say('Cuesta 98.000 pesos.')], smart: [say('Cuesta 98.000 pesos, con envío gratis.')] }, { verify });
    const r = await router.chat(ask(SIMPLE));
    expect(r.model).toBe(CAPAZ);
    expect(verify).toHaveBeenCalledTimes(1);
  });
});

// ---------- hito 3 ----------

describe('hito 3: respaldo ante errores y tiempos agotados', () => {
  it('hito 3: isRetryable distingue los fallos transitorios de los errores de la petición', () => {
    class APIConnectionError extends Error {}
    class APIUserAbortError extends Error {}
    for (const status of [408, 429, 498, 500, 502, 503]) expect(isRetryable(httpError(status)), String(status)).toBe(true);
    for (const status of [400, 401, 403, 404, 413, 422]) expect(isRetryable(httpError(status)), String(status)).toBe(false);
    expect(isRetryable(new TimeoutError(RAPIDO, 30))).toBe(true);
    expect(isRetryable(new APIConnectionError('fetch failed'))).toBe(true);
    expect(isRetryable(new APIUserAbortError('Request was aborted.'))).toBe(false);
    expect(isRetryable(new DOMException('Aborted', 'AbortError'))).toBe(false);
    expect(isRetryable(new TypeError("Cannot read properties of undefined (reading 'content')"))).toBe(false);
    expect(isRetryable('rate limit')).toBe(false);
  });

  it('hito 3: un 429 del modelo elegido se atiende con el respaldo', async () => {
    const { router, fast, smart, backup } = setup({ fast: [fails(httpError(429))], backup: [say('Cuesta 98.000 pesos.')] });
    const r = await router.chat(ask(SIMPLE));
    expect(r.model).toBe(RESPALDO);
    expect(r.message.content).toBe('Cuesta 98.000 pesos.');
    expect(fast.model.turns).toBe(1);
    expect(backup.model.turns).toBe(1);
    expect(backup.model.last.model).toBe(RESPALDO);
    expect(smart.model.turns).toBe(0);
    expect(router.log[0]).toMatchObject({ picked: 'fast', fallback: true, served: RESPALDO });
  });

  it('hito 3: un modelo que no responde a tiempo se atiende con el respaldo', async () => {
    const { router, fast, backup } = setup({ fast: [say('demasiado tarde')], backup: [say('Cuesta 98.000 pesos.')] }, { timeoutMs: 30 }, { fast: 400 });
    const inicio = performance.now();
    const r = await router.chat(ask(SIMPLE));
    expect(performance.now() - inicio).toBeLessThan(300);
    expect(r.model).toBe(RESPALDO);
    expect(fast.model.turns).toBe(1);
    expect(backup.model.turns).toBe(1);
    expect(router.log[0]).toMatchObject({ fallback: true });
  });

  it('hito 3: un 400 no usa el respaldo: se propaga tal cual', async () => {
    const error = httpError(400);
    const { router, backup } = setup({ fast: [fails(error)], backup: [say('no debería llegar aquí')] });
    await expect(router.chat(ask(SIMPLE))).rejects.toBe(error);
    expect(backup.model.turns).toBe(0);
  });

  it('hito 3: sin respaldo configurado, el error transitorio se propaga', async () => {
    const error = httpError(503);
    const { router } = setup({ smart: [fails(error)] });
    await expect(router.chat(ask(COMPLEJA))).rejects.toBe(error);
  });

  it('hito 3: si el respaldo también falla, se propaga el error del respaldo', async () => {
    const ultimo = httpError(503);
    const { router } = setup({ smart: [fails(httpError(429))], backup: [fails(ultimo)] });
    await expect(router.chat(ask(COMPLEJA))).rejects.toBe(ultimo);
  });
});

// ---------- hito 4 ----------

describe('hito 4: presupuesto por cliente', () => {
  it('hito 4: el gasto de un cliente suma todas las llamadas, también las que no sirvieron', async () => {
    // Duda → clasificador (rápido) → intento rápido que no pasa el verificador → capaz. Tres llamadas para una respuesta.
    const { router, fast, smart } = setup(
      { fast: [say('simple'), say('No tengo esa información.')], smart: [say('Un V60 con filtros es buen regalo.')] },
      { classify: true, verify: basicVerifier },
    );
    const r = await router.chat(ask(DUDOSA), { tenant: 'cli_001' });
    expect(r.model).toBe(CAPAZ);
    expect(fast.responses).toHaveLength(2);
    expect(smart.responses).toHaveLength(1);

    const esperado = fast.cost() + smart.cost();
    expect(esperado).toBeGreaterThan(0);
    expect(router.spent('cli_001')).toBeCloseTo(esperado, 12);
    expect(router.log[0]!.costUSD).toBeCloseTo(esperado, 12);
    expect(router.log[0]).toMatchObject({ tenant: 'cli_001', via: 'classifier', escalated: true });
    // Lo que se devuelve es el `usage` de la llamada que sirvió; el costo real vive en el router.
    expect(costUSD(r.usage, r.model)).toBeLessThan(router.spent('cli_001'));
    expect(router.spent('cli_002')).toBe(0);
  });

  it('hito 4: una llamada atendida por el respaldo se cobra al precio del respaldo', async () => {
    const { router, backup } = setup({ fast: [fails(httpError(503))], backup: [say('Cuesta 98.000 pesos.')] });
    await router.chat(ask(SIMPLE), { tenant: 'cli_001' });
    expect(backup.cost()).toBeGreaterThan(0);
    expect(router.spent('cli_001')).toBeCloseTo(backup.cost(), 12);
  });

  it('hito 4: pasado el límite blando todo va al modelo rápido, sin clasificador ni escalamiento', async () => {
    const { router, fast, smart } = setup(
      { fast: [say('Te ayudo con el reembolso.'), say('No tengo esa información.')], smart: [say('Lamento lo del molino.')] },
      { classify: true, verify: basicVerifier, prices: CAROS, budget: { softUSD: 100, hardUSD: 100_000 } },
    );
    const r1 = await router.chat(ask(COMPLEJA), { tenant: 'cli_001' });
    expect(r1.model).toBe(CAPAZ);
    expect(router.spent('cli_001')).toBeGreaterThanOrEqual(100);

    const r2 = await router.chat(ask(COMPLEJA), { tenant: 'cli_001' });
    expect(r2.model).toBe(RAPIDO);
    const r3 = await router.chat(ask(DUDOSA), { tenant: 'cli_001' });
    expect(r3.model).toBe(RAPIDO);
    // Ni clasificador ni escalamiento: una sola llamada al rápido por petición, aunque la respuesta sea floja.
    expect(r3.message.content).toBe('No tengo esa información.');
    expect(fast.model.turns).toBe(2);
    expect(smart.model.turns).toBe(1);
    expect(router.log.slice(1)).toMatchObject([
      { picked: 'fast', via: 'budget', escalated: false },
      { picked: 'fast', via: 'budget', escalated: false },
    ]);
  });

  it('hito 4: pasado el límite duro la petición se rechaza sin llamar a ningún modelo', async () => {
    const { router, fast, smart } = setup({ fast: [say('Cuesta 98.000 pesos.')] }, { prices: CAROS, budget: { softUSD: 5, hardUSD: 10 } });
    await router.chat(ask(SIMPLE), { tenant: 'cli_001' });
    const gastado = router.spent('cli_001');
    expect(gastado).toBeGreaterThanOrEqual(10);

    const rechazo = router.chat(ask(SIMPLE), { tenant: 'cli_001' });
    await expect(rechazo).rejects.toBeInstanceOf(BudgetExceededError);
    await expect(rechazo).rejects.toMatchObject({ tenant: 'cli_001', spentUSD: gastado, limitUSD: 10 });
    expect(fast.model.turns).toBe(1);
    expect(smart.model.turns).toBe(0);
    expect(router.spent('cli_001')).toBe(gastado);
  });

  it('hito 4: el presupuesto agotado de un cliente no afecta a otro', async () => {
    const { router } = setup({ fast: [say('Cuesta 98.000 pesos.'), say('Cuesta 28.000 pesos.')] }, { prices: CAROS, budget: { softUSD: 5, hardUSD: 10 } });
    await router.chat(ask(SIMPLE), { tenant: 'cli_001' });
    await expect(router.chat(ask(SIMPLE), { tenant: 'cli_001' })).rejects.toBeInstanceOf(BudgetExceededError);
    const r = await router.chat(ask('¿Cuánto cuesta la caja de filtros?'), { tenant: 'cli_002' });
    expect(r.message.content).toBe('Cuesta 28.000 pesos.');
    expect(router.log.map((x) => x.tenant)).toEqual(['cli_001', 'cli_002']);
  });

  it('hito 4: forTenant entrega un ChatClient que runAgent usa sin enterarse del router', async () => {
    const store = createStore();
    const { router, fast, smart } = setup({ fast: [callTool('consultar_pedido', { pedido_id: '4821' }), say('Llega el 3 de diciembre.')] }, { verify: basicVerifier });
    const r = await runAgent({ client: router.forTenant('cli_001'), input: '¿Cuándo llega mi pedido 4821?', tools: storeTools(store) });
    expect(r.output).toContain('3 de diciembre');
    expect(smart.model.turns).toBe(0);
    // Dos pasos del loop, dos peticiones enrutadas, el mismo modelo en ambas: la decisión no cambia a mitad de la tarea.
    expect(router.log.map((x) => x.served)).toEqual([RAPIDO, RAPIDO]);
    expect(router.spent('cli_001')).toBeCloseTo(fast.cost(), 12);
    expect(router.spent()).toBe(0);
  });
});
