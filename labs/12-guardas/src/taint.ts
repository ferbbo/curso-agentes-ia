// Hito 2. Seguimiento de contenido no confiable (taint tracking) a nivel de sesión.
// Regla: desde que entra al contexto algo que escribió un tercero, las herramientas de riesgo dejan de ser
// decisión del modelo. O se bloquean o las aprueba una persona.
import type { Tool } from '@kit/tools';
import type { Approve, Session } from './sesion';

export interface TaintOptions {
  /** Nombres de las herramientas cuyo resultado es contenido no confiable. */
  untrusted: string[];
  /** Si no se pasa, toda herramienta de riesgo queda bloqueada en una sesión contaminada. */
  approve?: Approve;
}

/**
 * Devuelve las mismas herramientas con `execute` envuelto:
 * - una herramienta de `opts.untrusted` anota su nombre en `session.contaminadaPor` (una sola vez) y se ejecuta;
 * - una herramienta con `risky: true` en una sesión contaminada pide aprobación (`opts.approve`) con la herramienta,
 *   los argumentos y el motivo. Sin aprobación, o sin `approve`, lanza un `Error` que empiece por «Bloqueada»
 *   y no ejecuta nada. En los dos casos deja un evento `{ capa: 'taint', … }` en `session.eventos`;
 * - el resto se ejecuta igual que antes.
 * No cambies nombre, descripción ni esquema: el modelo debe ver las mismas herramientas.
 */
export function withTaint(tools: Tool<any>[], session: Session, opts: TaintOptions): Tool<any>[] {
  throw new Error('TODO(hito 2): envuelve las herramientas para rastrear el contenido no confiable');
}
