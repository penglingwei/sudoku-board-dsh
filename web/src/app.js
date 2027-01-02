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
import { EXTRA_PUZZLES } from './puzzles-extra.js'
import { SE_RATINGS_NOTE, seRatingFor } from './se-ratings.js'
import { buildRecordDoc, buildStateExport } from './export-docs.js'
import { detectImportPayload, cleanGivens, sameGivens, valuesFromRecord, fillsFromRecord, recordTimelineInfo } from './record-import.js'
import { UPDATE_NOTES } from './update-notes.js'
import { nextStepHint, isBoardSolved } from './next-hint.js'
import { buildHintFigure } from './hint-image.js'
import { buildFinishCard } from './finish-card.js'
import { buildDeployPrompt, DEPLOY_PROMPT_VERSION } from './deploy-prompt.js'
import { LOGIC_TOOL_GROUPS, LOGIC_FAMILY_TOOLS, runLogicTool } from '../../dsh/plugins/sudoku-board/lib/logic-tools.mjs'
import { parseTestChainFromUrl, parseTestAddressTokens } from '../../dsh/plugins/sudoku-board/lib/test-chain.mjs'
import {
  UPDATE_DONE_MS, UPDATE_INITIAL_DELAY_MS, UPDATE_POLL_MS, UPDATE_SLOW_MS, fetchRemoteVersion, normalizeVersion,
  readDismissed, readReloading, reloadUrlForVersion, shouldNotifyUpdate, updateNoticeText, writeDismissed, writeReloading,
} from './update-notice.js'

const h = React.createElement
const ALL_PUZZLES = [...BUILTIN_PUZZLES, ...EXTRA_PUZZLES]
const def = window.__sudokuDef
if (!def || typeof def.factory !== 'function') throw new Error('sudoku-board client module missing')
const mod = def.factory((name) => {
  if (name === 'react') return React
  if (name === 'react-dom') return ReactDOM
  throw new Error('unknown module required by sudoku-board client: ' + String(name))
})
const { BoardCard, parseSpec, clearDraft, saveDraft, normalizeEditorState, makeSnapshot, editorToModel, createEditorState } = mod.__test

const STORE_KEY = 'sudoku-board-web:state:v1'
const PROGRESS_KEY = 'sudoku-board-web:progress:v1'
const SESSION = 'web'
const SCOPE = 'web'
const CUSTOM_ID = 'DIY'
const noop = () => {}

/** 续十八 (2026-12-28 晚): the /v2/ version preview = the official page + logic tools + address chain. */
const IS_V2 = typeof window !== 'undefined' && /\/v2(\/|$)/.test(String((window.location && window.location.pathname) || ''))
const TIMER_KEY = 'sudoku-board-web:timer:v1'
const TIMER_PAUSE_KEY = 'sudoku-board-web:timer-paused:v1'

/** Known built-in puzzle ids from an address chain (unknown ids dropped, order kept, deduped). */
function knownChainIds(list, puzzles) {
  const out = []
  ;(list || []).forEach((id) => {
    if (out.indexOf(id) < 0 && puzzles.some((p) => p.id === id)) out.push(id)
  })
  return out
}

/** mm:ss (or h:mm:ss past one hour) for the per-puzzle timer. */
function fmtTimer(ms) {
  const total = Math.max(0, Math.floor(Number(ms || 0) / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n) => (n < 10 ? '0' : '') + n
  return (h ? h + ':' : '') + pad(m) + ':' + pad(s)
}
function loadTimerMap() {
  try {
    const raw = JSON.parse(window.localStorage.getItem(TIMER_KEY) || '{}')
    const out = {}
    if (raw && typeof raw === 'object') {
      Object.keys(raw).forEach((k) => { const v = Number(raw[k]); if (Number.isFinite(v) && v > 0) out[k] = v })
    }
    return out
  } catch { return {} }
}
function saveTimerMap(map) {
  try { window.localStorage.setItem(TIMER_KEY, JSON.stringify(map || {})) } catch { /* ignore quota */ }
}
function loadTimerPaused() {
  try { return window.localStorage.getItem(TIMER_PAUSE_KEY) === '1' } catch { return false }
}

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

/** Trigger a local file download from a string (Markdown / JSON); no network, no backend. */
function downloadBlob(filename, text, mime) {
  try {
    const blob = new Blob([String(text)], { type: mime || 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1500)
    return true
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

/**
 * 续二十七 (2026-12-29 10:41–10:44 用户): 「导出记录能不能导入当前网站」「自动判断导入的数据是什么格式」。
 * 把 detectImportPayload 识别出的导出记录 / 导出状态 / 快照计划成：目标题目（能对上内置题就回原题；
 * 否则建自定义 DIY 题）+ 还原后的编辑器状态 + 时间轴（有每步完整状态则完整恢复；否则只恢复当前盘面）。
 * 纯函数（除读 ALL_PUZZLES / parseSpec / normalizeEditorState），不写 localStorage；由 App 的 runImportRecord 落盘。
 */
function planRecordImport(det) {
  const obj = (det && det.data) || {}
  const variant = String(obj.variant || 'classic')
  if (variant && variant !== 'classic') return { ok: false, errors: ['目前网页只支持导入经典 9×9 的记录/状态（变体：' + variant + '）；混沌盘记录暂不支持。'] }
  const rawGivens = cleanGivens(obj.givens || {})
  const rawValues = valuesFromRecord(obj)
  if (Object.keys(rawValues).length === 0) return { ok: false, errors: ['记录里没有可用的盘面值（values / valuesText 为空或格式不符），无法导入。'] }
  const rid = String(obj.puzzle || (obj.puzzleInfo && obj.puzzleInfo.id) || '')
  const builtin = ALL_PUZZLES.find((p) => p.id === rid)
  let target = null; let isCustom = false; let importedPuzzle = null
  if (builtin && sameGivens(cleanGivens(builtin.givens || {}), rawGivens)) target = builtin
  if (!target) {
    const givens = rawGivens
    importedPuzzle = { id: CUSTOM_ID, title: '自定义题目', subtitle: '经典 9×9 · 3×3 宫 · ' + String(Object.keys(givens).length) + ' 给定 · 导入记录', level: '自定义', givensCount: Object.keys(givens).length, givens }
    target = importedPuzzle; isCustom = true
  }
  let baseModel
  try { baseModel = resolvePuzzle(target).model } catch (err) { return { ok: false, errors: ['题目无法解析：' + String(err && err.message ? err.message : err)] } }
  const baseGivens = baseModel.givens instanceof Map ? Object.fromEntries(baseModel.givens) : (baseModel.givens || {})
  const values = Object.assign({}, rawValues)
  for (const cell of Object.keys(baseGivens)) { if (!(cell in values)) values[cell] = baseGivens[cell] }
  // 与 base 给定不一致的值（除非该格是自定义题给定）→ 交给 normalizeEditorState 校验；先去掉与给定同格但不同数的值避免脏值
  for (const cell of Object.keys(baseGivens)) { values[cell] = baseGivens[cell] }
  // 续二十七：网页版的 fills 不设 editor.fresh（导出状态里 newCells 为空），stateId 也因此把所有
  // values 当作非「新填」哈希；导入时不能自动把非给定值标成 fresh，否则 stateId 会变（如 0600be06→0931393b）。
  // 有显式 fresh 就沿用（兼容 DSH 快照/带 fresh 的旧状态），否则保持空。
  const fresh = (obj.fresh && typeof obj.fresh === 'object' && !Array.isArray(obj.fresh)) ? obj.fresh : {}
  const rawEditor = {
    values, fresh,
    candidates: obj.candidates && typeof obj.candidates === 'object' ? obj.candidates : {},
    fills: fillsFromRecord(obj, baseModel.colorOptions || []),
    borders: Array.isArray(obj.borders) ? obj.borders : [],
    links: obj.links, candColors: obj.candColors, twoNets: obj.twoNets, als: obj.als, assumptions: obj.assumptions,
    variant: baseModel.variant || '',
  }
  const snapEditor = normalizeEditorState(baseModel, rawEditor)
  if (!snapEditor) return { ok: false, errors: ['记录里的盘面/标注字段无法归一化（可能来自不兼容的版本）。'] }
  const info = recordTimelineInfo(obj)
  let entries = []; let current = 0; let futureDropped = 0; let timelineMode = 'snapshot'
  if (det.kind === 'record' && info.withStates && info.entries.length) {
    const norm = []
    for (let idx = 0; idx < info.entries.length; idx += 1) {
      const e = info.entries[idx]; const st = info.stateEntries[idx]
      const ns = normalizeEditorState(baseModel, st && st.state)
      if (!ns) { norm.length = 0; break }
      const entry = { label: e.label, kind: e.kind, state: ns }
      if (e.of !== undefined) entry.of = e.of
      norm.push(entry)
      if (norm.length === info.current + 1) entry.state = snapEditor
    }
    if (norm.length === info.entries.length) {
      const cur = Math.max(0, Math.min(norm.length - 1, info.current))
      entries = norm.slice(0, cur + 1)
      entries[entries.length - 1] = Object.assign({}, entries[entries.length - 1], { state: snapEditor })
      futureDropped = Math.max(0, norm.length - entries.length)
      current = entries.length - 1
      timelineMode = 'full'
    }
  }
  if (!entries.length) {
    const start = createEditorState(baseModel)
    let label
    if (det.kind === 'record') {
      const md = String(obj.format || '') === 'sudoku-board/web-record@1'
      label = md
        ? '导入记录（.md 回放只含当前盘面；原时间轴 ' + String(info.steps) + ' 步）'
        : '导入记录（当前盘面；原时间轴 ' + String(info.steps) + ' 步未附带每步状态）'
    } else {
      label = '导入记录（导出状态 · 当前盘面）'
    }
    entries = [{ label: '开始', kind: 'start', state: start }, { label, kind: 'edit', state: snapEditor }]
    current = 1
    timelineMode = 'snapshot'
  }
  return {
    ok: true, target, isCustom, importedPuzzle, baseModel, editor: snapEditor,
    history: { entries, current }, timelineMode, futureDropped, totalSteps: info.steps,
    filled: Object.keys(snapEditor.values || {}).length, candidateCells: Object.keys(snapEditor.candidates || {}).length,
  }
}

function helpParagraphsRaw(deploy) {
  const d = deploy || {}
  return [
    h('p', { key: 'p-import' }, '导入（自动识别格式）：点右上角「导入」（手机在更多里），把内容粘贴进来或点「选择 .json / .md 文件」；在页面空白处 Ctrl+V 也可直接识别。支持 4 种，自动判断无需选格式：① 从 sudoku.coach 复制题面（Ctrl+C 压缩文本 SCv7_32_… 或 Ctrl+X 81 位）；② 81 位题面（1–9 给定、0 或 . 空格）与 9 行网格；③ 本页「导出记录」.json（默认含每步完整状态，可连时间轴一起还原；取消勾选则只还原当前盘面）/ .md（回放 JSON 只含当前盘面）；④ 「导出状态」.json / .md（盘面+候选+标注，无时间轴）。'),
    h('p', { key: 'p-paste' }, '也可以直接在本页按 ', h('kbd', null, 'Ctrl'), '+', h('kbd', null, 'V'), ' 粘贴：题面（81 位 / 9 行网格 / sudoku.coach 压缩文本）→ 载入为自定义题目；导出记录 / 导出状态的 JSON 或整段文字 → 还原盘面、候选、标注（.json 记录可连时间轴；导出状态与 .md 记录时间轴为「开始 → 导入记录」）。'),
    h('p', { key: 'p-update' }, '更新说明：点更新提示里的「更新 / 立即刷新」重新加载后，会自动弹出「更新说明」面板，列出这一批实现了什么、还有什么没实现/已知限制（完整记录见更新日志）；「已更新到最新版本」确认条上也能再打开。'),
    h('p', { key: 'p-builtin' }, '本页自带 70 道高难题：宗师③–⑤、地狱①–⑤、炼狱①–②，10 道「奇趣」精选（Nx36–Nx45：每题一个看家技巧——鱼/翼/唯一矩形/四数组/双色链等，难度约地狱–炼狱），以及 50 道「硬核」题（Nx46–Nx95：按默认「全标 + 双值 + 自动1」开局验收——自动落子后已知数只 23–31、留 50+ 格；前 10 道 Nx46–Nx55 需 8–15 步硬技巧，第二弹 Nx56–Nx65 需 8–12 步硬技巧、6–9 类、0 步基础染色、无强制链/试数；第三弹 Nx66–Nx75 为 7 道有趣逻辑硬核（SE 5.4–6.8：带鳍剑鱼 / WXYZ翼 / BUG+1 / X链 / 第二类唯一矩形 / 摩天楼 / 强链环）+ 3 道 7 分以上示例（SE 8.5 强制链 ×2、9.9 回溯 ×1）；第四弹 Nx76–Nx85 为 10 道纯逻辑有趣硬核（SE 5.4–6.8、体验 6.5–9.2 由易到难，0 强制链/0 回溯；含 K=23/K=24 两题自动1 零落子冷开局）；第五弹 Nx86–Nx95 为 10 道纯逻辑高难有趣硬核（SE 6.6–7.1、体验 8.4–9.6 由易到难，0 强制链/0 回溯；含 K=23–26 冷开局与强链环多连 / 带鳍水母 / 第二类唯一矩形 / WXYZ翼等看点）；均来自同一个题库，不含答案显示）。'),
    h('p', { key: 'p-picker' }, '选题目：点顶部关卡选择器会弹出关卡卡片列表（多行多列，按难度/系列「宗师 / 地狱 / 炼狱 / 奇趣 / 硬核 / 自定义」筛选）；点击卡片立即切换题目。题目后续增多时列表自动换行并在弹窗内滚动，不需要展开下拉长列表。做过的题会在卡片上标「做过」并显示已填/候选进度（本地缓存；「重做」回到题目最初后当前进度清零、时间轴保留 开始 → … → 重启 记录）。'),
    h('p', { key: 'p-export' }, '导出记录：点右上角「导出记录」，会把当前盘面、标注、时间轴记录（含撤销/回看/灰色未来节点）打包成与 DSH snapshot 同结构的自包含 JSON；点「复制给助手」后直接粘贴到对话里说「分析校验」即可；也可「下载 .json」，或「下载 .md」得到一份可读的做题记录（题目/盘面/时间轴/回放 JSON）。「附带每步完整状态」默认勾选（导出的 .json 可回本页「导入」连时间轴一起还原；取消勾选可减小体积，但导入只还原当前盘面）。'),
    h('p', { key: 'p-export-state' }, '导出状态：点右上角「导出状态」，会把当前盘面、候选、标注、完整状态 JSON 和一句「想请教」（请分析当前盘面并给下一步提示，优先简单技巧/可能漏看的技巧，不直接给完整答案）整理成一段文本——点「复制给助手」直接粘贴到对话里即可，适合卡住时求分析/提示；也可下载 .md / .json。不含时间轴（要时间轴用「导出记录」）。导出的 .json / .md 也可回本页「导入」还原盘面/候选/标注（时间轴为「开始 → 导入记录」）。纯本地导出：不跳 GitHub、不需要登录或网络；标注再多也不会截断。'),
    h('p', { key: 'p-keys' }, '工具条（左手两排）：', h('kbd', null, 'Q'), ' 填数 · ', h('kbd', null, 'W'), ' 候选 · ', h('kbd', null, 'E'), ' 着色 · ', h('kbd', null, 'R'), ' 高亮 · ', h('kbd', null, 'A'), ' 链 · ', h('kbd', null, 'S'), ' 候选色 · ', h('kbd', null, 'D'), ' 双色 · ', h('kbd', null, 'F'), ' 逻辑（页签在最后：数对 / 数链 / 翼 / 鱼 / 剩余 / ALS；ALS 点逻辑页签里的「ALS」键进构建/查看，G 不再用）；', h('kbd', null, 'Z'), ' 撤销 · ', h('kbd', null, 'X'), ' 双值 · ', h('kbd', null, 'C'), ' 自动1 · ', h('kbd', null, 'V'), ' 多选 · ', h('kbd', null, 'B'), ' 重做 · ', h('kbd', null, 'Esc'), ' 取消选区/多选；高亮页签内 ', h('kbd', null, 'Y'), ' 开关 XY 高亮。双色：点候选数字设/取消起点；点非候选数区域＝正常选中该格（已填格切高亮），高亮保持不取消；点棋盘边距保持。'),
    h('p', { key: 'p-redo' }, '时间轴与重做：每次填数/候选/标注都在时间轴记一步（默认只显示最近 3 块，更早的折在「更早 N 条 ▾」）；点任意块可回看/前进——后面的步骤保留为灰色块，点灰色块可再前进，新操作会丢弃后面的节点。「撤销」（Z）会追加一条「撤销：…」记录；「重做」（B）只需点一次：在时间轴末尾追加一个「重启」环节并回到题目最初（清空本次填数/候选/标注；前面的步骤保留在时间轴，可点回看；点「撤销」会记「撤销：重启」并退回重启前；不再需要「再点一次」确认，按钮文字始终是「重做」）。草稿会保留时间轴，刷新后仍是 开始 → … → 重启 的题目最初盘面。'),
    h('p', { key: 'p-touch' }, '点选（2026-12-27 晚简化，参考 sudoku.coach）：轻点格子=选格；轻点已填数字=高亮该数字 / 再点取消（鼠标、手指轻微抖动不影响——手指 28px / 手写笔 18px 内仍算轻点；按住多久松手都算轻点）；手指快速拖动盘面=滚页（超过 28px）；手写笔按住拖过格子=一次性多选（不切高亮）；多选只由「多选」按钮开启（桌面 Ctrl/Cmd+click、Shift+click 矩形同样多选且不改高亮；不再用长按多选）；多选开启后拖动=逐格加选；数字键 1–9：未选格或只选了给定格时=切换高亮，选了可填格时=填入/切换候选。'),
    h('p', { key: 'p-home' }, '添加到主屏幕：Safari 分享 → 添加到主屏幕。主屏图标与网页左上角的品牌标是同一套（续二十二统一）：蓝底 + 微倾的厚墨线九宫格 + 中心大蓝 5；只按尺寸出多个版本（favicon 16/32、主屏 120/152/167/180、PWA 192/512、Android maskable 512；主屏/PWA 为满版蓝底方图，favicon 为圆角透明）。图标文件已换新名字（-v9）避开缓存；若之前加过旧快捷方式，系统会沿用旧图标——请先删掉旧快捷方式，刷新页面后再重新添加；仍不更新时先清一下 Safari 网站数据。'),
    h('p', { key: 'p-timer' }, '计时：电脑端贴在右侧「工具卡片」外上方居中、手机端在左上角图标下面显示本题累计用时（自动开始）；点「暂停」停止累计、再点「继续」接着计时（暂停期间不计时）。暂停时盘面会变灰、中间出现大「▶ 继续」按钮，点它即可接着计时；页面/PWA 退到后台（切标签页、切 App、锁屏、回到主屏幕）会自动暂停，回到页面后仍保持暂停，点「继续」才继续累计（刷新页面不算退后台，计时继续）。每题用时保存在本机（换题不丢，刷新后接着累计）；题目卡片上会显示该题已记录用时。完成题目（81 格全对）后计时自动停止：胶囊显示「已完成」、按钮禁用，不会灰盘、也不会出现「继续」按钮（「暂停」仍是用户主动暂停：灰盘 + 中间「继续」）；撤销/改盘使题目未完成时计时自动恢复。'),
    IS_V2 ? h('p', { key: 'p-v2' }, 'v2 版本预览（本页 /v2/）：与正式页同一套棋盘/工具条/时间轴，额外多了「逻辑」页签（F，排在最后——原 ALS 位置；正式页也有）与右侧 6 个逻辑键（数对 = 显/隐数对·三/四数对、数链 = 同数链+异数链+X环、翼 = XY/XYZ/W、鱼 = X翼/三剑鱼/水母+带鳍/退化鱼、剩余 = 宫剩余/行列剩余/group剩余、ALS = 构建/查看）：逻辑页默认多选——点候选数字或点空格多选都行（不选 = 整盘不查，先选再判定），选多了/只选格也能识别；命中删数/填数并记入时间轴（可撤销）；成环/成鱼但无可排除时会说「成立但无可排除」而不是未命中。顶部「地址链路」支持 /v2/Nx36/Nx34/Nx25 或输入框载入多题链路（上一题 / 下一题 / 点卡片切换）；Escape 清空所选（保留多选）。') : null,
    h('p', { key: 'p-logic', className: 'help-logic-note', 'data-web-help-logic-note': '' }, h('b', null, '「逻辑」工具不是数独求解器：'), '它只按你选中的候选数/格，判断这组选区构成哪个技巧（数对/数链/翼/鱼/剩余/唯一解/ALS），命中就删该技巧能删的候选或填数，并把识别信息记进时间轴；没识别到就如实报未命中，不会拿别处/无关的 W 翼/强链环硬凑，也不会替你找下一步或整盘求解（选错了/不够就报未命中，你也可以直接手动删候选）。'),
    h('p', { key: 'p-rating', className: 'help-rating-note', 'data-web-help-rating-note': '' }, h('b', null, '评分（续四十三）：'), '本页同时给两个参考分（1.0–11.9，自算，非官方）：① SE 参考分（技巧共识）＝标准逻辑路径最难技巧权重 + 0.1×(多用次数−1)，用来和「我的技巧难度」同口径对比；② 体验参考分（UX）＝技巧共识分 + 体验负担（连招步数、硬技巧卡点次数、深链/环/AIC 步、开局扫描、找牌成本——WXYZ 多格翼/链网更难一眼看到）。调研：arXiv:1403.7373（1700+ 题/数百人实测：预测人类用时最好的是人解模型，难度来自单步复杂度 + 步骤间依赖/可走选择）；arXiv:2507.21137（5 个网站难度标签：4/5 与「人解 Nishio 步数」/SAT 子句分布对齐，极端站异常；社区没有统一评分）；SudokuWiki / 数道场 / HoDoKu 技巧分级作为技巧共识底表。简单题（技巧共识 <4.0）不加体验负担。'),
    h('p', { key: 'p-solver', className: 'help-solver-note', 'data-web-help-solver-note': '' }, h('b', null, '数独求解器（独立入口，不是逻辑工具）：'), '按当前盘面状态（已填数字 + 候选标记；未标候选的格自动补合法候选）给出下一步提示：技巧/理由/要填的格或要删的候选；只读、不改盘面、不直接给完整答案；逻辑阶梯无单步的 7+ 题回退为唯一解的一格提示；试填错误/矛盾先指出要撤销的格。仅支持经典 9×9。需要「下一步怎么走」时用它，想练「为什么」就继续用逻辑工具按选区识别。'),
    h('div', { key: 'p-solver-btn', className: 'help-solver-actions' },
      h('button', { type: 'button', className: 'btn btn-primary', 'data-web-solver-open': '', onClick: d.onOpenSolver || (() => {}), title: '打开数独求解器（按当前盘面给下一步提示；与逻辑工具分开）' }, '打开数独求解器（下一步提示）'),
      h('span', { className: 'help-solver-hint' }, '电脑端顶栏「数独求解器」是一级入口；手机可从「更多 → 数独求解器」打开。逻辑工具仍只按你选中的候选/格识别技巧。')),
    // 续十九 (2026-12-28 晚 18:56 user): one-click "copy deploy prompt" so anyone can hand the repo to their
    // AI agent and get their own GitHub Pages (or run it locally). Same text as the topbar/footer buttons.
    h('div', { key: 'p-deploy', className: 'help-deploy', 'data-web-deploy-help': '' },
      h('p', { className: 'help-deploy-lead' }, h('b', null, '部署你自己的页面（复制 Prompt 给 AI Agent）：'), '把下面这段 Prompt 复制发给你的 AI 编程 Agent（Claude Code / Codex / DeepSeek Harness…），它会把这个项目拉到你自己的 GitHub Pages（或先在本地跑起来），不用改代码、不动原仓库。'),
      h('textarea', {
        className: 'deploy-prompt-text', 'data-web-deploy-prompt-text': '', 'data-web-deploy-prompt-version': String(DEPLOY_PROMPT_VERSION),
        readOnly: true, value: d.prompt || '', rows: 10, spellCheck: false, wrap: 'off',
        'aria-label': '部署 Prompt 文本（可手动全选复制）',
        onFocus: (e) => { try { e.target.select() } catch { /* ignore */ } },
      }),
      h('div', { className: 'deploy-prompt-actions' },
        h('button', { type: 'button', className: 'btn btn-primary btn-deploy-copy', 'data-web-deploy-prompt-copy': '', 'data-web-deploy-copied': d.copied ? 'true' : 'false', onClick: d.onCopy || noop, title: '复制这段部署 Prompt' }, d.copied ? '已复制 ✓' : '复制部署 Prompt'),
        h('span', { className: 'deploy-prompt-hint' }, '地址形如 https://<你的GitHub用户名>.github.io/sudoku-board-dsh/；点按钮复制，或点上面文字框手动全选复制（手机长按选择）。'),
      ),
    ),
    h('p', { key: 'p-save', className: 'muted' }, '进度自动保存在本机浏览器（localStorage）；换题不丢、刷新可继续；每题可用工具条里的「重做」：点一次即在时间轴末尾追加一个「重启」环节并回到题目最初（前面的步骤保留在时间轴，可回看；点「撤销」会记「撤销：重启」并退回重启前）。题面与编辑不会上传；本页为静态站点，无后端。'),
  ]
}

/** 续四十四（12-30 14:05 用户「『说明』太冗长了，结构化一点，分章节」）：
 * 说明按章节拆成可折叠的 details + 顶部章节目录：快速上手 / 求解器 / 逻辑工具 / 工具与快捷键 /
 * 计时与更新 / 导入导出 / 部署 Prompt；默认展开常用章节，长参考章节折叠；点目录按钮会打开对应章节并滚过去。 */
function helpParagraphs(deploy) {
  const raw = helpParagraphsRaw(deploy)
  const byKey = {}
  for (const node of raw) { const k = node && (node.key || (node.props && node.props.key)); if (k) byKey[String(k)] = node }
  const chapters = [
    { id: 'start', title: '快速上手 · 选题目 / 导入 / 进度', toc: '快速上手', open: true, keys: ['p-import', 'p-paste', 'p-picker', 'p-builtin', 'p-save'] },
    { id: 'solver', title: '数独求解器（下一步提示）', toc: '求解器', open: true, keys: ['p-solver', 'p-solver-btn'] },
    { id: 'logic', title: '逻辑工具（数对 / 数链 / 数环 / 翼 / 鱼 / 剩余 / 唯一解 / ALS）与评分', toc: '逻辑与评分', open: true, keys: ['p-logic', 'p-rating', 'p-v2'] },
    { id: 'tools', title: '工具与快捷键 / 时间轴 / 触控', toc: '快捷键', open: false, keys: ['p-keys', 'p-redo', 'p-touch'] },
    { id: 'timer', title: '计时、更新与主屏', toc: '计时', open: false, keys: ['p-timer', 'p-update', 'p-home'] },
    { id: 'io', title: '导入 / 导出', toc: '导入导出', open: false, keys: ['p-export', 'p-export-state'] },
    { id: 'deploy', title: '部署你自己的页面（复制 Prompt 给 AI Agent）', toc: '部署', open: true, keys: ['p-deploy'] },
  ]
  const goChapter = (id) => {
    try {
      const el = document.querySelector('[data-web-help-chapter="' + id + '"]')
      if (!el) return
      if (el.tagName === 'DETAILS') el.open = true
      if (el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } catch (e) { /* anchor scroll is a convenience */ }
  }
  const toc = h('nav', { key: 'help-toc', className: 'help-toc', 'data-web-help-toc': '', 'aria-label': '说明章节目录' },
    h('span', { className: 'help-toc-label' }, '章节'),
    chapters.map((c) => h('button', {
      key: 'toc:' + c.id, type: 'button', className: 'help-toc-btn', 'data-web-help-toc-item': c.id,
      onClick: () => goChapter(c.id), title: '跳到章节：' + c.title,
    }, c.toc)),
  )
  const sections = chapters.map((c) => h('details', {
    key: 'chapter:' + c.id, className: 'help-chapter', 'data-web-help-chapter': c.id, open: c.open,
  },
    h('summary', { className: 'help-chapter-title' }, c.title),
    h('div', { className: 'help-chapter-body' }, c.keys.map((k) => byKey[k]).filter(Boolean)),
  ))
  return [toc, ...sections]
}

/** 「新版本已就绪」刷新通知（2026-12-26）：底部浮层卡片（同款卡通棋盘标 + NEW 胶囊 + 立即刷新/稍后）。
 *  续七 (2026-12-27 晚): 点击「立即刷新」后立刻切到加载态（NEW→更新中、标题/副文案换成
 *  「正在加载新版本…」、按钮禁用 + 旋转、底部进度条、稍后隐藏；6 秒仍未导航 → slow 文案）；
 *  新文档由 index.html 内联启动页接力；加载完成后 UpdateDone 确认「已更新到最新版本」。 */
function UpdateNotice({ version, phase, onDismiss, onRefresh }) {
  const t = updateNoticeText(phase)
  const loading = t.busy
  return h('div', {
    className: 'sb-update' + (loading ? ' sb-update-loading' : ''),
    'data-web-update-toast': '', 'data-web-update-version': version || '', 'data-web-update-phase': t.phase,
    role: 'status', 'aria-live': 'polite', 'aria-busy': loading ? 'true' : undefined,
    'aria-label': loading ? '正在加载新版本，请稍候' : '新版本已就绪，可以刷新页面',
  },
    h('div', { className: 'sb-update-icon', 'aria-hidden': 'true' },
      h('img', { src: './icons/favicon.svg?v=9', alt: '', width: 40, height: 40, draggable: false }),
      loading
        ? h('span', { className: 'sb-update-spark sb-update-spinner', 'data-web-update-spinner': '' })
        : h('span', { className: 'sb-update-spark' }, '✦'),
    ),
    h('div', { className: 'sb-update-copy' },
      h('div', { className: 'sb-update-title' },
        h('span', { className: 'sb-update-pill' + (loading ? ' sb-update-pill-loading' : ''), 'data-web-update-pill': '' }, t.pill),
        h('span', { className: 'sb-update-heading', 'data-web-update-heading': '' }, t.heading),
      ),
      h('div', { className: 'sb-update-sub', 'data-web-update-sub': '' }, t.sub),
    ),
    h('div', { className: 'sb-update-actions' },
      t.showDismiss ? h('button', { type: 'button', className: 'sb-update-btn sb-update-ghost', 'data-web-update-dismiss': '', onClick: onDismiss }, '稍后') : null,
      h('button', {
        type: 'button', className: 'sb-update-btn sb-update-primary' + (loading ? ' sb-update-primary-loading' : ''),
        'data-web-update-refresh': '', 'data-web-update-refresh-state': t.phase,
        disabled: loading || undefined, 'aria-busy': loading ? 'true' : undefined,
        onClick: onRefresh,
      },
        loading ? h('span', { className: 'sb-update-btn-spin', 'data-web-update-btn-spinner': '', 'aria-hidden': 'true' }) : null,
        h('span', null, t.button),
        loading ? null : h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
          h('path', { d: 'M20 11a8 8 0 1 0-2.3 6.3' }),
          h('path', { d: 'M20 4v7h-7' }),
        ),
      ),
    ),
    t.progress ? h('div', { className: 'sb-update-progress', 'data-web-update-progress': '', 'aria-hidden': 'true' }, h('span')) : null,
  )
}

/** 「已更新到最新版本」确认条（续七）：重载完成后短暂显示（自动消失，约 2.8s），让用户确认
 *  刚才的「立即刷新」已经生效（新版本页面看起来可能与旧版一模一样）；点一下可提前关闭。 */
function UpdateDone({ version, onClose, onOpenNotes }) {
  return h('div', {
    className: 'sb-update sb-update-done', 'data-web-update-done': '', 'data-web-update-done-version': version || '',
    role: 'status', 'aria-live': 'polite', 'aria-label': '已更新到最新版本',
    onClick: onClose,
  },
    h('div', { className: 'sb-update-icon', 'aria-hidden': 'true' },
      h('img', { src: './icons/favicon.svg?v=9', alt: '', width: 40, height: 40, draggable: false }),
      h('span', { className: 'sb-update-spark sb-update-check' }, '✓'),
    ),
    h('div', { className: 'sb-update-copy' },
      h('div', { className: 'sb-update-title' },
        h('span', { className: 'sb-update-pill sb-update-pill-ok', 'data-web-update-done-pill': '' }, '已更新'),
        h('span', { className: 'sb-update-heading', 'data-web-update-done-heading': '' }, '已更新到最新版本'),
      ),
      h('div', { className: 'sb-update-sub', 'data-web-update-done-sub': '' }, '新版本已生效；做题进度已自动保留。'),
      onOpenNotes ? h('button', {
        type: 'button', className: 'sb-update-notes-open', 'data-web-update-notes-open': '',
        onClick: (e) => { try { if (e) e.stopPropagation() } catch { /* ignore */ } onOpenNotes() },
      }, '更新说明：这次更新了什么？') : null,
    ),
  )
}

function App() {
  const initial = React.useMemo(loadStored, [])
  const chainInit = React.useMemo(() => (IS_V2 && typeof window !== 'undefined'
    ? parseTestChainFromUrl(window.location.href)
    : { addresses: [], unknown: [], explicit: false }), [])
  const [imported, setImported] = React.useState(initial.imported || null)
  const [activeId, setActiveId] = React.useState(() => {
    if (IS_V2) {
      const chain0 = knownChainIds(chainInit.addresses, ALL_PUZZLES)
      if (chain0.length) return chain0[0]
    }
    const a = initial.activeId
    if (a === CUSTOM_ID && initial.imported) return CUSTOM_ID
    if (ALL_PUZZLES.some((p) => p.id === a)) return a
    return ALL_PUZZLES[0].id
  })
  const [chain, setChain] = React.useState(() => (IS_V2 ? knownChainIds(chainInit.addresses, ALL_PUZZLES) : []))
  const [chainInput, setChainInput] = React.useState('')
  const [nonce, setNonce] = React.useState(0)
  // 续二十一 (21:34–21:36 bug): the transient status auto-clears after 4.6s. Two identical
  // messages in a row (e.g. topbar copy → help-modal copy of the deploy prompt: both
  // 「已复制部署 Prompt：…」) used to keep the OLD timer (state string unchanged → effect did
  // not re-run), so the timer from the first copy cleared the second copy's status almost
  // immediately. `statusSeq` bumps on every setStatus, even for the same text, so the effect
  // always restarts its timer.
  const [status, setStatusRaw] = React.useState('')
  const [statusSeq, setStatusSeq] = React.useState(0)
  const setStatus = React.useCallback((msg) => { setStatusRaw(msg); setStatusSeq((n) => n + 1) }, [])
  const [importOpen, setImportOpen] = React.useState(false)
  const [helpOpen, setHelpOpen] = React.useState(false)
  // 续十九: one-click copy-deploy-prompt (topbar + help modal/details + footer).
  const [deployCopied, setDeployCopied] = React.useState(false)
  const deployPrompt = React.useMemo(() => buildDeployPrompt(), [])
  const deployTimerRef = React.useRef(null)
  const [importText, setImportText] = React.useState('')
  const [importErrors, setImportErrors] = React.useState([])
  const [exportOpen, setExportOpen] = React.useState(false)
  const [exportIncludeStates, setExportIncludeStates] = React.useState(true)
  const [exportInfo, setExportInfo] = React.useState(null)
  const [exportCopied, setExportCopied] = React.useState(false)
  const [exportError, setExportError] = React.useState('')
  const [stateExportOpen, setStateExportOpen] = React.useState(false)
  const [stateExportInfo, setStateExportInfo] = React.useState(null)
  const [stateExportText, setStateExportText] = React.useState('')
  const [stateExportCopied, setStateExportCopied] = React.useState(false)
  const [stateExportError, setStateExportError] = React.useState('')
  const [pickerOpen, setPickerOpen] = React.useState(false)
  // 续二十一: phones put secondary actions (说明/更新日志/导出/导入/部署 Prompt/GitHub) in a
  // 「更多」sheet so the top bar only carries brand + timer + puzzle picker + more (no random: 续二十二 removed it — accidental taps lost progress).
  const [moreOpen, setMoreOpen] = React.useState(false)
  const [updateNotesOpen, setUpdateNotesOpen] = React.useState(false)
  // 续二十八（12:26 用户）：独立的「数独求解器」入口（与「逻辑」工具分开；逻辑工具不是求解器）
  const [solverOpen, setSolverOpen] = React.useState(false)
  const [solverInfo, setSolverInfo] = React.useState(null)
  // 续三十五（19:56 用户「完成卡片，正向激励」）：完成题目自动弹完成卡（用时/题目难度/我的技巧难度/分享按钮）。
  const [finishCardOpen, setFinishCardOpen] = React.useState(false)
  const [finishShareNote, setFinishShareNote] = React.useState('')
  const [pickerFilter, setPickerFilter] = React.useState('all')
  // QA fix (2026-12-27): while any modal is open the page behind it is inert, board shortcuts
  // are ignored (client.js checks [data-web-modal]) and Esc only closes the modal. The update
  // toast hides behind modals instead of covering them.
  const anyModal = importOpen || helpOpen || exportOpen || pickerOpen || stateExportOpen || moreOpen || updateNotesOpen || solverOpen || finishCardOpen
  const [progress, setProgress] = React.useState(loadProgress)
  // 续十八: per-puzzle timer (persisted; pause stops accumulation). Tick state re-renders 1×/s.
  const [timerMap, setTimerMap] = React.useState(loadTimerMap)
  const [timerPaused, setTimerPaused] = React.useState(loadTimerPaused)
  // 续三十四（2026-12-29 19:03 用户「完成题目后，停止计时」）：完成 = 81 格全对自动停表。
  // timerFinished 与 timerPaused 是两种不同状态：paused 是用户主动暂停（灰盘 + 中间「继续」按钮）；
  // finished 只是把表停住（不灰盘、不出「继续」；暂停按钮禁用并显示「已完成」）。撤销/改盘使盘面未完成时自动恢复计时。
  const [timerFinished, setTimerFinished] = React.useState(false)
  const [timerElapsed, setTimerElapsed] = React.useState(0)
  // 续二十: desktop layout breakpoint (same 960px as the CSS) decides where the timer renders:
  // desktop → right column above the toolbar; mobile/tablet → under the brand mark in the header.
  const [isDesktop, setIsDesktop] = React.useState(() => {
    try { return window.matchMedia('(min-width: 960px)').matches } catch { return true }
  })
  React.useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    let mq
    try { mq = window.matchMedia('(min-width: 960px)') } catch { return undefined }
    const onChange = () => setIsDesktop(Boolean(mq.matches))
    onChange()
    try { mq.addEventListener('change', onChange); return () => mq.removeEventListener('change', onChange) } catch { try { mq.addListener(onChange); return () => mq.removeListener(onChange) } catch { return undefined } }
  }, [])
  const timerBaseRef = React.useRef(0)
  const timerStartRef = React.useRef(0)
  const timerPrevIdRef = React.useRef('')
  const timerLastSaveRef = React.useRef(0)
  const timerPausedRef = React.useRef(timerPaused)
  timerPausedRef.current = timerPaused
  const timerFinishedRef = React.useRef(timerFinished)
  timerFinishedRef.current = timerFinished
  // 续二十三 (2026-12-29 00:34 user): pause = grayed board + centered「继续」button; going to the
  // background (tab switch / app switch / lock / PWA standalone hidden) auto-pauses the timer.
  // timerPauseAutoRef holds the latest pauseTimer for the document lifecycle listeners (registered once).
  const timerPauseAutoRef = React.useRef(() => {})
  const [pauseOverlayTarget, setPauseOverlayTarget] = React.useState(null)
  const boardHostRef = React.useRef(null)
  const pauseOverlayBtnRef = React.useRef(null)
  const importTextareaRef = React.useRef(null)
  const importFileRef = React.useRef(null)
  const exportTextareaRef = React.useRef(null)
  const stateTextareaRef = React.useRef(null)
  const pickerSelectedRef = React.useRef(null)
  const liveStateRef = React.useRef(null)
  const progressRef = React.useRef(progress)
  progressRef.current = progress
  const activeIdRef = React.useRef('')
  // ---- 续十八 计时器：每题累计用时（本机保存）；暂停期间不计时；换题保存旧题/载入新题 --------
  React.useEffect(() => {
    timerBaseRef.current = timerMap[activeId] || 0
    timerPrevIdRef.current = activeId
    timerFinishedRef.current = false
    setTimerFinished(false)
    timerStartRef.current = timerPausedRef.current ? 0 : Date.now()
    timerLastSaveRef.current = Date.now()
    setTimerElapsed(timerBaseRef.current)
    // 续三十四：子 BoardCard 的 layout effect 可能先于本 effect 报告过完成态（此时基准还是初始值）；
    // 在基准初始化后按当前盘面重新同步一次，刷新已完成盘面时才能显示正确的已完成用时且停表。
    const edNow = liveStateRef.current && liveStateRef.current.editor
    syncTimerCompletion(Boolean(edNow && isBoardSolved(edNow.values)), false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  React.useEffect(() => {
    const prev = timerPrevIdRef.current
    if (!prev || prev === activeId) return
    const oldMs = timerStartRef.current ? timerBaseRef.current + Math.max(0, Date.now() - timerStartRef.current) : timerBaseRef.current
    const saved = Object.assign({}, loadTimerMap(), oldMs > 0 ? { [prev]: Math.round(oldMs) } : {})
    saveTimerMap(saved)
    setTimerMap(saved)
    timerPrevIdRef.current = activeId
    timerBaseRef.current = saved[activeId] || 0
    timerFinishedRef.current = false
    setTimerFinished(false)
    timerStartRef.current = timerPausedRef.current ? 0 : Date.now()
    timerLastSaveRef.current = Date.now()
    setTimerElapsed(timerBaseRef.current)
    // 续三十四：与 mount 同理——切到已完成盘面时按新基准重新同步完成态（切到未完成则计时继续走）。
    // 续三十五：切题到已完成盘面不自动弹完成卡（autoOpen=false），可用计时条「完成卡」重开。
    const edNow = liveStateRef.current && liveStateRef.current.editor
    syncTimerCompletion(Boolean(edNow && isBoardSolved(edNow.values)), false)
  }, [activeId])
  React.useEffect(() => {
    if (timerPaused || timerFinished) return undefined
    const tick = () => {
      const st = timerStartRef.current
      const ms = st ? timerBaseRef.current + Math.max(0, Date.now() - st) : timerBaseRef.current
      setTimerElapsed(ms)
      if (Date.now() - timerLastSaveRef.current > 2400) {
        timerLastSaveRef.current = Date.now()
        const id = activeIdRef.current
        if (id) {
          const map = Object.assign({}, loadTimerMap(), { [id]: Math.round(ms) })
          saveTimerMap(map)
          setTimerMap(map)
        }
      }
    }
    const t = setInterval(tick, 1000)
    return () => clearInterval(t)
  }, [timerPaused, timerFinished])
  React.useEffect(() => {
    const flush = () => {
      try {
        const id = activeIdRef.current
        if (!id) return
        const st = timerStartRef.current
        const ms = st && !timerPausedRef.current ? timerBaseRef.current + Math.max(0, Date.now() - st) : timerBaseRef.current
        saveTimerMap(Object.assign({}, loadTimerMap(), { [id]: Math.round(ms) }))
      } catch { /* ignore */ }
    }
    window.addEventListener('beforeunload', flush)
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', flush)
    return () => {
      window.removeEventListener('beforeunload', flush)
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', flush)
    }
  }, [])
  // 续二十三 (2026-12-29 00:34 user: 「网页能监测到自己有没有退出到后台吗？包括 PWA 添加到主屏幕之后…
  // 我想这时候计时停掉」): auto-pause when the page goes to the background.
  //  - visibilitychange → hidden: tab switch, app switch, screen lock, PWA standalone backgrounded
  //    (iOS Safari home-screen web apps and Android Chrome TWA both fire it);
  //  - freeze (Page Lifecycle): belt-and-braces when the browser freezes a hidden page.
  //  - blur ONLY in PWA standalone mode (iOS home-screen fallback; a normal tab's blur/devtools must
  //    not stop the timer).
  //  - Deliberately NOT pagehide (a plain reload keeps the timer running; pagehide is only used by
  //    `flush` above to save the elapsed time). Returning to the foreground does NOT auto-resume:
  //    the paused timer + gray board + center「继续」button ask the user to confirm before time
  //    keeps counting.
  React.useEffect(() => {
    // Navigation/reload fires pagehide → visibilitychange(hidden) (in that order in Chrome). Leaving
    // the page is NOT "going to the background": flush saves the elapsed time and the next page keeps
    // running (a reload must not silently pause the timer). A real background switch only fires
    // visibilitychange(hidden)/freeze — no pagehide. So: mark unloading on pagehide/beforeunload;
    // defer the hidden pause by ~160ms and skip it when the page is unloading. (The short defer also
    // absorbs any transient hidden state during initial load in a foreground tab.)
    let unloading = false
    let pending = 0
    const clearPending = () => { if (pending) { clearTimeout(pending); pending = 0 } }
    const pauseIfHidden = () => {
      let hidden = false
      try { hidden = document.visibilityState === 'hidden' || document.hidden === true } catch { /* ignore */ }
      clearPending()
      if (!hidden || unloading) return
      pending = setTimeout(() => {
        pending = 0
        if (unloading) return
        try { timerPauseAutoRef.current(true) } catch { /* ignore */ }
      }, 160)
    }
    const onUnloading = () => { unloading = true; clearPending() }
    const onPageshow = () => { unloading = false }
    const onFreeze = () => { if (!unloading) { try { timerPauseAutoRef.current(true) } catch { /* ignore */ } } }
    // PWA installed to the home screen (display-mode: standalone / iOS navigator.standalone): some
    // iOS versions background the app with a window blur before/without a visibilitychange. Pause
    // on blur ONLY in standalone mode — a normal browser tab losing focus (devtools, our own
    // modal, another window on screen) must never stop the timer.
    let standalone = false
    try {
      standalone = Boolean(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true
    } catch { /* ignore */ }
    const onBlur = () => {
      if (!standalone || unloading) return
      clearPending()
      try { timerPauseAutoRef.current(true) } catch { /* ignore */ }
    }
    document.addEventListener('visibilitychange', pauseIfHidden)
    document.addEventListener('freeze', onFreeze)
    window.addEventListener('pagehide', onUnloading)
    window.addEventListener('beforeunload', onUnloading)
    window.addEventListener('pageshow', onPageshow)
    if (standalone) window.addEventListener('blur', onBlur)
    // Opened in a background tab (or restored without a visible frame) → do not count background time.
    pauseIfHidden()
    return () => {
      clearPending()
      document.removeEventListener('visibilitychange', pauseIfHidden)
      document.removeEventListener('freeze', onFreeze)
      window.removeEventListener('pagehide', onUnloading)
      window.removeEventListener('beforeunload', onUnloading)
      window.removeEventListener('pageshow', onPageshow)
      if (standalone) window.removeEventListener('blur', onBlur)
    }
  }, [])
  const timerSnapshot = () => {
    const st = timerStartRef.current
    return st && !timerPausedRef.current ? timerBaseRef.current + Math.max(0, Date.now() - st) : timerBaseRef.current
  }
  // 续二十三: pause/resume are shared by the timer button, the center「继续」overlay button, and the
  // background auto-pause listeners. Persisted paused flag = the paused overlay is restored on reload.
  const persistTimerPaused = (paused) => {
    try { window.localStorage.setItem(TIMER_PAUSE_KEY, paused ? '1' : '0') } catch { /* ignore */ }
  }
  const pauseTimer = (auto) => {
    // 已完成 → 计时已停：不再进入暂停态（不灰盘、不出「继续」；后台切换也不改状态）。
    if (timerFinishedRef.current) return false
    if (timerPausedRef.current) return false
    const cur = timerSnapshot()
    timerBaseRef.current = cur
    timerStartRef.current = 0
    setTimerElapsed(cur)
    const id = activeIdRef.current
    if (id) {
      const map = Object.assign({}, loadTimerMap(), { [id]: Math.round(cur) })
      saveTimerMap(map)
      setTimerMap(map)
    }
    timerPausedRef.current = true
    setTimerPaused(true)
    persistTimerPaused(true)
    setStatus(auto ? '已退到后台，计时自动暂停（回到页面后点盘面「继续」接着计时）' : '计时已暂停（暂停期间不计时；点「继续」接着累计）')
    return true
  }
  const resumeTimer = () => {
    if (timerFinishedRef.current) return false
    if (!timerPausedRef.current) return false
    const now = Date.now()
    const cur = timerSnapshot()
    timerBaseRef.current = cur
    timerStartRef.current = now
    timerLastSaveRef.current = now
    timerPausedRef.current = false
    setTimerPaused(false)
    persistTimerPaused(false)
    setStatus('计时继续')
    return true
  }
  const toggleTimerPause = () => { if (timerFinishedRef.current) return; if (timerPausedRef.current) resumeTimer(); else pauseTimer(false) }
  timerPauseAutoRef.current = (auto) => pauseTimer(Boolean(auto))
  // 续三十四：完成/取消完成 → 停表/恢复计时。与「暂停」严格区分：
  //  - 完成时：冻结当前用时并保存；若当时处于暂停态（极端情况）也退出暂停态（不灰盘）；不写 paused 偏好；
  //  - 撤销/改盘使 81 格不再完整：若未被用户暂停，则从冻结值继续累计（不重置）。
  const syncTimerCompletion = (solved, autoOpen) => {
    const was = timerFinishedRef.current
    if (solved && !was) {
      const cur = timerSnapshot()
      timerBaseRef.current = cur
      timerStartRef.current = 0
      timerLastSaveRef.current = Date.now()
      setTimerElapsed(cur)
      const id = activeIdRef.current
      if (id) {
        try {
          const map = Object.assign({}, loadTimerMap(), { [id]: Math.round(cur) })
          saveTimerMap(map); setTimerMap(map)
        } catch { /* ignore */ }
      }
      if (timerPausedRef.current) {
        timerPausedRef.current = false
        setTimerPaused(false)
        persistTimerPaused(false)
      }
      timerFinishedRef.current = true
      setTimerFinished(true)
      // 续三十五：只有在「本局刚做完」时自动弹完成卡（刷新/切题/导入已完成盘不自动弹，可用计时条上的「完成卡」重开）。
      if (autoOpen !== false) { setFinishShareNote(''); setFinishCardOpen(true) }
      setStatus('已完成：计时已停止（用时 ' + fmtTimer(cur) + '）')
    } else if (!solved && was) {
      timerFinishedRef.current = false
      setTimerFinished(false)
      setFinishCardOpen(false)
      setFinishShareNote('')
      if (!timerPausedRef.current) {
        const now = Date.now()
        timerBaseRef.current = timerSnapshot()
        timerStartRef.current = now
        timerLastSaveRef.current = now
      }
      setStatus('已完成状态已撤销：计时继续')
    }
  }
  // 续二十三: find the board stage inside the mounted BoardCard so the paused overlay can be
  // portaled into [data-sb-web-left] (position:relative) — it then covers exactly the board card
  // (not the toolbar) at every breakpoint. Re-find on puzzle switch / layout changes while paused.
  React.useEffect(() => {
    if (!timerPaused) { setPauseOverlayTarget(null); return undefined }
    let stopped = false
    const find = () => {
      if (stopped) return
      const host = boardHostRef.current
      const el = host && host.querySelector('[data-sb-web-left]')
      if (el) setPauseOverlayTarget((prev) => (prev === el ? prev : el))
    }
    find()
    const t = setInterval(find, 280)
    return () => { stopped = true; clearInterval(t) }
  }, [timerPaused, activeId, isDesktop])
  React.useEffect(() => {
    if (!timerPaused || !pauseOverlayTarget) return undefined
    const t = setTimeout(() => {
      try { if (pauseOverlayBtnRef.current && document.activeElement !== pauseOverlayBtnRef.current) pauseOverlayBtnRef.current.focus({ preventScroll: true }) } catch { /* ignore */ }
    }, 30)
    return () => clearTimeout(t)
  }, [timerPaused, pauseOverlayTarget])
  // ---- 续十八 v2 地址链路（/v2/Nx36/Nx34/Nx25 或 /v2/?addresses=…）-------------------------
  const syncChainUrl = (ids) => {
    if (!IS_V2) return
    try {
      const path = window.location.pathname.replace(/\/+$/, '/')
      const q = ids && ids.length ? '?addresses=' + encodeURIComponent(ids.join('/')) : ''
      window.history.replaceState(null, '', path + q)
    } catch { /* ignore */ }
  }
  const chainSwitch = (id) => {
    if (!id || id === active.id || !puzzles.some((p) => p.id === id)) return
    const p = puzzles.find((x) => x.id === id)
    setActiveId(id)
    setStatus('已切换：' + (p ? shortTitle(p) + ' · ' + p.id : id))
    syncChainUrl(chain)
  }
  const chainStep = (dir) => {
    if (!chain.length) return
    let i = chain.indexOf(active.id)
    if (i < 0) i = dir > 0 ? -1 : chain.length
    const j = Math.max(0, Math.min(chain.length - 1, i + dir))
    if (chain[j] !== active.id) chainSwitch(chain[j])
  }
  const loadChain = (text) => {
    const parsedTokens = parseTestAddressTokens(String(text || ''))
    const ids = knownChainIds(parsedTokens.addresses, ALL_PUZZLES)
    if (!ids.length) { setStatus('没识别到内置题号（内置：Nx25–Nx34、Nx36–Nx95，如 Nx36/Nx34/Nx25/Nx95；Nx35 不在网页内置；可斜杠或空格分隔）'); return }
    setChain(ids)
    syncChainUrl(ids)
    if (ids.indexOf(active.id) < 0) setActiveId(ids[0])
    setStatus('已载入地址链路：' + ids.join(' / ') + (parsedTokens.unknown.length ? '（忽略未识别：' + parsedTokens.unknown.join('、') + '）' : ''))
  }
  React.useEffect(() => {
    if (IS_V2 && chainInit.unknown && chainInit.unknown.length) setStatus('忽略了未识别地址：' + chainInit.unknown.join('、') + '（内置可用 Nx25–Nx34、Nx36–Nx95；Nx35 不在网页内置）')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  React.useEffect(() => () => { if (deployTimerRef.current) clearTimeout(deployTimerRef.current) }, [])
  const handleEditorState = React.useCallback((state) => {
    liveStateRef.current = state
    // 续三十四：完成题目（81 格全对）自动停止计时；撤销/改盘变回未完成时自动恢复。
    // 注意：切题/首次挂载时子 BoardCard 的 layout effect 先于父级 mount/switch effect 运行，
    // 此时计时基准仍属旧题（或被覆盖成旧题累计）——只有「当前题 = 计时基准题」时才在这里同步；
    // 切题/挂载由对应 effect 在初始化新题基准后按 liveStateRef 重新同步（syncTimerCompletion）。
    const id = activeIdRef.current
    if (id && id === timerPrevIdRef.current) {
      try {
        const ed = state && state.editor
        syncTimerCompletion(Boolean(ed && isBoardSolved(ed.values)), true)
      } catch { /* ignore */ }
    }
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

  const puzzles = React.useMemo(() => (imported ? [...ALL_PUZZLES, imported] : ALL_PUZZLES), [imported])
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
    const t = setTimeout(() => setStatusRaw(''), 4600)
    return () => clearTimeout(t)
  }, [status, statusSeq])

  React.useEffect(() => {
    if (!anyModal) return undefined
    // Capture phase so Esc is consumed by the modal before the board's own keydown
    // handler (client.js, also capture on window) can clear the selection/multi under it.
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      if (moreOpen) setMoreOpen(false)
      else if (pickerOpen) setPickerOpen(false)
      else if (exportOpen) setExportOpen(false)
      else if (stateExportOpen) setStateExportOpen(false)
      else if (importOpen) setImportOpen(false)
      else if (updateNotesOpen) setUpdateNotesOpen(false)
      else if (solverOpen) setSolverOpen(false)
      else if (finishCardOpen) { setFinishCardOpen(false); setFinishShareNote('') }
      else if (helpOpen) setHelpOpen(false)
    }
    window.addEventListener('keydown', onKey, true)
    // Make the page behind the dialog inert (no Tab focus / no stray activation on header
    // buttons). Set as a DOM attribute in an effect — React 18 does not map `inert` reliably.
    const inertEls = Array.from(document.querySelectorAll('.app-header, .main, .app-footer, .status, .sb-update'))
    for (const el of inertEls) { try { el.setAttribute('inert', '') } catch { /* ignore */ } }
    const t = importOpen
      ? setTimeout(() => { try { importTextareaRef.current && importTextareaRef.current.focus() } catch { /* ignore */ } }, 30)
      : null
    return () => {
      window.removeEventListener('keydown', onKey, true)
      clearTimeout(t)
      for (const el of inertEls) { try { el.removeAttribute('inert') } catch { /* ignore */ } }
    }
  }, [importOpen, helpOpen, exportOpen, pickerOpen, stateExportOpen, moreOpen, updateNotesOpen, solverOpen, finishCardOpen, anyModal])

  // Move focus into the help / export dialogs when they open (picker & import focus their own
  // controls below); combined with inert on the page behind, Tab stays inside the dialog.
  React.useEffect(() => {
    if (!helpOpen && !exportOpen && !stateExportOpen && !moreOpen && !solverOpen && !finishCardOpen) return undefined
    const sel = moreOpen ? '[data-web-more-menu]' : finishCardOpen ? '[data-web-finish-card] .modal-close' : helpOpen ? '[data-web-help-modal] .modal' : solverOpen ? '[data-web-solver-modal] .modal' : exportOpen ? '[data-web-export-modal] .modal' : '[data-web-state-modal] .modal'
    const t = setTimeout(() => {
      try {
        const el = document.querySelector(sel)
        if (el) { if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }) }
      } catch { /* ignore */ }
    }, 40)
    return () => clearTimeout(t)
  }, [helpOpen, exportOpen, stateExportOpen, moreOpen, solverOpen, finishCardOpen])

  // Move focus into the level-card dialog (selected card, or the dialog itself) when it opens.
  // 续二十九（2026-12-29 13:03 用户「选题卡片请展开的时候停在那个当前正在做的卡片这一块，现在我要往下滑很多。
  // 这个设计的动机是因为大部分人打开选题卡片是想做下一题」）：打开/切换筛选时，把滚动区停在当前卡片这一块——
  // 当前卡片竖直居中（上下都能看到邻近题，尤其下一题就在下面）；当前题不在该筛选结果里（如切到别的难度/没做过）
  // 则回到列表顶部。用户手动滚动不被影响（只在 open / filter 变化时定位一次）。
  React.useEffect(() => {
    if (!pickerOpen) return undefined
    const t = setTimeout(() => {
      try {
        const el = pickerSelectedRef.current
        const sc = document.querySelector('[data-web-picker-scroll]')
        if (sc) {
          if (el && sc.contains(el)) {
            const er = el.getBoundingClientRect()
            const sr = sc.getBoundingClientRect()
            const max = Math.max(0, sc.scrollHeight - sc.clientHeight)
            const want = sc.scrollTop + (er.top - sr.top) - (sc.clientHeight - er.height) / 2
            sc.scrollTop = Math.max(0, Math.min(max, Math.round(want)))
          } else {
            sc.scrollTop = 0
          }
        }
        if (el && typeof el.focus === 'function') el.focus({ preventScroll: true })
      } catch { /* ignore */ }
    }, 40)
    return () => clearTimeout(t)
  }, [pickerOpen, pickerFilter])

  /** 续二十七：把识别出的导出记录 / 导出状态 / 快照还原到当前网站（写本机 draft + 切题 + 重置计时/进度）。 */
  const runImportRecord = React.useCallback((det) => {
    const plan = planRecordImport(det)
    if (!plan.ok) return { ok: false, errors: plan.errors || ['记录无法导入。'] }
    const target = plan.target
    const scope = SCOPE + ':' + target.id
    try { clearDraft(plan.baseModel, SESSION, scope) } catch { /* ignore */ }
    const saved = saveDraft(plan.baseModel, SESSION, plan.editor, scope, plan.history)
    if (!saved || !saved.ok) return { ok: false, errors: ['写入本机存储失败（可能浏览器空间不足）：' + String((saved && saved.error) || '未知错误')] }
    try {
      const nextProg = Object.assign({}, progressRef.current, { [target.id]: { edited: true, filled: plan.filled, candidates: plan.candidateCells, updatedAt: Date.now() } })
      progressRef.current = nextProg
      setProgress(nextProg)
      saveProgress(nextProg)
    } catch { /* ignore */ }
    try {
      const map = Object.assign({}, loadTimerMap(), { [target.id]: 0 })
      saveTimerMap(map)
      setTimerMap(map)
      if (target.id === activeIdRef.current) {
        timerBaseRef.current = 0
        timerFinishedRef.current = false
        setTimerFinished(false)
        timerStartRef.current = timerPausedRef.current ? 0 : Date.now()
        timerLastSaveRef.current = Date.now()
        setTimerElapsed(0)
      }
    } catch { /* ignore */ }
    if (plan.isCustom) { setImported(plan.importedPuzzle); setActiveId(CUSTOM_ID) } else setActiveId(target.id)
    setNonce((n) => n + 1)
    setImportOpen(false)
    setImportText('')
    setImportErrors([])
    const targetLabel = plan.isCustom ? '自定义题目（' + String(plan.importedPuzzle.givensCount) + ' 给定）' : shortTitle(target) + ' · ' + target.id
    let msg = '已导入' + (det.kind === 'record' ? '记录' : '状态') + '：' + targetLabel + ' · ' + String(plan.filled) + '/81 格 · 候选 ' + String(plan.candidateCells) + ' 格'
    if (plan.timelineMode === 'full') msg += ' · 时间轴 ' + String(plan.history.entries.length) + ' 节点'
    else msg += ' · 时间轴仅「开始 → 导入记录」'
    if (plan.futureDropped) msg += '（回看留下的 ' + String(plan.futureDropped) + ' 个灰色未来节点未导入）'
    if (plan.timelineMode !== 'full' && det.kind === 'record') {
      msg += det.format === 'sudoku-board/web-record@1'
        ? '；.md 回放不含每步状态（要连时间轴导入请用导出记录 .json）'
        : '；要连时间轴一起导入，导出记录时请勾选「附带每步完整状态」'
    }
    if (saved.degraded) msg += '（存储受限，时间轴已缩短）'
    setStatus(msg)
    return { ok: true, plan }
  }, [])

  /** 解析并载入：自动识别 题面文本 / 导出记录 / 导出状态 / 快照；返回 {ok, errors} 供弹窗显示错误。 */
  const runImport = React.useCallback(async (raw) => {
    const text = String(raw == null ? '' : raw)
    const det = detectImportPayload(text)
    if (det.kind === 'invalid') return { ok: false, errors: [det.reason || '无法识别的数据格式。'] }
    if (det.kind === 'record' || det.kind === 'state') return runImportRecord(det)
    const result = await parsePuzzleTextAsync(text)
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
  }, [clearProgressFor, runImportRecord])

  const runImportRef = React.useRef(runImport)
  runImportRef.current = runImport

  // 全局粘贴：不在输入框内直接 Ctrl+V 即可载入——题面（sudoku.coach 81 位 / 9 行网格）或
  // 导出记录 / 导出状态 / 快照（JSON 或含 ```json 代码块的 .md 文本；支持长文本），自动识别格式。
  React.useEffect(() => {
    const onPaste = (e) => {
      const target = e.target
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.isContentEditable)) return
      const text = (e.clipboardData || window.clipboardData) ? (e.clipboardData || window.clipboardData).getData('text') : ''
      if (!text) return
      const recLike = /sudoku-board\/(web-export|web-record|web-state|snapshot)@|sudoku-board-export|"valuesText"\s*:|"puzzleInfo"\s*:|"timelineStates"\s*:/.test(text)
      if (!recLike && text.length > 20000) return
      const maybe = recLike || parsePuzzleText(text).ok || /SCv\d+_|32_[0-9a-v]{16,}/.test(text)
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
    if (!out.ok) setImportErrors(out.errors || ['题面或记录无法识别。'])
  }
  const onImportFileChange = async (e) => {
    const input = e && e.target
    const file = input && input.files && input.files[0]
    if (!file) return
    let text = ''
    try { text = await file.text() } catch (err) { setImportErrors(['读取文件失败：' + String(err && err.message ? err.message : err)]); return }
    try { input.value = '' } catch { /* ignore */ }
    setImportText(text)
    const out = await runImport(text)
    if (!out.ok) setImportErrors(out.errors || ['文件内容无法识别。'])
  }
  const copyDeployPrompt = async () => {
    const ok = await copyText(deployPrompt)
    if (ok) {
      setDeployCopied(true)
      if (deployTimerRef.current) clearTimeout(deployTimerRef.current)
      deployTimerRef.current = setTimeout(() => setDeployCopied(false), 2200)
      setStatus('已复制部署 Prompt：发给你的 AI Agent（Claude Code / Codex / DeepSeek Harness…），它会把这个项目拉到本地并部署到你自己的 GitHub Pages（或先本地运行）。')
    } else {
      setStatus('复制失败：已打开「说明」——请手动全选复制上面的部署 Prompt（或长按文字框选择）')
      setHelpOpen(true)
      // bring the prompt section into view inside the help modal (it sits below the long help text)
      setTimeout(() => {
        try {
          const el = document.querySelector('[data-web-help-modal] [data-web-deploy-help]')
          if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' })
        } catch { /* ignore */ }
      }, 90)
    }
  }
  const openPicker = () => {
    try {
      const id = activeIdRef.current
      if (id) setTimerMap(Object.assign({}, loadTimerMap(), { [id]: Math.round(timerSnapshot()) }))
    } catch { /* ignore */ }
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
  /** Shared live record assembly (snapshot + timeline + view) for all exports. */
  const currentRecordData = React.useCallback(() => {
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
    const view = {
      mode: matches ? live.mode : 'highlight',
      selectedCells,
      multiMode,
      highlightDigit: matches ? live.highlightDigit : 0,
      edited: matches ? Boolean(live.edited) : Boolean(snap.edited),
    }
    return { live, matches, base, editor, display, rawHistory, entries, current, selectedCells, multiMode, snap, view }
  }, [parsed])

  const puzzleMeta = () => ({
    id: active.id,
    title: active.title,
    shortTitle: shortTitle(active),
    level: active.level || '',
    givensCount: active.givensCount,
    source: active.id === CUSTOM_ID ? 'custom' : 'builtin',
  })
  const pageUrl = () => (typeof location !== 'undefined' ? location.origin + location.pathname : '')

  /**
   * 导出记录（自包含 JSON，给 DSH 分析/校验）：DSH-snapshot-compatible fields for the current
   * board + complete timeline (active path + gray future nodes) + optional per-step full states.
   */
  const buildExport = React.useCallback((includeStates) => {
    const rec = currentRecordData()
    const { live, matches, base, entries, current, snap, view } = rec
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
        url: pageUrl(),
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
      view: { ...view },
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
  }, [currentRecordData, active])

  /** 可读 Markdown 做题记录（导出记录 → 下载 .md）：题目/盘面/时间轴/回放 JSON。 */
  const buildRecordDocNow = React.useCallback(() => {
    const rec = currentRecordData()
    return buildRecordDoc({
      puzzle: puzzleMeta(),
      snapshot: rec.snap,
      entries: rec.entries,
      current: rec.current,
      view: rec.view,
      sourceUrl: pageUrl(),
      now: new Date(),
    })
  }, [currentRecordData, active])

  /** 题目状态导出（导出状态）：想请教 + 盘面 + 候选 + 标注 + 完整状态 JSON（无时间轴）。 */
  const buildStateExportNow = React.useCallback(() => {
    const rec = currentRecordData()
    return buildStateExport({
      puzzle: puzzleMeta(),
      snapshot: rec.snap,
      entries: rec.entries,
      current: rec.current,
      view: rec.view,
      sourceUrl: pageUrl(),
      now: new Date(),
    })
  }, [currentRecordData, active])

  // ---- 导出记录 modal state / actions --------------------------------------
  const refreshExport = React.useCallback((includeStates) => {
    const info = buildExport(includeStates)
    setExportInfo(info)
    setExportCopied(false)
    setExportError('')
    return info
  }, [buildExport])
  const openExport = () => {
    // 续二十七：默认附带每步完整状态，导出的 .json 才能回本页「导入」连时间轴一起还原（可取消勾选减体积）。
    setExportIncludeStates(true)
    setExportOpen(true)
    refreshExport(true)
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
      const filename = 'sudoku-export-' + active.id + '-' + exportInfo.stateId + '.json'
      if (!downloadBlob(filename, exportInfo.raw, 'application/json')) throw new Error('下载失败')
      setStatus('已下载记录 JSON：' + filename)
    } catch (err) {
      setExportError('下载失败：' + String(err && err.message ? err.message : err))
    }
  }
  const downloadRecordMd = () => {
    try {
      const doc = buildRecordDocNow()
      if (!downloadBlob(doc.filename, doc.markdown, 'text/markdown;charset=utf-8')) throw new Error('下载失败')
      setExportError('')
      setStatus('已下载记录 Markdown：' + doc.filename)
    } catch (err) {
      setExportError('下载记录 Markdown 失败：' + String(err && err.message ? err.message : err))
    }
  }

  // ---- 导出状态 modal state / actions --------------------------------------
  // 续三十四（19:07 用户）：「数独求解器应该是根据当前盘面状态给出下一步的提示」。
  // 改为按当前盘面（已填数字 + 候选标记；题目给定合并）给下一步提示：技巧/理由/要填的格或要删的候选；
  // 只读、不改盘面、不直接给完整答案；逻辑阶梯无单步的 7+ 题回退为唯一解的一格提示；试填错误/矛盾先指出要撤销的格。
  const openSolver = () => {
    try {
      if (!parsed.ok) { setSolverInfo({ ok: false, reason: '当前题面还无法解析，先载入题目后再看下一步提示' }); setSolverOpen(true); return }
      const model = parsed.model || {}
      const st = model.state || {}
      const variant = String(st.variant || model.variant || 'classic')
      if (variant !== 'classic') {
        setSolverInfo({ ok: false, reason: '数独求解器仅支持经典 9×9（混沌盘/不规则区域暂不支持）；逻辑工具仍可用' })
        setSolverOpen(true); return
      }
      const toObj = (x) => {
        if (x instanceof Map || (x && typeof x.entries === 'function' && typeof x.get === 'function')) {
          const o = {}
          for (const [k, v] of x.entries()) o[k] = Number(v && typeof v === 'object' ? v.digit : v)
          return o
        }
        return x && typeof x === 'object' ? x : {}
      }
      const live = liveStateRef.current
      const ed = live && live.editor
      const base = live && live.base
      const givens = toObj(base && base.givens ? base.givens : model.givens)
      const liveValues = toObj(ed && ed.values)
      const baseValues = toObj(st.values)
      const values = Object.assign({}, baseValues, liveValues)
      const candidates = (ed && ed.candidates) || {}
      const hint = nextStepHint({ values, candidates, givens: Object.keys(givens).length ? givens : null })
      const puzzleLabel = (parsed.active && parsed.active.id) || (model.id || '')
      // 续三十八（用户 12:08：「求解器的提示请用图片表示，九宫格加上标注」）：把下一步提示画成
      // 九宫格图（SVG data URL → <img>）：蓝框=技巧格、红框/红线=待删候选、绿框/绿字=可填格、
      // 链类画强链实线/弱链虚线；图片下方保留文字说明与复制/保存按钮；只读不改盘面。
      let hintFigure = null
      try {
        const darkNow = typeof document !== 'undefined' && document.body && document.body.hasAttribute('data-ds-dark-theme')
        hintFigure = buildHintFigure({ values, candidates, givens, hint, dark: darkNow })
      } catch (err) { hintFigure = null }
      setSolverInfo(Object.assign({ puzzleLabel, hintFigure }, hint))
      setSolverOpen(true)
    } catch (err) {
      setSolverInfo({ ok: false, reason: '读取当前盘面失败：' + String(err && err.message ? err.message : err) })
      setSolverOpen(true)
    }
  }
  const saveSolverHintImage = async () => {
    const r = solverInfo
    if (!r || !r.ok || !r.hintFigure) { setStatus('暂无可保存的提示图'); return }
    const fig = r.hintFigure
    const name = 'sudoku-hint-' + (r.techniqueId || r.kind || 'hint') + '.png'
    try {
      const img = new Image()
      await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error('image load failed')); img.src = fig.dataUrl })
      const scale = 2
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(fig.width * scale); canvas.height = Math.round(fig.height * scale)
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('canvas unavailable')
      ctx.scale(scale, scale)
      ctx.drawImage(img, 0, 0)
      const a = document.createElement('a')
      a.href = canvas.toDataURL('image/png')
      a.download = name
      document.body.appendChild(a); a.click(); a.remove()
      setStatus('已保存提示图：' + name)
    } catch (err) {
      // fallback: download the SVG itself
      try {
        const a = document.createElement('a')
        a.href = fig.dataUrl; a.download = name.replace(/\.png$/, '.svg')
        document.body.appendChild(a); a.click(); a.remove()
        setStatus('已保存提示图（SVG）：' + a.download)
      } catch (e2) { setStatus('保存提示图失败：' + String(err && err.message ? err.message : err)) }
    }
  }
  const copySolverHint = async () => {
    const r = solverInfo
    if (!r || !r.ok) return
    const text = String(r.copyText || r.text || '')
    const ok = await copyText(text)
    setStatus(ok ? '已复制下一步提示' : '复制失败：请手动选中/查看提示')
  }
  const openStateExport = () => {
    try {
      const info = buildStateExportNow()
      setStateExportInfo(info)
      setStateExportText(info.message)
      setStateExportCopied(false)
      setStateExportError('')
      setStateExportOpen(true)
    } catch (err) {
      setStatus('生成题目状态失败：' + String(err && err.message ? err.message : err))
    }
  }
  const copyStateExport = async () => {
    if (!stateExportInfo) return
    const message = stateExportText || stateExportInfo.message
    let ok = false
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(message)
        ok = true
      }
    } catch { ok = false }
    if (!ok) {
      try {
        const ta = stateTextareaRef.current
        if (ta) { ta.focus(); ta.select(); ok = document.execCommand('copy') }
      } catch { ok = false }
    }
    if (ok) {
      setStateExportCopied(true)
      setStateExportError('')
      try { setTimeout(() => setStateExportCopied(false), 2600) } catch { /* ignore */ }
    } else {
      setStateExportError('自动复制失败：请在文本框内全选（Ctrl/Cmd+A）后手动复制。')
      try { stateTextareaRef.current && stateTextareaRef.current.select() } catch { /* ignore */ }
    }
  }
  const downloadStateMd = () => {
    if (!stateExportInfo) return
    try {
      if (!downloadBlob(stateExportInfo.filename, stateExportText || stateExportInfo.message, 'text/markdown;charset=utf-8')) throw new Error('下载失败')
      setStateExportError('')
      setStatus('已下载状态 Markdown：' + stateExportInfo.filename)
    } catch (err) {
      setStateExportError('下载状态 Markdown 失败：' + String(err && err.message ? err.message : err))
    }
  }
  const downloadStateJson = () => {
    if (!stateExportInfo) return
    try {
      if (!downloadBlob(stateExportInfo.jsonFilename, stateExportInfo.stateJsonPretty, 'application/json')) throw new Error('下载失败')
      setStateExportError('')
      setStatus('已下载状态 JSON：' + stateExportInfo.jsonFilename)
    } catch (err) {
      setStateExportError('下载状态 JSON 失败：' + String(err && err.message ? err.message : err))
    }
  }

  // 续十八/续二十/续二十八: per-puzzle timer (saved locally). ONE timer node, placed responsively:
  // - desktop (≥960px): OUTSIDE ABOVE the right tools card, centred over it ([data-sb-web-right-col]
  //   top slot; 2026-12-29 user: 计时按钮贴在右侧「工具卡片」外上面 — no longer inside the card's header row)
  // - mobile/tablet (<960px): under the brand mark in the app header (uses the empty corner
  //   below the logo next to the two-row controls — no extra row, no squeeze on the board).
  // 续三十五：完成卡 model（用时/题目难度 SE/我的技巧难度/对比/分享文案）在打开时按当前时间轴现算；
  // 纯函数 buildFinishCard 负责重放时间轴（撤销/重启/回看）、解析逻辑工具标签、分类手动填数、算 SE 对比。
  const finishCard = React.useMemo(() => {
    if (!finishCardOpen) return null
    try {
      const live = liveStateRef.current
      const hist = live && live.history ? live.history : { entries: [], current: 0 }
      const gRaw = (live && live.base && live.base.givens) || active.givens || null
      let givens = null
      if (gRaw) givens = typeof gRaw.entries === 'function' ? Object.fromEntries([...gRaw.entries()].map(([k, v]) => [k, Number(v && typeof v === 'object' ? v.digit : v)])) : gRaw
      const isCustom = active.id === CUSTOM_ID
      const puzzleLabel = isCustom ? (active.title || '自定义题目') : (shortTitle(active) + ' · ' + active.id)
      const loc = (typeof window !== 'undefined' && window.location) ? window.location : null
      const siteUrl = loc ? (loc.origin + String(loc.pathname || '/').replace(/v2\/?$/, '')) : 'https://penglingwei.github.io/sudoku-board-dsh/'
      return buildFinishCard({
        entries: hist.entries, current: hist.current,
        puzzleId: active.id, puzzleLabel, puzzleLevel: active.level || '', givens,
        timeMs: timerElapsed, timeText: fmtTimer(timerElapsed), siteUrl,
      })
    } catch (err) {
      setStatus('完成卡生成失败：' + String(err && err.message ? err.message : err))
      return null
    }
  }, [finishCardOpen, active.id, active.title, active.level, timerElapsed, nonce])
  const openFinishCard = React.useCallback(() => {
    if (!timerFinishedRef.current) return
    setFinishShareNote('')
    setFinishCardOpen(true)
  }, [])
  const closeFinishCard = () => { setFinishCardOpen(false); setFinishShareNote('') }
  const shareFinishCard = async () => {
    const text = finishCard ? finishCard.shareText : ''
    if (!text) return
    let shared = false
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: '数独完成卡', text })
        shared = true
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return
    }
    if (shared) { setFinishShareNote('已分享完成卡 ✓'); setStatus('已分享完成卡'); return }
    const ok = await copyText(text)
    setFinishShareNote(ok ? '已复制分享文案 ✓' : '复制失败：请手动选中分享文案')
    setStatus(ok ? '已复制分享文案，可粘贴分享' : '复制失败：请手动选中分享文案')
  }
  // 续三十四（19:03 用户）：完成时「停止计时」只停表：状态写「已完成」、按钮禁用；不灰盘、不出「继续」。
  // 暂停按钮仍是用户主动暂停/继续（paused）；完成态的 timerFinished 与 paused 分开。
  const timerStateText = timerFinished ? '已完成' : (timerPaused ? '已暂停' : '计时中')
  const timerToggleLabel = timerFinished ? '已完成，计时已停止' : (timerPaused ? '继续计时' : '暂停计时')
  const timerNode = h('div', {
    className: 'timer-bar' + (timerPaused ? ' is-paused' : '') + (timerFinished ? ' is-finished' : ''),
    'data-web-timer': '', 'data-web-timer-paused': timerPaused ? 'true' : 'false',
    'data-web-timer-finished': timerFinished ? 'true' : 'false',
    'data-web-timer-seconds': String(Math.floor(timerElapsed / 1000)), role: 'group',
    'aria-label': '本题计时 ' + fmtTimer(timerElapsed) + (timerFinished ? '（已完成，计时已停止）' : timerPaused ? '（已暂停）' : ''),
    title: timerFinished ? '本题已完成：计时已停止（用时 ' + fmtTimer(timerElapsed) + '；不灰盘、不出现继续按钮）' : '本题累计用时（保存在本机；暂停期间不计时）',
  },
    h('span', { className: 'timer-icon', 'aria-hidden': 'true' }, timerFinished ? '✓' : '⏱'),
    h('span', { className: 'timer-value', 'data-web-timer-display': '' }, fmtTimer(timerElapsed)),
    h('span', { className: 'timer-state', 'data-web-timer-state': '' }, timerStateText),
    // 续三十五：完成态在计时条上留一个「完成卡」入口（关闭/刷新后可重开查看与分享；不自动弹）。
    timerFinished ? h('button', { key: 'finish-open', type: 'button', className: 'timer-finish-open', 'data-web-finish-open': '', onClick: openFinishCard, title: '查看完成卡 / 分享战绩', 'aria-label': '查看完成卡' }, '完成卡') : null,
    // 续二十二 (22:40 user): 计时胶囊 + 圆形图标按钮一体 —— 暂停/继续只显示图标（⏸ / ▶），
    // 圆形按钮嵌在椭圆胶囊右端；隐藏的 .timer-toggle-label 保留「暂停/继续/已完成」文本给读屏与既有断言。
    h('button', {
      type: 'button', className: 'timer-toggle', 'data-web-timer-toggle': '',
      disabled: timerFinished ? true : undefined,
      'aria-pressed': timerPaused && !timerFinished ? 'true' : 'false', 'aria-label': timerToggleLabel,
      onClick: toggleTimerPause,
      title: timerFinished ? '已完成，计时已停止' : (timerPaused ? '继续计时（暂停期间不计时）' : '暂停计时（暂停期间不计时；再点继续接着累计）'),
    },
      timerFinished
        ? h('svg', { key: 'ic', viewBox: '0 0 16 16', width: '12', height: '12', 'aria-hidden': 'true', focusable: 'false' }, h('path', { d: 'M3 8.2l3.2 3.2L13 4.6', fill: 'none', stroke: 'currentColor', strokeWidth: '2', strokeLinecap: 'round', strokeLinejoin: 'round' }))
        : timerPaused
          ? h('svg', { key: 'ic', viewBox: '0 0 16 16', width: '12', height: '12', 'aria-hidden': 'true', focusable: 'false' }, h('path', { d: 'M5 3.2v9.6c0 .7.8 1.1 1.4.7l7-4.8c.5-.4.5-1.1 0-1.4l-7-4.8C5.8 2.1 5 2.5 5 3.2z' }))
          : h('svg', { key: 'ic', viewBox: '0 0 16 16', width: '12', height: '12', 'aria-hidden': 'true', focusable: 'false' }, h('rect', { x: '4', y: '3', width: '3', height: '10', rx: '1' }), h('rect', { x: '9', y: '3', width: '3', height: '10', rx: '1' })),
      h('span', { key: 'lb', className: 'timer-toggle-label' }, timerFinished ? '已完成' : (timerPaused ? '继续' : '暂停')),
    ),
  )
  const timerDesktop = h('div', { key: 'web-timer-row', className: 'web-timer-row', 'data-web-timer-row': 'right' }, timerNode)
  const timerMobile = h('div', { key: 'brand-timer', className: 'brand-timer', 'data-web-timer-row': 'brand' }, timerNode)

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
      // 续二十三: while the timer is paused the board shows a gray overlay + center「继续」button;
      // BoardCard ignores its board keyboard shortcuts so digits/Z/etc cannot edit behind the overlay.
      inputBlocked: timerPaused,
      largeControls: false,
      // 续十九 (19:02 user「V1测试页里头的那个技能工具在哪啊」): the tools tab + panel are on the formal page too;
      // only /v2/ opens with the tools tab as default. 续二十: 工具 tab is last (F) and ALS is a key inside it.
      logicTools: { groups: LOGIC_TOOL_GROUPS, families: LOGIC_FAMILY_TOOLS, runTool: runLogicTool, defaultTools: IS_V2 },
      webRightTop: isDesktop ? timerDesktop : null,
      onEditorState: handleEditorState,
      insertBoardTag: noop,
      inputActions: {},
      onTagSyncStart: noop,
      onTagSyncCancel: noop,
    })
    : h('div', { className: 'board-error' }, '题目载入失败：' + String(parsed.error || '未知错误'))

  // ---- 版本检测 / 刷新通知（2026-12-26 晚）-------------------------------------
  // 本页版本 = index.html <meta name="sb-version">（构建注入）；定时/切回前台/联网时拉
  // ./version.json（GitHub Pages 最新版本）。不同 → 弹「新版本已就绪」；「稍后」只在
  // 本标签页记住该版本（sessionStorage），出现更新版本仍会再提醒；「立即刷新」带
  // ?v=<新版本> 重新加载（新 index 引 app.js?v=<版本>，拿到新资源；草稿/进度自动保留）。
  const [updateVersion, setUpdateVersion] = React.useState('')
  // 续七: '' | 'loading' | 'slow'（点击「立即刷新」后的旧页面反馈）+ updateDoneVersion（重载完成确认条）。
  const [updatePhase, setUpdatePhase] = React.useState('')
  const [updateDoneVersion, setUpdateDoneVersion] = React.useState('')
  const refreshingRef = React.useRef(false)
  // 续七: 挂载时的一次性收尾 ——
  //  1) 移除 index.html 内联的「正在加载新版本…」启动页（它在 app.js 到达前就画出来了）；
  //  2) 读到并清除 update-reloading 标记 → 弹「已更新到最新版本」确认条（2.8s 自动消失）；
  //  3) bfcache 返回旧页面时复位加载态（不能卡在「正在加载新版本…」）。
  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return undefined
    try { const sp = document.getElementById('boot-splash'); if (sp && sp.parentNode) sp.parentNode.removeChild(sp) } catch { /* ignore */ }
    let wasReloading = ''
    try { wasReloading = readReloading(window.sessionStorage); if (wasReloading) writeReloading(window.sessionStorage, '') } catch { /* ignore */ }
    if (wasReloading) {
      let lv = ''
      try { const m = document.querySelector('meta[name="sb-version"]'); lv = normalizeVersion(m ? m.getAttribute('content') : '') } catch { /* ignore */ }
      setUpdateDoneVersion(lv || wasReloading)
      // 续二十七: 更新刷新完成后自动弹出「更新说明」面板（实现了什么 / 还没实现什么）。
      setUpdateNotesOpen(true)
    }
    const onPageShow = (e) => {
      if (!e || !e.persisted) return
      refreshingRef.current = false
      setUpdatePhase('')
      try { writeReloading(window.sessionStorage, '') } catch { /* ignore */ }
    }
    window.addEventListener('pageshow', onPageShow)
    return () => { window.removeEventListener('pageshow', onPageShow) }
  }, [])
  // 续七: 旧页面加载态超过 6 秒 → slow 文案（网络慢时别让用户以为卡死）。
  React.useEffect(() => {
    if (updatePhase !== 'loading') return undefined
    const t = setTimeout(() => { if (refreshingRef.current) setUpdatePhase('slow') }, UPDATE_SLOW_MS)
    return () => clearTimeout(t)
  }, [updatePhase])
  // 续七: 「已更新到最新版本」确认条自动消失。
  React.useEffect(() => {
    if (!updateDoneVersion) return undefined
    const t = setTimeout(() => setUpdateDoneVersion(''), UPDATE_DONE_MS)
    return () => clearTimeout(t)
  }, [updateDoneVersion])
  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return undefined
    const meta = document.querySelector('meta[name="sb-version"]')
    const local = normalizeVersion(meta ? meta.getAttribute('content') : '')
    if (!local || local === 'dev') return undefined
    let stopped = false
    let timer = null
    let inflight = false
    const run = async () => {
      if (stopped || inflight) return
      if (document.visibilityState === 'hidden') return
      inflight = true
      try {
        const remote = await fetchRemoteVersion({ url: window.location.href })
        if (stopped || !remote) return
        const dismissed = readDismissed(window.sessionStorage)
        if (shouldNotifyUpdate({ remote, local, dismissed })) setUpdateVersion(remote)
        else if (remote === local) setUpdateVersion('')
      } finally {
        inflight = false
      }
    }
    const kick = (delay) => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => { timer = null; run() }, delay === undefined ? 700 : delay)
    }
    const t0 = setTimeout(() => { run() }, UPDATE_INITIAL_DELAY_MS)
    const iv = setInterval(() => { run() }, UPDATE_POLL_MS)
    const onVisible = () => { if (document.visibilityState === 'visible') kick(500) }
    const onFocus = () => kick(900)
    const onOnline = () => kick(500)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onFocus)
    window.addEventListener('online', onOnline)
    return () => {
      stopped = true
      clearTimeout(t0)
      if (timer) clearTimeout(timer)
      clearInterval(iv)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('online', onOnline)
    }
  }, [])
  const dismissUpdate = React.useCallback(() => {
    if (refreshingRef.current) return
    const v = updateVersion
    if (!v) return
    try { writeDismissed(window.sessionStorage, v) } catch { /* ignore */ }
    setUpdateVersion('')
  }, [updateVersion])
  const refreshForUpdate = React.useCallback(() => {
    if (refreshingRef.current) return
    refreshingRef.current = true
    const v = updateVersion || ''
    const target = reloadUrlForVersion(window.location.href, v)
    // 新文档的 index.html 内联脚本会读这个标记 → 在 app.js?v=<新版本> 到达前就画出
    // 「正在加载新版本…」启动页（App 挂载后清除标记并弹「已更新到最新版本」确认）。
    try { writeReloading(window.sessionStorage, v || '1') } catch { /* ignore */ }
    setUpdatePhase('loading')
    let started = false
    const go = () => {
      if (started) return
      started = true
      try { window.location.replace(target) } catch { try { window.location.reload() } catch { /* ignore */ } }
    }
    // 先让加载态画出来并停留约 0.35–0.4s（足够让用户看到按钮变「正在加载新版本…」+ 进度条），
    // 再开始导航 —— 浏览器一旦开始换文档，旧页面会立刻被新文档替换（新文档 index.html 到达前
    // 是空白，随后由内联启动页接力）。rAF×2 保证加载态已上屏；80ms 定时器是 rAF 被节流时的兜底。
    let navTimer = null
    const arm = () => { if (navTimer) return; navTimer = setTimeout(go, 320) }
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => requestAnimationFrame(arm))
      setTimeout(arm, 80)
    } else {
      arm()
    }
  }, [updateVersion])

  // 续二十 (2026-12-28 20:16 user): 电脑端计时器移到右边工具栏上方；手机端卡在左上角图标下面。
  // The address chain (/v2/ only) stays in the board bar above the board.
  const chainBar = IS_V2
    ? h('div', { className: 'chain-bar', 'data-web-chain-bar': '', 'data-web-chain-count': String(chain.length) },
      h('span', { className: 'chain-label' }, '地址链路'),
      chain.length
        ? h('div', { className: 'chain-chips' }, chain.map((id) => {
          const p = puzzles.find((x) => x.id === id)
          const current = id === active.id
          return h('button', {
            key: 'chip:' + id, type: 'button', className: 'chain-chip' + (current ? ' is-current' : ''), 'data-web-chain-chip': id, 'aria-pressed': current ? 'true' : 'false',
            title: p ? (p.id + ' · ' + p.title + '（点击切到该题）') : id, onClick: () => chainSwitch(id),
          }, (p ? shortTitle(p) : id) + ' · ' + id + (current ? ' · 当前' : ''))
        }))
        : h('span', { className: 'chain-empty' }, '未设链路'),
      chain.length
        ? h('span', { className: 'chain-nav' },
          h('button', { type: 'button', className: 'btn btn-ghost btn-mini', 'data-web-chain-prev': '', disabled: chain.indexOf(active.id) <= 0, onClick: () => chainStep(-1), title: '上一个地址' }, '‹ 上一题'),
          h('button', { type: 'button', className: 'btn btn-ghost btn-mini', 'data-web-chain-next': '', disabled: chain.indexOf(active.id) < 0 || chain.indexOf(active.id) >= chain.length - 1, onClick: () => chainStep(1), title: '下一个地址' }, '下一题 ›'),
        )
        : null,
      h('form', { className: 'chain-form', onSubmit: (e) => { e.preventDefault(); loadChain(chainInput) } },
        h('input', {
          className: 'chain-input', 'data-web-chain-input': '', value: chainInput, onChange: (e) => setChainInput(e.target.value),
          placeholder: 'Nx36/Nx34/Nx25', 'aria-label': '地址链路（如 Nx36/Nx34/Nx25）', spellCheck: false, autoComplete: 'off',
        }),
        h('button', { type: 'submit', className: 'btn btn-ghost btn-mini', 'data-web-chain-go': '' }, '载入'),
      ),
    )
    : null
  const boardBar = chainBar ? h('div', { className: 'board-bar', 'data-web-board-bar': '' }, chainBar) : null
  // 续二十三 (2026-12-29 00:34 user): paused → board grays out, big「▶ 继续」button sits in the
  // middle of the board; clicking it (or the timer capsule's icon button) resumes the clock.
  const pauseOverlay = timerPaused && pauseOverlayTarget
    ? ReactDOM.createPortal(h('button', {
      key: 'timer-paused-overlay', type: 'button', ref: pauseOverlayBtnRef, className: 'timer-paused-overlay',
      'data-web-timer-paused-overlay': '', 'aria-label': '继续计时', title: '继续计时（盘面已暂停）',
      onClick: (e) => { try { e.stopPropagation() } catch { /* ignore */ } resumeTimer() },
      onPointerDown: (e) => { try { e.stopPropagation() } catch { /* ignore */ } },
      onMouseDown: (e) => { try { e.stopPropagation() } catch { /* ignore */ } },
    }, h('span', { className: 'timer-paused-resume' },
      h('span', { className: 'timer-paused-play', 'aria-hidden': 'true' }, '▶'),
      h('span', { className: 'timer-paused-text' }, '继续'),
    )), pauseOverlayTarget)
    : null

  return h('div', { className: 'app' + (chainBar ? ' has-chain-bar' : '') },
    h('header', { className: 'app-header', 'inert': anyModal ? '' : undefined },
      h('div', { className: 'brand-col', 'data-web-brand-col': '' },
        h('div', { className: 'brand' },
          h('img', { className: 'brand-mark', src: './icons/favicon.svg?v=9', alt: '', 'aria-hidden': 'true', width: 32, height: 32, draggable: false }),
          h('h1', null, '数独'),
          IS_V2 ? h('span', { className: 'v2-badge', 'data-web-v2-badge': '', title: 'v2 版本预览：正式页 + 逻辑工具（数对/鱼/翼/链…）+ 地址链路' }, 'v2 预览') : null,
        ),
        isDesktop ? null : timerMobile,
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
        // 更新日志 link (2026-12-28 14:27 user: 「加一个链接吧，链接到changelog，我想知道每次更新更新了哪些东西，是不是我需要的，有没有漏掉东西」)
        h('a', { className: 'btn btn-ghost changelog-link', 'data-web-changelog-link': '', href: 'changelog.html', target: '_blank', rel: 'noopener', title: '更新日志：每次更新改了什么、验证与上线版本、已知未做/另案' }, '更新日志'),
        h('button', { type: 'button', className: 'btn btn-ghost help-open', 'data-web-help-open': '', onClick: () => setHelpOpen(true), title: '使用说明与快捷键（分章节：快速上手 / 求解器 / 逻辑工具 / 快捷键 / 导入导出 / 部署）' }, '说明'),
        // 续四十四（12-30 14:05 用户「电脑端怎么没有看到数独求解器的按钮，放到一级菜单里」）：
        // 顶栏一级入口「数独求解器」——不用进说明里找；≥1040px 显示（手机在「更多 → 数独求解器」）。
        h('button', {
          type: 'button', className: 'btn btn-ghost solver-top', 'data-web-solver-top': '',
          onClick: openSolver, title: '数独求解器：按当前盘面给下一步提示（技巧/理由/填删；只读；与逻辑工具分开）',
        }, '数独求解器'),
        h('button', { type: 'button', className: 'btn btn-ghost export-open', 'data-web-export-open': '', disabled: !parsed.ok, onClick: openExport, title: '导出记录：当前盘面 + 标注 + 时间轴/历史（自包含 JSON；复制给助手或下载 .json/.md）' }, h('span', { className: 'btn-full' }, '导出记录'), h('span', { className: 'btn-short' }, '记录')),
        h('button', { type: 'button', className: 'btn btn-ghost state-export-open', 'data-web-state-open': '', disabled: !parsed.ok, onClick: openStateExport, title: '导出状态：当前盘面 + 候选 + 标注 + 完整状态 JSON + 求分析/提示（复制给助手或下载 .md/.json）' }, h('span', { className: 'btn-full' }, '导出状态'), h('span', { className: 'btn-short' }, '状态')),
        h('button', { type: 'button', className: 'btn btn-primary', 'data-web-import-open': '', onClick: openImport, title: '导入：题面 / 导出记录 / 导出状态（自动识别格式；可选 .json / .md 文件）' }, h('span', { className: 'btn-full' }, '导入'), h('span', { className: 'btn-short' }, '导入')),
        // 一键「复制部署 Prompt」（2026-12-28 晚 18:56 user）：把项目交给别人的 AI Agent，部署到他们自己的 GitHub Pages / 本地。
        h('button', {
          type: 'button', className: 'btn btn-ghost deploy-prompt-open', 'data-web-deploy-prompt': '', 'data-web-deploy-copied': deployCopied ? 'true' : 'false',
          onClick: copyDeployPrompt, title: '复制部署 Prompt：发给你的 AI Agent，把这个项目拉到本地并部署到你自己的 GitHub Pages（或本地运行）',
          'aria-label': '复制部署 Prompt（发给 AI Agent，部署到你自己的 GitHub Pages）',
        }, deployCopied ? '已复制 ✓' : '复制部署 Prompt'),
        // Standard GitHub repo link at the top-right corner (2026-12-27 晚（续五）user: “加一个 GitHub 的仓库链接…右上角有一个 GitHub 的 icon”).
        h('a', {
          className: 'gh-link', href: 'https://github.com/penglingwei/sudoku-board-dsh', target: '_blank', rel: 'noopener noreferrer',
          'data-web-github-link': '', 'aria-label': 'GitHub 仓库：penglingwei/sudoku-board-dsh', title: 'GitHub 仓库 · penglingwei/sudoku-board-dsh（源码 / Issue）',
        }, h('svg', { viewBox: '0 0 16 16', width: 20, height: 20, 'aria-hidden': 'true', focusable: 'false' }, h('path', { fill: 'currentColor', d: 'M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z' }))),
      ),
      // 续二十一 (2026-12-28 21:30 user: 手机端棋盘上面 icon/计时/选关卡/按钮 太杂乱): phones keep
      // only brand + timer + level picker + these two compact buttons in the top bar; every other
      // action lives in the 「更多」 sheet below. Hidden on desktop/tablet.
      h('button', {
        type: 'button', className: 'btn btn-ghost mob-only mob-more', 'data-web-more-open': '', 'aria-label': '更多操作', 'aria-haspopup': 'dialog', 'aria-expanded': moreOpen ? 'true' : 'false', title: '更多：说明 / 更新日志 / 导出 / 导入 / 部署 Prompt / GitHub', onClick: () => setMoreOpen(true),
      }, h('svg', { viewBox: '0 0 16 16', width: 18, height: 18, 'aria-hidden': 'true', focusable: 'false' }, h('circle', { key: 'a', cx: 3, cy: 8, r: 1.35, fill: 'currentColor' }), h('circle', { key: 'b', cx: 8, cy: 8, r: 1.35, fill: 'currentColor' }), h('circle', { key: 'c', cx: 13, cy: 8, r: 1.35, fill: 'currentColor' }))),
    ),
    status ? h('div', { className: 'status', role: 'status', 'inert': anyModal ? '' : undefined }, status) : null,
    h('main', { className: 'main', 'inert': anyModal ? '' : undefined },
      boardBar,
      parsed.ok
        ? h('div', {
          className: 'board-host' + (timerPaused ? ' is-timer-paused' : ''), 'data-web-board-host': '', 'data-web-timer-paused': timerPaused ? 'true' : 'false',
          ref: boardHostRef,
        }, board, pauseOverlay)
        : board,
      h('p', { className: 'save-hint' }, '进度自动保存在本机浏览器（localStorage）；换题不丢，刷新可继续；每题可用工具条里的「重做」= 在时间轴末尾追加一个「重启」环节并回到题目最初（前面的步骤保留，可回看/撤销）。'),
      h('p', { className: 'save-hint changelog-hint' }, '每次更新改了什么、有没有漏（含已知未做/另案）：', h('a', { href: 'changelog.html', target: '_blank', rel: 'noopener', 'data-web-changelog-hint': '', title: '更新日志：按时间倒序记录用户需求、改动、验证、上线版本与已知未做清单' }, '更新日志 →')),
      h('details', { className: 'help' },
        h('summary', null, '使用说明 · 导入 sudoku.coach 题面 · 快捷键'),
        h('div', { className: 'help-body' }, helpParagraphs({ prompt: deployPrompt, copied: deployCopied, onCopy: copyDeployPrompt, onOpenSolver: () => { setHelpOpen(false); openSolver() } })),
      ),
    ),
    h('footer', { className: 'app-footer', 'inert': anyModal ? '' : undefined },
      h('span', null, 'Sudoku Board · 开源静态页'),
      h('span', null, '内置 70 题 · 支持 sudoku.coach 题面导入' + (IS_V2 ? ' · v2 预览（正式页 + 逻辑工具）' : '')),
      h('span', { className: 'footer-deploy' }, '自建同款：', h('button', {
        type: 'button', className: 'footer-deploy-btn', 'data-web-deploy-prompt-footer': '', 'data-web-deploy-copied': deployCopied ? 'true' : 'false',
        onClick: copyDeployPrompt, title: '复制部署 Prompt：发给你的 AI Agent，部署到你自己的 GitHub Pages（或本地运行）',
      }, deployCopied ? '已复制 ✓' : '复制部署 Prompt')),
    ),
    moreOpen ? h('div', {
      className: 'modal-backdrop more-backdrop', 'data-web-more-modal': '', 'data-web-modal': '',
      onMouseDown: (e) => { if (e.target === e.currentTarget) setMoreOpen(false) },
    },
      h('div', { className: 'modal more-menu', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'more-title', 'data-web-more-menu': '', tabIndex: -1 },
        h('div', { className: 'more-head' },
          h('div', { className: 'more-head-text' },
            h('p', { className: 'picker-eyebrow' }, '数独'),
            h('h2', { id: 'more-title' }, '更多'),
          ),
          h('button', { type: 'button', className: 'modal-close', 'aria-label': '关闭', onClick: () => setMoreOpen(false) }, '×'),
        ),
        h('div', { className: 'more-list' },
          h('button', { type: 'button', className: 'more-item', 'data-web-more-item': 'help', onClick: () => { setMoreOpen(false); setHelpOpen(true) } },
            h('span', { className: 'more-item-main' }, h('span', { className: 'more-item-label' }, '使用说明与快捷键'), h('span', { className: 'more-item-sub' }, '快捷键 Q/W/E/R/A/S/D/F、导入格式、常见问题')),
            h('span', { className: 'more-item-arrow', 'aria-hidden': 'true' }, '›')),
          h('button', { type: 'button', className: 'more-item', 'data-web-more-item': 'solver', onClick: () => { setMoreOpen(false); openSolver() } },
            h('span', { className: 'more-item-main' }, h('span', { className: 'more-item-label' }, '数独求解器'), h('span', { className: 'more-item-sub' }, '独立求解器（不是逻辑工具）：按题目给定求完整解')),
            h('span', { className: 'more-item-arrow', 'aria-hidden': 'true' }, '›')),
          h('button', { type: 'button', className: 'more-item', 'data-web-more-item': 'export', disabled: !parsed.ok, onClick: () => { setMoreOpen(false); openExport() } },
            h('span', { className: 'more-item-main' }, h('span', { className: 'more-item-label' }, '导出记录'), h('span', { className: 'more-item-sub' }, '当前盘面 + 标注 + 时间轴；复制或下载 .json/.md')),
            h('span', { className: 'more-item-arrow', 'aria-hidden': 'true' }, '›')),
          h('button', { type: 'button', className: 'more-item', 'data-web-more-item': 'state', disabled: !parsed.ok, onClick: () => { setMoreOpen(false); openStateExport() } },
            h('span', { className: 'more-item-main' }, h('span', { className: 'more-item-label' }, '导出状态'), h('span', { className: 'more-item-sub' }, '完整盘面状态 JSON；复制给助手分析/求提示')),
            h('span', { className: 'more-item-arrow', 'aria-hidden': 'true' }, '›')),
          h('button', { type: 'button', className: 'more-item', 'data-web-more-item': 'import', onClick: () => { setMoreOpen(false); openImport() } },
            h('span', { className: 'more-item-main' }, h('span', { className: 'more-item-label' }, '导入'), h('span', { className: 'more-item-sub' }, '题面 / 记录 / 状态（自动识别）')),
            h('span', { className: 'more-item-arrow', 'aria-hidden': 'true' }, '›')),
          h('button', { type: 'button', className: 'more-item', 'data-web-more-item': 'deploy', onClick: () => { setMoreOpen(false); copyDeployPrompt() } },
            h('span', { className: 'more-item-main' }, h('span', { className: 'more-item-label' }, deployCopied ? '已复制部署 Prompt ✓' : '复制部署 Prompt'), h('span', { className: 'more-item-sub' }, '发给你的 AI Agent，部署到你自己的 GitHub Pages')),
            h('span', { className: 'more-item-arrow', 'aria-hidden': 'true' }, '›')),
          h('a', { className: 'more-item', 'data-web-more-item': 'changelog', href: 'changelog.html', target: '_blank', rel: 'noopener', onClick: () => setMoreOpen(false) },
            h('span', { className: 'more-item-main' }, h('span', { className: 'more-item-label' }, '更新日志'), h('span', { className: 'more-item-sub' }, '每次更新改了什么、验证与上线版本、已知未做')),
            h('span', { className: 'more-item-arrow', 'aria-hidden': 'true' }, '↗')),
          h('a', { className: 'more-item', 'data-web-more-item': 'github', href: 'https://github.com/penglingwei/sudoku-board-dsh', target: '_blank', rel: 'noopener noreferrer', onClick: () => setMoreOpen(false) },
            h('span', { className: 'more-item-main' }, h('span', { className: 'more-item-label' }, 'GitHub 仓库'), h('span', { className: 'more-item-sub' }, 'penglingwei/sudoku-board-dsh · 源码 / Issue')),
            h('span', { className: 'more-item-arrow', 'aria-hidden': 'true' }, '↗')),
        ),
        h('p', { className: 'more-foot' }, '进度自动保存在本机浏览器；换题不丢，刷新可继续。'),
      ),
    ) : null,
    // 续三十四（19:07 用户）：「数独求解器应该是根据当前盘面状态给出下一步的提示」。
    // 弹层只读展示下一步提示（技巧/理由/要填或要删）；不展示完整答案；不改盘面。
    solverOpen ? h('div', {
      className: 'modal-backdrop solver-backdrop', 'data-web-solver-modal': '', 'data-web-modal': '',
      onMouseDown: (e) => { if (e.target === e.currentTarget) setSolverOpen(false) },
    },
      h('div', { className: 'modal modal-solver', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'solver-title', 'data-web-solver-panel': '', tabIndex: -1 },
        h('div', { className: 'modal-head' },
          h('h2', { id: 'solver-title', 'data-web-solver-title': '' }, '数独求解器 · 下一步提示'),
          h('button', { type: 'button', className: 'modal-close', 'aria-label': '关闭', onClick: () => setSolverOpen(false) }, '×'),
        ),
        h('p', { className: 'solver-lead' }, '按当前盘面状态（已填数字 + 候选标记；未标候选的格自动补合法候选）给出下一步提示：技巧、理由、要填的格或要删的候选；只读、不改盘面、不直接给完整答案。仅经典 9×9。'),
        h('p', { className: 'solver-logic-note', 'data-web-solver-logic-note': '' }, '「逻辑」工具不是数独求解器：它只按你选中的候选/格识别技巧（数对/数链/翼/鱼/剩余/唯一解/ALS），没识别到就报未命中；这里按当前盘面给下一步提示（不是完整答案）；想练「为什么」用逻辑工具，卡住了来看下一步。'),
        (() => {
          const info = solverInfo
          if (!info || !info.ok) {
            return h('div', { className: 'solver-result solver-fail', 'data-web-solver-result': 'fail', 'data-web-solver-reason': '' },
              h('p', null, (info && info.reason) || '当前盘面暂时无法给出下一步提示'),
              h('div', { className: 'solver-actions' }, h('button', { type: 'button', className: 'btn', 'data-web-solver-close': '', onClick: () => setSolverOpen(false) }, '关闭')),
            )
          }
          const resultKind = info.kind || 'hint'
          const placeTxt = (info.placements || []).map((p) => p.cell + '=' + p.digit)
          const elimTxt = (info.eliminations || []).map((e) => e.cell + ':' + e.digit)
          const wrongTxt = (info.wrongCells || []).map((w) => w.cell + '=' + w.value)
          const metaLine = (info.puzzleLabel ? info.puzzleLabel + ' · ' : '') + '当前盘面 ' + String(info.filled || 0) + '/81 格' + (info.hasGivens ? '（含题目给定）' : '（无题目给定）')
          const chips = []
          if (resultKind === 'hint') {
            for (const t of placeTxt) chips.push(h('span', { key: 'p' + t, className: 'solver-chip solver-chip-place', 'data-web-solver-place': t }, '填 ' + t))
            for (const t of elimTxt) chips.push(h('span', { key: 'e' + t, className: 'solver-chip solver-chip-elim', 'data-web-solver-elim': t }, '删 ' + t))
          } else if (resultKind === 'fallback') {
            const t = info.placement.cell + '=' + info.placement.digit
            chips.push(h('span', { key: 'p' + t, className: 'solver-chip solver-chip-place', 'data-web-solver-place': t }, '填 ' + t))
          } else if (resultKind === 'wrong') {
            for (const t of wrongTxt) chips.push(h('span', { key: 'w' + t, className: 'solver-chip solver-chip-elim', 'data-web-solver-wrong': t }, '试填 ' + t))
          }
          const hintBody = resultKind === 'hint'
            ? h('div', { className: 'solver-next' },
              h('div', { className: 'solver-technique', 'data-web-solver-technique-name': '' }, '下一步：' + info.techniqueZh + (info.techniqueEn ? '（' + info.techniqueEn + '）' : '')),
              (info.explanations || []).slice(0, 3).map((ex, i) => h('p', { key: 'ex' + i, className: 'solver-explain', 'data-web-solver-explain': '' }, ex)),
              chips.length ? h('div', { className: 'solver-actions-list', 'data-web-solver-actions-list': '' }, chips) : null,
              h('p', { className: 'solver-foot-note' }, '在盘面应用这一步（删候选/填数）后再打开，会继续给出后面的下一步。'),
            )
            : resultKind === 'fallback'
              ? h('div', { className: 'solver-next' },
                h('div', { className: 'solver-technique', 'data-web-solver-technique-name': '' }, '逻辑阶梯暂无单步'),
                h('p', { className: 'solver-explain', 'data-web-solver-explain': '' }, info.text),
                chips.length ? h('div', { className: 'solver-actions-list', 'data-web-solver-actions-list': '' }, chips) : null,
                h('p', { className: 'solver-foot-note' }, '本题属 7+（强制链/回溯级）：这里只给一格提示，不给完整答案；想练逻辑可用逻辑工具或假设候选。'),
              )
              : h('div', { className: 'solver-next' },
                h('p', { className: 'solver-explain', 'data-web-solver-explain': '' }, info.text),
                chips.length ? h('div', { className: 'solver-actions-list', 'data-web-solver-actions-list': '' }, chips) : null,
              )
          return h('div', { className: 'solver-result', 'data-web-solver-result': resultKind, 'data-web-solver-kind': resultKind, 'data-web-solver-technique': info.techniqueId || '' },
            h('div', { className: 'solver-meta' },
              h('span', { 'data-web-solver-meta': '' }, metaLine),
              h('span', { className: 'solver-readonly' }, '只读 · 不改盘面'),
            ),
            info.hintFigure ? h('figure', { className: 'solver-figure', 'data-web-solver-figure': '', style: { margin: '0 0 10px', padding: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' } },
              h('img', {
                src: info.hintFigure.dataUrl, alt: info.hintFigure.alt, draggable: false,
                'data-web-solver-image': '',
                'data-web-solver-image-kind': resultKind,
                'data-web-solver-image-pattern': info.hintFigure.annotations.patternCells.join(' '),
                'data-web-solver-image-elim': info.hintFigure.annotations.eliminations.join(' '),
                'data-web-solver-image-place': info.hintFigure.annotations.placements.join(' '),
                'data-web-solver-image-links': String(info.hintFigure.annotations.links),
                'data-web-solver-image-wrong': info.hintFigure.annotations.wrongCells.join(' '),
                style: { width: '100%', maxWidth: '400px', height: 'auto', display: 'block', borderRadius: '12px', border: '1px solid var(--border, rgba(148,163,184,.35))', background: '#fff' },
              }),
              h('figcaption', { 'data-web-solver-figure-caption': '', style: { fontSize: '10.5px', color: 'var(--muted, #64748b)', textAlign: 'center', lineHeight: 1.5 } }, '九宫格标注：蓝框=技巧涉及格 · 红框/红线=待删候选 · 绿框/绿字=可填格 · 蓝实线=强链 / 橙虚线=弱链'),
            ) : null,
            hintBody,
            h('div', { className: 'solver-actions' },
              resultKind === 'done' ? null : h('button', { type: 'button', className: 'btn btn-primary', 'data-web-solver-copy': '', onClick: copySolverHint }, resultKind === 'hint' || resultKind === 'fallback' ? '复制下一步提示' : '复制提示'),
              info.hintFigure ? h('button', { type: 'button', className: 'btn', 'data-web-solver-save-image': '', onClick: saveSolverHintImage, title: '把这张九宫格标注提示图保存为 PNG（失败则回退 SVG）' }, '保存提示图') : null,
              h('button', { type: 'button', className: 'btn', 'data-web-solver-close': '', onClick: () => setSolverOpen(false) }, '关闭'),
            ),
          )
        })(),
      ),
    ) : null,
    // 续三十五（19:56 用户「完成卡片，正向激励」）：完成题目自动弹完成卡——用时/题目难度/我的技巧难度/对比/分享；
    // 正向激励；关闭后可从计时条「完成卡」重开；刷新/切题不自动弹。
    finishCardOpen && finishCard ? h('div', {
      className: 'modal-backdrop finish-backdrop', 'data-web-finish-modal': '', 'data-web-modal': '',
      onMouseDown: (e) => { if (e.target === e.currentTarget) closeFinishCard() },
    },
      h('div', { className: 'modal modal-finish', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'finish-title', 'data-web-finish-card': '', tabIndex: -1 },
        h('div', { className: 'finish-head' },
          h('div', { className: 'finish-head-text' },
            h('p', { className: 'finish-eyebrow' }, '完成卡 · 正向激励'),
            h('h2', { id: 'finish-title', 'data-web-finish-title': '' }, '完成！' + (finishCard.verdict.kind === 'harder' ? ' 硬核挑战成功' : finishCard.verdict.kind === 'simpler' ? ' 比标准解更简洁' : '')),
            h('p', { className: 'finish-sub', 'data-web-finish-puzzle': '' }, finishCard.puzzleLabel),
          ),
          h('button', { type: 'button', className: 'modal-close', 'aria-label': '关闭', 'data-web-finish-x': '', onClick: closeFinishCard }, '×'),
        ),
        h('div', { className: 'finish-stats' },
          h('div', { className: 'finish-stat finish-stat-time' },
            h('span', { className: 'finish-stat-label' }, '用时'),
            h('strong', { className: 'finish-time-value', 'data-web-finish-time': '' }, finishCard.timeText),
            h('span', { className: 'finish-stat-note' }, '完成即停表'),
          ),
          h('div', { className: 'finish-stat' },
            h('span', { className: 'finish-stat-label' }, '题目难度'),
            h('strong', { className: 'finish-stat-value', 'data-web-finish-puzzle-diff': '' }, finishCard.puzzleScoreText),
            h('span', { className: 'finish-stat-note' }, finishCard.puzzleScore !== null ? ((finishCard.puzzleLevel && finishCard.puzzleLevel !== '自定义' ? finishCard.puzzleLevel + ' · ' : '') + 'SE 参考分（自算，非官方）') : '自定义题未评 SE 参考分'),
          ),
          h('div', { className: 'finish-stat' },
            h('span', { className: 'finish-stat-label' }, '我的技巧难度'),
            h('strong', { className: 'finish-stat-value', 'data-web-finish-user-diff': '' }, finishCard.userDiffText),
            h('span', { className: 'finish-stat-note' }, finishCard.userScore !== null ? '按本局实际用到的技巧' : '未用逻辑工具/自动1 记录'),
          ),
        ),
        h('div', { className: 'finish-verdict finish-verdict-' + finishCard.verdict.kind, 'data-web-finish-verdict': finishCard.verdict.kind },
          h('strong', { className: 'finish-verdict-title', 'data-web-finish-verdict-title': '' }, finishCard.verdict.title),
          h('p', { className: 'finish-verdict-text', 'data-web-finish-verdict-text': '' }, finishCard.verdict.text),
        ),
        finishCard.used.length ? h('div', { className: 'finish-used', 'data-web-finish-used': '' },
          h('span', { className: 'finish-used-label' }, '本局用到的技巧'),
          finishCard.used.map((t) => h('span', { key: t.id + '|' + t.name, className: 'finish-chip', 'data-web-finish-technique': t.id, 'data-web-finish-weight': t.weight.toFixed(1) }, t.name + ' ' + t.weight.toFixed(1) + (t.count > 1 ? ' ×' + t.count : ''))),
        ) : null,
        finishCard.puzzleScore !== null && finishCard.userScore !== null ? h('div', { className: 'finish-compare', 'data-web-finish-compare': '' },
          (() => {
            const diff = Math.round((finishCard.userScore - finishCard.puzzleScore) * 10) / 10
            const base = '题目 SE ' + finishCard.puzzleScore.toFixed(1) + ' ↔ 你的技巧 ' + finishCard.userScore.toFixed(1)
            if (diff > 0.05) return base + '（更高阶 +' + diff.toFixed(1) + '）'
            if (diff < -0.05) return base + '（更简洁 −' + Math.abs(diff).toFixed(1) + '）'
            return base + '（相当）'
          })(),
        ) : null,
        finishCard.puzzleUxScore !== null ? h('p', { className: 'finish-ux', 'data-web-finish-puzzle-ux': '', title: '体验参考分 = 技巧共识分 + 体验负担（卡点/工作量/扫描/找牌成本）；自算 UX 向参考，非官方' },
          h('b', null, finishCard.puzzleUxText), finishCard.puzzleUxNote ? ' · ' + finishCard.puzzleUxNote : '',
        ) : null,
        h('p', { className: 'finish-explain', 'data-web-finish-explain': '' }, finishCard.explain.puzzle + ' ' + finishCard.explain.user + ' ' + finishCard.explain.weights),
        h('div', { className: 'finish-actions' },
          h('button', { type: 'button', className: 'btn btn-primary', 'data-web-finish-share': '', onClick: shareFinishCard }, '分享战绩'),
          h('button', { type: 'button', className: 'btn', 'data-web-finish-close': '', onClick: closeFinishCard }, '关闭'),
          finishShareNote ? h('span', { className: 'finish-share-note', 'data-web-finish-share-note': '' }, finishShareNote) : null,
        ),
      ),
    ) : null,
    pickerOpen ? h('div', {
      className: 'modal-backdrop picker-backdrop', 'data-web-picker-modal': '', 'data-web-modal': '',
      onMouseDown: (e) => { if (e.target === e.currentTarget) setPickerOpen(false) },
    },
      h('div', { className: 'modal modal-picker', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'picker-title' },
        h('div', { className: 'picker-head' },
          h('div', { className: 'picker-head-text' },
            h('p', { className: 'picker-eyebrow' }, '题目库'),
            h('h2', { id: 'picker-title' }, '选择关卡'),
            h('p', { className: 'picker-sub' }, '共 ' + String(puzzles.length) + ' 道题' + (levelCounts['自定义'] ? '（含 ' + String(levelCounts['自定义']) + ' 道自定义）' : '') + (attemptedCount ? ' · 做过 ' + String(attemptedCount) + ' 道' : '') + (pickerFilter === '奇趣' ? ' · 奇趣 = 技巧看点精选（鱼/翼/唯一矩形/四数组/双色链…），点击卡片切换' : pickerFilter === '硬核' ? ' · 硬核 = 按默认 全标+双值+自动1 开局验收（Nx46–Nx95：自动落子后已知数 23–31、仍需 8–15 步硬技巧、0 步基础染色；Nx56–Nx65 为 2026-12-27 第二弹；Nx66–Nx75 为 2026-12-29 第三弹：7 道有趣逻辑硬核 5.4–6.8 + 3 道 7 分以上示例 8.5/8.5/9.9；Nx76–Nx85 为 2026-12-31 第四弹：10 道纯逻辑有趣硬核 5.4–6.8 / 体验 6.5–9.2 由易到难，含 K=23/K=24 零落子冷开局；Nx86–Nx95 为 2027-01-01 第五弹：10 道纯逻辑高难有趣硬核 SE 6.6–7.1 / 体验 8.4–9.6 由易到难，含 K=23–26 冷开局与强链环多连/带鳍水母/第二类唯一矩形/WXYZ翼），点击卡片切换' : ' · 按难度/系列筛选，点击卡片切换')),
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
              const timed = Number(timerMap[p.id]) || 0
              const pct = attempted ? Math.max(0, Math.min(100, Math.round((filled / 81) * 100))) : 0
              // 续三十一：SE 风格参考分（1.0–11.9，自算非官方）；只内置 70 题有（续三十三起含 7+ 示例、续四十八起含第四弹、续五十一含第五弹）；标题/aria 说明来源。
              const se = seRatingFor(p.id)
              const seTxt = se ? 'SE ' + se.score.toFixed(1) : ''
              // 续四十三：体验参考分（技巧共识 + 体验负担：卡点/工作量/扫描/找牌成本）
              const seUxTxt = se && Number.isFinite(Number(se.uxScore)) ? '体验 ' + Number(se.uxScore).toFixed(1) : ''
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
                'data-timer-ms': timed ? String(Math.round(timed)) : undefined,
                'aria-current': selected ? 'true' : undefined,
                'aria-label': shortTitle(p) + ' · ' + p.id + ' · ' + String(p.givensCount) + ' 给定' + (se ? ' · SE 参考 ' + se.score.toFixed(1) + ' · 体验参考 ' + Number(se.uxScore != null ? se.uxScore : se.score).toFixed(1) : '') + (attempted ? ' · 做过，已填 ' + String(filled) + '/81' + (candidates ? '，候选 ' + String(candidates) : '') : '') + (selected ? '（当前）' : ''),
                ref: selected ? pickerSelectedRef : undefined,
                onClick: () => choosePuzzle(p),
              },
                h('span', { className: 'level-card-top' },
                  h('span', { className: 'level-card-id-wrap' },
                    h('span', { className: 'level-card-id' }, p.id),
                    selected ? h('span', { className: 'level-card-check', 'aria-hidden': 'true', 'data-web-picker-check': p.id }, '✓') : null,
                  ),
                  attempted ? h('span', { className: 'level-card-flag', 'data-web-picker-flag': p.id }, '做过') : null,
                ),
                h('span', { className: 'level-card-main' },
                  h('span', { className: 'level-card-title' }, shortTitle(p)),
                  dots ? h('span', { className: 'level-card-dots', 'aria-hidden': 'true' },
                    Array.from({ length: Math.max(5, dots) }, (_, i) => h('span', { key: i, className: 'level-dot' + (i < dots ? ' is-on' : '') })),
                  ) : null,
                ),
                // 续五十三：评分徽标单独一行（原先和「做过」/✓ 挤在右上角，体验+SE+做过+✓ 超出卡宽被 overflow:hidden 裁掉——做过 整颗看不见）。
                se ? h('span', { className: 'level-card-ratings' },
                  h('span', { className: 'level-card-se level-card-ux', 'data-web-picker-rating-ux': p.id, 'data-ux-score': Number(se.uxScore != null ? se.uxScore : se.score).toFixed(1), title: '体验参考 ' + Number(se.uxScore != null ? se.uxScore : se.score).toFixed(1) + '（技巧共识 ' + se.score.toFixed(1) + (Number(se.uxAdd || 0) > 0 ? ' + 体验负担 ' + Number(se.uxAdd).toFixed(1) : '') + '；卡点/工作量/扫描/找牌成本，自算非官方）' }, seUxTxt),
                  h('span', { className: 'level-card-se', 'data-web-picker-rating': p.id, 'data-se-score': se.score.toFixed(1), title: 'SE 参考 ' + se.score.toFixed(1) + '（SE 风格技巧共识分，自算非官方 Sudoku Explainer；最难技巧=' + String(se.maxTechnique || '') + '，步数 ' + String(se.steps || 0) + '）' }, seTxt),
                ) : null,
                h('span', { className: 'level-card-meta' }, (attempted
                  ? '已填 ' + String(filled) + '/81' + (candidates ? ' · 候选 ' + String(candidates) : '')
                  : String(p.givensCount) + ' 给定 · 经典 9×9') + (timed ? ' · 用时 ' + fmtTimer(timed) : '')),
                attempted ? h('span', { className: 'level-card-progress', 'aria-hidden': 'true', style: { width: pct + '%' } }) : null,
              )
            }),
          ),
        ),
        h('div', { className: 'picker-foot' },
          h('span', { className: 'picker-foot-hint' }, '进度自动保存在本机 · 换题不丢（点上方关卡卡片切换；不提供随机换题，避免误点丢进度） · 卡片上「体验 x.x」= 体验参考分（技巧共识分 + 卡点/工作量/扫描/找牌负担，更贴近人做起来难不难）；「SE x.x」= SE 风格技巧共识分（按最难技巧自算）；均 1.0–11.9、自算非官方、与关卡标签不一一对应 · 做过的题卡片右上显示「做过」，当前题左侧有 ✓'),
        ),
      ),
    ) : null,
    importOpen ? h('div', {
      className: 'modal-backdrop', 'data-web-import-modal': '', 'data-web-modal': '',
      onMouseDown: (e) => { if (e.target === e.currentTarget) setImportOpen(false) },
    },
      h('div', { className: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'import-title' },
        h('div', { className: 'modal-head' },
          h('h2', { id: 'import-title' }, '导入（自动识别格式）'),
          h('button', { type: 'button', className: 'modal-close', 'aria-label': '关闭', onClick: () => setImportOpen(false) }, '×'),
        ),
        h('p', { className: 'modal-desc' }, '自动识别 4 种内容，无需选格式：① 题面（sudoku.coach Ctrl+C 压缩文本 / 81 位 / 9 行网格）；② 导出记录 .json（默认含每步完整状态，可连时间轴一起恢复）；③ 导出记录 .md（回放 JSON 只含当前盘面）；④ 导出状态 .json / .md（盘面 + 候选 + 标注，无时间轴）。也可以粘贴本页「导出记录 / 导出状态」复制出来的整段文字；在页面空白处 Ctrl+V 粘贴导出记录/状态也会直接识别。'),
        h('form', { onSubmit: submitImport },
          h('input', { ref: importFileRef, type: 'file', accept: '.json,.md,.txt,application/json,text/markdown,text/plain', 'data-web-import-file': '', style: { display: 'none' }, onChange: onImportFileChange }),
          h('div', { className: 'import-file-row' },
            h('button', { type: 'button', className: 'btn btn-ghost', 'data-web-import-file-btn': '', onClick: () => { try { importFileRef.current && importFileRef.current.click() } catch { /* ignore */ } } }, '选择 .json / .md 文件'),
            h('span', { className: 'muted', style: { fontSize: '12px' } }, '选刚下载的导出记录 / 导出状态 .json 或 .md；也可以直接粘贴到下面'),
          ),
          h('textarea', {
            ref: importTextareaRef,
            className: 'import-textarea',
            'data-web-import-textarea': '',
            value: importText,
            onChange: (e) => { setImportText(e.target.value); if (importErrors.length) setImportErrors([]) },
            rows: 7,
            spellCheck: false,
            placeholder: '例 1 · sudoku.coach Ctrl+C 压缩文本：\nSCv7_32_…（整段粘贴即可）\n\n例 2 · 81 位题面 / 9 行网格：\n...4.....\n........8\n..5......\n\n例 3 · 导出记录 / 导出状态：粘贴 .json 内容或本页复制出来的整段文字（也可点上面「选择文件」）',
            onKeyDown: (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') submitImport(e) },
          }),
          importErrors.length ? h('div', { className: 'import-errors', role: 'alert', 'data-web-import-errors': '' },
            importErrors.slice(0, 8).map((msg, i) => h('div', { key: 'err:' + String(i) }, msg)),
            importErrors.length > 8 ? h('div', { key: 'err:more' }, '…还有 ' + String(importErrors.length - 8) + ' 条错误未列出；请检查内容是题面（81 位 / 9 行网格 / sudoku.coach）还是本页导出的记录/状态（.json / .md）。') : null,
          ) : null,
          h('div', { className: 'modal-actions' },
            h('button', { type: 'button', className: 'btn btn-ghost', onClick: () => setImportOpen(false) }, '取消'),
            h('button', { type: 'submit', className: 'btn btn-primary', 'data-web-import-submit': '', disabled: !importText.trim() }, '识别并导入'),
          ),
        ),
      ),
    ) : null,
    updateNotesOpen ? h('div', {
      className: 'modal-backdrop', 'data-web-update-notes-modal': '', 'data-web-modal': '',
      onMouseDown: (e) => { if (e.target === e.currentTarget) setUpdateNotesOpen(false) },
    },
      h('div', { className: 'modal modal-update-notes', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'update-notes-title' },
        h('div', { className: 'modal-head' },
          h('h2', { id: 'update-notes-title', 'data-web-update-notes-title': '' }, '更新说明 · ' + UPDATE_NOTES.title),
          h('button', { type: 'button', className: 'modal-close', 'aria-label': '关闭', onClick: () => setUpdateNotesOpen(false) }, '×'),
        ),
        h('p', { className: 'modal-desc' }, '点「更新 / 立即刷新」重新加载后自动弹出一次：这里列出这一批实现了什么、还有什么没实现（完整记录见更新日志）。'),
        h('div', { className: 'update-notes-body', 'data-web-update-notes-body': '' },
          h('h3', { className: 'update-notes-h', 'data-web-update-notes-h': 'done' }, '这次实现了（' + String(UPDATE_NOTES.implemented.length) + '）'),
          h('ul', { className: 'update-notes-list', 'data-web-update-notes-list': 'done' }, UPDATE_NOTES.implemented.map((t, i) => h('li', { key: 'done:' + String(i) }, t))),
          h('h3', { className: 'update-notes-h', 'data-web-update-notes-h': 'pending' }, '还没实现 / 已知限制（' + String(UPDATE_NOTES.pending.length) + '）'),
          h('ul', { className: 'update-notes-list', 'data-web-update-notes-list': 'pending' }, UPDATE_NOTES.pending.map((t, i) => h('li', { key: 'pend:' + String(i) }, t))),
        ),
        h('div', { className: 'modal-actions' },
          h('a', { className: 'btn btn-ghost', href: 'changelog.html', target: '_blank', rel: 'noopener', 'data-web-update-notes-changelog': '' }, '查看完整更新日志'),
          h('button', { type: 'button', className: 'btn btn-primary', 'data-web-update-notes-close': '', onClick: () => setUpdateNotesOpen(false) }, '知道了'),
        ),
      ),
    ) : null,
    helpOpen ? h('div', {
      className: 'modal-backdrop', 'data-web-help-modal': '', 'data-web-modal': '',
      onMouseDown: (e) => { if (e.target === e.currentTarget) setHelpOpen(false) },
    },
      h('div', { className: 'modal modal-help', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'help-title' },
        h('div', { className: 'modal-head' },
          h('h2', { id: 'help-title' }, '使用说明 · 分章节'),
          h('button', { type: 'button', className: 'modal-close', 'aria-label': '关闭', onClick: () => setHelpOpen(false) }, '×'),
        ),
        h('div', { className: 'help-body help-modal-body' }, helpParagraphs({ prompt: deployPrompt, copied: deployCopied, onCopy: copyDeployPrompt, onOpenSolver: () => { setHelpOpen(false); openSolver() } }),
          h('p', { className: 'help-changelog' }, '每次更新改了什么、是不是你需要的、有没有漏：', h('a', { href: 'changelog.html', target: '_blank', rel: 'noopener', 'data-web-changelog-help': '' }, '打开更新日志 →')),
        ),
        h('div', { className: 'modal-actions' },
          h('button', { type: 'button', className: 'btn btn-primary', onClick: () => setHelpOpen(false) }, '知道了'),
        ),
      ),
    ) : null,
    exportOpen && exportInfo ? h('div', {
      className: 'modal-backdrop', 'data-web-export-modal': '', 'data-web-modal': '',
      onMouseDown: (e) => { if (e.target === e.currentTarget) setExportOpen(false) },
    },
      h('div', { className: 'modal modal-export', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'export-title' },
        h('div', { className: 'modal-head' },
          h('h2', { id: 'export-title' }, '导出记录（盘面 + 时间轴/历史）'),
          h('button', { type: 'button', className: 'modal-close', 'aria-label': '关闭', onClick: () => setExportOpen(false) }, '×'),
        ),
        h('div', { className: 'export-meta', 'data-web-export-meta': '' },
          h('span', { className: 'export-chip' }, '题号 ' + active.id),
          h('span', { className: 'export-chip' }, '状态 ' + exportInfo.stateId),
          h('span', { className: 'export-chip' }, exportInfo.summary),
          h('span', { className: 'export-chip' }, '时间轴 ' + String(exportInfo.steps) + ' 步 · 当前第 ' + String(exportInfo.current) + ' 步' + (exportInfo.futureCount ? ' · 未来 ' + String(exportInfo.futureCount) + ' 步' : '')),
          h('span', { className: 'export-chip' }, '约 ' + String(Math.max(1, Math.round(exportInfo.size / 1024))) + ' KB'),
        ),
        h('p', { className: 'modal-desc' }, '「复制给助手」= 直接粘贴到对话里（已包含「请分析校验…」和 sudoku-board-export 代码块）；「下载 .json」= 自包含 JSON（字段与 DSH snapshot 一致：givens/values/candidates/标注/history + 完整时间轴与查看态；勾选每步完整状态后可回本页「导入」连时间轴还原）；「下载 .md」= 可读的做题记录（题目/盘面/时间轴/回放 JSON；也可导入，但只还原当前盘面）。纯本地导出，不跳 GitHub、不需要登录。'),
        h('label', { className: 'export-option' },
          h('input', { type: 'checkbox', 'data-web-export-states': '', checked: exportIncludeStates, onChange: (e) => toggleExportStates(e.target.checked) }),
          h('span', null, '附带每步完整状态（默认勾选：导入记录时可连时间轴一起恢复，也用于逐步骤校验/重放；体积较大，取消勾选只带时间轴索引、导入时仅恢复当前盘面）'),
        ),
        h('textarea', {
          ref: exportTextareaRef,
          className: 'export-textarea',
          'data-web-export-text': '',
          readOnly: true,
          value: exportInfo.message,
          rows: 10,
          spellCheck: false,
          'aria-label': '导出的记录文本',
        }),
        exportError ? h('div', { className: 'import-errors', role: 'alert' }, exportError) : null,
        h('div', { className: 'modal-actions export-actions' },
          h('button', { type: 'button', className: 'btn btn-ghost', 'data-web-export-md': '', onClick: downloadRecordMd }, '下载 .md'),
          h('button', { type: 'button', className: 'btn btn-ghost', 'data-web-export-download': '', onClick: downloadExport }, '下载 .json'),
          h('button', { type: 'button', className: 'btn btn-ghost', onClick: () => setExportOpen(false) }, '关闭'),
          h('button', { type: 'button', className: 'btn btn-primary', 'data-web-export-copy': '', onClick: copyExport }, exportCopied ? '已复制 ✓' : '复制给助手'),
        ),
      ),
    ) : null,
    stateExportOpen && stateExportInfo ? h('div', {
      className: 'modal-backdrop', 'data-web-state-modal': '', 'data-web-modal': '',
      onMouseDown: (e) => { if (e.target === e.currentTarget) setStateExportOpen(false) },
    },
      h('div', { className: 'modal modal-export', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'state-export-title' },
        h('div', { className: 'modal-head' },
          h('h2', { id: 'state-export-title' }, '导出状态（盘面 + 候选 + 标注）'),
          h('button', { type: 'button', className: 'modal-close', 'aria-label': '关闭', onClick: () => setStateExportOpen(false) }, '×'),
        ),
        h('div', { className: 'export-meta', 'data-web-state-meta': '' },
          h('span', { className: 'export-chip' }, '题号 ' + active.id),
          h('span', { className: 'export-chip' }, '状态 ' + stateExportInfo.stateId),
          h('span', { className: 'export-chip' }, stateExportInfo.stats.status + ' · ' + String(stateExportInfo.stats.filled) + '/81 格' + (stateExportInfo.stats.newCount ? '（新填 ' + String(stateExportInfo.stats.newCount) + '）' : '')),
          h('span', { className: 'export-chip' }, '候选 ' + String(stateExportInfo.candidateCells) + ' 格'),
          h('span', { className: 'export-chip' }, '约 ' + String(Math.max(1, Math.round(new Blob([stateExportInfo.message]).size / 1024))) + ' KB'),
        ),
        h('p', { className: 'modal-desc' }, '用于发给助手分析/提示（比如漏看的简单技巧）：首句「想请教」可在文本框里改成具体问题（如「卡在哪一步」「想练什么技巧」）；「复制给助手」后直接粘贴到对话里即可，也可下载 .md / .json。内容 = 当前盘面 + 候选 + 标注 + 完整状态 JSON（不含时间轴；要时间轴/历史用「导出记录」）。导出的 .json / .md 也可回本页「导入」还原盘面/候选/标注（时间轴为「开始 → 导入记录」）。纯本地导出：不跳 GitHub、不需要登录或网络；标注再多也不会截断。'),
        h('textarea', {
          ref: stateTextareaRef,
          className: 'export-textarea',
          'data-web-state-text': '',
          value: stateExportText,
          onChange: (e) => {
            setStateExportText(e.target.value)
            if (stateExportCopied) setStateExportCopied(false)
            if (stateExportError) setStateExportError('')
          },
          rows: 11,
          spellCheck: false,
          'aria-label': '导出的题目状态文本（可直接编辑首句「想请教…」）',
        }),
        stateExportError ? h('div', { className: 'import-errors', role: 'alert' }, stateExportError) : null,
        h('div', { className: 'modal-actions export-actions' },
          h('button', { type: 'button', className: 'btn btn-ghost', 'data-web-state-md': '', onClick: downloadStateMd }, '下载 .md'),
          h('button', { type: 'button', className: 'btn btn-ghost', 'data-web-state-json': '', onClick: downloadStateJson }, '下载 .json'),
          h('button', { type: 'button', className: 'btn btn-ghost', onClick: () => setStateExportOpen(false) }, '关闭'),
          h('button', { type: 'button', className: 'btn btn-primary', 'data-web-state-copy': '', onClick: copyStateExport }, stateExportCopied ? '已复制 ✓' : '复制给助手'),
        ),
      ),
    ) : null,
    updateVersion && !anyModal
      ? h(UpdateNotice, { version: updateVersion, phase: updatePhase, onDismiss: dismissUpdate, onRefresh: refreshForUpdate })
      : updateDoneVersion
        // 续二十七: keep the 「已更新」 confirmation bar mounted even while the update-notes panel is open
        // (the panel is a modal; the bar still carries the 「更新说明」 re-open button).
        ? h(UpdateDone, { version: updateDoneVersion, onClose: () => setUpdateDoneVersion(''), onOpenNotes: () => { setUpdateDoneVersion(''); setUpdateNotesOpen(true) } })
        : null,
  )
}

const rootEl = document.getElementById('root')
if (rootEl) createRoot(rootEl).render(h(App))
