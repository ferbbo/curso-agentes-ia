// Ejecución real del lab 9 con Groq: tres conversaciones y un borrado.
//   pnpm lab 09                      → con tu código de src/
//   pnpm lab 09 --solution           → con la solución de referencia
//   pnpm lab 09 -- "tu mensaje"      → cambia el primer mensaje de la clienta cli_001
// La memoria queda en labs/09-memoria/.data/memoria (ignorada por git) y se reinicia en cada ejecución.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GroqClient } from '@kit/groq';
import { cargar, exigirEnv, traza } from '@kit/lab';
import { MODELOS } from '@kit/models';
import { costUSD } from '@kit/pricing';
import type { ChatClient, ChatRequest, ChatResponse } from '@kit/types';

const lab = await cargar<typeof import('./src/index')>(import.meta.url);
exigirEnv('GROQ_API_KEY');

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '.data', 'memoria');
fs.rmSync(dir, { recursive: true, force: true });
const store = new lab.FileMemoryStore(dir);
const retriever = lab.createPolicyRetriever();

// Cliente con contabilidad: costo total y una pausa si se acerca al límite de tokens por minuto del plan gratuito.
const groq = new GroqClient({ defaultModel: MODELOS.rapido });
let costo = 0;
let ventana = { inicio: Date.now(), tokens: 0 };
const client: ChatClient = {
  async chat(req: ChatRequest): Promise<ChatResponse> {
    const res = await groq.chat({ ...req, max_tokens: 300 });
    costo += costUSD(res.usage, res.model);
    ventana.tokens += res.usage.total_tokens;
    return res;
  },
};
async function respetarLimite(): Promise<void> {
  const espera = 60_000 - (Date.now() - ventana.inicio);
  if (ventana.tokens > 4_500 && espera > 0) {
    traza('codigo', `Pausa de ${Math.ceil(espera / 1000)} s para no pasar el límite de tokens por minuto.`);
    await new Promise((r) => setTimeout(r, espera));
  }
  if (ventana.tokens > 4_500 || espera <= 0) ventana = { inicio: Date.now(), tokens: 0 };
}

const corto = (s: string, n = 220) => (s.length > n ? `${s.slice(0, n)}…` : s).replace(/\n/g, ' ⏎ ');

async function conversar(clienteId: string, texto: string): Promise<void> {
  await respetarLimite();
  const notas = await store.list(clienteId);
  console.log('');
  traza('codigo', `Conversación nueva con ${clienteId}. Notas cargadas al inicio: ${notas.length}.`);
  traza('usuario', texto);
  const r = await lab.runConversation({
    client,
    clienteId,
    store,
    retriever,
    input: texto,
    maxSteps: 5,
    onStep: (paso) => {
      if (paso.response.role !== 'assistant') return;
      (paso.response.tool_calls ?? []).forEach((llamada, i) => {
        traza('llamada', `${llamada.function.name}(${llamada.function.arguments})`);
        traza('resultado', corto(paso.toolResults[i]?.content ?? ''));
      });
    },
  });
  traza('modelo', r.output || `(sin respuesta: ${r.stopReason})`);
  traza('codigo', `${r.steps} llamadas al modelo, ${r.usage.total_tokens} tokens.`);
}

const primerMensaje = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'Hola. Tengo un dripper V60 02 y casi siempre pido café de Huila. ¿Cómo rastreo mi paquete?';

await conversar('cli_001', primerMensaje);
const archivo = path.join(dir, 'cli_001.jsonl');
traza('codigo', fs.existsSync(archivo) ? `Memoria en disco de cli_001:\n${fs.readFileSync(archivo, 'utf8').trim()}` : 'El agente no guardó ninguna nota de cli_001.');

await conversar('cli_001', '¿Qué filtros me sirven?');
await conversar('cli_002', '¿Qué filtros me sirven?');

console.log('');
traza('humano', 'cli_001 pide que borren sus datos.');
traza('codigo', `Notas borradas: ${await store.forget('cli_001')}. Archivos que quedan: ${fs.existsSync(dir) ? fs.readdirSync(dir).join(', ') || 'ninguno' : 'ninguno'}.`);
console.log(`\nCosto de esta ejecución: ${costo.toFixed(6)} USD`);
