// Hitos 4 y 5. Un loop que guarda un checkpoint después de cada paso, se reanuda desde el último y detecta bucles.
import type { ChatClient, Message, ToolCall, Usage } from '@kit/types';
import { ZERO_USAGE, sumUsage } from '@kit/types';
import { executeToolCall, toSchemas, type Tool } from '@kit/tools';
import { signatureOfRaw } from './canonical';
import type { Checkpoint, CheckpointStore } from './stores';

export type DurableStop = 'done' | 'max_steps' | 'loop';

export interface DurableOptions {
  /** Identidad de la ejecución. Con el mismo `runId`, una segunda llamada continúa la primera. */
  runId: string;
  client: ChatClient;
  checkpoints: CheckpointStore;
  model?: string;
  system?: string;
  input: string;
  tools?: Tool<any>[];
  maxSteps?: number;
  /** La misma herramienta con los mismos argumentos, pedida esta cantidad de veces, detiene la ejecución. */
  maxRepeats?: number;
}

export interface DurableResult {
  output: string;
  messages: Message[];
  steps: number;
  usage: Usage;
  stopReason: DurableStop;
  /** `true` si la ejecución partió de un checkpoint y no de cero. */
  resumed: boolean;
  /** Firma de la llamada repetida, cuando `stopReason` es `loop`. */
  loop?: string;
}

/** `tool_calls` del último mensaje del asistente que todavía no tienen su mensaje `tool`. */
export function pendingCalls(messages: Message[]): ToolCall[] {
  const i = messages.findLastIndex((m) => m.role === 'assistant');
  const last = messages[i];
  if (!last || last.role !== 'assistant' || !last.tool_calls?.length) return [];
  const answered = new Set(messages.slice(i + 1).flatMap((m) => (m.role === 'tool' ? [m.tool_call_id] : [])));
  return last.tool_calls.filter((c) => !answered.has(c.id));
}

/** Firma de la primera llamada (herramienta + argumentos) que el modelo ha pedido `maxRepeats` veces, o `undefined`. */
export function findLoop(messages: Message[], maxRepeats: number): string | undefined {
  const veces = new Map<string, number>();
  for (const m of messages) {
    if (m.role !== 'assistant') continue;
    for (const c of m.tool_calls ?? []) {
      const firma = signatureOfRaw(c.function.name, c.function.arguments);
      const n = (veces.get(firma) ?? 0) + 1;
      veces.set(firma, n);
      if (n >= maxRepeats) return firma;
    }
  }
  return undefined;
}

export async function runDurable(opts: DurableOptions): Promise<DurableResult> {
  const { runId, client, checkpoints, tools = [], maxSteps = 10, maxRepeats = 3 } = opts;
  const saved = await checkpoints.load(runId);
  const state: Checkpoint = saved ?? {
    runId,
    messages: [...(opts.system ? [{ role: 'system' as const, content: opts.system }] : []), { role: 'user' as const, content: opts.input }],
    steps: 0,
    usage: ZERO_USAGE,
  };
  const schemas = tools.length ? toSchemas(tools) : undefined;
  const end = (stopReason: DurableStop, extra: Partial<DurableResult> = {}): DurableResult => ({
    output: '',
    messages: state.messages,
    steps: state.steps,
    usage: state.usage,
    stopReason,
    resumed: saved !== undefined,
    ...extra,
  });

  // El siguiente movimiento se deduce siempre de los mensajes guardados, nunca de variables locales:
  // por eso el mismo código sirve para empezar y para reanudar.
  while (true) {
    const loop = findLoop(state.messages, maxRepeats);
    if (loop) return end('loop', { loop });

    for (const call of pendingCalls(state.messages)) {
      state.messages.push(await executeToolCall(call, tools));
      await checkpoints.save(state);
    }

    const last = state.messages.at(-1);
    if (last?.role === 'assistant') return end('done', { output: last.content ?? '' });
    if (state.steps >= maxSteps) return end('max_steps');

    const res = await client.chat({ model: opts.model, messages: [...state.messages], tools: schemas });
    state.steps++;
    state.usage = sumUsage(state.usage, res.usage);
    state.messages.push(res.message);
    await checkpoints.save(state);
  }
}
