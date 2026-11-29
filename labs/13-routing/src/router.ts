// RoutingClient: un ChatClient que decide qué modelo atiende cada petición y cuánto le cuesta a cada cliente.
// Quien lo usa (runAgent, un workflow) no cambia: sigue llamando a `chat`.
import type { ChatClient, ChatRequest, ChatResponse } from '@kit/types';
import { ANON, type RouteRecord, type RoutingOptions } from './types';

// Vas a necesitar: `costUSD` (@kit/pricing), `complexityByRules` y `classifyWithModel` (./signals),
// `isRetryable` (./checks), `callWithTimeout` (./timeout) y `BudgetExceededError` (./types).

export class RoutingClient implements ChatClient {
  /** Una fila por petición atendida, en orden. */
  readonly log: RouteRecord[] = [];
  /** Gasto acumulado por cliente, en dólares. */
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

  /**
   * Atiende una petición. Crece con los hitos; cada parte solo actúa si su opción está configurada.
   *
   * Hito 1. Elige nivel: reglas (`opts.rules` o `complexityByRules`); si dudan y `opts.classify`, clasificador
   *         con el modelo rápido; lo que siga en duda va al capaz. Llama al destino con `callWithTimeout`
   *         y anota un `RouteRecord` en `log` (`picked`, `via`, `served` = `res.model`).
   * Hito 2. Si atendió el rápido y hay `opts.verify`, verifica; si no pasa, llama al capaz y devuelve esa respuesta.
   * Hito 3. Si una llamada falla con un error transitorio y hay `opts.backup`, la repite en el respaldo.
   * Hito 4. Carga a `ledger` el costo de CADA llamada (`costUSD` con el modelo que la atendió y `opts.prices`).
   *         Antes de llamar a nadie: gasto >= `hardUSD` lanza `BudgetExceededError`; gasto >= `softUSD` degrada
   *         (modelo rápido, sin clasificador ni escalamiento, `via: 'budget'`).
   */
  async chat(_req: ChatRequest, _ctx: { tenant?: string } = {}): Promise<ChatResponse> {
    throw new Error('TODO(hito 1): router previo');
  }
}
