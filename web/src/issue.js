/**
 * 「发记录 / 发状态」：把当前做题记录或题目状态整理成一份 GitHub Issue（纯静态页，无后端）。
 *
 * 为什么不是「点一下直接建 issue」：GitHub Pages 只有静态文件，浏览器里登录 github.com 的
 * 会话 cookie 不能用于跨站调用 GitHub API（API 要 token，且不接受网页登录态），所以静态页
 * 无法静默创建 issue。可行且零配置的做法是 GitHub 的「预填新建 issue」URL：
 *   https://github.com/<owner>/<repo>/issues/new?title=…&labels=…&body=…
 * 点按钮 → 新标签打开已填好的 GitHub 新建 issue 页面（用当前浏览器登录的 GitHub 账号）→
 * 用户点一次「Submit new issue」发布。
 *
 * 两类 issue（`kind`）：
 *   - record（「发记录」，标签「做题记录」）：题目/盘面/进度/标注/时间轴/回放 JSON，记录整局过程。
 *   - state （「发状态」，标签「题目状态」）：当前盘面 + 候选 + 标注 + 状态 JSON + 一句「求分析/提示」
 *     请求（优先简单技巧/可能漏看的技巧，不要直接给完整答案），不含时间轴——用来发出来让助手分析。
 *
 * GitHub 的 /issues/new 对 URL 长度有硬上限（2026-12-26 实测：URL 6075 → 302 正常，
 * 6475 → 500，9075 → 414；含 title/labels/body），所以正文必须控制在 ~6000 字符以内：
 * 按 URL 编码后的真实长度逐级降级（先省略 JSON，再截断列表，最后最小正文）；完整数据交给
 * 剪贴板（自动复制）或页面「导出盘面」。
 *
 * 目标仓库：默认取当前站点（GitHub Pages 项目页 `<owner>.github.io/<repo>/` → `owner/repo`；
 * 本地/自定义域名回退 `penglingwei/sudoku-board-dsh`），可用 `?issueRepo=owner/repo` 覆盖。
 * 当前浏览器账号需要对目标仓库有写权限（fork 后部署时自动指向 fork）。
 */

export const ISSUE_REPO_FALLBACK = 'penglingwei/sudoku-board-dsh'
export const ISSUE_LABEL = '做题记录'
export const ISSUE_LABEL_RECORD = '做题记录'
export const ISSUE_LABEL_STATE = '题目状态'
/** Measured 2026-12-26 against github.com/<owner>/<repo>/issues/new: 6075 → 302, 6475 → 500, 9075 → 414. Keep a margin. */
export const MAX_ISSUE_URL = 6000
export const ISSUE_URL_LIMIT_NOTE = '2026-12-26 实测：URL 6075 → 302 正常；6475 → 500；9075 → 414；取 6000 为上限'
/** Default 「想请教」 line in a 题目状态 issue (editable on the GitHub page before submitting). */
export const STATE_ASK = '请分析当前盘面并给下一步提示（优先简单技巧 / 我可能漏看的技巧）；不用直接给完整答案，也不用直接替我填数。'

const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/

/** Resolve the target repo from the current page location (+ optional ?issueRepo= override). */
export function issueRepoFor(loc) {
  const hostname = String((loc && loc.hostname) || '')
  const pathname = String((loc && loc.pathname) || '/')
  const search = String((loc && loc.search) || '')
  try {
    const override = new URLSearchParams(search).get('issueRepo')
    if (override && REPO_RE.test(override)) return override
  } catch { /* ignore malformed search */ }
  // GitHub Pages project site: <owner>.github.io/<repo>/...
  const m = /^([A-Za-z0-9-]+)\.github\.io$/i.exec(hostname)
  if (m) {
    const seg = pathname.split('/').filter(Boolean)[0]
    if (seg && /^[A-Za-z0-9_.-]+$/.test(seg)) return m[1] + '/' + seg
  }
  return ISSUE_REPO_FALLBACK
}

const pad2 = (n) => String(n).padStart(2, '0')

/** Local `YYYY-MM-DD HH:mm（UTC+8）`; offset derived from the Date (so records read naturally on the user's device). */
export function formatTimestamp(date) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date()
  const offMin = -d.getTimezoneOffset()
  const sign = offMin >= 0 ? '+' : '-'
  const abs = Math.abs(offMin)
  const tz = 'UTC' + sign + Math.floor(abs / 60) + (abs % 60 ? ':' + pad2(abs % 60) : '')
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + '（' + tz + '）'
}

/** `YYYY-MM-DD` (local). */
export function formatDate(date) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date()
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
}

/** 81-char valuesText → 9 lines of 9 (1–9 filled/given, 0 empty). */
export function boardLines(valuesText) {
  const clean = String(valuesText || '').replace(/[^0-9]/g, '')
  const s = (clean + '0'.repeat(81)).slice(0, 81)
  const rows = []
  for (let r = 0; r < 9; r += 1) rows.push(s.slice(r * 9, r * 9 + 9))
  return rows
}

/** Marked candidates in row-major order: [{ cell:'r1c5', digits:[1,2,3] }] (digits ascending). */
export function candidateList(snapshot) {
  const cands = snapshot && snapshot.candidates && typeof snapshot.candidates === 'object' ? snapshot.candidates : {}
  const out = []
  for (let r = 1; r <= 9; r += 1) {
    for (let c = 1; c <= 9; c += 1) {
      const cell = 'r' + r + 'c' + c
      const raw = cands[cell]
      if (!Array.isArray(raw) || raw.length === 0) continue
      const digits = raw.map(Number).filter((d) => d >= 1 && d <= 9).sort((a, b) => a - b)
      if (digits.length) out.push({ cell, digits })
    }
  }
  return out
}

function candidateLine(item) {
  return item.cell + ': ' + item.digits.join(' ')
}

function mdCell(text) {
  return String(text == null ? '' : text).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim()
}

function countAnnotations(snap) {
  const s = snap || {}
  let colors = 0
  if (s.colors && typeof s.colors === 'object') colors = Object.keys(s.colors).length
  let candColors = 0
  let whiteBoxes = 0
  if (s.candColors && typeof s.candColors === 'object') {
    for (const cell of Object.keys(s.candColors)) {
      const map = s.candColors[cell]
      if (!map || typeof map !== 'object') continue
      for (const digit of Object.keys(map)) {
        const c = map[digit]
        if (!c) continue
        if (c === 'white') whiteBoxes += 1
        else candColors += 1
      }
    }
  }
  const links = Array.isArray(s.links) ? s.links.length : 0
  const twoNets = s.twoNets && typeof s.twoNets === 'object' ? Object.keys(s.twoNets).length : 0
  const als = Array.isArray(s.als) ? s.als.length : 0
  return { colors, candColors, whiteBoxes, links, twoNets, als }
}

export function annotationText(snap) {
  const a = countAnnotations(snap)
  const parts = []
  if (a.colors) parts.push('着色 ' + a.colors + ' 格')
  if (a.candColors) parts.push('候选色 ' + a.candColors + ' 个')
  if (a.whiteBoxes) parts.push('双值白框 ' + a.whiteBoxes + ' 个')
  if (a.links) parts.push('链 ' + a.links + ' 条')
  if (a.twoNets) parts.push('双色网 ' + a.twoNets + ' 组')
  if (a.als) parts.push('ALS ' + a.als + ' 层')
  return parts.join(' · ')
}

/** Stats derived from a snapshot + timeline (shared by the body, title and UI feedback). */
export function recordStats(snapshot, entries, current, puzzle) {
  const snap = snapshot || {}
  const valuesText = String(snap.valuesText || '')
  const filled = valuesText.replace(/[^1-9]/g, '').length
  // 新填 = 已填 − 给定（web fills do not set editor.fresh, so snapshot.newCells is empty here;
  // givens are locked, so filled − givenCount is exactly the user's own placements).
  const givenCount = snap.givens && typeof snap.givens === 'object' && Object.keys(snap.givens).length
    ? Object.keys(snap.givens).length
    : (puzzle && Number.isFinite(puzzle.givensCount) ? puzzle.givensCount : 0)
  const newCount = Math.max(0, filled - givenCount)
  const candidates = snap.candidates && typeof snap.candidates === 'object' ? Object.keys(snap.candidates).length : 0
  const list = Array.isArray(entries) ? entries : []
  const total = list.length
  const cur = Math.max(0, Math.min(Math.max(0, total - 1), Number.isFinite(current) ? current : total - 1))
  const hasStart = Boolean(total && list[0] && list[0].kind === 'start')
  const stepCount = hasStart ? total - 1 : total
  const currentStep = hasStart ? cur : Math.min(stepCount, cur + 1)
  const futureCount = Math.max(0, total - 1 - cur)
  const status = filled >= 81 ? '已完成' : filled === 0 ? '空盘' : '进行中'
  return { filled, newCount, candidates, total, current: cur, hasStart, stepCount, currentStep, futureCount, status }
}

function puzzleLine(puzzle, source) {
  const p = puzzle || {}
  const givens = Number.isFinite(p.givensCount) ? p.givensCount : 0
  const src = source === 'custom' || p.source === 'custom' ? '自定义导入' : '内置题库'
  if (p.id === 'DIY' || src === '自定义导入') return '自定义题目（' + givens + ' 给定，' + src + '）'
  return p.id + ' · ' + (p.title || '') + '（' + givens + ' 给定，' + src + '）'
}

function heading(puzzle, source) {
  const p = puzzle || {}
  if (p.id === 'DIY' || source === 'custom' || p.source === 'custom') return '自定义题目'
  return p.id + ' ' + (p.shortTitle || p.title || '')
}

/** Build the prefilled GitHub new-issue URL (title + label + body). */
export function newIssueUrl({ repo, title, body, labels = ISSUE_LABEL }) {
  const r = REPO_RE.test(String(repo || '')) ? repo : ISSUE_REPO_FALLBACK
  return 'https://github.com/' + r + '/issues/new?title=' + encodeURIComponent(String(title || ''))
    + '&labels=' + encodeURIComponent(String(labels || ''))
    + '&body=' + encodeURIComponent(String(body || ''))
}

function factsOf(opts) {
  const now = opts.now instanceof Date && !Number.isNaN(opts.now.getTime()) ? opts.now : new Date()
  const maxUrl = Number.isFinite(opts.maxUrl) ? Math.max(200, Math.floor(opts.maxUrl)) : MAX_ISSUE_URL
  const repo = REPO_RE.test(String(opts.repo || '')) ? opts.repo : ISSUE_REPO_FALLBACK
  const puzzle = opts.puzzle || {}
  const snapshot = opts.snapshot || {}
  const entries = Array.isArray(opts.entries) ? opts.entries : []
  const view = opts.view || {}
  const sourceUrl = String(opts.sourceUrl || '')
  const source = puzzle.source === 'custom' ? 'custom' : 'builtin'
  const stats = recordStats(snapshot, entries, opts.current, puzzle)
  const board = boardLines(snapshot.valuesText)
  const annotations = annotationText(snapshot)
  const stateId = String(snapshot.stateId || '')
  const timeText = formatTimestamp(now)
  const dateText = formatDate(now)
  const shortTitle = heading(puzzle, source)
  const viewObj = {
    mode: view.mode || 'highlight',
    selectedCells: Array.isArray(view.selectedCells) ? view.selectedCells.slice() : [],
    multiMode: Boolean(view.multiMode),
    highlightDigit: view.highlightDigit || 0,
    edited: Boolean(view.edited),
  }
  const puzzleInfo = {
    id: puzzle.id || '',
    title: puzzle.title || '',
    level: puzzle.level || '',
    givensCount: Number.isFinite(puzzle.givensCount) ? puzzle.givensCount : 0,
    source,
  }
  return { now, maxUrl, repo, puzzle, snapshot, entries, view, viewObj, sourceUrl, source, stats, board, annotations, stateId, timeText, dateText, shortTitle, puzzleInfo }
}

function statsTableRows(f, extraRows) {
  const st = f.stats
  const rows = []
  rows.push('| 题目 | ' + mdCell(puzzleLine(f.puzzle, f.source)) + ' |')
  rows.push('| 时间 | ' + mdCell(f.timeText) + ' |')
  rows.push('| 进度 | ' + mdCell(st.status + ' · ' + st.filled + '/81 格' + (st.newCount ? '（新填 ' + st.newCount + '）' : '') + ' · 候选 ' + st.candidates + ' 格') + ' |')
  for (const row of extraRows || []) rows.push(row)
  if (f.stateId) rows.push('| 状态 ID | `' + mdCell(f.stateId) + '` |')
  if (f.sourceUrl) rows.push('| 页面 | ' + mdCell(f.sourceUrl) + ' |')
  return ['| 项目 | 内容 |', '| --- | --- |', ...rows]
}

function replayBase(f, format) {
  return {
    format,
    exportedAt: f.now.toISOString(),
    source: { app: 'sudoku-board-web', url: f.sourceUrl },
    puzzleInfo: f.puzzleInfo,
    stateId: f.stateId,
    valuesText: String(f.snapshot.valuesText || ''),
    givens: f.snapshot.givens && typeof f.snapshot.givens === 'object' ? f.snapshot.givens : {},
    candidates: f.snapshot.candidates && typeof f.snapshot.candidates === 'object' ? f.snapshot.candidates : {},
    colors: f.snapshot.colors && typeof f.snapshot.colors === 'object' ? f.snapshot.colors : {},
    candColors: f.snapshot.candColors && typeof f.snapshot.candColors === 'object' ? f.snapshot.candColors : {},
    links: Array.isArray(f.snapshot.links) ? f.snapshot.links : [],
    twoNets: f.snapshot.twoNets && typeof f.snapshot.twoNets === 'object' ? f.snapshot.twoNets : {},
    als: Array.isArray(f.snapshot.als) ? f.snapshot.als : [],
  }
}

function finish(f, kind, label, title, body, replayObj, meta) {
  const url = newIssueUrl({ repo: f.repo, title, body, labels: label })
  const replayMin = JSON.stringify(replayObj)
  const replayPretty = JSON.stringify(replayObj, null, 2)
  return {
    kind,
    repo: f.repo,
    label,
    title,
    body,
    url,
    urlLength: url.length,
    maxUrl: f.maxUrl,
    stateId: f.stateId,
    stats: f.stats,
    candidateCells: f.stats.candidates,
    candidatesShown: meta.candidatesShown === undefined ? f.stats.candidates : meta.candidatesShown,
    timelineTotal: meta.timelineTotal || 0,
    timelineShown: meta.timelineShown || 0,
    replayIncluded: Boolean(meta.replayIncluded),
    replayOmitted: !meta.replayIncluded,
    truncated: Boolean(meta.truncated),
    stage: meta.stage,
    replayMin,
    replayPretty,
    replayBytes: replayMin.length,
    shortTitle: f.shortTitle,
  }
}

/** 做题记录 issue: timeline + compact replay JSON; fitting stages: full → no-replay → recent N → minimal. */
function buildRecordDraft(f, label) {
  const steps = []
  for (let i = f.stats.hasStart ? 1 : 0; i < f.entries.length; i += 1) {
    const e = f.entries[i] || {}
    const kind = e.kind === 'undo' ? 'undo' : e.kind === 'start' ? 'start' : 'edit'
    const step = { n: i, label: String(e.label || '修改'), kind, future: i > f.stats.current }
    if (e.of !== undefined) step.of = String(e.of)
    steps.push(step)
  }
  const title = '做题记录：' + f.shortTitle + ' · ' + f.stats.filled + '/81 · ' + f.dateText
  const replayObj = {
    ...replayBase(f, 'sudoku-board/web-issue@1'),
    history: f.snapshot.history && typeof f.snapshot.history === 'object' ? f.snapshot.history : { nodes: [], current: 0 },
    timeline: {
      total: f.stats.stepCount,
      current: f.stats.currentStep,
      futureCount: f.stats.futureCount,
      entries: steps.map((s) => {
        const out = { i: s.n, label: s.label, kind: s.kind, future: s.future }
        if (s.of !== undefined) out.of = s.of
        return out
      }),
    },
    view: f.viewObj,
  }

  function timelineSection(mode, recentN) {
    if (f.stats.stepCount === 0) return ''
    if (mode === 'none') return ''
    const list = mode === 'recent' ? steps.slice(Math.max(0, steps.length - recentN)) : steps
    if (list.length === 0) return ''
    const head = '**时间轴**（共 ' + f.stats.stepCount + ' 步 · 当前第 ' + f.stats.currentStep + ' 步'
      + (f.stats.futureCount ? ' · 未来 ' + f.stats.futureCount + ' 步' : '')
      + (mode === 'recent' ? ' · 仅列最近 ' + list.length + ' 步' : '') + '）'
    const lines = list.map((s) => s.n + '. ' + s.label + (s.future ? '（未来）' : ''))
    return head + '\n\n' + lines.join('\n') + '\n'
  }

  function compose({ timelineMode = 'all', recentN = 0, replay = false, note = '' }) {
    const parts = []
    parts.push('## 做题记录 · ' + f.shortTitle)
    parts.push('')
    parts.push(...statsTableRows(f, ['| 时间轴 | ' + mdCell('共 ' + f.stats.stepCount + ' 步 · 当前第 ' + f.stats.currentStep + ' 步' + (f.stats.futureCount ? ' · 未来 ' + f.stats.futureCount + ' 步' : '')) + ' |']))
    parts.push('')
    parts.push('**当前盘面**（1–9 已填/给定，0 为空）')
    parts.push('')
    parts.push('```text')
    parts.push(f.board.join('\n'))
    parts.push('```')
    parts.push('')
    if (f.annotations) {
      parts.push('**标注**：' + f.annotations)
      parts.push('')
    }
    const tl = timelineSection(timelineMode, recentN)
    if (tl) {
      parts.push(tl.trimEnd())
      parts.push('')
    }
    if (note) {
      parts.push('> ' + note)
      parts.push('')
    }
    if (replay) {
      parts.push('<details>')
      parts.push('<summary>回放 JSON（盘面 + 候选 + 标注 + 时间轴；可交给助手分析/校验）</summary>')
      parts.push('')
      parts.push('```json')
      parts.push(JSON.stringify(replayObj))
      parts.push('```')
      parts.push('</details>')
      parts.push('')
    }
    return parts.join('\n').trimEnd() + '\n'
  }

  const urlOf = (body) => newIssueUrl({ repo: f.repo, title, body, labels: label })
  const REPLAY_OMITTED = '回放 JSON 较长已省略；完整数据可在页面「导出盘面」获取。'
  const recentNote = (n) => '记录较长：仅列最近 ' + n + ' 步（共 ' + f.stats.stepCount + ' 步），回放 JSON 已省略；完整数据可在页面「导出盘面」获取。'
  const minimalNote = '记录较长：时间轴与回放 JSON 已省略（共 ' + f.stats.stepCount + ' 步）；完整数据可在页面「导出盘面」获取。'
  const mk = (body, meta) => finish(f, 'record', label, title, body, replayObj, { timelineTotal: f.stats.stepCount, ...meta })

  // 1) full record + replay JSON
  {
    const body = compose({ timelineMode: 'all', replay: true })
    if (urlOf(body).length <= f.maxUrl) return mk(body, { replayIncluded: true, timelineShown: f.stats.stepCount, truncated: false, stage: 'full' })
  }
  // 2) full readable timeline, replay JSON omitted
  {
    const body = compose({ timelineMode: 'all', replay: false, note: REPLAY_OMITTED })
    if (urlOf(body).length <= f.maxUrl) return mk(body, { replayIncluded: false, timelineShown: f.stats.stepCount, truncated: false, stage: 'no-replay' })
  }
  // 3) only the most recent N steps (binary search for the largest N that fits), replay omitted
  {
    let lo = 1
    let hi = Math.max(1, f.stats.stepCount - 1)
    let best = 0
    let bestBody = ''
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2)
      const body = compose({ timelineMode: 'recent', recentN: mid, replay: false, note: recentNote(mid) })
      if (urlOf(body).length <= f.maxUrl) { best = mid; bestBody = body; lo = mid + 1 } else { hi = mid - 1 }
    }
    if (best > 0) return mk(bestBody, { replayIncluded: false, timelineShown: best, truncated: true, stage: 'recent' })
  }
  // 4) minimal record (should always fit)
  {
    const body = compose({ timelineMode: 'none', replay: false, note: minimalNote })
    return mk(body, { replayIncluded: false, timelineShown: 0, truncated: true, stage: 'minimal' })
  }
}

/**
 * 题目状态 issue: current board + candidates + annotations + state JSON + an analysis/hint request.
 * No timeline/history (that is 「发记录」). Fitting stages: full → no-json → trim candidates → minimal.
 */
function buildStateDraft(f, label) {
  const title = '题目状态（求分析/提示）：' + f.shortTitle + ' · ' + f.stats.filled + '/81 · ' + f.dateText
  const cands = candidateList(f.snapshot)
  const candTotal = cands.length
  const replayObj = { ...replayBase(f, 'sudoku-board/web-issue-state@1'), view: f.viewObj }

  function compose({ candMode = 'all', candLimit = 0, replay = false, note = '' }) {
    const parts = []
    parts.push('## 题目状态 · ' + f.shortTitle)
    parts.push('')
    parts.push(...statsTableRows(f, []))
    parts.push('')
    parts.push('**想请教**：' + STATE_ASK)
    parts.push('')
    parts.push('**当前盘面**（1–9 已填/给定，0 为空）')
    parts.push('')
    parts.push('```text')
    parts.push(f.board.join('\n'))
    parts.push('```')
    parts.push('')
    if (candMode === 'none') {
      // candidate list omitted (very long record): the note explains it
    } else if (candTotal === 0) {
      parts.push('**候选**：未标候选（建议先在页面点「全标候选」后再发，分析更准）。')
      parts.push('')
    } else {
      const shown = candMode === 'limit' ? Math.max(0, Math.min(candTotal, candLimit)) : candTotal
      const list = cands.slice(0, shown)
      parts.push('**候选**（' + candTotal + ' 格' + (shown < candTotal ? ' · 仅列前 ' + shown + ' 格' : '') + '；`格: 数字…`）')
      parts.push('')
      parts.push('```text')
      parts.push(...list.map(candidateLine))
      if (shown < candTotal) parts.push('…（还有 ' + (candTotal - shown) + ' 格候选已省略）')
      parts.push('```')
      parts.push('')
    }
    if (f.annotations) {
      parts.push('**标注**：' + f.annotations)
      parts.push('')
    }
    if (note) {
      parts.push('> ' + note)
      parts.push('')
    }
    if (replay) {
      parts.push('<details>')
      parts.push('<summary>题目状态 JSON（盘面 + 候选 + 标注；可交给助手分析/校验）</summary>')
      parts.push('')
      parts.push('```json')
      parts.push(JSON.stringify(replayObj))
      parts.push('```')
      parts.push('</details>')
      parts.push('')
    }
    return parts.join('\n').trimEnd() + '\n'
  }

  const urlOf = (body) => newIssueUrl({ repo: f.repo, title, body, labels: label })
  const STATE_OMITTED = '状态 JSON 较长已省略；完整数据可在页面「导出盘面」获取。'
  const trimNote = (n) => '题目状态较长：候选仅列前 ' + n + ' 格（共 ' + candTotal + ' 格），状态 JSON 已省略；完整数据可在页面「导出盘面」获取。'
  const minimalNote = '题目状态较长：候选列表与状态 JSON 已省略（共 ' + candTotal + ' 格候选）；完整数据可在页面「导出盘面」获取。'
  const mk = (body, meta) => finish(f, 'state', label, title, body, replayObj, {
    candidatesShown: meta.candidatesShown === undefined ? candTotal : meta.candidatesShown,
    ...meta,
  })

  // 1) full state + state JSON
  {
    const body = compose({ candMode: 'all', replay: true })
    if (urlOf(body).length <= f.maxUrl) return mk(body, { replayIncluded: true, truncated: false, stage: 'full' })
  }
  // 2) full readable state, state JSON omitted
  {
    const body = compose({ candMode: 'all', replay: false, note: STATE_OMITTED })
    if (urlOf(body).length <= f.maxUrl) return mk(body, { replayIncluded: false, truncated: false, stage: 'no-json' })
  }
  // 3) trim the candidate list to the first N cells (binary search for the largest N that fits), JSON omitted
  if (candTotal > 1) {
    let lo = 1
    let hi = candTotal - 1
    let best = 0
    let bestBody = ''
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2)
      const body = compose({ candMode: 'limit', candLimit: mid, replay: false, note: trimNote(mid) })
      if (urlOf(body).length <= f.maxUrl) { best = mid; bestBody = body; lo = mid + 1 } else { hi = mid - 1 }
    }
    if (best > 0) return mk(bestBody, { replayIncluded: false, candidatesShown: best, truncated: true, stage: 'trim-candidates' })
  }
  // 4) minimal state (puzzle + board + ask + note)
  {
    const body = compose({ candMode: 'none', replay: false, note: minimalNote })
    return mk(body, { replayIncluded: false, candidatesShown: 0, truncated: true, stage: 'minimal' })
  }
}

/**
 * Build the issue title, body, replay JSON and the URL that fits GitHub's prefill length limit.
 *
 * input: { kind: 'record'|'state', repo, puzzle, snapshot, entries, current, view, sourceUrl, now, maxUrl, label }
 *   kind:     'record' (default; 做题记录 + timeline) or 'state' (题目状态 + 求分析/提示)
 *   puzzle:   { id, title, shortTitle, level, givensCount, source: 'builtin'|'custom' }
 *   entries:  timeline entries [{ label, kind: 'start'|'edit'|'undo', of? }] (index 0 may be 开始)
 *   view:     { mode, selectedCells, multiMode, highlightDigit, edited }
 */
export function buildIssueDraft(input) {
  const opts = input || {}
  const kind = opts.kind === 'state' ? 'state' : 'record'
  const f = factsOf(opts)
  const label = opts.label || (kind === 'state' ? ISSUE_LABEL_STATE : ISSUE_LABEL_RECORD)
  return kind === 'state' ? buildStateDraft(f, label) : buildRecordDraft(f, label)
}
