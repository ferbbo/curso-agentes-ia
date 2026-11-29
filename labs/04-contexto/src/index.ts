// Lab 4 · Presupuesto de tokens y compactación. Aquí escribes las cinco funciones; lo demás viene hecho:
// tipos (types.ts), textos fijos y transcripción (support.ts) y el loop (loop.ts, con una línea pendiente en el hito 4).
// Guía paso a paso: página «Lab 4. Presupuesto de tokens y compactación» del curso.
// Los imports ya están completos: no necesitas ninguno más.
import type { Message, ToolSchema } from '@kit/types';
import { estimateTokens } from '@kit/tokens';
import { SUMMARY_PREFIX, SUMMARY_SYSTEM, STUB_PREFIX, isSummary, renderTranscript, stubFor } from './support';
import type { CompactOptions, ContextReport, FitAction, FitOptions, FitResult } from './types';

export type { CompactOptions, ContextReport, FitAction, FitOptions, FitResult } from './types';
export { runAgent, type LoopOptions, type LoopResult, type LoopStep } from './loop';
export { SUMMARY_PREFIX, SUMMARY_SYSTEM, STUB_PREFIX, isSummary, politicaTool, renderTranscript, stubFor } from './support';

/**
 * Hito 1. Reparte los tokens estimados de una petición por categoría.
 * Usa `estimateTokens` de `@kit/tokens`: acepta un texto o una lista de mensajes.
 */
export function measureContext(messages: Message[], tools: ToolSchema[] = []): ContextReport {
  throw new Error('TODO(hito 1): suma los tokens de cada mensaje en su categoría y los de los esquemas de herramientas');
}

/**
 * Hito 2. Sustituye el contenido de los resultados de herramientas antiguos por `stubFor(tokens)`.
 * Conserva los `keepLast` más recientes y la estructura completa. No modifica la entrada.
 */
export function clearOldToolResults(messages: Message[], keepLast = 2): Message[] {
  throw new Error('TODO(hito 2): reemplaza el contenido de los mensajes tool antiguos por un aviso corto');
}

/**
 * Hito 3. Índice a partir del cual los mensajes se conservan literales al compactar.
 * Lo que queda entre el prefijo de sistema y ese índice es lo que se resume.
 */
export function findCut(messages: Message[], keepRecentTokens: number): number {
  throw new Error('TODO(hito 3): busca el corte desde el final sin separar un tool_call de su resultado');
}

/**
 * Hito 3. Reemplaza los turnos antiguos por un mensaje `user` con `SUMMARY_PREFIX` + el resumen que escribe el modelo.
 * Para pedir el resumen usa `SUMMARY_SYSTEM` y `renderTranscript` de `./support`.
 */
export async function compact(messages: Message[], opts: CompactOptions): Promise<Message[]> {
  throw new Error('TODO(hito 3): resume lo antiguo con el modelo y deja intactos el prefijo de sistema y lo reciente');
}

/**
 * Hito 4. Acerca los mensajes al presupuesto con la intervención más barata que alcance:
 * nada, limpiar resultados antiguos o compactar. Informa qué hizo.
 */
export async function fitToBudget(messages: Message[], budget: number, opts: FitOptions): Promise<FitResult> {
  throw new Error('TODO(hito 4): mide; si no cabe, limpia; si aún no cabe, compacta');
}
