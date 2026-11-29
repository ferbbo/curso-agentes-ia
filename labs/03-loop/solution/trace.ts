// Lab 3 · Solución de referencia: convierte un paso del loop en líneas de traza legibles.
import type { AgentStep, TraceLine } from './types';

const recortar = (texto: string, max: number): string => (texto.length > max ? texto.slice(0, max) + '…' : texto);

/**
 * Líneas de un paso, en el orden en que ocurrió: lo que dijo el modelo, cada llamada seguida de su resultado
 * y una línea de código con el consumo. Los resultados se emparejan por `tool_call_id`, no por posición.
 */
export function describeStep(step: AgentStep, maxChars = 200): TraceLine[] {
  const lines: TraceLine[] = [];
  if (step.response.content) lines.push({ actor: 'modelo', texto: step.response.content });
  for (const call of step.response.tool_calls ?? []) {
    lines.push({ actor: 'llamada', texto: `${call.function.name}(${call.function.arguments})` });
    const result = step.toolResults.find((r) => r.tool_call_id === call.id);
    lines.push({ actor: 'resultado', texto: result ? recortar(result.content, maxChars) : '(sin resultado)' });
  }
  lines.push({ actor: 'codigo', texto: `paso ${step.index}: ${step.usage.prompt_tokens} tokens de entrada, ${step.usage.completion_tokens} de salida` });
  return lines;
}
