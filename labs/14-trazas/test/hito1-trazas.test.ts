import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SpanKind, SpanStatusCode } from '@opentelemetry/api';
import { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base';
import { runAgent } from '@kit/agent';
import { ScriptedModel, callTool, say } from '@kit/scripted';
import { createStore } from '@kit/fixtures/store';
import { storeTools } from '@kit/store-tools';
import { costUSD } from '@kit/pricing';
import type { ChatClient } from '@kit/types';
import { disableContextPropagation, enableContextPropagation } from '../src/context';
import { HttpError } from '../src/errors';
import { costByCustomer } from '../src/report';
import { ATTR } from '../src/semconv';
import { TracedClient, traceRun, traceTool } from '../src/tracing';

// En las versiones 2.x el procesador se pasa al construir el proveedor (ya no existe addSpanProcessor).
const exporter = new InMemorySpanExporter();
const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] });
const tracer = provider.getTracer('lab14');
const spans = () => exporter.getFinishedSpans();
const span = (prefijo: string) => {
  const s = spans().find((x) => x.name.startsWith(prefijo));
  if (!s) throw new Error(`No hay ningún span que empiece por "${prefijo}". Spans: ${spans().map((x) => x.name).join(', ') || '(ninguno)'}`);
  return s;
};

const MODELO = 'openai/gpt-oss-20b';
const PREGUNTA = 'Soy Laura, mi celular es +57 300 555 0101. ¿Cuándo llega el pedido 4821?';

beforeAll(() => enableContextPropagation());
afterAll(() => disableContextPropagation());
beforeEach(() => exporter.reset());

describe('hito 1: trazas', () => {
  it('hito 1: cada llamada al modelo emite un span chat con modelo y tokens', async () => {
    const modelo = new ScriptedModel([say('Llega el 3 de diciembre.')]);
    const res = await new TracedClient(modelo, tracer).chat({ model: MODELO, messages: [{ role: 'user', content: PREGUNTA }] });

    expect(spans()).toHaveLength(1);
    const s = span('chat');
    expect(s.name).toBe(`chat ${MODELO}`);
    expect(s.kind).toBe(SpanKind.CLIENT);
    expect(s.ended).toBe(true);
    expect(s.attributes).toMatchObject({
      [ATTR.operation]: 'chat',
      [ATTR.provider]: 'groq',
      [ATTR.requestModel]: MODELO,
      [ATTR.responseModel]: MODELO,
      [ATTR.inputTokens]: res.usage.prompt_tokens,
      [ATTR.outputTokens]: res.usage.completion_tokens,
      [ATTR.finishReasons]: ['stop'],
    });
  });

  it('hito 1: por defecto el span no lleva el contenido del prompt ni de la respuesta', async () => {
    const modelo = new ScriptedModel([say('Llega el 3 de diciembre.')]);
    await new TracedClient(modelo, tracer).chat({ model: MODELO, messages: [{ role: 'user', content: PREGUNTA }] });

    const volcado = JSON.stringify(span('chat').attributes);
    expect(volcado).not.toContain('555 0101');
    expect(volcado).not.toContain('3 de diciembre');
    expect(span('chat').attributes).not.toHaveProperty([ATTR.inputMessages]);
  });

  it('hito 1: con captureContent el contenido pasa antes por redact', async () => {
    const modelo = new ScriptedModel([say('Te escribo al +57 300 555 0101.')]);
    const redact = (t: string) => t.replace(/\+57[\d ]{10,13}/g, '[telefono]');
    await new TracedClient(modelo, tracer, { captureContent: true, redact }).chat({ model: MODELO, messages: [{ role: 'user', content: PREGUNTA }] });

    const a = span('chat').attributes;
    expect(String(a[ATTR.inputMessages])).toContain('¿Cuándo llega el pedido 4821?');
    expect(String(a[ATTR.inputMessages])).toContain('[telefono]');
    expect(String(a[ATTR.outputMessages])).toContain('[telefono]');
    expect(JSON.stringify(a)).not.toContain('555 0101');
  });

  it('hito 1: un error del modelo cierra el span con estado ERROR y error.type', async () => {
    const roto: ChatClient = { chat: async () => Promise.reject(new HttpError(503, 'sobrecarga')) };
    await expect(new TracedClient(roto, tracer).chat({ model: MODELO, messages: [] })).rejects.toBeInstanceOf(HttpError);

    const s = span('chat');
    expect(s.ended).toBe(true);
    expect(s.status.code).toBe(SpanStatusCode.ERROR);
    expect(s.attributes[ATTR.errorType]).toBe('503');
    expect(s.events.map((e) => e.name)).toContain('exception');
  });

  it('hito 1: cada herramienta emite un span execute_tool con nombre e id de llamada, sin argumentos', async () => {
    const tools = storeTools(createStore()).map((t) => traceTool(t, tracer));
    const modelo = new ScriptedModel([callTool('consultar_pedido', { pedido_id: '4821' }, 'call_abc'), say('En tránsito.')]);
    await runAgent({ client: modelo, input: PREGUNTA, tools });

    const s = span('execute_tool');
    expect(s.name).toBe('execute_tool consultar_pedido');
    expect(s.kind).toBe(SpanKind.INTERNAL);
    expect(s.attributes).toMatchObject({ [ATTR.operation]: 'execute_tool', [ATTR.toolName]: 'consultar_pedido', [ATTR.toolCallId]: 'call_abc' });
    expect(JSON.stringify(s.attributes)).not.toContain('4821');
    expect(tools.map((t) => t.name)).toEqual(storeTools(createStore()).map((t) => t.name));
  });

  it('hito 1: una herramienta que falla deja su span en ERROR y el agente sigue', async () => {
    const tools = storeTools(createStore()).map((t) => traceTool(t, tracer));
    const modelo = new ScriptedModel([callTool('cancelar_pedido', { pedido_id: '4821' }), say('No se puede cancelar: ya va en camino.')]);
    const r = await runAgent({ client: modelo, input: 'Cancela el 4821', tools });

    expect(r.stopReason).toBe('done');
    expect(span('execute_tool').status.code).toBe(SpanStatusCode.ERROR);
    expect(span('execute_tool').attributes[ATTR.errorType]).toBe('StoreError');
  });

  it('hito 1: los spans de modelo y herramientas cuelgan del span invoke_agent de la conversación', async () => {
    const tools = storeTools(createStore()).map((t) => traceTool(t, tracer));
    const modelo = new ScriptedModel([callTool('consultar_pedido', { pedido_id: '4821' }), say('En tránsito.')]);
    const client = new TracedClient(modelo, tracer);
    const r = await traceRun(tracer, { agent: 'mostrador', conversationId: 'conv_77', customerId: 'cli_001' }, () =>
      runAgent({ client, model: MODELO, input: PREGUNTA, tools }),
    );

    expect(r.output).toBe('En tránsito.');
    const raiz = span('invoke_agent');
    expect(raiz.name).toBe('invoke_agent mostrador');
    expect(raiz.parentSpanContext).toBeUndefined();
    expect(raiz.attributes).toMatchObject({ [ATTR.operation]: 'invoke_agent', [ATTR.agentName]: 'mostrador', [ATTR.conversationId]: 'conv_77', [ATTR.customerId]: 'cli_001' });
    const hijos = spans().filter((s) => s !== raiz);
    expect(hijos.map((s) => s.name)).toEqual([`chat ${MODELO}`, 'execute_tool consultar_pedido', `chat ${MODELO}`]);
    for (const h of hijos) {
      expect(h.spanContext().traceId).toBe(raiz.spanContext().traceId);
      expect(h.parentSpanContext?.spanId).toBe(raiz.spanContext().spanId);
    }
  });

  it('hito 1: el costo queda en cada span chat y se puede sumar por cliente', async () => {
    const turno = async (customerId: string, conversationId: string) => {
      const modelo = new ScriptedModel([say('Hola, ¿en qué te ayudo?')]);
      const client = new TracedClient(modelo, tracer);
      const r = await traceRun(tracer, { agent: 'mostrador', conversationId, customerId }, () => runAgent({ client, model: MODELO, input: 'Hola' }));
      return costUSD(r.usage, MODELO);
    };
    const a1 = await turno('cli_001', 'conv_1');
    const a2 = await turno('cli_001', 'conv_2');
    const b = await turno('cli_002', 'conv_3');

    expect(a1).toBeGreaterThan(0);
    expect(span('chat').attributes[ATTR.costUsd]).toBeCloseTo(a1, 12);
    const porCliente = costByCustomer(spans());
    expect(porCliente.cli_001).toBeCloseTo(a1 + a2, 12);
    expect(porCliente.cli_002).toBeCloseTo(b, 12);
  });
});
