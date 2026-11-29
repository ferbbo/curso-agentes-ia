// RoutingClient: un ChatClient que decide qué modelo atiende cada petición y cuánto le cuesta a cada cliente.
// Quien lo usa (runAgent, un workflow) no cambia: sigue llamando a `chat`.
import type { ChatClient, ChatRequest, ChatResponse } from '@kit/types';
import { costUSD } from '@kit/pricing';
import { classifyWithModel, complexityByRules } from './signals';
import { callWithTimeout } from './timeout';
import { ANON, BudgetExceededError, type RouteRecord, type RoutingOptions, type Target } from './types';
import { isRetryable } from './checks';

export class RoutingClient implements ChatClient {
  /** Una fila por petición atendida, en orden. */
  readonly log: RouteRecord[] = [];
  private readonly ledger = new Map<string, number>();

  constructor(private readonly opts: RoutingOptions) {}

  /** Dólares gastados por un cliente desde que existe este router. */
  spent(tenant: string = ANON): number {
    return this.ledger.get(tenant) ?? 0;
  }

  /** Vista del router atada a un cliente: es un ChatClient normal, sirve para `runAgent`. */
  forTenant(tenant: string): ChatClient {
    return { chat: (req) => this.chat(req, { tenant }) };
  }

  async chat(req: ChatRequest, ctx: { tenant?: string } = {}): Promise<ChatResponse> {
    const { fast, smart, verify, budget } = this.opts;
    const tenant = ctx.tenant ?? ANON;
    const rec: RouteRecord = { tenant, picked: 'fast', via: 'rules', served: '', escalated: false, fallback: false, costUSD: 0 };

    // Presupuesto: se decide con lo ya gastado, antes de llamar a nadie.
    const spent = this.spent(tenant);
    if (budget && spent >= budget.hardUSD) throw new BudgetExceededError(tenant, spent, budget.hardUSD);
    const degraded = !!budget && spent >= budget.softUSD;

    // Router previo: elige nivel sin haber visto ninguna respuesta.
    if (degraded) rec.via = 'budget';
    else rec.picked = await this.pick(req, rec);

    // Cascada: la respuesta del rápido se verifica; si no pasa, se paga otra llamada al capaz.
    let res = await this.call(rec.picked === 'fast' ? fast : smart, req, rec);
    if (rec.picked === 'fast' && verify && !degraded && !(await verify(req, res))) {
      rec.escalated = true;
      res = await this.call(smart, req, rec);
    }

    rec.served = res.model;
    this.log.push(rec);
    return res;
  }

  private async pick(req: ChatRequest, rec: RouteRecord): Promise<'fast' | 'smart'> {
    let complexity = (this.opts.rules ?? complexityByRules)(req);
    if (complexity === 'unsure' && this.opts.classify) {
      rec.via = 'classifier';
      complexity = await classifyWithModel(req, (r) => this.call(this.opts.fast, r, rec));
    }
    // Lo que sigue en duda va al capaz: equivocarse hacia arriba cuesta dinero; hacia abajo, una mala respuesta.
    return complexity === 'simple' ? 'fast' : 'smart';
  }

  /** Toda llamada a un modelo pasa por aquí: tiempo máximo, respaldo y cargo al cliente. */
  private async call(target: Target, req: ChatRequest, rec: RouteRecord): Promise<ChatResponse> {
    const { backup, timeoutMs, prices } = this.opts;
    let served = target;
    let res: ChatResponse;
    try {
      res = await callWithTimeout(target, req, timeoutMs);
    } catch (error) {
      if (!backup || !isRetryable(error)) throw error;
      served = backup;
      rec.fallback = true;
      res = await callWithTimeout(backup, req, timeoutMs);
    }
    const cost = costUSD(res.usage, served.model, prices);
    rec.costUSD += cost;
    this.ledger.set(rec.tenant, this.spent(rec.tenant) + cost);
    return res;
  }
}
