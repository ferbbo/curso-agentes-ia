// Hitos 1 y 2. Un subagente con contexto limpio y herramientas restringidas, y la herramienta `delegar` que lanza varios a la vez.
import { z } from 'zod';
import { runAgent } from '@kit/agent';
import { defineTool, type Tool } from '@kit/tools';
import { ZERO_USAGE, type ChatClient } from '@kit/types';
import { DEFAULT_LIMITS, condense, renderBrief, type Brief, type Limits, type SubagentReport, type SubagentType } from './shared';

export async function runSubagent(client: ChatClient, type: SubagentType, brief: Brief, limits: Limits = DEFAULT_LIMITS, signal?: AbortSignal): Promise<SubagentReport> {
  const informe = { agente: brief.agente, objetivo: brief.objetivo };
  try {
    // Contexto limpio: el system del tipo y el encargo. Nada del historial de quien delega.
    const r = await runAgent({
      client,
      system: type.system,
      input: renderBrief(brief, limits),
      tools: type.tools,
      maxSteps: limits.maxStepsPerSubagent,
      signal,
    });
    // Del subagente solo sale un resumen acotado. Sus mensajes y resultados de herramientas se quedan aquí.
    const resumen =
      r.stopReason === 'done'
        ? condense(r.output, limits.maxSummaryChars)
        : `No terminó (${r.stopReason}) tras ${r.steps} pasos. Reformula el encargo en algo más acotado.`;
    return { ...informe, resumen, steps: r.steps, stopReason: r.stopReason, usage: r.usage };
  } catch (e) {
    return { ...informe, resumen: `Error del subagente: ${e instanceof Error ? e.message : String(e)}`, steps: 0, stopReason: 'error', usage: ZERO_USAGE };
  }
}

export interface DelegateOptions {
  /** Cliente con el que corren los subagentes. */
  client: ChatClient;
  types: SubagentType[];
  limits?: Limits;
  /** Se llama una vez por subagente terminado, en el orden de los encargos. */
  onReport?: (report: SubagentReport) => void;
}

export function createDelegateTool(opts: DelegateOptions): Tool<{ encargos: Brief[] }> {
  const limits = opts.limits ?? DEFAULT_LIMITS;
  const nombres = opts.types.map((t) => t.name) as [string, ...string[]];
  let lanzados = 0; // el tope es por ejecución: vive en la clausura, no en cada llamada

  return defineTool({
    name: 'delegar',
    description:
      'Lanza subagentes que trabajan a la vez, cada uno con un encargo independiente, y devuelve el resumen de cada uno. ' +
      `El subagente no ve esta conversación: el objetivo debe traer todos los datos necesarios. Máximo ${limits.maxSubagents} subagentes por ejecución.`,
    input: z.object({
      encargos: z.array(
        z.object({
          agente: z.enum(nombres).describe('Tipo de subagente'),
          objetivo: z.string().describe('Qué debe averiguar, con todos los datos necesarios (números de pedido, productos)'),
          formato: z.string().describe('Cómo debe responder, por ejemplo "una frase con estado y fecha"'),
        }),
      ),
    }),
    execute: async ({ encargos }, ctx) => {
      if (encargos.length === 0) return 'Error: la lista de encargos está vacía. Envía al menos uno.';
      const quedan = limits.maxSubagents - lanzados;
      if (encargos.length > quedan) {
        return `Error: pediste ${encargos.length} subagentes y quedan ${quedan} de ${limits.maxSubagents}. Agrupa o prioriza los encargos y vuelve a llamar, o responde con lo que ya tienes.`;
      }
      lanzados += encargos.length;
      // El paralelismo está aquí, en el código: no depende de que el modelo emita varios tool_calls en un turno.
      const reports = await Promise.all(
        encargos.map((brief) => runSubagent(opts.client, opts.types.find((t) => t.name === brief.agente)!, brief, limits, ctx.signal)),
      );
      for (const r of reports) opts.onReport?.(r);
      return reports.map(({ agente, objetivo, resumen }) => ({ agente, objetivo, resumen }));
    },
  });
}
