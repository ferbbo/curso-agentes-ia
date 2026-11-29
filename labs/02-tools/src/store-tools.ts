// Hito 1. Las dos primeras herramientas de Mostrador.
// El nombre, la descripción y los `.describe()` de cada campo son lo único que el modelo sabe de ellas: escríbelos como un prompt.
import { z } from 'zod';
import { defineTool, type Tool } from '@kit/tools';
import type { Store } from '@kit/fixtures/store';

/** Cuántos productos devuelve una búsqueda, como máximo. */
export const MAX_RESULTS = 5;

/**
 * `buscar_productos`: búsqueda en el catálogo.
 * Descripción: una o dos frases que digan cuándo usarla y qué devuelve.
 * Argumentos, cada uno con su `.describe()`: `consulta` (texto, obligatorio), `categoria` (opcional,
 * una de las cinco de la tienda) y `precio_max` (opcional, entero positivo en pesos).
 * Resultado: como máximo MAX_RESULTS productos con solo `sku`, `nombre`, `precio` y `stock`;
 * si no hay ninguno, un texto que empiece por «Sin resultados» y sugiera qué cambiar.
 */
export function searchProductsTool(store: Store): Tool<any> {
  throw new Error('TODO(hito 1): define buscar_productos con defineTool() sobre store.searchProducts()');
}

/**
 * `consultar_pedido`: estado de un pedido.
 * Argumentos: `pedido_id` (texto, obligatorio, con su `.describe()`).
 * Resultado: un resumen con estado, fechas, total, transportadora, guía y los productos con su nombre (no solo el SKU).
 * Si el pedido no existe, deja que el error de la tienda salga: `executeToolCall` lo convierte en texto.
 */
export function orderTool(store: Store): Tool<any> {
  throw new Error('TODO(hito 1): define consultar_pedido con defineTool() sobre store.getOrder() y store.getProduct()');
}

/** Las herramientas de este lab, listas para pasar al modelo. Viene resuelto. */
export const createTools = (store: Store): Tool<any>[] => [searchProductsTool(store), orderTool(store)];
