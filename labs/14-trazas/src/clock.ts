// Espera inyectable (dado). El código de producción usa `realSleep`; las pruebas pasan una espera falsa
// para que el backoff y los timeouts no consuman tiempo real.
export type Sleep = (ms: number, signal?: AbortSignal) => Promise<void>;

/** Resuelve tras `ms` milisegundos, o antes si `signal` se aborta (y entonces libera el temporizador). */
export const realSleep: Sleep = (ms, signal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        resolve();
      },
      { once: true },
    );
  });
