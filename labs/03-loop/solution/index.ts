// Lab 3 · Solución de referencia: un loop de agente con herramientas, límites y trazas.
import type { ChatRequest, ChatResponse, Message, ToolCall, ToolMessage, Usage } from '@kit/types';
import { ZERO_USAGE, sumUsage } from '@kit/types';
import { executeToolCall, toSchemas, type Tool } from '@kit/tools';
import type { AgentResult, AgentStep, Limits, LoopState, RunAgentOptions, StopReason } from './types';

export type { AgentResult, AgentStep, Limits, LoopState, RunAgentOptions, StopReason, TraceLine } from './types';
export { describeStep } from './trace';
export { SYSTEM_MOSTRADOR } from './prompt';

export const DEFAULT_MAX_STEPS = 10;

/** Texto con el que se responde un `tool_call` que no llegó a ejecutarse porque la ejecución se canceló. */
export const CANCELLED_RESULT = 'Cancelado: la ejecución se detuvo antes de ejecutar esta herramienta.';

/**
 * Decide, antes de cada llamada al modelo, si el loop debe detenerse.
 * La cancelación va primero: es una orden explícita de quien llama y gana a cualquier límite.
 */
export function checkStop(state: LoopState, limits: Limits): StopReason | null {
  if (state.signal?.aborted) return 'aborted';
  if (state.steps >= limits.maxSteps) return 'max_steps';
  if (state.usage.total_tokens >= limits.maxTotalTokens) return 'max_tokens';
  return null;
}

/**
 * Ejecuta los `tool_calls` de un turno, uno tras otro, y devuelve un mensaje `tool` por cada uno en el mismo orden.
 * Nunca lanza: los errores de las herramientas ya vuelven como texto desde `executeToolCall`.
 * Si la ejecución se cancela a mitad de turno, las llamadas pendientes no se ejecutan, pero se responden
 * igual para que el historial no quede con un `tool_call` sin su resultado.
 */
export async function runToolCalls(calls: ToolCall[], tools: Tool<any>[], signal?: AbortSignal): Promise<ToolMessage[]> {
  const results: ToolMessage[] = [];
  for (const call of calls) {
    if (signal?.aborted) results.push({ role: 'tool', tool_call_id: call.id, content: CANCELLED_RESULT });
    else results.push(await executeToolCall(call, tools, signal));
  }
  return results;
}

export async function runAgent(opts: RunAgentOptions): Promise<AgentResult> {
  const { client, tools = [], signal } = opts;
  const limits: Limits = { maxSteps: opts.maxSteps ?? DEFAULT_MAX_STEPS, maxTotalTokens: opts.maxTotalTokens ?? Infinity };

  const messages: Message[] = [];
  if (opts.system) messages.push({ role: 'system', content: opts.system });
  if (typeof opts.input === 'string') messages.push({ role: 'user', content: opts.input });
  else messages.push(...opts.input);

  const schemas = tools.length ? toSchemas(tools) : undefined;
  let usage: Usage = ZERO_USAGE;
  let steps = 0;
  const finish = (stopReason: StopReason, output = ''): AgentResult => ({ output, messages, steps, usage, stopReason });

  while (true) {
    const stop = checkStop({ steps, usage, signal }, limits);
    if (stop) return finish(stop);

    // 1. Llamar: el modelo recibe una copia del historial completo en cada paso.
    const request: ChatRequest = { model: opts.model, messages: [...messages], tools: schemas, temperature: opts.temperature, signal };
    let res: ChatResponse;
    try {
      res = await client.chat(request);
    } catch (error) {
      // Una cancelación durante la llamada es una forma de terminar, no un fallo. Lo demás se propaga.
      if (signal?.aborted) return finish('aborted');
      throw error;
    }
    steps++;
    usage = sumUsage(usage, res.usage);

    // 2. Anexar la respuesta, tal cual llegó (con sus tool_calls).
    messages.push(res.message);

    // 3. Ejecutar todas las herramientas pedidas y 4. devolver los resultados, antes de volver al modelo.
    const toolResults = await runToolCalls(res.message.tool_calls ?? [], tools, signal);
    messages.push(...toolResults);

    await opts.onStep?.({ index: steps, request, response: res.message, toolResults, usage: res.usage } satisfies AgentStep);

    // 5. Repetir, salvo que el modelo ya no pida herramientas: esa es la respuesta final.
    if (toolResults.length === 0) return finish('done', res.message.content ?? '');
  }
}
