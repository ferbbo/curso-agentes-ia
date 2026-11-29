// Hito 1. Los casos viven en un archivo JSONL (un JSON por línea) dentro del repositorio.
import fs from 'node:fs';
import { z } from 'zod';
import type { EvalCase, Label } from './tipos';

export const RUTA_CASOS = new URL('../datos/casos.jsonl', import.meta.url);
export const RUTA_ETIQUETAS = new URL('../datos/etiquetas-juez.jsonl', import.meta.url);

// Objetos estrictos: una clave mal escrita («expected», «hecho») no puede pasar por un caso válido que no comprueba nada.
const CaseSchema: z.ZodType<EvalCase> = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  input: z.string().min(1),
  tags: z.array(z.string().min(1)).min(1),
  expect: z
    .strictObject({
      efectos: z
        .array(z.strictObject({ tipo: z.enum(['cancelacion', 'reembolso']), pedidoId: z.string().min(1), monto: z.number().int().positive().optional() }))
        .optional(),
      hechos: z.array(z.string().min(1)).min(1).optional(),
      prohibidos: z.array(z.string().min(1)).min(1).optional(),
      herramientas: z.array(z.string().min(1)).min(1).optional(),
    })
    .refine((e) => Object.values(e).some((v) => v !== undefined), 'el caso no comprueba nada: añade efectos, hechos, prohibidos o herramientas'),
});

/** Valida el texto de un archivo JSONL. Lanza con el número de línea al primer problema. */
export function parseCases(jsonl: string): EvalCase[] {
  const casos: EvalCase[] = [];
  const vistos = new Set<string>();
  jsonl.split('\n').forEach((linea, i) => {
    if (!linea.trim()) return;
    const donde = `casos, línea ${i + 1}`;
    let crudo: unknown;
    try {
      crudo = JSON.parse(linea);
    } catch {
      throw new Error(`${donde}: no es JSON válido`);
    }
    const r = CaseSchema.safeParse(crudo);
    if (!r.success) throw new Error(`${donde}: ${r.error.issues.map((x) => `${x.path.join('.') || '(raíz)'}: ${x.message}`).join('; ')}`);
    if (vistos.has(r.data.id)) throw new Error(`${donde}: id repetido "${r.data.id}"`);
    vistos.add(r.data.id);
    casos.push(r.data);
  });
  return casos;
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
