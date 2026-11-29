// Hito 3. De tokens a dólares.
import { PRECIOS, type Precio } from '@kit/pricing';
import type { Usage } from '@kit/types';

/**
 * Costo en dólares de una respuesta, según la tabla de precios (dólares por millón de tokens).
 * Los tokens de entrada servidos desde caché (`usage.cached_tokens`) pagan la tarifa `cache` si el modelo la tiene.
 * Un modelo que no está en la tabla cuesta 0.
 */
export function costOf(usage: Usage, model: string, prices: Record<string, Precio> = PRECIOS): number {
  throw new Error('TODO(hito 3): separa la entrada con y sin caché, aplica cada tarifa y divide entre un millón');
}

/** Formato para montos muy pequeños: seis decimales. Viene resuelto. */
export const formatUSD = (usd: number): string => `USD ${usd.toFixed(6)}`;
