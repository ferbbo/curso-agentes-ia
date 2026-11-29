// Dos adaptadores del puerto Embedder. Este archivo viene resuelto.
//  - HashEmbedder: determinista y sin red. Es el que usan las pruebas.
//  - LocalE5Embedder: el modelo real, corre en tu máquina con transformers.js. Es el que usa run.ts.
import { DIMENSION_EMBEDDINGS, MODELO_EMBEDDINGS } from '@kit/models';
import type { Embedder } from './types';

const VACIAS = new Set(
  'a al algo ante como con cual cuando de del desde donde el ella ellos en entre era es esa ese eso esta este esto fue ha hay la las le les lo los mas me mi mis muy ni no nos o para pero por que se si sin sobre su sus te tu tus un una uno unos y ya yo'.split(' '),
);

/** Minúsculas, sin tildes, sin signos; quita palabras vacías y recorta plurales. */
export function normalizar(texto: string): string[] {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length > 1 && !VACIAS.has(p))
    .map((p) => (p.length > 4 ? p.replace(/(es|s)$/, '') : p));
}

// FNV-1a de 32 bits: estable entre máquinas y versiones de Node.
function fnv(texto: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Embedder de juguete: bolsa de palabras y de trigramas de caracteres, proyectada con un hash
 * a un vector de tamaño fijo y normalizada. No entiende sinónimos ni paráfrasis; solo parecido
 * de superficie (y tolera tildes y errores de tecleo). Sirve para probar la tubería completa
 * con el mismo resultado en cada ejecución, no para medir calidad de recuperación.
 */
export class HashEmbedder implements Embedder {
  constructor(readonly dimensions: number = DIMENSION_EMBEDDINGS) {}

  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((t) => this.uno(t));
  }

  private uno(texto: string): number[] {
    const v = new Array<number>(this.dimensions).fill(0);
    const sumar = (rasgo: string, peso: number) => {
      const h = fnv(rasgo);
      // El bit alto decide el signo: así las colisiones se cancelan en promedio en vez de acumularse.
      v[h % this.dimensions]! += h & 0x80000000 ? -peso : peso;
    };
    for (const palabra of normalizar(texto)) {
      sumar(`p:${palabra}`, 1);
      const borde = `^${palabra}$`;
      for (let i = 0; i + 3 <= borde.length; i++) sumar(`t:${borde.slice(i, i + 3)}`, 0.5);
    }
    const norma = Math.hypot(...v) || 1;
    return v.map((x) => x / norma);
  }
}

/**
 * Embeddings reales en local con `Xenova/multilingual-e5-small` (384 dimensiones).
 * La primera llamada descarga el modelo de huggingface.co y lo deja en caché; las siguientes no usan red.
 * El import es dinámico para que las pruebas no carguen onnxruntime.
 */
export class LocalE5Embedder implements Embedder {
  readonly dimensions = DIMENSION_EMBEDDINGS;
  private extractor: Promise<(textos: string[], opciones: { pooling: 'mean'; normalize: boolean }) => Promise<{ tolist(): unknown }>> | null = null;

  constructor(private readonly modelo: string = MODELO_EMBEDDINGS) {}

  async embed(texts: string[], kind: 'query' | 'passage'): Promise<number[][]> {
    this.extractor ??= import('@huggingface/transformers').then(
      async ({ pipeline }) => (await pipeline('feature-extraction', this.modelo)) as never,
    );
    const extractor = await this.extractor;
    // E5 se entrenó con estos prefijos: sin ellos la recuperación empeora.
    const salida = await extractor(texts.map((t) => `${kind}: ${t}`), { pooling: 'mean', normalize: true });
    return salida.tolist() as number[][];
  }
}
