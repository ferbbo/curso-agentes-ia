import { defineConfig } from 'vitest/config';
import path from 'node:path';

// Las pruebas importan desde `../src/...`. Con SOLUTION=1 (o `pnpm test:solution`) el mismo import
// se redirige a `../solution/...`, así una sola suite valida tu código y la solución de referencia.
const solucion = process.env.SOLUTION === '1';

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@kit\/(.*)$/, replacement: path.resolve(__dirname, 'kit') + '/$1' },
      ...(solucion ? [{ find: /^(\.\.?\/(?:\.\.\/)*)src\/(.*)$/, replacement: '$1solution/$2' }] : []),
    ],
  },
  test: {
    include: ['[0-9][0-9]-*/test/**/*.test.ts', 'kit/**/*.test.ts'],
    environment: 'node',
    testTimeout: 15_000,
  },
});
