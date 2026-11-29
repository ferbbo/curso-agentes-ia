// Hitos 2 y 5. Memoria de largo plazo en archivos: un archivo JSONL por cliente, una nota por línea.
// Texto legible, fácil de auditar y de borrar. En Postgres sería una tabla `notas` con `cliente_id`
// en el WHERE de todas las consultas.
import fs from 'node:fs/promises';
import path from 'node:path';
import { plano, terminos } from './texto';

export interface Nota {
  id: string;
  texto: string;
  /** Fecha ISO en que se guardó. */
  creada: string;
}

/** Puerto de memoria. Todas las operaciones llevan el cliente: no existe «leer todo». */
export interface MemoryStore {
  add(clienteId: string, texto: string): Promise<{ nota: Nota; nueva: boolean }>;
  /** Notas del cliente, de la más antigua a la más reciente. */
  list(clienteId: string): Promise<Nota[]>;
  /** Notas del cliente que comparten algún término con la consulta, de la más reciente a la más antigua. */
  search(clienteId: string, consulta: string): Promise<Nota[]>;
  /** Borra toda la memoria del cliente y devuelve cuántas notas había. */
  forget(clienteId: string): Promise<number>;
}

export class MemoryError extends Error {}

export const MAX_CARACTERES_NOTA = 280;
const ID_VALIDO = /^[a-z0-9_-]{1,64}$/i;
const PARECE_TARJETA = /(?:\d[ -]?){13,19}/;

export interface FileMemoryStoreOptions {
  now?: () => Date;
}

export class FileMemoryStore implements MemoryStore {
  private readonly now: () => Date;

  constructor(
    private readonly dir: string,
    opts: FileMemoryStoreOptions = {},
  ) {
    this.now = opts.now ?? (() => new Date());
  }

  /**
   * Ruta del archivo del cliente: `<dir>/<clienteId>.jsonl`.
   * Contrato (hito 2): lanza `MemoryError` si el id no casa con `ID_VALIDO`. El id llega del servidor,
   * pero se valida igual: es lo único que separa a un cliente de otro, y termina dentro de una ruta.
   * Todos los demás métodos pasan por aquí antes de tocar el disco.
   */
  private archivo(clienteId: string): string {
    throw new Error('TODO(hito 2): valida el id y devuelve la ruta del archivo del cliente');
  }

  /**
   * Contrato (hito 2):
   * - Devuelve [] si el cliente no tiene archivo. Una nota por línea, en JSON.
   */
  async list(clienteId: string): Promise<Nota[]> {
    throw new Error('TODO(hito 2): lee las notas del archivo del cliente');
  }

  /**
   * Contrato (hito 2):
   * - Limpia espacios repetidos. Rechaza con `MemoryError` la nota vacía, la que supera `MAX_CARACTERES_NOTA`
   *   y la que casa con `PARECE_TARJETA`. El mensaje del error le dice al modelo qué hacer.
   * - Si ya existe una nota igual (comparando con `plano`), no escribe y devuelve `{ nota: laExistente, nueva: false }`.
   * - Si es nueva, la añade al final del archivo (crea la carpeta si no existe) con id `n1`, `n2`… y la fecha de `this.now()`.
   */
  async add(clienteId: string, texto: string): Promise<{ nota: Nota; nueva: boolean }> {
    throw new Error('TODO(hito 2): valida y añade la nota al archivo del cliente');
  }

  /**
   * Contrato (hito 2):
   * - Devuelve las notas que comparten al menos un término (`terminos`) con la consulta, la más reciente primero.
   * - Una consulta sin términos útiles devuelve todas.
   */
  async search(clienteId: string, consulta: string): Promise<Nota[]> {
    throw new Error('TODO(hito 2): busca por términos en las notas del cliente');
  }

  /**
   * Contrato (hito 5):
   * - Borra el archivo del cliente y devuelve cuántas notas tenía (0 si no existía). Valida el id como las demás.
   */
  async forget(clienteId: string): Promise<number> {
    throw new Error('TODO(hito 5): borra toda la memoria del cliente');
  }
}
