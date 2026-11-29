// Hito 4: el mismo escenario por tres caminos. Si el estado final coincide, el framework y el
// protocolo son intercambiables para ese caso; si no, encontraste una decisión que alguien tomó por ti.
//
// Piezas que vas a combinar: runAgent (@kit/agent), createStore (@kit/fixtures/store), storeTools
// (@kit/store-tools), runWithAiSdk, connectInMemory, mcpTools, createStoreServer y, de ./scenario,
// SYSTEM, toScriptedModel, toMockModel y estadoFinal.
import type { Escenario, EstadoFinal } from './scenario';

/**
 * - `kit`: tu loop (`runAgent`) con las herramientas locales.
 * - `ai-sdk`: el loop del AI SDK con las mismas herramientas.
 * - `mcp`: tu loop con las herramientas servidas por MCP.
 */
export type Camino = 'kit' | 'ai-sdk' | 'mcp';

export const CAMINOS: Camino[] = ['kit', 'ai-sdk', 'mcp'];

/** Ejecuta el escenario por el camino indicado y devuelve el estado final de la tienda y de la ejecución. */
export async function runScenario(e: Escenario, camino: Camino): Promise<EstadoFinal> {
  throw new Error('TODO(hito 4): ejecuta el escenario por el camino indicado y devuelve estadoFinal(store, run)');
}
