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
    throw new Error('TODO(hito 2): llama al modelo con el historial más el mensaje nuevo y guarda los dos mensajes solo si la llamada salió bien');
  }

  /** Tokens acumulados de todos los turnos. */
  get usage(): Usage {
    throw new Error('TODO(hito 4): acumula el usage de cada respuesta en send() y devuélvelo aquí');
  }

  /** Costo acumulado en dólares. */
  get costUSD(): number {
    throw new Error('TODO(hito 4): suma en send() el costo de cada respuesta con costOf() y devuélvelo aquí');
  }
}
