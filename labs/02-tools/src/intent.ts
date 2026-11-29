// Hito 4. Salida estructurada: el modelo devuelve datos, no prosa, y tu código los valida.
import type { ChatClient } from '@kit/types';
import { INTENT_PROMPT } from './prompt';
import { toJsonSchema } from './schema';
import { IntentSchema, type Extraction } from './types';

/**
 * Extrae la intención de un mensaje con `response_format: json_schema` en modo estricto.
 * - Mensajes: `system` con INTENT_PROMPT y `user` con el texto. La petición no lleva `tools`
 *   (en Groq no se combinan con `json_schema`).
 * - `json_schema`: `strict: true`, `schema: toJsonSchema(IntentSchema)` y un `name` sin espacios ni acentos.
 * - La respuesta se valida SIEMPRE: `JSON.parse` y luego `IntentSchema.safeParse`.
 * - Si no es válida, un solo reintento: se anexan la respuesta del modelo (`assistant`) y un mensaje `user`
 *   con el detalle del error (que no es JSON, o qué campos fallan), y se llama otra vez con el mismo `response_format`.
 * - Si el segundo intento tampoco es válido, lanza un error que incluya ese detalle.
 * - `usage` suma los intentos (`sumUsage` de `@kit/types`).
 */
export async function extractIntent(client: ChatClient, text: string, opts: { model?: string } = {}): Promise<Extraction> {
  throw new Error('TODO(hito 4): pide JSON con el esquema de IntentSchema, valida la respuesta y repara con un reintento');
}
