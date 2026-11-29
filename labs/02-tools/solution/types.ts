// Tipos del lab. Vienen resueltos: son el contrato que comprueban las pruebas.
import { z } from 'zod';
import type { ChatClient, Message, ToolCall, Usage } from '@kit/types';
import type { Tool } from '@kit/tools';

// ---------- hito 3 ----------
export interface RoundTripOptions {
  client: ChatClient;
  tools: Tool<any>[];
  /** Mensaje del usuario. */
  input: string;
  system?: string;
  model?: string;
}

export interface RoundTripResult {
  /** Texto de la última respuesta del modelo. Vacío si en vez de responder pidió más herramientas. */
  output: string;
  /** La conversación completa, incluida la última respuesta del modelo. */
  messages: Message[];
  /** `tool_calls` de la segunda respuesta que se quedaron sin ejecutar. Si no está vacío, hacía falta un loop (módulo 3). */
  pending: ToolCall[];
  /** Suma de las llamadas al modelo que se hicieron (una o dos). */
  usage: Usage;
}

// ---------- hito 4 ----------
/**
 * Único contrato de la extracción: de aquí salen el JSON Schema que se envía al modelo,
 * la validación de lo que devuelve y el tipo `Intent`.
 * Todos los campos son obligatorios y los que pueden faltar son `nullable`, como exige el modo estricto.
 */
export const IntentSchema = z.object({
  intencion: z
    .enum(['buscar_producto', 'estado_pedido', 'cancelar_pedido', 'reembolso', 'otro'])
    .describe('Qué quiere lograr el cliente con este mensaje'),
  pedido_id: z.string().nullable().describe('Número de pedido si el mensaje lo trae, solo los dígitos; null si no lo trae'),
  consulta: z.string().nullable().describe('Qué producto busca, en pocas palabras; null si no busca un producto'),
});

export type Intent = z.infer<typeof IntentSchema>;

export interface Extraction {
  intent: Intent;
  /** 1 si la primera respuesta fue válida; 2 si hubo que pedir una corrección. */
  attempts: 1 | 2;
  usage: Usage;
}
