// DADO: no necesitas editar este archivo.
// Un escenario describe lo que «dice» el modelo sin atarse a ninguna librería. Dos adaptadores lo
// convierten en el modelo simulado de cada camino: `ScriptedModel` para el loop del kit y
// `MockLanguageModelV4` (de `ai/test`) para el AI SDK. Así el mismo guion corre por los dos loops.
import { MockLanguageModelV4 } from 'ai/test';
import type { AgentResult } from '@kit/agent';
import { ScriptedModel, say, toolCall } from '@kit/scripted';
import type { AssistantMessage } from '@kit/types';
import type { OrderStatus, Store } from '@kit/fixtures/store';

export const SYSTEM = [
  'Eres Mostrador, el asistente de la tienda Café Altura.',
  'Usa las herramientas para consultar catálogo y pedidos: no inventes precios, existencias ni estados.',
  'Si una herramienta devuelve un error, explícale al cliente qué pasó y qué puede hacer.',
  'Responde en español, en dos o tres frases.',
].join('\n');

/** Un turno del modelo: responde con texto o pide una o varias herramientas. */
export type Turno = { di: string } | { llama: Array<[name: string, args?: unknown]> };

export const di = (texto: string): Turno => ({ di: texto });
export const llama = (...llamadas: Array<[name: string, args?: unknown]>): Turno => ({ llama: llamadas });

export interface Escenario {
  nombre: string;
  /** Mensaje del usuario. */
  entrada: string;
  guion: Turno[];
  /** Turno que se repite cuando el guion se agota: simula un modelo que no deja de pedir herramientas. */
  bucle?: Turno;
  maxSteps?: number;
}

/** Lo que devuelven los dos loops, reducido a lo que se puede comparar. */
export type RunSummary = Pick<AgentResult, 'output' | 'steps' | 'usage' | 'stopReason'>;

export interface EstadoFinal {
  output: string;
  steps: number;
  stopReason: AgentResult['stopReason'];
  /** Efectos secundarios registrados por la tienda, en orden. */
  efectos: Store['efectos'];
  /** Estado de cada pedido al terminar. */
  pedidos: Record<string, OrderStatus>;
}

export function estadoFinal(store: Store, run: RunSummary): EstadoFinal {
  return {
    output: run.output,
    steps: run.steps,
    stopReason: run.stopReason,
    efectos: structuredClone(store.efectos),
    pedidos: Object.fromEntries(store.pedidos.map((p) => [p.id, p.estado])),
  };
}

/** Ids deterministas para que los dos caminos emparejen llamada y resultado con el mismo identificador. */
export const idDe = (turno: number, i: number): string => `call_${turno}_${i}`;

/** Tokens que informa el modelo simulado del AI SDK en cada paso. */
export const USO_POR_PASO = { entrada: 100, salida: 20 } as const;

export function toScriptedModel(e: Escenario): ScriptedModel {
  const mensaje = (t: Turno, turno: number): AssistantMessage =>
    'di' in t ? say(t.di) : { role: 'assistant', content: null, tool_calls: t.llama.map(([name, args], i) => toolCall(name, args ?? {}, idDe(turno, i))) };
  const bucle = e.bucle;
  return new ScriptedModel(
    e.guion.map(mensaje),
    bucle ? { fallback: (_req, turno) => mensaje(bucle, turno) } : {},
  );
}

type GenerateResult = Awaited<ReturnType<MockLanguageModelV4['doGenerate']>>;

export function toMockModel(e: Escenario): MockLanguageModelV4 {
  let turno = 0;
  const uso: GenerateResult['usage'] = {
    inputTokens: { total: USO_POR_PASO.entrada, noCache: USO_POR_PASO.entrada, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: USO_POR_PASO.salida, text: USO_POR_PASO.salida, reasoning: 0 },
  };
  return new MockLanguageModelV4({
    provider: 'guion',
    modelId: 'guion',
    doGenerate: async (): Promise<GenerateResult> => {
      const t = e.guion[turno] ?? e.bucle;
      if (!t) {
        throw new Error(`toMockModel: se pidió el turno ${turno + 1} pero el guion solo tiene ${e.guion.length}. ¿Falta una condición de parada?`);
      }
      const n = turno++;
      if ('di' in t) {
        return { content: [{ type: 'text', text: t.di }], finishReason: { unified: 'stop', raw: 'stop' }, usage: uso, warnings: [] };
      }
      return {
        content: t.llama.map(([toolName, args], i) => ({
          type: 'tool-call' as const,
          toolCallId: idDe(n, i),
          toolName,
          // El modelo entrega los argumentos como JSON serializado; un string simula JSON mal formado.
          input: typeof args === 'string' ? args : JSON.stringify(args ?? {}),
        })),
        finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
        usage: uso,
        warnings: [],
      };
    },
  });
}
