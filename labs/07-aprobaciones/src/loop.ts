// Loop de agente con aprobaciones: las acciones de riesgo no se ejecutan sin una decisión.
// Todo el progreso vive en un estado que es JSON puro; `resume` lo recibe de vuelta y sigue.
import type { Message, ToolCall } from '@kit/types';
import type { Tool } from '@kit/tools';
import type { ApprovalInbox } from './inbox';
import type { Decision, Deps, PausedState, RunOptions, RunState } from './types';

// ---------- Dado: dos ayudas que ya están resueltas ----------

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

// ---------- Lo que escribes ----------
// Vas a necesitar de @kit: `executeToolCall` y `toSchemas` (tools), `ZERO_USAGE` y `sumUsage` (types).

/**
 * Hito 2. Ejecuta el agente hasta que termine (`done`), agote `maxSteps` (por defecto 8) o el modelo pida
 * una acción que la política manda a una persona (`paused`). En ese caso la acción NO se ejecuta.
 */
export async function runWithApprovals(_opts: RunOptions): Promise<RunState> {
  throw new Error('TODO(hito 2): loop que pausa antes de una acción de riesgo');
}

/**
 * Hito 3 (aprobar y rechazar) y hito 4 (editar y varias llamadas por turno).
 * Responde la llamada pendiente según la decisión y continúa la ejecución desde ahí.
 * No modifica `state`: quien llama puede reintentar con el mismo estado si algo falla.
 */
export async function resume(_state: PausedState, _decision: Decision, _deps: Deps): Promise<RunState> {
  throw new Error('TODO(hito 3): reanudar con la decisión de la persona');
}

/**
 * Hito 4. Decide una pausa guardada en la bandeja: la reclama, la reanuda y, si la ejecución
 * vuelve a pausar, la guarda otra vez y devuelve su nuevo id en `nextId`.
 */
export async function decide(_inbox: ApprovalInbox, _id: string, _decision: Decision, _deps: Deps): Promise<{ state: RunState; nextId?: string }> {
  throw new Error('TODO(hito 4): reclamar la pausa, reanudar y volver a guardar si pausa de nuevo');
}
