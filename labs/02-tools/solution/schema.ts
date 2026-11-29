// Hito 1. Del esquema Zod al JSON Schema que viaja en la petición.
import { z } from 'zod';
import type { ToolSchema } from '@kit/types';
import type { Tool } from '@kit/tools';

/** JSON Schema de un esquema Zod, sin la clave `$schema` (es metadato del documento, no parte del contrato). */
export function toJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _dialect, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  return rest;
}

/** La definición de una herramienta tal como la recibe el modelo en `tools[]`. */
export function toToolSchema(tool: Tool<any>): ToolSchema {
  return {
    type: 'function',
    function: { name: tool.name, description: tool.description, parameters: toJsonSchema(tool.input) },
  };
}
