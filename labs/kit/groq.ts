// Adaptador del puerto ChatClient a la API de Groq (SDK oficial `groq-sdk`).
// Es el único archivo del kit que conoce al proveedor: cambiarlo no toca el resto del código.
import Groq from 'groq-sdk';
import type { ChatClient, ChatRequest, ChatResponse } from './types';
import { MODELOS } from './models';

export interface GroqClientOptions {
  apiKey?: string;
  /** Modelo usado cuando la petición no trae uno. */
  defaultModel?: string;
  /** Reintentos del SDK ante 429, 5xx y errores de red (con espera exponencial). */
  maxRetries?: number;
  /** Tiempo máximo por intento, en milisegundos. */
  timeoutMs?: number;
}

export class GroqClient implements ChatClient {
  private readonly sdk: Groq;
  private readonly defaultModel: string;

  constructor(opts: GroqClientOptions = {}) {
    const apiKey = opts.apiKey ?? process.env.GROQ_API_KEY;
    if (!apiKey) throw new Error('Falta GROQ_API_KEY. Copia labs/.env.example como labs/.env y pon tu clave.');
    this.sdk = new Groq({ apiKey, maxRetries: opts.maxRetries ?? 3, timeout: opts.timeoutMs ?? 30_000 });
    this.defaultModel = opts.defaultModel ?? MODELOS.rapido;
  }

  async chat(req: ChatRequest): Promise<ChatResponse> {
    const inicio = performance.now();
    const res = await this.sdk.chat.completions.create(
      {
        model: req.model ?? this.defaultModel,
        messages: req.messages,
        tools: req.tools,
        tool_choice: req.tools?.length ? req.tool_choice : undefined,
        temperature: req.temperature,
        max_completion_tokens: req.max_tokens,
        response_format: req.response_format,
        stream: false,
      },
      { signal: req.signal },
    );
    const choice = res.choices[0];
    if (!choice) throw new Error('Groq devolvió una respuesta sin choices');
    const prompt = res.usage?.prompt_tokens ?? 0;
    const completion = res.usage?.completion_tokens ?? 0;
    return {
      message: {
        role: 'assistant',
        content: choice.message.content ?? null,
        ...(choice.message.tool_calls?.length
          ? { tool_calls: choice.message.tool_calls.map((c) => ({ id: c.id, type: 'function' as const, function: { name: c.function.name, arguments: c.function.arguments } })) }
          : {}),
      },
      finish_reason: choice.finish_reason,
      usage: {
        prompt_tokens: prompt,
        completion_tokens: completion,
        total_tokens: res.usage?.total_tokens ?? prompt + completion,
        cached_tokens: res.usage?.prompt_tokens_details?.cached_tokens ?? 0,
      },
      model: res.model,
      latency_ms: Math.round(performance.now() - inicio),
    };
  }
}
