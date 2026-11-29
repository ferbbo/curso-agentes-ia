// Hito 5. Eval de recuperación: sin modelo, sin red, determinista. Es la primera capa de la
// evaluación de un RAG: si el chunk correcto no llega, ningún prompt lo arregla.
import type { GoldenCase } from './golden';
import type { SearchFn } from './types';

/** Fracción de los `esperados` que aparece entre los `k` primeros `recuperados`. 0 si no hay esperados. */
export function recallAtK(recuperados: string[], esperados: string[], k: number): number {
  throw new Error('TODO(hito 5): recall@k');
}

/** 1 / posición (desde 1) del primer recuperado que está en `esperados`. 0 si no aparece ninguno. */
export function reciprocalRank(recuperados: string[], esperados: string[]): number {
  throw new Error('TODO(hito 5): reciprocal rank');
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
  /** Mean Reciprocal Rank: media de `rr` sobre todos los casos. */
  mrr: number;
  casos: EvalCase[];
}

/**
 * Ejecuta `search(pregunta, k)` para cada caso y calcula las métricas.
 * Se evalúa contra secciones: varios chunks con el mismo `seccionId` cuentan una sola vez.
 */
export async function evaluate(golden: GoldenCase[], search: SearchFn, k: number): Promise<EvalReport> {
  throw new Error('TODO(hito 5): ejecuta el conjunto dorado y promedia');
}
