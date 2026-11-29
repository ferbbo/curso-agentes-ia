// Hito 3. Memoria como herramientas. El cliente NO es un argumento: llega del servidor y queda
// atado en el cierre. El modelo no puede leer ni escribir la memoria de otro cliente porque
// no tiene cómo nombrarlo.
import { z } from 'zod';
import { defineTool, type Tool } from '@kit/tools';
import type { MemoryStore } from './memory-store';

export function createMemoryTools(store: MemoryStore, clienteId: string): Tool<any>[] {
  return [
    defineTool({
      name: 'recordar',
      description:
        'Guarda una nota sobre este cliente para conversaciones futuras. Úsala cuando el cliente cuente algo estable y útil más adelante: ' +
        'equipos que tiene, preferencias de café o de molienda, cómo quiere que lo traten. Una nota por dato, corta y en tercera persona. ' +
        'No guardes el estado de un pedido (cambia: se consulta), datos de pago, ni nada que no haya dicho el propio cliente.',
      input: z.object({
        nota: z.string().min(5).describe('Un solo dato en una frase, por ejemplo "Tiene un dripper V60 tamaño 02"'),
      }),
      execute: async ({ nota }) => {
        const r = await store.add(clienteId, nota);
        return r.nueva ? `Guardado: "${r.nota.texto}"` : `Ya estaba anotado: "${r.nota.texto}"`;
      },
    }),
    defineTool({
      name: 'consultar_memoria',
      description:
        'Busca en las notas guardadas de este cliente. Úsala cuando necesites un dato suyo que no esté en las notas cargadas al inicio de la conversación. ' +
        'Devuelve como máximo 5 notas, de la más reciente a la más antigua.',
      input: z.object({
        consulta: z.string().min(2).describe('Palabras clave, por ejemplo "molino" o "preferencias café"'),
      }),
      execute: async ({ consulta }) => {
        const notas = (await store.search(clienteId, consulta)).slice(0, 5);
        if (notas.length === 0) return `No hay notas de este cliente sobre "${consulta}".`;
        return notas.map((n) => `- (${n.creada.slice(0, 10)}) ${n.texto}`).join('\n');
      },
    }),
  ];
}
