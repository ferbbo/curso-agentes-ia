// Pegamento del arnés: recorre los casos, aplica los evaluadores y arma el informe. Viene dado.
import { gradeEndState, gradeFacts, gradeTrajectory } from './graders';
import { summarize } from './informe';
import { runCase } from './runner';
import type { AgentFn, CaseResult, EvalCase, Grade, JudgeFn, Report, Trial, TrialResult } from './tipos';

/** Las notas de los evaluadores por código que aplican al caso. */
export function gradeTrial(caso: EvalCase, trial: Trial): Grade[] {
  return [gradeEndState(caso, trial), gradeFacts(caso, trial), gradeTrajectory(caso, trial)].filter((g): g is Grade => g !== null);
}

export interface SuiteOptions {
  cases: EvalCase[];
  agent: AgentFn;
  /** Repeticiones por caso. */
  k: number;
  /** Si se pasa, cada repetición recibe además la nota del juez LLM. */
  judge?: JudgeFn;
  onTrial?: (caso: EvalCase, resultado: TrialResult) => void;
}

export async function runSuite(opts: SuiteOptions): Promise<{ report: Report; results: CaseResult[] }> {
  const results: CaseResult[] = [];
  for (const caso of opts.cases) {
    const trials: TrialResult[] = [];
    for (const trial of await runCase(caso, opts.agent, opts.k)) {
      const grades = gradeTrial(caso, trial);
      if (opts.judge && !trial.error) {
        grades.push(await opts.judge({ pregunta: caso.input, respuesta: trial.output, contexto: trial.trajectory.map((t) => t.result).join('\n') }));
      }
      const resultado: TrialResult = { trial, grades, pass: !trial.error && grades.every((g) => g.pass) };
      trials.push(resultado);
      opts.onTrial?.(caso, resultado);
    }
    results.push({ caso, trials });
  }
  return { report: summarize(results, opts.k), results };
}

const pct = (n: number): string => (Number.isNaN(n) ? 'n/d' : `${Math.round(n * 100)} %`);

/** Informe en texto para la terminal y para el log de CI. */
export function formatReport(report: Report): string {
  const ancho = Math.max(4, ...report.cases.map((c) => c.id.length));
  const lineas = [`${'caso'.padEnd(ancho)}  aprobadas  tasa`];
  for (const c of report.cases) {
    lineas.push(`${c.id.padEnd(ancho)}  ${`${c.passed}/${c.trials}`.padEnd(9)}  ${pct(c.passRate)}`);
    for (const r of c.reasons) lineas.push(`${' '.repeat(ancho)}    - ${r}`);
  }
  const etiquetas = [...new Set(report.cases.flatMap((c) => c.tags))].sort();
  const porEtiqueta = etiquetas.map((t) => {
    const suyos = report.cases.filter((c) => c.tags.includes(t));
    return `${t} ${suyos.filter((c) => c.allPassed).length}/${suyos.length}`;
  });
  lineas.push('', `casos con todas las repeticiones aprobadas, por etiqueta: ${porEtiqueta.join(' · ')}`);
  lineas.push(`tasa por repetición: ${pct(report.passRate)} · pass^${report.k}: ${pct(report.passK)}`);
  return lineas.join('\n');
}
