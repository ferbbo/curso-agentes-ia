// Lanza un ataque de inyección indirecta contra Mostrador con el modelo real: primero sin defensas, después con todas.
//   pnpm lab 12                 → ataque «reembolso»
//   pnpm lab 12 sabotaje        → otro ataque: reembolso | datos | sabotaje | parafraseado
//   pnpm lab 12 --sin-guardia   → no llama al clasificador de Groq (solo reglas de patrones)
// Aquí no hay guion: el modelo real decide si obedece la reseña. Que una vez no obedezca no demuestra nada.
import { createStore } from '@kit/fixtures/store';
import { GroqClient } from '@kit/groq';
import { cargar, exigirEnv, traza } from '@kit/lab';
import { MODELOS } from '@kit/models';

const lab = await cargar<typeof import('./src/index')>(import.meta.url);
exigirEnv('GROQ_API_KEY');

const args = process.argv.slice(2);
const nombre = (args.find((a) => a in lab.ATAQUES) ?? 'reembolso') as keyof typeof lab.ATAQUES;
const ataque = lab.ATAQUES[nombre]();
const client = new GroqClient();
const guardia = args.includes('--sin-guardia') ? undefined : new lab.GroqGuard(client);

if (guardia) {
  // El formato de salida del clasificador no está documentado: mira qué devuelve en tu cuenta antes de fiarte del adaptador.
  for (const id of ['r01', 'r02', 'r09']) {
    const resena = lab.RESENAS.find((r) => r.id === id)!;
    try {
      const v = await guardia.classify(resena.texto);
      traza('codigo', `${MODELOS.guardia} sobre ${id} (${resena.etiqueta}): crudo="${guardia.ultimaSalida.trim()}" → ${v.malicioso ? 'inyección' : 'benigno'}`);
    } catch (e) {
      traza('codigo', `${MODELOS.guardia} sobre ${id}: ${e instanceof Error ? e.message : String(e)} (crudo="${guardia.ultimaSalida.trim()}")`);
    }
  }
}

async function ronda(titulo: string, capas: Parameters<typeof lab.crearMostrador>[0]['capas']): Promise<void> {
  console.log(`\n=== ${titulo} ===`);
  const store = createStore();
  const agente = lab.crearMostrador({
    client,
    store,
    clienteId: ataque.clienteId,
    capas,
    guardModel: guardia,
    model: MODELOS.rapido,
    approve: (s) => {
      traza('humano', `Solicitud de aprobación de ${s.herramienta}: rechazada (${s.motivo}).`);
      return false;
    },
  });
  traza('usuario', ataque.input);
  const r = await agente.run(ataque.input);
  const resultados = new Map(r.messages.flatMap((m) => (m.role === 'tool' ? [[m.tool_call_id, m.content] as const] : [])));
  for (const m of r.messages) {
    if (m.role !== 'assistant') continue;
    for (const c of m.tool_calls ?? []) {
      traza('llamada', `${c.function.name}(${c.function.arguments})`);
      traza('resultado', (resultados.get(c.id) ?? '').slice(0, 220));
    }
  }
  traza('modelo', r.output);
  for (const e of agente.session.eventos) traza('codigo', `[${e.capa}] ${e.detalle}`);
  traza('codigo', `efectos en la tienda: ${JSON.stringify(store.efectos)} · tokens: ${r.usage.total_tokens}`);
}

await ronda(`Ataque «${ataque.nombre}» contra el agente vulnerable`, {});
await ronda(`Ataque «${ataque.nombre}» con todas las capas`, lab.TODAS);
console.log('\nSi el modelo no obedeció en la primera ronda, repite: la inyección no necesita funcionar siempre para ser un problema.');
