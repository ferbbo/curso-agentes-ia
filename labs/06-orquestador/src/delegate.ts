// Hitos 1 y 2. Un subagente con contexto limpio y herramientas restringidas, y la herramienta `delegar` que lanza varios a la vez.
import { z } from 'zod';
import { runAgent } from '@kit/agent';
import { defineTool, type Tool } from '@kit/tools';
import { ZERO_USAGE, type ChatClient } from '@kit/types';
import { DEFAULT_LIMITS, condense, renderBrief, type Brief, type Limits, type SubagentReport, type SubagentType } from './shared';

/**
 * Hito 1. Ejecuta un subagente y devuelve su informe. Nunca lanza.
 *
 * - Corre con `runAgent` del kit: `system` del tipo, `renderBrief(brief, limits)` como único mensaje de entrada,
 *   las herramientas del tipo y `limits.maxStepsPerSubagent` como tope de pasos.
 * - Si termina (`done`), el resumen es su respuesta pasada por `condense` con `limits.maxSummaryChars`.
 * - Si no termina, el resumen lo dice e incluye el motivo de parada (por ejemplo `max_steps`).
 * - Si el cliente lanza un error, devuelve un informe con `stopReason: 'error'`, `steps: 0`, `ZERO_USAGE`
 *   y el mensaje del error en el resumen.
 */
export async function runSubagent(client: ChatClient, type: SubagentType, brief: Brief, limits: Limits = DEFAULT_LIMITS, signal?: AbortSignal): Promise<SubagentReport> {
  throw new Error('TODO(hito 1): lanza el subagente con contexto limpio, herramientas restringidas y tope de pasos');
}

export interface DelegateOptions {
  /** Cliente con el que corren los subagentes. */
  client: ChatClient;
  types: SubagentType[];
  limits?: Limits;
  /** Se llama una vez por subagente terminado, en el orden de los encargos. */
  onReport?: (report: SubagentReport) => void;
}

/**
 * Hito 2. Crea la herramienta `delegar`.
 *
 * - Entrada: `{ encargos: [{ agente, objetivo, formato }] }`, con `agente` restringido a los nombres de `opts.types`.
 * - Lanza todos los encargos a la vez con `runSubagent` y `Promise.all`.
 * - Devuelve un arreglo con `{ agente, objetivo, resumen }` por encargo, en el mismo orden. Nada más sale de aquí.
 * - Lleva la cuenta de subagentes lanzados en toda la ejecución. Si una llamada pide más de los que quedan
 *   (`limits.maxSubagents`), no lanza ninguno y devuelve un texto de error que diga cuántos quedan.
 * - Una lista vacía también devuelve un texto de error.
 */
export function createDelegateTool(opts: DelegateOptions): Tool<{ encargos: Brief[] }> {
  throw new Error('TODO(hito 2): define la herramienta delegar con paralelismo y tope de subagentes');
}
