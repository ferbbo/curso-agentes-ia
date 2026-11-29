// Modelos por defecto del curso en GroqCloud. Verificados el 29 de noviembre de 2026 en
// https://console.groq.com/docs/models. Los ids cambian: si uno deja de existir, define
// MODEL_FAST y MODEL_SMART en labs/.env en vez de editar este archivo.
export const MODELOS = {
  /** Barato y rápido: clasificación, extracción, subagentes. */
  rapido: process.env.MODEL_FAST || 'openai/gpt-oss-20b',
  /** El más capaz en producción: planificación, síntesis, casos difíciles. */
  capaz: process.env.MODEL_SMART || 'openai/gpt-oss-120b',
  /** Clasificador de prompt injection (preview). Lo usa el lab 12. */
  guardia: process.env.MODEL_GUARD || 'meta-llama/llama-prompt-guard-2-86m',
} as const;

/** Modelo local de embeddings para los labs de RAG. Groq no ofrece embeddings. */
export const MODELO_EMBEDDINGS = 'Xenova/multilingual-e5-small';
export const DIMENSION_EMBEDDINGS = 384;
