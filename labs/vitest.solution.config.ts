// Igual que vitest.config.ts, pero apuntando las pruebas a la carpeta solution/ de cada lab.
process.env.SOLUTION = '1';
const { default: config } = await import('./vitest.config');
export default config;
