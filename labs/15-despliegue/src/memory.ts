// Implementaciones en memoria de los puertos (dado). Sirven para las pruebas y para un solo proceso.
// Se pierden al reiniciar: en producción son tablas de Postgres (ver ./ports).
import type { Message } from '@kit/types';
import type { Conversations, Inbox, InboundMessage, Outbox, OutboxItem } from './ports';

export class MemoryInbox implements Inbox {
  readonly rows = new Map<string, { msg: InboundMessage; status: 'received' | 'processed' | 'failed'; error?: string }>();

  async add(msg: InboundMessage): Promise<boolean> {
    if (this.rows.has(msg.id)) return false;
    this.rows.set(msg.id, { msg: structuredClone(msg), status: 'received' });
    return true;
  }

  async markProcessed(id: string): Promise<void> {
    const fila = this.rows.get(id);
    if (fila) fila.status = 'processed';
  }

  async markFailed(id: string, error: string): Promise<void> {
    const fila = this.rows.get(id);
    if (fila) Object.assign(fila, { status: 'failed', error });
  }

  async pending(): Promise<InboundMessage[]> {
    return [...this.rows.values()].filter((f) => f.status === 'received').map((f) => structuredClone(f.msg));
  }

  status(id: string): string | undefined {
    return this.rows.get(id)?.status;
  }
}

export class MemoryConversations implements Conversations {
  private readonly data = new Map<string, Message[]>();

  async history(conversationId: string): Promise<Message[]> {
    return structuredClone(this.data.get(conversationId) ?? []);
  }

  async append(conversationId: string, messages: Message[]): Promise<void> {
    this.data.set(conversationId, [...(this.data.get(conversationId) ?? []), ...structuredClone(messages)]);
  }
}

export class MemoryOutbox implements Outbox {
  readonly items: OutboxItem[] = [];

  async add(item: { dedupeKey: string; to: string; text: string }, now: number): Promise<boolean> {
    if (this.items.some((i) => i.dedupeKey === item.dedupeKey)) return false;
    this.items.push({ ...item, id: `out_${this.items.length + 1}`, status: 'pending', attempts: 0, nextAttemptAt: now });
    return true;
  }

  async claimDue(now: number, limit: number): Promise<OutboxItem[]> {
    const vencidas = this.items.filter((i) => i.status === 'pending' && i.nextAttemptAt <= now).slice(0, limit);
    for (const i of vencidas) i.status = 'sending';
    return vencidas.map((i) => ({ ...i }));
  }

  async markSent(id: string): Promise<void> {
    const item = this.items.find((i) => i.id === id);
    if (item) item.status = 'sent';
  }

  async markFailed(id: string, error: string, nextAttemptAt: number | null): Promise<void> {
    const item = this.items.find((i) => i.id === id);
    if (!item) return;
    item.attempts++;
    item.lastError = error;
    item.status = nextAttemptAt === null ? 'dead' : 'pending';
    if (nextAttemptAt !== null) item.nextAttemptAt = nextAttemptAt;
  }

  async stats(): Promise<{ pending: number; sent: number; dead: number }> {
    const contar = (...s: OutboxItem['status'][]) => this.items.filter((i) => s.includes(i.status)).length;
    return { pending: contar('pending', 'sending'), sent: contar('sent'), dead: contar('dead') };
  }
}
