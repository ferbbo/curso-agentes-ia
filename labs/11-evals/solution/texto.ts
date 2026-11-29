// Normalización de texto para comparar respuestas. Viene dada.
// Un evaluador de texto demasiado rígido reprueba respuestas correctas: «$98.000», «98,000» y «98000»
// son el mismo precio, y «tránsito» y «transito» la misma palabra.

/** Minúsculas, sin acentos, sin separadores de miles y con los espacios colapsados. */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/(\d)[.,](?=\d{3}(\D|$))/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Las alternativas de un hecho («no se puede|ya no»), ya normalizadas. */
export const alternativas = (hecho: string): string[] => hecho.split('|').map(normalizar).filter(Boolean);
