// Hito 3. Tres buscadores sobre la misma tabla: vectorial, de texto e híbrido con RRF.
import { COLUMNAS, rowToChunk, toVectorLiteral, type ChunkRow, type Db } from './db';
import type { Embedder, Hit } from './types';

/**
 * Los `k` chunks más cercanos a la consulta por distancia coseno (operador `<=>` de pgvector).
 * El embedding de la consulta se pide con `kind = 'query'`.
 * Cada resultado trae `similitud` = 1 − distancia, y `score` con el mismo valor.
 */
export async function searchVector(db: Db, embedder: Embedder, query: string, k: number): Promise<Hit[]> {
  throw new Error('TODO(hito 3): búsqueda vectorial con el operador <=>');
}

/**
 * Búsqueda de texto completo en español sobre la columna `tsv`, ordenada por `ts_rank_cd`
 * (los empates, por `id`). Los términos de la consulta se unen con OR, no con AND.
 * Una consulta sin términos útiles devuelve una lista vacía. `score` es el rango; no hay `similitud`.
 */
export async function searchText(db: Db, query: string, k: number): Promise<Hit[]> {
  throw new Error('TODO(hito 3): búsqueda de texto con tsquery en español');
}

/**
 * Reciprocal Rank Fusion. Recibe listas de ids ordenadas de mejor a peor y devuelve los ids
 * ordenados por la suma de 1 / (k + posición), con la posición contada desde 1.
 * Los empates se resuelven por `id` ascendente.
 */
export function rrf(listas: string[][], k = 60): Array<{ id: string; score: number }> {
  throw new Error('TODO(hito 3): fusión por rangos recíprocos');
}

export interface HybridOptions {
  /** Cuántos candidatos pide a cada buscador antes de fusionar (20 por defecto, nunca menos que k). */
  candidatos?: number;
  rrfK?: number;
}

/**
 * Lanza las dos búsquedas, fusiona sus listas con `rrf` y devuelve los `k` mejores.
 * `score` es el puntaje RRF. `similitud` se conserva cuando el chunk salió en la búsqueda vectorial.
 */
export async function searchHybrid(db: Db, embedder: Embedder, query: string, k: number, opts: HybridOptions = {}): Promise<Hit[]> {
  throw new Error('TODO(hito 3): búsqueda híbrida = vectorial + texto + rrf');
}
