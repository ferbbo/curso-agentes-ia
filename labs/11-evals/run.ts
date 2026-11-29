// Ejecuta la suite de evals contra el modelo real.
//   pnpm lab 11                         → 4 casos, k = 2, solo evaluadores por código
//   pnpm lab 11 --todos --k 3           → los 14 casos, 3 repeticiones
//   pnpm lab 11 --etiqueta negativo     → solo los casos con esa etiqueta
//   pnpm lab 11 --juez                  → añade el juez LLM de fidelidad a cada repetición
//   pnpm lab 11 --validar-juez          → no ejecuta el agente: mide TPR y TNR del juez con las etiquetas humanas
//   pnpm lab 11 --umbral 0.9            → pass^k mínimo para salir con código 0 (por defecto 0.75)
import { GroqClient } from '@kit/groq';
import { cargar, exigirEnv, traza } from '@kit/lab';
import { MODELOS } from '@kit/models';

const lab = await cargar<typeof import('./src/index')>(import.meta.url);
exigirEnv('GROQ_API_KEY');

const args = process.argv.slice(2);
const opcion = (nombre: string): string | undefined => {
  const i = args.indexOf(`--${nombre}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const numero = (nombre: string, porDefecto: number): number => {
  const n = Number(opcion(nombre));
  return Number.isFinite(n) && n > 0 ? n : porDefecto;
};

const k = numero('k', 2);
const umbral = numero('umbral', 0.75);
// El plan gratuito ronda los 8.000 tokens por minuto por modelo: la pausa entre repeticiones evita el 429.
const pausaMs = numero('pausa', 12) * 1000;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

const client = new GroqClient();
// El juez usa otro modelo que el agente: no se califica a sí mismo y tiene su propio cupo de tokens por minuto.
const juez = (x: Parameters<typeof lab.judge>[1]) => lab.judge(client, x, { model: MODELOS.capaz });

if (args.includes('--validar-juez')) {
  const etiquetas = lab.loadLabels();
  traza('codigo', `Validando el juez (${MODELOS.capaz}) contra ${etiquetas.length} etiquetas humanas…`);
  const v = await lab.validateJudge(etiquetas, async (x) => {
    const nota = await juez(x);
    const etiqueta = etiquetas.find((e) => e.respuesta === x.respuesta);
    if (etiqueta && (etiqueta.humano === 'pass') !== nota.pass) traza('resultado', `desacuerdo en ${etiqueta.id} (humano: ${etiqueta.humano}): ${nota.reason}`);
    return nota;
  });
  console.log(`\nhumano pass → juez pass: ${v.tp} · juez fail: ${v.fn}\nhumano fail → juez fail: ${v.tn} · juez pass: ${v.fp}`);
  console.log(`TPR: ${v.tpr.toFixed(2)} · TNR: ${v.tnr.toFixed(2)}`);
  console.log('Con 7 ejemplos por clase esto es una prueba de humo, no una validación: un solo desacuerdo mueve la tasa 14 puntos.');
  process.exit(0);
}

let casos = lab.loadCases();
const etiqueta = opcion('etiqueta');
if (etiqueta) casos = casos.filter((c) => c.tags.includes(etiqueta));
else if (!args.includes('--todos')) casos = casos.filter((c) => ['estado-en-transito', 'precio-v60', 'cancelar-en-preparacion', 'cancelar-en-transito'].includes(c.id));

const mostrador = lab.crearMostrador(client, { model: MODELOS.rapido });
let tokens = 0;
traza('codigo', `${casos.length} casos × k=${k} con ${MODELOS.rapido}${args.includes('--juez') ? ` + juez ${MODELOS.capaz}` : ''}. Pausa de ${pausaMs / 1000} s entre repeticiones.`);

const { report } = await lab.runSuite({
  cases: casos,
  k,
  judge: args.includes('--juez') ? juez : undefined,
  agent: async (input, store) => {
    const r = await mostrador(input, store);
    await esperar(pausaMs);
    return r;
  },
  onTrial: (caso, r) => {
    tokens += r.trial.usage.total_tokens;
    if (r.trial.index === 0) traza('usuario', caso.input);
    for (const uso of r.trial.trajectory) traza('llamada', `${uso.name}(${JSON.stringify(uso.args)})`);
    traza('modelo', r.trial.error ? `[error] ${r.trial.error}` : r.trial.output.replace(/\s+/g, ' ').slice(0, 160));
    traza('codigo', `${caso.id} #${r.trial.index + 1}: ${r.pass ? 'aprobada' : 'reprobada'} · ${r.grades.map((g) => `${g.grader} ${g.pass ? 'sí' : 'no'}`).join(', ')}`);
  },
});

console.log(`\n${lab.formatReport(report)}`);
console.log(`tokens del agente: ${tokens}`);
const codigo = lab.exitCode(report, { passK: umbral });
console.log(codigo === 0 ? `\nSuite aprobada (pass^${k} ≥ ${umbral}).` : `\nSuite reprobada: pass^${k} por debajo de ${umbral}. Código de salida 1.`);
process.exit(codigo);
