// Hito 3. Tres buscadores sobre la misma tabla: vectorial, de texto e híbrido con RRF.
import { COLUMNAS, rowToChunk, toVectorLiteral, type ChunkRow, type Db } from './db';
import type { Embedder, Hit } from './types';

/** Vecinos más cercanos por distancia coseno (`<=>`). */
export async function searchVector(db: Db, embedder: Embedder, query: string, k: number): Promise<Hit[]> {
  const [v] = await embedder.embed([query], 'query');
  const res = await db.query<ChunkRow & { similitud: number }>(
    `SELECT ${COLUMNAS}, 1 - (embedding <=> $1::vector) AS similitud
       FROM chunks
      ORDER BY embedding <=> $1::vector
      LIMIT $2`,
    [toVectorLiteral(v!), k],
  );
  return res.rows.map((r) => ({ chunk: rowToChunk(r), score: Number(r.similitud), similitud: Number(r.similitud) }));
}

/**
 * Búsqueda de texto completo en español. `plainto_tsquery` une los términos con AND, y una pregunta
 * en lenguaje natural casi nunca tiene todas sus palabras en un mismo chunk: se cambia a OR y se
 * deja que `ts_rank_cd` ordene.
 */
export async function searchText(db: Db, query: string, k: number): Promise<Hit[]> {
  const res = await db.query<ChunkRow & { rango: number }>(
    `WITH q AS (
       SELECT to_tsquery('spanish', replace(plainto_tsquery('spanish', $1)::text, '&', '|')) AS consulta
     )
     SELECT ${COLUMNAS}, ts_rank_cd(tsv, q.consulta) AS rango
       FROM chunks, q
      WHERE tsv @@ q.consulta
      ORDER BY rango DESC, id
      LIMIT $2`,
    [query, k],
  );
  return res.rows.map((r) => ({ chunk: rowToChunk(r), score: Number(r.rango) }));
}

/**
 * Reciprocal Rank Fusion: cada lista aporta 1 / (k + posición) a cada id, con la posición desde 1.
 * Solo usa posiciones, así que no importa que un coseno y un ts_rank no sean comparables.
 */
export function rrf(listas: string[][], k = 60): Array<{ id: string; score: number }> {
  const puntos = new Map<string, number>();
  for (const lista of listas) {
    lista.forEach((id, i) => puntos.set(id, (puntos.get(id) ?? 0) + 1 / (k + i + 1)));
  }
  return [...puntos.entries()]
    .map(([id, score]) => ({ id, score }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

export interface HybridOptions {
  /** Cuántos candidatos pide a cada buscador antes de fusionar. */
  candidatos?: number;
  rrfK?: number;
}

export async function searchHybrid(db: Db, embedder: Embedder, query: string, k: number, opts: HybridOptions = {}): Promise<Hit[]> {
  const candidatos = Math.max(k, opts.candidatos ?? 20);
  const [porVector, porTexto] = await Promise.all([searchVector(db, embedder, query, candidatos), searchText(db, query, candidatos)]);
  const porId = new Map<string, Hit>();
  // El orden importa: los de vector van después para que `similitud` no se pierda al fusionar.
  for (const h of [...porTexto, ...porVector]) porId.set(h.chunk.id, h);
  return rrf([porVector.map((h) => h.chunk.id), porTexto.map((h) => h.chunk.id)], opts.rrfK)
    .slice(0, k)
    .map(({ id, score }) => ({ chunk: porId.get(id)!.chunk, score, similitud: porId.get(id)!.similitud }));
}
