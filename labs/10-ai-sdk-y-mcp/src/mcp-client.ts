// Hito 3: un cliente MCP cuyas herramientas remotas se usan como `Tool` del kit.
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport, type McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import type { Tool } from '@kit/tools';

export const CLIENT_INFO = { name: 'mostrador-agente', version: '1.0.0' } as const;

/**
 * DADO. Conecta un cliente y un servidor dentro del mismo proceso con un par de transportes enlazados.
 * Es el transporte de las pruebas: en producción el servidor corre aparte y se habla por stdio o por HTTP.
 */
export async function connectInMemory(server: McpServer): Promise<Client> {
  const [ladoCliente, ladoServidor] = InMemoryTransport.createLinkedPair();
  await server.connect(ladoServidor);
  const client = new Client(CLIENT_INFO);
  await client.connect(ladoCliente);
  return client;
}

/** DADO. Convierte el JSON Schema que publica un servidor en un esquema Zod (`z.fromJSONSchema`, Zod 4). */
export function zodFromJsonSchema(schema: unknown): z.ZodType {
  return z.fromJSONSchema(schema as Parameters<typeof z.fromJSONSchema>[0]);
}

/**
 * Descubre las herramientas del servidor (`client.listTools()`) y devuelve un `Tool` del kit por cada una.
 * `execute` llama a `client.callTool(...)` y entrega el texto del resultado; un resultado con
 * `isError` debe llegar al modelo como una observación de error.
 */
export async function mcpTools(client: Client): Promise<Tool<any>[]> {
  throw new Error('TODO(hito 3): convierte las herramientas del servidor MCP en Tool del kit');
}
