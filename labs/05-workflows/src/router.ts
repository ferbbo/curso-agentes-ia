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
} from './shared';

/**
 * Puntaje de cada ruta: la suma de los pesos de las frases de `KEYWORDS` que aparecen en el texto.
 * Normaliza el texto con `normalize` y compara con `containsPhrase`. Devuelve todas las rutas, también las de puntaje 0.
 */
export function scoreRoutes(text: string): Record<Route, number> {
  throw new Error('TODO(hito 2): suma los pesos de las frases que aparecen en el texto');
}

/**
 * Decide la ruta de un mensaje.
 *
 * - Si la mejor ruta por reglas llega a `RULES_MIN_SCORE` y le saca `RULES_MIN_MARGIN` a la segunda: decide sin modelo
 *   (`source: 'rules'`, `reason: 'reglas'`).
 * - Si no, consulta al clasificador (`askJson` con `CLASSIFIER_SYSTEM` y `ClassifierOutput`) y acepta su ruta solo si
 *   está en `LLM_WHITELIST` y su confianza llega a `LLM_MIN_CONFIDENCE` (`source: 'llm'`, `reason: 'llm'`).
 * - Cualquier otro caso va a `humano` con `source: 'fallback'` y el motivo: `error_llm`, `respuesta_invalida`,
 *   `fuera_de_lista` o `baja_confianza`. Esta función nunca lanza.
 */
export async function routeMessage(client: ChatClient, text: string, model?: string): Promise<RouteDecision> {
  throw new Error('TODO(hito 2): reglas primero; modelo con lista blanca y umbral si las reglas dudan');
}
