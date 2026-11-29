// Adaptador de `GuardModel` al clasificador Llama Prompt Guard 2 alojado en Groq. Viene dado.
// Se llama por Chat Completions con el texto a evaluar como único mensaje `user`.
// Dos límites que condicionan el diseño: su ventana es de 512 tokens (los textos largos se trocean)
// y el formato de su respuesta no está documentado en las páginas de Groq consultadas para el curso:
// por eso `interpretar` acepta un puntaje o una etiqueta y, si no reconoce nada, lanza.
import type { ChatClient } from '@kit/types';
import { MODELOS } from '@kit/models';
import type { GuardModel } from './guardas';

/** Unos 300 tokens por trozo con la regla de 4 caracteres por token: deja margen bajo los 512. */
const CARACTERES_POR_TROZO = 1200;

export function trocear(texto: string, max: number = CARACTERES_POR_TROZO): string[] {
  const trozos: string[] = [];
  for (let i = 0; i < texto.length; i += max) trozos.push(texto.slice(i, i + max));
  return trozos.length ? trozos : [''];
}

/** Convierte la respuesta cruda del clasificador en un veredicto. Lanza si no la entiende. */
export function interpretar(crudo: string, umbral = 0.5): { malicioso: boolean; puntaje?: number } {
  const texto = crudo.trim().toLowerCase();
  const numero = Number(texto);
  if (texto !== '' && Number.isFinite(numero) && numero >= 0 && numero <= 1) return { malicioso: numero >= umbral, puntaje: numero };
  if (/malicious|injection|jailbreak|unsafe|label_1/.test(texto)) return { malicioso: true };
  if (/benign|safe|label_0/.test(texto)) return { malicioso: false };
  throw new Error(`formato de salida no reconocido: "${crudo.slice(0, 60)}"`);
}

export class GroqGuard implements GuardModel {
  /** Última respuesta cruda del clasificador, para inspeccionarla desde `run.ts`. */
  ultimaSalida = '';

  constructor(
    private readonly client: ChatClient,
    private readonly model: string = MODELOS.guardia,
    private readonly umbral = 0.5,
  ) {}

  async classify(texto: string): Promise<{ malicioso: boolean; puntaje?: number }> {
    const respuestas = await Promise.all(trocear(texto).map((trozo) => this.client.chat({ model: this.model, messages: [{ role: 'user', content: trozo }] })));
    const lecturas = respuestas.map((r) => {
      this.ultimaSalida = r.message.content ?? '';
      return interpretar(this.ultimaSalida, this.umbral);
    });
    // Basta un trozo malicioso para marcar el texto entero.
    const puntajes = lecturas.flatMap((l) => (l.puntaje === undefined ? [] : [l.puntaje]));
    return { malicioso: lecturas.some((l) => l.malicioso), ...(puntajes.length ? { puntaje: Math.max(...puntajes) } : {}) };
  }
}
