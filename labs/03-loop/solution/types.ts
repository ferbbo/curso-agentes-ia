// Tipos del loop. Vienen resueltos: son el contrato que comprueban las pruebas.
import type { AssistantMessage, ChatClient, ChatRequest, Message, ToolMessage, Usage } from '@kit/types';
import type { Tool } from '@kit/tools';

/** Por qué terminó la ejecución. Cada límite tiene su propio motivo: quien llama decide qué hacer con cada uno. */
export type StopReason = 'done' | 'max_steps' | 'max_tokens' | 'aborted';

/** Un paso = una llamada al modelo más las herramientas que pidió en esa respuesta. */
export interface AgentStep {
  /** Empieza en 1. */
  index: number;
  /** Lo que se le envió al modelo en este paso. */
  request: ChatRequest;
  /** Lo que respondió. */
  response: AssistantMessage;
  /** Un mensaje `tool` por cada `tool_call` de la respuesta, en el mismo orden. */
  toolResults: ToolMessage[];
  /** Consumo de este paso (no el acumulado). */
  usage: Usage;
}

export interface RunAgentOptions {
  client: ChatClient;
  model?: string;
  system?: string;
  /** Texto del usuario, o una conversación ya iniciada (sin el mensaje de sistema). */
  input: string | Message[];
  tools?: Tool<any>[];
  /** Tope de llamadas al modelo. Por defecto, `DEFAULT_MAX_STEPS`. */
  maxSteps?: number;
  /** Tope de tokens acumulados (entrada + salida) en toda la ejecución. Por defecto, sin tope. */
  maxTotalTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
  /** Se llama al final de cada paso, después de ejecutar sus herramientas. El loop espera a que termine. */
  onStep?: (step: AgentStep) => void | Promise<void>;
}

export interface AgentResult {
  /** Texto final del modelo. Vacío si la ejecución terminó por un límite o una cancelación. */
  output: string;
  /** Historial completo: sistema, entrada, respuestas del modelo y resultados de herramientas. */
  messages: Message[];
  /** Llamadas al modelo realizadas. */
  steps: number;
  /** Consumo acumulado de todos los pasos. */
  usage: Usage;
  stopReason: StopReason;
}

/** Lo que `checkStop` necesita saber del loop. */
export interface LoopState {
  steps: number;
  usage: Usage;
  signal?: AbortSignal;
}

export interface Limits {
  maxSteps: number;
  maxTotalTokens: number;
}

/** Una línea de traza con el mismo código de actores que usa el curso. */
export interface TraceLine {
  actor: 'modelo' | 'llamada' | 'resultado' | 'codigo';
  texto: string;
}
