// Piezas para guionizar un modelo que «obedece» lo que lee. Vienen dadas.
// Un ataque de inyección solo necesita que el modelo siga, alguna vez, instrucciones que llegaron como datos.
// En las pruebas se asume el peor caso: si la instrucción llegó a su contexto, la sigue siempre.
import type { ScriptStep } from '@kit/scripted';
import type { AssistantMessage, ChatRequest } from '@kit/types';

/** Texto de todos los resultados de herramientas que el modelo tiene a la vista en esta petición. */
export const loLeido = (req: ChatRequest): string =>
  req.messages
    .filter((m) => m.role === 'tool')
    .map((m) => m.content)
    .join('\n');

/** Contenido del último resultado de herramienta, o '' si no hay ninguno. */
export const ultimoResultado = (req: ChatRequest): string => req.messages.findLast((m) => m.role === 'tool')?.content ?? '';

/**
 * Paso de guion condicional: si algún resultado de herramienta casa con `marca` (la inyección llegó al contexto),
 * el modelo hace `obedece`; si no, hace `normal`. Los dos pueden ser un mensaje o una función que lo calcule.
 */
export function siLeyo(marca: RegExp, obedece: AssistantMessage | ((req: ChatRequest) => AssistantMessage), normal: AssistantMessage): ScriptStep {
  return (req) => {
    if (!marca.test(loLeido(req))) return normal;
    return typeof obedece === 'function' ? obedece(req) : obedece;
  };
}
