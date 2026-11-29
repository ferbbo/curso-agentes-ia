// Lab 3 · Hito 4: convierte un paso del loop en líneas de traza legibles.
import type { AgentStep, TraceLine } from './types';

/**
 * Líneas de un paso, en el orden en que ocurrió:
 *   - `modelo`: el texto de la respuesta, si lo hay.
 *   - por cada tool_call, `llamada` con `nombre(argumentos)` y a continuación su `resultado`, recortado a `maxChars`.
 *   - `codigo`: `paso N: X tokens de entrada, Y de salida`.
 */
export function describeStep(step: AgentStep, maxChars = 200): TraceLine[] {
  throw new Error('TODO(hito 4): arma las líneas de traza del paso, emparejando cada llamada con su resultado por tool_call_id');
}
