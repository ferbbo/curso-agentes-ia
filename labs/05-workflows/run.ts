// Los cuatro workflows del lab 5 contra el modelo real.
//   pnpm lab 05                      → los cuatro patrones, con tu código de src/
//   pnpm lab 05 --solution           → lo mismo con la solución de referencia
//   pnpm lab 05 router               → solo uno: cadena | router | voto | evaluador
//   pnpm lab 05 router "tu mensaje"  → con un mensaje tuyo
import { GroqClient } from '@kit/groq';
import { MODELOS } from '@kit/models';
import { costUSD } from '@kit/pricing';
import { cargar, traza } from '@kit/lab';
import { createStore } from '@kit/fixtures/store';
import { ZERO_USAGE, sumUsage, type ChatClient, type ChatRequest, type ChatResponse, type Usage } from '@kit/types';

const lab = await cargar<typeof import('./src/index')>(import.meta.url);

/** Cuenta llamadas y tokens: en un workflow el número de llamadas se conoce de antemano, y aquí se comprueba. */
class Counter implements ChatClient {
  calls = 0;
  usage: Usage = ZERO_USAGE;
  constructor(
    private readonly inner: ChatClient,
    readonly model: string,
  ) {}
  async chat(req: ChatRequest): Promise<ChatResponse> {
    const res = await this.inner.chat(req);
    this.calls++;
    this.usage = sumUsage(this.usage, res.usage);
    return res;
  }
  resumen(): string {
    return `${this.calls} llamadas · ${this.usage.total_tokens} tokens · US$ ${costUSD(this.usage, this.model).toFixed(6)} (${this.model})`;
  }
}

const nuevo = (model: string) => new Counter(new GroqClient({ defaultModel: model }), model);
const store = createStore();
const [patron, texto] = process.argv.slice(2);
const quiere = (nombre: string) => !patron || patron === nombre;

if (quiere('cadena')) {
  console.log('\n— Cadena: extraer → compuerta → redactar —');
  for (const mensaje of texto ? [texto] : ['Hola, ¿cuándo llega mi pedido 4821?', 'Buenas, ¿cómo va mi pedido?']) {
    const client = nuevo(MODELOS.rapido);
    traza('usuario', mensaje);
    const r = await lab.answerOrderMessage(client, store, mensaje);
    traza('codigo', r.status === 'answered' ? `compuerta abierta: pedido ${r.extraction.pedido_id}, tema ${r.extraction.tema}` : `compuerta cerrada: ${r.reason}`);
    traza(r.status === 'answered' ? 'modelo' : 'codigo', r.reply);
    traza('codigo', client.resumen());
  }
}

if (quiere('router')) {
  console.log('\n— Router híbrido: reglas, y modelo solo si dudan —');
  const mensajes = texto ? [texto] : ['¿Cuándo llega mi pedido 4821?', 'Hola, ¿hacen envío de filtros a Leticia?', 'Quiero cancelar el pedido 4822'];
  for (const mensaje of mensajes) {
    const client = nuevo(MODELOS.rapido);
    traza('usuario', mensaje);
    const d = await lab.routeMessage(client, mensaje);
    const confianza = d.confidence === undefined ? '' : ` · confianza ${d.confidence}`;
    traza('codigo', `ruta ${d.route} · decide ${d.source} (${d.reason})${confianza} · puntajes ${JSON.stringify(d.scores)}`);
    traza('codigo', `respuesta: ${await lab.handle(d, mensaje, { client, store })}`);
    traza('codigo', client.resumen());
  }
}

if (quiere('voto')) {
  console.log('\n— Paralelo: tres votos a la vez —');
  const mensaje = texto ?? 'Llevo una semana esperando y nadie me responde por el molino';
  const client = nuevo(MODELOS.rapido);
  traza('usuario', mensaje);
  const inicio = performance.now();
  const v = await lab.voteRoute(client, mensaje);
  traza('codigo', `votos ${JSON.stringify(v.votes)} → ${v.route} (${v.source}, ${v.agreement} de ${v.votes.length})`);
  traza('codigo', `${Math.round(performance.now() - inicio)} ms en total · ${client.resumen()}`);
}

if (quiere('evaluador')) {
  console.log('\n— Evaluador-optimizador: el modelo rápido redacta, el capaz evalúa —');
  const pedido = store.getOrder('4819');
  const mensaje = texto ?? 'Mi pedido 4819 llegó un día tarde. ¿Me devuelven el envío?';
  const generador = nuevo(MODELOS.rapido);
  const evaluador = nuevo(MODELOS.capaz);
  traza('usuario', mensaje);
  const r = await lab.draftWithReview(generador, { message: mensaje, facts: lab.orderFacts(pedido) }, { evaluatorClient: evaluador });
  r.history.forEach((h, i) => {
    traza('modelo', `borrador ${i + 1}: ${h.draft}`);
    const fallos = h.verdict?.fallos.map((f) => `${f.criterio}: ${f.comentario}`).join(' | ');
    traza('codigo', h.verdict ? (h.verdict.aprobado ? 'evaluador: aprobado' : `evaluador: ${fallos}`) : 'evaluador: veredicto ilegible');
  });
  traza('codigo', `aprobado: ${r.approved} · revisiones: ${r.revisions}${r.reason ? ` · ${r.reason}` : ''}`);
  traza('codigo', `generador: ${generador.resumen()}`);
  traza('codigo', `evaluador: ${evaluador.resumen()}`);
}
