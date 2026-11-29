// Hito 4. Despacho del outbox con reintentos.
//
// Dado: los tipos y el outbox en memoria (./memory). Tú escribes: outboxBackoff y OutboxDispatcher.tick.
import type { Outbox, Sender } from './ports';

export interface DispatchOptions {
  /** Envíos fallidos tras los que la respuesta queda `dead`. Por defecto, 5. */
  maxAttempts?: number;
  /** Por defecto, 1.000. */
  baseDelayMs?: number;
  /** Por defecto, 60.000. */
  maxDelayMs?: number;
  /** Respuestas por pasada. Por defecto, 10. */
  batch?: number;
}

/** Espera antes del siguiente envío: base × 2^(fallos−1), con tope. `attempts` cuenta los fallos, incluido el último. */
export function outboxBackoff(attempts: number, o: { baseDelayMs: number; maxDelayMs: number }): number {
  throw new Error('TODO(hito 4): espera exponencial con tope');
}

export class OutboxDispatcher {
  constructor(
    private readonly outbox: Outbox,
    private readonly sender: Sender,
    private readonly now: () => number,
    private readonly opts: DispatchOptions = {},
  ) {}

  /**
   * Una pasada: reserva las respuestas vencidas (`claimDue`) y las envía en orden.
   * Envío correcto → `markSent`. Envío fallido → `markFailed` con la próxima fecha, o con `null` si se agotaron los intentos.
   * Nunca lanza por un fallo de envío, y un fallo no impide enviar las demás. Devuelve cuántas quedaron en cada estado.
   */
  async tick(): Promise<{ sent: number; failed: number; dead: number }> {
    throw new Error('TODO(hito 4): reserva, envía y anota el resultado de cada respuesta');
  }
}
