/**
 * sudoku-board 独立网页入口（GitHub Pages）。
 *
 * 直接复用插件客户端 `client.js` 的 BoardCard（sidebarMode：常显工具条、无 tag 按钮、无置顶/同步），
 * 外层只提供：标题栏、10 道内置题切换、题面导入（sudoku.coach 81 位 / 9 行网格）、本地进度/选区恢复。
 */
import React from 'react'
import * as ReactDOM from 'react-dom'
import { createRoot } from 'react-dom/client'
import '../../dsh/plugins/sudoku-board/client.js'
import { parsePuzzleText, parsePuzzleTextAsync } from './import.js'
import { BUILTIN_PUZZLES } from './puzzles.js'

const h = React.createElement
const def = window.__sudokuDef
if (!def || typeof def.factory !== 'function') throw new Error('sudoku-board client module missing')
const mod = def.factory((name) => {
  if (name === 'react') return React
  if (name === 'react-dom') return ReactDOM
  throw new Error('unknown module required by sudoku-board client: ' + String(name))
})
const { BoardCard, parseSpec, clearDraft } = mod.__test

const STORE_KEY = 'sudoku-board-web:state:v1'
const SESSION = 'web'
const SCOPE = 'web'
const CUSTOM_ID = 'DIY'
const noop = () => {}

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

function puzzleSpec(p) {
  return { id: p.id, title: p.title, subtitle: p.subtitle, variant: 'classic', givens: p.givens }
}

function resolvePuzzle(p) {
  const spec = puzzleSpec(p)
  const model = parseSpec(JSON.stringify(spec))
  return { spec, model }
}

function puzzleLabel(p) {
  if (p.id === CUSTOM_ID) return '自定义题目（' + String(p.givensCount) + ' 给定）'
  const short = String(p.title || '').replace(/^经典 9×9 · /, '')
    .replace(/^宗师练习 /, '宗师 ').replace(/^地狱练习 /, '地狱 ').replace(/^炼狱练习 /, '炼狱 ')
    .replace(/^大师练习 /, '大师 ').replace(/^挑战练习 /, '挑战 ').replace(/^进阶练习 /, '进阶 ').replace(/^中等练习 /, '中等 ')
  return short + '（' + String(p.givensCount) + ' 给定）'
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
    h('p', { key: 'p-builtin' }, '本页自带 10 道高难题：宗师③–⑤、地狱①–⑤、炼狱①–②（均来自同一个题库，不含答案显示）。'),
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
  const importTextareaRef = React.useRef(null)

  const puzzles = React.useMemo(() => (imported ? [...BUILTIN_PUZZLES, imported] : BUILTIN_PUZZLES), [imported])
  const active = puzzles.find((p) => p.id === activeId) || puzzles[0]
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
    if (!importOpen && !helpOpen) return undefined
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      if (importOpen) setImportOpen(false)
      else if (helpOpen) setHelpOpen(false)
    }
    window.addEventListener('keydown', onKey)
    const t = importOpen
      ? setTimeout(() => { try { importTextareaRef.current && importTextareaRef.current.focus() } catch { /* ignore */ } }, 30)
      : null
    return () => { window.removeEventListener('keydown', onKey); clearTimeout(t) }
  }, [importOpen, helpOpen])

  /** 解析并载入自定义题（含 sudoku.coach 压缩文本解压）；返回 {ok, errors} 供弹窗显示错误。 */
  const runImport = React.useCallback(async (raw) => {
    const result = await parsePuzzleTextAsync(raw)
    if (!result.ok) return { ok: false, errors: result.errors || ['题面无法识别。'] }
    const p = makeImported(result)
    let resolved
    try { resolved = resolvePuzzle(p) } catch (err) { return { ok: false, errors: [String(err && err.message ? err.message : err)] } }
    try { clearDraft(resolved.model, SESSION, SCOPE + ':' + CUSTOM_ID) } catch { /* ignore */ }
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
  }, [])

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
  const selectPuzzle = (id) => {
    setActiveId(id)
    setStatus('')
  }
  const randomPuzzle = () => {
    const pool = BUILTIN_PUZZLES.filter((p) => p.id !== active.id)
    const pick = pool[Math.floor(Math.random() * pool.length)] || BUILTIN_PUZZLES[0]
    setActiveId(pick.id)
    setStatus('随机换题：' + puzzleLabel(pick))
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
        h('div', null,
          h('h1', null, '数独'),
          h('p', { className: 'tagline' }, 'Sudoku Board · 标注编辑与逻辑推理'),
        ),
      ),
      h('div', { className: 'controls' },
        h('label', { className: 'select-wrap' },
          h('span', { className: 'sr-only' }, '选择题号'),
          h('select', {
            'data-web-puzzle-select': '',
            'aria-label': '选择题号',
            value: active.id,
            onChange: (e) => selectPuzzle(e.target.value),
          }, puzzles.map((p) => h('option', { key: p.id, value: p.id }, puzzleLabel(p)))),
        ),
        h('button', { type: 'button', className: 'btn btn-ghost', onClick: randomPuzzle, title: '随机换一道内置题' }, '随机一题'),
        h('button', { type: 'button', className: 'btn btn-ghost help-open', 'data-web-help-open': '', onClick: () => setHelpOpen(true), title: '使用说明与快捷键' }, '说明'),
        h('button', { type: 'button', className: 'btn btn-primary', 'data-web-import-open': '', onClick: openImport, title: '粘贴 sudoku.coach 题面或 9 行网格' }, '导入题目'),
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
      h('span', null, '内置 10 题 · 支持 sudoku.coach 题面导入'),
    ),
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
  )
}

const rootEl = document.getElementById('root')
if (rootEl) createRoot(rootEl).render(h(App))
