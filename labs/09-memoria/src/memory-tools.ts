// Hito 3. Memoria como herramientas. El cliente NO es un argumento: llega del servidor y queda
// atado en el cierre. El modelo no puede leer ni escribir la memoria de otro cliente porque
// no tiene cómo nombrarlo.
import { z } from 'zod';
import { defineTool, type Tool } from '@kit/tools';
import type { MemoryStore } from './memory-store';

/**
 * Devuelve dos herramientas atadas a `clienteId`, en este orden:
 *
 * `recordar({ nota })`
 * - Guarda la nota con `store.add`. Responde `Guardado: "…"` o `Ya estaba anotado: "…"`.
 * - Si el almacén la rechaza, deja que la excepción suba: el kit la convierte en un mensaje de error para el modelo.
 * - La descripción dice qué merece guardarse y qué no (estado de pedidos, datos de pago, lo que no dijo el cliente).
 *
 * `consultar_memoria({ consulta })`
 * - Devuelve como máximo 5 notas de `store.search`, una por línea: `- (2026-11-20) texto`.
 * - Sin coincidencias, responde con un texto que empieza por «No hay notas».
 *
 * Ninguna de las dos acepta el cliente como argumento.
 */
export function createMemoryTools(store: MemoryStore, clienteId: string): Tool<any>[] {
  throw new Error('TODO(hito 3): define recordar y consultar_memoria atadas al cliente');
}
