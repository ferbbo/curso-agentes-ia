// Lab 4 · Una conversación de cuatro turnos contra el modelo real, con un presupuesto de contexto pequeño a propósito.
//   pnpm lab 04                 → con tu código de src/
//   pnpm lab 04 --solution      → con la solución de referencia
//   pnpm lab 04 -- 2000         → con otro presupuesto de tokens para los mensajes (por defecto, 600)
import type { Message } from '@kit/types';
import { GroqClient } from '@kit/groq';
import { MODELOS } from '@kit/models';
import { costUSD } from '@kit/pricing';
import { ZERO_USAGE, sumUsage } from '@kit/types';
import { toSchemas } from '@kit/tools';
import { cargar, traza } from '@kit/lab';

const lab = await cargar<typeof import('./src/index')>(import.meta.url);

const SYSTEM = `Eres Mostrador, el asistente de Café Altura, una tienda colombiana de café de especialidad y equipos.
Responde preguntas sobre políticas de la tienda con la herramienta leer_politica; no respondas de memoria.
Si la respuesta ya está en la conversación o en su resumen, no vuelvas a llamar la herramienta.
Responde en español de Colombia, tratando de tú, en dos frases como máximo.`;

// La última pregunta solo se puede responder bien si el dato del primer turno sobrevivió a la limpieza y al resumen.
const PREGUNTAS = [
  '¿Cuánto cuesta el envío a Cali y cuánto tarda?',
  '¿Qué garantía tiene el molino eléctrico?',
  'Si el molino me llega dañado, ¿qué hago?',
  'Recuérdame: ¿cuánto me dijiste que costaba el envío a Cali?',
];

// Presupuesto para los mensajes. En producción sería: ventana del modelo − herramientas − reserva para la respuesta.
const presupuesto = Number(process.argv[2]) || 600;
const tools = [lab.politicaTool()];
const esquemas = toSchemas(tools);

try {
  const client = new GroqClient();
  let historial: Message[] = [];
  let usage = ZERO_USAGE;

  for (const pregunta of PREGUNTAS) {
    traza('usuario', pregunta);
    const r = await lab.runAgent({
      client,
      model: MODELOS.rapido,
      system: SYSTEM,
      input: [...historial, { role: 'user', content: pregunta }],
      tools,
      maxSteps: 4,
      temperature: 0.2,
      prepareStep: async (mensajes) => {
        // El resumen lo escribe el modelo rápido: es una tarea de extracción, no de razonamiento.
        const ajuste = await lab.fitToBudget(mensajes, presupuesto, { client, model: MODELOS.rapido, keepLastToolResults: 1, keepRecentTokens: Math.floor(presupuesto * 0.65) });
        if (ajuste.actions.length) traza('codigo', `contexto ajustado: ${ajuste.before} → ${ajuste.after} tokens estimados (${ajuste.actions.join(' + ')})`);
        return ajuste.messages;
      },
      onStep: (paso) => {
        const m = lab.measureContext(paso.request.messages, esquemas);
        traza(
          'codigo',
          `paso ${paso.index} · estimado: sistema ${m.system}, herramientas ${m.tools}, conversación ${m.conversation}, resultados ${m.toolResults} · real: ${paso.usage.prompt_tokens} de entrada, ${paso.usage.cached_tokens ?? 0} de caché`,
        );
      },
    });
    traza('modelo', r.output || `(sin respuesta: ${r.stopReason})`);
    usage = sumUsage(usage, r.usage);
    // El contexto de trabajo (ya limpio o compactado) es el punto de partida del siguiente turno.
    historial = r.messages.filter((m) => m.role !== 'system');
  }

  const resumen = historial.find(lab.isSummary);
  if (resumen) traza('codigo', `resumen vigente:\n${resumen.content}`);
  // El consumo de las llamadas de resumen no está en este total: contabilizarlo es la extensión 2 de la página.
  traza('codigo', `fin · ${usage.total_tokens} tokens del agente (${usage.cached_tokens ?? 0} leídos de caché) · ${costUSD(usage, MODELOS.rapido).toFixed(6)} USD`);
} catch (error) {
  const estado = (error as { status?: number }).status;
  traza('codigo', `la ejecución falló${estado ? ` (HTTP ${estado})` : ''}: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
