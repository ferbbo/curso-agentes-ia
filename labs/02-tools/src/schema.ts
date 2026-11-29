// Hito 1. Del esquema Zod al JSON Schema que viaja en la petición.
import { z } from 'zod';
import type { ToolSchema } from '@kit/types';
import type { Tool } from '@kit/tools';

/** JSON Schema de un esquema Zod, sin la clave `$schema` (es metadato del documento, no parte del contrato). */
export function toJsonSchema(schema: z.ZodType): Record<string, unknown> {
  throw new Error('TODO(hito 1): convierte el esquema con z.toJSONSchema() y quita la clave $schema');
}

/** La definición de una herramienta tal como la recibe el modelo en `tools[]`. */
export function toToolSchema(tool: Tool<any>): ToolSchema {
  throw new Error('TODO(hito 1): devuelve { type: "function", function: { name, description, parameters } } con parameters = toJsonSchema(tool.input)');
}
