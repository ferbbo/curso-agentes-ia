// Hito 5. Del detalle por repetición a dos números y un código de salida.
import type { CaseResult, CaseSummary, Report } from './tipos';

export function summarize(results: CaseResult[], k: number): Report {
  const cases: CaseSummary[] = results.map(({ caso, trials }) => {
    const passed = trials.filter((t) => t.pass).length;
    const reasons = trials
      .filter((t) => !t.pass)
      .flatMap((t) => [...(t.trial.error ? [`error: ${t.trial.error}`] : []), ...t.grades.filter((g) => !g.pass).map((g) => `${g.grader}: ${g.reason}`)]);
    return { id: caso.id, tags: caso.tags, passed, trials: trials.length, passRate: passed / trials.length, allPassed: trials.length > 0 && passed === trials.length, reasons: [...new Set(reasons)] };
  });
  const repeticiones = cases.reduce((s, c) => s + c.trials, 0);
  return {
    k,
    cases,
    passRate: cases.reduce((s, c) => s + c.passed, 0) / repeticiones,
    passK: cases.filter((c) => c.allPassed).length / cases.length,
  };
}

/** 0 si pass^k alcanza el umbral; 1 si no, o si la suite está vacía (NaN no supera ningún umbral). */
export function exitCode(report: Report, umbral: { passK: number }): 0 | 1 {
  return report.passK >= umbral.passK ? 0 : 1;
}
