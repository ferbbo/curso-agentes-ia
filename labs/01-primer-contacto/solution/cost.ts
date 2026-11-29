// Hito 3. De tokens a dólares.
import { PRECIOS, type Precio } from '@kit/pricing';
import type { Usage } from '@kit/types';

/**
 * Costo en dólares de una respuesta, según la tabla de precios (dólares por millón de tokens).
 * Los tokens de entrada servidos desde caché (`usage.cached_tokens`) pagan la tarifa `cache` si el modelo la tiene.
 * Un modelo que no está en la tabla cuesta 0.
 */
export function costOf(usage: Usage, model: string, prices: Record<string, Precio> = PRECIOS): number {
  const price = prices[model];
  if (!price) return 0;
  // `cached_tokens` es una parte de `prompt_tokens`, no un extra: se resta para no cobrarla dos veces.
  const cached = Math.min(usage.cached_tokens ?? 0, usage.prompt_tokens);
  const fresh = usage.prompt_tokens - cached;
  const dollarsPerMillion = fresh * price.entrada + cached * (price.cache ?? price.entrada) + usage.completion_tokens * price.salida;
  return dollarsPerMillion / 1_000_000;
}

/** Formato para montos muy pequeños: seis decimales. Viene resuelto. */
export const formatUSD = (usd: number): string => `USD ${usd.toFixed(6)}`;
