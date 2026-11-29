// Modelo simulado para pruebas. Devuelve respuestas escritas de antemano y registra cada petición.
// Con él puedes probar el loop, las herramientas y los límites de tu agente sin red, sin costo
// y con el mismo resultado en cada ejecución.
import type { AssistantMessage, ChatClient, ChatRequest, ChatResponse, ToolCall } from './types';
import { estimateTokens } from './tokens';

export type ScriptStep = AssistantMessage | ((req: ChatRequest, turn: number) => AssistantMessage);

let contador = 0;
const nuevoId = () => `call_${(++contador).toString(36).padStart(4, '0')}`;

/** Respuesta final de texto. */
export const say = (content: string): AssistantMessage => ({ role: 'assistant', content });

/** El modelo pide una herramienta. */
export const callTool = (name: string, args: unknown = {}, id: string = nuevoId()): AssistantMessage => ({
  role: 'assistant',
  content: null,
  tool_calls: [toolCall(name, args, id)],
});

/** El modelo pide varias herramientas en el mismo turno. */
export const callTools = (...calls: Array<[name: string, args?: unknown]>): AssistantMessage => ({
  role: 'assistant',
  content: null,
  tool_calls: calls.map(([name, args]) => toolCall(name, args ?? {})),
});

/** Construye un `tool_call`. Pasa un string en `args` para simular JSON mal formado. */
export const toolCall = (name: string, args: unknown = {}, id: string = nuevoId()): ToolCall => ({
  id,
  type: 'function',
  function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) },
});

export class ScriptExhaustedError extends Error {
  constructor(public readonly turn: number) {
    super(
      `ScriptedModel: se pidió el turno ${turn + 1} pero el guion solo tiene ${turn}. ` +
        'Tu código llamó al modelo más veces de las esperadas (¿falta una condición de parada?).',
    );
  }
}

export interface ScriptedOptions {
  /** Nombre de modelo que se informa en las respuestas. */
  model?: string;
  /** Si se define, repite este paso cuando el guion se agota en vez de lanzar un error. */
  fallback?: ScriptStep;
  /** Latencia simulada por llamada, en milisegundos. */
  latencyMs?: number;
}

export class ScriptedModel implements ChatClient {
  /** Copia de cada petición recibida, en orden. */
  readonly calls: ChatRequest[] = [];
  private readonly steps: ScriptStep[];

  constructor(
    steps: ScriptStep[],
    private readonly opts: ScriptedOptions = {},
  ) {
    this.steps = [...steps];
  }

  get turns(): number {
    return this.calls.length;
  }

  /** Última petición recibida. */
  get last(): ChatRequest {
    const ultima = this.calls.at(-1);
    if (!ultima) throw new Error('ScriptedModel: todavía no se ha llamado al modelo');
    return ultima;
  }

  async chat(req: ChatRequest): Promise<ChatResponse> {
    if (req.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const turn = this.calls.length;
    const { signal: _signal, ...sinSignal } = req;
    this.calls.push(structuredClone(sinSignal));
    const step = this.steps[turn] ?? this.opts.fallback;
    if (!step) throw new ScriptExhaustedError(turn);
    if (this.opts.latencyMs) await new Promise((r) => setTimeout(r, this.opts.latencyMs));
    const message = structuredClone(typeof step === 'function' ? step(req, turn) : step);
    const prompt_tokens = estimateTokens(req.messages) + estimateTokens(JSON.stringify(req.tools ?? []));
    const completion_tokens = estimateTokens([message]);
    return {
      message,
      finish_reason: message.tool_calls?.length ? 'tool_calls' : 'stop',
      usage: { prompt_tokens, completion_tokens, total_tokens: prompt_tokens + completion_tokens, cached_tokens: 0 },
      model: req.model ?? this.opts.model ?? 'scripted',
      latency_ms: this.opts.latencyMs ?? 0,
    };
  }
}
