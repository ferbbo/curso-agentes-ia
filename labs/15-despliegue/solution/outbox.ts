// Hito 4. Despacho del outbox con reintentos.
import type { Outbox, Sender } from './ports';

export interface DispatchOptions {
  /** Envíos fallidos tras los que la respuesta queda `dead`. */
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Respuestas por pasada. */
  batch?: number;
}

/** Espera antes del siguiente envío: base × 2^(fallos−1), con tope. `attempts` cuenta los fallos, incluido el último. */
export function outboxBackoff(attempts: number, o: { baseDelayMs: number; maxDelayMs: number }): number {
  return Math.min(o.maxDelayMs, o.baseDelayMs * 2 ** (attempts - 1));
}

export class OutboxDispatcher {
  constructor(
    private readonly outbox: Outbox,
    private readonly sender: Sender,
    private readonly now: () => number,
    private readonly opts: DispatchOptions = {},
  ) {}

  /** Una pasada: reserva las respuestas vencidas y las envía en orden. Nunca lanza por un fallo de envío. */
  async tick(): Promise<{ sent: number; failed: number; dead: number }> {
    const { maxAttempts = 5, baseDelayMs = 1_000, maxDelayMs = 60_000, batch = 10 } = this.opts;
    const resumen = { sent: 0, failed: 0, dead: 0 };
    for (const item of await this.outbox.claimDue(this.now(), batch)) {
      try {
        await this.sender.send(item.to, item.text, item.dedupeKey);
        await this.outbox.markSent(item.id);
        resumen.sent++;
      } catch (e) {
        const fallos = item.attempts + 1;
        const agotado = fallos >= maxAttempts;
        const mensaje = e instanceof Error ? e.message : String(e);
        await this.outbox.markFailed(item.id, mensaje, agotado ? null : this.now() + outboxBackoff(fallos, { baseDelayMs, maxDelayMs }));
        resumen[agotado ? 'dead' : 'failed']++;
      }
    }
    return resumen;
  }
}
