// Hito 3. El orquestador: un agente cuya única herramienta es `delegar` y que sintetiza con los resúmenes.
import { runAgent } from '@kit/agent';
import { ZERO_USAGE, sumUsage, type ChatClient } from '@kit/types';
import { createDelegateTool } from './delegate';
import { DEFAULT_LIMITS, orchestratorSystem, type Limits, type OrchestratorResult, type SubagentReport, type SubagentType } from './shared';

export interface OrchestratorOptions {
  /** Cliente del orquestador. */
  client: ChatClient;
  /** Cliente de los subagentes. Por defecto, el mismo. */
  workerClient?: ChatClient;
  types: SubagentType[];
  input: string;
  limits?: Limits;
  onReport?: (report: SubagentReport) => void;
}

/**
 * Ejecuta el orquestador con `runAgent` del kit.
 *
 * - System: `orchestratorSystem(types, limits)`. Herramientas: solo `delegar` (creada con `createDelegateTool`,
 *   usando `workerClient` para los subagentes). Tope de pasos: `limits.maxOrchestratorSteps`.
 * - Reúne los informes de los subagentes con `onReport` y los devuelve en `reports`.
 * - `usage.orchestrator` es el uso del loop del orquestador; `usage.workers`, la suma del uso de los informes.
 */
export async function runOrchestrator(opts: OrchestratorOptions): Promise<OrchestratorResult> {
  throw new Error('TODO(hito 3): arma el orquestador con delegar como única herramienta');
}
