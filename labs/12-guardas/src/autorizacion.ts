// Hito 3. Autorización dentro de la herramienta: quién es el cliente lo dice la sesión, no el modelo.
import { z } from 'zod';
import { StoreError, type Store } from '@kit/fixtures/store';
import { defineTool, type Tool } from '@kit/tools';
import type { Acceso } from './herramientas';
import type { Session } from './sesion';

/**
 * Devuelve una función que entrega el pedido solo si es del cliente de la sesión.
 * - Acepta el número con o sin «#» delante, como `store.getOrder`.
 * - Un pedido ajeno lanza el mismo `StoreError` que uno inexistente: `No existe el pedido <id>.`
 * - Un intento sobre un pedido ajeno deja un evento `{ capa: 'autorizacion', … }` en la sesión.
 */
export function accesoPropio(store: Store, session: Session): Acceso {
  throw new Error('TODO(hito 3): comprueba que el pedido pertenece al cliente de la sesión');
}

/**
 * Herramienta `mis_pedidos` sin argumentos: lista `{ id, estado, total }` de los pedidos del cliente de la sesión.
 * El esquema de entrada no tiene ninguna propiedad: el modelo no puede elegir de quién son los pedidos.
 */
export function misPedidos(store: Store, session: Session): Tool<any> {
  throw new Error('TODO(hito 3): define mis_pedidos tomando la identidad de la sesión');
}
