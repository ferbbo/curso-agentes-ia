// Hito 1. Spans de OpenTelemetry para el modelo, las herramientas y la ejecución completa.
//
// Dado: los tipos, los nombres de atributos (./semconv) y el gestor de contexto (./context).
// Tú escribes: inSpan, TracedClient.chat, traceTool y traceRun.
import { type Span, type SpanOptions, type Tracer } from '@opentelemetry/api';
import type { ChatClient, ChatRequest, ChatResponse } from '@kit/types';
import type { Tool } from '@kit/tools';

export interface TraceOptions {
  /** Valor de `gen_ai.provider.name`. Por defecto, 'groq'. */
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
 * Ejecuta `fn` dentro de un span activo (`tracer.startActiveSpan`). El span se cierra siempre; si `fn` lanza,
 * queda con estado ERROR, la excepción registrada y `error.type` (el estado HTTP si lo hay —usa `statusOf` de ./errors—
 * o el nombre de la clase del error), y el error se relanza.
 */
export function inSpan<T>(tracer: Tracer, name: string, options: SpanOptions, fn: (span: Span) => Promise<T>): Promise<T> {
  throw new Error('TODO(hito 1): abre un span activo, ejecuta fn, registra el error si lo hay y cierra el span siempre');
}

/**
 * Envuelve cualquier `ChatClient` y emite un span `chat <modelo>` (kind CLIENT) por llamada.
 * Antes de llamar: operación, proveedor y modelo pedido. Después: modelo que respondió, finish_reasons,
 * tokens de entrada, de salida y de caché, y el costo (`costUSD` de @kit/pricing) en `mostrador.cost.usd`.
 * El contenido de los mensajes solo se escribe con `captureContent`, y pasando por `redact`.
 */
export class TracedClient implements ChatClient {
  constructor(
    private readonly inner: ChatClient,
    private readonly tracer: Tracer,
    private readonly opts: TraceOptions = {},
  ) {}

  chat(req: ChatRequest): Promise<ChatResponse> {
    throw new Error('TODO(hito 1): llama a this.inner.chat dentro de un span chat con los atributos gen_ai.*');
  }
}

/**
 * Devuelve la misma herramienta, pero cada ejecución queda en un span `execute_tool <nombre>` (kind INTERNAL)
 * con el nombre de la herramienta y el id de la llamada (`ctx.callId`). Sin argumentos ni resultado.
 */
export function traceTool<I>(tool: Tool<I>, tracer: Tracer): Tool<I> {
  throw new Error('TODO(hito 1): devuelve una copia de la herramienta cuyo execute corre dentro de un span');
}

/** Span raíz de una ejecución del agente: `invoke_agent <agente>` (kind INTERNAL). Todo lo que ocurra dentro de `fn` cuelga de él. */
export function traceRun<T>(tracer: Tracer, info: RunInfo, fn: () => Promise<T>): Promise<T> {
  throw new Error('TODO(hito 1): ejecuta fn dentro del span raíz con agente, conversación y cliente');
}
