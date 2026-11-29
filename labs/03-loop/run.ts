// Lab 3 · Ejecuta tu loop contra el modelo real de Groq e imprime la traza paso a paso.
//   pnpm lab 03                          → con tu código de src/
//   pnpm lab 03 --solution               → con la solución de referencia
//   pnpm lab 03 -- "¿Tienen molinos?"    → con otra pregunta
import { GroqClient } from '@kit/groq';
import { MODELOS } from '@kit/models';
import { costUSD } from '@kit/pricing';
import { cargar, traza } from '@kit/lab';
import { createStore } from '@kit/fixtures/store';
import { storeTools } from '@kit/store-tools';

const lab = await cargar<typeof import('./src/index')>(import.meta.url);

const pregunta = process.argv.slice(2).join(' ') || '¿Cuándo llega mi pedido 4821 y qué filtros le sirven al dripper V60?';
// Solo herramientas de lectura: las que cancelan o reembolsan necesitan aprobación humana (lab 7).
const tools = storeTools(createStore()).filter((t) => !t.risky);

// Ctrl+C no mata el proceso: cancela la ejecución y el loop termina con stopReason "aborted".
const controlador = new AbortController();
process.once('SIGINT', () => controlador.abort());

traza('usuario', pregunta);
try {
  const r = await lab.runAgent({
    client: new GroqClient(),
    model: MODELOS.rapido,
    system: lab.SYSTEM_MOSTRADOR,
    input: pregunta,
    tools,
    // Límites pensados para el plan gratuito de Groq (unos 8.000 tokens por minuto por modelo).
    maxSteps: 6,
    maxTotalTokens: 6000,
    temperature: 0.2,
    signal: controlador.signal,
    onStep: (paso) => {
      for (const linea of lab.describeStep(paso)) traza(linea.actor, linea.texto);
    },
  });
  const costo = costUSD(r.usage, MODELOS.rapido).toFixed(6);
  traza('codigo', `fin: ${r.stopReason} · ${r.steps} pasos · ${r.usage.total_tokens} tokens (${r.usage.cached_tokens ?? 0} leídos de caché) · ${costo} USD`);
  if (r.stopReason !== 'done') process.exitCode = 1;
} catch (error) {
  // Groq valida las llamadas a herramientas en el servidor: una mal generada llega como HTTP 400 con `failed_generation`.
  const estado = (error as { status?: number }).status;
  traza('codigo', `la llamada al modelo falló${estado ? ` (HTTP ${estado})` : ''}: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
