// Hito 1. Las dos primeras herramientas de Mostrador.
// El nombre, la descripción y los `.describe()` de cada campo son lo único que el modelo sabe de ellas: escríbelos como un prompt.
import { z } from 'zod';
import { defineTool, type Tool } from '@kit/tools';
import type { Store } from '@kit/fixtures/store';

/** Cuántos productos devuelve una búsqueda, como máximo. */
export const MAX_RESULTS = 5;

/** `buscar_productos`: búsqueda en el catálogo con resultados cortos. */
export function searchProductsTool(store: Store): Tool<any> {
  return defineTool({
    name: 'buscar_productos',
    description:
      'Busca en el catálogo de Café Altura por palabras clave. Úsala para cualquier pregunta sobre qué se vende, precios, existencias o compatibilidad entre productos. ' +
      `Devuelve hasta ${MAX_RESULTS} productos con sku, nombre, precio en pesos colombianos y stock (0 significa agotado).`,
    input: z.object({
      consulta: z.string().min(2).describe('Palabras clave del producto, por ejemplo "filtros v60" o "molino manual"'),
      categoria: z.enum(['cafe', 'molinos', 'metodos', 'filtros', 'accesorios']).optional().describe('Limita la búsqueda a una categoría'),
      precio_max: z.number().int().positive().optional().describe('Precio máximo en pesos colombianos, sin puntos ni símbolo: 30000'),
    }),
    execute: ({ consulta, categoria, precio_max }) => {
      const found = store.searchProducts(consulta, { categoria, precioMax: precio_max });
      // Un resultado vacío también es información: dile al modelo qué puede intentar en vez de devolver [].
      if (found.length === 0) return `Sin resultados para "${consulta}". Prueba con otras palabras o quita los filtros de categoría y precio.`;
      // Solo los campos que sirven para responder; la ficha completa se pide aparte si hace falta.
      return found.slice(0, MAX_RESULTS).map(({ sku, nombre, precio, stock }) => ({ sku, nombre, precio, stock }));
    },
  });
}

/** `consultar_pedido`: resumen de un pedido con nombres de producto. */
export function orderTool(store: Store): Tool<any> {
  return defineTool({
    name: 'consultar_pedido',
    description:
      'Consulta un pedido de Café Altura por su número. Úsala cuando el cliente pregunte por el estado, la fecha de entrega, la guía o el contenido de un pedido. ' +
      'Devuelve estado (pendiente_pago, preparando, en_transito, entregado o cancelado), fechas, total en pesos, transportadora, guía y productos.',
    input: z.object({
      pedido_id: z.string().min(1).describe('Número del pedido tal como lo dio el cliente, por ejemplo "4821"'),
    }),
    execute: ({ pedido_id }) => {
      const order = store.getOrder(pedido_id); // lanza StoreError si no existe: executeToolCall lo convierte en texto
      return {
        pedido: order.id,
        estado: order.estado,
        entrega_estimada: order.entregaEstimada,
        entregado: order.entregado,
        total: order.total,
        transportadora: order.transportadora,
        guia: order.guia,
        // Nombres en vez de SKU: el modelo responde con lo que ve, y el cliente no habla en códigos.
        productos: order.items.map((i) => ({ nombre: store.getProduct(i.sku).nombre, cantidad: i.cantidad })),
      };
    },
  });
}

/** Las herramientas de este lab, listas para pasar al modelo. Viene resuelto. */
export const createTools = (store: Store): Tool<any>[] => [searchProductsTool(store), orderTool(store)];
