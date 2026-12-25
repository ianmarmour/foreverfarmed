// Serves `public/` on this computer, to try the site: `npm run serve` or `npm run serve -- <port>`.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { ROOT } from './folders.ts';

const PUBLIC = path.join(ROOT, 'public');
const DEFAULT_PORT = 8080;
const TYPES: ReadonlyMap<string, string> = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript'],
  ['.css', 'text/css'],
  ['.json', 'application/json'],
  ['.webp', 'image/webp'],
]);

/** Finds the file of an address, or null when there is none. An address can't lead out of the folder. */
const findFile = (address: string): string | null => {
  const { pathname } = new URL(address, 'http://localhost');
  const file = path.join(PUBLIC, path.normalize(decodeURIComponent(pathname.endsWith('/') ? `${pathname}index.html` : pathname)));
  return file.startsWith(PUBLIC + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile() ? file : null;
};

const server = http.createServer((request, response) => {
  const file = findFile(request.url ?? '/');
  if (!file) {
    response.writeHead(404).end('There is no such file.');
    return;
  }
  response.writeHead(200, { 'Content-Type': TYPES.get(path.extname(file)) ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(response);
});

const port = Number(process.argv[2] ?? DEFAULT_PORT);
server.listen(port, () => console.log(`http://localhost:${port}/`));
