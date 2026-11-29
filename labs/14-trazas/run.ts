// Lab 14 contra el modelo real: una ejecución trazada, con reintentos, y (opcional) una caída con reanudación.
//   pnpm lab 14                 → pregunta trazada; imprime el árbol de spans y el costo por cliente
//   pnpm lab 14 -- --caida      → además simula una caída después de un reembolso y reanuda
//   pnpm lab 14 --solution      → lo mismo con la solución de referencia
import { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base';
import { GroqClient } from '@kit/groq';
import { MODELOS } from '@kit/models';
import { cargar, traza } from '@kit/lab';
import { createStore } from '@kit/fixtures/store';
import { storeTools } from '@kit/store-tools';
import type { Message } from '@kit/types';

const lab = await cargar<typeof import('./src/index')>(import.meta.url);

const exporter = new InMemorySpanExporter();
const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] });
const tracer = provider.getTracer('mostrador');
lab.enableContextPropagation();

// Los reintentos son nuestros: se apagan los del SDK para no multiplicarlos (SDK × propios).
const groq = new GroqClient({ defaultModel: MODELOS.rapido, maxRetries: 0 });
// RetryingClient por fuera: cada intento queda como un span propio, y un 429 se ve como un span en ERROR seguido de otro bien.
const client = new lab.RetryingClient(new lab.TracedClient(groq, tracer), {
  maxAttempts: 4,
  timeoutMs: 20_000,
  onRetry: ({ attempt, delayMs, error }) => traza('codigo', `intento ${attempt} falló (${lab.statusOf(error) ?? (error as Error).constructor.name}); espero ${delayMs} ms`),
});

const SYSTEM =
  'Eres Mostrador, el asistente de la tienda Café Altura. Responde en español, en dos frases como máximo. ' +
  'Usa las herramientas para consultar pedidos y productos; no inventes datos. Si una herramienta falla, explica el motivo y no la repitas con los mismos argumentos.';

const store = createStore();
const claves = new lab.MemoryIdempotencyStore();
const checkpoints = new lab.MemoryCheckpointStore();

function imprimir(messages: Message[]): void {
  for (const m of messages) {
    if (m.role === 'user') traza('usuario', m.content);
    else if (m.role === 'tool') traza('resultado', m.content.slice(0, 160));
    else if (m.role === 'assistant') {
      for (const c of m.tool_calls ?? []) traza('llamada', `${c.function.name}(${c.function.arguments})`);
      if (m.content) traza('modelo', m.content);
    }
  }
}

type Checkpoints = Parameters<typeof lab.runDurable>[0]['checkpoints'];

async function ejecutar(runId: string, input: string, almacen: Checkpoints) {
  // Idempotencia por dentro y traza por fuera: el span existe aunque la respuesta salga del almacén de claves.
  const tools = lab.protect(storeTools(store), claves, runId).map((t) => lab.traceTool(t, tracer));
  return lab.traceRun(tracer, { agent: 'mostrador', conversationId: runId, customerId: 'cli_001' }, () =>
    lab.runDurable({ runId, client, checkpoints: almacen, model: MODELOS.rapido, system: SYSTEM, input, tools, maxSteps: 4, maxRepeats: 2 }),
  );
}

try {
  // ---------- 1. Una ejecución trazada ----------
  const r = await ejecutar('conv_demo_1', '¿Cuándo llega mi pedido 4821 y qué transportadora lo trae?', checkpoints);
  imprimir(r.messages);
  traza('codigo', `stopReason=${r.stopReason} · pasos=${r.steps} · tokens=${r.usage.total_tokens}`);

  // ---------- 2. Caída después del efecto y reanudación (opcional) ----------
  if (process.argv.includes('--caida')) {
    console.log('\n--- caída simulada después del reembolso ---');
    let escrituras = 0;
    const seCae: Checkpoints = {
      load: (id) => checkpoints.load(id),
      async save(cp) {
        // La escritura 2 es la que sigue al resultado de la primera herramienta.
        if (++escrituras === 2) throw new Error('proceso caído');
        await checkpoints.save(cp);
      },
    };
    const pedido = 'Crea un reembolso de 50000 pesos sobre el pedido 4816. Motivo: el molino llegó defectuoso.';
    try {
      await ejecutar('conv_demo_2', pedido, seCae);
    } catch (e) {
      traza('codigo', `la ejecución murió: ${(e as Error).message}. Efectos hasta aquí: ${JSON.stringify(store.efectos)}`);
    }
    const r2 = await ejecutar('conv_demo_2', pedido, checkpoints);
    imprimir(r2.messages);
    traza('codigo', `reanudada=${r2.resumed} · stopReason=${r2.stopReason} · efectos=${JSON.stringify(store.efectos)}`);
  }
} catch (e) {
  // Un fallo también es una traza: abajo se ve en qué span ocurrió.
  traza('codigo', `la ejecución falló: ${(e as Error).constructor.name}: ${(e as Error).message}`);
  process.exitCode = 1;
}

// ---------- Lo que vería un backend de trazas ----------
const spans = exporter.getFinishedSpans();
console.log('\n--- spans ---');
console.log(lab.formatTree(spans));
console.log('\n--- costo por cliente (USD) ---');
console.log(lab.costByCustomer(spans));
await provider.shutdown();
