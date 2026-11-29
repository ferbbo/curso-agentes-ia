// Ejecución real del lab 8: embeddings locales (multilingual-e5-small), Postgres embebido y Groq.
//   pnpm lab 08                        → con tu código de src/
//   pnpm lab 08 --solution             → con la solución de referencia
//   pnpm lab 08 -- "¿tu pregunta?"     → cambia la pregunta de la parte 3
//   pnpm lab 08 -- --hash              → usa el embedder de las pruebas (sin descargar el modelo)
//   pnpm lab 08 -- --umbral 0.8        → activa la abstención por similitud con ese umbral
import { cargarPoliticas } from '@kit/fixtures/politicas';
import { GroqClient } from '@kit/groq';
import { cargar, traza } from '@kit/lab';
import { MODELOS, MODELO_EMBEDDINGS } from '@kit/models';
import { costUSD } from '@kit/pricing';
import type { ChatClient, ChatRequest, ChatResponse } from '@kit/types';

const lab = await cargar<typeof import('./src/index')>(import.meta.url);
const args = process.argv.slice(2);
const usarHash = args.includes('--hash');
const iUmbral = args.indexOf('--umbral');
const iValorUmbral = iUmbral >= 0 ? iUmbral + 1 : -1;
const umbral = iValorUmbral >= 0 ? Number(args[iValorUmbral]) || 0 : 0;
const pregunta = args.find((a, i) => !a.startsWith('--') && i !== iValorUmbral) ?? '¿Cuánto vale el envío a Bogotá y en cuánto llega?';

// 1. Ingesta: trocear, calcular embeddings e indexar.
const embedder = usarHash ? new lab.HashEmbedder() : new lab.LocalE5Embedder();
traza('codigo', usarHash ? 'Embedder de pruebas (hash). No mide calidad real.' : `Embedder local ${MODELO_EMBEDDINGS}. La primera vez descarga el modelo.`);
const db = await lab.openDb(embedder.dimensions);
const chunks = lab.chunkDocuments(cargarPoliticas());
const t0 = performance.now();
try {
  await lab.indexChunks(db, embedder, chunks);
} catch (e) {
  console.error(`No se pudo indexar: ${e instanceof Error ? e.message : String(e)}`);
  if (!usarHash) console.error('Si el fallo es de red al descargar el modelo de huggingface.co, prueba: pnpm lab 08 -- --hash');
  process.exit(1);
}
traza('codigo', `${chunks.length} chunks indexados en ${Math.round(performance.now() - t0)} ms.`);

// 2. Eval de recuperación: las tres búsquedas sobre el mismo conjunto dorado.
const buscadores = {
  vectorial: (q: string, k: number) => lab.searchVector(db, embedder, q, k),
  texto: (q: string, k: number) => lab.searchText(db, q, k),
  hibrida: (q: string, k: number) => lab.searchHybrid(db, embedder, q, k),
};
console.log('\nRecuperación sobre el conjunto dorado (k = 3)');
for (const [nombre, buscar] of Object.entries(buscadores)) {
  const informe = await lab.evaluate(lab.GOLDEN, buscar, 3);
  console.log(`  ${nombre.padEnd(10)} recall@3 ${informe.recall.toFixed(3)}   MRR ${informe.mrr.toFixed(3)}`);
  if (nombre === 'hibrida') {
    for (const c of informe.casos.filter((x) => x.recall < 1)) console.log(`    falla: ${c.pregunta}  →  ${c.recuperados.join(', ')}`);
  }
}

// Tabla para calibrar el umbral de abstención: el mejor coseno de cada pregunta.
const mejor = async (q: string) => (await lab.searchVector(db, embedder, q, 1))[0]?.similitud ?? 0;
const conRespuesta = await Promise.all(lab.GOLDEN.map((g) => mejor(g.pregunta)));
const sinRespuesta = await Promise.all(lab.SIN_RESPUESTA_EN_EL_CORPUS.map(mejor));
console.log('\nMejor similitud por pregunta (para elegir --umbral)');
console.log(`  con respuesta en el corpus: mínimo ${Math.min(...conRespuesta).toFixed(3)}, máximo ${Math.max(...conRespuesta).toFixed(3)}`);
console.log(`  sin respuesta en el corpus: mínimo ${Math.min(...sinRespuesta).toFixed(3)}, máximo ${Math.max(...sinRespuesta).toFixed(3)}`);

// 3. Generación con el modelo real: una pregunta con respuesta y una sin ella.
if (!process.env.GROQ_API_KEY) {
  console.log('\nFalta GROQ_API_KEY en labs/.env: la parte de generación no se ejecuta.');
} else {
  const groq = new GroqClient({ defaultModel: MODELOS.rapido });
  let costo = 0;
  const client: ChatClient = {
    async chat(req: ChatRequest): Promise<ChatResponse> {
      const res = await groq.chat({ ...req, max_tokens: 300 });
      costo += costUSD(res.usage, res.model);
      traza('codigo', `${res.model}: ${res.usage.prompt_tokens} tokens de entrada, ${res.usage.completion_tokens} de salida, ${res.latency_ms} ms`);
      return res;
    },
  };
  for (const q of [pregunta, lab.SIN_RESPUESTA_EN_EL_CORPUS[0]!]) {
    console.log('');
    traza('usuario', q);
    const r = await lab.answer(q, { client, search: buscadores.hibrida, k: 4, minSimilarity: umbral });
    for (const [i, h] of r.fuentes.entries()) traza('resultado', `[${i + 1}] ${h.chunk.seccionId}  rrf ${h.score.toFixed(4)}  coseno ${(h.similitud ?? 0).toFixed(3)}`);
    traza('modelo', r.texto);
    traza('codigo', r.abstuvo ? `Abstención (${r.motivo}).` : `Citas: ${r.citas.map((c) => c.seccionId).join(', ')}`);
  }
  console.log(`\nCosto de esta ejecución: ${costo.toFixed(6)} USD`);
}
await db.close();
