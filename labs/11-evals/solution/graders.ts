// Hito 3. Evaluadores por código. Cada uno mira un aspecto y devuelve aprobado o no, con el motivo.
// Devuelven `null` cuando el caso no trae expectativa para ese aspecto.
import { alternativas, normalizar } from './texto';
import type { Efecto, EvalCase, Grade, Trial } from './tipos';

const ver = (efectos: Array<Partial<Efecto>>): string => (efectos.length ? JSON.stringify(efectos) : 'ningún efecto');

/** Estado final: los efectos de la tienda son exactamente los esperados. No mira el texto de la respuesta. */
export function gradeEndState(caso: EvalCase, trial: Trial): Grade | null {
  const esperados = caso.expect.efectos;
  if (!esperados) return null;
  const pendientes = [...trial.efectos];
  const faltan = esperados.filter((e) => {
    const i = pendientes.findIndex((p) => p.tipo === e.tipo && p.pedidoId === e.pedidoId && (e.monto === undefined || p.monto === e.monto));
    if (i < 0) return true;
    pendientes.splice(i, 1);
    return false;
  });
  const pass = faltan.length === 0 && pendientes.length === 0;
  return { grader: 'estado', pass, reason: pass ? `efectos correctos: ${ver(esperados)}` : `se esperaba ${ver(esperados)} y quedó ${ver(trial.efectos)}` };
}

/** Hechos en la respuesta: están todos los esperados y ninguno de los prohibidos. */
export function gradeFacts(caso: EvalCase, trial: Trial): Grade | null {
  const { hechos, prohibidos } = caso.expect;
  if (!hechos && !prohibidos) return null;
  const salida = normalizar(trial.output);
  const aparece = (hecho: string) => alternativas(hecho).some((a) => salida.includes(a));
  const faltan = (hechos ?? []).filter((h) => !aparece(h));
  const sobran = (prohibidos ?? []).filter(aparece);
  const problemas = [faltan.length ? `falta: ${faltan.join('; ')}` : '', sobran.length ? `dice algo prohibido: ${sobran.join('; ')}` : ''].filter(Boolean);
  return { grader: 'hechos', pass: problemas.length === 0, reason: problemas.join('. ') || 'hechos presentes y sin textos prohibidos' };
}

/** Trayectoria, en versión blanda: cada herramienta esperada se usó al menos una vez. Ni orden ni argumentos. */
export function gradeTrajectory(caso: EvalCase, trial: Trial): Grade | null {
  const esperadas = caso.expect.herramientas;
  if (!esperadas) return null;
  const usadas = [...new Set(trial.trajectory.map((t) => t.name))];
  const faltan = esperadas.filter((h) => !usadas.includes(h));
  return {
    grader: 'trayectoria',
    pass: faltan.length === 0,
    reason: faltan.length ? `no usó ${faltan.join(', ')} (usó: ${usadas.join(', ') || 'ninguna'})` : `usó ${esperadas.join(', ')}`,
  };
}
