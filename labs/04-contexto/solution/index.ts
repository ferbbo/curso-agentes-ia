// Lab 4 · Solución de referencia: medir el contexto, limpiar resultados antiguos, compactar y ajustar a un presupuesto.
import type { Message, ToolSchema } from '@kit/types';
import { estimateTokens } from '@kit/tokens';
import { SUMMARY_PREFIX, SUMMARY_SYSTEM, STUB_PREFIX, isSummary, renderTranscript, stubFor } from './support';
import type { CompactOptions, ContextReport, FitAction, FitOptions, FitResult } from './types';

export type { CompactOptions, ContextReport, FitAction, FitOptions, FitResult } from './types';
export { runAgent, type LoopOptions, type LoopResult, type LoopStep } from './loop';
export { SUMMARY_PREFIX, SUMMARY_SYSTEM, STUB_PREFIX, isSummary, politicaTool, renderTranscript, stubFor } from './support';

/** Cuántos mensajes de sistema abren el historial. Ese tramo es el prefijo estable: no se toca nunca. */
const leadingSystem = (messages: Message[]): number => {
  let n = 0;
  while (messages[n]?.role === 'system') n++;
  return n;
};

/** Reparte los tokens estimados de una petición por categoría. */
export function measureContext(messages: Message[], tools: ToolSchema[] = []): ContextReport {
  const report: ContextReport = { system: 0, tools: tools.length ? estimateTokens(JSON.stringify(tools)) : 0, conversation: 0, toolResults: 0, total: 0 };
  for (const m of messages) {
    const tokens = estimateTokens([m]);
    if (m.role === 'system') report.system += tokens;
    else if (m.role === 'tool') report.toolResults += tokens;
    else report.conversation += tokens;
  }
  report.total = report.system + report.tools + report.conversation + report.toolResults;
  return report;
}

/**
 * Sustituye el contenido de los resultados de herramientas antiguos por un aviso corto.
 * Conserva los `keepLast` más recientes y la estructura completa: mismos mensajes, mismos `tool_call_id`.
 * No modifica la entrada: devuelve un array nuevo y solo crea objetos nuevos para los mensajes que cambian.
 */
export function clearOldToolResults(messages: Message[], keepLast = 2): Message[] {
  const indices = messages.flatMap((m, i) => (m.role === 'tool' ? [i] : []));
  const antiguos = new Set(keepLast > 0 ? indices.slice(0, -keepLast) : indices);
  return messages.map((m, i) => {
    if (m.role !== 'tool' || !antiguos.has(i) || m.content.startsWith(STUB_PREFIX)) return m;
    const stub = stubFor(estimateTokens(m.content));
    // Un resultado más corto que el aviso se queda como está: sustituirlo no ahorra nada.
    return stub.length < m.content.length ? { ...m, content: stub } : m;
  });
}

/**
 * Índice a partir del cual los mensajes se conservan literales; lo que queda entre el prefijo de sistema y ese índice se resume.
 * Recorre desde el final acumulando tokens hasta `keepRecentTokens`. Dos reglas fijas:
 * el último mensaje se conserva siempre, y lo reciente no puede empezar por un mensaje `tool`.
 */
export function findCut(messages: Message[], keepRecentTokens: number): number {
  const start = leadingSystem(messages);
  let cut = messages.length;
  let kept = 0;
  while (cut > start) {
    const size = estimateTokens([messages[cut - 1]!]);
    if (cut < messages.length && kept + size > keepRecentTokens) break;
    kept += size;
    cut--;
  }
  // Si el corte cayó en un resultado, retrocede hasta el `assistant` que hizo la llamada: el par viaja junto.
  while (cut > start && messages[cut]?.role === 'tool') cut--;
  return cut;
}

/**
 * Reemplaza los turnos antiguos por un resumen escrito por el modelo. El prefijo de sistema y lo reciente quedan intactos.
 * Si no hay nada que ganar o el resumen llega vacío, devuelve el mismo array que recibió.
 */
export async function compact(messages: Message[], opts: CompactOptions): Promise<Message[]> {
  const start = leadingSystem(messages);
  const cut = findCut(messages, opts.keepRecentTokens);
  const old = messages.slice(start, cut);
  // Nada antiguo, o lo único antiguo ya es un resumen: resumirlo otra vez cuesta una llamada y no ahorra nada.
  if (old.length === 0 || (old.length === 1 && isSummary(old[0]!))) return messages;

  const res = await opts.client.chat({
    model: opts.model,
    temperature: 0,
    messages: [
      { role: 'system', content: SUMMARY_SYSTEM },
      { role: 'user', content: renderTranscript(old) },
    ],
  });
  const summary = res.message.content?.trim();
  // Un resumen vacío destruiría el historial: mejor seguir con contexto de más que con contexto perdido.
  if (!summary) return messages;

  return [...messages.slice(0, start), { role: 'user', content: SUMMARY_PREFIX + summary }, ...messages.slice(cut)];
}

/**
 * Acerca los mensajes a un presupuesto de tokens con la intervención más barata que alcance:
 * nada si ya caben, limpiar resultados antiguos si con eso basta y, solo al final, compactar con el modelo.
 * Es de mejor esfuerzo: `after` puede quedar por encima de `budget` si lo que no se puede tocar ya no cabe.
 */
export async function fitToBudget(messages: Message[], budget: number, opts: FitOptions): Promise<FitResult> {
  const before = estimateTokens(messages);
  const actions: FitAction[] = [];
  const done = (out: Message[]): FitResult => ({ messages: out, before, after: estimateTokens(out), actions });
  // Si cabe, se devuelve el mismo array: no tocar nada es lo que mantiene estable el prefijo y viva la caché.
  if (before <= budget) return done(messages);

  let current = messages;
  const cleared = clearOldToolResults(messages, opts.keepLastToolResults ?? 2);
  if (estimateTokens(cleared) < before) {
    current = cleared;
    actions.push('clear_tool_results');
  }
  if (estimateTokens(current) <= budget) return done(current);

  const compacted = await compact(current, {
    client: opts.client,
    model: opts.model,
    keepRecentTokens: opts.keepRecentTokens ?? Math.floor(budget / 2),
  });
  if (compacted !== current) {
    current = compacted;
    actions.push('compact');
  }
  return done(current);
}
