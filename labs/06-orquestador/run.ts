// El orquestador con subagentes y el handoff del lab 6 contra el modelo real.
//   pnpm lab 06                        → las dos partes, con tu código de src/
//   pnpm lab 06 --solution             → lo mismo con la solución de referencia
//   pnpm lab 06 orquestador "pregunta" → solo una parte (orquestador | handoff), con tu pregunta
import { GroqClient } from '@kit/groq';
import { MODELOS } from '@kit/models';
import { costUSD } from '@kit/pricing';
import { cargar, traza } from '@kit/lab';
import { createStore } from '@kit/fixtures/store';
import type { Usage } from '@kit/types';

const lab = await cargar<typeof import('./src/index')>(import.meta.url);

const store = createStore();
const [parte, texto] = process.argv.slice(2);
const quiere = (nombre: string) => !parte || parte === nombre;
const costo = (u: Usage, modelo: string) => `${u.total_tokens} tokens · US$ ${costUSD(u, modelo).toFixed(6)} (${modelo})`;

if (quiere('orquestador')) {
  console.log('\n— Orquestador con subagentes: el modelo capaz coordina, el rápido lee —');
  const pregunta = texto ?? '¿Cuándo llega mi pedido 4821, qué filtros le sirven al dripper V60 02 y cuántos días tengo para devolver un producto?';
  // Tope bajo de pasos y de resumen: el plan gratuito de Groq limita los tokens por minuto de cada modelo.
  const limits = { ...lab.DEFAULT_LIMITS, maxSubagents: 3, maxStepsPerSubagent: 3, maxSummaryChars: 400, maxOrchestratorSteps: 3 };
  traza('usuario', pregunta);
  const r = await lab.runOrchestrator({
    client: new GroqClient({ defaultModel: MODELOS.capaz }),
    workerClient: new GroqClient({ defaultModel: MODELOS.rapido }),
    types: lab.subagentTypes(store),
    input: pregunta,
    limits,
    onReport: (rep) => {
      traza('llamada', `delegar → ${rep.agente}: ${rep.objetivo}`);
      traza('resultado', `${rep.resumen}  [${rep.steps} pasos, ${rep.stopReason}, ${rep.usage.total_tokens} tokens]`);
    },
  });
  traza('modelo', r.output || `(sin respuesta: ${r.stopReason})`);
  traza('codigo', `orquestador: ${r.steps} pasos, ${r.messages.length} mensajes en su contexto · ${costo(r.usage.orchestrator, MODELOS.capaz)}`);
  traza('codigo', `subagentes: ${r.reports.length} lanzados · ${costo(r.usage.workers, MODELOS.rapido)}`);
}

if (quiere('handoff')) {
  console.log('\n— Handoff: triaje transfiere y el especialista se queda con la conversación —');
  const client = new GroqClient({ defaultModel: MODELOS.rapido });
  const agents = lab.serviceAgents(store);
  const primero = texto ?? 'Hola, ¿dónde está mi pedido 4821?';
  traza('usuario', primero);
  const r1 = await lab.runWithHandoffs({ client, agents, start: 'triaje', input: primero, maxSteps: 5 });
  for (const h of r1.handoffs) traza('codigo', `transferencia: ${h.from} → ${h.to}`);
  traza('modelo', `[${r1.lastAgent}] ${r1.output || `(sin respuesta: ${r1.stopReason})`}`);

  const segundo = '¿Y con qué transportadora viene?';
  traza('usuario', segundo);
  const r2 = await lab.runWithHandoffs({ client, agents, start: r1.lastAgent, input: [...r1.messages, { role: 'user', content: segundo }], maxSteps: 5 });
  for (const h of r2.handoffs) traza('codigo', `transferencia: ${h.from} → ${h.to}`);
  traza('modelo', `[${r2.lastAgent}] ${r2.output || `(sin respuesta: ${r2.stopReason})`}`);
  traza('codigo', `pasos: ${r1.steps} + ${r2.steps} · el segundo mensaje lo atendió ${r1.lastAgent} sin pasar por triaje`);
}
