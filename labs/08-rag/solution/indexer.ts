// Hito 2. Indexar: un embedding por chunk y una fila por chunk. El texto completo lo indexa
// Postgres solo, con la columna generada `tsv`.
import { toVectorLiteral, type Db } from './db';
import type { Chunk, Embedder } from './types';

export async function indexChunks(db: Db, embedder: Embedder, chunks: Chunk[]): Promise<number> {
  if (chunks.length === 0) return 0;
  // Una sola llamada al embedder para todo el lote, con el prefijo de documento.
  const vectores = await embedder.embed(chunks.map((c) => c.contenido), 'passage');
  if (vectores.length !== chunks.length) throw new Error(`El embedder devolvió ${vectores.length} vectores para ${chunks.length} chunks.`);

  await db.transaction(async (tx) => {
    for (const [i, c] of chunks.entries()) {
      const v = vectores[i]!;
      if (v.length !== embedder.dimensions) throw new Error(`Vector de ${v.length} dimensiones; se esperaban ${embedder.dimensions}.`);
      // Reindexar el mismo documento actualiza la fila en vez de duplicarla.
      await tx.query(
        `INSERT INTO chunks (id, doc_id, seccion_id, titulo, seccion, posicion, texto, contenido, embedding)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::vector)
         ON CONFLICT (id) DO UPDATE SET
           doc_id = EXCLUDED.doc_id, seccion_id = EXCLUDED.seccion_id, titulo = EXCLUDED.titulo, seccion = EXCLUDED.seccion,
           posicion = EXCLUDED.posicion, texto = EXCLUDED.texto, contenido = EXCLUDED.contenido, embedding = EXCLUDED.embedding`,
        [c.id, c.docId, c.seccionId, c.titulo, c.seccion, c.posicion, c.texto, c.contenido, toVectorLiteral(v)],
      );
    }
    // Lo que ya no existe en el documento sale del índice: un chunk huérfano es una respuesta desactualizada.
    const docs = [...new Set(chunks.map((c) => c.docId))];
    await tx.query('DELETE FROM chunks WHERE doc_id = ANY($1::text[]) AND NOT (id = ANY($2::text[]))', [docs, chunks.map((c) => c.id)]);
  });
  return chunks.length;
}
