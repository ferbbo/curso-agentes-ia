// Hito 4. Handoff mínimo: una herramienta de transferencia cambia quién atiende la conversación.
import { executeToolCall, toSchemas } from '@kit/tools';
import type { ChatClient, Message, ToolMessage } from '@kit/types';
import { transferSchema, transferToolName, type HandoffAgent, type HandoffResult } from './shared';

export interface HandoffOptions {
  client: ChatClient;
  agents: HandoffAgent[];
  /** Nombre del agente que atiende primero. */
  start: string;
  /** Texto del cliente, o el historial de un turno anterior más el mensaje nuevo. */
  input: string | Message[];
  maxSteps?: number;
  maxHandoffs?: number;
}

export async function runWithHandoffs(opts: HandoffOptions): Promise<HandoffResult> {
  const { client, agents, maxSteps = 8, maxHandoffs = 2 } = opts;
  const find = (name: string): HandoffAgent => {
    const agent = agents.find((a) => a.name === name);
    if (!agent) throw new Error(`No existe el agente "${name}"`);
    return agent;
  };
  // Un solo historial compartido, sin mensajes system: el system se antepone en cada llamada según quién atiende.
  const messages: Message[] = typeof opts.input === 'string' ? [{ role: 'user', content: opts.input }] : [...opts.input];
  const handoffs: HandoffResult['handoffs'] = [];
  let active = find(opts.start);
  let steps = 0;
  const end = (stopReason: HandoffResult['stopReason'], output = ''): HandoffResult => ({ output, lastAgent: active.name, handoffs, messages, steps, stopReason });
  const reply = (id: string, content: string): ToolMessage => ({ role: 'tool', tool_call_id: id, content });

  while (steps < maxSteps) {
    const targets = active.handoffs.map(find);
    const schemas = [...toSchemas(active.tools), ...targets.map(transferSchema)];
    const res = await client.chat({ messages: [{ role: 'system', content: active.system }, ...messages], tools: schemas.length ? schemas : undefined });
    steps++;
    messages.push(res.message);
    const calls = res.message.tool_calls ?? [];
    if (calls.length === 0) return end('done', res.message.content ?? '');

    let next = active;
    let limite = false;
    for (const call of calls) {
      const target = targets.find((t) => transferToolName(t.name) === call.function.name);
      if (!target) messages.push(await executeToolCall(call, active.tools));
      else if (next !== active) messages.push(reply(call.id, 'Error: ya hay una transferencia en este turno. Solo una por turno.'));
      else if (handoffs.length >= maxHandoffs) {
        limite = true;
        messages.push(reply(call.id, `Error: se alcanzó el límite de ${maxHandoffs} transferencias.`));
      } else {
        handoffs.push({ from: active.name, to: target.name });
        messages.push(reply(call.id, JSON.stringify({ agente: target.name })));
        next = target;
      }
    }
    if (limite) return end('max_handoffs');
    active = next; // el siguiente paso lo da el especialista, con el historial completo
  }
  return end('max_steps');
}
