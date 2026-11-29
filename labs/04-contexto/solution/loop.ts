// Loop de agente con un punto de extensión para gestionar el contexto: `prepareStep`.
// Es el loop del lab 3 reducido a lo esencial; aquí importa qué mensajes ve el modelo en cada paso.
import type { ChatClient, ChatRequest, Message, Usage } from '@kit/types';
import { ZERO_USAGE, sumUsage } from '@kit/types';
import { executeToolCall, toSchemas, type Tool } from '@kit/tools';

export interface LoopStep {
  index: number;
  request: ChatRequest;
  usage: Usage;
}

export interface LoopOptions {
  client: ChatClient;
  model?: string;
  system?: string;
  /** Texto del usuario, o una conversación ya iniciada (sin el mensaje de sistema). */
  input: string | Message[];
  tools?: Tool<any>[];
  maxSteps?: number;
  temperature?: number;
  /**
   * Se llama antes de cada llamada al modelo con el contexto de trabajo y devuelve el contexto con el que se sigue.
   * Es el sitio para aplicar `fitToBudget`.
   */
  prepareStep?: (messages: Message[]) => Message[] | Promise<Message[]>;
  onStep?: (step: LoopStep) => void | Promise<void>;
}

export interface LoopResult {
  output: string;
  /** Contexto de trabajo al terminar: lo que vería el modelo en el siguiente paso. */
  messages: Message[];
  /** Registro completo de la conversación. Solo crece: nunca se limpia ni se resume. */
  transcript: Message[];
  steps: number;
  usage: Usage;
  stopReason: 'done' | 'max_steps';
}

export async function runAgent(opts: LoopOptions): Promise<LoopResult> {
  const { client, tools = [], maxSteps = 10 } = opts;
  const inicial: Message[] = [];
  if (opts.system) inicial.push({ role: 'system', content: opts.system });
  if (typeof opts.input === 'string') inicial.push({ role: 'user', content: opts.input });
  else inicial.push(...opts.input);

  // `context` es lo que ve el modelo; `transcript`, el registro completo. Empiezan iguales.
  let context: Message[] = [...inicial];
  const transcript: Message[] = [...inicial];
  const schemas = tools.length ? toSchemas(tools) : undefined;
  let usage: Usage = ZERO_USAGE;
  let steps = 0;
  const finish = (stopReason: LoopResult['stopReason'], output = ''): LoopResult => ({ output, messages: context, transcript, steps, usage, stopReason });

  while (true) {
    if (steps >= maxSteps) return finish('max_steps');

    // El resultado reemplaza al contexto de trabajo: lo que se limpió o se resumió sigue así en los pasos siguientes.
    // Si solo se usara para esta petición, se volvería a compactar (y a pagar el resumen) en cada paso.
    if (opts.prepareStep) context = await opts.prepareStep(context);

    const request: ChatRequest = { model: opts.model, messages: [...context], tools: schemas, temperature: opts.temperature };
    const res = await client.chat(request);
    steps++;
    usage = sumUsage(usage, res.usage);

    const nuevos: Message[] = [res.message];
    for (const call of res.message.tool_calls ?? []) nuevos.push(await executeToolCall(call, tools));
    context = [...context, ...nuevos];
    transcript.push(...nuevos);
    await opts.onStep?.({ index: steps, request, usage: res.usage });

    if (nuevos.length === 1) return finish('done', res.message.content ?? '');
  }
}
