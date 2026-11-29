// Hito 2. Reintentos con espera exponencial y jitter, `retry-after` y timeout por intento.
//
// Dado: los tipos, RetryingClient, la espera inyectable (./clock) y los lectores de errores (./errors).
// Tú escribes: isRetryable, delayFor, withTimeout y retry.
import type { ChatClient, ChatRequest, ChatResponse } from '@kit/types';
import { realSleep, type Sleep } from './clock';

export interface RetryOptions {
  /** Intentos en total, contando el primero. Por defecto, 4. */
  maxAttempts?: number;
  /** Tope de la primera espera; se duplica en cada intento. Por defecto, 500. */
  baseDelayMs?: number;
  /** Tope de cualquier espera calculada (no aplica a `retry-after`). Por defecto, 8.000. */
  maxDelayMs?: number;
  /** Plazo de cada intento. Sin valor, no hay timeout. */
  timeoutMs?: number;
  /** Por defecto, `realSleep`. */
  sleep?: Sleep;
  /** Fuente de azar en [0, 1). Por defecto, `Math.random`. Inyectable para que las pruebas sean deterministas. */
  random?: () => number;
  onRetry?: (info: { attempt: number; delayMs: number; error: unknown }) => void;
}

/**
 * ¿Tiene sentido repetir la misma petición? Sí ante `TimeoutError`, fallo de conexión (`isConnectionError`),
 * y estados 408, 429, 498 y 5xx (`statusOf`). No ante cualquier otra cosa, incluidos los errores desconocidos.
 */
export function isRetryable(e: unknown): boolean {
  throw new Error('TODO(hito 2): decide si el error es reintentable');
}

/**
 * Milisegundos a esperar antes del intento siguiente. `attempt` es el intento que acaba de fallar (1 = el primero).
 * Si el error trae la cabecera `retry-after` (segundos, léela con `headerOf`), se respeta tal cual.
 * Si no, jitter completo: random() × min(maxDelayMs, baseDelayMs × 2^(attempt−1)), redondeado.
 */
export function delayFor(e: unknown, attempt: number, o: { baseDelayMs: number; maxDelayMs: number; random: () => number }): number {
  throw new Error('TODO(hito 2): calcula la espera: retry-after si existe; si no, exponencial con jitter');
}

/**
 * Ejecuta `fn` con un plazo. Si vence, aborta la señal que recibió `fn` y rechaza con `TimeoutError`.
 * Si `fn` termina antes, cancela el temporizador (aborta la señal que le pasaste a `sleep`).
 * Con `ms` indefinido no hay plazo.
 */
export function withTimeout<T>(fn: (signal: AbortSignal) => Promise<T>, ms: number | undefined, sleep: Sleep = realSleep): Promise<T> {
  throw new Error('TODO(hito 2): compite fn contra sleep(ms) y cancela al que pierde');
}

/** Repite `fn` (cada intento con su plazo) mientras el error sea reintentable y queden intentos. Lanza el último error. */
export async function retry<T>(fn: (signal: AbortSignal, attempt: number) => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  throw new Error('TODO(hito 2): bucle de intentos con withTimeout, isRetryable, delayFor, onRetry y sleep');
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
