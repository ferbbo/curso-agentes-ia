import { describe, expect, it } from 'vitest';
import { ScriptedModel, say } from '@kit/scripted';
import type { ChatClient } from '@kit/types';
import { HttpError, NetworkError, TimeoutError } from '../src/errors';
import { RetryingClient, delayFor, isRetryable, retry, withTimeout } from '../src/retry';
import { fakeClock } from './helpers';

/** Función que falla con los errores dados, en orden, y después devuelve 'ok'. */
function flaky(...errores: unknown[]) {
  let calls = 0;
  const fn = async () => {
    const e = errores[calls++];
    if (e) throw e;
    return 'ok';
  };
  return { fn, calls: () => calls };
}

const uno = () => 1; // sin jitter: siempre el tope de la espera

describe('hito 2: reintentos', () => {
  it('hito 2: solo son reintentables los fallos del momento', () => {
    for (const status of [408, 429, 498, 500, 502, 503]) expect(isRetryable(new HttpError(status)), String(status)).toBe(true);
    for (const status of [400, 401, 403, 404, 413, 422]) expect(isRetryable(new HttpError(status)), String(status)).toBe(false);
    expect(isRetryable(new TimeoutError(100))).toBe(true);
    expect(isRetryable(new NetworkError('ECONNRESET'))).toBe(true);
    // Los errores de un SDK se reconocen por su forma: estado y clase, sin importar la librería.
    class APIConnectionError extends Error {}
    expect(isRetryable(new APIConnectionError('Connection error.'))).toBe(true);
    expect(isRetryable({ status: 429, headers: new Headers() })).toBe(true);
    expect(isRetryable(new TypeError('x is not a function'))).toBe(false);
    expect(isRetryable(new DOMException('Aborted', 'AbortError'))).toBe(false);
  });

  it('hito 2: la espera crece de forma exponencial, con tope y con jitter completo', () => {
    const o = { baseDelayMs: 500, maxDelayMs: 8_000 };
    const e = new HttpError(503);
    expect([1, 2, 3, 4, 5, 6].map((n) => delayFor(e, n, { ...o, random: uno }))).toEqual([500, 1_000, 2_000, 4_000, 8_000, 8_000]);
    expect(delayFor(e, 3, { ...o, random: () => 0.25 })).toBe(500);
    expect(delayFor(e, 3, { ...o, random: () => 0 })).toBe(0);
  });

  it('hito 2: retry-after manda sobre la espera calculada', () => {
    const o = { baseDelayMs: 500, maxDelayMs: 8_000, random: () => 0.1 };
    expect(delayFor(new HttpError(429, 'límite', { 'retry-after': '7' }), 1, o)).toBe(7_000);
    expect(delayFor(new HttpError(429, 'límite', { 'retry-after': '12.5' }), 4, o)).toBe(12_500);
    // Los SDK entregan las cabeceras como un objeto Headers.
    expect(delayFor({ status: 429, headers: new Headers({ 'Retry-After': '2' }) }, 1, o)).toBe(2_000);
    expect(delayFor(new HttpError(429, 'límite', { 'retry-after': 'pronto' }), 1, { ...o, random: uno })).toBe(500);
  });

  it('hito 2: reintenta un 429 y un 503, espera lo debido y devuelve el resultado', async () => {
    const reloj = fakeClock();
    const f = flaky(new HttpError(429, 'límite', { 'retry-after': '2' }), new HttpError(503));
    const avisos: number[] = [];
    const r = await retry(f.fn, { sleep: reloj.sleep, random: uno, onRetry: (i) => avisos.push(i.attempt) });

    expect(r).toBe('ok');
    expect(f.calls()).toBe(3);
    expect(reloj.waits).toEqual([2_000, 1_000]);
    expect(avisos).toEqual([1, 2]);
  });

  it('hito 2: un error no reintentable se lanza al primer intento, sin esperar', async () => {
    const reloj = fakeClock();
    const f = flaky(new HttpError(400, 'failed_generation'));
    await expect(retry(f.fn, { sleep: reloj.sleep })).rejects.toMatchObject({ status: 400 });
    expect(f.calls()).toBe(1);
    expect(reloj.waits).toEqual([]);
  });

  it('hito 2: al agotar los intentos lanza el último error', async () => {
    const reloj = fakeClock();
    const f = flaky(new HttpError(500), new HttpError(502), new HttpError(503), new HttpError(503));
    await expect(retry(f.fn, { maxAttempts: 3, sleep: reloj.sleep, random: uno })).rejects.toMatchObject({ status: 503 });
    expect(f.calls()).toBe(3);
    expect(reloj.waits).toEqual([500, 1_000]);
  });

  it('hito 2: withTimeout aborta la llamada colgada y no molesta a la que responde a tiempo', async () => {
    const reloj = fakeClock();
    let abortada = false;
    const colgada = (signal: AbortSignal) =>
      new Promise<string>(() => {
        signal.addEventListener('abort', () => (abortada = true));
      });
    await expect(withTimeout(colgada, 3_000, reloj.sleep)).rejects.toBeInstanceOf(TimeoutError);
    expect(abortada).toBe(true);

    let señal: AbortSignal | undefined;
    const rapida = async (signal: AbortSignal) => {
      señal = signal;
      return 'a tiempo';
    };
    await expect(withTimeout(rapida, 3_000, reloj.sleep)).resolves.toBe('a tiempo');
    await new Promise((r) => setImmediate(r)); // deja vencer el temporizador falso
    expect(señal?.aborted).toBe(false);
  });

  it('hito 2: un intento que no responde vence por timeout y el siguiente recupera', async () => {
    const reloj = fakeClock();
    const modelo = new ScriptedModel([say('Hola')]);
    let intentos = 0;
    const lento: ChatClient = {
      chat: (req) => (++intentos === 1 ? new Promise(() => {}) : modelo.chat(req)),
    };
    const client = new RetryingClient(lento, { timeoutMs: 30_000, sleep: reloj.sleep, random: uno });
    const res = await client.chat({ messages: [{ role: 'user', content: 'Hola' }] });

    expect(res.message.content).toBe('Hola');
    expect(intentos).toBe(2);
    // plazo del intento 1, espera de backoff, plazo del intento 2
    expect(reloj.waits).toEqual([30_000, 500, 30_000]);
  });
});
