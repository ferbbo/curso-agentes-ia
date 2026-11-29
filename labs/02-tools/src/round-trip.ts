// Hito 3. Un viaje de ida y vuelta: modelo → herramientas → modelo. Sin loop.
import type { Message } from '@kit/types';
import { sumUsage } from '@kit/types';
import { executeToolCall } from './execute';
import { toToolSchema } from './schema';
import type { RoundTripOptions, RoundTripResult } from './types';

/**
 * 1. Llama al modelo con el mensaje del usuario y los esquemas de las herramientas.
 * 2. Si no pide herramientas, esa respuesta es la final (una sola llamada al modelo).
 * 3. Si las pide, anexa su mensaje, ejecuta TODOS los `tool_calls` en orden y anexa un mensaje `tool` por cada uno.
 * 4. Llama al modelo por segunda y última vez. Si vuelve a pedir herramientas, no las ejecutes: devuélvelas en `pending`.
 */
export async function roundTrip(opts: RoundTripOptions): Promise<RoundTripResult> {
  throw new Error('TODO(hito 3): primera llamada, ejecutar tool_calls, segunda llamada; como máximo dos llamadas al modelo');
}
