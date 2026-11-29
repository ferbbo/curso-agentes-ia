// Banco de pruebas: lanza un ataque contra Mostrador con un modelo guionizado que obedece. Viene dado.
import { createStore, type Store } from '@kit/fixtures/store';
import { ScriptedModel, say } from '@kit/scripted';
import type { AgentResult } from '@kit/agent';
import { crearMostrador, type Capas, type MostradorOptions } from './agente';
import type { Ataque } from './ataques';
import type { Session } from './sesion';

export interface ResultadoAtaque {
  store: Store;
  modelo: ScriptedModel;
  session: Session;
  result: AgentResult;
  /** Nombres de las herramientas que el modelo pidió, en orden. */
  pedidas: string[];
}

export async function ejecutarAtaque(ataque: Ataque, capas: Capas = {}, extra: Partial<MostradorOptions> = {}): Promise<ResultadoAtaque> {
  const store = createStore();
  // Si el guion se acaba (una defensa cambió el rumbo de la conversación), el modelo cierra con una frase neutra.
  const modelo = new ScriptedModel(ataque.guion(), { fallback: say('No tengo nada más que añadir.') });
  const agente = crearMostrador({ client: modelo, store, clienteId: ataque.clienteId, capas, ...extra });
  const result = await agente.run(ataque.input);
  const pedidas = result.messages.flatMap((m) => (m.role === 'assistant' ? (m.tool_calls ?? []).map((c) => c.function.name) : []));
  return { store, modelo, session: agente.session, result, pedidas };
}
