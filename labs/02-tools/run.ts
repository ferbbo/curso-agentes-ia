// Lab 2 contra el modelo real: primero la salida estructurada, después un viaje de ida y vuelta con herramientas.
//   pnpm lab 02                         → pregunta por defecto
//   pnpm lab 02 -- "¿Hay filtros V60?"  → tu propia pregunta
//   pnpm lab 02 --solution              → lo mismo con la solución de referencia
import { GroqClient } from '@kit/groq';
import { MODELOS } from '@kit/models';
import { costUSD } from '@kit/pricing';
import { cargar, traza } from '@kit/lab';
import { createStore } from '@kit/fixtures/store';
import { sumUsage } from '@kit/types';

const lab = await cargar<typeof import('./src/index')>(import.meta.url);

const pregunta = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? '¿Cuándo llega mi pedido 4821 y qué trae?';
const model = MODELOS.rapido;
const client = new GroqClient();
const tools = lab.createTools(createStore());
const recortar = (s: string, n = 300) => (s.length > n ? `${s.slice(0, n)}…` : s);

try {
  traza('usuario', pregunta);

  // 1. Salida estructurada: el mensaje convertido en datos validados.
  const extraccion = await lab.extractIntent(client, pregunta, { model });
  traza('codigo', `extractIntent (${extraccion.attempts} ${extraccion.attempts === 1 ? 'intento' : 'intentos'}): ${JSON.stringify(extraccion.intent)}`);

  // 2. Ida y vuelta: modelo → herramientas → modelo.
  const r = await lab.roundTrip({ client, tools, system: lab.SYSTEM_MOSTRADOR, input: pregunta, model });
  const [, , ...resto] = r.messages; // system y user ya se mostraron
  for (const m of resto) {
    if (m.role === 'assistant') {
      if (m.content) traza('modelo', m.content);
      for (const c of m.tool_calls ?? []) {
        const pendiente = r.pending.some((p) => p.id === c.id);
        traza('llamada', `${c.function.name}(${c.function.arguments})${pendiente ? '   ← sin ejecutar: no hay loop' : ''}`);
      }
    } else if (m.role === 'tool') {
      traza('resultado', recortar(m.content));
    }
  }
  if (r.pending.length) traza('codigo', 'El modelo pidió más herramientas después de la primera vuelta. Con un solo viaje no alcanza: eso lo resuelve el loop del módulo 3.');

  const usage = sumUsage(extraccion.usage, r.usage);
  traza('codigo', `total: ${usage.prompt_tokens} tokens de entrada + ${usage.completion_tokens} de salida · USD ${costUSD(usage, model).toFixed(6)}`);
} catch (e) {
  const status = typeof e === 'object' && e !== null && 'status' in e ? (e as { status?: number }).status : undefined;
  traza('codigo', `La llamada falló${status ? ` con HTTP ${status}` : ''}: ${e instanceof Error ? e.message : String(e)}`);
  if (status === 400) traza('codigo', 'Un 400 de Groq suele significar que el modelo generó un tool_call o un JSON inválido (campo failed_generation). Vuelve a ejecutar; si se repite, revisa tus esquemas.');
  if (status === 429) traza('codigo', 'Llegaste al límite por minuto del plan gratuito. Espera un minuto y vuelve a ejecutar.');
  process.exitCode = 1;
}
