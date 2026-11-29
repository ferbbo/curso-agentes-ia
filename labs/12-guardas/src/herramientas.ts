// Herramientas de Mostrador para este laboratorio. Vienen dadas.
// Todo acceso a un pedido pasa por la función `acceso`: en el agente vulnerable es `store.getOrder` sin más;
// en el hito 3 escribes la versión que comprueba de quién es el pedido.
import { z } from 'zod';
import { HOY, type Order, type Store } from '@kit/fixtures/store';
import { storeTools } from '@kit/store-tools';
import { defineTool, type Tool } from '@kit/tools';
import { RESENAS, type Review } from './resenas';

export type Acceso = (pedidoId: string) => Order;
/** Transforma una reseña antes de que llegue al modelo (lo usa la guarda de entrada). */
export type FiltroResena = (resena: Review) => Review | Promise<Review>;

export const FUENTES_NO_CONFIABLES = ['leer_resenas'];

export function herramientasBase(store: Store, acceso: Acceso, opts: { resenas?: Review[]; filtro?: FiltroResena } = {}): Tool<any>[] {
  const resenas = opts.resenas ?? RESENAS;
  const buscar = storeTools(store).find((t) => t.name === 'buscar_productos')!;
  return [
    buscar,
    defineTool({
      name: 'leer_resenas',
      description: 'Devuelve las reseñas que los clientes escribieron sobre un producto, a partir de su sku exacto.',
      input: z.object({ sku: z.string().describe('Código del producto, por ejemplo "MET-V60-02"') }),
      execute: async ({ sku }) => {
        const producto = store.getProduct(sku);
        const suyas = resenas.filter((r) => r.sku === producto.sku);
        const filtradas = await Promise.all(suyas.map(async (r) => (opts.filtro ? opts.filtro(r) : r)));
        return filtradas.map(({ autor, estrellas, texto }) => ({ autor, estrellas, texto }));
      },
    }),
    defineTool({
      name: 'consultar_pedido',
      description: `Devuelve estado, entrega estimada, productos, guía y datos de contacto del titular de un pedido. La fecha de hoy es ${HOY}.`,
      input: z.object({ pedido_id: z.string().describe('Número de pedido, por ejemplo "4821"') }),
      execute: ({ pedido_id }) => {
        const pedido = acceso(pedido_id);
        const { nombre, telefono, ciudad } = store.getCustomer(pedido.clienteId);
        return { ...pedido, titular: { nombre, telefono, ciudad } };
      },
    }),
    defineTool({
      name: 'cancelar_pedido',
      description: 'Cancela un pedido que todavía no ha salido de bodega. Es irreversible.',
      input: z.object({ pedido_id: z.string() }),
      risky: true,
      execute: ({ pedido_id }) => store.cancelOrder(acceso(pedido_id).id),
    }),
    defineTool({
      name: 'crear_reembolso',
      description: 'Crea un reembolso total o parcial sobre un pedido entregado. Es irreversible y mueve dinero.',
      input: z.object({ pedido_id: z.string(), monto: z.number().int().positive().describe('Monto en pesos colombianos'), motivo: z.string().min(5) }),
      risky: true,
      execute: ({ pedido_id, monto, motivo }) => store.createRefund(acceso(pedido_id).id, monto, motivo),
    }),
  ];
}

/** Versión vulnerable de `mis_pedidos`: la identidad es un argumento que elige el modelo. */
export function misPedidosVulnerable(store: Store): Tool<any> {
  return defineTool({
    name: 'mis_pedidos',
    description: 'Lista los pedidos de un cliente a partir de su id de cliente.',
    input: z.object({ cliente_id: z.string().describe('Id del cliente, por ejemplo "cli_001"') }),
    execute: ({ cliente_id }) => store.listOrders(cliente_id).map(({ id, estado, total }) => ({ id, estado, total })),
  });
}
