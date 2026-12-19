/**
 * sudoku-live — Host half.
 *
 * Serves the local sudoku.coach mirror under DSH's own origin and receives the
 * live board snapshots that the right-sidebar iframe posts through the Client
 * half. Exposes one read-only Agent tool (`sudoku_live`) so the model can read
 * the user's current marks for this session without asking them to copy the
 * board. No solver, no move injection, no writes to the game page.
 */
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const inject = ['tools', 'webServer']

const HERE = dirname(fileURLToPath(import.meta.url))
const SITE = join(HERE, 'public', 'sudoku-coach')
const BRIDGE_FILE = join(HERE, 'public', 'bridge.js')
const PREFIX = '/sudoku-live'
const SITE_PREFIX = PREFIX + '/play/'
const PAGE_URL = SITE_PREFIX
const ALIAS_PATHS = new Set(['/zh-cn/s/MaEw', '/zh-cn/s/MaEw/'])
const BRIDGE_TAG = '<script src="' + PREFIX + '/bridge.js" defer></script>'
const STATE_DIR = join(homedir(), '.dsh', 'state', 'sudoku-live')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.txt': 'text/plain; charset=utf-8',
}

const GUIDE = `## Sudoku live board (right sidebar, sudoku-live)

The user plays MaEw《Double-Stuffed Crust #1》 in the DSH right sidebar tab "数独 · MaEw" (a local, offline mirror of the sudoku.coach play page). Their current marks are synchronized to this session.

- When the user asks about the current Sudoku board — where they are stuck, what to do next, or to check their work — call \`sudoku_live({"action":"state"})\` first. Never ask them to copy or paste the board state.
- Card tags vs live state: messages may contain interactive-card tags like \`@MaEw#1a2b3c4d:record|analyze|hint\` (inserted by a \`sudoku-board\` card's 记录/分析/提示 buttons). Those belong to the \`sudoku-board\` snapshot store: resolve them with the \`sudoku_board\` tool or \`~/.dsh/state/sudoku-board/snapshots/<stateId>.json\`, and never use \`sudoku_live\` to override a card snapshot. \`sudoku_live\` describes only the right-sidebar mirror; call it when the user is playing there and no card tag/snapshot is involved. If both exist and differ, say which snapshot you reasoned from.
- The state is their current work only: 81 values (0 = empty), candidates, colour marks, user lines. The puzzle rules, region layout and your normal hint workflow live in this workspace (see \`.agents/skills/sudoku-coach/\` and the solver). Derive hints logically from the current marks; do not read out the stored solution unless the user explicitly asks for the answer.
- \`sudoku_live\` is read-only; it never places digits or edits their board. If it reports no state yet, ask the user to open the right sidebar tab "数独 · MaEw" (the tab's guide entry opens it), or call \`sudoku_live({"action":"open"})\` first.
- The board is the user's own work-in-progress: distinguish confirmed digits from tentative candidates/colours when commenting.`

function sendJson(res, status, value) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(value))
}

function sameOrigin(req) {
  const headers = req.headers || {}
  const origin = headers.origin
  if (origin) {
    try { return new URL(origin).host === headers.host } catch { return false }
  }
  // Same-origin fetch/EventSource also carries Sec-Fetch-Site; use it when Origin is absent.
  const site = headers['sec-fetch-site']
  if (site) return site === 'same-origin' || site === 'same-site'
  return true // non-browser clients (e.g. local tooling) without fetch metadata
}

const FRESH_MS = 12000

function readBody(req) {
  return new Promise((resolveBody, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > 1_500_000) { reject(new Error('body too large')); req.destroy(); return }
      chunks.push(chunk)
    })
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function injectBridge(html) {
  if (html.includes(BRIDGE_TAG)) return html
  if (html.includes('</body>')) return html.replace('</body>', BRIDGE_TAG + '</body>')
  return html + BRIDGE_TAG
}

function safePath(base, relative) {
  let decoded
  try { decoded = decodeURIComponent(relative) } catch { return null }
  const target = resolve(join(base, normalize(decoded)))
  if (target !== base && !target.startsWith(base + sep)) return null
  return target
}

function serveHtmlIndex(res) {
  try {
    const body = injectBridge(readFileSync(join(SITE, 'index.html'), 'utf8'))
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(body)
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('mirror index.html missing')
  }
}

function serveSiteFile(res, relative) {
  const file = safePath(SITE, relative)
  if (file === null) { res.writeHead(403).end('forbidden'); return }
  if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end('not found'); return }
  const type = MIME[extname(file).toLowerCase()] ?? 'application/octet-stream'
  if (type.startsWith('text/html')) { serveHtmlIndex(res); return }
  res.writeHead(200, { 'content-type': type, 'cache-control': 'public, max-age=3600' })
  createReadStream(file).pipe(res)
}

function serveApi(res, relative) {
  const apiRoot = resolve(join(SITE, 'api')) + sep
  const file = safePath(join(SITE, 'api'), relative)
  if (file !== null && file.startsWith(apiRoot) && existsSync(file) && statSync(file).isFile()) {
    const isVersion = relative === 'beapi/get-version'
    const type = isVersion ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8'
    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(readFileSync(file))
    return
  }
  // Empty fallbacks for non-essential public endpoints used by the shell.
  let body = '{}'
  if (/^beapi\/get-sudoku-of-the-day\//.test(relative) || /^beapi\/get-puzzles\//.test(relative)) body = '[]'
  else if (/^beapi\/comment-get-all$/.test(relative)) body = '{"comments":[],"count":0,"total":0}'
  res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(body)
}

function serveBridge(res) {
  try {
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' })
      .end(readFileSync(BRIDGE_FILE))
  } catch {
    res.writeHead(404).end('bridge.js missing')
  }
}

function serveSse(req, res, panels) {
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-store',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  })
  res.write('retry: 3000\n\n')
  panels.add(res)
  const keep = setInterval(() => { try { res.write(': keep-alive\n\n') } catch { /* closed */ } }, 15000)
  const drop = () => { clearInterval(keep); panels.delete(res) }
  req.on('close', drop)
  res.on('error', drop)
}

function writeEvent(res, event, data) {
  try { res.write('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n') } catch { /* closed */ }
}

function cleanState(raw) {
  if (!raw || typeof raw !== 'object') return null
  if (typeof raw.values !== 'string' || !/^[0-9]{81}$/.test(raw.values)) return null
  const candidates = {}
  if (raw.candidates && typeof raw.candidates === 'object') {
    for (const [cell, digits] of Object.entries(raw.candidates)) {
      if (!/^r[1-9]c[1-9]$/.test(cell) || !Array.isArray(digits)) continue
      const ds = [...new Set(digits.filter((d) => Number.isInteger(d) && d >= 1 && d <= 9))].sort((a, b) => a - b)
      if (ds.length) candidates[cell] = ds
    }
  }
  const colors = {}
  if (raw.colors && typeof raw.colors === 'object') {
    for (const [cell, list] of Object.entries(raw.colors)) {
      if (!/^r[1-9]c[1-9]$/.test(cell) || !Array.isArray(list)) continue
      const names = list.map(String).slice(0, 16)
      if (names.length) colors[cell] = names
    }
  }
  const lines = Array.isArray(raw.lines) ? raw.lines.filter((x) => typeof x === 'string').slice(0, 300) : []
  const lineColors = {}
  if (raw.lineColors && typeof raw.lineColors === 'object') {
    for (const [key, value] of Object.entries(raw.lineColors)) {
      if (typeof value === 'string') lineColors[key] = value.slice(0, 40)
    }
  }
  return { values: raw.values, candidates, colors, lines, lineColors, puzzle: 'MaEw' }
}

function formatState(record, stale) {
  const st = record.state
  const ageMs = Math.max(0, Date.now() - record.at)
  const grid = st.values.match(/.{9}/g).join('/')
  return JSON.stringify({
    source: 'sudoku-live right sidebar (local offline mirror)',
    puzzle: 'MaEw',
    syncedAt: new Date(record.at).toISOString(),
    ageMs,
    live: !stale,
    note: stale
      ? 'STALE: the last synced snapshot is ' + Math.round(ageMs / 1000) + 's old and the sidebar was not reporting live. The tool tried to open the 数独 · MaEw tab; verify the board still matches the user\'s screen or ask them to open the tab and retry before advising.'
      : 'User current marks only; values: 81 chars, 0 = empty; no solution included.',
    grid,
    values: st.values,
    candidates: st.candidates,
    colors: st.colors,
    lines: st.lines,
    lineColors: st.lineColors,
  }, null, 2)
}

export function apply(ctx) {
  /** @type {Set<import('node:http').ServerResponse>} */
  const panels = new Set()
  /** @type {Map<string, {state: ReturnType<typeof cleanState>, at: number, clientId: string}>} */
  const states = new Map()

  // Resume previously synced boards after a Host reload (per-session files plus
  // latest.json, which is also the plain-file fallback documented for agents).
  try {
    for (const name of readdirSync(STATE_DIR)) {
      if (name === 'latest.json' || !name.endsWith('.json')) continue
      try {
        const saved = JSON.parse(readFileSync(join(STATE_DIR, name), 'utf8'))
        const state = cleanState(saved && saved.state)
        if (state !== null && typeof saved.sessionId === 'string' && saved.sessionId !== '') {
          states.set(saved.sessionId, { state, at: Number(saved.at) || Date.now(), clientId: '', restored: true })
        }
      } catch { /* skip unreadable file */ }
    }
  } catch { /* no state dir yet */ }

  const persistState = (sessionId, record) => {
    try {
      mkdirSync(STATE_DIR, { recursive: true })
      const payload = JSON.stringify({ sessionId, at: record.at, state: record.state }, null, 1)
      writeFileSync(join(STATE_DIR, 'latest.json'), payload)
      writeFileSync(join(STATE_DIR, sessionId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 100) + '.json'), payload)
    } catch { /* persistence is best-effort */ }
  }

  const broadcastOpenTab = (session) => {
    for (const panel of panels) writeEvent(panel, 'open-tab', { session })
  }

  // A snapshot is "live" only when a mounted sidebar has reported recently
  // (the Client re-posts unchanged state every ~2.6s while the tab is open).
  // A restored/latest snapshot from disk is never live by itself.
  const isFresh = (record) => record && record.restored !== true && Date.now() - record.at <= FRESH_MS

  const waitForState = (session, timeoutMs, freshOnly) => new Promise((resolveWait) => {
    if (!session) { resolveWait(null); return }
    const existing = states.get(session)
    if (existing && (!freshOnly || isFresh(existing))) { resolveWait(existing); return }
    const started = Date.now()
    const check = () => {
      const found = states.get(session)
      return found && (!freshOnly || isFresh(found)) ? found : null
    }
    const timer = setInterval(() => {
      const found = check()
      if (found || Date.now() - started >= timeoutMs) {
        clearInterval(timer)
        resolveWait(found || null)
      }
    }, 120)
    setTimeout(() => { clearInterval(timer); resolveWait(check() || null) }, timeoutMs + 80)
  })

  /* ---- HTTP routes under /sudoku-live ---------------------------------- */

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: PREFIX,
    handler: async (req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost')
      const pathname = url.pathname

      if (pathname === PREFIX + '/bridge.js') { serveBridge(res); return }
      if (pathname === PREFIX + '/panel') {
        if (!sameOrigin(req)) { res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('cross-origin'); return }
        serveSse(req, res, panels)
        return
      }
      if (pathname === PREFIX + '/state' && req.method === 'POST') {
        if (!sameOrigin(req)) { sendJson(res, 403, { ok: false, error: 'cross-origin' }); return }
        try {
          const body = JSON.parse(await readBody(req) || '{}')
          const sessionId = typeof body.sessionId === 'string' ? body.sessionId.slice(0, 120) : ''
          if (sessionId === '') { sendJson(res, 400, { ok: false, error: 'missing sessionId' }); return }
          const state = cleanState(body.state)
          if (state === null) { sendJson(res, 400, { ok: false, error: 'invalid state' }); return }
          const record = {
            state,
            at: Date.now(),
            clientId: typeof body.clientId === 'string' ? body.clientId.slice(0, 64) : '',
            restored: false,
          }
          states.set(sessionId, record)
          persistState(sessionId, record)
          while (states.size > 32) states.delete(states.keys().next().value)
          sendJson(res, 200, { ok: true })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: String(error && error.message ? error.message : error) })
        }
        return
      }
      if (pathname === PREFIX + '/health' && req.method === 'GET') {
        sendJson(res, 200, {
          ok: true,
          panels: panels.size,
          sessions: [...states.entries()].map(([session, record]) => ({
            session,
            ageMs: Date.now() - record.at,
            live: isFresh(record),
            restored: record.restored === true,
          })),
          page: PAGE_URL,
        })
        return
      }

      if (pathname === PREFIX + '/play' || pathname === PREFIX + '/play/') { serveHtmlIndex(res); return }
      if (pathname.startsWith(SITE_PREFIX)) {
        const rest = pathname.slice(SITE_PREFIX.length)
        if (/^(beapi|transClient|lessonDefinitions|achievements)\//.test(rest)) { serveApi(res, rest); return }
        serveSiteFile(res, rest === '' ? 'index.html' : rest)
        return
      }
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('not found')
    },
  }), 'sudoku-live: mirror + bridge routes')

  // The app's history.replaceState turns the iframe URL into /zh-cn/s/MaEw.
  // Serve the same injected mirror for that path so a refresh still works.
  for (const alias of ALIAS_PATHS) {
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact',
      path: alias,
      handler: (_req, res) => serveHtmlIndex(res),
    }), 'sudoku-live: page alias ' + alias)
  }

  ctx.effect(() => () => {
    for (const panel of [...panels]) { try { panel.end() } catch { /* closed */ } }
    panels.clear()
  }, 'sudoku-live: sockets')

  /* ---- agent-facing prompt + read-only tool ---------------------------- */

  ctx.inject(['systemPrompt'], (scope) => {
    scope.effect(() => scope.systemPrompt.section({
      name: 'sudoku-live:guide',
      order: 2450,
      text: () => GUIDE,
    }), 'sudoku-live: prompt guide')
  })

  ctx.tools.register({
    name: 'sudoku_live',
    description: 'Read the user\'s current Sudoku board from the DSH right sidebar ("数独 · MaEw" tab: a local offline sudoku.coach mirror for puzzle MaEw). '
      + 'Read-only: returns the current marks (81-char values with 0=empty, candidates, colour marks, user lines) synced live from the sidebar; never edits the board. '
      + 'Call this first whenever the user asks about their current Sudoku board or gets stuck, instead of asking them to copy state. '
      + 'Actions: state (default; latest board for this session; briefly waits/opens the tab if needed), open (bring up the right-sidebar tab), status (panel/session diagnostics).',
    parameters: {
      action: { type: 'string', description: 'state (default) | open | status' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args, exec) {
      const action = String((args && args.action) || 'state')
      const session = exec && exec.agent && exec.agent.session ? exec.agent.session.id : undefined
      try {
        if (action === 'status') {
          return JSON.stringify({
            ok: true,
            panels: panels.size,
            sessions: [...states.entries()].map(([key, record]) => ({
            session: key,
            ageMs: Date.now() - record.at,
            live: isFresh(record),
            restored: record.restored === true,
          })),
          })
        }
        if (action === 'open') {
          if (panels.size === 0) return 'sudoku_live: 当前没有已连接的 DSH 页面（panels=0）；请刷新页面后再试。'
          broadcastOpenTab(session)
          return JSON.stringify({ ok: true, opened: true, panels: panels.size, session: session ?? null })
        }
        if (action !== 'state') return 'sudoku_live: unknown action "' + action + '" (use state | open | status)'
        let record = session ? states.get(session) : undefined
        let stale = false
        if (!isFresh(record)) {
          broadcastOpenTab(session)
          const fresh = await waitForState(session, 4000, true)
          if (fresh) {
            record = fresh
            stale = false
          } else if (record) {
            stale = true
          }
        }
        if (record) return formatState(record, stale)
        return 'sudoku_live: 当前会话还没有收到盘面状态。请让用户在右侧栏展开并打开「数独 · MaEw」标签；该标签会每 0.7 秒自动同步当前盘面（打开约 2–4 秒后就会有状态）。若标签已打开，请稍等一秒再调用。'
      } catch (error) {
        return 'sudoku_live error: ' + (error && error.message ? error.message : String(error))
      }
    },
  })
}
