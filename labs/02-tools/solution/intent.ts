// Hito 4. Salida estructurada: el modelo devuelve datos, no prosa, y tu código los valida.
import type { ChatClient, Message, ResponseFormat, Usage } from '@kit/types';
import { ZERO_USAGE, sumUsage } from '@kit/types';
import { INTENT_PROMPT } from './prompt';
import { toJsonSchema } from './schema';
import { IntentSchema, type Extraction, type Intent } from './types';

type Checked = { ok: true; intent: Intent } | { ok: false; error: string };

/** Valida el texto que devolvió el modelo. El modo estricto reduce los fallos; no reemplaza esta comprobación. */
function check(raw: string): Checked {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'la respuesta no es JSON válido' };
  }
  const parsed = IntentSchema.safeParse(data);
  if (parsed.success) return { ok: true, intent: parsed.data };
  return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join('.') || '(raíz)'}: ${i.message}`).join('; ') };
}

/**
 * Extrae la intención de un mensaje con `response_format: json_schema` en modo estricto,
 * valida la respuesta con `IntentSchema` y, si no es válida, pide una corrección una sola vez.
 */
export async function extractIntent(client: ChatClient, text: string, opts: { model?: string } = {}): Promise<Extraction> {
  const response_format: ResponseFormat = {
    type: 'json_schema',
    json_schema: { name: 'intencion_del_cliente', strict: true, schema: toJsonSchema(IntentSchema) },
  };
  const messages: Message[] = [
    { role: 'system', content: INTENT_PROMPT },
    { role: 'user', content: text },
  ];
  let usage: Usage = ZERO_USAGE;
  let error = '';

  for (const attempt of [1, 2] as const) {
    const res = await client.chat({ model: opts.model, messages, response_format, temperature: 0 });
    usage = sumUsage(usage, res.usage);
    const raw = res.message.content ?? '';
    const checked = check(raw);
    if (checked.ok) return { intent: checked.intent, attempts: attempt, usage };
    error = checked.error;
    // Reparación: el modelo ve lo que escribió y por qué no sirve. El prefijo de la conversación no cambia.
    messages.push(
      { role: 'assistant', content: raw },
      { role: 'user', content: `Tu respuesta no cumple el contrato: ${error}. Devuelve solo el objeto JSON corregido.` },
    );
  }
  throw new Error(`No se pudo extraer la intención después de 2 intentos: ${error}`);
}
