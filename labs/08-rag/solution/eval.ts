// Hito 5. Eval de recuperación: sin modelo, sin red, determinista. Es la primera capa de la
// evaluación de un RAG: si el chunk correcto no llega, ningún prompt lo arregla.
import type { GoldenCase } from './golden';
import type { SearchFn } from './types';

/** Fracción de los esperados que aparece entre los k primeros recuperados. */
export function recallAtK(recuperados: string[], esperados: string[], k: number): number {
  if (esperados.length === 0) return 0;
  const top = new Set(recuperados.slice(0, k));
  return esperados.filter((e) => top.has(e)).length / esperados.length;
}

/** 1 / posición del primer recuperado relevante (desde 1). 0 si no aparece ninguno. */
export function reciprocalRank(recuperados: string[], esperados: string[]): number {
  const i = recuperados.findIndex((r) => esperados.includes(r));
  return i === -1 ? 0 : 1 / (i + 1);
}

export interface EvalCase {
  pregunta: string;
  esperados: string[];
  /** Ids de sección recuperados, en orden y sin repetidos. */
  recuperados: string[];
  recall: number;
  rr: number;
}

export interface EvalReport {
  k: number;
  /** Media de recall@k sobre todos los casos. */
  recall: number;
  /** Mean Reciprocal Rank sobre todos los casos. */
  mrr: number;
  casos: EvalCase[];
}

export async function evaluate(golden: GoldenCase[], search: SearchFn, k: number): Promise<EvalReport> {
  const casos: EvalCase[] = [];
  for (const caso of golden) {
    const hits = await search(caso.pregunta, k);
    // Varios chunks de la misma sección cuentan una sola vez: se evalúa contra secciones.
    const recuperados = [...new Set(hits.map((h) => h.chunk.seccionId))];
    casos.push({ ...caso, recuperados, recall: recallAtK(recuperados, caso.esperados, k), rr: reciprocalRank(recuperados, caso.esperados) });
  }
  const media = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  return { k, recall: media(casos.map((c) => c.recall)), mrr: media(casos.map((c) => c.rr)), casos };
}
