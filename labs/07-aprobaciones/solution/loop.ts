// Loop de agente con aprobaciones: las acciones de riesgo no se ejecutan sin una decisión.
// Todo el progreso vive en un estado que es JSON puro; `resume` lo recibe de vuelta y sigue.
import { ZERO_USAGE, sumUsage, type Message, type ToolCall, type ToolMessage } from '@kit/types';
import { executeToolCall, toSchemas, type Tool } from '@kit/tools';
import type { ApprovalInbox } from './inbox';
import type { Decision, Deps, PausedState, RunOptions, RunState, Verdict } from './types';

/** Los `tool_calls` del último mensaje del asistente que todavía no tienen su mensaje `tool`, en orden. */
export function unanswered(messages: Message[]): ToolCall[] {
  const i = messages.findLastIndex((m) => m.role === 'assistant');
  const last = messages[i];
  if (!last || last.role !== 'assistant' || !last.tool_calls) return [];
  const answered = new Set(messages.slice(i + 1).flatMap((m) => (m.role === 'tool' ? [m.tool_call_id] : [])));
  return last.tool_calls.filter((c) => !answered.has(c.id));
}

/**
 * Lee un `tool_call` como lo haría `executeToolCall`: busca la herramienta y valida los argumentos con su esquema.
 * Devuelve `null` si la llamada no es ejecutable (herramienta inexistente, JSON roto o argumentos inválidos).
 */
export function readCall(call: ToolCall, tools: Tool<any>[]): { tool: Tool<any>; args: Record<string, unknown> } | null {
  const tool = tools.find((t) => t.name === call.function.name);
  if (!tool) return null;
  try {
    const parsed = tool.input.safeParse(JSON.parse(call.function.arguments || '{}'));
    return parsed.success ? { tool, args: parsed.data as Record<string, unknown> } : null;
  } catch {
    return null;
  }
}

/** La política solo opina sobre llamadas ejecutables. Una inválida no tiene efectos: vuelve al modelo como error y no molesta a nadie. */
function judge(call: ToolCall, deps: Deps): Verdict {
  const read = readCall(call, deps.tools);
  return read ? deps.policy({ name: read.tool.name, args: read.args }, read.tool) : { requiresApproval: false, reason: '' };
}

/** Avanza hasta terminar, agotar los pasos o encontrar una acción que necesita a una persona. */
async function advance(progress: Pick<PausedState, 'messages' | 'steps' | 'usage'>, deps: Deps): Promise<RunState> {
  const { client, tools, maxSteps = 8 } = deps;
  const messages = [...progress.messages];
  let { steps, usage } = progress;

  while (true) {
    // 1. Antes de volver al modelo, toda llamada pendiente recibe respuesta o detiene la ejecución.
    for (const call of unanswered(messages)) {
      const verdict = judge(call, deps);
      if (verdict.requiresApproval) {
        return { status: 'paused', messages, steps, usage, pending: { call, reason: verdict.reason } };
      }
      messages.push(await executeToolCall(call, tools));
    }

    // 2. Si lo último es una respuesta de texto del asistente, terminó.
    const last = messages.at(-1);
    if (last?.role === 'assistant') return { status: 'done', output: last.content ?? '', messages, steps, usage };
    if (steps >= maxSteps) return { status: 'max_steps', output: '', messages, steps, usage };

    // 3. Siguiente turno del modelo.
    const res = await client.chat({ model: deps.model, messages: [...messages], tools: toSchemas(tools) });
    steps++;
    usage = sumUsage(usage, res.usage);
    messages.push(res.message);
  }
}

export function runWithApprovals(opts: RunOptions): Promise<RunState> {
  const messages: Message[] = [];
  if (opts.system) messages.push({ role: 'system', content: opts.system });
  messages.push({ role: 'user', content: opts.input });
  return advance({ messages, steps: 0, usage: ZERO_USAGE }, opts);
}

/** Convierte la decisión de la persona en el mensaje `tool` que responde a la llamada pendiente. */
async function settle(call: ToolCall, decision: Decision, tools: Tool<any>[]): Promise<ToolMessage> {
  if (decision.type === 'approve') return executeToolCall(call, tools);
  if (decision.type === 'reject') {
    return {
      role: 'tool',
      tool_call_id: call.id,
      content: `Acción rechazada por ${decision.by}. Motivo: ${decision.reason}. No se ejecutó. No la intentes de nuevo: explícale la situación al cliente u ofrece una alternativa.`,
    };
  }
  // Editar: se ejecuta con los argumentos de la persona, que pasan por la misma validación que los del modelo.
  const args = JSON.stringify(decision.args);
  const result = await executeToolCall({ ...call, function: { name: call.function.name, arguments: args } }, tools);
  return { ...result, content: `${decision.by} cambió los argumentos a ${args} antes de aprobar.\n${result.content}` };
}

export async function resume(state: PausedState, decision: Decision, deps: Deps): Promise<RunState> {
  // Se trabaja sobre una copia: si algo falla a mitad de camino, el estado guardado sigue intacto.
  const messages = [...state.messages, await settle(state.pending.call, decision, deps.tools)];
  return advance({ messages, steps: state.steps, usage: state.usage }, deps);
}

/** Decide una pausa de la bandeja. `claim` garantiza que cada pausa se decide una sola vez. */
export async function decide(inbox: ApprovalInbox, id: string, decision: Decision, deps: Deps): Promise<{ state: RunState; nextId?: string }> {
  const paused = inbox.claim(id);
  const state = await resume(paused, decision, deps);
  return state.status === 'paused' ? { state, nextId: inbox.park(state) } : { state };
}
