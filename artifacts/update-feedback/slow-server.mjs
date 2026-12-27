// Static server for 续七 evidence: serves a built dist and delays ONLY update-reload requests
// (URL carries ?v=...): the document by --docDelay ms and app.js by --appDelay ms. Normal loads
// (no v=) are immediate, so the initial page opens fast and the click→reload can be observed
// with deterministic timings (mirrors GitHub Pages cold app.js?v=<new> which took 5–7s live).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const dir = opt('--dir', '/tmp/sudoku-board-dsh/web/dist');
const port = Number(opt('--port', 8811));
const docDelay = Number(opt('--docDelay', 7000));
const appDelay = Number(opt('--appDelay', 3000));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
http.createServer((req, res) => {
  try {
    const u = new URL(req.url, 'http://x');
    const hasV = u.searchParams.has('v');
    let rel = decodeURIComponent(u.pathname);
    if (rel === '/' || rel === '') rel = '/index.html';
    let file = path.join(dir, rel);
    if (!file.startsWith(dir)) { res.writeHead(403); res.end('no'); return; }
    let delay = 0;
    if (hasV) {
      if (rel === '/index.html') delay = docDelay;
      else if (rel === '/app.js') delay = appDelay;
    }
    if (delay) { console.log(`[slow ${port}] +${delay}ms ${req.url.slice(0, 80)}`); }
    setTimeout(() => {
      fs.readFile(file, (err, buf) => {
        if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('not found'); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        res.end(buf);
      });
    }, delay);
  } catch (e) { res.writeHead(500); res.end(String(e)); }
}).listen(port, '127.0.0.1', () => console.log(`slow-server ${port} dir=${dir} docDelay=${docDelay} appDelay=${appDelay}`));
