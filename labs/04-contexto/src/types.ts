// Tipos del laboratorio. Vienen resueltos: son el contrato que comprueban las pruebas.
import type { ChatClient, Message } from '@kit/types';

/** Cuántos tokens estimados ocupa cada parte de una petición. */
export interface ContextReport {
  /** Mensajes de sistema. */
  system: number;
  /** Esquemas de herramientas: viajan en cada petición aunque no estén en `messages`. */
  tools: number;
  /** Mensajes del usuario y del asistente, incluidos sus `tool_calls`. */
  conversation: number;
  /** Mensajes `tool`: lo que devolvieron las herramientas. */
  toolResults: number;
  total: number;
}

export interface CompactOptions {
  /** Modelo que escribe el resumen. */
  client: ChatClient;
  model?: string;
  /** Cuántos tokens de los mensajes más recientes se conservan literales. */
  keepRecentTokens: number;
}

export interface FitOptions {
  /** Modelo que escribe el resumen cuando hace falta compactar. */
  client: ChatClient;
  model?: string;
  /** Resultados de herramientas más recientes que no se tocan. Por defecto, 2. */
  keepLastToolResults?: number;
  /** Tokens recientes que la compactación conserva literales. Por defecto, la mitad del presupuesto. */
  keepRecentTokens?: number;
}

export type FitAction = 'clear_tool_results' | 'compact';

export interface FitResult {
  messages: Message[];
  /** Tokens estimados antes y después. */
  before: number;
  after: number;
  /** Qué hubo que hacer para acercarse al presupuesto, en orden. Vacío si ya cabía. */
  actions: FitAction[];
}
