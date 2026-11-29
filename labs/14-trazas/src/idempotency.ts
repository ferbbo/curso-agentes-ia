// Hito 3. Idempotencia de herramientas de riesgo por clave.
//
// Dado: el almacén de claves (./stores) y la firma canónica de una llamada (./canonical).
// Tú escribes: idempotent y protect.
import type { Tool } from '@kit/tools';
import type { IdempotencyStore } from './stores';

/**
 * Devuelve la misma herramienta, pero una operación lógica produce su efecto una sola vez.
 * La clave es `${scope}:${signature(tool.name, input)}`: `scope` identifica la unidad de trabajo
 * (el id del mensaje entrante o de la ejecución) y la firma, la herramienta con sus argumentos.
 *
 * - Clave nueva: ejecuta, guarda el resultado (`complete`) y lo devuelve.
 * - Clave `done`: devuelve el resultado guardado sin ejecutar.
 * - Clave `pending`: no ejecuta; lanza un error que diga que la operación quedó «en curso» y que debe escalarse a una persona.
 * - Si la herramienta lanza, libera la clave (`release`) y relanza.
 * - Si falla `complete`, la clave debe quedar `pending`: el efecto ya ocurrió.
 */
export function idempotent<I>(tool: Tool<I>, store: IdempotencyStore, scope: string): Tool<I> {
  throw new Error('TODO(hito 3): envuelve execute con claim / complete / release');
}

/** Aplica `idempotent` solo a las herramientas marcadas `risky`. Las de lectura no lo necesitan. */
export function protect(tools: Tool<any>[], store: IdempotencyStore, scope: string): Tool<any>[] {
  throw new Error('TODO(hito 3): envuelve solo las herramientas con risky: true');
}
