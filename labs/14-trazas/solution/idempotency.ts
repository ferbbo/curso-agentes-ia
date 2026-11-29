// Hito 3. Idempotencia de herramientas de riesgo por clave.
import type { Tool } from '@kit/tools';
import { signature } from './canonical';
import type { IdempotencyStore } from './stores';

/**
 * Devuelve la misma herramienta, pero una operación lógica (misma herramienta, mismos argumentos, mismo `scope`)
 * produce su efecto una sola vez. `scope` identifica la unidad de trabajo: el id del mensaje entrante o de la ejecución.
 */
export function idempotent<I>(tool: Tool<I>, store: IdempotencyStore, scope: string): Tool<I> {
  return {
    ...tool,
    async execute(input, ctx) {
      const key = `${scope}:${signature(tool.name, input)}`;
      const claim = await store.claim(key);
      if (!claim.claimed) {
        if (claim.record.status === 'done') return claim.record.result;
        throw new Error(
          `la operación ${tool.name} con estos argumentos quedó en curso en un intento anterior y no se sabe si se aplicó. No la repitas: escala el caso a una persona.`,
        );
      }
      let result: unknown;
      try {
        result = await tool.execute(input, ctx);
      } catch (e) {
        // La herramienta lanzó: por contrato, no hubo efecto. Se libera la clave para permitir otro intento.
        await store.release(key);
        throw e;
      }
      // Si esta escritura falla, la clave queda `pending` a propósito: el efecto ya ocurrió y no debe repetirse.
      await store.complete(key, result);
      return result;
    },
  };
}

/** Aplica `idempotent` solo a las herramientas marcadas `risky`. Las de lectura no lo necesitan. */
export function protect(tools: Tool<any>[], store: IdempotencyStore, scope: string): Tool<any>[] {
  return tools.map((t) => (t.risky ? idempotent(t, store, scope) : t));
}
