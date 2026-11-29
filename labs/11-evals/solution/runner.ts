// Hito 2. Ejecuta un caso k veces y guarda de cada repetición lo que los evaluadores necesitan.
import { createStore } from '@kit/fixtures/store';
import { ZERO_USAGE } from '@kit/types';
import { toTrajectory } from './trayectoria';
import type { AgentFn, EvalCase, Trial } from './tipos';

export async function runCase(caso: EvalCase, agent: AgentFn, k: number): Promise<Trial[]> {
  const trials: Trial[] = [];
  // En serie: k repeticiones en paralelo chocan con el límite de tokens por minuto y no dan mejor señal.
  for (let index = 0; index < k; index++) {
    // Tienda nueva por repetición: si se compartiera, la segunda cancelación fallaría por culpa de la primera.
    const store = createStore();
    try {
      const r = await agent(caso.input, store);
      trials.push({ caseId: caso.id, index, output: r.output, trajectory: toTrajectory(r.messages), efectos: [...store.efectos], stopReason: r.stopReason, usage: r.usage });
    } catch (e) {
      // Un 429 o un `failed_generation` reprueban esta repetición, no tumban la suite.
      // Los efectos se copian igual: pudo haber ejecutado algo antes de fallar.
      trials.push({ caseId: caso.id, index, output: '', trajectory: [], efectos: [...store.efectos], stopReason: 'error', usage: ZERO_USAGE, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return trials;
}
