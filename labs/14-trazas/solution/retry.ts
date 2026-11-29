// Hito 2. Reintentos con espera exponencial y jitter, `retry-after` y timeout por intento.
import type { ChatClient, ChatRequest, ChatResponse } from '@kit/types';
import { realSleep, type Sleep } from './clock';
import { TimeoutError, headerOf, isConnectionError, statusOf } from './errors';

export interface RetryOptions {
  /** Intentos en total, contando el primero. */
  maxAttempts?: number;
  /** Tope de la primera espera; se duplica en cada intento. */
  baseDelayMs?: number;
  /** Tope de cualquier espera calculada (no aplica a `retry-after`). */
  maxDelayMs?: number;
  /** Plazo de cada intento. Sin valor, no hay timeout. */
  timeoutMs?: number;
  sleep?: Sleep;
  /** Fuente de azar en [0, 1). Inyectable para que las pruebas sean deterministas. */
  random?: () => number;
  onRetry?: (info: { attempt: number; delayMs: number; error: unknown }) => void;
}

/** Estados HTTP que vale la pena reintentar: el fallo es del momento, no de la petición. */
const RETRYABLE_STATUS = new Set([408, 429, 498]);

/** ¿Tiene sentido repetir la misma petición? Sí ante timeout, fallo de conexión, 408, 429, 498 y 5xx. Nunca ante lo desconocido. */
export function isRetryable(e: unknown): boolean {
  if (e instanceof TimeoutError || isConnectionError(e)) return true;
  const status = statusOf(e);
  return status !== undefined && (RETRYABLE_STATUS.has(status) || status >= 500);
}

/**
 * Milisegundos a esperar antes del intento siguiente. `attempt` es el intento que acaba de fallar (1 = el primero).
 * Si el servidor mandó `retry-after` (en segundos), se respeta tal cual. Si no, jitter completo:
 * un valor al azar entre 0 y min(maxDelayMs, baseDelayMs × 2^(attempt−1)).
 */
export function delayFor(e: unknown, attempt: number, o: { baseDelayMs: number; maxDelayMs: number; random: () => number }): number {
  const retryAfter = Number(headerOf(e, 'retry-after') ?? NaN);
  if (Number.isFinite(retryAfter) && retryAfter >= 0) return Math.round(retryAfter * 1000);
  return Math.round(o.random() * Math.min(o.maxDelayMs, o.baseDelayMs * 2 ** (attempt - 1)));
}

/**
 * Ejecuta `fn` con un plazo. Si vence, aborta la señal que recibió `fn` y rechaza con `TimeoutError`.
 * Si `fn` termina antes, cancela el temporizador.
 */
export function withTimeout<T>(fn: (signal: AbortSignal) => Promise<T>, ms: number | undefined, sleep: Sleep = realSleep): Promise<T> {
  const call = new AbortController();
  if (ms === undefined) return fn(call.signal);
  const timer = new AbortController();
  return new Promise<T>((resolve, reject) => {
    void fn(call.signal)
      .then(resolve, reject)
      .finally(() => timer.abort());
    void sleep(ms, timer.signal).then(() => {
      if (timer.signal.aborted) return;
      call.abort();
      reject(new TimeoutError(ms));
    });
  });
}

/** Repite `fn` mientras el error sea reintentable y queden intentos. Lanza el último error. */
export async function retry<T>(fn: (signal: AbortSignal, attempt: number) => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const { maxAttempts = 4, baseDelayMs = 500, maxDelayMs = 8_000, sleep = realSleep, random = Math.random } = opts;
  for (let attempt = 1; ; attempt++) {
    try {
      return await withTimeout((signal) => fn(signal, attempt), opts.timeoutMs, sleep);
    } catch (e) {
      if (!isRetryable(e) || attempt >= maxAttempts) throw e;
      const delayMs = delayFor(e, attempt, { baseDelayMs, maxDelayMs, random });
      opts.onRetry?.({ attempt, delayMs, error: e });
      await sleep(delayMs);
    }
  }
}

/** `ChatClient` con reintentos (dado: solo conecta `retry` con el puerto). */
export class RetryingClient implements ChatClient {
  constructor(
    private readonly inner: ChatClient,
    private readonly opts: RetryOptions = {},
  ) {}

  chat(req: ChatRequest): Promise<ChatResponse> {
    return retry((signal) => this.inner.chat({ ...req, signal: req.signal ? AbortSignal.any([req.signal, signal]) : signal }), this.opts);
  }
}
