#!/usr/bin/env node
/**
 * Dev/test static server for the sudoku.coach mirror, reproducing the DSH
 * Host route contract used by the sudoku-live plugin (mount /sudoku-live/play).
 * Not used at runtime inside DSH; see dsh/plugins/sudoku-live/index.js.
 */
import http from 'node:http'
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('../dsh/plugins/sudoku-live/public/sudoku-coach/', import.meta.url)))
const bridge = resolve(fileURLToPath(new URL('../dsh/plugins/sudoku-live/public/bridge.js', import.meta.url)))
const port = Number(process.env.PORT || 8765)
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.ttf': 'font/ttf', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.txt': 'text/plain; charset=utf-8',
}
const states = new Map()
const clients = new Set()

/** Serve captured public API fixtures under /sudoku-live/play/{beapi,transClient,lessonDefinitions,achievements}/... */
function serveApi(req, res, url) {
  const rel = url.pathname.slice('/sudoku-live/play/'.length)
  const file = resolve(join(root, 'api', normalize(rel)))
  const apiRoot = resolve(join(root, 'api')) + sep
  if (file.startsWith(apiRoot) && existsSync(file) && statSync(file).isFile()) {
    const body = readFileSync(file)
    const type = rel === 'beapi/get-version' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8'
    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(body)
    return
  }
  // unknown public API calls (comments, achievements, saves…) get harmless empty JSON
  const isComments = /comment-get-all/.test(rel)
  const isList = /get-sudoku-of-the-day|get-puzzles/.test(rel)
  res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    .end(isComments ? '{"comments":[],"count":0,"total":0}' : isList ? '[]' : '{}')
}

function injectBridge(html) {
  return html.replace('</body>', '<script src="/sudoku-live/bridge.js" defer></script></body>')
}
function serveStatic(req, res) {
  const url = new URL(req.url ?? '/', 'http://localhost')
  if (!url.pathname.startsWith('/sudoku-live/play/')) return res.writeHead(404).end('not found')
  let rel = decodeURIComponent(url.pathname.slice('/sudoku-live/play/'.length) || 'index.html')
  if (rel === '' || rel.endsWith('/')) rel += 'index.html'
  const file = resolve(join(root, normalize(rel)))
  if (!file.startsWith(root + sep) && file !== root) return res.writeHead(404).end('not found')
  if (!existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end('not found')
  const type = MIME[extname(file).toLowerCase()] ?? 'application/octet-stream'
  if (type.startsWith('text/html')) {
    const html = injectBridge(readFileSync(file, 'utf8'))
    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(html)
    return
  }
  res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' })
  createReadStream(file).pipe(res)
}
function readBody(req) {
  return new Promise((resolveBody, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (c) => { size += c.length; if (size > 2_000_000) { reject(new Error('too large')); req.destroy() } else chunks.push(c) })
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  try {
    if (url.pathname === '/zh-cn/s/MaEw' || url.pathname === '/zh-cn/s/MaEw/') {
      const html = injectBridge(readFileSync(join(root, 'index.html'), 'utf8'))
      return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(html)
    }
    if (url.pathname === '/sudoku-live/play' || url.pathname.startsWith('/sudoku-live/play/')) {
      if (/^\/sudoku-live\/play\/(beapi|transClient|lessonDefinitions|achievements)\//.test(url.pathname)) return serveApi(req, res, url)
      return serveStatic(req, res)
    }
    if (url.pathname === '/sudoku-live/bridge.js') {
      if (!existsSync(bridge)) return res.writeHead(404).end('no bridge')
      return res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }).end(readFileSync(bridge))
    }
    if (url.pathname === '/test-parent') {
      const html = `<!doctype html><meta charset="utf-8"><title>parent</title><body style="margin:0"><iframe id="f" src="/sudoku-live/play/" style="width:1100px;height:800px;border:0"></iframe><script>
window.__posts = 0;
window.addEventListener('message', (ev) => {
  if (ev.origin !== location.origin || ev.data?.source !== 'sudoku-live' || ev.data?.kind !== 'state') return;
  window.__posts++;
  fetch('/sudoku-live/state', { method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify({ sessionId:'test', clientId:'test-parent', at: ev.data.at, state: ev.data.state }) }).catch(()=>{});
});
</script></body>`
      return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(html)
    }
    if (url.pathname === '/sudoku-live/state' && req.method === 'POST') {
      const body = JSON.parse(await readBody(req))
      states.set(body.sessionId ?? 'test', body)
      return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true }))
    }
    if (url.pathname === '/sudoku-live/debug-state') {
      return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(Object.fromEntries(states)))
    }
    if (url.pathname === '/sudoku-live/panel') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' })
      res.write('event: hello\ndata: {}\n\n')
      clients.add(res)
      req.on('close', () => clients.delete(res))
      return
    }
    if (url.pathname === '/sudoku-live/open') {
      for (const c of clients) c.write('event: open-tab\ndata: {"session":"test"}\n\n')
      return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ clients: clients.size }))
    }
    res.writeHead(404, { 'content-type': 'text/plain' }).end('not found')
  } catch (error) {
    res.writeHead(500, { 'content-type': 'text/plain' }).end(String(error && error.message ? error.message : error))
  }
})
server.listen(port, '127.0.0.1', () => console.log('mirror test server: http://127.0.0.1:' + port + '/sudoku-live/play/'))
