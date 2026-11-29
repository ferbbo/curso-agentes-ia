// Hito 2. El modelo pide; tu código ejecuta.
import type { ToolCall, ToolMessage } from '@kit/types';
import type { Tool } from '@kit/tools';

/**
 * Ejecuta un `tool_call` y devuelve SIEMPRE un mensaje `tool` con el mismo `tool_call_id`. Nunca lanza.
 * Cuatro cosas pueden salir mal y las cuatro vuelven al modelo como un texto que empieza por «Error»
 * y dice qué corregir:
 *   1. la herramienta no existe          → qué herramientas hay
 *   2. los argumentos no son JSON         → que vuelva a llamar con un objeto JSON
 *   3. el JSON no cumple el esquema Zod   → qué campo falla y por qué
 *   4. la herramienta lanza una excepción → el mensaje de la excepción
 * En 1 el texto incluye el nombre pedido y los disponibles; en 3, el nombre de cada campo que falla.
 * Si todo sale bien, el contenido es el resultado: tal cual si es texto, en JSON si no lo es.
 * El contenido siempre es un string, también cuando la herramienta no devuelve nada.
 */
export async function executeToolCall(call: ToolCall, tools: Tool<any>[], signal?: AbortSignal): Promise<ToolMessage> {
  throw new Error('TODO(hito 2): busca la herramienta, parsea y valida los argumentos, ejecútala y convierte cualquier fallo en un mensaje tool');
}
