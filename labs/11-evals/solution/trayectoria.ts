// Convierte la lista de mensajes de una ejecución en la trayectoria de herramientas. Viene dado.
import type { Message } from '@kit/types';
import type { ToolUse } from './tipos';

/** Empareja cada `tool_call` con su mensaje `tool` por `tool_call_id`, en el orden en que el modelo los pidió. */
export function toTrajectory(messages: Message[]): ToolUse[] {
  const resultados = new Map<string, string>();
  for (const m of messages) if (m.role === 'tool') resultados.set(m.tool_call_id, m.content);
  const usos: ToolUse[] = [];
  for (const m of messages) {
    if (m.role !== 'assistant') continue;
    for (const c of m.tool_calls ?? []) {
      let args: unknown = c.function.arguments;
      try {
        args = JSON.parse(c.function.arguments || '{}');
      } catch {
        // Se conserva el texto crudo: un JSON mal formado también es información para el eval.
      }
      usos.push({ name: c.function.name, args, result: resultados.get(c.id) ?? '' });
    }
  }
  return usos;
}
