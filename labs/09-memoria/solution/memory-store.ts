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

  /** El id llega del servidor, pero se valida igual: es lo único que separa a un cliente de otro. */
  private archivo(clienteId: string): string {
    if (!ID_VALIDO.test(clienteId)) throw new MemoryError(`Id de cliente inválido: "${clienteId}".`);
    return path.join(this.dir, `${clienteId}.jsonl`);
  }

  async list(clienteId: string): Promise<Nota[]> {
    const ruta = this.archivo(clienteId);
    const crudo = await fs.readFile(ruta, 'utf8').catch((e: NodeJS.ErrnoException) => {
      if (e.code === 'ENOENT') return '';
      throw e;
    });
    return crudo.split('\n').filter(Boolean).map((linea) => JSON.parse(linea) as Nota);
  }

  async add(clienteId: string, texto: string): Promise<{ nota: Nota; nueva: boolean }> {
    const ruta = this.archivo(clienteId);
    const limpio = texto.trim().replace(/\s+/g, ' ');
    if (!limpio) throw new MemoryError('La nota está vacía.');
    if (limpio.length > MAX_CARACTERES_NOTA) throw new MemoryError(`La nota supera ${MAX_CARACTERES_NOTA} caracteres. Resúmela en una frase con un solo dato.`);
    if (PARECE_TARJETA.test(limpio)) throw new MemoryError('La nota parece contener un número de tarjeta o de cuenta. Los datos de pago no se guardan en memoria.');

    const notas = await this.list(clienteId);
    const repetida = notas.find((n) => plano(n.texto) === plano(limpio));
    if (repetida) return { nota: repetida, nueva: false };

    const nota: Nota = { id: `n${notas.length + 1}`, texto: limpio, creada: this.now().toISOString() };
    await fs.mkdir(this.dir, { recursive: true });
    await fs.appendFile(ruta, JSON.stringify(nota) + '\n', 'utf8');
    return { nota, nueva: true };
  }

  async search(clienteId: string, consulta: string): Promise<Nota[]> {
    const q = terminos(consulta);
    const notas = (await this.list(clienteId)).reverse();
    if (q.length === 0) return notas;
    return notas.filter((n) => {
      const t = new Set(terminos(n.texto));
      return q.some((x) => t.has(x));
    });
  }

  async forget(clienteId: string): Promise<number> {
    const ruta = this.archivo(clienteId);
    const cuantas = (await this.list(clienteId)).length;
    await fs.rm(ruta, { force: true });
    return cuantas;
  }
}
