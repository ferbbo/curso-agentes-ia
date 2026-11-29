// Definición de herramientas con contrato: un esquema Zod es la única fuente de verdad.
// De él salen el JSON Schema que ve el modelo y la validación de los argumentos que devuelve.
import { z } from 'zod';
import type { ToolCall, ToolMessage, ToolSchema } from './types';

export interface Tool<I = unknown> {
  name: string;
  description: string;
  input: z.ZodType<I>;
  /** Devuelve cualquier valor serializable; el kit lo convierte a texto para el modelo. */
  execute: (input: I, ctx: ToolContext) => Promise<unknown> | unknown;
  /** Marca la herramienta como de efecto irreversible (cobros, cancelaciones). Lo usan los labs 7 y 12. */
  risky?: boolean;
}

export interface ToolContext {
  /** Id del `tool_call` en curso: sirve como clave de idempotencia. */
  callId: string;
  signal?: AbortSignal;
}

/** Conserva el tipo de entrada inferido del esquema. */
export function defineTool<S extends z.ZodType>(tool: {
  name: string;
  description: string;
  input: S;
  execute: (input: z.infer<S>, ctx: ToolContext) => Promise<unknown> | unknown;
  risky?: boolean;
}): Tool<z.infer<S>> {
  return tool as Tool<z.infer<S>>;
}

export function toSchema(tool: Tool<any>): ToolSchema {
  const { $schema: _omit, ...parameters } = z.toJSONSchema(tool.input) as Record<string, unknown>;
  return { type: 'function', function: { name: tool.name, description: tool.description, parameters } };
}

export const toSchemas = (tools: Tool<any>[]): ToolSchema[] => tools.map(toSchema);

const texto = (valor: unknown): string => (typeof valor === 'string' ? valor : JSON.stringify(valor));

/**
 * Ejecuta un `tool_call` y siempre devuelve un mensaje `tool`, también cuando algo falla.
 * Los errores vuelven al modelo como texto accionable para que pueda corregirse en el siguiente turno.
 */
export async function executeToolCall(call: ToolCall, tools: Tool<any>[], signal?: AbortSignal): Promise<ToolMessage> {
  const responder = (content: string): ToolMessage => ({ role: 'tool', tool_call_id: call.id, content });
  const tool = tools.find((t) => t.name === call.function.name);
  if (!tool) {
    return responder(`Error: la herramienta "${call.function.name}" no existe. Disponibles: ${tools.map((t) => t.name).join(', ')}.`);
  }
  let crudo: unknown;
  try {
    crudo = JSON.parse(call.function.arguments || '{}');
  } catch {
    return responder('Error: los argumentos no son JSON válido. Vuelve a llamar la herramienta con un objeto JSON.');
  }
  const validado = tool.input.safeParse(crudo);
  if (!validado.success) {
    const detalle = validado.error.issues.map((i) => `${i.path.join('.') || '(raíz)'}: ${i.message}`).join('; ');
    return responder(`Error: argumentos inválidos. ${detalle}`);
  }
  try {
    return responder(texto(await tool.execute(validado.data, { callId: call.id, signal })));
  } catch (e) {
    return responder(`Error al ejecutar ${tool.name}: ${e instanceof Error ? e.message : String(e)}`);
  }
}
