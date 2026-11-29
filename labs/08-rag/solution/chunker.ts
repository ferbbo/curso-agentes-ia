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

export function chunkDocument(doc: Documento, opts: ChunkOptions = {}): Chunk[] {
  const maxTokens = opts.maxTokens ?? 200;

  // 1. Secciones: el texto anterior al primer `##` es la sección «intro».
  const secciones: Array<{ encabezado: string | null; lineas: string[] }> = [{ encabezado: null, lineas: [] }];
  for (const linea of doc.texto.split('\n')) {
    const h2 = linea.match(/^##\s+(.+)$/);
    if (h2) secciones.push({ encabezado: h2[1]!.trim(), lineas: [] });
    else if (!/^#\s/.test(linea)) secciones.at(-1)!.lineas.push(linea);
  }

  const chunks: Chunk[] = [];
  for (const s of secciones) {
    const parrafos = s.lineas.join('\n').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    if (parrafos.length === 0) continue;
    const seccion = s.encabezado ?? doc.titulo;
    const seccionId = `${doc.id}#${s.encabezado ? slug(s.encabezado) : 'intro'}`;
    const ruta = s.encabezado ? `${doc.titulo} > ${s.encabezado}` : doc.titulo;

    // 2. Agrupa párrafos consecutivos mientras quepan en el presupuesto. Sin solapamiento.
    const grupos: string[][] = [[]];
    for (const p of parrafos) {
      const actual = grupos.at(-1)!;
      if (actual.length > 0 && estimateTokens([...actual, p].join('\n\n')) > maxTokens) grupos.push([p]);
      else actual.push(p);
    }

    grupos.forEach((grupo, i) => {
      const texto = grupo.join('\n\n');
      chunks.push({
        id: i === 0 ? seccionId : `${seccionId}:${i + 1}`,
        docId: doc.id,
        seccionId,
        titulo: doc.titulo,
        seccion,
        posicion: chunks.length,
        texto,
        // 3. La ruta de encabezados viaja con el texto: un chunk suelto debe entenderse sin su documento.
        contenido: `${ruta}\n${texto}`,
      });
    });
  }
  return chunks;
}

export const chunkDocuments = (docs: Documento[], opts?: ChunkOptions): Chunk[] => docs.flatMap((d) => chunkDocument(d, opts));
