// Hitos 4 y 5. Un loop que guarda un checkpoint después de cada paso, se reanuda desde el último y detecta bucles.
//
// Dado: los tipos y el almacén de checkpoints (./stores).
// Tú escribes: pendingCalls y runDurable (hito 4), findLoop y su uso dentro de runDurable (hito 5).
import type { ChatClient, Message, ToolCall, Usage } from '@kit/types';
import type { Tool } from '@kit/tools';
import type { CheckpointStore } from './stores';

export type DurableStop = 'done' | 'max_steps' | 'loop';

export interface DurableOptions {
  /** Identidad de la ejecución. Con el mismo `runId`, una segunda llamada continúa la primera. */
  runId: string;
  client: ChatClient;
  checkpoints: CheckpointStore;
  model?: string;
  system?: string;
  input: string;
  tools?: Tool<any>[];
  /** Tope de llamadas al modelo. Por defecto, 10. */
  maxSteps?: number;
  /** La misma herramienta con los mismos argumentos, pedida esta cantidad de veces, detiene la ejecución. Por defecto, 3. */
  maxRepeats?: number;
}

export interface DurableResult {
  output: string;
  messages: Message[];
  steps: number;
  usage: Usage;
  stopReason: DurableStop;
  /** `true` si la ejecución partió de un checkpoint y no de cero. */
  resumed: boolean;
  /** Firma de la llamada repetida, cuando `stopReason` es `loop`. */
  loop?: string;
}

/** `tool_calls` del último mensaje del asistente que todavía no tienen su mensaje `tool`. */
export function pendingCalls(messages: Message[]): ToolCall[] {
  throw new Error('TODO(hito 4): busca el último mensaje del asistente y descarta las llamadas ya respondidas');
}

/**
 * Firma (`signatureOfRaw` de ./canonical) de la primera llamada que el modelo ha pedido `maxRepeats` veces
 * en toda la conversación, o `undefined` si no hay ninguna.
 */
export function findLoop(messages: Message[], maxRepeats: number): string | undefined {
  throw new Error('TODO(hito 5): cuenta las firmas de los tool_calls del asistente');
}

/**
 * Loop de agente durable. En cada vuelta decide qué hacer mirando solo los mensajes guardados:
 * 1. (hito 5) si hay un bucle, termina con `loop`;
 * 2. ejecuta las llamadas pendientes, guardando un checkpoint después de cada una;
 * 3. si el último mensaje es del asistente, termina con `done`;
 * 4. si se agotaron los pasos, termina con `max_steps`;
 * 5. llama al modelo, anexa su respuesta y guarda un checkpoint.
 * Al empezar carga el checkpoint de `runId`; si existe, continúa desde ahí (`resumed: true`).
 */
export async function runDurable(opts: DurableOptions): Promise<DurableResult> {
  throw new Error('TODO(hito 4): carga el checkpoint o crea el estado inicial, y recorre el loop guardando en cada paso');
}
