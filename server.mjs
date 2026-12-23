import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const PORT = Number(process.env.PORT || 8080);
const ROOT = join(process.cwd(), 'dist');
const mime = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

createServer(async (req, res) => {
  try {
    if (req.url === '/api/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end('{"ok":true}');
    }
    let path = normalize(decodeURIComponent((req.url || '/').split('?')[0])).replace(/^(\.\.(\/|\\|$))+/, '');
    if (path === '/' || !extname(path)) path = '/index.html';
    let file = join(ROOT, path);
    try {
      await stat(file);
    } catch {
      file = join(ROOT, 'index.html');
    }
    res.writeHead(200, { 'content-type': mime[extname(file)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch (error) {
    res.writeHead(503, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: error.message }));
  }
}).listen(PORT, '0.0.0.0', () => console.log(`BetAgree on ${PORT}`));
