// Hito 2. El modelo pide; tu código ejecuta.
import type { ToolCall, ToolMessage } from '@kit/types';
import type { Tool } from '@kit/tools';

/**
 * Ejecuta un `tool_call` y devuelve SIEMPRE un mensaje `tool` con el mismo `tool_call_id`. Nunca lanza.
 * Los fallos vuelven al modelo como un texto que empieza por «Error» y dice qué corregir.
 */
export async function executeToolCall(call: ToolCall, tools: Tool<any>[], signal?: AbortSignal): Promise<ToolMessage> {
  const reply = (content: string): ToolMessage => ({ role: 'tool', tool_call_id: call.id, content });
  const { name } = call.function;

  // 1. El modelo puede inventar un nombre: dile cuáles existen.
  const tool = tools.find((t) => t.name === name);
  if (!tool) return reply(`Error: la herramienta "${name}" no existe. Herramientas disponibles: ${tools.map((t) => t.name).join(', ')}.`);

  // 2. `arguments` es un string que escribió el modelo, no un objeto.
  let raw: unknown;
  try {
    raw = JSON.parse(call.function.arguments || '{}');
  } catch {
    return reply(`Error: los argumentos de ${name} no son JSON válido. Vuelve a llamarla con un objeto JSON.`);
  }

  // 3. JSON válido no significa argumentos válidos: el esquema Zod es el contrato.
  const parsed = tool.input.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.') || '(raíz)'}: ${i.message}`).join('; ');
    return reply(`Error: argumentos inválidos para ${name}. ${issues}. Corrige esos campos y vuelve a llamarla.`);
  }

  // 4. La herramienta es código tuyo y también falla: red, base de datos, reglas de negocio.
  try {
    const result = await tool.execute(parsed.data, { callId: call.id, signal });
    return reply(typeof result === 'string' ? result : JSON.stringify(result ?? null));
  } catch (e) {
    return reply(`Error al ejecutar ${name}: ${e instanceof Error ? e.message : String(e)}`);
  }
}
