// Hito 3. Un viaje de ida y vuelta: modelo → herramientas → modelo. Sin loop.
import type { Message } from '@kit/types';
import { sumUsage } from '@kit/types';
import { executeToolCall } from './execute';
import { toToolSchema } from './schema';
import type { RoundTripOptions, RoundTripResult } from './types';

export async function roundTrip(opts: RoundTripOptions): Promise<RoundTripResult> {
  const { client, tools, model } = opts;
  const schemas = tools.map(toToolSchema);
  const messages: Message[] = [];
  if (opts.system) messages.push({ role: 'system', content: opts.system });
  messages.push({ role: 'user', content: opts.input });

  // Ida: el modelo ve la pregunta y los esquemas, y decide si responde o pide herramientas.
  const first = await client.chat({ model, messages, tools: schemas });
  messages.push(first.message);
  const calls = first.message.tool_calls ?? [];
  if (calls.length === 0) return { output: first.message.content ?? '', messages, pending: [], usage: first.usage };

  // Cada tool_call recibe su mensaje `tool`, en el mismo orden, antes de volver al modelo.
  for (const call of calls) messages.push(await executeToolCall(call, tools));

  // Vuelta: el modelo ve los resultados. Las herramientas se envían otra vez porque la API no recuerda la petición anterior.
  const second = await client.chat({ model, messages, tools: schemas });
  messages.push(second.message);
  return {
    output: second.message.content ?? '',
    messages,
    // Sin loop, lo que pida ahora se queda sin ejecutar. Quien llama decide qué hacer con eso.
    pending: second.message.tool_calls ?? [],
    usage: sumUsage(first.usage, second.usage),
  };
}
