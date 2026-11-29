// Lab 10 contra el modelo real: la misma pregunta por dos caminos.
//   pnpm lab 10                           → tu código de src/
//   pnpm lab 10 --solution                → la solución de referencia
//   pnpm lab 10 -- "¿Hay filtros para V60?"
import { createGroq } from '@ai-sdk/groq';
import { runAgent } from '@kit/agent';
import { createStore } from '@kit/fixtures/store';
import { GroqClient } from '@kit/groq';
import { cargar, exigirEnv, traza } from '@kit/lab';
import { MODELOS } from '@kit/models';
import { costUSD } from '@kit/pricing';
import { storeTools } from '@kit/store-tools';
import type { RunSummary } from './src/scenario';

const lab = await cargar<typeof import('./src/index')>(import.meta.url);
const apiKey = exigirEnv('GROQ_API_KEY');
const pregunta = process.argv.slice(2).join(' ') || '¿En qué estado está el pedido 4821 y cuándo llega?';
// Dos ejecuciones seguidas con cinco herramientas: pocas vueltas para no chocar con el límite de tokens por minuto.
const maxSteps = 4;

const corto = (valor: unknown, n = 160): string => {
  const s = typeof valor === 'string' ? valor : JSON.stringify(valor);
  return s.length > n ? `${s.slice(0, n)}…` : s;
};
const resumen = (r: RunSummary): void => {
  const costo = costUSD(r.usage, MODELOS.rapido).toFixed(6);
  traza('codigo', `${r.stopReason} en ${r.steps} pasos · ${r.usage.prompt_tokens} tokens de entrada, ${r.usage.completion_tokens} de salida · US$ ${costo}`);
};

// Camino 1. Loop del AI SDK, proveedor @ai-sdk/groq y herramientas locales.
console.log('\nCamino 1: AI SDK 7 con @ai-sdk/groq\n');
traza('usuario', pregunta);
const groq = createGroq({ apiKey });
const conSdk = await lab.runWithAiSdk({
  model: groq(MODELOS.rapido),
  system: lab.SYSTEM,
  input: pregunta,
  tools: storeTools(createStore()),
  maxSteps,
  onStep: (step) => {
    for (const parte of step.content) {
      if (parte.type === 'tool-call') traza('llamada', `${parte.toolName}(${JSON.stringify(parte.input)})`);
      else if (parte.type === 'tool-result') traza('resultado', corto(parte.output));
      else if (parte.type === 'tool-error') traza('resultado', corto(String(parte.error)));
    }
    if (step.text) traza('modelo', step.text);
  },
});
resumen(conSdk);

// Camino 2. Tu loop del kit con GroqClient y las herramientas descubiertas en el servidor MCP.
console.log('\nCamino 2: loop del kit con herramientas servidas por MCP\n');
traza('usuario', pregunta);
const mcp = await lab.connectInMemory(lab.createStoreServer(createStore()));
try {
  const tools = await lab.mcpTools(mcp);
  traza('codigo', `tools/list devolvió ${tools.length} herramientas: ${tools.map((t) => t.name).join(', ')}`);
  const conMcp = await runAgent({
    client: new GroqClient({ apiKey, defaultModel: MODELOS.rapido }),
    system: lab.SYSTEM,
    input: pregunta,
    tools,
    maxSteps,
    onStep: (step) => {
      if (step.response.role !== 'assistant') return;
      for (const call of step.response.tool_calls ?? []) traza('llamada', `${call.function.name}(${call.function.arguments})`);
      for (const r of step.toolResults) traza('resultado', corto(r.content ?? ''));
      if (step.response.content) traza('modelo', step.response.content);
    },
  });
  resumen(conMcp);
} finally {
  await mcp.close();
}
