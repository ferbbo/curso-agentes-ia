// Hito 1. Trocear un documento Markdown por su estructura: secciones `##` y, si una sección
// no cabe en el presupuesto, grupos de párrafos.
import { estimateTokens } from '@kit/tokens';
import type { Documento } from '@kit/fixtures/politicas';
import type { Chunk } from './types';

export interface ChunkOptions {
  /** Tope aproximado de tokens del texto de un chunk. Un párrafo más largo que el tope no se parte. */
  maxTokens?: number;
}

/** `Cómo se paga el reembolso` → `como-se-paga-el-reembolso`. */
export const slug = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * Devuelve los chunks de un documento, en orden.
 *
 * Contrato (lo comprueban las pruebas del hito 1):
 * - Una sección por encabezado `##`. El texto anterior al primer `##` es la sección `intro`
 *   y su `seccion` es el título del documento. La línea del título (`# …`) no entra en ningún chunk.
 * - `seccionId` = `<doc.id>#<slug del encabezado>` (o `<doc.id>#intro`).
 * - Si el texto de una sección supera `maxTokens` (200 por defecto, medido con `estimateTokens`),
 *   se parte en grupos de párrafos consecutivos. Nunca se corta un párrafo y no hay solapamiento.
 *   El primer grupo conserva el id de la sección; los siguientes son `<seccionId>:2`, `<seccionId>:3`…
 * - `texto` es el cuerpo sin encabezados; `contenido` es `<título> > <encabezado>\n<texto>`
 *   (solo `<título>\n<texto>` en la intro).
 * - `posicion` cuenta los chunks del documento desde 0. Las secciones vacías no producen chunk.
 */
export function chunkDocument(doc: Documento, opts: ChunkOptions = {}): Chunk[] {
  throw new Error('TODO(hito 1): trocea el documento por encabezados y párrafos');
}

export const chunkDocuments = (docs: Documento[], opts?: ChunkOptions): Chunk[] => docs.flatMap((d) => chunkDocument(d, opts));
