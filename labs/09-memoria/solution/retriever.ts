// Buscador de políticas ya resuelto. Es un puerto: el agente solo conoce `Retriever`.
// Esta implementación es léxica (BM25 en memoria) para que el lab no dependa de Postgres ni de un
// modelo de embeddings. En tu proyecto, el adaptador es la búsqueda híbrida del lab 8.
import { cargarPoliticas, type Documento } from '@kit/fixtures/politicas';
import { plano, terminos } from './texto';

export interface Pasaje {
  /** `documento#seccion`, por ejemplo `envios#costo`. Es lo que se cita. */
  id: string;
  /** Ruta de encabezados: `Envíos > Costo`. */
  ruta: string;
  texto: string;
}

export interface Resultado {
  pasaje: Pasaje;
  score: number;
}

export interface Retriever {
  /** Devuelve como máximo `k` pasajes, del más al menos relevante. Lista vacía si nada coincide. */
  search(consulta: string, k: number): Promise<Resultado[]>;
}

/** `Cómo se tramita` → `como-se-tramita`. */
const slug = (s: string) => plano(s).split(/[^a-z0-9]+/).filter(Boolean).join('-');

/** Un pasaje por sección `##` de cada documento; el texto anterior al primer `##` es la sección `intro`. */
export function pasajesDe(docs: Documento[]): Pasaje[] {
  const pasajes: Pasaje[] = [];
  for (const doc of docs) {
    let actual: { encabezado: string | null; lineas: string[] } = { encabezado: null, lineas: [] };
    const cerrar = () => {
      const texto = actual.lineas.join('\n').trim();
      if (texto) pasajes.push({ id: `${doc.id}#${actual.encabezado ? slug(actual.encabezado) : 'intro'}`, ruta: actual.encabezado ? `${doc.titulo} > ${actual.encabezado}` : doc.titulo, texto });
    };
    for (const linea of doc.texto.split('\n')) {
      const h2 = linea.match(/^##\s+(.+)$/);
      if (h2) {
        cerrar();
        actual = { encabezado: h2[1]!.trim(), lineas: [] };
      } else if (!/^#\s/.test(linea)) actual.lineas.push(linea);
    }
    cerrar();
  }
  return pasajes;
}

/** BM25 clásico (k1 = 1,2; b = 0,75) sobre los términos normalizados de ruta + texto. */
export function createPolicyRetriever(docs: Documento[] = cargarPoliticas()): Retriever {
  const pasajes = pasajesDe(docs);
  const bolsas = pasajes.map((p) => terminos(`${p.ruta} ${p.texto}`));
  const largoMedio = bolsas.reduce((s, b) => s + b.length, 0) / Math.max(1, bolsas.length);
  const df = new Map<string, number>();
  for (const b of bolsas) for (const t of new Set(b)) df.set(t, (df.get(t) ?? 0) + 1);
  const idf = (t: string) => Math.log(1 + (pasajes.length - (df.get(t) ?? 0) + 0.5) / ((df.get(t) ?? 0) + 0.5));

  return {
    async search(consulta, k) {
      const q = [...new Set(terminos(consulta))];
      return bolsas
        .map((bolsa, i) => {
          let score = 0;
          for (const t of q) {
            const tf = bolsa.filter((x) => x === t).length;
            if (tf > 0) score += (idf(t) * tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * bolsa.length) / largoMedio));
          }
          return { pasaje: pasajes[i]!, score };
        })
        .filter((r) => r.score > 0)
        .sort((a, b) => b.score - a.score || a.pasaje.id.localeCompare(b.pasaje.id))
        .slice(0, Math.max(0, k));
    },
  };
}
