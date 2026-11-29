// Puertos de almacenamiento y sus versiones en memoria (dado).
// En producción cada interfaz es una tabla: el comentario de cada método dice qué sentencia la implementa.
import type { Message, Usage } from '@kit/types';

// ---------- idempotencia ----------

export type IdempotencyRecord = { status: 'pending' } | { status: 'done'; result: unknown };

export type Claim = { claimed: true } | { claimed: false; record: IdempotencyRecord };

export interface IdempotencyStore {
  /**
   * Reserva la clave de forma atómica. Si ya existía, devuelve el registro que hay.
   * Postgres: `INSERT … ON CONFLICT (key) DO NOTHING RETURNING key`; si no devuelve fila, `SELECT`.
   */
  claim(key: string): Promise<Claim>;
  /** Guarda el resultado y marca la clave como hecha. Postgres: `UPDATE … SET status = 'done', result = $2`. */
  complete(key: string, result: unknown): Promise<void>;
  /** Libera una clave reservada cuya operación falló sin efecto. Postgres: `DELETE … WHERE status = 'pending'`. */
  release(key: string): Promise<void>;
}

export class MemoryIdempotencyStore implements IdempotencyStore {
  readonly records = new Map<string, IdempotencyRecord>();

  async claim(key: string): Promise<Claim> {
    const record = this.records.get(key);
    if (record) return { claimed: false, record };
    this.records.set(key, { status: 'pending' });
    return { claimed: true };
  }

  async complete(key: string, result: unknown): Promise<void> {
    // El viaje por JSON garantiza que lo guardado sobreviviría a una base de datos real.
    this.records.set(key, { status: 'done', result: JSON.parse(JSON.stringify(result ?? null)) });
  }

  async release(key: string): Promise<void> {
    if (this.records.get(key)?.status === 'pending') this.records.delete(key);
  }
}

// ---------- checkpoints ----------

/** Todo lo que hace falta para continuar una ejecución en otro proceso. Debe ser serializable a JSON. */
export interface Checkpoint {
  runId: string;
  messages: Message[];
  /** Llamadas al modelo ya hechas. */
  steps: number;
  usage: Usage;
}

export interface CheckpointStore {
  /** Último checkpoint de la ejecución, si existe. Postgres: `SELECT state FROM checkpoints WHERE run_id = $1`. */
  load(runId: string): Promise<Checkpoint | undefined>;
  /** Reemplaza el checkpoint. Postgres: `INSERT … ON CONFLICT (run_id) DO UPDATE SET state = $2`. */
  save(checkpoint: Checkpoint): Promise<void>;
}

export class MemoryCheckpointStore implements CheckpointStore {
  private readonly data = new Map<string, string>();
  /** Número de escrituras, para las pruebas. */
  saves = 0;

  async load(runId: string): Promise<Checkpoint | undefined> {
    const json = this.data.get(runId);
    return json ? (JSON.parse(json) as Checkpoint) : undefined;
  }

  async save(checkpoint: Checkpoint): Promise<void> {
    this.saves++;
    this.data.set(checkpoint.runId, JSON.stringify(checkpoint));
  }
}
