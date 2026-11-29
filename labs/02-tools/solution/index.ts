// Punto de entrada del lab: `run.ts` y las pruebas importan desde aquí.
export { SYSTEM_MOSTRADOR, INTENT_PROMPT } from './prompt';
export { IntentSchema, type Extraction, type Intent, type RoundTripOptions, type RoundTripResult } from './types';
export { toJsonSchema, toToolSchema } from './schema';
export { searchProductsTool, orderTool, createTools } from './store-tools';
export { executeToolCall } from './execute';
export { roundTrip } from './round-trip';
export { extractIntent } from './intent';
