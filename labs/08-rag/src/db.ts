// Postgres embebido (PGlite) con la extensión pgvector. Este archivo viene resuelto.
// El SQL es el mismo que ejecutarías en un PostgreSQL real con `CREATE EXTENSION vector`.
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';
import type { Chunk } from './types';

export type Db = PGlite;

/** Abre una base en memoria (no escribe en disco) con el esquema del lab. */
export async function openDb(dimensions: number): Promise<Db> {
  if (!Number.isInteger(dimensions) || dimensions <= 0) throw new Error('dimensions debe ser un entero positivo');
  const db = new PGlite({ extensions: { vector } });
  await db.exec(`
    CREATE EXTENSION IF NOT EXISTS vector;

    CREATE TABLE chunks (
      id         text PRIMARY KEY,
      doc_id     text NOT NULL,
      seccion_id text NOT NULL,
      titulo     text NOT NULL,
      seccion    text NOT NULL,
      posicion   integer NOT NULL,
      texto      text NOT NULL,
      contenido  text NOT NULL,
      -- La dimensión es parte del tipo: cambiar de modelo de embeddings es una migración.
      embedding  vector(${dimensions}) NOT NULL,
      -- Columna generada: Postgres la mantiene sola en cada INSERT o UPDATE.
      tsv        tsvector GENERATED ALWAYS AS (to_tsvector('spanish', contenido)) STORED
    );

    -- Índice invertido para la búsqueda de texto.
    CREATE INDEX chunks_tsv_idx ON chunks USING gin (tsv);
    -- Índice aproximado para el vector. Con 22 filas no hace falta (sin índice la búsqueda es exacta);
    -- está aquí para que veas la sentencia que usarías con cientos de miles de filas.
    CREATE INDEX chunks_embedding_idx ON chunks USING hnsw (embedding vector_cosine_ops);
  `);
  return db;
}

/** pgvector recibe el vector como texto: '[0.1,0.2,…]'. */
export const toVectorLiteral = (v: number[]): string => `[${v.join(',')}]`;

export const COLUMNAS = 'id, doc_id, seccion_id, titulo, seccion, posicion, texto, contenido';

export interface ChunkRow {
  id: string;
  doc_id: string;
  seccion_id: string;
  titulo: string;
  seccion: string;
  posicion: number;
  texto: string;
  contenido: string;
}

export const rowToChunk = (r: ChunkRow): Chunk => ({
  id: r.id,
  docId: r.doc_id,
  seccionId: r.seccion_id,
  titulo: r.titulo,
  seccion: r.seccion,
  posicion: r.posicion,
  texto: r.texto,
  contenido: r.contenido,
});
