// Tipos del lab. Vienen resueltos.
import type { ChatResponse, Usage } from '@kit/types';

/** Opciones de una llamada. Todo es opcional: sin `model` el cliente usa su modelo por defecto. */
export interface AskOptions {
  /** Instrucciones de sistema. Por defecto, `SYSTEM_MOSTRADOR`. */
  system?: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
}

/** Lo que tu código devuelve de cada llamada: el texto y los números que la API informa. */
export interface Reply {
  text: string;
  usage: Usage;
  /** Modelo que atendió la petición, según la respuesta. */
  model: string;
  latencyMs: number;
}

/** Convierte la respuesta del puerto `ChatClient` en un `Reply`. */
export const toReply = (res: ChatResponse): Reply => ({
  text: res.message.content ?? '',
  usage: res.usage,
  model: res.model,
  latencyMs: res.latency_ms,
});
