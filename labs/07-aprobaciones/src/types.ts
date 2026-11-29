// Tipos del lab 7. Vienen resueltos: son el contrato que cumplen `policy.ts` y `loop.ts`.
import type { ChatClient, Message, ToolCall, Usage } from '@kit/types';
import type { Tool } from '@kit/tools';

/** Una acción que el modelo propuso, con los argumentos ya validados contra el esquema de la herramienta. */
export interface ProposedAction {
  name: string;
  args: Record<string, unknown>;
}

export interface Verdict {
  requiresApproval: boolean;
  /** Texto para la persona que aprueba: por qué se le pregunta. Vacío si no hace falta. */
  reason: string;
}

/** Decide en código, sin modelo, si una acción necesita a una persona. */
export type ApprovalPolicy = (action: ProposedAction, tool: Tool<any>) => Verdict;

/** Lo que no viaja en el estado: capacidades que se vuelven a inyectar en cada arranque y en cada reanudación. */
export interface Deps {
  client: ChatClient;
  tools: Tool<any>[];
  policy: ApprovalPolicy;
  model?: string;
  /** Tope de llamadas al modelo en toda la ejecución, contando las de antes de la pausa. */
  maxSteps?: number;
}

export interface RunOptions extends Deps {
  system?: string;
  input: string;
}

interface Progress {
  messages: Message[];
  /** Llamadas al modelo hechas hasta ahora. */
  steps: number;
  usage: Usage;
}

/** Ejecución detenida a la espera de una decisión. Es JSON puro: se puede guardar en una fila y reanudar en otro proceso. */
export interface PausedState extends Progress {
  status: 'paused';
  pending: {
    /** El `tool_call` tal como lo emitió el modelo. Todavía no tiene mensaje `tool` en `messages`. */
    call: ToolCall;
    reason: string;
  };
}

export interface FinishedState extends Progress {
  status: 'done' | 'max_steps';
  output: string;
}

export type RunState = PausedState | FinishedState;

export type Decision =
  | { type: 'approve'; by: string }
  | { type: 'reject'; by: string; reason: string }
  /** Aprobar con cambios: se ejecuta con estos argumentos en lugar de los que propuso el modelo. */
  | { type: 'edit'; by: string; args: Record<string, unknown> };
