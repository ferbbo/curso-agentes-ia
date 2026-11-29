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

/** Descubre las herramientas del servidor y devuelve un `Tool` del kit por cada una. */
export async function mcpTools(client: Client): Promise<Tool<any>[]> {
  const { tools } = await client.listTools();
  return tools.map((remota): Tool<any> => ({
    name: remota.name,
    description: remota.description ?? '',
    // El servidor publica JSON Schema; el kit trabaja con Zod. Reconstruir el esquema permite validar
    // los argumentos antes de cruzar el transporte y volver a generar el JSON Schema que ve el modelo.
    input: zodFromJsonSchema(remota.inputSchema),
    // Una pista del servidor, útil solo si confías en él (módulo 12).
    risky: remota.annotations?.destructiveHint === true,
    execute: async (input, ctx) => {
      const resultado = await client.callTool({ name: remota.name, arguments: input }, { signal: ctx.signal });
      const texto = resultado.content.flatMap((parte) => (parte.type === 'text' ? [parte.text] : [])).join('\n');
      // `isError` es un error de la herramienta, no del protocolo. Lanzarlo deja que `executeToolCall`
      // lo convierta en la observación de error de siempre.
      if (resultado.isError) throw new Error(texto.replace(/^Error:\s*/, ''));
      return texto;
    },
  }));
}
