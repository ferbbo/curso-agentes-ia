// Tipos del lab 13. Vienen resueltos: son el contrato que cumple `RoutingClient`.
import type { ChatClient, ChatRequest, ChatResponse } from '@kit/types';
import type { Precio } from '@kit/pricing';

/** Un destino posible: un cliente (proveedor) y el modelo que se le pide. */
export interface Target {
  client: ChatClient;
  model: string;
}

export type Complexity = 'simple' | 'complex' | 'unsure';

/** Revisa una respuesta del modelo rápido. `false` significa «no es suficiente: escala al capaz». */
export type Verifier = (req: ChatRequest, res: ChatResponse) => boolean | Promise<boolean>;

export interface Budget {
  /** Desde este gasto acumulado el cliente se degrada: solo modelo rápido, sin clasificador ni escalamiento. */
  softUSD: number;
  /** Desde este gasto acumulado la petición se rechaza sin llamar a ningún modelo. */
  hardUSD: number;
}

export interface RoutingOptions {
  fast: Target;
  smart: Target;
  /** Señal de complejidad por reglas. Por defecto, `complexityByRules`. */
  rules?: (req: ChatRequest) => Complexity;
  /** Si las reglas dudan, pregunta al modelo rápido con una llamada corta. */
  classify?: boolean;
  /** Si se define, toda respuesta del modelo rápido pasa por él antes de devolverse. */
  verify?: Verifier;
  /** Destino de respaldo ante errores transitorios y tiempos agotados. */
  backup?: Target;
  /** Tiempo máximo por llamada a un modelo, en milisegundos. */
  timeoutMs?: number;
  /** Presupuesto por cliente (tenant). Sin él no hay límite. */
  budget?: Budget;
  /** Tabla de precios para la contabilidad. Por defecto, la del kit. */
  prices?: Record<string, Precio>;
}

/** Lo que el router anota de cada petición atendida. Es la fila que mirarías en un tablero de costos. */
export interface RouteRecord {
  tenant: string;
  /** Nivel que eligió el router previo. */
  picked: 'fast' | 'smart';
  /** Quién tomó esa decisión. */
  via: 'rules' | 'classifier' | 'budget';
  /** Modelo que produjo la respuesta devuelta. */
  served: string;
  /** La cascada descartó la respuesta rápida y volvió a preguntar al capaz. */
  escalated: boolean;
  /** Alguna llamada de esta petición la atendió el respaldo. */
  fallback: boolean;
  /** Costo de TODAS las llamadas hechas para atender esta petición, en dólares. */
  costUSD: number;
}

export class TimeoutError extends Error {
  constructor(
    public readonly model: string,
    public readonly ms: number,
  ) {
    super(`Tiempo agotado: ${model} no respondió en ${ms} ms.`);
    this.name = 'TimeoutError';
  }
}

export class BudgetExceededError extends Error {
  constructor(
    public readonly tenant: string,
    public readonly spentUSD: number,
    public readonly limitUSD: number,
  ) {
    super(`Presupuesto agotado para ${tenant}: lleva ${spentUSD.toFixed(6)} USD de ${limitUSD} USD.`);
    this.name = 'BudgetExceededError';
  }
}

/** Cliente (tenant) al que se le carga una petición que llega sin identificar. */
export const ANON = 'anon';
