// Servidor mínimo para previsualizar docs/ en local: node site/serve.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs');
const tipos = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
const puerto = Number(process.env.PORT) || 4173;
http
  .createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(raiz, path.normalize(p));
    if (!f.startsWith(raiz) || !fs.existsSync(f)) {
      res.writeHead(404);
      return res.end('No encontrado');
    }
    res.writeHead(200, { 'content-type': tipos[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  })
  .listen(puerto, () => console.log(`Vista previa en http://localhost:${puerto}`));
