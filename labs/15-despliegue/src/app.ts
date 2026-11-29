// Hitos 1, 2 y 5. La aplicación HTTP: webhook y health.
//
// Dado: los tipos, parsePayload (./payload) y la firma de ejemplo (./signature).
// Tú escribes las dos rutas, por partes:
//   hito 1 → POST /webhook verifica la firma sobre el cuerpo crudo y responde 200 sin esperar al agente
//   hito 2 → guarda cada mensaje en la bandeja (que deduplica) y encola solo los nuevos
//   hito 5 → GET /health, y 503 en ambas rutas mientras el servicio se apaga
import { Hono } from 'hono';
import type { Inbox, InboundMessage, Outbox } from './ports';

export interface AppDeps {
  /** Secreto compartido con el canal para la firma HMAC. */
  secret: string;
  inbox: Inbox;
  outbox: Outbox;
  worker: { enqueue(msg: InboundMessage): void; size(): number };
  /** `true` desde que empieza el apagado. */
  isDraining: () => boolean;
}

/**
 * POST /webhook
 *   - firma inválida o ausente (cabecera SIGNATURE_HEADER) → 401 `{ error }`, sin guardar ni encolar
 *   - firma válida → 200 `{ accepted, duplicates }`
 *   - apagando → 503
 * GET /health
 *   - 200 `{ status: 'ok', inflight, outbox: { pending, sent, dead } }`
 *   - apagando → 503 `{ status: 'draining' }`
 * Sin `deps.secret`, lanza un error que mencione el «secreto»: el servicio no debe arrancar abierto.
 */
export function createApp(deps: AppDeps): Hono {
  throw new Error('TODO(hito 1): crea la aplicación Hono con POST /webhook (y, en el hito 5, GET /health)');
}
