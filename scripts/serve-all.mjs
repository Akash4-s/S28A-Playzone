#!/usr/bin/env node
/** One-server preview of the whole PlayZone: hub at /, Flight Simulator at /flight/, Flight API proxied from /api/v1/flight → FLIGHT_API (default http://localhost:3051).
 *  Build first: see DEPLOY notes in the chat/README. Usage: node scripts/serve-all.mjs [port]  (default 8080) */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const PORT = +(process.argv[2] || process.env.PORT || 8080);
const API = new URL(process.env.FLIGHT_API || 'http://localhost:3051');
const apps = [{ prefix: '/flight/', dir: path.join(root, 'games/flight-simulator/frontend/dist') }, { prefix: '/', dir: path.join(root, 'admin/dist') }];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.txt': 'text/plain', '.woff2': 'font/woff2' };
const send = (res, file) => { const ext = path.extname(file); res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600' }); fs.createReadStream(file).pipe(res); };
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x'); const p = decodeURIComponent(url.pathname);
  if (p.startsWith('/api/')) { const up = http.request({ host: API.hostname, port: API.port, path: req.url, method: req.method, headers: { ...req.headers, host: API.host } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); }); up.on('error', () => { res.writeHead(502); res.end('API unavailable'); }); req.pipe(up); return; }
  if (p === '/flight') { res.writeHead(301, { Location: '/flight/' }); res.end(); return; }
  const app = apps.find((a) => p.startsWith(a.prefix)); const rel = p.slice(app.prefix.length); const file = path.join(app.dir, rel);
  if (!file.startsWith(app.dir)) { res.writeHead(403); res.end(); return; }
  if (fs.existsSync(file) && fs.statSync(file).isFile()) return send(res, file);
  if (path.extname(rel)) { res.writeHead(404); res.end('Not found'); return; }
  send(res, path.join(app.dir, 'index.html')); // SPA fallback
}).listen(PORT, '0.0.0.0', () => console.log(`PlayZone on http://localhost:${PORT}  (hub /, flight /flight/)`));
