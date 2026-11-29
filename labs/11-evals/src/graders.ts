// Hito 3. Evaluadores por código. Cada uno mira un aspecto y devuelve aprobado o no, con el motivo.
// Devuelven `null` cuando el caso no trae expectativa para ese aspecto.
import { alternativas, normalizar } from './texto';
import type { EvalCase, Grade, Trial } from './tipos';

/**
 * Estado final: los efectos que quedaron en la tienda (`trial.efectos`) son exactamente `caso.expect.efectos`.
 * Ni uno más ni uno menos, sin importar el orden. Si el esperado no trae `monto`, vale cualquier monto.
 * No mira el texto de la respuesta. El motivo de un fallo dice qué se esperaba y qué quedó.
 */
export function gradeEndState(caso: EvalCase, trial: Trial): Grade | null {
  throw new Error('TODO(hito 3): compara los efectos de la tienda con los esperados');
}

/**
 * Hechos: cada entrada de `expect.hechos` aparece en la respuesta y ninguna de `expect.prohibidos` aparece.
 * Compara texto normalizado (`normalizar`) y acepta alternativas (`alternativas`).
 * El motivo de un fallo nombra el hecho que falta o el texto prohibido que encontró.
 */
export function gradeFacts(caso: EvalCase, trial: Trial): Grade | null {
  throw new Error('TODO(hito 3): busca los hechos esperados y los prohibidos en la respuesta');
}

/**
 * Trayectoria, en versión blanda: cada herramienta de `expect.herramientas` se usó al menos una vez.
 * No exige orden, ni argumentos, ni que no haya otras. El motivo de un fallo nombra la que faltó.
 */
export function gradeTrajectory(caso: EvalCase, trial: Trial): Grade | null {
  throw new Error('TODO(hito 3): comprueba que las herramientas esperadas aparecen en la trayectoria');
}
