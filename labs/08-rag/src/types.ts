// Tipos compartidos del lab. Este archivo viene resuelto.

/** Un trozo indexable de un documento, con la metadata que hace falta para citarlo y filtrarlo. */
export interface Chunk {
  /** Único en el índice: `envios#costo`, o `envios#costo:2` si la sección se partió. */
  id: string;
  docId: string;
  /** Sección de origen: `envios#costo`. Es lo que se cita y lo que usa el conjunto dorado. */
  seccionId: string;
  /** Título del documento. */
  titulo: string;
  /** Encabezado de la sección. */
  seccion: string;
  /** Orden dentro del documento, desde 0. */
  posicion: number;
  /** El texto tal como está en el documento. */
  texto: string;
  /** Lo que se indexa y se le muestra al modelo: ruta de encabezados + texto. */
  contenido: string;
}

/**
 * Puerto de embeddings. `kind` existe porque los modelos E5 esperan un prefijo distinto
 * para la consulta (`query: `) y para el documento (`passage: `).
 */
export interface Embedder {
  readonly dimensions: number;
  embed(texts: string[], kind: 'query' | 'passage'): Promise<number[][]>;
}

/** Un resultado de búsqueda. */
export interface Hit {
  chunk: Chunk;
  /** Puntaje de la lista de la que salió: similitud coseno, ts_rank_cd o RRF. Solo sirve para ordenar dentro de esa lista. */
  score: number;
  /** Similitud coseno con la consulta (0 a 1). Solo la traen los resultados que pasaron por la búsqueda vectorial. */
  similitud?: number;
}

export type SearchFn = (query: string, k: number) => Promise<Hit[]>;
