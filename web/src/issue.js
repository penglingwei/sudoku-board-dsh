/**
 * 「发 Issue」：把当前做题记录整理成一份 GitHub Issue（纯静态页，无后端）。
 *
 * 为什么不是「点一下直接建 issue」：GitHub Pages 只有静态文件，浏览器里登录 github.com 的
 * 会话 cookie 不能用于跨站调用 GitHub API（API 要 token，且不接受网页登录态），所以静态页
 * 无法静默创建 issue。可行且零配置的做法是 GitHub 的「预填新建 issue」URL：
 *   https://github.com/<owner>/<repo>/issues/new?title=…&labels=…&body=…
 * 点按钮 → 新标签打开已填好的 GitHub 新建 issue 页面（用当前浏览器登录的 GitHub 账号）→
 * 用户点一次「Submit new issue」发布。
 *
 * GitHub 的 /issues/new 对 URL 长度有硬上限（2026-12-26 实测：URL 6075 → 302 正常，
 * 6475 → 500，9075 → 414；含 title/labels/body），所以正文必须控制在 ~6000 字符以内：
 * 先尝试「完整正文 + 回放 JSON」，放不下则省略回放 JSON（完整 JSON 交给剪贴板/导出盘面），
 * 再放不下则只列最近 N 步时间轴；全部基于 URL 编码后的真实长度判断。
 *
 * 目标仓库：默认取当前站点（GitHub Pages 项目页 `<owner>.github.io/<repo>/` → `owner/repo`；
 * 本地/自定义域名回退 `penglingwei/sudoku-board-dsh`），可用 `?issueRepo=owner/repo` 覆盖。
 * 当前浏览器账号需要对目标仓库有写权限（fork 后部署时自动指向 fork）。
 */

export const ISSUE_REPO_FALLBACK = 'penglingwei/sudoku-board-dsh'
export const ISSUE_LABEL = '做题记录'
/** Measured 2026-12-26 against github.com/<owner>/<repo>/issues/new: 6075 → 302, 6475 → 500, 9075 → 414. Keep a margin. */
export const MAX_ISSUE_URL = 6000
export const ISSUE_URL_LIMIT_NOTE = '2026-12-26 实测：URL 6075 → 302 正常；6475 → 500；9075 → 414；取 6000 为上限'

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

/** Build the prefilled GitHub new-issue URL (title + 做题记录 label + body). */
export function newIssueUrl({ repo, title, body, labels = ISSUE_LABEL }) {
  const r = REPO_RE.test(String(repo || '')) ? repo : ISSUE_REPO_FALLBACK
  return 'https://github.com/' + r + '/issues/new?title=' + encodeURIComponent(String(title || ''))
    + '&labels=' + encodeURIComponent(String(labels || ''))
    + '&body=' + encodeURIComponent(String(body || ''))
}

/**
 * Build the issue title, body, replay JSON and the URL that fits GitHub's prefill length limit.
 *
 * input: { repo, puzzle, snapshot, entries, current, view, sourceUrl, now, maxUrl, label }
 *   puzzle:   { id, title, shortTitle, level, givensCount, source: 'builtin'|'custom' }
 *   entries:  timeline entries [{ label, kind: 'start'|'edit'|'undo', of? }] (index 0 may be 开始)
 *   view:     { mode, selectedCells, multiMode, highlightDigit, edited }
 *
 * Fitting stages (first that fits wins):
 *   1. full readable record + <details> replay JSON
 *   2. full readable record, replay JSON omitted (copied to clipboard by the caller / 导出盘面)
 *   3. readable record with only the most recent N timeline steps (binary-searched N), replay omitted
 *   4. minimal record (puzzle + board + stats + note), replay omitted
 */
export function buildIssueDraft(input) {
  const opts = input || {}
  const now = opts.now instanceof Date && !Number.isNaN(opts.now.getTime()) ? opts.now : new Date()
  const maxUrl = Number.isFinite(opts.maxUrl) ? Math.max(200, Math.floor(opts.maxUrl)) : MAX_ISSUE_URL
  const label = opts.label || ISSUE_LABEL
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
  const title = '做题记录：' + heading(puzzle, source) + ' · ' + stats.filled + '/81 · ' + dateText
  const shortTitle = heading(puzzle, source)

  // Timeline steps (skip the leading 开始 node; future steps = after the current pointer).
  const steps = []
  for (let i = stats.hasStart ? 1 : 0; i < entries.length; i += 1) {
    const e = entries[i] || {}
    const kind = e.kind === 'undo' ? 'undo' : e.kind === 'start' ? 'start' : 'edit'
    const step = { n: i, label: String(e.label || '修改'), kind, future: i > stats.current }
    if (e.of !== undefined) step.of = String(e.of)
    steps.push(step)
  }

  // Compact replay (the URL budget is ~6 KB, so only the meaningful board state is carried):
  // valuesText + givens + candidates + annotations + history + timeline + view. The readable
  // part above already covers stats; the full DSH snapshot (values map, fills, etc.) stays in
  // 「导出盘面」. Everything here is needed to replay/analyse the record without the page.
  const replayObj = {
    format: 'sudoku-board/web-issue@1',
    exportedAt: now.toISOString(),
    source: { app: 'sudoku-board-web', url: sourceUrl },
    puzzleInfo: { id: puzzle.id || '', title: puzzle.title || '', level: puzzle.level || '', givensCount: Number.isFinite(puzzle.givensCount) ? puzzle.givensCount : 0, source },
    stateId,
    valuesText: String(snapshot.valuesText || ''),
    givens: snapshot.givens && typeof snapshot.givens === 'object' ? snapshot.givens : {},
    candidates: snapshot.candidates && typeof snapshot.candidates === 'object' ? snapshot.candidates : {},
    colors: snapshot.colors && typeof snapshot.colors === 'object' ? snapshot.colors : {},
    candColors: snapshot.candColors && typeof snapshot.candColors === 'object' ? snapshot.candColors : {},
    links: Array.isArray(snapshot.links) ? snapshot.links : [],
    twoNets: snapshot.twoNets && typeof snapshot.twoNets === 'object' ? snapshot.twoNets : {},
    als: Array.isArray(snapshot.als) ? snapshot.als : [],
    history: snapshot.history && typeof snapshot.history === 'object' ? snapshot.history : { nodes: [], current: 0 },
    timeline: {
      total: stats.stepCount,
      current: stats.currentStep,
      futureCount: stats.futureCount,
      entries: steps.map((s) => {
        const out = { i: s.n, label: s.label, kind: s.kind, future: s.future }
        if (s.of !== undefined) out.of = s.of
        return out
      }),
    },
    view: {
      mode: view.mode || 'highlight',
      selectedCells: Array.isArray(view.selectedCells) ? view.selectedCells.slice() : [],
      multiMode: Boolean(view.multiMode),
      highlightDigit: view.highlightDigit || 0,
      edited: Boolean(view.edited),
    },
  }
  const replayMin = JSON.stringify(replayObj)
  const replayPretty = JSON.stringify(replayObj, null, 2)

  function timelineSection(mode, recentN) {
    if (stats.stepCount === 0) return ''
    if (mode === 'none') return ''
    const list = mode === 'recent' ? steps.slice(Math.max(0, steps.length - recentN)) : steps
    if (list.length === 0) return ''
    const head = '**时间轴**（共 ' + stats.stepCount + ' 步 · 当前第 ' + stats.currentStep + ' 步'
      + (stats.futureCount ? ' · 未来 ' + stats.futureCount + ' 步' : '')
      + (mode === 'recent' ? ' · 仅列最近 ' + list.length + ' 步' : '') + '）'
    const lines = list.map((s) => s.n + '. ' + s.label + (s.future ? '（未来）' : ''))
    return head + '\n\n' + lines.join('\n') + '\n'
  }

  function compose({ timelineMode = 'all', recentN = 0, replay = false, note = '' }) {
    const parts = []
    parts.push('## 做题记录 · ' + shortTitle)
    parts.push('')
    parts.push('| 项目 | 内容 |')
    parts.push('| --- | --- |')
    parts.push('| 题目 | ' + mdCell(puzzleLine(puzzle, source)) + ' |')
    parts.push('| 时间 | ' + mdCell(timeText) + ' |')
    parts.push('| 进度 | ' + mdCell(stats.status + ' · ' + stats.filled + '/81 格' + (stats.newCount ? '（新填 ' + stats.newCount + '）' : '') + ' · 候选 ' + stats.candidates + ' 格') + ' |')
    parts.push('| 时间轴 | ' + mdCell('共 ' + stats.stepCount + ' 步 · 当前第 ' + stats.currentStep + ' 步' + (stats.futureCount ? ' · 未来 ' + stats.futureCount + ' 步' : '')) + ' |')
    if (stateId) parts.push('| 状态 ID | `' + mdCell(stateId) + '` |')
    if (sourceUrl) parts.push('| 页面 | ' + mdCell(sourceUrl) + ' |')
    parts.push('')
    parts.push('**当前盘面**（1–9 已填/给定，0 为空）')
    parts.push('')
    parts.push('```text')
    parts.push(board.join('\n'))
    parts.push('```')
    parts.push('')
    if (annotations) {
      parts.push('**标注**：' + annotations)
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
      parts.push(replayMin)
      parts.push('```')
      parts.push('</details>')
      parts.push('')
    }
    return parts.join('\n').trimEnd() + '\n'
  }

  const urlOf = (body) => newIssueUrl({ repo, title, body, labels: label })
  const REPLAY_OMITTED = '回放 JSON 较长已省略；完整数据可在页面「导出盘面」获取。'
  const recentNote = (n) => '记录较长：仅列最近 ' + n + ' 步（共 ' + stats.stepCount + ' 步），回放 JSON 已省略；完整数据可在页面「导出盘面」获取。'
  const minimalNote = '记录较长：时间轴与回放 JSON 已省略（共 ' + stats.stepCount + ' 步）；完整数据可在页面「导出盘面」获取。'

  const makeResult = (body, meta) => {
    const url = urlOf(body)
    return {
      repo,
      label,
      title,
      body,
      url,
      urlLength: url.length,
      maxUrl,
      stateId,
      stats,
      timelineTotal: stats.stepCount,
      timelineShown: meta.timelineShown,
      replayIncluded: Boolean(meta.replayIncluded),
      replayOmitted: !meta.replayIncluded,
      truncated: Boolean(meta.truncated),
      stage: meta.stage,
      replayMin,
      replayPretty,
      replayBytes: replayMin.length,
      shortTitle,
    }
  }

  // 1) full record + replay JSON
  {
    const body = compose({ timelineMode: 'all', replay: true })
    const url = urlOf(body)
    if (url.length <= maxUrl) return makeResult(body, { replayIncluded: true, timelineShown: stats.stepCount, truncated: false, stage: 'full' })
  }
  // 2) full readable timeline, replay JSON omitted
  {
    const body = compose({ timelineMode: 'all', replay: false, note: REPLAY_OMITTED })
    const url = urlOf(body)
    if (url.length <= maxUrl) return makeResult(body, { replayIncluded: false, timelineShown: stats.stepCount, truncated: false, stage: 'no-replay' })
  }
  // 3) only the most recent N steps (binary search for the largest N that fits), replay omitted
  {
    let lo = 1
    let hi = Math.max(1, stats.stepCount - 1)
    let best = 0
    let bestBody = ''
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2)
      const body = compose({ timelineMode: 'recent', recentN: mid, replay: false, note: recentNote(mid) })
      if (urlOf(body).length <= maxUrl) { best = mid; bestBody = body; lo = mid + 1 } else { hi = mid - 1 }
    }
    if (best > 0) return makeResult(bestBody, { replayIncluded: false, timelineShown: best, truncated: true, stage: 'recent' })
  }
  // 4) minimal record (should always fit)
  {
    const body = compose({ timelineMode: 'none', replay: false, note: minimalNote })
    return makeResult(body, { replayIncluded: false, timelineShown: 0, truncated: true, stage: 'minimal' })
  }
}
