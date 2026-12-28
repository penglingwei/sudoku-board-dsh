/**
 * 导出文档生成（纯函数，无 DOM）：把当前盘面/记录整理成可复制、可下载的 Markdown + JSON。
 *
 * 背景：2026-12-26 曾做过「发记录 Issue / 发状态 Issue」（GitHub 预填新建 issue），
 * 用户当天 18:12 反馈「还是老老实实导出状态和记录吧，这个 issue 的方式不行」→ 撤掉 issue
 * 方案，回到纯本地导出（不跳 GitHub、不需要登录/网络）：
 *   - 导出状态：当前盘面 + 候选 + 标注 + 完整状态 JSON + 一句「想请教」求分析/提示
 *     （优先简单技巧 / 可能漏看的技巧；不直接给完整答案）→ 复制粘贴给助手，或下载 .md/.json。
 *   - 导出记录：题目/盘面/进度/标注/时间轴（撤销、回看未来步）+ 回放 JSON（可读 Markdown）；
 *     另配现有「导出盘面」自包含 JSON（完整 snapshot + 时间轴 + 历史，供 DSH 分析/校验）。
 *
 * 这里只生成文本/对象；剪贴板、下载、textarea 由 web/src/app.js 负责。
 */

/** Default 「想请教」 line for 导出状态 (editable in the textarea before copying). */
export const STATE_ASK = '请分析当前盘面并给下一步提示（优先简单技巧 / 我可能漏看的技巧）；不用直接给完整答案，也不用直接替我填数。'

const pad2 = (n) => String(n).padStart(2, '0')

/** Local `YYYY-MM-DD HH:mm（UTC+8）`; offset derived from the Date (so exports read naturally on the user's device). */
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

/** Stats derived from a snapshot + timeline (shared by both exports and the UI chips). */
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

function factsOf(opts) {
  const now = opts.now instanceof Date && !Number.isNaN(opts.now.getTime()) ? opts.now : new Date()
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
  return { now, puzzle, snapshot, entries, view, viewObj, sourceUrl, source, stats, board, annotations, stateId, timeText, dateText, shortTitle, puzzleInfo }
}

function tableRows(f, extraRows) {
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

function boardSection(f) {
  return ['**当前盘面**（1–9 已填/给定，0 为空）', '', '```text', ...f.board, '```', '']
}

function annotationsSection(f) {
  return f.annotations ? ['**标注**：' + f.annotations, ''] : []
}

/** Compact replay shared by 记录 Markdown (and kept in sync with the old issue replay shape). */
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

/**
 * 做题记录 Markdown（可读文档；用于「导出记录」的 .md 下载）：
 * 标题 / 表头 / 当前盘面 / 标注 / 时间轴（含撤销、未来步）/ 回放 JSON（compact：盘面+候选+标注+历史+时间轴）。
 * 返回 { title, markdown, replayJson, replayPretty, stats, stateId, shortTitle, filename }。
 */
export function buildRecordDoc(input) {
  const opts = input || {}
  const f = factsOf(opts)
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
    ...replayBase(f, 'sudoku-board/web-record@1'),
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
  const replayJson = JSON.stringify(replayObj)
  const replayPretty = JSON.stringify(replayObj, null, 2)

  const parts = []
  parts.push('## 做题记录 · ' + f.shortTitle)
  parts.push('')
  parts.push(...tableRows(f, ['| 时间轴 | ' + mdCell('共 ' + f.stats.stepCount + ' 步 · 当前第 ' + f.stats.currentStep + ' 步' + (f.stats.futureCount ? ' · 未来 ' + f.stats.futureCount + ' 步' : '')) + ' |']))
  parts.push('')
  parts.push(...boardSection(f))
  parts.push(...annotationsSection(f))
  if (steps.length > 0) {
    parts.push('**时间轴**（共 ' + f.stats.stepCount + ' 步 · 当前第 ' + f.stats.currentStep + ' 步' + (f.stats.futureCount ? ' · 未来 ' + f.stats.futureCount + ' 步' : '') + '）')
    parts.push('')
    parts.push(...steps.map((s) => s.n + '. ' + s.label + (s.future ? '（未来）' : '')))
    parts.push('')
  }
  // 续十九 (2026-12-28 晚 19:14 user): 「这些工具都在历史记录里，以后再分析删数的时候用了哪些工具，其实就不用猜了」
  // — logic-tool steps carry the button + the auto-detected technique names in their history label; list them
  // explicitly so a helper reading the exported record never has to guess which technique removed what.
  const toolSteps = []
  for (const s of steps) {
    const m = /^逻辑工具：(.+?)(?:（([^）]+)）)? → (.+)$/.exec(s.label)
    if (m) toolSteps.push({ step: s.n, tool: m[1], names: (m[2] || '').split('、').filter(Boolean), effect: m[3], future: s.future })
    else if (/^撤销：逻辑工具：/.test(s.label)) toolSteps.push({ step: s.n, undo: true, raw: s.label, future: s.future })
  }
  if (toolSteps.length) {
    parts.push('**逻辑工具记录**（每次点工具都自动记下「哪个键 + 判定了哪些技巧 + 删/填了什么」；分析删数时不用猜）')
    parts.push('')
    for (const t of toolSteps) {
      if (t.undo) parts.push('- 步骤 ' + t.step + '：' + t.raw + (t.future ? '（未来）' : ''))
      else parts.push('- 步骤 ' + t.step + '：工具 ' + t.tool + (t.names.length ? ' · 技巧 ' + t.names.join('、') : '') + ' → ' + t.effect + (t.future ? '（未来）' : ''))
    }
    parts.push('')
  }
  parts.push('**回放 JSON**（盘面 + 候选 + 标注 + 时间轴；可交给助手分析/校验）')
  parts.push('')
  parts.push('```json')
  parts.push(replayJson)
  parts.push('```')
  const markdown = parts.join('\n').trimEnd() + '\n'
  return { title, markdown, replayJson, replayPretty, stats: f.stats, stateId: f.stateId, shortTitle: f.shortTitle, filename: 'sudoku-record-' + (f.puzzle.id || 'puzzle') + '-' + (f.stateId || 'state') + '.md' }
}

/**
 * 题目状态导出（用于分析/提示）：
 *   message = STATE_ASK + Markdown（表头 / 当前盘面 / 候选 / 标注 / 状态 JSON）
 *   stateJson = 完整 snapshot（values/valuesText/candidates/colors/fills/links/candColors/twoNets/als/givens/...，
 *               去掉 history；另加 format/puzzleInfo/view）——与 DSH snapshot 兼容，可交给助手分析/校验。
 * 返回 { title, message, markdown, stateJson, stateJsonMin, stateJsonPretty, stats, candidateCells, stateId, shortTitle, filename }。
 */
export function buildStateExport(input) {
  const opts = input || {}
  const f = factsOf(opts)
  const { history: _history, ...snapRest } = f.snapshot || {}
  const stateObj = {
    format: 'sudoku-board/web-state@1',
    exportedAt: f.now.toISOString(),
    source: { app: 'sudoku-board-web', url: f.sourceUrl },
    puzzleInfo: f.puzzleInfo,
    ...snapRest,
    view: f.viewObj,
  }
  const stateJsonMin = JSON.stringify(stateObj)
  const stateJsonPretty = JSON.stringify(stateObj, null, 2)
  const cands = candidateList(f.snapshot)
  const candTotal = cands.length

  const parts = []
  parts.push('## 题目状态 · ' + f.shortTitle)
  parts.push('')
  parts.push(...tableRows(f, []))
  parts.push('')
  parts.push(...boardSection(f))
  if (candTotal === 0) {
    parts.push('**候选**：未标候选（建议先在页面点「全标候选」后再导出，分析更准）。')
    parts.push('')
  } else {
    parts.push('**候选**（' + candTotal + ' 格；`格: 数字…`）')
    parts.push('')
    parts.push('```text')
    parts.push(...cands.map((it) => it.cell + ': ' + it.digits.join(' ')))
    parts.push('```')
    parts.push('')
  }
  parts.push(...annotationsSection(f))
  parts.push('**状态 JSON**（完整 snapshot：盘面 + 候选 + 标注；可交给助手分析/校验）')
  parts.push('')
  parts.push('```json')
  parts.push(stateJsonMin)
  parts.push('```')
  const doc = parts.join('\n').trimEnd() + '\n'
  const message = STATE_ASK + '\n\n' + doc
  const title = '题目状态：' + f.shortTitle + ' · ' + f.stats.filled + '/81 · ' + f.dateText
  return {
    title,
    message,
    markdown: message,
    stateJson: stateObj,
    stateJsonMin,
    stateJsonPretty,
    stats: f.stats,
    candidateCells: candTotal,
    stateId: f.stateId,
    shortTitle: f.shortTitle,
    filename: 'sudoku-state-' + (f.puzzle.id || 'puzzle') + '-' + (f.stateId || 'state') + '.md',
    jsonFilename: 'sudoku-state-' + (f.puzzle.id || 'puzzle') + '-' + (f.stateId || 'state') + '.json',
  }
}
