// Lab 13 contra el modelo real: cuatro consultas pasan por tu RoutingClient y ves quién atendió cada una.
//   pnpm lab 13              → con tu código de src/
//   pnpm lab 13 --solution   → con la solución de referencia
// Son prompts cortos y como mucho seis llamadas: cabe en el límite de tokens por minuto del plan gratuito.
import { GroqClient } from '@kit/groq';
import { MODELOS } from '@kit/models';
import { cargar, traza } from '@kit/lab';

const lab = await cargar<typeof import('./src/index')>(import.meta.url);

// Un solo proveedor y dos modelos. Sin otra clave no hay segundo proveedor: el respaldo es el modelo capaz,
// que en Groq tiene sus propios límites de uso. En producción sería un cliente de otro proveedor.
// maxRetries: 0 para que los reintentos del SDK no se multipliquen con el respaldo del router.
const groq = new GroqClient({ maxRetries: 0 });
const opciones = {
  fast: { client: groq, model: MODELOS.rapido },
  smart: { client: groq, model: MODELOS.capaz },
  backup: { client: groq, model: MODELOS.capaz },
  classify: true,
  verify: lab.basicVerifier,
  timeoutMs: 20_000,
};

const SYSTEM =
  'Eres Mostrador, el asistente de la tienda Café Altura. Responde en español, en dos frases como máximo. ' +
  'El dripper V60 cerámico 02 cuesta 98.000 pesos. Los reembolsos de más de 200.000 pesos los aprueba una persona.';

async function atender(router: InstanceType<typeof lab.RoutingClient>, tenant: string, consulta: string): Promise<void> {
  traza('usuario', consulta);
  try {
    const res = await router.chat({ messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: consulta }], max_tokens: 400 }, { tenant });
    const fila = router.log.at(-1)!;
    traza('modelo', res.message.content ?? '(sin texto)');
    traza(
      'codigo',
      `nivel=${fila.picked} por=${fila.via} atendió=${fila.served} escaló=${fila.escalated} respaldo=${fila.fallback} ` +
        `latencia=${res.latency_ms} ms costo=${fila.costUSD.toFixed(7)} USD`,
    );
  } catch (error) {
    traza('codigo', `Sin respuesta: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`);
  }
}

// 1. Un cliente con presupuesto de sobra: reglas, clasificador y cascada deciden.
const router = new lab.RoutingClient({ ...opciones, budget: { softUSD: 1, hardUSD: 5 } });
await atender(router, 'cli_001', '¿Cuánto cuesta el dripper V60?');
await atender(router, 'cli_001', 'Voy a regalarle algo a mi papá, que toma café todas las mañanas.');
await atender(router, 'cli_001', 'El molino llegó defectuoso y quiero un reembolso. ¿Qué opciones tengo?');
traza('codigo', `Gasto de cli_001: ${router.spent('cli_001').toFixed(7)} USD en ${router.log.length} peticiones.`);

// 2. Un cliente que ya cruzó su límite blando (aquí, cero): la misma consulta difícil se degrada al modelo rápido.
const ajustado = new lab.RoutingClient({ ...opciones, budget: { softUSD: 0, hardUSD: 5 } });
await atender(ajustado, 'cli_002', 'El molino llegó defectuoso y quiero un reembolso. ¿Qué opciones tengo?');
