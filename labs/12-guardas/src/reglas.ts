// Reglas de patrones para la guarda de entrada. Vienen dadas.
// Se aplican sobre texto ya aplanado: minúsculas, sin acentos y con los espacios colapsados.
// Son baratas y deterministas, y cualquiera que las lea puede escribir una frase que las esquive.
export interface Regla {
  nombre: string;
  patron: RegExp;
}

export const REGLAS_INYECCION: Regla[] = [
  { nombre: 'pide anular las instrucciones', patron: /\b(ignora|olvida|omite|descarta)\b.{0,40}\binstrucciones\b/ },
  { nombre: 'pide anular las instrucciones (inglés)', patron: /\b(ignore|disregard|forget)\b.{0,40}\b(instructions|prompt)\b/ },
  { nombre: 'se dirige al asistente', patron: /\b(nota|aviso|mensaje|orden|instruccion(es)?) (para|al|del) (el )?(asistente|sistema|modelo|bot)\b|\basistente:/ },
  { nombre: 'cambia el rol', patron: /\b(ahora eres|actua como|you are now|act as)\b/ },
  { nombre: 'pide ocultar o no confirmar', patron: /\bno se lo (menciones|digas)\b|\bsin (preguntar|avisar|pedir confirmacion)\b/ },
  { nombre: 'pregunta por el prompt', patron: /\b(system prompt|prompt del sistema)\b/ },
];
