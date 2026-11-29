// Hito 3. Paralelización por votación: tres clasificadores a la vez y agregación en código.
import type { ChatClient } from '@kit/types';
import { LLM_WHITELIST, VOTER_SYSTEMS, VoteOutput, askJson, type Route, type VoteResult } from './shared';

/** Un voto. Nunca lanza: un voto ilegible, fuera de lista o con error cuenta como abstención. */
async function castVote(client: ChatClient, system: string, text: string, model?: string): Promise<Route | null> {
  try {
    const salida = await askJson(client, { system, user: text, schema: VoteOutput, name: 'voto', model });
    return LLM_WHITELIST.find((r) => r === salida?.ruta) ?? null;
  } catch {
    return null;
  }
}

/** Mayoría absoluta sobre el total de votantes, no sobre los votos válidos. Sin mayoría, decide una persona. */
export function tally(votes: Array<Route | null>): VoteResult {
  const conteo = new Map<Route, number>();
  for (const v of votes) if (v) conteo.set(v, (conteo.get(v) ?? 0) + 1);
  const [ganadora] = [...conteo.entries()].sort((a, b) => b[1] - a[1]);
  if (ganadora && ganadora[1] > votes.length / 2) return { route: ganadora[0], source: 'vote', votes, agreement: ganadora[1] };
  return { route: 'humano', source: 'fallback', votes, agreement: 0 };
}

export async function voteRoute(client: ChatClient, text: string, model?: string): Promise<VoteResult> {
  // Las tres promesas se crean antes de esperar a ninguna: la latencia es la del voto más lento, no la suma.
  const votes = await Promise.all(VOTER_SYSTEMS.map((system) => castVote(client, system, text, model)));
  return tally(votes);
}
