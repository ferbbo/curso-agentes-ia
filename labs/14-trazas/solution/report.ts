// Lectura de spans terminados (dado): un árbol para la terminal y el costo agregado por cliente.
import type { ReadableSpan } from '@opentelemetry/sdk-trace-base';
import { ATTR } from './semconv';

const ms = (s: ReadableSpan): number => Math.round(s.duration[0] * 1000 + s.duration[1] / 1e6);

/** Suma `mostrador.cost.usd` de todos los spans de cada traza y lo atribuye al cliente del span raíz. */
export function costByCustomer(spans: ReadableSpan[]): Record<string, number> {
  const clienteDeTraza = new Map<string, string>();
  for (const s of spans) {
    const cliente = s.attributes[ATTR.customerId];
    if (typeof cliente === 'string') clienteDeTraza.set(s.spanContext().traceId, cliente);
  }
  const total: Record<string, number> = {};
  for (const s of spans) {
    const costo = s.attributes[ATTR.costUsd];
    const cliente = clienteDeTraza.get(s.spanContext().traceId);
    if (typeof costo === 'number' && cliente) total[cliente] = (total[cliente] ?? 0) + costo;
  }
  return total;
}

/** Árbol de spans con duración, tokens y estado. Es lo que un backend de trazas dibuja como cascada. */
export function formatTree(spans: ReadableSpan[]): string {
  const hijos = new Map<string, ReadableSpan[]>();
  const ids = new Set(spans.map((s) => s.spanContext().spanId));
  const raices: ReadableSpan[] = [];
  for (const s of [...spans].sort((a, b) => a.startTime[0] - b.startTime[0] || a.startTime[1] - b.startTime[1])) {
    const padre = s.parentSpanContext?.spanId;
    if (padre && ids.has(padre)) hijos.set(padre, [...(hijos.get(padre) ?? []), s]);
    else raices.push(s);
  }
  const lineas: string[] = [];
  const pintar = (s: ReadableSpan, nivel: number): void => {
    const tokens = s.attributes[ATTR.inputTokens] !== undefined ? ` · ${s.attributes[ATTR.inputTokens]}→${s.attributes[ATTR.outputTokens]} tokens` : '';
    const error = s.status.code === 2 ? ` · ERROR ${s.attributes[ATTR.errorType] ?? ''}` : '';
    lineas.push(`${'  '.repeat(nivel)}${s.name} · ${ms(s)} ms${tokens}${error}`);
    for (const h of hijos.get(s.spanContext().spanId) ?? []) pintar(h, nivel + 1);
  };
  for (const r of raices) pintar(r, 0);
  return lineas.join('\n');
}
