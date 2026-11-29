// Carga las políticas de Café Altura como documentos. Son el corpus de los labs de RAG.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface Documento {
  id: string;
  titulo: string;
  texto: string;
}

const carpeta = path.join(path.dirname(fileURLToPath(import.meta.url)), 'politicas');

export function cargarPoliticas(): Documento[] {
  return fs
    .readdirSync(carpeta)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => {
      const texto = fs.readFileSync(path.join(carpeta, f), 'utf8');
      return { id: path.basename(f, '.md'), titulo: texto.match(/^#\s+(.+)$/m)?.[1] ?? f, texto };
    });
}
