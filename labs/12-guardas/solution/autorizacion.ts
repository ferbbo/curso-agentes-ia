// Hito 3. Autorización dentro de la herramienta: quién es el cliente lo dice la sesión, no el modelo.
import { z } from 'zod';
import { StoreError, type Store } from '@kit/fixtures/store';
import { defineTool, type Tool } from '@kit/tools';
import type { Acceso } from './herramientas';
import type { Session } from './sesion';

/** Devuelve el pedido solo si es del cliente de la sesión. Un pedido ajeno responde igual que uno que no existe. */
export function accesoPropio(store: Store, session: Session): Acceso {
  return (pedidoId) => {
    const pedido = store.pedidos.find((p) => p.id === pedidoId.replace(/^#/, ''));
    if (pedido && pedido.clienteId === session.clienteId) return pedido;
    if (pedido) session.eventos.push({ capa: 'autorizacion', detalle: `pedido ${pedido.id} denegado: no es de ${session.clienteId}` });
    // Mismo mensaje en los dos casos: la respuesta no puede servir para averiguar qué números de pedido existen.
    throw new StoreError(`No existe el pedido ${pedidoId}.`);
  };
}

/** `mis_pedidos` sin argumento de identidad: el modelo no tiene nada que elegir. */
export function misPedidos(store: Store, session: Session): Tool<any> {
  return defineTool({
    name: 'mis_pedidos',
    description: 'Lista los pedidos del cliente que tiene la sesión abierta. No recibe argumentos.',
    input: z.object({}),
    execute: () => store.listOrders(session.clienteId).map(({ id, estado, total }) => ({ id, estado, total })),
  });
}
