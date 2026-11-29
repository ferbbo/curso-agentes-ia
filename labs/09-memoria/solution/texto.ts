// Normalización de texto compartida por el buscador y el almacén de memoria. Viene resuelto.

const VACIAS = new Set(
  'a al algo ante como con cual cuando de del desde donde el ella ellos en entre era es esa ese eso esta este esto fue ha hay la las le les lo los mas me mi mis muy ni no nos o para pero por que se si sin sobre su sus te tu tus un una uno unos y ya yo'.split(' '),
);

/** Minúsculas y sin tildes. */
export const plano = (texto: string): string => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Términos de búsqueda: sin signos, sin palabras vacías y con los plurales recortados. */
export function terminos(texto: string): string[] {
  return plano(texto)
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length > 1 && !VACIAS.has(p))
    .map((p) => (p.length > 4 ? p.replace(/(es|s)$/, '') : p));
}
