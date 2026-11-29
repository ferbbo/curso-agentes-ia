// Hito 2: un servidor MCP que expone las herramientas de la tienda.
// Cualquier cliente MCP (tu agente, un IDE, otro equipo) las descubre con `tools/list` y las
// ejecuta con `tools/call`, sin importar tu código.
//
// De `@modelcontextprotocol/server` vas a necesitar el valor McpServer (aquí solo está importado el tipo)
// y de `@kit/store-tools`, storeTools.
import type { McpServer } from '@modelcontextprotocol/server';
import type { Store } from '@kit/fixtures/store';

export const SERVER_INFO = { name: 'mostrador-tienda', version: '1.0.0' } as const;

/**
 * Crea un servidor MCP con una herramienta por cada `Tool` de `storeTools(store)`:
 * mismo nombre, misma descripción, mismo esquema de entrada.
 * - El resultado vuelve como `{ content: [{ type: 'text', text }] }`.
 * - Un error de la tienda vuelve con `isError: true` y un texto que el modelo pueda usar.
 * - `risky` se anuncia en `annotations` (`destructiveHint`, `readOnlyHint`).
 */
export function createStoreServer(store: Store): McpServer {
  throw new Error('TODO(hito 2): registra las herramientas de la tienda en un McpServer');
}
