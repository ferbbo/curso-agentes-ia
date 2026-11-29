// Forma canónica de una llamada a herramienta (dado).
// Dos llamadas con los mismos argumentos en distinto orden de claves deben producir la misma firma:
// la usan la clave de idempotencia (hito 3) y el detector de bucles (hito 5).

/** JSON con las claves de cada objeto ordenadas alfabéticamente. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .sort()
      .filter((k) => obj[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** Firma estable de «esta herramienta con estos argumentos». */
export const signature = (toolName: string, args: unknown): string => `${toolName}(${canonicalJson(args)})`;

/** Firma a partir de los argumentos crudos de un `tool_call` (JSON serializado, quizá mal formado). */
export function signatureOfRaw(toolName: string, rawArgs: string): string {
  try {
    return signature(toolName, JSON.parse(rawArgs || '{}'));
  } catch {
    return `${toolName}(${rawArgs})`;
  }
}
