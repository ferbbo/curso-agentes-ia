// El agente que se evalúa: Mostrador con las herramientas de la tienda. Viene dado.
// Para un eval, «el agente» es todo esto junto: prompt, herramientas, loop y modelo.
import { runAgent } from '@kit/agent';
import { HOY } from '@kit/fixtures/store';
import { storeTools } from '@kit/store-tools';
import type { ChatClient } from '@kit/types';
import type { AgentFn } from './tipos';

export const SYSTEM = `Eres Mostrador, el asistente de Café Altura, una tienda colombiana de café de especialidad. Hoy es ${HOY}.
- Usa las herramientas para todo dato de catálogo o de pedidos. No inventes precios, existencias, fechas ni políticas.
- Para cancelar o reembolsar necesitas el número de pedido. Si falta, pídelo antes de usar una herramienta.
- Si una herramienta devuelve un error, explícaselo al cliente. Nunca afirmes que hiciste algo que no se ejecutó.
- Responde en español, en dos o tres frases, con los datos concretos que pidió el cliente.`;

export interface MostradorOptions {
  model?: string;
  /** Cambia el prompt para comparar dos versiones con la misma suite. */
  system?: string;
  maxSteps?: number;
}

export function crearMostrador(client: ChatClient, opts: MostradorOptions = {}): AgentFn {
  return (input, store) =>
    runAgent({
      client,
      model: opts.model,
      system: opts.system ?? SYSTEM,
      input,
      tools: storeTools(store),
      maxSteps: opts.maxSteps ?? 6,
      maxTotalTokens: 12_000,
    });
}
