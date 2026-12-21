// Minimal static file server for tests and local previews: `npm run serve` (port 8080).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.apk': 'application/vnd.android.package-archive', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.mp4': 'video/mp4',
};

export function startServer(port = 0) {
  const server = createServer(async (req, res) => {
    try {
      let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      // Mirror Vercel's cleanUrls: /about serves about.html, and /about.html forwards to /about.
      if (/^\/[a-z0-9-]+\.html$/.test(path) && path !== '/404.html') {
        res.writeHead(308, { location: path.replace(/(index)?\.html$/, '') + new URL(req.url, 'http://x').search });
        return res.end();
      }
      if (path.endsWith('/')) path += 'index.html';
      else if (!extname(path)) path += '.html';
      const file = normalize(join(ROOT, path));
      if (!file.startsWith(ROOT) || /[\\/](node_modules|\.git)[\\/]/.test(file)) throw new Error('forbidden');
      if (!(await stat(file)).isFile()) throw new Error('not a file');
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
      res.end(await readFile(file));
    } catch {
      // Like Vercel and GitHub Pages: unknown paths get the custom 404 page.
      res.writeHead(404, { 'content-type': TYPES['.html'] });
      res.end(await readFile(join(ROOT, '404.html')));
    }
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok({ server, url: `http://127.0.0.1:${server.address().port}` })));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await startServer(Number(process.env.PORT) || 8080);
  console.log(`Serving ${ROOT} at ${url}`);
}
