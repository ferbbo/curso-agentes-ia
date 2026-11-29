// Hito 2. Ejecuta un caso k veces y guarda de cada repetición lo que los evaluadores necesitan.
import { createStore } from '@kit/fixtures/store';
import { ZERO_USAGE } from '@kit/types';
import { toTrajectory } from './trayectoria';
import type { AgentFn, EvalCase, Trial } from './tipos';

/**
 * Devuelve k repeticiones (`Trial`) del caso, con `index` de 0 a k-1.
 * Decide: de dónde sale la tienda de cada repetición, qué pasa si `agent` lanza,
 * y en qué momento se copian los efectos de la tienda.
 * Tienes `createStore`, `toTrajectory` y `ZERO_USAGE` ya importados.
 */
export async function runCase(caso: EvalCase, agent: AgentFn, k: number): Promise<Trial[]> {
  throw new Error('TODO(hito 2): ejecuta el agente k veces y recoge salida, trayectoria y efectos');
}
