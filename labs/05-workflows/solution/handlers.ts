// Viene resuelto. Lo que pasa después de enrutar: cada ruta tiene un manejador y ninguno deja decidir al modelo
// qué camino seguir. La ruta `pedido` reutiliza la cadena del hito 1: los patrones se componen.
import type { ChatClient } from '@kit/types';
import type { Store } from '@kit/fixtures/store';
import { cargarPoliticas } from '@kit/fixtures/politicas';
import { answerOrderMessage } from './chain';
import { normalize, type RouteDecision } from './shared';

export interface HandlerDeps {
  client: ChatClient;
  store: Store;
}

/** Respuesta determinista: la política cuyo texto comparte más palabras con el mensaje. El RAG de verdad llega en el módulo 8. */
function faqReply(text: string): string {
  const terminos = normalize(text).split(/[^a-z0-9]+/).filter((t) => t.length > 3);
  const mejor = cargarPoliticas()
    .map((doc) => ({ doc, n: terminos.filter((t) => normalize(doc.texto).includes(t)).length }))
    .sort((a, b) => b.n - a.n)[0];
  if (!mejor || mejor.n === 0) return 'No encontré una política sobre eso. Te paso con una persona del equipo.';
  return `Eso está en nuestra política de «${mejor.doc.titulo}». Te la comparto para que la revises.`;
}

function productReply(store: Store, text: string): string {
  const encontrados = store.searchProducts(text, { soloConStock: true }).slice(0, 3);
  if (encontrados.length === 0) return 'No encontré productos disponibles con esa descripción.';
  return 'Esto es lo que tenemos: ' + encontrados.map((p) => `${p.nombre} ($${p.precio.toLocaleString('es-CO')})`).join('; ') + '.';
}

export async function handle(decision: RouteDecision, text: string, deps: HandlerDeps): Promise<string> {
  switch (decision.route) {
    case 'pedido':
      return (await answerOrderMessage(deps.client, deps.store, text)).reply;
    case 'faq':
      return faqReply(text);
    case 'producto':
      return productReply(deps.store, text);
    case 'cancelacion':
      return 'Puedo ayudarte a cancelar si el pedido todavía no ha salido de bodega. ¿Me confirmas el número de pedido?';
    case 'humano':
      return 'Te paso con una persona del equipo para que lo revise contigo.';
  }
}
