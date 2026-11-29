// Lab 15 contra el modelo real: el servicio completo en este proceso, sin abrir un puerto.
// Hace de canal (firma y envía webhooks con app.request) y de usuario (imprime lo que el sender entregaría).
//   pnpm lab 15              → con tu código de src/
//   pnpm lab 15 --solution   → con la solución de referencia
// Para levantar el servidor HTTP de verdad:  node --import tsx 15-despliegue/src/main.ts  (ver la página del lab).
import { GroqClient } from '@kit/groq';
import { MODELOS } from '@kit/models';
import { cargar, traza } from '@kit/lab';
import { createStore } from '@kit/fixtures/store';
import { storeTools } from '@kit/store-tools';

const lab = await cargar<typeof import('./src/index')>(import.meta.url);

const SECRET = 'secreto-solo-para-esta-demo';
const LAURA = '+573005550101';
const ANDRES = '+573105550102';

const inicio = performance.now();
const ms = () => `${Math.round(performance.now() - inicio)} ms`;

const service = lab.createService({
  secret: SECRET,
  client: new GroqClient({ defaultModel: MODELOS.rapido }),
  model: MODELOS.rapido,
  // Solo herramientas de lectura: nada que mueva dinero entra por un webhook sin autorización por cliente.
  tools: storeTools(createStore()).filter((t) => !t.risky),
  sender: {
    async send(to, text, dedupeKey) {
      traza('modelo', `[${ms()}] → …${to.slice(-4)} (${dedupeKey}): ${text}`);
    },
  },
  onError: (error) => traza('codigo', `error no controlado: ${String(error)}`),
});

let t = Math.floor(Date.now() / 1000);
async function webhook(...mensajes: Array<{ id: string; from: string; text: string }>): Promise<void> {
  const body = JSON.stringify({ messages: mensajes.map((m) => ({ ...m, timestamp: t++ })) });
  for (const m of mensajes) traza('usuario', `[${ms()}] …${m.from.slice(-4)} (${m.id}): ${m.text}`);
  const antes = performance.now();
  const res = await service.app.request('/webhook', { method: 'POST', body, headers: { [lab.SIGNATURE_HEADER]: lab.sign(body, SECRET) } });
  traza('codigo', `webhook → ${res.status} ${JSON.stringify(await res.json())} en ${Math.round(performance.now() - antes)} ms`);
}

// Dos mensajes seguidos de Laura (se atienden en orden) y uno de Andrés (avanza en paralelo).
await webhook({ id: 'wamid.1', from: LAURA, text: '¿Cuándo llega mi pedido 4821?' }, { id: 'wamid.2', from: ANDRES, text: '¿Tienen filtros para el V60?' });
await webhook({ id: 'wamid.3', from: LAURA, text: '¿Y qué transportadora lo trae?' });
// El canal reentrega el primero: debe contarse como duplicado y no generar otra respuesta.
await webhook({ id: 'wamid.1', from: LAURA, text: '¿Cuándo llega mi pedido 4821?' });

// Una firma inválida no entra.
const falso = await service.app.request('/webhook', { method: 'POST', body: '{"messages":[]}', headers: { [lab.SIGNATURE_HEADER]: 'sha256=00' } });
traza('codigo', `webhook con firma inválida → ${falso.status}`);

traza('codigo', `health mientras trabaja → ${JSON.stringify(await (await service.app.request('/health')).json())}`);

// Apagado ordenado: espera a que el worker termine y entrega lo pendiente.
await service.shutdown();
traza('codigo', `[${ms()}] apagado. health → ${(await service.app.request('/health')).status}; outbox → ${JSON.stringify(await service.outbox.stats())}`);
