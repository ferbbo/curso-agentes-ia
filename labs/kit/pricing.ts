// Precios en dólares por millón de tokens. Verificados el 29 de noviembre de 2026 en las páginas
// de cada modelo de https://console.groq.com/docs/models. Cambian con frecuencia: confirma antes de decidir.
import type { Usage } from './types';

export interface Precio {
  entrada: number;
  /** Precio de los tokens de entrada leídos de la caché de prompt. Si falta, no hay descuento. */
  cache?: number;
  salida: number;
}

export const PRECIOS: Record<string, Precio> = {
  'openai/gpt-oss-20b': { entrada: 0.075, cache: 0.037, salida: 0.3 },
  'openai/gpt-oss-120b': { entrada: 0.15, cache: 0.075, salida: 0.6 },
  'qwen/qwen3.8-27b': { entrada: 0.8, salida: 4.0 },
};

/** Costo en dólares de una respuesta. Devuelve 0 si el modelo no está en la tabla (por ejemplo, el simulado). */
export function costUSD(usage: Usage, model: string, precios: Record<string, Precio> = PRECIOS): number {
  const p = precios[model];
  if (!p) return 0;
  const enCache = Math.min(usage.cached_tokens ?? 0, usage.prompt_tokens);
  const sinCache = usage.prompt_tokens - enCache;
  return (sinCache * p.entrada + enCache * (p.cache ?? p.entrada) + usage.completion_tokens * p.salida) / 1_000_000;
}
