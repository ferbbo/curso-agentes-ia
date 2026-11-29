// Punto de entrada del contenedor (dado): servidor HTTP, temporizador del outbox y señales.
//   GROQ_API_KEY=… WEBHOOK_SECRET=… node --import tsx 15-despliegue/src/main.ts
import { serve } from '@hono/node-server';
import { GroqClient } from '@kit/groq';
import { MODELOS } from '@kit/models';
import { createStore } from '@kit/fixtures/store';
import { storeTools } from '@kit/store-tools';
import type { Sender } from './ports';
import { createService } from './service';

const log = (evento: string, datos: Record<string, unknown> = {}) => console.log(JSON.stringify({ t: new Date().toISOString(), evento, ...datos }));

// Los secretos llegan por variables de entorno que inyecta la plataforma. Nunca van en la imagen.
const secret = process.env.WEBHOOK_SECRET ?? '';
const port = Number(process.env.PORT ?? 8080);

// Envío de demostración: escribe en el log. En producción es el adaptador de la API del canal.
const sender: Sender = {
  async send(to, text, dedupeKey) {
    log('respuesta_enviada', { to: `…${to.slice(-4)}`, caracteres: text.length, dedupeKey });
  },
};

const service = createService({
  secret,
  client: new GroqClient({ defaultModel: MODELOS.rapido }),
  sender,
  // Solo lectura: las herramientas de riesgo necesitan autorización por cliente (módulo 12) antes de exponerse.
  tools: storeTools(createStore()).filter((t) => !t.risky),
  onError: (error) => log('error_no_controlado', { error: String(error) }),
});

const recuperados = await service.recover();
const server = serve({ fetch: service.app.fetch, port }, () => log('escuchando', { port, recuperados }));
const reintentos = setInterval(() => void service.dispatcher.tick().catch((e) => log('error_outbox', { error: String(e) })), 1_000);

let apagando = false;
async function apagar(señal: string): Promise<void> {
  if (apagando) return;
  apagando = true;
  log('apagando', { señal, enCurso: service.worker.size() });
  clearInterval(reintentos);
  await service.shutdown();
  server.close(() => {
    log('apagado');
    process.exit(0);
  });
}
process.on('SIGTERM', () => void apagar('SIGTERM'));
process.on('SIGINT', () => void apagar('SIGINT'));
