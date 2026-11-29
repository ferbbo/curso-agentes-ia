// Piezas de apoyo que vienen resueltas: los textos fijos, la transcripción para el resumidor y una herramienta de lectura.
import { z } from 'zod';
import type { Message } from '@kit/types';
import { defineTool, type Tool } from '@kit/tools';
import { cargarPoliticas } from '@kit/fixtures/politicas';

/** Con esto empieza todo resultado de herramienta que ya fue retirado del contexto. */
export const STUB_PREFIX = '[resultado retirado';

/** Aviso corto que reemplaza un resultado antiguo. Dice cómo recuperarlo: la llamada original sigue en el historial. */
export const stubFor = (tokens: number): string =>
  `${STUB_PREFIX} para ahorrar contexto: ocupaba unos ${tokens} tokens. Si lo necesitas, vuelve a llamar la herramienta.]`;

/** Con esto empieza el mensaje que reemplaza a los turnos compactados. */
export const SUMMARY_PREFIX = 'Resumen de la conversación hasta este punto (los mensajes originales se retiraron para ahorrar contexto):\n';

export const isSummary = (m: Message): boolean => m.role === 'user' && m.content.startsWith(SUMMARY_PREFIX);

/** Instrucciones del resumidor. Primero que no se pierda nada importante (recall); la brevedad viene después. */
export const SUMMARY_SYSTEM = `Vas a resumir el tramo antiguo de una conversación entre un cliente y el asistente de una tienda, para que el asistente pueda continuarla sin leer los mensajes originales.

Conserva, con sus valores exactos:
- Qué quiere el cliente y qué sigue pendiente.
- Datos concretos: números de pedido, sku, precios, fechas, plazos, ciudades, nombres.
- Lo que el asistente ya respondió o prometió, y las decisiones tomadas.
- Qué herramientas se consultaron y qué se obtuvo de ellas.

No inventes nada que no esté en el texto. No saludes ni comentes. Escribe en español, en frases cortas, en menos de 150 palabras.`;

const recortar = (texto: string, max: number): string => (texto.length > max ? texto.slice(0, max) + '…' : texto);

/** Convierte mensajes en texto plano para dárselos al resumidor. Los resultados de herramientas largos se recortan. */
export function renderTranscript(messages: Message[], maxResultChars = 1500): string {
  const lineas: string[] = [];
  for (const m of messages) {
    if (m.role === 'user') lineas.push(`Cliente: ${m.content}`);
    else if (m.role === 'system') lineas.push(`Sistema: ${m.content}`);
    else if (m.role === 'tool') lineas.push(`Resultado de herramienta: ${recortar(m.content, maxResultChars)}`);
    else {
      if (m.content) lineas.push(`Asistente: ${m.content}`);
      for (const c of m.tool_calls ?? []) lineas.push(`Asistente llama ${c.function.name}(${c.function.arguments})`);
    }
  }
  return lineas.join('\n');
}

/** Herramienta que devuelve una política completa de Café Altura. Sus resultados son largos a propósito. */
export function politicaTool(): Tool<any> {
  const politicas = cargarPoliticas();
  return defineTool({
    name: 'leer_politica',
    description: 'Devuelve el texto completo de una política de Café Altura. Úsala para preguntas sobre envíos, devoluciones, garantía, pagos o preparación.',
    input: z.object({ id: z.enum(['devoluciones', 'envios', 'garantia', 'pagos', 'preparacion']) }),
    execute: ({ id }) => politicas.find((p) => p.id === id)!.texto,
  });
}
