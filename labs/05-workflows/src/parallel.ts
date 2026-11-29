// Hito 3. Paralelización por votación: tres clasificadores a la vez y agregación en código.
import type { ChatClient } from '@kit/types';
import { LLM_WHITELIST, VOTER_SYSTEMS, VoteOutput, askJson, type Route, type VoteResult } from './shared';

/**
 * Agrega los votos en código. Gana la ruta con mayoría absoluta sobre el total de votantes
 * (2 de 3), contando los `null` como abstenciones. Sin mayoría: `humano` con `source: 'fallback'` y `agreement: 0`.
 */
export function tally(votes: Array<Route | null>): VoteResult {
  throw new Error('TODO(hito 3): cuenta los votos y exige mayoría');
}

/**
 * Pide un voto a cada prompt de `VOTER_SYSTEMS` (con `askJson` y `VoteOutput`), los tres a la vez, y agrega con `tally`.
 * Un voto ilegible, fuera de `LLM_WHITELIST` o cuya llamada falla vale `null` y no afecta a los otros dos.
 */
export async function voteRoute(client: ChatClient, text: string, model?: string): Promise<VoteResult> {
  throw new Error('TODO(hito 3): lanza los tres votos con Promise.all y agrégalos');
}
