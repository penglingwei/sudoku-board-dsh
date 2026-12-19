/**
 * sudoku-board — Host half.
 *
 * The card is rendered and edited on the Client from the JSON inside the
 * `sudoku-board` Markdown fence. The Host half receives the edited board
 * snapshots posted when the user clicks one of the card's tag buttons
 * (记录 / 分析 / 提示) and stores them for the agent under
 * `~/.dsh/state/sudoku-board/`:
 *
 *   snapshots/<stateId>.json   one snapshot per edited board (stateId is the
 *                              content hash shown in the tag)
 *   latest.json                the most recent snapshot
 *   history.jsonl              append-only log of tag clicks
 *
 * It also registers the read-only `sudoku_board` tool and a system-prompt
 * guide so a tag like `@MaEw#1a2b3c4d:analyze` resolves to the right board.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const inject = ['tools', 'webServer']

const PREFIX = '/sudoku-board'
const PLUGIN_DIR = dirname(fileURLToPath(import.meta.url))
const STATE_DIR = process.env.SUDOKU_BOARD_STATE_DIR || join(homedir(), '.dsh', 'state', 'sudoku-board')
const SNAPSHOT_DIR = join(STATE_DIR, 'snapshots')
const LATEST_FILE = join(STATE_DIR, 'latest.json')
const HISTORY_FILE = join(STATE_DIR, 'history.jsonl')
const CURRENT_CARD_FILE = join(STATE_DIR, 'current-card.json')
const SIDEBAR_FILE = join(STATE_DIR, 'sidebar.json')
const SEED_CARD_FILE = join(PLUGIN_DIR, 'seed', 'current-board.json')
const PURPOSES = ['record', 'analyze', 'hint']
const PURPOSE_LABEL = { record: '记录', analyze: '分析', hint: '提示' }
const MAX_BODY = 1_000_000

const GUIDE = `## Sudoku board card editor (sudoku-board)

\`sudoku-board\` cards in chat are editable. The user can focus/hover a card to reveal a compact toolbar (options row above function tabs; default tool is 候选; 9 colours; fill digits, toggle candidates, paint cell colours, toggle borders), then click one of three tag buttons: 记录 / 分析 / 提示. Clicking saves the **edited** board as a snapshot on the Host and inserts a tag \`@<id>#<stateId>:<purpose>\` into the composer (\`purpose\` = \`record\` | \`analyze\` | \`hint\`). The \`stateId\` is a hash of the edited marks and the displayed tag updates as the user edits.

## Right sidebar "数独 · MaEw" (same interactive editor)

The right-sidebar tab is now the **same interactive \`sudoku-board\` editor** — NOT the old sudoku.coach website mirror and no \`sudoku_live\` tool. It starts from the Host's current card (\`GET /sudoku-board/current-card\`: \`~/.dsh/state/sudoku-board/current-card.json\`, else newest snapshot converted, else plugin seed) and auto-syncs its live marks to \`~/.dsh/state/sudoku-board/sidebar.json\` (per-session \`sidebar-<sessionId>.json\`; heartbeat while open). Its 记录/分析/提示 buttons save snapshots and insert the same tags into the composer.

- **No card tag in the user's message, but they ask about their current board / where they are stuck / what to do next**: call \`sudoku_board({"action":"sidebar"})\` first (files fallback: \`sidebar.json\`, \`sidebar-<sessionId>.json\`). It returns the live \`state\` (\`values\`, \`valuesText\`, \`candidates\`, \`colors\`, \`fills\`, \`borders\`, \`summary\`, \`edited\`, \`originalTag\`, \`stateId\`). If no sidebar state exists yet, tell the user to open the right-sidebar tab "数独 · MaEw" (or edit a chat card). Say which state you reasoned from (sidebar live stateId). Do not ask the user to copy the board.
- The sidebar state is live/unconfirmed marks, not a tag snapshot; treat it as the user's current work. \`edited\` / \`originalTag\` show whether it differs from the base card.
- The sticky pinned board in chat is an **in-place editor view** of the **latest** chat card: tapping a cell opens the same toolbar inside the overlay, edits update that card's marks/tag (same state and snapshots), and the overlay's 记录/分析/提示 buttons save/insert tags without scrolling back; it is not a separate state. Only the latest card pins.

## When a user message contains a card tag

- The snapshot is the source of truth — **not** the original card fence and **not** the right-sidebar live state. Read it with \`sudoku_board({"action":"latest"})\` or \`sudoku_board({"action":"snapshot","id":"<stateId>"})\`; the same JSON is on disk at \`~/.dsh/state/sudoku-board/snapshots/<stateId>.json\`, latest at \`~/.dsh/state/sudoku-board/latest.json\`, history at \`~/.dsh/state/sudoku-board/history.jsonl\`. It contains \`values\`, \`valuesText\`, \`candidates\`, \`colors\`, \`borders\`, \`clues\`, \`summary\`, \`edited\`, \`originalTag\`, etc. If the snapshot for the tag's \`stateId\` is missing, tell the user the snapshot wasn't received and ask them to click a tag button again; do not quietly reason from the unedited card.
- \`:record\` (记录): purely a history record. The Host has already appended it to \`history.jsonl\`; optionally update the workspace current-board files if it maintains them (e.g. \`.browser/user-state.json\`, \`.browser/current-board.json\`). Acknowledge the id, stateId/summary and what changed; do not start analyzing or hinting unless asked.
- \`:analyze\` (分析): check the user's marks for logical validity / invalid deductions. Check digit duplicates in rows, columns and regions; digits contradicting the 40 outer clue sums (including second-layer clues when fully determined); candidates that include an already-placed peer digit (stale/impossible) or other impossible candidates; borders that are not canonical region boundaries; colour groups crossing regions. If the user states a deduction, check each step against the snapshot. Report what is valid and what is not; do not reveal the puzzle's solution or unfilled digits.
- \`:hint\` (提示): derive the next logical step from the snapshot's current marks, using the workspace rules/solver (the \`sudoku-coach\` skill and solver files). Give a short hint or one next deduction; do not read out the stored solution. Say which tag/stateId you reasoned from.`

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
  const site = headers['sec-fetch-site']
  if (site) return site === 'same-origin' || site === 'same-site'
  return true
}

function readBody(req) {
  return new Promise((resolveBody, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) { reject(new Error('body too large')); req.destroy(); return }
      chunks.push(chunk)
    })
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function ensureDir(dir) {
  try { mkdirSync(dir, { recursive: true }); return true } catch { return false }
}

function normalizeStateId(raw) {
  const text = String(raw || '').trim()
  const m = /#([0-9a-f]{8})(?::(record|analyze|hint))?$/.exec(text)
  if (m) return m[1]
  if (/^[0-9a-f]{8}$/.test(text)) return text
  return ''
}

function readJson(file) {
  try {
    const value = JSON.parse(readFileSync(file, 'utf8'))
    return value && typeof value === 'object' ? value : null
  } catch {
    return null
  }
}

function listSnapshots() {
  try {
    return readdirSync(SNAPSHOT_DIR)
      .filter((name) => /^[0-9a-f]{8}\.json$/.test(name))
      .map((name) => name.slice(0, 8))
  } catch {
    return []
  }
}

function loadSnapshot(stateId) {
  return readJson(join(SNAPSHOT_DIR, stateId + '.json'))
}

function loadLatest() {
  const latest = readJson(LATEST_FILE)
  if (latest) return latest
  // latest.json missing: pick the most recently modified snapshot file.
  let best = null
  let bestTime = -1
  for (const id of listSnapshots()) {
    const record = loadSnapshot(id)
    if (!record) continue
    const time = Date.parse(record.receivedAt || record.savedAt || '') || 0
    if (time > bestTime) { best = record; bestTime = time }
  }
  return best
}

function loadHistory(limit) {
  let lines = []
  try { lines = readFileSync(HISTORY_FILE, 'utf8').split('\n').filter(Boolean) } catch { return [] }
  const out = []
  for (let i = lines.length - 1; i >= 0 && out.length < limit; i -= 1) {
    try { out.push(JSON.parse(lines[i])) } catch { /* skip broken line */ }
  }
  return out
}

function countMarks(snapshot) {
  const count = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? Object.keys(value).length : 0)
  return {
    filled: count(snapshot.values),
    candidateCells: count(snapshot.candidates),
    colorCells: count(snapshot.colors),
    borders: Array.isArray(snapshot.borders) ? snapshot.borders.length : 0,
  }
}

function safeSession(raw) {
  const text = String(raw || '').trim()
  if (text === '') return ''
  return text.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80)
}

function sidebarFileFor(session) {
  const safe = safeSession(session)
  return safe ? join(STATE_DIR, 'sidebar-' + safe + '.json') : ''
}

function cellKeyOfIndex(index) {
  return 'r' + String(Math.floor(index / 9) + 1) + 'c' + String((index % 9) + 1)
}

/** Convert a saved tag snapshot back into a card spec for the sidebar seed/fallback. */
function snapshotToCard(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return null
  const card = {
    id: typeof snapshot.puzzle === 'string' && snapshot.puzzle !== '' ? snapshot.puzzle : 'MaEw',
    title: typeof snapshot.title === 'string' && snapshot.title !== '' ? snapshot.title : 'MaEw · 当前盘面',
    subtitle: typeof snapshot.subtitle === 'string' ? snapshot.subtitle : '',
  }
  if (snapshot.values && typeof snapshot.values === 'object' && !Array.isArray(snapshot.values)) card.values = snapshot.values
  if (Array.isArray(snapshot.newCells) && snapshot.newCells.length > 0 && card.values) {
    const fresh = {}
    for (const cell of snapshot.newCells) {
      if (cell && card.values[cell] !== undefined) fresh[cell] = card.values[cell]
    }
    if (Object.keys(fresh).length > 0) card.new = fresh
  }
  if (snapshot.candidates && typeof snapshot.candidates === 'object' && !Array.isArray(snapshot.candidates)) card.candidates = snapshot.candidates
  if (typeof snapshot.fills === 'string' && snapshot.fills !== '') {
    const labels = snapshot.fills.replace(/[\/\n]/g, '')
    const colors = snapshot.colors && typeof snapshot.colors === 'object' ? snapshot.colors : {}
    const palette = {}
    for (let index = 0; index < Math.min(81, labels.length); index += 1) {
      const label = labels[index]
      if (!label || label === '.') continue
      const name = colors[cellKeyOfIndex(index)]
      if (!palette[label] && typeof name === 'string' && name !== '') palette[label] = name
    }
    card.fills = snapshot.fills
    if (Object.keys(palette).length > 0) card.palette = palette
  }
  if (Array.isArray(snapshot.borders) && snapshot.borders.length > 0) card.borders = snapshot.borders.join(' ')
  if (Array.isArray(snapshot.frames) && snapshot.frames.length > 0) {
    // Snapshot frames only keep their bounding box; restore the rectangle.
    const frames = []
    for (const frame of snapshot.frames) {
      if (!frame || !Array.isArray(frame.rows) || !Array.isArray(frame.cols)) continue
      const cells = []
      for (let r = Number(frame.rows[0]); r <= Number(frame.rows[1]); r += 1) {
        for (let c = Number(frame.cols[0]); c <= Number(frame.cols[1]); c += 1) cells.push('r' + String(r) + 'c' + String(c))
      }
      if (cells.length === 0) continue
      const entry = { cells: cells.join(','), color: frame.color || '#1055c2' }
      if (frame.inset !== undefined) entry.inset = frame.inset
      frames.push(entry)
    }
    if (frames.length > 0) card.frames = frames
  }
  if (snapshot.clues && typeof snapshot.clues === 'object') card.clues = snapshot.clues
  return card
}

/** Current base card for the right-sidebar editor: state file → newest snapshot → seed. */
function loadCurrentCard() {
  const stored = readJson(CURRENT_CARD_FILE)
  let card = null
  let source = ''
  let updatedAt = ''
  if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
    if (stored.card && typeof stored.card === 'object') {
      card = stored.card
      updatedAt = typeof stored.updatedAt === 'string' ? stored.updatedAt : ''
    } else {
      card = stored
    }
    source = 'state'
  }
  const latest = loadLatest()
  const latestAt = latest ? Date.parse(latest.receivedAt || latest.savedAt || '') || 0 : 0
  const cardAt = updatedAt ? Date.parse(updatedAt) || 0 : 0
  if (latest && (!card || latestAt > cardAt + 1000)) {
    const converted = snapshotToCard(latest)
    if (converted) { card = converted; source = 'snapshot'; updatedAt = latest.receivedAt || latest.savedAt || '' }
  }
  if (card) return { card, source, updatedAt }
  const seed = readJson(SEED_CARD_FILE)
  if (seed && typeof seed === 'object' && !Array.isArray(seed)) return { card: seed, source: 'seed', updatedAt: '' }
  return { card: { id: 'MaEw', title: 'MaEw · 当前盘面' }, source: 'empty', updatedAt: '' }
}

function validLiveState(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return 'missing state'
  if (!/^[0-9a-f]{8}$/.test(String(state.stateId || ''))) return 'state.stateId must be 8 hex chars'
  if (state.purpose !== 'live') return 'state.purpose must be "live"'
  if (!state.values || typeof state.values !== 'object' || Array.isArray(state.values)) return 'state.values missing'
  if (typeof state.valuesText !== 'string' || state.valuesText.length !== 81) return 'state.valuesText must be 81 chars'
  return ''
}

function loadSidebar(session) {
  const perSession = sidebarFileFor(session)
  if (perSession) {
    const found = readJson(perSession)
    if (found && found.state) return found
  }
  const latest = readJson(SIDEBAR_FILE)
  return latest && latest.state ? latest : null
}

function sidebarStatus() {
  const latest = readJson(SIDEBAR_FILE)
  if (!latest || !latest.state) return { present: false }
  const atMs = Date.parse(latest.at || '') || 0
  return {
    present: true,
    sessionId: typeof latest.sessionId === 'string' ? latest.sessionId : '',
    at: typeof latest.at === 'string' ? latest.at : '',
    ageMs: atMs ? Math.max(0, Date.now() - atMs) : null,
    stateId: String(latest.state.stateId || ''),
    summary: String(latest.state.summary || ''),
    edited: latest.state.edited === true,
  }
}

function saveSidebarState(body) {
  const sessionId = typeof (body && body.sessionId) === 'string' && body.sessionId !== '' ? body.sessionId.slice(0, 120) : 'sidebar'
  const state = body && body.state
  const invalid = validLiveState(state)
  if (invalid) return { status: 400, error: invalid }
  if (!ensureDir(STATE_DIR)) return { status: 500, error: 'cannot create state directory' }
  const now = new Date().toISOString()
  const record = { sessionId, at: now, state }
  const text = JSON.stringify(record, null, 2) + '\n'
  try {
    const perSession = sidebarFileFor(sessionId)
    if (perSession) writeFileSync(perSession, text)
    writeFileSync(SIDEBAR_FILE, text)
  } catch (error) {
    return { status: 500, error: 'cannot write sidebar state: ' + String(error && error.message ? error.message : error) }
  }
  return { status: 200, record }
}

function validSnapshot(raw, stateId, purpose) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'missing snapshot'
  if (String(raw.stateId || '') !== stateId) return 'snapshot.stateId does not match'
  if (!raw.puzzle || typeof raw.puzzle !== 'string') return 'snapshot.puzzle missing'
  const ref = '@' + raw.puzzle + '#' + stateId + ':' + purpose
  if (raw.ref !== ref) return 'snapshot.ref mismatch (expected ' + ref + ')'
  if (!raw.values || typeof raw.values !== 'object' || Array.isArray(raw.values)) return 'snapshot.values missing'
  return ''
}

function saveSnapshot(body) {
  const purpose = String((body && body.purpose) || '')
  if (PURPOSES.indexOf(purpose) === -1) return { status: 400, error: 'purpose must be record | analyze | hint' }
  const stateId = normalizeStateId(body && body.stateId)
  if (!stateId) return { status: 400, error: 'stateId must be 8 lowercase hex chars' }
  const snapshot = body && body.snapshot
  const invalid = validSnapshot(snapshot, stateId, purpose)
  if (invalid) return { status: 400, error: invalid }
  if (!ensureDir(SNAPSHOT_DIR)) return { status: 500, error: 'cannot create state directory' }

  const now = new Date().toISOString()
  const previous = loadSnapshot(stateId) || {}
  const purposes = Array.isArray(previous.purposes) ? previous.purposes.slice() : []
  if (purposes.indexOf(purpose) === -1) purposes.push(purpose)
  const record = Object.assign({}, snapshot, {
    purpose,
    purposes,
    receivedAt: now,
  })
  if (!record.savedAt) record.savedAt = now
  const text = JSON.stringify(record, null, 2) + '\n'
  try {
    writeFileSync(join(SNAPSHOT_DIR, stateId + '.json'), text)
    writeFileSync(LATEST_FILE, text)
    appendFileSync(HISTORY_FILE, JSON.stringify({
      at: now,
      stateId,
      purpose,
      ref: record.ref,
      tag: record.tag,
      puzzle: record.puzzle,
      summary: record.summary || '',
      edited: record.edited === true,
      ...countMarks(record),
    }) + '\n')
  } catch (error) {
    return { status: 500, error: 'cannot write snapshot: ' + String(error && error.message ? error.message : error) }
  }
  return { status: 200, record }
}

export function apply(ctx) {
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: PREFIX,
    handler: async (req, res) => {
      const url = new URL(req.url || '/', 'http://localhost')
      const pathname = url.pathname
      if (pathname === PREFIX + '/snapshot' && req.method === 'POST') {
        if (!sameOrigin(req)) { sendJson(res, 403, { ok: false, error: 'cross-origin' }); return }
        try {
          const body = JSON.parse(await readBody(req) || '{}')
          const result = saveSnapshot(body)
          if (result.error) { sendJson(res, result.status, { ok: false, error: result.error }); return }
          const record = result.record
          sendJson(res, 200, {
            ok: true,
            stateId: record.stateId,
            purpose: record.purpose,
            tag: record.tag,
            ref: record.ref,
            stored: true,
          })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: String(error && error.message ? error.message : error) })
        }
        return
      }
      if (pathname === PREFIX + '/current-card' && req.method === 'GET') {
        const current = loadCurrentCard()
        sendJson(res, 200, { ok: true, card: current.card, source: current.source, updatedAt: current.updatedAt || '' })
        return
      }
      if (pathname === PREFIX + '/current-card' && req.method === 'POST') {
        if (!sameOrigin(req)) { sendJson(res, 403, { ok: false, error: 'cross-origin' }); return }
        try {
          const body = JSON.parse(await readBody(req) || '{}')
          const card = body && body.card
          if (!card || typeof card !== 'object' || Array.isArray(card)) {
            sendJson(res, 400, { ok: false, error: 'body.card must be a card spec object' })
            return
          }
          if (!ensureDir(STATE_DIR)) { sendJson(res, 500, { ok: false, error: 'cannot create state directory' }); return }
          const updatedAt = new Date().toISOString()
          writeFileSync(CURRENT_CARD_FILE, JSON.stringify({ updatedAt, card }, null, 2) + '\n')
          sendJson(res, 200, { ok: true, updatedAt })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: String(error && error.message ? error.message : error) })
        }
        return
      }
      if (pathname === PREFIX + '/sidebar' && req.method === 'POST') {
        if (!sameOrigin(req)) { sendJson(res, 403, { ok: false, error: 'cross-origin' }); return }
        try {
          const body = JSON.parse(await readBody(req) || '{}')
          const result = saveSidebarState(body)
          if (result.error) { sendJson(res, result.status, { ok: false, error: result.error }); return }
          sendJson(res, 200, {
            ok: true,
            sessionId: result.record.sessionId,
            stateId: String(result.record.state.stateId || ''),
            summary: String(result.record.state.summary || ''),
            at: result.record.at,
          })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: String(error && error.message ? error.message : error) })
        }
        return
      }
      if (pathname === PREFIX + '/health' && req.method === 'GET') {
        const latest = loadLatest()
        const current = loadCurrentCard()
        sendJson(res, 200, {
          ok: true,
          snapshots: listSnapshots().length,
          latestStateId: latest ? String(latest.stateId || '') : null,
          latestPurpose: latest ? String(latest.purpose || '') : null,
          historyLines: (() => { try { return readFileSync(HISTORY_FILE, 'utf8').split('\n').filter(Boolean).length } catch { return 0 } })(),
          currentCardSource: current.source,
          sidebar: sidebarStatus(),
        })
        return
      }
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('not found')
    },
  }), 'sudoku-board: snapshot routes')

  ctx.inject(['systemPrompt'], (scope) => {
    scope.effect(() => scope.systemPrompt.section({
      name: 'sudoku-board:guide',
      order: 2440,
      text: () => GUIDE,
    }), 'sudoku-board: prompt guide')
  })

  ctx.tools.register({
    name: 'sudoku_board',
    description: 'Read snapshots of edited Sudoku boards saved by interactive `sudoku-board` cards AND the live state of the same interactive editor in the right sidebar ("数独 · MaEw"; the old sudoku.coach mirror / sudoku_live tool is retired). '
      + 'With a card tag like `@MaEw#1a2b3c4d:record|analyze|hint` in the user message, read the snapshot: it is the source of truth for the edited marks, not the original fence and not the sidebar live state. '
      + 'With NO card tag (e.g. the user asks about their current board / where stuck), call action "sidebar" first for the live marks auto-synced from the right-sidebar editor; if absent ask them to open the right-sidebar tab "数独 · MaEw". '
      + 'Snapshots/sidebar states include values, candidates, colours, borders, clues, summary, edited/originalTag. '
      + 'Actions: latest (default; most recent tag snapshot), snapshot (pass id: stateId such as 1a2b3c4d, or the whole tag), sidebar (live right-sidebar state; alias live), history (last N clicks), status. '
      + 'Files fallback: ~/.dsh/state/sudoku-board/snapshots/<stateId>.json, latest.json, history.jsonl, sidebar.json, sidebar-<sessionId>.json, current-card.json.',
    parameters: {
      action: { type: 'string', description: 'latest (default) | snapshot | sidebar (alias live) | history | status' },
      id: { type: 'string', description: 'For action=snapshot: the 8-hex stateId or a full tag @MaEw#<stateId>:<purpose>' },
      limit: { type: 'string', description: 'For action=history: how many recent clicks to return (default 20, max 100)' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args, exec) {
      try {
        const action = String((args && args.action) || 'latest')
        const session = exec && exec.agent && exec.agent.session ? exec.agent.session.id : undefined
        if (action === 'status') {
          const latest = loadLatest()
          const current = loadCurrentCard()
          return JSON.stringify({
            ok: true,
            stateDir: STATE_DIR,
            snapshots: listSnapshots().length,
            latestStateId: latest ? String(latest.stateId || '') : null,
            latestPurpose: latest ? String(latest.purpose || '') : null,
            purposes: latest && Array.isArray(latest.purposes) ? latest.purposes : [],
            historyCount: (() => { try { return readFileSync(HISTORY_FILE, 'utf8').split('\n').filter(Boolean).length } catch { return 0 } })(),
            currentCardSource: current.source,
            currentCardUpdatedAt: current.updatedAt || '',
            sidebar: sidebarStatus(),
          })
        }
        if (action === 'sidebar' || action === 'live') {
          const record = loadSidebar(session)
          if (!record) {
            return JSON.stringify({ ok: false, error: 'no right-sidebar live state yet; ask the user to open the right-sidebar tab "数独 · MaEw" (the interactive board editor), or use a card tag if their message contains one' })
          }
          const atMs = Date.parse(record.at || '') || 0
          return JSON.stringify({
            ok: true,
            source: 'sidebar',
            sessionId: typeof record.sessionId === 'string' ? record.sessionId : '',
            at: typeof record.at === 'string' ? record.at : '',
            ageMs: atMs ? Math.max(0, Date.now() - atMs) : null,
            state: record.state,
            note: 'live marks auto-synced from the interactive right-sidebar board editor (not a tag snapshot)',
          })
        }
        if (action === 'latest' || action === 'state') {
          const latest = loadLatest()
          if (!latest) return JSON.stringify({ ok: false, error: 'no card snapshot has been saved yet; ask the user to click a tag button (记录/分析/提示) on the sudoku-board card' })
          return JSON.stringify({ ok: true, snapshot: latest })
        }
        if (action === 'snapshot') {
          const stateId = normalizeStateId(args && args.id)
          if (!stateId) return JSON.stringify({ ok: false, error: 'pass id = 8-hex stateId or a tag such as @MaEw#1a2b3c4d:analyze' })
          const record = loadSnapshot(stateId)
          if (!record) return JSON.stringify({ ok: false, error: 'snapshot ' + stateId + ' not found yet; ask the user to click the tag button again' })
          return JSON.stringify({ ok: true, snapshot: record })
        }
        if (action === 'history') {
          const raw = Number(args && args.limit)
          const limit = Number.isFinite(raw) && raw > 0 ? Math.min(100, Math.floor(raw)) : 20
          return JSON.stringify({ ok: true, history: loadHistory(limit) })
        }
        return JSON.stringify({ ok: false, error: 'unknown action "' + action + '" (use latest | snapshot | sidebar | history | status)' })
      } catch (error) {
        return JSON.stringify({ ok: false, error: String(error && error.message ? error.message : error) })
      }
    },
  })
}
