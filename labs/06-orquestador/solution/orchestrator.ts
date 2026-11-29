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

export async function runOrchestrator(opts: OrchestratorOptions): Promise<OrchestratorResult> {
  const limits = opts.limits ?? DEFAULT_LIMITS;
  const reports: SubagentReport[] = [];
  const delegar = createDelegateTool({
    client: opts.workerClient ?? opts.client,
    types: opts.types,
    limits,
    onReport: (r) => {
      reports.push(r);
      opts.onReport?.(r);
    },
  });

  // El orquestador no recibe las herramientas de la tienda: si las tuviera, haría el trabajo él mismo y llenaría su contexto.
  const r = await runAgent({
    client: opts.client,
    system: orchestratorSystem(opts.types, limits),
    input: opts.input,
    tools: [delegar],
    maxSteps: limits.maxOrchestratorSteps,
  });

  return {
    output: r.output,
    stopReason: r.stopReason,
    steps: r.steps,
    reports,
    messages: r.messages,
    usage: { orchestrator: r.usage, workers: reports.reduce((suma, x) => sumUsage(suma, x.usage), ZERO_USAGE) },
  };
}
