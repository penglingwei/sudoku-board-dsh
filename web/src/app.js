/**
 * sudoku-board 独立网页入口（GitHub Pages）。
 *
 * 直接复用插件客户端 `client.js` 的 BoardCard（sidebarMode：常显工具条、无 tag 按钮、无置顶/同步），
 * 外层只提供：标题栏、关卡卡片选择器（多行多列 + 难度筛选）、题面导入（sudoku.coach 81 位 / 9 行网格）、本地进度/选区恢复。
 */
import React from 'react'
import * as ReactDOM from 'react-dom'
import { createRoot } from 'react-dom/client'
import '../../dsh/plugins/sudoku-board/client.js'
import { parsePuzzleText, parsePuzzleTextAsync } from './import.js'
import { BUILTIN_PUZZLES } from './puzzles.js'
import { issueRepoFor, buildIssueDraft } from './issue.js'

const h = React.createElement
const def = window.__sudokuDef
if (!def || typeof def.factory !== 'function') throw new Error('sudoku-board client module missing')
const mod = def.factory((name) => {
  if (name === 'react') return React
  if (name === 'react-dom') return ReactDOM
  throw new Error('unknown module required by sudoku-board client: ' + String(name))
})
const { BoardCard, parseSpec, clearDraft, makeSnapshot, editorToModel, createEditorState } = mod.__test

const STORE_KEY = 'sudoku-board-web:state:v1'
const PROGRESS_KEY = 'sudoku-board-web:progress:v1'
const SESSION = 'web'
const SCOPE = 'web'
const CUSTOM_ID = 'DIY'
const noop = () => {}

/** Best-effort clipboard write: async Clipboard API first, then a temporary textarea + execCommand. */
async function copyText(text) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(String(text))
      return true
    }
  } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea')
    ta.value = String(text)
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.left = '-9999px'
    ta.style.top = '0'
    document.body.appendChild(ta)
    ta.focus()
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  } catch { return false }
}

function loadStored() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {}
    const raw = window.localStorage.getItem(STORE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return {}
    const imported = parsed.imported && typeof parsed.imported === 'object'
      && parsed.imported.givens && typeof parsed.imported.givens === 'object'
      ? parsed.imported : null
    return { activeId: typeof parsed.activeId === 'string' ? parsed.activeId : '', imported }
  } catch { return {} }
}

/** Local per-puzzle progress cache (drives the "做过" marks in the level picker). */
function loadProgress() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {}
    const raw = window.localStorage.getItem(PROGRESS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out = {}
    for (const [id, v] of Object.entries(parsed)) {
      if (!v || typeof v !== 'object' || !v.edited) continue
      out[id] = {
        edited: true,
        filled: Number.isFinite(v.filled) ? Math.max(0, Math.min(81, Math.round(v.filled))) : 0,
        candidates: Number.isFinite(v.candidates) ? Math.max(0, Math.round(v.candidates)) : 0,
        updatedAt: Number.isFinite(v.updatedAt) ? v.updatedAt : 0,
      }
    }
    return out
  } catch { return {} }
}

function saveProgress(map) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(map))
    }
  } catch { /* ignore quota / privacy mode */ }
}

function puzzleSpec(p) {
  return { id: p.id, title: p.title, subtitle: p.subtitle, variant: 'classic', givens: p.givens }
}

function resolvePuzzle(p) {
  const spec = puzzleSpec(p)
  const model = parseSpec(JSON.stringify(spec))
  return { spec, model }
}

function shortTitle(p) {
  if (p.id === CUSTOM_ID) return '自定义题目'
  const short = String(p.title || '').replace(/^经典 9×9 · /, '')
    .replace(/^宗师练习 /, '宗师 ').replace(/^地狱练习 /, '地狱 ').replace(/^炼狱练习 /, '炼狱 ').replace(/^奇趣练习 /, '奇趣 ').replace(/^硬核练习 /, '硬核 ')
    .replace(/^大师练习 /, '大师 ').replace(/^挑战练习 /, '挑战 ').replace(/^进阶练习 /, '进阶 ').replace(/^中等练习 /, '中等 ')
  return short
}

function puzzleLabel(p) {
  if (p.id === CUSTOM_ID) return '自定义题目 · ' + String(p.givensCount) + ' 给定'
  return shortTitle(p) + ' · ' + p.id + ' · ' + String(p.givensCount) + ' 给定'
}

const LEVEL_ORDER = ['宗师', '地狱', '炼狱', '奇趣', '硬核', '自定义']
const LEVEL_TONE = { 宗师: 'zongshi', 地狱: 'diyu', 炼狱: 'lianyu', 奇趣: 'qiqi', 硬核: 'yinghe', 自定义: 'custom' }
const LEVEL_DOTS = { 宗师: 3, 地狱: 4, 炼狱: 5, 奇趣: 5, 硬核: 6, 大师: 2, 挑战: 2, 进阶: 1, 中等: 1 }

function levelTone(level) {
  return LEVEL_TONE[level] || 'other'
}

function difficultyDots(p) {
  if (p.id === CUSTOM_ID) return 0
  return LEVEL_DOTS[p.level] || 3
}

function makeImported(result) {
  return {
    id: CUSTOM_ID,
    title: '自定义题目',
    subtitle: '经典 9×9 · 3×3 宫 · ' + String(result.givensCount) + ' 给定',
    level: '自定义',
    givensCount: result.givensCount,
    givens: result.givens,
  }
}

function helpParagraphs() {
  return [
    h('p', { key: 'p-import' }, '从 sudoku.coach 导入：在盘面上按 ', h('kbd', null, 'Ctrl'), '+', h('kbd', null, 'C'), '（Copy Sudoku，压缩文本 SCv7_32_…）或 ', h('kbd', null, 'Ctrl'), '+', h('kbd', null, 'X'), '（Copy Sudoku (81 digits)），复制后点右上角「导入题目」粘贴并载入；也支持直接粘贴 81 位题面（1–9 为给定、0 或 . 为空格）与 9 行网格（空格/| 分隔；- 或 _ 也可表示空格）。'),
    h('p', { key: 'p-paste' }, '也可以直接在本页按 ', h('kbd', null, 'Ctrl'), '+', h('kbd', null, 'V'), ' 粘贴（81 位题面、9 行网格或 sudoku.coach 压缩文本）：识别成功会立即载入为自定义题目。'),
    h('p', { key: 'p-builtin' }, '本页自带 30 道高难题：宗师③–⑤、地狱①–⑤、炼狱①–②，10 道「奇趣」精选（Nx36–Nx45：每题一个看家技巧——鱼/翼/唯一矩形/四数组/双色链等，难度约地狱–炼狱），以及 10 道「硬核」题（Nx46–Nx55：按默认「全标 + 双值 + 自动1」开局验收——自动落子后已知数只 25–31、留 50+ 格，仍需 8–15 步硬技巧、0 步基础染色、无强制链/试数；均来自同一个题库，不含答案显示）。'),
    h('p', { key: 'p-picker' }, '选题目：点顶部关卡选择器会弹出关卡卡片列表（多行多列，按难度/系列「宗师 / 地狱 / 炼狱 / 奇趣 / 硬核 / 自定义」筛选）；点击卡片立即切换题目。题目后续增多时列表自动换行并在弹窗内滚动，不需要展开下拉长列表。做过的题会在卡片上标「做过」并显示已填/候选进度（本地缓存；重做回到题目最初后标注消失）。'),
    h('p', { key: 'p-export' }, '导出盘面：点右上角「导出盘面」，会把当前盘面、标注、时间轴记录（含撤销/回看/灰色未来节点）打包成与 DSH snapshot 同结构的自包含 JSON；点「复制给我分析」后直接粘贴到对话里说「分析校验」即可。需要逐步骤复核时可勾选「附带每步完整状态」。'),
    h('p', { key: 'p-issue' }, '发记录 / 发状态：右上角有两个按钮，都会打开已预填标题、正文和标签的 GitHub 新建 issue 页面（用当前浏览器登录的 GitHub 账号点「Submit new issue」发布）。「发记录 Issue」= 做题记录：题目、当前盘面、进度、标注、时间轴（撤销/回看/未来步）与回放 JSON，标签「做题记录」；「发状态 Issue」= 题目状态：当前盘面、候选、标注、状态 JSON，并附一句「想请教」——请分析当前盘面并给下一步提示（优先简单技巧/可能漏看的技巧，不要直接给完整答案），标签「题目状态」，适合卡住时发出来求分析/提示（不含时间轴）。GitHub Pages 是纯静态页，不能直接调用 GitHub API（浏览器里的登录态不能跨站使用），所以需要你在 GitHub 页面点一次提交；未登录会先跳到登录页。目标仓库默认是当前站点所在仓库（本地/自定义域名回退 penglingwei/sudoku-board-dsh，可用 ?issueRepo=owner/repo 覆盖），需要当前账号有写权限；若从主屏独立窗口打开时跳转 GitHub 显示未登录，可先在 Safari 登录 GitHub 或从 Safari 标签页打开本页再发。记录太长时会自动省略 JSON / 截断列表（完整数据可在「导出盘面」获取；省略 JSON 时会同时尝试把它复制到剪贴板，可直接粘贴到 issue 末尾）。'),
    h('p', { key: 'p-keys' }, '工具栏：', h('kbd', null, 'Q'), ' 填数 · ', h('kbd', null, 'W'), ' 候选 · ', h('kbd', null, 'E'), ' 着色 · ', h('kbd', null, 'H'), ' 高亮 · ', h('kbd', null, 'L'), ' 链 · ', h('kbd', null, 'K'), ' 候选色 · ', h('kbd', null, 'T'), ' 双色 · ', h('kbd', null, 'A'), ' ALS；', h('kbd', null, 'N'), ' 自动1 · ', h('kbd', null, 'B'), ' 双值 · ', h('kbd', null, 'Z'), ' 撤销 · ', h('kbd', null, 'Esc'), ' 取消选区/多选。'),
    h('p', { key: 'p-save', className: 'muted' }, '进度自动保存在本机浏览器（localStorage）；换题不丢、刷新可继续；每题可用工具条里的「重做」回到题目最初。题面与编辑不会上传；本页为静态站点，无后端。'),
  ]
}

function App() {
  const initial = React.useMemo(loadStored, [])
  const [imported, setImported] = React.useState(initial.imported || null)
  const [activeId, setActiveId] = React.useState(() => {
    const a = initial.activeId
    if (a === CUSTOM_ID && initial.imported) return CUSTOM_ID
    if (BUILTIN_PUZZLES.some((p) => p.id === a)) return a
    return BUILTIN_PUZZLES[0].id
  })
  const [nonce, setNonce] = React.useState(0)
  const [status, setStatus] = React.useState('')
  const [importOpen, setImportOpen] = React.useState(false)
  const [helpOpen, setHelpOpen] = React.useState(false)
  const [importText, setImportText] = React.useState('')
  const [importErrors, setImportErrors] = React.useState([])
  const [exportOpen, setExportOpen] = React.useState(false)
  const [exportIncludeStates, setExportIncludeStates] = React.useState(false)
  const [exportInfo, setExportInfo] = React.useState(null)
  const [exportCopied, setExportCopied] = React.useState(false)
  const [exportError, setExportError] = React.useState('')
  const [issueFallback, setIssueFallback] = React.useState(null)
  const [pickerOpen, setPickerOpen] = React.useState(false)
  const [pickerFilter, setPickerFilter] = React.useState('all')
  const [progress, setProgress] = React.useState(loadProgress)
  const importTextareaRef = React.useRef(null)
  const exportTextareaRef = React.useRef(null)
  const pickerSelectedRef = React.useRef(null)
  const liveStateRef = React.useRef(null)
  const progressRef = React.useRef(progress)
  progressRef.current = progress
  const activeIdRef = React.useRef('')
  const handleEditorState = React.useCallback((state) => {
    liveStateRef.current = state
    const id = activeIdRef.current
    if (!id) return
    const edited = Boolean(state && state.edited)
    const st = state && state.displayModel && state.displayModel.state
    const filled = st && Number.isFinite(st.filled) ? st.filled : 0
    const candidates = st && Number.isFinite(st.candidateCells) ? st.candidateCells : 0
    const prev = progressRef.current[id]
    if (edited) {
      if (prev && prev.edited && prev.filled === filled && prev.candidates === candidates) return
      const next = { ...progressRef.current, [id]: { edited: true, filled, candidates, updatedAt: Date.now() } }
      progressRef.current = next
      setProgress(next)
      saveProgress(next)
    } else if (prev) {
      const next = { ...progressRef.current }
      delete next[id]
      progressRef.current = next
      setProgress(next)
      saveProgress(next)
    }
  }, [])
  const clearProgressFor = React.useCallback((id) => {
    if (!progressRef.current[id]) return
    const next = { ...progressRef.current }
    delete next[id]
    progressRef.current = next
    setProgress(next)
    saveProgress(next)
  }, [])

  const puzzles = React.useMemo(() => (imported ? [...BUILTIN_PUZZLES, imported] : BUILTIN_PUZZLES), [imported])
  const active = puzzles.find((p) => p.id === activeId) || puzzles[0]
  activeIdRef.current = active.id
  const levelCounts = React.useMemo(() => {
    const counts = {}
    for (const p of puzzles) counts[p.level || '题目'] = (counts[p.level || '题目'] || 0) + 1
    return counts
  }, [puzzles])
  const pickerLevels = React.useMemo(() => LEVEL_ORDER.filter((level) => levelCounts[level] > 0), [levelCounts])
  const attemptedCount = React.useMemo(
    () => puzzles.reduce((n, p) => n + (progress[p.id] && progress[p.id].edited ? 1 : 0), 0),
    [puzzles, progress],
  )
  const pickerFiltered = React.useMemo(
    () => {
      if (pickerFilter === 'all') return puzzles
      if (pickerFilter === '做过') return puzzles.filter((p) => progress[p.id] && progress[p.id].edited)
      return puzzles.filter((p) => (p.level || '') === pickerFilter)
    },
    [puzzles, pickerFilter, progress],
  )
  const parsed = React.useMemo(() => {
    try { return { ok: true, ...resolvePuzzle(active) } } catch (err) { return { ok: false, error: String(err && err.message ? err.message : err) } }
  }, [active])

  React.useEffect(() => {
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify({ v: 1, activeId: active.id, imported })) } catch { /* ignore quota */ }
  }, [active.id, imported])

  // Transient toast: never part of the page flow (desktop stays a single-screen workspace).
  React.useEffect(() => {
    if (!status) return undefined
    const t = setTimeout(() => setStatus(''), 4600)
    return () => clearTimeout(t)
  }, [status])

  React.useEffect(() => {
    if (!importOpen && !helpOpen && !exportOpen && !pickerOpen && !issueFallback) return undefined
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      if (pickerOpen) setPickerOpen(false)
      else if (exportOpen) setExportOpen(false)
      else if (importOpen) setImportOpen(false)
      else if (helpOpen) setHelpOpen(false)
      else if (issueFallback) setIssueFallback(null)
    }
    window.addEventListener('keydown', onKey)
    const t = importOpen
      ? setTimeout(() => { try { importTextareaRef.current && importTextareaRef.current.focus() } catch { /* ignore */ } }, 30)
      : null
    return () => { window.removeEventListener('keydown', onKey); clearTimeout(t) }
  }, [importOpen, helpOpen, exportOpen, pickerOpen, issueFallback])

  // Move focus into the level-card dialog (selected card, or the dialog itself) when it opens.
  React.useEffect(() => {
    if (!pickerOpen) return undefined
    const t = setTimeout(() => {
      try {
        const el = pickerSelectedRef.current
        if (el && typeof el.focus === 'function') el.focus({ preventScroll: true })
      } catch { /* ignore */ }
    }, 40)
    return () => clearTimeout(t)
  }, [pickerOpen])

  /** 解析并载入自定义题（含 sudoku.coach 压缩文本解压）；返回 {ok, errors} 供弹窗显示错误。 */
  const runImport = React.useCallback(async (raw) => {
    const result = await parsePuzzleTextAsync(raw)
    if (!result.ok) return { ok: false, errors: result.errors || ['题面无法识别。'] }
    const p = makeImported(result)
    let resolved
    try { resolved = resolvePuzzle(p) } catch (err) { return { ok: false, errors: [String(err && err.message ? err.message : err)] } }
    try { clearDraft(resolved.model, SESSION, SCOPE + ':' + CUSTOM_ID) } catch { /* ignore */ }
    clearProgressFor(CUSTOM_ID)
    setImported(p)
    setActiveId(CUSTOM_ID)
    setNonce((n) => n + 1)
    setImportOpen(false)
    setImportText('')
    setImportErrors([])
    const note = result.warnings && result.warnings.length ? '（' + result.warnings.join('；') + '）' : ''
    const from = result.format === 'sudoku.coach' ? ' · sudoku.coach 文本' : ''
    setStatus('已载入自定义题目 · ' + String(result.givensCount) + ' 给定' + from + note)
    return { ok: true, warnings: result.warnings || [] }
  }, [clearProgressFor])

  const runImportRef = React.useRef(runImport)
  runImportRef.current = runImport

  // 全局粘贴：不在输入框内直接 Ctrl+V sudoku.coach 81 位题面即可载入（弹窗内仍走「载入题面」按钮）。
  React.useEffect(() => {
    const onPaste = (e) => {
      const target = e.target
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.isContentEditable)) return
      const text = (e.clipboardData || window.clipboardData) ? (e.clipboardData || window.clipboardData).getData('text') : ''
      if (!text || text.length > 20000) return
      const maybe = parsePuzzleText(text).ok || /SCv\d+_|32_[0-9a-v]{16,}/.test(text)
      if (!maybe) return
      e.preventDefault()
      runImportRef.current(text).then((out) => {
        if (!out.ok) setStatus('粘贴内容未载入：' + out.errors[0])
      })
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  const openImport = () => {
    setImportText('')
    setImportErrors([])
    setImportOpen(true)
  }
  const submitImport = async (e) => {
    if (e && e.preventDefault) e.preventDefault()
    const out = await runImport(importText)
    if (!out.ok) setImportErrors(out.errors || ['题面无法识别。'])
  }
  const openPicker = () => {
    setPickerFilter('all')
    setPickerOpen(true)
    setImportOpen(false)
    setHelpOpen(false)
    setExportOpen(false)
  }
  const choosePuzzle = (p) => {
    if (p.id !== active.id) {
      setActiveId(p.id)
      setStatus('已切换：' + shortTitle(p) + ' · ' + p.id)
    }
    setPickerOpen(false)
  }
  const randomPuzzle = () => {
    const pool = BUILTIN_PUZZLES.filter((p) => p.id !== active.id)
    const pick = pool[Math.floor(Math.random() * pool.length)] || BUILTIN_PUZZLES[0]
    setActiveId(pick.id)
    setStatus('随机换题：' + puzzleLabel(pick))
  }

  /**
   * Build a self-contained export: DSH-snapshot-compatible fields for the current board
   * plus the complete timeline (active path + gray future nodes) and optional per-step
   * full states. The web page cannot write to the DSH Host snapshot store, so the exported
   * text carries everything needed for analyze/validate directly.
   */
  const buildExport = React.useCallback((includeStates) => {
    const live = liveStateRef.current
    const baseModel = parsed.model
    const matches = Boolean(live && live.base && live.base.state && live.base.state.stateId === baseModel.state.stateId)
    const base = matches ? live.base : baseModel
    const editor = matches ? live.editor : createEditorState(baseModel)
    const display = matches && live.displayModel ? live.displayModel : editorToModel(base, editor)
    const rawHistory = matches && live.history && Array.isArray(live.history.entries) && live.history.entries.length
      ? live.history
      : { entries: [{ label: '开始', kind: 'start', state: createEditorState(baseModel) }], current: 0 }
    const entries = rawHistory.entries
    const current = Math.max(0, Math.min(entries.length - 1, Number(rawHistory.current) || 0))
    const selectedCells = matches && Array.isArray(live.selectedCells) ? live.selectedCells.slice() : []
    const multiMode = matches ? Boolean(live.multiMode) : false
    const snap = makeSnapshot(base, editor, display, 'analyze', rawHistory, { selection: selectedCells, multi: multiMode })
    const historyMeta = snap.history || {
      nodes: entries.slice(0, current + 1).map((entry) => String((entry && entry.label) || '修改')),
      current,
    }
    const timelineEntries = entries.map((entry, index) => {
      const kind = entry && entry.kind === 'undo' ? 'undo' : entry && entry.kind === 'start' ? 'start' : 'edit'
      const out = { i: index, label: String((entry && entry.label) || '修改'), kind, future: index > current }
      if (entry && entry.of !== undefined) out.of = String(entry.of)
      try {
        const model = editorToModel(base, (entry && entry.state) || {})
        out.stateId = model.state.stateId
        out.filled = model.state.filled
        out.candidateCells = model.state.candidateCells
        out.summary = model.state.summary
      } catch { /* keep label-only info if a state is unavailable */ }
      return out
    })
    const exportObj = {
      format: 'sudoku-board/web-export@1',
      exportedAt: new Date().toISOString(),
      source: {
        app: 'sudoku-board-web',
        url: typeof location !== 'undefined' ? location.origin + location.pathname : '',
        includesTimelineStates: Boolean(includeStates),
      },
      note: '网页版导出的自包含盘面快照，字段与 DSH sudoku-board snapshot 一致。history 是当前有效路径（含撤销）；timeline 含全部节点（future=true 为回看后保留的灰色未来节点）；view 是导出时的选区/工具等查看态。请按 analyze 校验当前盘面与历史。',
      ...snap,
      history: historyMeta,
      timeline: {
        total: entries.length,
        current,
        futureCount: Math.max(0, entries.length - 1 - current),
        entries: timelineEntries,
      },
      view: {
        mode: matches ? live.mode : 'highlight',
        selectedCells,
        multiMode,
        highlightDigit: matches ? live.highlightDigit : 0,
        edited: matches ? Boolean(live.edited) : Boolean(snap.edited),
      },
    }
    if (includeStates) {
      exportObj.timelineStates = {
        note: '按 timeline.entries 同索引排列的每步完整 editor state（values/fresh/candidates/fills/borders/links/candColors/twoNets/als/assumptions），用于逐步骤复核与重放。',
        entries: entries.map((entry, index) => ({
          i: index,
          label: String((entry && entry.label) || '修改'),
          kind: entry && entry.kind === 'undo' ? 'undo' : entry && entry.kind === 'start' ? 'start' : 'edit',
          state: entry && entry.state ? entry.state : null,
        })),
      }
    }
    const raw = JSON.stringify(exportObj, null, 2)
    const message = '请分析校验以下网页版导出的数独盘面（含历史记录）：\n\n```sudoku-board-export\n' + raw + '\n```\n'
    return {
      raw,
      message,
      stateId: snap.stateId,
      title: snap.title || active.title,
      summary: snap.summary,
      steps: Math.max(0, entries.length - 1),
      current,
      futureCount: Math.max(0, entries.length - 1 - current),
      size: new Blob([message]).size,
      rawSize: new Blob([raw]).size,
    }
  }, [parsed, active])

  const refreshExport = React.useCallback((includeStates) => {
    const info = buildExport(includeStates)
    setExportInfo(info)
    setExportCopied(false)
    setExportError('')
    return info
  }, [buildExport])
  const openExport = () => {
    setExportIncludeStates(false)
    setExportOpen(true)
    refreshExport(false)
  }
  const toggleExportStates = (checked) => {
    setExportIncludeStates(checked)
    refreshExport(checked)
  }
  const copyExport = async () => {
    if (!exportInfo) return
    let ok = false
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(exportInfo.message)
        ok = true
      }
    } catch { ok = false }
    if (!ok) {
      try {
        const ta = exportTextareaRef.current
        if (ta) { ta.focus(); ta.select(); ok = document.execCommand('copy') }
      } catch { ok = false }
    }
    if (ok) {
      setExportCopied(true)
      setExportError('')
      try { setTimeout(() => setExportCopied(false), 2600) } catch { /* ignore */ }
    } else {
      setExportError('自动复制失败：请在文本框内全选（Ctrl/Cmd+A）后手动复制。')
      try { exportTextareaRef.current && exportTextareaRef.current.select() } catch { /* ignore */ }
    }
  }
  const downloadExport = () => {
    if (!exportInfo) return
    try {
      const blob = new Blob([exportInfo.raw], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'sudoku-export-' + active.id + '-' + exportInfo.stateId + '.json'
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1500)
    } catch (err) {
      setExportError('下载失败：' + String(err && err.message ? err.message : err))
    }
  }

  /**
   * Assemble the current solving record for 「发 Issue」: same live snapshot/timeline the
   * export modal uses, turned into a Markdown issue body + prefilled GitHub new-issue URL.
   */
  const buildIssueDraftNow = React.useCallback((kind) => {
    const live = liveStateRef.current
    const baseModel = parsed.model
    const matches = Boolean(live && live.base && live.base.state && live.base.state.stateId === baseModel.state.stateId)
    const base = matches ? live.base : baseModel
    const editor = matches ? live.editor : createEditorState(baseModel)
    const display = matches && live.displayModel ? live.displayModel : editorToModel(base, editor)
    const rawHistory = matches && live.history && Array.isArray(live.history.entries) && live.history.entries.length
      ? live.history
      : { entries: [{ label: '开始', kind: 'start', state: createEditorState(baseModel) }], current: 0 }
    const entries = rawHistory.entries
    const current = Math.max(0, Math.min(entries.length - 1, Number(rawHistory.current) || 0))
    const selectedCells = matches && Array.isArray(live.selectedCells) ? live.selectedCells.slice() : []
    const multiMode = matches ? Boolean(live.multiMode) : false
    const snap = makeSnapshot(base, editor, display, 'analyze', rawHistory, { selection: selectedCells, multi: multiMode })
    const sourceUrl = typeof location !== 'undefined' ? location.origin + location.pathname : ''
    return buildIssueDraft({
      kind: kind === 'state' ? 'state' : 'record',
      repo: issueRepoFor(typeof location !== 'undefined' ? location : {}),
      puzzle: {
        id: active.id,
        title: active.title,
        shortTitle: shortTitle(active),
        level: active.level || '',
        givensCount: active.givensCount,
        source: active.id === CUSTOM_ID ? 'custom' : 'builtin',
      },
      snapshot: snap,
      entries: entries.map((entry) => ({
        label: String((entry && entry.label) || '修改'),
        kind: entry && entry.kind === 'undo' ? 'undo' : entry && entry.kind === 'start' ? 'start' : 'edit',
        of: entry && entry.of !== undefined ? String(entry.of) : undefined,
      })),
      current,
      view: {
        mode: matches ? live.mode : 'highlight',
        selectedCells,
        multiMode,
        highlightDigit: matches ? live.highlightDigit : 0,
        edited: matches ? Boolean(live.edited) : Boolean(snap.edited),
      },
      sourceUrl,
      now: new Date(),
    })
  }, [parsed, active])

  /**
   * 「发记录 / 发状态」: build the issue draft synchronously (kind = 'record' | 'state') and open
   * the prefilled GitHub new-issue page in a new tab (the click's user activation lets the browser
   * open it; the browser's GitHub login is used on GitHub's side). If a popup blocker returns
   * null, show a fallback dialog with the link.
   */
  const openIssue = (kind) => {
    if (!parsed.ok) return
    const k = kind === 'state' ? 'state' : 'record'
    let draft
    try { draft = buildIssueDraftNow(k) } catch (err) {
      setStatus('生成' + (k === 'state' ? '题目状态' : '做题记录') + '失败：' + String(err && err.message ? err.message : err))
      return
    }
    let win = null
    try { win = window.open(draft.url, '_blank') } catch { win = null }
    if (!win) { setIssueFallback(draft); return }
    try { win.opener = null } catch { /* ignore */ }
    const kindName = draft.kind === 'state' ? '题目状态' : '做题记录'
    const jsonName = draft.kind === 'state' ? '状态 JSON' : '回放 JSON'
    const baseMsg = '已打开 GitHub 新建 Issue（' + kindName + '）：用当前浏览器登录的 GitHub 账号点 Submit 发布。'
    if (draft.replayOmitted) {
      copyText(draft.replayPretty).then((ok) => {
        setStatus(ok
          ? baseMsg + '记录较长：正文已省略' + jsonName + '，完整' + jsonName + '已复制到剪贴板，可粘贴到 issue 末尾。'
          : baseMsg + '记录较长：正文已省略' + jsonName + '，完整数据可在「导出盘面」获取。')
      }).catch(() => setStatus(baseMsg + '记录较长：正文已省略' + jsonName + '，完整数据可在「导出盘面」获取。'))
    } else {
      setStatus(baseMsg)
    }
  }

  const board = parsed.ok
    ? h(BoardCard, {
      key: active.id + ':' + String(nonce),
      model: parsed.model,
      sessionId: SESSION,
      draftScope: SCOPE + ':' + active.id,
      pinEnabled: false,
      liveSync: false,
      sidebarMode: true,
      webPanel: true,
      largeControls: false,
      onEditorState: handleEditorState,
      insertBoardTag: noop,
      inputActions: {},
      onTagSyncStart: noop,
      onTagSyncCancel: noop,
    })
    : h('div', { className: 'board-error' }, '题目载入失败：' + String(parsed.error || '未知错误'))

  return h('div', { className: 'app' },
    h('header', { className: 'app-header' },
      h('div', { className: 'brand' },
        h('div', { className: 'brand-mark', 'aria-hidden': 'true' }, '数'),
        h('h1', null, '数独'),
      ),
      h('div', { className: 'controls' },
        h('button', {
          type: 'button',
          className: 'level-trigger level-tone-' + levelTone(active.level),
          'data-web-puzzle-picker': '',
          'data-web-puzzle-id': active.id,
          'aria-haspopup': 'dialog',
          'aria-expanded': pickerOpen ? 'true' : 'false',
          'aria-label': '选择题目：当前 ' + shortTitle(active) + ' · ' + active.id,
          onClick: openPicker,
          title: '选择题目（关卡卡片列表）',
        },
          h('span', { className: 'level-trigger-dot', 'aria-hidden': 'true' }),
          h('span', { className: 'level-trigger-title' }, shortTitle(active)),
          h('span', { className: 'level-trigger-meta' }, active.id + ' · ' + String(active.givensCount) + ' 给定'),
          h('span', { className: 'level-trigger-chevron', 'aria-hidden': 'true' }),
        ),
        h('button', { type: 'button', className: 'btn btn-ghost', onClick: randomPuzzle, title: '随机换一道内置题' }, h('span', { className: 'btn-full' }, '随机一题'), h('span', { className: 'btn-short' }, '随机')),
        h('button', { type: 'button', className: 'btn btn-ghost help-open', 'data-web-help-open': '', onClick: () => setHelpOpen(true), title: '使用说明与快捷键' }, '说明'),
        h('button', { type: 'button', className: 'btn btn-ghost export-open', 'data-web-export-open': '', disabled: !parsed.ok, onClick: openExport, title: '导出当前盘面 + 历史记录（发给助手分析/校验）' }, h('span', { className: 'btn-full' }, '导出盘面'), h('span', { className: 'btn-short' }, '导出')),
        h('button', { type: 'button', className: 'btn btn-ghost issue-open', 'data-web-issue-open': '', 'data-web-issue-kind': 'record', disabled: !parsed.ok, onClick: () => openIssue('record'), title: '发记录 Issue：把做题记录（时间轴/回放 JSON）发成 GitHub Issue（打开已预填的新建 issue 页面；用当前浏览器登录的 GitHub 账号提交）' }, h('span', { className: 'btn-full' }, '发记录 Issue'), h('span', { className: 'btn-short' }, '发记录')),
        h('button', { type: 'button', className: 'btn btn-ghost issue-open', 'data-web-issue-open': '', 'data-web-issue-kind': 'state', disabled: !parsed.ok, onClick: () => openIssue('state'), title: '发状态 Issue：把当前题目状态（盘面/候选/标注 + 求分析/提示）发成 GitHub Issue（打开已预填的新建 issue 页面；用当前浏览器登录的 GitHub 账号提交）' }, h('span', { className: 'btn-full' }, '发状态 Issue'), h('span', { className: 'btn-short' }, '发状态')),
        h('button', { type: 'button', className: 'btn btn-primary', 'data-web-import-open': '', onClick: openImport, title: '粘贴 sudoku.coach 题面或 9 行网格' }, h('span', { className: 'btn-full' }, '导入题目'), h('span', { className: 'btn-short' }, '导入')),
      ),
    ),
    status ? h('div', { className: 'status', role: 'status' }, status) : null,
    h('main', { className: 'main' },
      parsed.ok
        ? h('div', { className: 'board-host', 'data-web-board-host': '' }, board)
        : board,
      h('p', { className: 'save-hint' }, '进度自动保存在本机浏览器（localStorage）；换题不丢，刷新可继续；每题可用工具条里的「重做」回到题目最初。'),
      h('details', { className: 'help' },
        h('summary', null, '使用说明 · 导入 sudoku.coach 题面 · 快捷键'),
        h('div', { className: 'help-body' }, helpParagraphs()),
      ),
    ),
    h('footer', { className: 'app-footer' },
      h('span', null, 'Sudoku Board · 开源静态页'),
      h('span', null, '内置 30 题 · 支持 sudoku.coach 题面导入'),
    ),
    pickerOpen ? h('div', {
      className: 'modal-backdrop picker-backdrop', 'data-web-picker-modal': '',
      onMouseDown: (e) => { if (e.target === e.currentTarget) setPickerOpen(false) },
    },
      h('div', { className: 'modal modal-picker', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'picker-title' },
        h('div', { className: 'picker-head' },
          h('div', { className: 'picker-head-text' },
            h('p', { className: 'picker-eyebrow' }, '题目库'),
            h('h2', { id: 'picker-title' }, '选择关卡'),
            h('p', { className: 'picker-sub' }, '共 ' + String(puzzles.length) + ' 道题' + (levelCounts['自定义'] ? '（含 ' + String(levelCounts['自定义']) + ' 道自定义）' : '') + (attemptedCount ? ' · 做过 ' + String(attemptedCount) + ' 道' : '') + (pickerFilter === '奇趣' ? ' · 奇趣 = 技巧看点精选（鱼/翼/唯一矩形/四数组/双色链…），点击卡片切换' : pickerFilter === '硬核' ? ' · 硬核 = 按默认 全标+双值+自动1 开局验收：自动落子后已知数 25–31、仍需 8–15 步硬技巧、0 步基础染色，点击卡片切换' : ' · 按难度/系列筛选，点击卡片切换')),
          ),
          h('button', { type: 'button', className: 'modal-close', 'aria-label': '关闭', onClick: () => setPickerOpen(false) }, '×'),
        ),
        h('div', { className: 'picker-filters', role: 'group', 'aria-label': '按难度筛选' },
          h('button', {
            type: 'button',
            className: 'picker-chip' + (pickerFilter === 'all' ? ' is-active' : ''),
            'aria-pressed': pickerFilter === 'all',
            'data-web-picker-filter': 'all',
            onClick: () => setPickerFilter('all'),
          }, '全部', h('span', { className: 'picker-chip-count' }, String(puzzles.length))),
          attemptedCount > 0 ? h('button', {
            key: 'attempted',
            type: 'button',
            className: 'picker-chip picker-chip-attempted' + (pickerFilter === '做过' ? ' is-active' : ''),
            'aria-pressed': pickerFilter === '做过',
            'data-web-picker-filter': '做过',
            onClick: () => setPickerFilter('做过'),
          },
            h('span', { className: 'picker-chip-dot', 'aria-hidden': 'true' }),
            '做过',
            h('span', { className: 'picker-chip-count' }, String(attemptedCount)),
          ) : null,
          pickerLevels.map((level) => h('button', {
            key: level,
            type: 'button',
            className: 'picker-chip picker-chip-level level-tone-' + levelTone(level) + (pickerFilter === level ? ' is-active' : ''),
            'aria-pressed': pickerFilter === level,
            'data-web-picker-filter': level,
            onClick: () => setPickerFilter(level),
          },
            h('span', { className: 'picker-chip-dot', 'aria-hidden': 'true' }),
            level,
            h('span', { className: 'picker-chip-count' }, String(levelCounts[level] || 0)),
          )),
        ),
        h('div', { className: 'picker-scroll', 'data-web-picker-scroll': '' },
          h('div', { className: 'level-grid', 'data-web-picker-grid': '', role: 'group', 'aria-label': '题目列表' },
            pickerFiltered.map((p) => {
              const selected = p.id === active.id
              const tone = levelTone(p.level)
              const dots = difficultyDots(p)
              const prog = progress[p.id]
              const attempted = Boolean(prog && prog.edited)
              const filled = attempted ? prog.filled : p.givensCount
              const candidates = attempted ? prog.candidates : 0
              const pct = attempted ? Math.max(0, Math.min(100, Math.round((filled / 81) * 100))) : 0
              return h('button', {
                key: p.id,
                type: 'button',
                className: 'level-card level-tone-' + tone + (selected ? ' is-selected' : '') + (attempted ? ' is-attempted' : ''),
                'data-web-picker-card': '',
                'data-puzzle-id': p.id,
                'data-level': p.level || '',
                'data-attempted': attempted ? 'true' : undefined,
                'data-progress-filled': attempted ? String(filled) : undefined,
                'data-progress-candidates': attempted ? String(candidates) : undefined,
                'aria-current': selected ? 'true' : undefined,
                'aria-label': shortTitle(p) + ' · ' + p.id + ' · ' + String(p.givensCount) + ' 给定' + (attempted ? ' · 做过，已填 ' + String(filled) + '/81' + (candidates ? '，候选 ' + String(candidates) : '') : '') + (selected ? '（当前）' : ''),
                ref: selected ? pickerSelectedRef : undefined,
                onClick: () => choosePuzzle(p),
              },
                h('span', { className: 'level-card-top' },
                  h('span', { className: 'level-card-id' }, p.id),
                  h('span', { className: 'level-card-top-right' },
                    attempted ? h('span', { className: 'level-card-flag' }, '做过') : null,
                    selected ? h('span', { className: 'level-card-check', 'aria-hidden': 'true' }, '✓') : null,
                  ),
                ),
                h('span', { className: 'level-card-main' },
                  h('span', { className: 'level-card-title' }, shortTitle(p)),
                  dots ? h('span', { className: 'level-card-dots', 'aria-hidden': 'true' },
                    Array.from({ length: Math.max(5, dots) }, (_, i) => h('span', { key: i, className: 'level-dot' + (i < dots ? ' is-on' : '') })),
                  ) : null,
                ),
                h('span', { className: 'level-card-meta' }, attempted
                  ? '已填 ' + String(filled) + '/81' + (candidates ? ' · 候选 ' + String(candidates) : '')
                  : String(p.givensCount) + ' 给定 · 经典 9×9'),
                attempted ? h('span', { className: 'level-card-progress', 'aria-hidden': 'true', style: { width: pct + '%' } }) : null,
              )
            }),
          ),
        ),
        h('div', { className: 'picker-foot' },
          h('span', { className: 'picker-foot-hint' }, '进度自动保存在本机 · 换题不丢'),
          h('button', {
            type: 'button',
            className: 'btn btn-ghost picker-random',
            'data-web-picker-random': '',
            onClick: () => { randomPuzzle(); setPickerOpen(false) },
          }, '随机一题'),
        ),
      ),
    ) : null,
    importOpen ? h('div', {
      className: 'modal-backdrop', 'data-web-import-modal': '',
      onMouseDown: (e) => { if (e.target === e.currentTarget) setImportOpen(false) },
    },
      h('div', { className: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'import-title' },
        h('div', { className: 'modal-head' },
          h('h2', { id: 'import-title' }, '导入题目'),
          h('button', { type: 'button', className: 'modal-close', 'aria-label': '关闭', onClick: () => setImportOpen(false) }, '×'),
        ),
        h('p', { className: 'modal-desc' }, '粘贴 sudoku.coach 题面：盘面 Ctrl+C（压缩文本 SCv7_32_…）或 Ctrl+X（Copy Sudoku (81 digits)）；也支持 81 位题面串 / 9 行网格。1–9 为给定，0 / . / - / _ 为空格。'),
        h('form', { onSubmit: submitImport },
          h('textarea', {
            ref: importTextareaRef,
            className: 'import-textarea',
            'data-web-import-textarea': '',
            value: importText,
            onChange: (e) => { setImportText(e.target.value); if (importErrors.length) setImportErrors([]) },
            rows: 7,
            spellCheck: false,
            placeholder: '例（sudoku.coach Ctrl+C 压缩文本）：\nSCv7_32_…（整段粘贴即可）\n\n或 81 位题面 / 9 行网格：\n...4.....\n........8\n..5......',
            onKeyDown: (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') submitImport(e) },
          }),
          importErrors.length ? h('div', { className: 'import-errors', role: 'alert' }, importErrors.map((msg, i) => h('div', { key: 'err:' + String(i) }, msg))) : null,
          h('div', { className: 'modal-actions' },
            h('button', { type: 'button', className: 'btn btn-ghost', onClick: () => setImportOpen(false) }, '取消'),
            h('button', { type: 'submit', className: 'btn btn-primary', 'data-web-import-submit': '', disabled: !importText.trim() }, '载入题面'),
          ),
        ),
      ),
    ) : null,
    helpOpen ? h('div', {
      className: 'modal-backdrop', 'data-web-help-modal': '',
      onMouseDown: (e) => { if (e.target === e.currentTarget) setHelpOpen(false) },
    },
      h('div', { className: 'modal modal-help', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'help-title' },
        h('div', { className: 'modal-head' },
          h('h2', { id: 'help-title' }, '使用说明 · 快捷键'),
          h('button', { type: 'button', className: 'modal-close', 'aria-label': '关闭', onClick: () => setHelpOpen(false) }, '×'),
        ),
        h('div', { className: 'help-body help-modal-body' }, helpParagraphs()),
        h('div', { className: 'modal-actions' },
          h('button', { type: 'button', className: 'btn btn-primary', onClick: () => setHelpOpen(false) }, '知道了'),
        ),
      ),
    ) : null,
    exportOpen && exportInfo ? h('div', {
      className: 'modal-backdrop', 'data-web-export-modal': '',
      onMouseDown: (e) => { if (e.target === e.currentTarget) setExportOpen(false) },
    },
      h('div', { className: 'modal modal-export', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'export-title' },
        h('div', { className: 'modal-head' },
          h('h2', { id: 'export-title' }, '导出盘面（含历史记录）'),
          h('button', { type: 'button', className: 'modal-close', 'aria-label': '关闭', onClick: () => setExportOpen(false) }, '×'),
        ),
        h('div', { className: 'export-meta', 'data-web-export-meta': '' },
          h('span', { className: 'export-chip' }, '题号 ' + active.id),
          h('span', { className: 'export-chip' }, '状态 ' + exportInfo.stateId),
          h('span', { className: 'export-chip' }, exportInfo.summary),
          h('span', { className: 'export-chip' }, '时间轴 ' + String(exportInfo.steps) + ' 步 · 当前第 ' + String(exportInfo.current) + ' 步' + (exportInfo.futureCount ? ' · 未来 ' + String(exportInfo.futureCount) + ' 步' : '')),
          h('span', { className: 'export-chip' }, '约 ' + String(Math.max(1, Math.round(exportInfo.size / 1024))) + ' KB'),
        ),
        h('p', { className: 'modal-desc' }, '复制后直接粘贴到对话里（已包含「请分析校验…」和 sudoku-board-export 代码块）；也可下载 .json。网页无法写入 DSH Host 的快照库，所以这是一份自包含文本；字段与 DSH snapshot 一致（givens/values/candidates/标注/history），另带完整时间轴索引与查看态。想把做题记录 / 当前题目状态直接发成 GitHub Issue 可关掉本窗，点右上角「发记录 Issue」/「发状态 Issue」（打开已预填正文的新建 issue 页面，用当前浏览器登录的账号提交）。'),
        h('label', { className: 'export-option' },
          h('input', { type: 'checkbox', 'data-web-export-states': '', checked: exportIncludeStates, onChange: (e) => toggleExportStates(e.target.checked) }),
          h('span', null, '附带每步完整状态（逐步骤校验/重放用；体积较大，默认只带时间轴索引）'),
        ),
        h('textarea', {
          ref: exportTextareaRef,
          className: 'export-textarea',
          'data-web-export-text': '',
          readOnly: true,
          value: exportInfo.message,
          rows: 10,
          spellCheck: false,
          'aria-label': '导出的盘面文本',
        }),
        exportError ? h('div', { className: 'import-errors', role: 'alert' }, exportError) : null,
        h('div', { className: 'modal-actions export-actions' },
          h('button', { type: 'button', className: 'btn btn-ghost', 'data-web-export-download': '', onClick: downloadExport }, '下载 .json'),
          h('button', { type: 'button', className: 'btn btn-ghost', onClick: () => setExportOpen(false) }, '关闭'),
          h('button', { type: 'button', className: 'btn btn-primary', 'data-web-export-copy': '', onClick: copyExport }, exportCopied ? '已复制 ✓' : '复制给我分析'),
        ),
      ),
    ) : null,
    issueFallback ? h('div', {
      className: 'modal-backdrop', 'data-web-issue-modal': '',
      onMouseDown: (e) => { if (e.target === e.currentTarget) setIssueFallback(null) },
    },
      h('div', { className: 'modal modal-issue', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'issue-title' },
        h('div', { className: 'modal-head' },
          h('h2', { id: 'issue-title' }, '发 Issue · 弹窗被拦截'),
          h('button', { type: 'button', className: 'modal-close', 'aria-label': '关闭', onClick: () => setIssueFallback(null) }, '×'),
        ),
        h('p', { className: 'modal-desc' }, '浏览器拦截了新窗口。点下面按钮打开 GitHub 新建 Issue（已预填' + (issueFallback.kind === 'state' ? '题目状态 + 求分析/提示' : '做题记录') + '）；用当前浏览器登录的 GitHub 账号点「Submit new issue」发布。'),
        h('div', { className: 'export-meta', 'data-web-issue-meta': '' },
          h('span', { className: 'export-chip' }, '类型 ' + (issueFallback.kind === 'state' ? '题目状态' : '做题记录')),
          h('span', { className: 'export-chip' }, '题号 ' + active.id),
          h('span', { className: 'export-chip' }, issueFallback.stats.status + ' · ' + String(issueFallback.stats.filled) + '/81'),
          issueFallback.kind === 'state'
            ? h('span', { className: 'export-chip' }, '候选 ' + String(issueFallback.candidateCells) + ' 格' + (issueFallback.candidatesShown < issueFallback.candidateCells ? '（正文列 ' + String(issueFallback.candidatesShown) + ' 格）' : ''))
            : h('span', { className: 'export-chip' }, '时间轴 ' + String(issueFallback.timelineTotal) + ' 步' + (issueFallback.timelineShown < issueFallback.timelineTotal ? '（正文列 ' + String(issueFallback.timelineShown) + ' 步）' : '')),
          h('span', { className: 'export-chip' }, issueFallback.replayIncluded ? (issueFallback.kind === 'state' ? '含状态 JSON' : '含回放 JSON') : (issueFallback.kind === 'state' ? '状态 JSON 已省略' : '回放 JSON 已省略')),
          h('span', { className: 'export-chip' }, '链接 ' + String(issueFallback.urlLength) + ' 字符'),
        ),
        h('p', { className: 'modal-desc' }, '目标仓库：' + issueFallback.repo + ' · 标签：' + issueFallback.label + '。若当前账号对该仓库没有写权限，GitHub 会显示 404；可 fork 后用 ?issueRepo=你的用户名/仓库 打开本页。'),
        h('div', { className: 'modal-actions export-actions' },
          h('button', { type: 'button', className: 'btn btn-ghost', 'data-web-issue-copy-link': '', onClick: () => { copyText(issueFallback.url).then((ok) => setStatus(ok ? '已复制 Issue 链接（' + String(issueFallback.urlLength) + ' 字符）' : '复制失败：请手动复制链接。')) } }, '复制链接'),
          h('button', { type: 'button', className: 'btn btn-ghost', onClick: () => setIssueFallback(null) }, '关闭'),
          h('a', { className: 'btn btn-primary', 'data-web-issue-link': '', href: issueFallback.url, target: '_blank', rel: 'noopener noreferrer', onClick: () => setIssueFallback(null) }, '打开 GitHub 新建 Issue'),
        ),
      ),
    ) : null,
  )
}

const rootEl = document.getElementById('root')
if (rootEl) createRoot(rootEl).render(h(App))
