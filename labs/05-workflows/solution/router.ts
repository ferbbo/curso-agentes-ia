// Hito 2. Router híbrido: reglas primero; clasificador LLM con lista blanca y umbral solo si las reglas dudan.
import type { ChatClient } from '@kit/types';
import {
  CLASSIFIER_SYSTEM,
  ClassifierOutput,
  KEYWORDS,
  LLM_MIN_CONFIDENCE,
  LLM_WHITELIST,
  ROUTES,
  RULES_MIN_MARGIN,
  RULES_MIN_SCORE,
  askJson,
  containsPhrase,
  normalize,
  type Route,
  type RouteDecision,
  type RouteReason,
} from './shared';

export function scoreRoutes(text: string): Record<Route, number> {
  const limpio = normalize(text);
  const scores = {} as Record<Route, number>;
  for (const route of ROUTES) {
    scores[route] = KEYWORDS[route].reduce((suma, k) => suma + (containsPhrase(limpio, k.phrase) ? k.weight : 0), 0);
  }
  return scores;
}

export async function routeMessage(client: ChatClient, text: string, model?: string): Promise<RouteDecision> {
  const scores = scoreRoutes(text);
  const [primera, segunda] = ROUTES.map((route) => ({ route, score: scores[route] })).sort((a, b) => b.score - a.score);

  // Etapa 1: las reglas deciden solas si hay señal suficiente y no hay empate cercano. Cero llamadas al modelo.
  if (primera!.score >= RULES_MIN_SCORE && primera!.score - segunda!.score >= RULES_MIN_MARGIN) {
    return { route: primera!.route, source: 'rules', reason: 'reglas', scores };
  }

  // Etapa 2: el modelo propone y el código decide. Todo lo que no pase las compuertas va a una persona.
  const fallback = (reason: RouteReason, confidence?: number): RouteDecision => ({ route: 'humano', source: 'fallback', reason, scores, confidence });
  let salida;
  try {
    salida = await askJson(client, { system: CLASSIFIER_SYSTEM, user: text, schema: ClassifierOutput, name: 'clasificacion', model });
  } catch {
    return fallback('error_llm');
  }
  if (!salida) return fallback('respuesta_invalida');
  const route = LLM_WHITELIST.find((r) => r === salida.ruta);
  if (!route) return fallback('fuera_de_lista', salida.confianza);
  if (salida.confianza < LLM_MIN_CONFIDENCE) return fallback('baja_confianza', salida.confianza);
  return { route, source: 'llm', reason: 'llm', scores, confidence: salida.confianza };
}
