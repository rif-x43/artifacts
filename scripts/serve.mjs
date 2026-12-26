// Local preview: npm run serve, or npm run demo for the sample artifacts used in tests.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { build } from './build.mjs';

const demo = process.argv.includes('--demo');
const port = Number(process.env.PORT) || 4173;
const out = path.resolve(demo ? '_demo' : '_site');
build(demo ? { artifactsDir: path.resolve('tests/fixtures/artifacts'), out } : { out });

const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', webmanifest: 'application/manifest+json', woff2: 'font/woff2', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', txt: 'text/plain' };

http.createServer((req, res) => {
  // Same /artifacts/ prefix as GitHub Pages, so a wrong absolute path fails here too.
  const url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  if (!url.startsWith('/artifacts/')) return res.writeHead(302, { location: '/artifacts/' }).end();
  let file = path.join(out, url.slice('/artifacts/'.length));
  if (file !== out && !file.startsWith(out + path.sep)) return res.writeHead(403).end();
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
    if (!url.endsWith('/')) return res.writeHead(301, { location: `${url}/` }).end();
    file = path.join(file, 'index.html');
  }
  if (!fs.existsSync(file)) return res.writeHead(404).end('Not found');
  res.writeHead(200, { 'content-type': TYPES[path.extname(file).slice(1)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}/artifacts/`));
