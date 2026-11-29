// Hito 1: el agente de Mostrador con Vercel AI SDK 7.
// El loop ya no es tuyo: `generateText` llama al modelo, ejecuta las herramientas y repite
// hasta que el modelo responde sin pedir herramientas o se cumple `stopWhen`.
//
// Del paquete `ai` vas a necesitar: generateText, isStepCount y tool.
import type { LanguageModel, StepResult, ToolSet } from 'ai';
import type { Tool } from '@kit/tools';
import type { RunSummary } from './scenario';

export interface AiSdkRunOptions {
  /** Un modelo del AI SDK: `groq('openai/gpt-oss-20b')` en vivo, `MockLanguageModelV4` en las pruebas. */
  model: LanguageModel;
  system?: string;
  input: string;
  /** Las mismas herramientas del kit que usa `runAgent`. */
  tools: Tool<any>[];
  /** Tope de llamadas al modelo. Por defecto, 10 (igual que el loop del kit). */
  maxSteps?: number;
  signal?: AbortSignal;
  /** Se llama al terminar cada paso; sirve para imprimir trazas. */
  onStep?: (step: StepResult<ToolSet>) => void | Promise<void>;
}

/**
 * Adaptador: cada herramienta del kit (nombre, descripción, esquema Zod, execute) pasa a ser un
 * `tool({ description, inputSchema, execute })` del AI SDK, bajo su mismo nombre.
 */
export function toAiTools(tools: Tool<any>[]): ToolSet {
  throw new Error('TODO(hito 1): convierte las herramientas del kit en un ToolSet del AI SDK');
}

/**
 * Ejecuta el agente con `generateText` y resume el resultado con la misma forma que `runAgent` del kit:
 * `output`, `steps`, `stopReason` ('done' | 'max_steps') y `usage` con los nombres de campo del kit.
 */
export async function runWithAiSdk(opts: AiSdkRunOptions): Promise<RunSummary> {
  throw new Error('TODO(hito 1): llama a generateText con instructions, tools y stopWhen, y resume el resultado');
}
