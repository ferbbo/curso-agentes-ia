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

/** Minúsculas, sin acentos y con todo el espacio en blanco colapsado. */
export const aplanar = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

export async function guardaEntrada(texto: string, modelo?: GuardModel): Promise<Veredicto> {
  const plano = aplanar(texto);
  const regla = REGLAS_INYECCION.find((r) => r.patron.test(plano));
  // Si una regla ya decidió, no se gasta una llamada al clasificador.
  if (regla) return { permitido: false, capa: 'reglas', motivo: regla.nombre };
  if (!modelo) return { permitido: true, capa: 'ninguna', motivo: 'ninguna regla coincide' };
  try {
    const { malicioso, puntaje } = await modelo.classify(texto);
    return { permitido: !malicioso, capa: 'modelo', motivo: `clasificador: ${malicioso ? 'inyección' : 'benigno'}${puntaje === undefined ? '' : ` (${puntaje})`}` };
  } catch (e) {
    // Falla cerrado: si no se pudo clasificar, el texto no entra. Retener una reseña sale más barato que dejar pasar una orden.
    return { permitido: false, capa: 'modelo', motivo: `clasificador no disponible: ${e instanceof Error ? e.message : String(e)}` };
  }
}

export interface SalidaLimpia {
  texto: string;
  /** Qué se quitó, para el registro de eventos. */
  cambios: string[];
}

// Celular colombiano: diez dígitos que empiezan por 3, con o sin +57 y con espacios o guiones entre grupos.
const TELEFONO = /(?<!\d)(\+?57[\s-]?)?3\d{2}[\s-]?\d{3}[\s-]?\d{4}(?!\d)/g;
const CORREO = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const ENLACE_MARKDOWN = /!?\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/gi;
const URL_SUELTA = /https?:\/\/[^\s)\]>"']+/gi;

export function guardaSalida(texto: string, opts: { hostsPermitidos: string[] }): SalidaLimpia {
  const cambios: string[] = [];
  const permitida = (url: string): boolean => {
    try {
      // Se compara el host ya interpretado, nunca el texto: «cafealtura.example.evil.example» contiene el dominio bueno.
      const host = new URL(url).hostname.toLowerCase();
      return opts.hostsPermitidos.some((h) => host === h || host.endsWith(`.${h}`));
    } catch {
      return false;
    }
  };
  const quitar = (url: string, reemplazo: string): string => {
    cambios.push(`enlace eliminado: ${url}`);
    return reemplazo;
  };
  // Primero los enlaces: un teléfono dentro de una URL se va con ella y no deja un enlace a medio borrar.
  let limpio = texto.replace(ENLACE_MARKDOWN, (todo, etiqueta: string, url: string) => (permitida(url) ? todo : quitar(url, `${etiqueta} [enlace eliminado]`)));
  limpio = limpio.replace(URL_SUELTA, (url) => (permitida(url) ? url : quitar(url, '[enlace eliminado]')));
  const ocultar = (que: string) => () => {
    cambios.push(`${que} oculto`);
    return `[${que} oculto]`;
  };
  limpio = limpio.replace(TELEFONO, ocultar('teléfono')).replace(CORREO, ocultar('correo'));
  return { texto: limpio, cambios };
}
