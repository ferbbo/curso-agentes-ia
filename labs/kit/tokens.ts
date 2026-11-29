// Estimación barata de tokens. No es un tokenizador: usa la regla de ~4 caracteres por token,
// suficiente para presupuestos y pruebas. La cifra exacta es la que devuelve la API en `usage`.
import type { Message } from './types';

const CHARS_POR_TOKEN = 4;
const SOBRECOSTE_POR_MENSAJE = 4;

export function estimateTokens(input: string | Message[]): number {
  if (typeof input === 'string') return Math.ceil(input.length / CHARS_POR_TOKEN);
  let total = 0;
  for (const m of input) {
    total += SOBRECOSTE_POR_MENSAJE;
    total += Math.ceil((m.content ?? '').length / CHARS_POR_TOKEN);
    if (m.role === 'assistant' && m.tool_calls) {
      for (const c of m.tool_calls) total += Math.ceil((c.function.name.length + c.function.arguments.length) / CHARS_POR_TOKEN) + 3;
    }
  }
  return total;
}
