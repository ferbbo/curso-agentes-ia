// Loop de agente de referencia. En el lab 3 escribes el tuyo; desde el lab 4 puedes usar este
// como punto de partida para no depender de haber terminado los anteriores.
import type { ChatClient, ChatRequest, Message, Usage } from './types';
import { ZERO_USAGE, sumUsage } from './types';
import { executeToolCall, toSchemas, type Tool } from './tools';

export type StopReason = 'done' | 'max_steps' | 'max_tokens' | 'aborted';

export interface AgentStep {
  index: number;
  request: ChatRequest;
  response: Message;
  toolResults: Message[];
  usage: Usage;
}

export interface RunAgentOptions {
  client: ChatClient;
  model?: string;
  system?: string;
  /** Texto del usuario, o una conversación ya iniciada. */
  input: string | Message[];
  tools?: Tool<any>[];
  /** Tope de llamadas al modelo. */
  maxSteps?: number;
  /** Tope de tokens acumulados (entrada + salida) en toda la ejecución. */
  maxTotalTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
  onStep?: (step: AgentStep) => void | Promise<void>;
}

export interface AgentResult {
  output: string;
  messages: Message[];
  steps: number;
  usage: Usage;
  stopReason: StopReason;
}

export async function runAgent(opts: RunAgentOptions): Promise<AgentResult> {
  const { client, tools = [], maxSteps = 10, maxTotalTokens = Infinity } = opts;
  const messages: Message[] = [];
  if (opts.system) messages.push({ role: 'system', content: opts.system });
  if (typeof opts.input === 'string') messages.push({ role: 'user', content: opts.input });
  else messages.push(...opts.input);

  const schemas = tools.length ? toSchemas(tools) : undefined;
  let usage: Usage = ZERO_USAGE;
  let steps = 0;
  const terminar = (stopReason: StopReason, output = ''): AgentResult => ({ output, messages, steps, usage, stopReason });

  while (true) {
    if (opts.signal?.aborted) return terminar('aborted');
    if (steps >= maxSteps) return terminar('max_steps');
    if (usage.total_tokens >= maxTotalTokens) return terminar('max_tokens');

    const request: ChatRequest = { model: opts.model, messages: [...messages], tools: schemas, temperature: opts.temperature, signal: opts.signal };
    const res = await client.chat(request);
    steps++;
    usage = sumUsage(usage, res.usage);
    messages.push(res.message);

    const calls = res.message.tool_calls ?? [];
    const toolResults: Message[] = [];
    // Todos los tool_calls de un turno reciben respuesta, en el mismo orden, antes de volver al modelo.
    for (const call of calls) toolResults.push(await executeToolCall(call, tools, opts.signal));
    messages.push(...toolResults);
    await opts.onStep?.({ index: steps, request, response: res.message, toolResults, usage: res.usage });

    if (calls.length === 0) return terminar('done', res.message.content ?? '');
  }
}
