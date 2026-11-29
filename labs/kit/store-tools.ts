// Herramientas de Mostrador ya escritas. En el lab 2 construyes las tuyas; los labs posteriores
// pueden partir de estas para concentrarse en su tema.
import { z } from 'zod';
import { defineTool, type Tool } from './tools';
import { HOY, type Store } from './fixtures/store';

export function storeTools(store: Store): Tool<any>[] {
  return [
    defineTool({
      name: 'buscar_productos',
      description:
        'Busca productos del catálogo de Café Altura por palabras clave. Úsala para preguntas sobre qué se vende, precios, existencias o compatibilidad. Devuelve como máximo 5 resultados con sku, nombre, precio en COP y stock.',
      input: z.object({
        consulta: z.string().describe('Palabras clave, por ejemplo "filtros v60" o "molino manual"'),
        categoria: z.enum(['cafe', 'molinos', 'metodos', 'filtros', 'accesorios']).optional(),
        precio_max: z.number().int().positive().optional().describe('Precio máximo en pesos colombianos'),
      }),
      execute: ({ consulta, categoria, precio_max }) =>
        store
          .searchProducts(consulta, { categoria, precioMax: precio_max })
          .slice(0, 5)
          .map(({ sku, nombre, precio, stock }) => ({ sku, nombre, precio, stock })),
    }),
    defineTool({
      name: 'ver_producto',
      description: 'Devuelve la ficha completa de un producto a partir de su sku exacto.',
      input: z.object({ sku: z.string().describe('Código del producto, por ejemplo "MET-V60-02"') }),
      execute: ({ sku }) => store.getProduct(sku),
    }),
    defineTool({
      name: 'consultar_pedido',
      description: `Devuelve estado, fecha estimada de entrega, productos y guía de un pedido. La fecha de hoy es ${HOY}.`,
      input: z.object({ pedido_id: z.string().describe('Número de pedido, por ejemplo "4821"') }),
      execute: ({ pedido_id }) => store.getOrder(pedido_id),
    }),
    defineTool({
      name: 'cancelar_pedido',
      description: 'Cancela un pedido que todavía no ha salido de bodega. Es irreversible. Falla si el pedido ya está en tránsito o entregado.',
      input: z.object({ pedido_id: z.string() }),
      risky: true,
      execute: ({ pedido_id }) => store.cancelOrder(pedido_id),
    }),
    defineTool({
      name: 'crear_reembolso',
      description: 'Crea un reembolso total o parcial sobre un pedido entregado. Es irreversible y mueve dinero.',
      input: z.object({
        pedido_id: z.string(),
        monto: z.number().int().positive().describe('Monto en pesos colombianos'),
        motivo: z.string().min(5),
      }),
      risky: true,
      execute: ({ pedido_id, monto, motivo }) => store.createRefund(pedido_id, monto, motivo),
    }),
  ];
}
