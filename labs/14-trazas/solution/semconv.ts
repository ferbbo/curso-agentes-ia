// Nombres de atributos de las convenciones semánticas GenAI de OpenTelemetry.
// Todos están en estado «Development»: pueden cambiar de nombre entre versiones.
// Por eso viven en un solo archivo y el resto del código nunca escribe 'gen_ai.…' a mano.
// Comprobados contra @opentelemetry/semantic-conventions 1.45.0 (noviembre de 2026).
export const ATTR = {
  operation: 'gen_ai.operation.name',
  provider: 'gen_ai.provider.name',
  requestModel: 'gen_ai.request.model',
  responseModel: 'gen_ai.response.model',
  finishReasons: 'gen_ai.response.finish_reasons',
  inputTokens: 'gen_ai.usage.input_tokens',
  outputTokens: 'gen_ai.usage.output_tokens',
  cacheReadTokens: 'gen_ai.usage.cache_read.input_tokens',
  /** Contenido: opt-in. Solo se escribe si alguien lo pide de forma explícita. */
  inputMessages: 'gen_ai.input.messages',
  outputMessages: 'gen_ai.output.messages',
  toolName: 'gen_ai.tool.name',
  toolCallId: 'gen_ai.tool.call.id',
  agentName: 'gen_ai.agent.name',
  conversationId: 'gen_ai.conversation.id',
  errorType: 'error.type',
  // Atributos propios de la aplicación (no pertenecen a la convención).
  customerId: 'mostrador.customer.id',
  costUsd: 'mostrador.cost.usd',
} as const;

/** Valores de `gen_ai.operation.name`. El nombre del span es «operación + objeto»: `chat <modelo>`, `execute_tool <herramienta>`. */
export const OP = { chat: 'chat', tool: 'execute_tool', agent: 'invoke_agent' } as const;
