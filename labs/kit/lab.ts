// Utilidades para los scripts `run.ts` de cada lab.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * Importa el `index.ts` del lab desde `src/` (tu código) o desde `solution/` si se ejecutó con `--solution`.
 * Uso en run.ts:  const lab = await cargar<typeof import('./src/index')>(import.meta.url);
 */
export async function cargar<T>(metaUrl: string, archivo = 'index.ts'): Promise<T> {
  const carpeta = path.dirname(fileURLToPath(metaUrl));
  const origen = process.env.SOLUTION === '1' ? 'solution' : 'src';
  return (await import(pathToFileURL(path.join(carpeta, origen, archivo)).href)) as T;
}

/** Carga `labs/.env` si existe. Node 22 lo hace sin dependencias. */
export function cargarEnv(): void {
  const env = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.env');
  if (fs.existsSync(env)) process.loadEnvFile(env);
}

export function exigirEnv(nombre: string): string {
  const v = process.env[nombre];
  if (!v) {
    console.error(`Falta la variable ${nombre}. Copia labs/.env.example como labs/.env y complétala.`);
    process.exit(1);
  }
  return v;
}

/** Imprime un paso de traza con el mismo código de actores que usa el sitio del curso. */
export function traza(actor: 'usuario' | 'modelo' | 'llamada' | 'resultado' | 'humano' | 'codigo', texto: string): void {
  const color = { usuario: 37, modelo: 34, llamada: 33, resultado: 36, humano: 35, codigo: 90 }[actor];
  const tty = process.stdout.isTTY;
  const etiqueta = actor.padEnd(9);
  console.log(tty ? `\x1b[${color};1m${etiqueta}\x1b[0m ${texto}` : `${etiqueta} ${texto}`);
}
