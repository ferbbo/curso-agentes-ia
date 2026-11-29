// Hito 5. Del detalle por repetición a dos números y un código de salida.
import type { CaseResult, Report } from './tipos';

/**
 * Resume los resultados (mira `CaseSummary` y `Report` en `tipos.ts`):
 * - por caso: repeticiones aprobadas, tasa, si aprobaron todas y los motivos distintos de las reprobadas
 *   con el evaluador delante («estado: …», «hechos: …», «error: …»);
 * - global: `passRate` (repeticiones aprobadas sobre el total) y `passK` (fracción de casos con todas aprobadas).
 */
export function summarize(results: CaseResult[], k: number): Report {
  throw new Error('TODO(hito 5): calcula la tasa por caso, la tasa global y pass^k');
}

/** 0 si `report.passK` alcanza el umbral y 1 si no. Una suite vacía no aprueba. */
export function exitCode(report: Report, umbral: { passK: number }): 0 | 1 {
  throw new Error('TODO(hito 5): devuelve el código de salida para CI');
}
