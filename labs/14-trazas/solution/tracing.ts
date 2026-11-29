// Hito 1. Spans de OpenTelemetry para el modelo, las herramientas y la ejecución completa.
import { SpanKind, SpanStatusCode, type Span, type SpanOptions, type Tracer } from '@opentelemetry/api';
import type { ChatClient, ChatRequest, ChatResponse } from '@kit/types';
import type { Tool } from '@kit/tools';
import { costUSD } from '@kit/pricing';
import { ATTR, OP } from './semconv';
import { statusOf } from './errors';

export interface TraceOptions {
  /** Valor de `gen_ai.provider.name`. */
  provider?: string;
  /** Si es `true`, el span incluye mensajes de entrada y salida. Apagado por defecto: llevan datos personales. */
  captureContent?: boolean;
  /** Enmascara el contenido antes de escribirlo en el span. Solo se usa con `captureContent`. */
  redact?: (text: string) => string;
}

export interface RunInfo {
  /** Nombre del agente (baja cardinalidad): `mostrador`. */
  agent: string;
  /** Id real de la conversación. */
  conversationId: string;
  /** A quién se le atribuye el costo. */
  customerId?: string;
}

/**
 * Ejecuta `fn` dentro de un span activo. El span se cierra siempre; si `fn` lanza, queda con estado ERROR,
 * la excepción registrada y `error.type` (el estado HTTP si lo hay, o el nombre de la clase), y el error se relanza.
 */
export function inSpan<T>(tracer: Tracer, name: string, options: SpanOptions, fn: (span: Span) => Promise<T>): Promise<T> {
  return tracer.startActiveSpan(name, options, async (span) => {
    try {
      return await fn(span);
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e));
      span.recordException(err);
      span.setStatus({ code: SpanStatusCode.ERROR, message: err.message });
      span.setAttribute(ATTR.errorType, String(statusOf(e) ?? err.constructor.name));
      throw e;
    } finally {
      span.end();
    }
  });
}

/** Envuelve cualquier `ChatClient` y emite un span `chat <modelo>` por llamada. */
export class TracedClient implements ChatClient {
  constructor(
    private readonly inner: ChatClient,
    private readonly tracer: Tracer,
    private readonly opts: TraceOptions = {},
  ) {}

  chat(req: ChatRequest): Promise<ChatResponse> {
    const { provider = 'groq', captureContent = false, redact = (t: string) => t } = this.opts;
    const name = req.model ? `${OP.chat} ${req.model}` : OP.chat;
    const attributes = { [ATTR.operation]: OP.chat, [ATTR.provider]: provider, ...(req.model ? { [ATTR.requestModel]: req.model } : {}) };
    return inSpan(this.tracer, name, { kind: SpanKind.CLIENT, attributes }, async (span) => {
      const res = await this.inner.chat(req);
      span.setAttributes({
        [ATTR.responseModel]: res.model,
        [ATTR.finishReasons]: [res.finish_reason],
        [ATTR.inputTokens]: res.usage.prompt_tokens,
        [ATTR.outputTokens]: res.usage.completion_tokens,
        [ATTR.cacheReadTokens]: res.usage.cached_tokens ?? 0,
        [ATTR.costUsd]: costUSD(res.usage, res.model),
      });
      if (captureContent) {
        span.setAttribute(ATTR.inputMessages, redact(JSON.stringify(req.messages)));
        span.setAttribute(ATTR.outputMessages, redact(JSON.stringify([res.message])));
      }
      return res;
    });
  }
}

/** Devuelve la misma herramienta, pero cada ejecución queda en un span `execute_tool <nombre>`. Sin argumentos ni resultado. */
export function traceTool<I>(tool: Tool<I>, tracer: Tracer): Tool<I> {
  return {
    ...tool,
    execute: (input, ctx) =>
      inSpan(
        tracer,
        `${OP.tool} ${tool.name}`,
        { kind: SpanKind.INTERNAL, attributes: { [ATTR.operation]: OP.tool, [ATTR.toolName]: tool.name, [ATTR.toolCallId]: ctx.callId } },
        async () => tool.execute(input, ctx),
      ),
  };
}

/** Span raíz de una ejecución del agente: `invoke_agent <agente>`. Todo lo que ocurra dentro de `fn` cuelga de él. */
export function traceRun<T>(tracer: Tracer, info: RunInfo, fn: () => Promise<T>): Promise<T> {
  const attributes = {
    [ATTR.operation]: OP.agent,
    [ATTR.agentName]: info.agent,
    [ATTR.conversationId]: info.conversationId,
    ...(info.customerId ? { [ATTR.customerId]: info.customerId } : {}),
  };
  return inSpan(tracer, `${OP.agent} ${info.agent}`, { kind: SpanKind.INTERNAL, attributes }, fn);
}
