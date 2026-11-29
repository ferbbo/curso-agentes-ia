// Bandeja de aprobaciones pendientes. Viene resuelta.
// Guarda cada pausa como texto JSON, igual que lo haría una columna `jsonb` en Postgres:
// lo que no sobrevive a JSON.stringify (funciones, clientes, Map, Date, undefined) no llega al otro lado.
import type { PausedState } from './types';

export class ApprovalInbox {
  private readonly rows = new Map<string, string>();
  private seq = 0;

  /** Guarda una ejecución pausada y devuelve el id con el que alguien la decidirá después. */
  park(state: PausedState): string {
    const id = `apr_${String(++this.seq).padStart(3, '0')}`;
    this.rows.set(id, JSON.stringify(state));
    return id;
  }

  /**
   * Entrega la pausa y la retira de la bandeja en la misma operación.
   * En SQL sería un `DELETE … RETURNING` o un `UPDATE … WHERE estado = 'pendiente'`: solo gana un proceso.
   */
  claim(id: string): PausedState {
    const raw = this.rows.get(id);
    if (raw === undefined) throw new Error(`No hay una aprobación pendiente con id ${id}: ya se decidió o nunca existió.`);
    this.rows.delete(id);
    return JSON.parse(raw) as PausedState;
  }

  /** Lo que vería la persona que aprueba. */
  list(): Array<{ id: string; tool: string; args: string; reason: string }> {
    return [...this.rows].map(([id, raw]) => {
      const { pending } = JSON.parse(raw) as PausedState;
      return { id, tool: pending.call.function.name, args: pending.call.function.arguments, reason: pending.reason };
    });
  }
}
