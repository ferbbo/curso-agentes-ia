// Puertos del servicio (dado). Cada interfaz es una frontera de almacenamiento o de red.
// Aquí viven en memoria; el comentario de cada método dice con qué se implementa en producción.
import type { Message } from '@kit/types';

/** Mensaje entrante ya normalizado. */
export interface InboundMessage {
  /** Id que asigna el canal. Es la clave de deduplicación. */
  id: string;
  /** Una conversación por remitente. */
  conversationId: string;
  from: string;
  text: string;
  /** Segundos desde epoch, según el canal. El orden de llegada no es confiable; este campo sí. */
  timestamp: number;
}

/** Bandeja de entrada durable. Guardar el mensaje y deduplicarlo son la misma operación. */
export interface Inbox {
  /**
   * Guarda el mensaje si su id es nuevo y devuelve `true`; si ya existía, devuelve `false` sin tocar nada.
   * Postgres: `INSERT INTO inbound_messages … ON CONFLICT (message_id) DO NOTHING` sobre un índice único.
   * Redis: `SET dedupe:<id> 1 NX EX <segundos>` solo deduplica; no guarda el mensaje.
   */
  add(msg: InboundMessage): Promise<boolean>;
  /** Postgres: `UPDATE inbound_messages SET status = 'processed' WHERE message_id = $1`. */
  markProcessed(id: string): Promise<void>;
  /** El agente falló de forma definitiva. Queda para revisión humana; no se reintenta solo. */
  markFailed(id: string, error: string): Promise<void>;
  /** Mensajes recibidos que nunca terminaron de procesarse (el proceso murió con ellos en la cola). */
  pending(): Promise<InboundMessage[]>;
}

/** Historial por conversación. Postgres: tabla de mensajes con índice por `conversation_id`. */
export interface Conversations {
  history(conversationId: string): Promise<Message[]>;
  append(conversationId: string, messages: Message[]): Promise<void>;
}

export type OutboxStatus = 'pending' | 'sending' | 'sent' | 'dead';

export interface OutboxItem {
  id: string;
  /** Clave única de la respuesta: `reply:<id del mensaje entrante>`. */
  dedupeKey: string;
  to: string;
  text: string;
  status: OutboxStatus;
  /** Envíos fallidos hasta ahora. */
  attempts: number;
  /** Milisegundos desde epoch. No se intenta antes. */
  nextAttemptAt: number;
  lastError?: string;
}

/** Cola de salida durable. */
export interface Outbox {
  /**
   * Encola una respuesta. Devuelve `false` si ya había una con la misma `dedupeKey`.
   * Postgres: `INSERT … ON CONFLICT (dedupe_key) DO NOTHING`.
   */
  add(item: { dedupeKey: string; to: string; text: string }, now: number): Promise<boolean>;
  /**
   * Reserva hasta `limit` respuestas vencidas, de la más antigua a la más nueva, y las deja en `sending`.
   * Postgres: `UPDATE outbox SET status = 'sending' WHERE id IN (SELECT id … WHERE status = 'pending'
   * AND next_attempt_at <= now() ORDER BY created_at LIMIT $1 FOR UPDATE SKIP LOCKED) RETURNING *`.
   */
  claimDue(now: number, limit: number): Promise<OutboxItem[]>;
  markSent(id: string): Promise<void>;
  /** Anota el fallo. Con `nextAttemptAt` vuelve a `pending`; con `null` queda `dead` (no se reintenta más). */
  markFailed(id: string, error: string, nextAttemptAt: number | null): Promise<void>;
  stats(): Promise<{ pending: number; sent: number; dead: number }>;
}

/** Envío al canal (la API de WhatsApp, por ejemplo). Recibe la clave por si el canal admite idempotencia. */
export interface Sender {
  send(to: string, text: string, dedupeKey: string): Promise<void>;
}
