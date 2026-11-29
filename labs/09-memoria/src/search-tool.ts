// Hito 1. La búsqueda como herramienta: el modelo decide cuándo buscar, con qué palabras y si vuelve a buscar.
import { z } from 'zod';
import { defineTool, type Tool } from '@kit/tools';
import { estimateTokens } from '@kit/tokens';
import type { Retriever } from './retriever';

export interface SearchToolOptions {
  /** Pasajes por búsqueda (3 por defecto). */
  k?: number;
  /** Presupuesto aproximado de tokens para los pasajes de un resultado (400 por defecto). El primero entra siempre. */
  maxTokens?: number;
}

/**
 * Crea la herramienta `buscar_politicas` sobre un `Retriever`.
 *
 * Contrato (lo comprueban las pruebas del hito 1):
 * - Un solo argumento: `consulta` (string, mínimo 3 caracteres).
 * - La descripción le dice al modelo cuándo usarla, cuándo no y que puede volver a buscar con otras palabras.
 * - Con resultados devuelve texto. La primera línea es la etiqueta de apertura `<pasajes …>`; después, por cada pasaje,
 *   una línea con su id entre corchetes y su ruta (`[envios#costo] Envíos > Costo`) y debajo su texto; al final, `</pasajes>`.
 * - Añade pasajes en orden mientras el conjunto no supere `maxTokens` (con `estimateTokens`); el primero entra siempre.
 * - Sin resultados devuelve un texto que empieza por «Sin resultados», repite la consulta y le dice al modelo qué hacer después.
 */
export function createSearchTool(retriever: Retriever, opts: SearchToolOptions = {}): Tool<{ consulta: string }> {
  throw new Error('TODO(hito 1): define la herramienta buscar_politicas');
}
