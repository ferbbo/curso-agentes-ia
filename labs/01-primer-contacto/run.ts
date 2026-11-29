// Lab 1 contra el modelo real.
//   pnpm lab 01                       → tres turnos con tu Conversation
//   pnpm lab 01 --sin-memoria         → los mismos tres mensajes con ask(): cada uno es una llamada suelta
//   pnpm lab 01 -- "Hola" "¿Y tú?"    → tus propios mensajes, uno por turno
//   pnpm lab 01 --solution            → lo mismo con la solución de referencia
import { GroqClient } from '@kit/groq';
import { MODELOS } from '@kit/models';
import { cargar, traza } from '@kit/lab';

const lab = await cargar<typeof import('./src/index')>(import.meta.url);

const args = process.argv.slice(2);
const sinMemoria = args.includes('--sin-memoria');
const propios = args.filter((a) => !a.startsWith('--'));
const turnos = propios.length
  ? propios
  : ['Hola, soy Laura y preparo café en V60.', '¿Qué molienda me recomiendas para ese método?', '¿Cómo me llamo y qué método uso?'];

const client = new GroqClient();
const opts = { model: MODELOS.rapido, temperature: 0.2 };
const conv = new lab.Conversation(client, opts);

traza('codigo', `modelo ${opts.model} · ${sinMemoria ? 'llamadas sueltas con ask()' : 'una Conversation con historial'}`);

let tokens = 0;
let usd = 0;
for (const texto of turnos) {
  traza('usuario', texto);
  const r = sinMemoria ? await lab.ask(client, texto, opts) : await conv.send(texto);
  const costo = lab.costOf(r.usage, r.model);
  tokens += r.usage.total_tokens;
  usd += costo;
  traza('modelo', r.text || '(respuesta vacía)');
  traza(
    'codigo',
    `tokens: ${r.usage.prompt_tokens} de entrada (${r.usage.cached_tokens ?? 0} en caché) + ${r.usage.completion_tokens} de salida · ${r.latencyMs} ms · ${lab.formatUSD(costo)}`,
  );
  if (costo === 0 && r.usage.total_tokens > 0) {
    traza('codigo', `aviso: no hay precio para «${r.model}» en labs/kit/pricing.ts, por eso el costo sale en 0`);
  }
}

if (sinMemoria) {
  traza('codigo', `total: ${turnos.length} llamadas · ${tokens} tokens · ${lab.formatUSD(usd)}`);
} else {
  traza('codigo', `total: ${turnos.length} turnos · ${conv.usage.total_tokens} tokens · ${lab.formatUSD(conv.costUSD)} (según tu Conversation)`);
}
