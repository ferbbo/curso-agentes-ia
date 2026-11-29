// Hito 4. Handoff mínimo: una herramienta de transferencia cambia quién atiende la conversación.
import { executeToolCall, toSchemas } from '@kit/tools';
import type { ChatClient, Message, ToolMessage } from '@kit/types';
import { transferSchema, transferToolName, type HandoffAgent, type HandoffResult } from './shared';

export interface HandoffOptions {
  client: ChatClient;
  agents: HandoffAgent[];
  /** Nombre del agente que atiende primero. */
  start: string;
  /** Texto del cliente, o el historial de un turno anterior más el mensaje nuevo. */
  input: string | Message[];
  maxSteps?: number;
  maxHandoffs?: number;
}

/**
 * Un loop de agente en el que el agente activo puede cambiar.
 *
 * - Hay un solo historial (sin mensajes `system`). En cada llamada se antepone el `system` del agente activo y se
 *   le ofrecen sus herramientas más un `transferSchema` por cada agente de su lista `handoffs`.
 * - Una llamada a `transferir_a_<agente>` no ejecuta nada: se responde con un mensaje `tool` y el siguiente paso
 *   lo da el agente destino, con el mismo historial. Solo una transferencia por turno; las demás reciben un error.
 * - Las demás herramientas se ejecutan con `executeToolCall` y las herramientas del agente activo.
 * - Termina con `done` cuando el agente activo responde sin `tool_calls`; con `max_handoffs` cuando se intenta una
 *   transferencia después de `maxHandoffs` (2 por defecto); con `max_steps` tras `maxSteps` llamadas (8 por defecto).
 * - Todo `tool_call` recibe su mensaje `tool`, también en el turno en que se corta.
 */
export async function runWithHandoffs(opts: HandoffOptions): Promise<HandoffResult> {
  throw new Error('TODO(hito 4): loop con agente activo y herramientas de transferencia');
}
