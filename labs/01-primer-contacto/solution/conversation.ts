// Hitos 2 y 4. Una conversación de varios turnos: el historial vive en tu proceso, no en la API.
import type { ChatClient, Message, Usage } from '@kit/types';
import { ZERO_USAGE, sumUsage } from '@kit/types';
import { costOf } from './cost';
import { SYSTEM_MOSTRADOR } from './prompt';
import { toReply, type AskOptions, type Reply } from './types';

export class Conversation {
  /** Historial completo, en orden. Es el estado de la conversación. */
  private readonly history: Message[] = [];
  private totalUsage: Usage = ZERO_USAGE;
  private totalCost = 0;

  constructor(
    private readonly client: ChatClient,
    private readonly opts: AskOptions = {},
  ) {
    this.history.push({ role: 'system', content: opts.system ?? SYSTEM_MOSTRADOR });
  }

  /** Copia del historial: quien la reciba no puede alterar la conversación. */
  get messages(): Message[] {
    return structuredClone(this.history);
  }

  /** Envía un turno del usuario y devuelve la respuesta del modelo. */
  async send(text: string): Promise<Reply> {
    const user: Message = { role: 'user', content: text };
    // La petición lleva TODO el historial: la API no recuerda nada del turno anterior.
    const res = await this.client.chat({
      model: this.opts.model,
      temperature: this.opts.temperature,
      max_tokens: this.opts.maxTokens,
      messages: [...this.history, user],
    });
    // Solo después de una respuesta correcta se toca el estado. Si chat() lanza, el historial
    // queda como estaba y el turno se puede reintentar sin duplicar el mensaje del usuario.
    this.history.push(user, res.message);
    this.totalUsage = sumUsage(this.totalUsage, res.usage);
    // El precio depende del modelo que respondió, que es el que informa la respuesta.
    this.totalCost += costOf(res.usage, res.model);
    return toReply(res);
  }

  /** Tokens acumulados de todos los turnos. */
  get usage(): Usage {
    return this.totalUsage;
  }

  /** Costo acumulado en dólares. */
  get costUSD(): number {
    return this.totalCost;
  }
}
