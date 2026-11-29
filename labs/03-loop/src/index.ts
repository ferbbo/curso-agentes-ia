// Lab 3 · Tu propio runAgent. Aquí escribes el loop; los tipos (types.ts) y el system prompt (prompt.ts) vienen hechos.
// Guía paso a paso: página «Lab 3. Tu propio runAgent» del curso.
// Los imports ya están completos: no necesitas ninguno más (y no uses @kit/agent, que es un loop ya resuelto).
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
 * Hito 3. Decide, antes de cada llamada al modelo, si el loop debe detenerse y por qué.
 * Devuelve `null` si puede continuar.
 */
export function checkStop(state: LoopState, limits: Limits): StopReason | null {
  throw new Error('TODO(hito 3): devuelve aborted, max_steps, max_tokens o null según el estado y los límites');
}

/**
 * Hito 2. Ejecuta los `tool_calls` de un turno y devuelve un mensaje `tool` por cada uno, en el mismo orden.
 * Lo dado solo sabe atender turnos con una llamada, que es lo que necesita el hito 1.
 * Hito 3: si `signal` ya está abortada, las llamadas pendientes no se ejecutan y se responden con `CANCELLED_RESULT`.
 */
export async function runToolCalls(calls: ToolCall[], tools: Tool<any>[], signal?: AbortSignal): Promise<ToolMessage[]> {
  if (calls.length > 1) throw new Error('TODO(hito 2): responde todos los tool_calls del turno, en orden');
  const [call] = calls;
  return call ? [await executeToolCall(call, tools, signal)] : [];
}

/**
 * Hito 1: el loop básico. Hitos 3 y 4: límites, consumo acumulado y `onStep`.
 * Usa `runToolCalls` para ejecutar las herramientas y `toSchemas` (de `@kit/tools`) para describirlas al modelo.
 */
export async function runAgent(opts: RunAgentOptions): Promise<AgentResult> {
  throw new Error('TODO(hito 1): llamar al modelo, anexar su respuesta, ejecutar herramientas, anexar resultados y repetir');
}
