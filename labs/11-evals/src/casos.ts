// Hito 1. Los casos viven en un archivo JSONL (un JSON por línea) dentro del repositorio.
import fs from 'node:fs';
import { z } from 'zod';
import type { EvalCase, Label } from './tipos';

export const RUTA_CASOS = new URL('../datos/casos.jsonl', import.meta.url);
export const RUTA_ETIQUETAS = new URL('../datos/etiquetas-juez.jsonl', import.meta.url);

/**
 * Valida el texto de un archivo JSONL y devuelve los casos.
 * - Escribe un esquema Zod que produzca `EvalCase` (mira `tipos.ts`) y recházalo todo si no casa:
 *   claves desconocidas, listas vacías, un `expect` que no comprueba nada.
 * - Ignora las líneas en blanco.
 * - Lanza un `Error` cuyo mensaje diga la línea («línea 3») ante JSON mal formado, un caso inválido o un id repetido.
 */
export function parseCases(jsonl: string): EvalCase[] {
  throw new Error('TODO(hito 1): valida cada línea del JSONL con Zod y devuelve los casos');
}

export const loadCases = (ruta: string | URL = RUTA_CASOS): EvalCase[] => parseCases(fs.readFileSync(ruta, 'utf8'));

// --- Dado: carga de las etiquetas humanas del juez (hito 4). ---
const LabelSchema: z.ZodType<Label> = z.strictObject({
  id: z.string(),
  humano: z.enum(['pass', 'fail']),
  pregunta: z.string(),
  contexto: z.string(),
  respuesta: z.string(),
});

export const loadLabels = (ruta: string | URL = RUTA_ETIQUETAS): Label[] =>
  fs
    .readFileSync(ruta, 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => LabelSchema.parse(JSON.parse(l)));
