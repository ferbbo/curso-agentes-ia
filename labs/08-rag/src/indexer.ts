// Hito 2. Indexar: un embedding por chunk y una fila por chunk. El texto completo lo indexa
// Postgres solo, con la columna generada `tsv` (mira el esquema en db.ts).
import { toVectorLiteral, type Db } from './db';
import type { Chunk, Embedder } from './types';

/**
 * Guarda los chunks en la tabla `chunks` y devuelve cuántos indexó.
 *
 * Contrato (lo comprueban las pruebas del hito 2):
 * - Una sola llamada a `embedder.embed` con el `contenido` de todos los chunks y `kind = 'passage'`.
 * - Idempotente: volver a indexar un chunk con el mismo `id` actualiza su fila, no la duplica.
 * - Los chunks de un documento que ya no vienen en `chunks` se borran del índice.
 * - Todo o nada: si algo falla a mitad de camino, la tabla queda como estaba.
 */
export async function indexChunks(db: Db, embedder: Embedder, chunks: Chunk[]): Promise<number> {
  throw new Error('TODO(hito 2): calcula los embeddings e inserta las filas con upsert');
}
