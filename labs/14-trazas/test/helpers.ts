// Utilidades de las pruebas: un reloj falso y un almacén de checkpoints que «se cae».
import type { Sleep } from '../src/clock';
import type { Checkpoint, CheckpointStore } from '../src/stores';

/**
 * Espera falsa: anota cuánto se pidió esperar y resuelve en la siguiente vuelta del event loop.
 * Una llamada que responde de inmediato siempre le gana; una que se queda colgada, pierde.
 */
export function fakeClock() {
  const waits: number[] = [];
  const sleep: Sleep = (ms) => {
    waits.push(ms);
    return new Promise<void>((resolve) => setImmediate(resolve));
  };
  return { waits, sleep };
}

/** Envuelve un almacén para que la escritura número `n` falle antes de guardar: simula que el proceso muere ahí. */
export function crashOnSave(inner: CheckpointStore, n: number): CheckpointStore & { saves: number } {
  const store = {
    saves: 0,
    load: (runId: string) => inner.load(runId),
    async save(checkpoint: Checkpoint) {
      store.saves++;
      if (store.saves === n) throw new Error('proceso caído');
      await inner.save(checkpoint);
    },
  };
  return store;
}
