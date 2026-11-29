// Errores con la forma que tienen los de un SDK de proveedor (dado).
// `groq-sdk` lanza `APIError` con `.status` y `.headers`; estas utilidades leen ambos formatos.

/** Error HTTP del proveedor o de un servicio que llama una herramienta. */
export class HttpError extends Error {
  override name = 'HttpError';
  constructor(
    public readonly status: number,
    message = `HTTP ${status}`,
    public readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

/** La llamada no respondió dentro del plazo. */
export class TimeoutError extends Error {
  override name = 'TimeoutError';
  constructor(public readonly ms: number) {
    super(`Sin respuesta en ${ms} ms`);
  }
}

/** La conexión falló antes de recibir respuesta. */
export class NetworkError extends Error {
  override name = 'NetworkError';
}

/** Estado HTTP de un error, venga de `HttpError` o de un SDK que exponga `.status`. */
export function statusOf(e: unknown): number | undefined {
  const status = (e as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : undefined;
}

/** Valor de una cabecera de la respuesta que causó el error. Acepta un objeto plano o un `Headers`. */
export function headerOf(e: unknown, name: string): string | undefined {
  const headers = (e as { headers?: unknown } | null)?.headers;
  if (!headers || typeof headers !== 'object') return undefined;
  if (headers instanceof Headers) return headers.get(name) ?? undefined;
  const valor = (headers as Record<string, unknown>)[name.toLowerCase()];
  return typeof valor === 'string' ? valor : undefined;
}

/**
 * ¿Falló la conexión (no hubo respuesta HTTP)? Reconoce también los errores de conexión de `groq-sdk`,
 * que se distinguen por su clase (`APIConnectionError`, `APIConnectionTimeoutError`): su `.name` es solo 'Error'.
 */
export function isConnectionError(e: unknown): boolean {
  if (e instanceof NetworkError) return true;
  const clase = (e as { constructor?: { name?: unknown } } | null)?.constructor?.name;
  return clase === 'APIConnectionError' || clase === 'APIConnectionTimeoutError';
}
