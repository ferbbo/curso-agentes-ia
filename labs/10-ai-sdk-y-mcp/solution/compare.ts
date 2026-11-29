// Hito 4: el mismo escenario por tres caminos. Si el estado final coincide, el framework y el
// protocolo son intercambiables para ese caso; si no, encontraste una decisión que alguien tomó por ti.
import { runAgent } from '@kit/agent';
import { createStore } from '@kit/fixtures/store';
import { storeTools } from '@kit/store-tools';
import { runWithAiSdk } from './ai-agent';
import { connectInMemory, mcpTools } from './mcp-client';
import { createStoreServer } from './mcp-server';
import { SYSTEM, estadoFinal, toMockModel, toScriptedModel, type Escenario, type EstadoFinal, type RunSummary } from './scenario';

/**
 * - `kit`: tu loop (`runAgent`) con las herramientas locales.
 * - `ai-sdk`: el loop del AI SDK con las mismas herramientas.
 * - `mcp`: tu loop con las herramientas servidas por MCP.
 */
export type Camino = 'kit' | 'ai-sdk' | 'mcp';

export const CAMINOS: Camino[] = ['kit', 'ai-sdk', 'mcp'];

export async function runScenario(e: Escenario, camino: Camino): Promise<EstadoFinal> {
  // Una tienda nueva por ejecución: los efectos de un camino no pueden contaminar el siguiente.
  const store = createStore();
  const comun = { system: SYSTEM, input: e.entrada, maxSteps: e.maxSteps };
  let run: RunSummary;
  if (camino === 'ai-sdk') {
    run = await runWithAiSdk({ ...comun, model: toMockModel(e), tools: storeTools(store) });
  } else if (camino === 'kit') {
    run = await runAgent({ ...comun, client: toScriptedModel(e), tools: storeTools(store) });
  } else {
    const mcp = await connectInMemory(createStoreServer(store));
    try {
      run = await runAgent({ ...comun, client: toScriptedModel(e), tools: await mcpTools(mcp) });
    } finally {
      await mcp.close();
    }
  }
  return estadoFinal(store, run);
}
