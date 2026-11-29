// Hito 2: un servidor MCP que expone las herramientas de la tienda.
// Cualquier cliente MCP (tu agente, un IDE, otro equipo) las descubre con `tools/list` y las
// ejecuta con `tools/call`, sin importar tu código.
import { McpServer } from '@modelcontextprotocol/server';
import type { Store } from '@kit/fixtures/store';
import { storeTools } from '@kit/store-tools';

export const SERVER_INFO = { name: 'mostrador-tienda', version: '1.0.0' } as const;

const texto = (valor: unknown): string => (typeof valor === 'string' ? valor : JSON.stringify(valor));

export function createStoreServer(store: Store): McpServer {
  const server = new McpServer(SERVER_INFO);
  for (const t of storeTools(store)) {
    server.registerTool(
      t.name,
      {
        description: t.description,
        // El mismo esquema Zod del kit: el SDK lo publica como JSON Schema y valida con él cada llamada.
        inputSchema: t.input,
        // Pistas para el cliente. No son un control de seguridad: quien autoriza es la herramienta.
        annotations: { readOnlyHint: !t.risky, destructiveHint: Boolean(t.risky) },
      },
      async (args, ctx) => {
        try {
          const resultado = await t.execute(args, { callId: String(ctx.mcpReq.id), signal: ctx.mcpReq.signal });
          return { content: [{ type: 'text', text: texto(resultado) }] };
        } catch (e) {
          // Error de negocio: vuelve como resultado con `isError`, para que el modelo lo lea y corrija.
          // Los errores de protocolo (herramienta inexistente, JSON-RPC inválido) los lanza el SDK.
          return { content: [{ type: 'text', text: `Error: ${e instanceof Error ? e.message : String(e)}` }], isError: true };
        }
      },
    );
  }
  return server;
}
