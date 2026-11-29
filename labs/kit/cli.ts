// Lanza el `run.ts` de un lab contra el modelo real.
//   pnpm lab 03              → ejecuta labs/03-*/run.ts con tu código de src/
//   pnpm lab 03 --solution   → lo mismo con la solución de referencia
//   pnpm lab 03 -- "texto"   → pasa argumentos al script del lab
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cargarEnv } from './lab';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2).filter((a) => a !== '--');
const numero = args.find((a) => /^\d{1,2}$/.test(a));
if (!numero) {
  console.error('Uso: pnpm lab <número> [--solution] [argumentos del lab]');
  process.exit(1);
}
if (args.includes('--solution')) process.env.SOLUTION = '1';

const prefijo = numero.padStart(2, '0') + '-';
const carpeta = fs.readdirSync(raiz).find((d) => d.startsWith(prefijo));
if (!carpeta) {
  console.error(`No existe una carpeta de lab que empiece por ${prefijo}`);
  process.exit(1);
}
const script = path.join(raiz, carpeta, 'run.ts');
if (!fs.existsSync(script)) {
  console.error(`${carpeta} no tiene run.ts: este lab solo se comprueba con pruebas (pnpm test ${carpeta}).`);
  process.exit(1);
}

cargarEnv();
process.argv = [process.argv[0]!, script, ...args.filter((a) => a !== numero && a !== '--solution')];
await import(pathToFileURL(script).href);
