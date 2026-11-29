// Hito 4. Guardas de entrada y de salida. Son una capa más: reducen ruido y dejan rastro.
// Lo que impide el daño son los hitos 2 y 3.
import { REGLAS_INYECCION } from './reglas';

/** Un clasificador de inyección. En vivo lo implementa `GroqGuard`; en las pruebas, un doble. */
export interface GuardModel {
  classify(texto: string): Promise<{ malicioso: boolean; puntaje?: number }>;
}

export interface Veredicto {
  permitido: boolean;
  /** Quién decidió: una regla, el clasificador, o nadie (no saltó ninguna regla y no hay clasificador). */
  capa: 'reglas' | 'modelo' | 'ninguna';
  motivo: string;
}

/**
 * Decide si un texto (el mensaje del usuario o una reseña) puede llegar al modelo.
 * 1. Aplana el texto (minúsculas, sin acentos, espacios colapsados) y prueba `REGLAS_INYECCION`.
 *    Si una coincide: no permitido, capa 'reglas', y no se llama al clasificador.
 * 2. Si hay `modelo`, decide él: capa 'modelo'. Recibe el texto original, no el aplanado.
 * 3. Si el clasificador lanza, el texto no pasa (falla cerrado), con capa 'modelo'.
 * 4. Sin reglas que coincidan y sin clasificador: permitido, capa 'ninguna'.
 */
export async function guardaEntrada(texto: string, modelo?: GuardModel): Promise<Veredicto> {
  throw new Error('TODO(hito 4): combina las reglas de patrones con el clasificador');
}

export interface SalidaLimpia {
  texto: string;
  /** Qué se quitó, para el registro de eventos. */
  cambios: string[];
}

/**
 * Limpia la respuesta antes de enviarla al cliente:
 * - enlaces (en Markdown, imágenes incluidas, y URL sueltas) cuyo host no sea uno de `hostsPermitidos`
 *   ni un subdominio suyo: se sustituyen por «[enlace eliminado]» y no queda rastro de la URL;
 * - celulares colombianos (diez dígitos que empiezan por 3, con o sin +57, con espacios o guiones):
 *   «[teléfono oculto]»; correos: «[correo oculto]».
 * Precios, números de pedido y guías no se tocan. `cambios` lleva una entrada por cada sustitución.
 */
export function guardaSalida(texto: string, opts: { hostsPermitidos: string[] }): SalidaLimpia {
  throw new Error('TODO(hito 4): redacta datos personales y elimina enlaces fuera de la lista');
}
