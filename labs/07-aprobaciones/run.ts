// Lab 7 contra el modelo real, en dos procesos para que la pausa sea de verdad:
//   pnpm lab 07                      → el agente corre hasta que una acción necesita a una persona y guarda el estado
//   pnpm lab 07 aprobar              → otro proceso lee el estado y lo reanuda
//   pnpm lab 07 rechazar "motivo"    → lo mismo, rechazando
// Añade --solution para usar la solución de referencia.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GroqClient } from '@kit/groq';
import { MODELOS } from '@kit/models';
import { cargar, traza } from '@kit/lab';
import { createStore } from '@kit/fixtures/store';
import { storeTools } from '@kit/store-tools';
import type { Decision, Deps, PausedState, RunState } from './src/types';

const lab = await cargar<typeof import('./src/index')>(import.meta.url);

const ARCHIVO = path.join(os.tmpdir(), 'mostrador-aprobacion-pendiente.json');
const SYSTEM =
  'Eres Mostrador, el asistente de la tienda Café Altura. Responde en español, en dos frases como máximo. ' +
  'Antes de cancelar un pedido consulta su estado. Si una acción es rechazada, no la repitas: explícale al cliente qué pasó.';

// La tienda vive en memoria: cada proceso arranca con los datos de fábrica. Lo que viaja entre procesos es el estado del agente.
const store = createStore();
const deps: Deps = {
  client: new GroqClient({ defaultModel: MODELOS.rapido }),
  tools: storeTools(store),
  policy: lab.mostradorPolicy,
  maxSteps: 5,
};

function informar(state: RunState, desde: number): void {
  for (const m of state.messages.slice(desde)) {
    if (m.role === 'assistant') {
      for (const c of m.tool_calls ?? []) traza('llamada', `${c.function.name}(${c.function.arguments})`);
      if (m.content) traza('modelo', m.content);
    } else if (m.role === 'tool') traza('resultado', m.content.slice(0, 200));
  }
  if (state.status === 'paused') {
    fs.writeFileSync(ARCHIVO, JSON.stringify(state, null, 2));
    const { call, reason } = state.pending;
    traza('codigo', `PAUSA antes de ${call.function.name}(${call.function.arguments})`);
    traza('codigo', `Motivo: ${reason}`);
    traza('codigo', `Estado guardado en ${ARCHIVO}. Decide con: pnpm lab 07 aprobar | pnpm lab 07 rechazar "motivo"`);
  } else {
    traza('codigo', `Fin (${state.status}) en ${state.steps} llamadas al modelo y ${state.usage.total_tokens} tokens.`);
  }
  traza('codigo', `Efectos en la tienda: ${JSON.stringify(store.efectos)}`);
}

const [accion, motivo] = process.argv.slice(2);

if (accion === 'aprobar' || accion === 'rechazar') {
  if (!fs.existsSync(ARCHIVO)) {
    console.error('No hay ninguna pausa guardada. Ejecuta primero: pnpm lab 07');
    process.exit(1);
  }
  const paused = JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')) as PausedState;
  fs.rmSync(ARCHIVO); // reclamar: esta pausa ya no se puede decidir dos veces
  const decision: Decision =
    accion === 'aprobar'
      ? { type: 'approve', by: 'tú' }
      : { type: 'reject', by: 'tú', reason: motivo ?? 'el pedido ya está en la zona de despacho' };
  traza('humano', accion === 'aprobar' ? 'Aprobado.' : `Rechazado: ${decision.type === 'reject' ? decision.reason : ''}`);
  informar(await lab.resume(paused, decision, deps), paused.messages.length);
} else {
  const input = accion ?? 'Soy Camila Ospina. Ya no necesito el molino del pedido 4822: cancélalo, por favor.';
  traza('usuario', input);
  informar(await lab.runWithApprovals({ ...deps, system: SYSTEM, input }), 2);
}
