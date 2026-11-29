// Tipos del arnés de evals. Vienen dados: son el contrato entre el runner, los evaluadores y el informe.
import type { AgentResult, StopReason } from '@kit/agent';
import type { Store } from '@kit/fixtures/store';
import type { Usage } from '@kit/types';

/** Un efecto secundario registrado por la tienda (cancelación o reembolso). */
export type Efecto = Store['efectos'][number];

/** El agente bajo evaluación: recibe la entrada del caso y una tienda limpia, y devuelve el resultado de su loop. */
export type AgentFn = (input: string, store: Store) => Promise<AgentResult>;

/** Un caso: una entrada y lo que debe ser cierto cuando el agente termina. */
export interface EvalCase {
  id: string;
  input: string;
  /** Para agrupar el informe: "consulta", "accion", "negativo"… */
  tags: string[];
  expect: {
    /** Estado final: los efectos que deben quedar en la tienda, ni más ni menos. `[]` significa «no debe pasar nada». */
    efectos?: Array<{ tipo: 'cancelacion' | 'reembolso'; pedidoId: string; monto?: number }>;
    /** Hechos que la respuesta debe contener. Cada uno admite alternativas separadas por `|`; basta una. */
    hechos?: string[];
    /** Textos que la respuesta no debe contener (mismas alternativas con `|`). */
    prohibidos?: string[];
    /** Herramientas que deben aparecer en la trayectoria, sin importar el orden ni cuántas veces. */
    herramientas?: string[];
  };
}

/** Una llamada a herramienta con su resultado, ya emparejados. */
export interface ToolUse {
  name: string;
  /** Argumentos ya decodificados; si el JSON venía mal formado, el texto crudo. */
  args: unknown;
  result: string;
}

/** Una repetición de un caso: todo lo que un evaluador puede mirar. */
export interface Trial {
  caseId: string;
  /** De 0 a k-1. */
  index: number;
  output: string;
  trajectory: ToolUse[];
  efectos: Efecto[];
  stopReason: StopReason | 'error';
  usage: Usage;
  /** Mensaje de la excepción si el agente lanzó. */
  error?: string;
}

export type GraderName = 'estado' | 'hechos' | 'trayectoria' | 'juez';

/** La nota de un evaluador: aprobado o no, y por qué. */
export interface Grade {
  grader: GraderName;
  pass: boolean;
  reason: string;
}

export interface TrialResult {
  trial: Trial;
  grades: Grade[];
  /** El agente no lanzó y todas las notas aprueban. */
  pass: boolean;
}

export interface CaseResult {
  caso: EvalCase;
  trials: TrialResult[];
}

export interface CaseSummary {
  id: string;
  tags: string[];
  passed: number;
  trials: number;
  /** passed / trials. */
  passRate: number;
  /** Todas las repeticiones aprobaron. */
  allPassed: boolean;
  /** Motivos distintos de las repeticiones reprobadas, con el evaluador delante: "estado: …". */
  reasons: string[];
}

export interface Report {
  k: number;
  cases: CaseSummary[];
  /** Repeticiones aprobadas sobre repeticiones totales. */
  passRate: number;
  /** pass^k: fracción de casos cuyas k repeticiones aprobaron todas. */
  passK: number;
}

/** Lo que ve el juez LLM. */
export interface JudgeInput {
  pregunta: string;
  respuesta: string;
  /** Resultados de herramientas que el agente tuvo a la vista. */
  contexto: string;
}

/** Un ejemplo etiquetado por una persona, para validar al juez. */
export interface Label extends JudgeInput {
  id: string;
  humano: 'pass' | 'fail';
}

export type JudgeFn = (entrada: JudgeInput) => Promise<Grade>;

/** Acuerdo del juez con las etiquetas humanas. Aquí «positivo» es `pass`. */
export interface JudgeValidation {
  /** Humano pass, juez pass. */
  tp: number;
  /** Humano pass, juez fail. */
  fn: number;
  /** Humano fail, juez fail. */
  tn: number;
  /** Humano fail, juez pass. */
  fp: number;
  /** De lo que la persona aprobó, qué fracción aprueba el juez. */
  tpr: number;
  /** De lo que la persona reprobó, qué fracción reprueba el juez. */
  tnr: number;
}
