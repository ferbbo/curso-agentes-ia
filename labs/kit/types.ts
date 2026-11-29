// Tipos del contrato de chat que usa todo el curso.
// Son el subconjunto de Chat Completions (formato OpenAI) que Groq implementa.
// Escribirlos a mano, en vez de importar los del SDK, deja a la vista qué viaja en cada mensaje.

export interface ToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    /** JSON serializado. Puede venir mal formado: valídalo siempre. */
    arguments: string;
  };
}

export interface SystemMessage {
  role: 'system';
  content: string;
}
export interface UserMessage {
  role: 'user';
  content: string;
}
export interface AssistantMessage {
  role: 'assistant';
  content: string | null;
  tool_calls?: ToolCall[];
}
export interface ToolMessage {
  role: 'tool';
  tool_call_id: string;
  content: string;
}
export type Message = SystemMessage | UserMessage | AssistantMessage | ToolMessage;

export interface ToolSchema {
  type: 'function';
  function: {
    name: string;
    description: string;
    /** JSON Schema de los argumentos. */
    parameters: Record<string, unknown>;
  };
}

export type ToolChoice = 'auto' | 'none' | 'required' | { type: 'function'; function: { name: string } };

export type ResponseFormat =
  | { type: 'json_object' }
  | { type: 'json_schema'; json_schema: { name: string; schema: Record<string, unknown>; strict?: boolean } };

export interface ChatRequest {
  /** Si se omite, el cliente usa su modelo por defecto. */
  model?: string;
  messages: Message[];
  tools?: ToolSchema[];
  tool_choice?: ToolChoice;
  temperature?: number;
  max_tokens?: number;
  response_format?: ResponseFormat;
  signal?: AbortSignal;
}

export interface Usage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  /** Tokens de entrada servidos desde la caché de prompt, si el proveedor lo informa. */
  cached_tokens?: number;
}

export type FinishReason = 'stop' | 'tool_calls' | 'length' | (string & {});

export interface ChatResponse {
  message: AssistantMessage;
  finish_reason: FinishReason;
  usage: Usage;
  model: string;
  latency_ms: number;
}

/**
 * El puerto por el que pasa toda llamada al modelo.
 * `GroqClient` lo implementa contra la API real y `ScriptedModel` lo implementa con respuestas guionizadas
 * para que las pruebas sean deterministas, gratis y rápidas.
 */
export interface ChatClient {
  chat(req: ChatRequest): Promise<ChatResponse>;
}

export const sumUsage = (a: Usage, b: Usage): Usage => ({
  prompt_tokens: a.prompt_tokens + b.prompt_tokens,
  completion_tokens: a.completion_tokens + b.completion_tokens,
  total_tokens: a.total_tokens + b.total_tokens,
  cached_tokens: (a.cached_tokens ?? 0) + (b.cached_tokens ?? 0),
});

export const ZERO_USAGE: Usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0, cached_tokens: 0 };
