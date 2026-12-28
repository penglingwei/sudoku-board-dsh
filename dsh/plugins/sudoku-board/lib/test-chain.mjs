/**
 * 版本预览页（/v2/）的「地址链路」解析（2026-12-27 晚（续五）；2026-12-28 晚（续十八）从 /test/ 改为 /v2/）。
 *
 * 纯 ESM、无依赖：DSH 斜杠命令 `/sudoku-test <地址...>`、web /v2/ 版本预览页与单测共用。
 * 地址 = 内置题号（Nx01…Nx65）；斜杠/空格/逗号分隔，也接受整条预览页 URL：
 *   /v2/Nx36/Nx34/Nx25
 *   /v2/?addresses=Nx36/Nx34/Nx25
 *   https://penglingwei.github.io/sudoku-board-dsh/v2/Nx36/Nx34
 *   https://penglingwei.github.io/sudoku-board-dsh/?puzzle=Nx36
 * 旧 /test/... 形式仍可解析（路径字段已退役，404 会把 /test/... 重定向到 /v2/...）。
 * 未识别的片段放进 `unknown`（页面提示，不阻断链路上其它地址）。
 */

export const SITE_BASE = 'https://penglingwei.github.io/sudoku-board-dsh/'
/** 默认测试链路：Nx36（三剑鱼）、Nx34（XY-Wing）、Nx25（X链）。 */
export const DEFAULT_TEST_CHAIN = ['Nx36', 'Nx34', 'Nx25']

const PUZZLE_RE = /^nx(\d{2})$/i
const SPLIT_RE = /[\s,，、;；/\\|]+/

function normPuzzle(token) {
  const m = PUZZLE_RE.exec(String(token || '').trim())
  return m ? 'Nx' + m[1] : null
}

function splitTokens(text) {
  return String(text || '').split(SPLIT_RE).map((s) => s.trim()).filter(Boolean)
}

function stripDecorations(token) {
  return String(token || '').trim().replace(/^[#?/@]+/, '').replace(/[)\]}>.,，。]+$/, '')
}

/**
 * Extract puzzle addresses from arbitrary input (raw text or a full URL).
 * @param {string} input
 * @returns {{ addresses: string[], unknown: string[], explicit: boolean }}
 */
export function parseTestAddressTokens(input) {
  const addresses = []
  const unknown = []
  const add = (id) => { if (id && !addresses.includes(id)) addresses.push(id) }
  const handle = (raw) => {
    let tok = String(raw || '').trim()
    if (!tok) return
    // Full URL: pull addresses from ?addresses / ?a / ?puzzle / path after /v2/ (legacy /test/) / any NxNN path segment.
    if (/^https?:\/\//i.test(tok)) {
      let u
      try { u = new URL(tok) } catch { unknown.push(tok); return }
      const before = addresses.length
      for (const key of ['addresses', 'a']) {
        for (const v of u.searchParams.getAll(key)) for (const part of splitTokens(v)) handle(part)
      }
      const pz = u.searchParams.get('puzzle')
      if (pz) handle(pz)
      const segs = decodeURIComponent(u.pathname).split('/').filter(Boolean)
      const ti = segs.findIndex((s) => { const l = s.toLowerCase(); return l === 'v2' || l === 'test' })
      if (ti >= 0) {
        for (const seg of segs.slice(ti + 1)) handle(seg)
      } else {
        const hit = segs.map(normPuzzle).filter(Boolean)
        for (const id of hit) add(id)
      }
      if (addresses.length === before && pz === null && ti < 0) unknown.push(tok)
      return
    }
    // /v2/Nx36/Nx34 path form (legacy /test/... accepted too) or ?puzzle=Nx36 / #Nx36 fragments.
    let body = tok.replace(/^\/?(?:v2|test)(?:\/|$)/i, '')
    body = body.replace(/^[#?]+/, '')
    if (/^addresses=/i.test(body)) body = body.slice('addresses='.length)
    else if (/^a=/i.test(body)) body = body.slice(2)
    else if (/^puzzle=/i.test(body)) body = body.slice('puzzle='.length)
    for (const part of splitTokens(body)) {
      const clean = stripDecorations(part)
      const id = normPuzzle(clean)
      if (id) add(id)
      else if (clean) unknown.push(clean)
    }
  }
  // Pull whole URLs out first (they contain `/` and `?` that the plain splitter would break),
  // then split whatever remains into slash/space/comma separated tokens.
  const source = String(input || '')
  const urlRe = /https?:\/\/[^\s,，、;；|]+/gi
  const urls = source.match(urlRe) || []
  const rest = source.replace(urlRe, ' ')
  for (const u of urls) handle(u)
  for (const raw of splitTokens(rest)) handle(raw)
  return { addresses, unknown, explicit: addresses.length > 0 || unknown.length > 0 }
}

/**
 * Resolve the initial chain from a page URL (`/v2/...` or legacy `/test/...`, `?addresses=`, `#/Nx36/...`).
 * @param {string} href full URL or path
 * @returns {{ addresses: string[], unknown: string[], explicit: boolean }}
 */
export function parseTestChainFromUrl(href) {
  let pathname = ''
  let search = ''
  let hash = ''
  try {
    const u = new URL(String(href || ''), SITE_BASE)
    pathname = u.pathname
    search = u.search
    hash = u.hash
  } catch {
    pathname = String(href || '')
  }
  const parts = []
  const segs = decodeURIComponent(pathname).split('/').filter(Boolean)
  const ti = segs.findIndex((s) => { const l = s.toLowerCase(); return l === 'v2' || l === 'test' })
  if (ti >= 0 && segs.length > ti + 1) parts.push(segs.slice(ti + 1).join(' '))
  if (search) {
    try {
      const q = new URLSearchParams(search)
      for (const key of ['addresses', 'a']) for (const v of q.getAll(key)) parts.push(v)
      const pz = q.get('puzzle')
      if (pz) parts.push(pz)
    } catch { /* ignore */ }
  }
  if (hash) parts.push(hash.replace(/^#\/?/, '').replace(/^\/?(?:v2|test)(?:\/|$)/i, ''))
  const parsed = parseTestAddressTokens(parts.join(' '))
  return { addresses: parsed.addresses, unknown: parsed.unknown, explicit: parsed.explicit }
}

/** Build the public /v2/ preview URL for a chain (`/v2/?addresses=Nx36/Nx34/Nx25`). */
export function buildTestChainUrl(addresses, base = SITE_BASE) {
  const list = Array.from(new Set((addresses || []).map((a) => String(a || '').trim()).filter(Boolean)))
  const root = String(base || SITE_BASE).replace(/\/+$/, '') + '/'
  if (!list.length) return root + 'v2/'
  return root + 'v2/?addresses=' + encodeURIComponent(list.join('/'))
}

/** Compose the `/sudoku-test <地址...>` reply (shared by the slash command + unit tests). */
export function buildTestPageReply(rawInput, base = SITE_BASE) {
  const parsed = parseTestAddressTokens(rawInput)
  const addresses = parsed.addresses.length ? parsed.addresses : DEFAULT_TEST_CHAIN.slice()
  const url = buildTestChainUrl(addresses, base)
  const notes = parsed.unknown.length ? '；忽略未识别：' + parsed.unknown.join('、') : ''
  const text = '版本预览页 /v2/ 已就绪：' + url + '（正式页同款 + 逻辑工具；链路 ' + addresses.join(' / ') + notes + '）。进去默认「工具」页签：点候选数字多选 → 点右侧数对 / 三剑鱼 / XY-Wing 等工具即命中删数/填数（记入时间轴，可撤销）；/v2/ 与正式页同一套棋盘/工具条/时间轴，并带计时器。'
  return { addresses, unknown: parsed.unknown, url, text }
}

/**
 * GitHub Pages 404 fallback: map `/v2/Nx36/Nx34` → `/sudoku-board-dsh/v2/?addresses=Nx36%2FNx34`
 * (legacy `/test/Nx36/...` → `/sudoku-board-dsh/v2/?addresses=...`). Returns `null` for other paths.
 */
export function testDeepPathRedirect(pathname) {
  const segs = String(pathname || '').split('/').filter(Boolean)
  const i = segs.findIndex((s) => { const l = s.toLowerCase(); return l === 'v2' || l === 'test' })
  if (i < 0 || segs.length <= i + 1) return null
  const prefix = '/' + segs.slice(0, i).join('/') + (i > 0 ? '/' : '') + 'v2/'
  const rest = segs.slice(i + 1)
  return prefix + '?addresses=' + encodeURIComponent(rest.join('/'))
}
