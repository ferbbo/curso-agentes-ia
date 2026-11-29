// Gestor de contexto mínimo sobre AsyncLocalStorage (dado).
// Sin un gestor de contexto registrado, OpenTelemetry no sabe cuál es el span «activo» después de un `await`
// y todos los spans salen como raíces sueltas. En producción no escribes esto: el SDK de Node registra
// `AsyncLocalStorageContextManager` (paquete @opentelemetry/context-async-hooks). Aquí va a mano para no añadir dependencias.
import { AsyncLocalStorage } from 'node:async_hooks';
import { ROOT_CONTEXT, context, type Context, type ContextManager } from '@opentelemetry/api';

export class AlsContextManager implements ContextManager {
  private readonly als = new AsyncLocalStorage<Context>();

  active(): Context {
    return this.als.getStore() ?? ROOT_CONTEXT;
  }

  with<A extends unknown[], F extends (...args: A) => ReturnType<F>>(ctx: Context, fn: F, thisArg?: ThisParameterType<F>, ...args: A): ReturnType<F> {
    return this.als.run(ctx, () => fn.apply(thisArg as ThisParameterType<F>, args));
  }

  bind<T>(ctx: Context, target: T): T {
    if (typeof target !== 'function') return target;
    const fn = target as unknown as (...args: unknown[]) => unknown;
    return ((...args: unknown[]) => this.als.run(ctx, () => fn(...args))) as unknown as T;
  }

  enable(): this {
    return this;
  }

  disable(): this {
    this.als.disable();
    return this;
  }
}

/** Registra el gestor de contexto global. Llámalo una vez al arrancar el proceso (o la suite de pruebas). */
export function enableContextPropagation(): void {
  context.setGlobalContextManager(new AlsContextManager().enable());
}

export function disableContextPropagation(): void {
  context.disable();
}
