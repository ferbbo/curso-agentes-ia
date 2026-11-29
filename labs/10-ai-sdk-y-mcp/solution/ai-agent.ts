// Hito 1: el agente de Mostrador con Vercel AI SDK 7.
// El loop ya no es tuyo: `generateText` llama al modelo, ejecuta las herramientas y repite
// hasta que el modelo responde sin pedir herramientas o se cumple `stopWhen`.
import { generateText, isStepCount, tool, type LanguageModel, type StepResult, type ToolSet } from 'ai';
import type { Tool } from '@kit/tools';
import type { RunSummary } from './scenario';

export interface AiSdkRunOptions {
  /** Un modelo del AI SDK: `groq('openai/gpt-oss-20b')` en vivo, `MockLanguageModelV4` en las pruebas. */
  model: LanguageModel;
  system?: string;
  input: string;
  /** Las mismas herramientas del kit que usa `runAgent`. */
  tools: Tool<any>[];
  /** Tope de llamadas al modelo. Por defecto, 10 (igual que el loop del kit). */
  maxSteps?: number;
  signal?: AbortSignal;
  /** Se llama al terminar cada paso; sirve para imprimir trazas. */
  onStep?: (step: StepResult<ToolSet>) => void | Promise<void>;
}

/** Adaptador: una herramienta del kit (nombre, descripción, esquema Zod, execute) pasa a ser un `tool(...)` del AI SDK. */
export function toAiTools(tools: Tool<any>[]): ToolSet {
  return Object.fromEntries(
    tools.map((t) => [
      t.name,
      tool({
        description: t.description,
        inputSchema: t.input,
        // El SDK serializa el resultado al armar el siguiente mensaje, no al terminar `execute`.
        // Sin la copia, una herramienta que devuelve un objeto vivo de la tienda mostraría cambios posteriores.
        execute: async (input, { toolCallId, abortSignal }) =>
          structuredClone(await t.execute(input, { callId: toolCallId, signal: abortSignal })),
      }),
    ]),
  );
}

export async function runWithAiSdk(opts: AiSdkRunOptions): Promise<RunSummary> {
  const result = await generateText({
    model: opts.model,
    instructions: opts.system,
    prompt: opts.input,
    tools: toAiTools(opts.tools),
    // Sin `stopWhen`, `generateText` hace un solo paso: pide la herramienta y no vuelve al modelo.
    stopWhen: isStepCount(opts.maxSteps ?? 10),
    // Por defecto el SDK ejecuta en paralelo las llamadas de un mismo turno. Con herramientas que
    // escriben, el orden importa: una a la vez, en el orden en que el modelo las pidió.
    toolCallConcurrency: 1,
    abortSignal: opts.signal,
    onStepEnd: opts.onStep,
  });
  const { usage } = result;
  const prompt_tokens = usage.inputTokens ?? 0;
  const completion_tokens = usage.outputTokens ?? 0;
  return {
    output: result.text,
    steps: result.steps.length,
    // `finishReason` describe solo la última llamada; `stoppedBy` dice quién terminó el loop.
    stopReason: result.stoppedBy === 'stop-condition' ? 'max_steps' : 'done',
    usage: {
      prompt_tokens,
      completion_tokens,
      total_tokens: usage.totalTokens ?? prompt_tokens + completion_tokens,
      cached_tokens: usage.inputTokenDetails.cacheReadTokens ?? 0,
    },
  };
}
