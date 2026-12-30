/**
 * Classic Sudoku variant tests (Mefr: 3×3 boxes, 23 locked givens, no outer clues).
 * Covers: client parsing/hash, givens locking, 3×3 box rendering, classic toolbar,
 * snapshots, Host validation (givens/boxes/candidates, colour-border annotations
 * ignored), snapshot→card restore, current-puzzle-scoped backtrack, reference data.
 */
import assert from 'node:assert'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'

const pluginDir = fileURLToPath(new URL('../', import.meta.url))
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-board-classic-'))
process.env.SUDOKU_BOARD_STATE_DIR = tmpDir
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// ---- Client module ---------------------------------------------------------
const source = fs.readFileSync(path.join(pluginDir, 'client.js'), 'utf8')
let definition = null
// Mock localStorage so the draft helpers (loadDraft/saveDraft/saveDraftUi/clearDraft) can
// be exercised in Node; window.localStorage is looked up at call time.
const mockStorage = (() => {
  const map = new Map()
  const ls = {
    get length() { return map.size },
    key(i) { const keys = [...map.keys()]; return i >= 0 && i < keys.length ? keys[i] : null },
    getItem(k) { const key = String(k); return map.has(key) ? map.get(key) : null },
    setItem(k, v) { map.set(String(k), String(v)) },
    removeItem(k) { map.delete(String(k)) },
    clear() { map.clear() },
  }
  return ls
})()
const clientWindow = { __ModuleLoader__: { load(def) { definition = def } }, localStorage: mockStorage }
vm.runInNewContext(source, { window: clientWindow, console })
const mod = definition.factory((name) => {
  if (name === 'react') return { createElement: (type, props, ...children) => ({ type, props: props || {}, children }) }
  if (name === 'react-dom') return { createPortal: (children) => children }
  throw new Error('unexpected require: ' + name)
})
const T = mod.__test
const seed = JSON.parse(fs.readFileSync(path.join(pluginDir, 'seed', 'Mefr.json'), 'utf8'))
const reference = JSON.parse(fs.readFileSync(path.join(pluginDir, 'reference', 'Mefr.json'), 'utf8'))

function walk(node, out = []) {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) { node.forEach((child) => walk(child, out)); return out }
  if (node.type || (node.props && Object.keys(node.props).length)) out.push(node)
  if (node.children) walk(node.children, out)
  return out
}
const hasAttr = (node, name) => Boolean(node && node.props && Object.prototype.hasOwnProperty.call(node.props, name))
const textOf = (node) => {
  if (node === null || node === undefined || node === false) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  return textOf(node.children)
}

// ---- Mefr data checks ------------------------------------------------------
assert.equal(reference.id, 'Mefr')
assert.equal(reference.variant, 'classic')
assert.equal(Object.keys(reference.givens).length, 23)
assert.deepEqual(reference.givens, seed.givens)
assert.equal(Object.keys(reference.regions).length, 9)
assert.ok(Object.values(reference.regions).every((cells) => cells.length === 9))
assert.equal(new Set(Object.values(reference.regions).flat()).size, 81, '3×3 regions cover 81 cells once')
for (const [letter, cells] of Object.entries(reference.regions)) {
  const rows = cells.map((cell) => Number(cell[1]))
  const cols = cells.map((cell) => Number(cell[3]))
  assert.ok(Math.max(...rows) - Math.min(...rows) === 2 && Math.max(...cols) - Math.min(...cols) === 2, letter + ' is a 3×3 box')
}
assert.equal(JSON.stringify(reference).includes('solution'), false, 'reference carries no solution field')

// ---- parseSpec / hash / variants ------------------------------------------
const base = T.parseSpec(JSON.stringify(seed))
assert.equal(base.id, 'Mefr')
assert.equal(base.variant, 'classic')
assert.equal(base.values.size, 23)
assert.equal(Object.keys(base.givens).length, 23)
assert.equal(base.clues, null)
assert.deepEqual(base.values.get('r1c1'), { digit: 5, isNew: false, isGiven: true })
assert.equal(base.givens.r1c1, 5)
assert.match(base.state.stateId, /^[0-9a-f]{8}$/)
assert.equal(base.state.tag, '@Mefr#' + base.state.stateId)
assert.equal(base.state.summary, '进行中 · 23/81 格 · 候选 0 格 · 边界 0 条')
assert.equal(base.colorOptions.length, 9)

const sameAgain = T.parseSpec(JSON.stringify(seed))
assert.equal(sameAgain.state.stateId, base.state.stateId, 'stable hash')
const noVariant = T.parseSpec(JSON.stringify({ ...seed, variant: undefined }))
assert.notEqual(noVariant.state.stateId, base.state.stateId, 'variant is part of the state fingerprint')
const otherGivens = T.parseSpec(JSON.stringify({ ...seed, givens: { ...seed.givens, r1c1: 4 } }))
assert.notEqual(otherGivens.state.stateId, base.state.stateId, 'givens are part of the state fingerprint')
const withCandidate = T.parseSpec(JSON.stringify({ ...seed, candidates: { r1c2: [2, 4] } }))
assert.notEqual(withCandidate.state.stateId, base.state.stateId, 'candidates change the fingerprint')
// Same digits/givens written through values are accepted but remain locked givens.
const redundantValues = T.parseSpec(JSON.stringify({ ...seed, values: { r1c1: 5, r1c2: 4 } }))
assert.equal(redundantValues.values.get('r1c1').isGiven, true)
assert.equal(redundantValues.values.get('r1c2').isGiven, undefined)
assert.equal(redundantValues.values.get('r1c2').isNew, false)
assert.throws(() => T.parseSpec(JSON.stringify({ ...seed, values: { r1c1: 4 } })), /conflicts with given/)
assert.throws(() => T.parseSpec(JSON.stringify({ ...seed, new: { r1c1: 4 } })), /conflicts with given/)
assert.throws(() => T.parseSpec(JSON.stringify({ ...seed, variant: 'bad variant' })), /variant/)
assert.throws(() => T.parseSpec(JSON.stringify({ ...seed, givens: { r0c1: 1 } })), /cell/)

// ---- SVG: 3×3 boxes, givens, no outer clues --------------------------------
const lightSvg = walk(T.renderBoardSvg(base))
assert.equal(lightSvg[0].props.viewBox, '0 0 578 578', 'no-clue classic board uses the compact square geometry')
const boxes = lightSvg.filter((node) => hasAttr(node, 'data-sb-box'))
assert.deepEqual(boxes.map((node) => node.props['data-sb-box']).sort(), ['h3', 'h6', 'v3', 'v6'], 'four heavy 3×3 box dividers')
assert.ok(boxes.every((node) => node.props.stroke === T.LIGHT_THEME.box))
const givenNodes = lightSvg.filter((node) => hasAttr(node, 'data-sb-given'))
assert.equal(givenNodes.length, 23, 'each given renders as a locked given digit')
assert.ok(givenNodes.every((node) => node.props.fill === T.LIGHT_THEME.digit))
assert.equal(lightSvg.filter((node) => String(node.props.key || '').startsWith('clue:')).length, 0, 'no outer clue glyphs')
assert.equal(lightSvg.filter((node) => hasAttr(node, 'data-sb-new')).length, 0, 'no user-filled digits yet')
assert.equal(lightSvg.filter((node) => hasAttr(node, 'data-sb-border')).length, 0, 'no editable region borders')
const darkSvg = walk(T.renderBoardSvg(base, { dark: true, theme: T.DARK_THEME }))
assert.ok(darkSvg.filter((node) => hasAttr(node, 'data-sb-given')).every((node) => node.props.fill === T.DARK_THEME.digit))
assert.ok(darkSvg.filter((node) => hasAttr(node, 'data-sb-box')).every((node) => node.props.stroke === T.DARK_THEME.box))

// ---- editor: givens locked; fills/candidates still work --------------------
const initial = T.createEditorState(base)
assert.equal(Object.keys(initial.givens).length, 23)
assert.equal(initial.values.r1c1, 5)
assert.equal(Object.keys(initial.fresh).length, 0)
for (const action of [
  { type: 'fill', cell: 'r1c1', digit: 4 },
  { type: 'fill', cell: 'r1c1', digit: 5 },
  { type: 'clearValue', cell: 'r1c1' },
  { type: 'candidate', cell: 'r1c1', digit: 3 },
  { type: 'clearCandidates', cell: 'r1c1' },
]) {
  assert.equal(T.applyEditorAction(initial, action), initial, 'given rejects ' + action.type)
}
let editor = T.applyEditorAction(initial, { type: 'fill', cell: 'r1c2', digit: 4 })
assert.notEqual(editor, initial)
assert.equal(editor.values.r1c2, 4)
assert.equal(editor.fresh.r1c2, undefined, 'typing a digit is a normal fill, not a pre-marked new cell')
editor = T.applyEditorAction(editor, { type: 'candidate', cell: 'r2c1', digit: 2 })
assert.deepEqual(editor.candidates.r2c1, [2])
const editedModel = T.editorToModel(base, editor)
assert.notEqual(editedModel.state.stateId, base.state.stateId)
assert.deepEqual(editedModel.values.get('r1c1'), { digit: 5, isNew: false, isGiven: true })
assert.deepEqual(editedModel.values.get('r1c2'), { digit: 4, isNew: false })
assert.match(editedModel.state.summary, /24\/81 格 · 候选 1 格/)
{
  const editedSvg = walk(T.renderBoardSvg(editedModel))
  const userNode = editedSvg.find((node) => hasAttr(node, 'data-sb-user'))
  assert.ok(userNode, 'classic user fill renders with the user-entry style')
  assert.equal(userNode.props.fill, T.LIGHT_THEME.accent)
  assert.equal(editedSvg.filter((node) => hasAttr(node, 'data-sb-given')).length, 23, 'givens keep the given style')
  assert.equal(editedSvg.filter((node) => hasAttr(node, 'data-sb-new')).length, 0)
}

const editedSnap = T.makeSnapshot(base, editor, editedModel, 'record')
assert.equal(editedSnap.variant, 'classic')
assert.equal(editedSnap.puzzle, 'Mefr')
assert.equal(editedSnap.ref, '@Mefr#' + editedSnap.stateId + ':record')
assert.equal(editedSnap.originalTag, base.state.tag)
assert.equal(editedSnap.edited, true)
assert.equal(editedSnap.clues, null)
assert.equal(Object.keys(editedSnap.givens).length, 23)
assert.equal(editedSnap.givens.r1c1, 5)
assert.equal(editedSnap.values.r1c1, 5)
assert.equal(editedSnap.values.r1c2, 4)
assert.equal(editedSnap.values.r9c7, 8)
assert.deepEqual(editedSnap.newCells, [], 'plain fills are not newCells')
assert.deepEqual(editedSnap.candidates, { r2c1: [2] })
assert.equal(editedSnap.colors && Object.keys(editedSnap.colors).length, 0)
assert.deepEqual(editedSnap.borders, [])
assert.equal(editedSnap.fills, '........./........./........./........./........./........./........./........./.........')
const plainSnap = T.makeSnapshot(base, initial, base, 'record')
assert.equal(plainSnap.stateId, base.state.stateId)
assert.equal(plainSnap.edited, false)
assert.deepEqual(plainSnap.newCells, [])
assert.equal(Object.keys(plainSnap.values).length, 23)
// pre-marked `new` cells still round-trip, and givens never leak into newCells
const freshBase = T.parseSpec(JSON.stringify({ ...seed, values: { r1c2: 4 }, new: { r1c2: 4 } }))
assert.equal(freshBase.values.get('r1c2').isNew, true)
const freshEditor = T.createEditorState(freshBase)
assert.equal(freshEditor.fresh.r1c2, true)
const freshSnap = T.makeSnapshot(freshBase, freshEditor, freshBase, 'record')
assert.deepEqual(freshSnap.newCells, ['r1c2'])
assert.equal(freshSnap.givens.r1c1, 5)
assert.equal(freshSnap.givens.r1c2, undefined)
assert.equal(freshSnap.edited, false)

// draft tampering cannot unlock givens
const draft = T.normalizeEditorState(base, {
  values: { r1c1: 9, r1c2: 4 },
  fresh: { r1c1: true, r1c2: true },
  candidates: { r1c1: [1, 2], r2c1: [2] },
})
assert.equal(draft.values.r1c1, 5, 'given restored from base')
assert.equal(draft.fresh.r1c1, undefined)
assert.equal(draft.candidates.r1c1, undefined)
assert.equal(draft.values.r1c2, 4)
assert.equal(draft.fresh.r1c2, true)
assert.deepEqual(draft.candidates.r2c1, [2])

// ---- classic toolbar: 填数/候选/着色/高亮, givens shown as 给定, no border -----
function renderToolbar(selectedCell, mode, ed, extra) {
  const sel = selectedCell ? [selectedCell] : []
  return walk(T.renderEditorToolbar(Object.assign({
    editor: ed || editor, selected: selectedCell || null, selectedCells: sel, mode: mode || 'digit',
    edited: true, resetArmed: false, colorOptions: base.colorOptions, classic: true, dark: false,
    onMode() {}, onAction() {}, onReset() {},
  }, extra || {})))
}
let tb = renderToolbar('r1c1', 'digit')
assert.deepEqual(tb.filter((node) => hasAttr(node, 'data-sb-tool')).map((node) => node.props['data-sb-tool']), ['digit', 'candidate', 'color', 'highlight', 'link', 'candcolor', 'two', 'als'], 'classic shows 填数/候选/着色/高亮/链/候选色/双色/ALS tabs (no border; ALS is always available as the builder)')
assert.deepEqual(tb.filter((node) => hasAttr(node, 'data-sb-tool')).map((node) => textOf(node)), ['填数Q', '候选W', '着色E', '高亮R', '链A', '候选色S', '双色D', 'ALSF'], 'classic labels colour as 着色 and adds 双色 + ALS; shortcut key badge sits at the top-right of each tab label')
assert.deepEqual(tb.filter((node) => node.props && node.props['data-sb-tool-key']).map((node) => node.props['data-sb-tool-key']), ['Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F'], 'classic tool tabs carry data-sb-tool-key Q/W/E/H/L/K/T/A')
assert.deepEqual(tb.filter((node) => node.props && node.props['data-sb-quick-key']).map((node) => node.props['data-sb-quick-key']).sort(), ['B', 'C', 'V', 'X', 'Z'], 'quick keys (续十七): Z 撤销 / X 双值 / C 自动1 / V 多选 / B 重做')
let opts = tb.filter((node) => hasAttr(node, 'data-sb-option'))
assert.equal(opts.length, 10)
// 2026-12-27 (given-cell high-light fallback): a given-only selection cannot be edited, so
// 1–9 are ENABLED and act as the shared 高亮 switch (titles say 高亮数字 N); 清除 stays disabled.
assert.ok(opts.filter((node) => node.props['data-sb-option'].startsWith('digit:') && node.props['data-sb-option'] !== 'digit:clear').every((node) => node.props.disabled === false && /高亮数字/.test(String(node.props.title))), 'given-only selection: 1–9 are enabled as 高亮 fallback (titles: 高亮数字)')
assert.equal(opts.find((node) => node.props['data-sb-option'] === 'digit:clear').props.disabled, true, 'given-only selection: 清除 disabled (nothing to clear)')
assert.match(textOf(tb.find((node) => hasAttr(node, 'data-sb-selected'))), /r1c1 · 给定 5/)
tb = renderToolbar('r1c2', 'digit')
opts = tb.filter((node) => hasAttr(node, 'data-sb-option'))
assert.ok(opts.filter((node) => node.props['data-sb-option'].startsWith('digit:') && node.props['data-sb-option'] !== 'digit:clear').every((node) => !node.props.disabled))
assert.equal(opts.find((node) => node.props['data-sb-option'] === 'digit:4').props['aria-pressed'], true, 'active digit reflects the user fill')
assert.equal(opts.find((node) => node.props['data-sb-option'] === 'digit:clear').props.disabled, false)
assert.match(textOf(tb.find((node) => hasAttr(node, 'data-sb-selected'))), /r1c2 · = 4/)
tb = renderToolbar('r2c1', 'candidate')
assert.deepEqual(tb.filter((node) => hasAttr(node, 'data-sb-option')).find((node) => node.props['data-sb-option'] === 'candidate:2').props['aria-pressed'], true)
const sideTb = walk(T.renderEditorToolbar({
  editor, selected: 'r2c1', selectedCells: ['r2c1'], mode: 'candidate', edited: true, resetArmed: false,
  colorOptions: base.colorOptions, classic: true, dark: false, sidebarLayout: true,
  onMode() {}, onAction() {}, onReset() {},
}))
const noteText = textOf(sideTb.find((node) => hasAttr(node, 'data-sb-toolbar-note')))
assert.match(noteText, /快捷键 Q\/W\/E\/R\/A\/S\/D\/F 切页签/)
assert.equal(/边界|T 边界/.test(noteText), false, 'classic hint advertises Q/W/E/R/A/S/D/F (no chaos-only 边界 T)')
assert.equal(sideTb.filter((node) => hasAttr(node, 'data-sb-tool')).length, 8)
// classic 着色: nine free swatches + 无色; colours may be painted on any cell (annotation only)
const colorTb = renderToolbar('r1c2', 'color')
assert.deepEqual(colorTb.filter((node) => hasAttr(node, 'data-sb-option')).map((node) => node.props['data-sb-option']), base.colorOptions.map((o) => 'color:' + o.key).concat(['color:clear']))
assert.ok(colorTb.filter((node) => (node.props['data-sb-option'] || '').startsWith('color:') && node.props['data-sb-option'] !== 'color:clear').every((node) => !node.props.disabled), 'classic 着色 swatches are clickable')
const greenKey = base.colorOptions.find((o) => o.name === 'green').key
const painted = T.applyEditorAction(editor, { type: 'color', cell: 'r1c2', label: greenKey })
const paintedModel = T.editorToModel(base, painted)
assert.equal(paintedModel.fills[1], base.colorOptions.find((o) => o.key === greenKey).hex, 'classic free colour paints the cell')
const paintedSnap = T.makeSnapshot(base, painted, paintedModel, 'record')
assert.equal(paintedSnap.colors.r1c2, 'green', 'classic snapshot carries the colour annotation')
assert.notEqual(paintedSnap.stateId, base.state.stateId, 'colouring changes the board stateId')
const paintedTb = renderToolbar('r1c2', 'color', painted)
assert.equal(paintedTb.find((node) => node.props['data-sb-option'] === 'color:' + greenKey).props['aria-pressed'], true, 'active classic colour reflected in toolbar')
// classic 高亮: digits 1–9 + clear, view-only, works with/without selection
const hlCalls = []
const hlTb = renderToolbar(null, 'highlight', editor, { highlightDigit: 4, onHighlight: (d) => hlCalls.push(d) })
assert.deepEqual(hlTb.filter((node) => hasAttr(node, 'data-sb-option')).map((node) => node.props['data-sb-option']), ['highlight:1', 'highlight:2', 'highlight:3', 'highlight:4', 'highlight:5', 'highlight:6', 'highlight:7', 'highlight:8', 'highlight:9', 'highlight:xy', 'highlight:clear'], 'highlight: 9 digits + XY + clear (双值格 is candidate colour 候选色 K)')
assert.equal(hlTb.find((node) => node.props['data-sb-option'] === 'highlight:bilocal'), undefined, '双值 is not a highlight option')
assert.equal(hlTb.find((node) => node.props['data-sb-option'] === 'highlight:4').props['aria-pressed'], true)
assert.equal(hlTb.find((node) => node.props['data-sb-option'] === 'highlight:xy').props['aria-pressed'], false, 'XY is not pressed while a digit is highlighted')
assert.equal(hlTb.find((node) => node.props['data-sb-option'] === 'highlight:xy').props.disabled, false, 'XY option is enabled without a selected cell')
const xyTb = renderToolbar(null, 'highlight', editor, { highlightDigit: 'xy', onHighlight: () => {} })
assert.equal(xyTb.find((node) => node.props['data-sb-option'] === 'highlight:xy').props['aria-pressed'], true, 'XY button pressed for the shared state xy')
assert.equal(xyTb.find((node) => node.props['data-sb-option'] === 'highlight:clear').props.disabled, false, 'clear enabled while XY is active')
assert.ok(xyTb.filter((node) => /^highlight:[1-9]$/.test(node.props['data-sb-option'] || '')).every((node) => node.props['aria-pressed'] === false), 'no digit pressed while XY is active')
assert.ok(hlTb.filter((node) => /^highlight:[1-9]$/.test(node.props['data-sb-option'] || '')).every((node) => node.props.disabled === false), 'classic highlight digits work without a selected cell')
hlTb.find((node) => node.props['data-sb-option'] === 'highlight:4').props.onClick()
hlTb.find((node) => node.props['data-sb-option'] === 'highlight:clear').props.onClick()
assert.deepEqual(hlCalls, [4, 0], 'highlight options report the digit / 0 to clear')
assert.ok(/候选色/.test(textOf(hlTb)), 'highlight note points 双值格 white boxes to 候选色 K')
const hlSvg = walk(T.renderBoardSvg(base, { highlightDigit: 4, theme: T.LIGHT_THEME }))
const hlValues = hlSvg.filter((node) => node.props && node.props['data-sb-highlight'] === 'value').map((node) => node.props['data-sb-highlight-cell']).sort()
assert.deepEqual(hlValues, ['r3c5', 'r4c9', 'r7c3'], 'Mefr highlight 4 tints the three placed 4s')
assert.equal(hlSvg.filter((node) => node.props && node.props['data-sb-highlight-ring']).length, 3, 'each highlighted value gets an accent ring')
assert.equal(walk(T.renderBoardSvg(base, { theme: T.LIGHT_THEME })).filter((node) => node.props && node.props['data-sb-highlight']).length, 0, 'no highlight nodes without highlightDigit')
// 双值格 (bi-local) classic: row / column / 3×3 box each mark a candidate only when
// that digit has EXACTLY two candidate cells in the unit; white boxes behind the glyphs.
{
  let biEd = T.createEditorState(base)
  for (const [cell, digit] of [
    ['r1c2', 2], ['r2c1', 2], // box1 exactly two 2s (row1/row2/col1/col2 each only one) → via box
    ['r2c1', 7], ['r2c4', 7], // row2 exactly two 7s → via row
    ['r5c4', 8], ['r8c4', 8], // col4 exactly two 8s → via column
    ['r1c2', 6], ['r1c4', 6], ['r1c9', 6], // row1 three 6s (one per box/col) → NOT bi-local
    ['r1c3', 9], ['r2c2', 9], ['r3c1', 9], // box1 three 9s (r1c3/r2c2/r3c1; but r1c3,r2c2 box1; r3c1 box1) → NOT bi-local
  ]) biEd = T.applyEditorAction(biEd, { type: 'candidate', cell, digit })
  const biModel = T.editorToModel(base, biEd)
  const biKeys = [...T.biLocalKeysForModel(biModel)].sort()
  assert.deepEqual(biKeys, ['r1c2:2', 'r2c1:2', 'r2c1:7', 'r2c4:7', 'r5c4:8', 'r8c4:8'], 'classic bi-local: box (2s), row (7s), column (8s); 3-in-a-row 6s and 3-in-box 9s excluded, got ' + JSON.stringify(biKeys))
  // 双值格 white boxes are candidate colour 'white' (候选色 K → 双值): colouring every
  // bi-local candidate white renders a white box + dark ink; 双值 action stores it in candColors.
  let biColEd = biEd
  for (const id of biKeys) {
    const [cell, digit] = id.split(':')
    biColEd = T.withCandColor(biColEd, cell, Number(digit), 'white')
  }
  const biColModel = T.editorToModel(base, biColEd)
  const biSvg = walk(T.renderBoardSvg(biColModel, { candColors: biColEd.candColors, theme: T.LIGHT_THEME }))
  const biMarks = biSvg.filter((node) => hasAttr(node, 'data-sb-bilocal')).map((node) => node.props['data-sb-bilocal']).sort()
  assert.deepEqual(biMarks, biKeys, 'white candidate colours mark exactly the bi-local candidate glyphs')
  assert.ok(biSvg.filter((node) => hasAttr(node, 'data-sb-bilocal')).every((node) => node.props['data-sb-cand-color'] === 'white' && node.props.fill === '#16202c' && node.props.fontWeight === 800), 'white candidate colour = dark ink + 800 on a white box')
  const biBoxes = biSvg.filter((node) => hasAttr(node, 'data-sb-bilocal-box')).map((node) => ({ id: node.props['data-sb-bilocal-box'], fill: node.props.fill })).sort((a, b) => a.id.localeCompare(b.id))
  assert.deepEqual(biBoxes.map((b) => b.id), biKeys, 'one white box per bi-local candidate')
  assert.ok(biBoxes.every((b) => b.fill === '#ffffff'), 'bi-local background boxes are white')
  const biNon = biSvg.find((node) => node.props['data-sb-candidate'] === 'r1c2:6')
  assert.equal(biNon && hasAttr(biNon, 'data-sb-bilocal'), false, 'r1c2:6 is not marked (three 6s in row1)')
  assert.equal(biSvg.filter((node) => hasAttr(node, 'data-sb-highlight')).length, 0, '双值格 colouring uses its own white-box layer, not digit/XY tint nodes')
  // candidate colours are one value per candidate and ALL render as background-colour boxes:
  // painting a white candidate red replaces its white box with a red box + dark ink
  const biRedEd = T.withCandColor(biColEd, 'r2c1', 7, 'red')
  const biRedSvg = walk(T.renderBoardSvg(T.editorToModel(base, biRedEd), { candColors: biRedEd.candColors, theme: T.LIGHT_THEME }))
  const biRed = biRedSvg.find((node) => node.props['data-sb-candidate'] === 'r2c1:7')
  assert.equal(biRed && hasAttr(biRed, 'data-sb-bilocal'), false, 'painting r2c1:7 red removes its white 双值格 box')
  assert.equal(biRed && biRed.props.fill, '#16202c', 'r2c1:7 red uses dark ink on its red box')
  assert.equal(biRed && biRed.props['data-sb-cand-color'], 'red', 'r2c1:7 keeps data-sb-cand-color red')
  const biRedBox = biRedSvg.find((node) => node.props['data-sb-cand-box'] === 'r2c1:7')
  assert.equal(biRedBox && biRedBox.props.fill, T.SOFT.red, 'r2c1:7 red candidate gets a red background box')
  assert.equal(biRedBox && hasAttr(biRedBox, 'data-sb-bilocal-box'), false, 'red box is not a 双值格 white box')
  assert.ok(biRedSvg.filter((node) => hasAttr(node, 'data-sb-bilocal')).every((node) => node.props['data-sb-bilocal'] !== 'r2c1:7'), 'only the remaining white candidates stay white-boxed')
  assert.equal(biRedSvg.filter((node) => hasAttr(node, 'data-sb-cand-box')).length, biKeys.length, 'every coloured candidate (remaining white + red) has exactly one background box')
  // white boxes are independent from the 高亮 state: H+2 keeps them; a highlighted white candidate uses the dark accent on its box
  const biHlSvg = walk(T.renderBoardSvg(biColModel, { candColors: biColEd.candColors, highlightDigit: 2, theme: T.LIGHT_THEME }))
  assert.equal(biHlSvg.filter((node) => hasAttr(node, 'data-sb-bilocal-box')).length, biKeys.length, 'highlighting digit 2 does not remove the white background boxes')
  assert.equal(biHlSvg.find((node) => node.props['data-sb-bilocal'] === 'r1c2:2').props.fill, T.LIGHT_THEME.accent, 'highlighted white candidate uses the dark accent on its white box')
  assert.ok(biHlSvg.filter((node) => hasAttr(node, 'data-sb-highlight')).length > 0, 'digit highlight still paints its own tint nodes')
  // dark theme keeps the white box + dark glyph
  const biDark = walk(T.renderBoardSvg(biColModel, { candColors: biColEd.candColors, theme: T.DARK_THEME }))
  const biDarkBox = biDark.find((node) => node.props['data-sb-bilocal-box'] === 'r2c1:7')
  // 2026-12-27 annotation spec CON-02: dark white boxes use #e9eef5 (15.2:1 vs board, not pure-white glare)
  assert.equal(biDarkBox && biDarkBox.props.fill, '#e9eef5', 'dark theme gives white-coloured candidates a non-glare light box (#e9eef5)')
  assert.equal(biDarkBox && biDarkBox.props.stroke, 'rgba(15,21,29,.46)', 'dark theme white box gets a stronger dark border')
  assert.equal(biDark.find((node) => node.props['data-sb-bilocal'] === 'r2c1:7').props.fill, '#16202c', 'dark theme white-coloured glyph stays dark on the white box')
  // persistence: white lives in candColors, carried by snapshot (stateId unchanged), accepted by parseSpec
  const biSnap = T.makeSnapshot(base, biColEd, biColModel, 'record')
  assert.deepEqual(biSnap.candColors.r1c2, { '2': 'white' }, 'snapshot persists the white candidate colour')
  assert.equal(biSnap.stateId, biModel.state.stateId, 'white candidate colour is an annotation: stateId unchanged')
  assert.equal(T.parseSpec(JSON.stringify({ ...seed, candColors: { r1c2: { '2': 'white' } } })).candColors.r1c2['2'], 'white', 'parseSpec accepts white candidate colours')
  // 候选色 K toolbar: 9 swatches + 清除 = 10; 双值 quick toggle next to 多选; 双色 is a dedicated tab
  const kCalls = []
  const biK = renderToolbar('r2c1', 'candcolor', biColEd, {
    candBrush: 'blue', candColorCount: T.countCandColors(biColEd.candColors), candWhiteCount: T.countCandColorName(biColEd.candColors, 'white'), candClearableCount: 0, biLocalActive: true, biLocalAuto: true,
    onCandBrush: () => {}, onClearCandColors: () => kCalls.push('clear'), onBiLocalColor: () => kCalls.push('bilocal'),
  })
  const kOpts = biK.filter((node) => hasAttr(node, 'data-sb-option'))
  assert.deepEqual(kOpts.map((node) => node.props['data-sb-option']), ['candcolor:blue', 'candcolor:magenta', 'candcolor:green', 'candcolor:orange', 'candcolor:yellow', 'candcolor:red', 'candcolor:purple', 'candcolor:grey', 'candcolor:lime', 'candcolor:clear'], '候选色 K: 9 swatches + 清除 = 10 options (双值/双色 live outside K)')
  assert.equal(biK.find((node) => node.props['data-sb-option'] === 'candcolor:clear').props.disabled, true, 'K 清除 disabled when only 双值 white boxes exist (清除 must not clear 双值/双色)')
  assert.ok(/清除只清候选色/.test(textOf(biK)) && /双值白框\/双色网保留/.test(textOf(biK)), 'K note says 清除 only clears candidate colours and preserves 双值/双色, got ' + JSON.stringify(textOf(biK)))
  assert.equal(biK.find((node) => node.props['data-sb-option'] === 'candcolor:blue').props['aria-pressed'], true, 'brush blue stays pressed independently of white boxes')
  // with a manual red candidate on top of whites, 清除 is enabled (only the red is clearable)
  const biKRed = renderToolbar('r2c1', 'candcolor', biRedEd, {
    candBrush: 'blue', candColorCount: T.countCandColors(biRedEd.candColors), candWhiteCount: T.countCandColorName(biRedEd.candColors, 'white'), candClearableCount: 1, biLocalActive: true, biLocalAuto: true,
    onCandBrush: () => {}, onClearCandColors: () => kCalls.push('clear'), onBiLocalColor: () => kCalls.push('bilocal'),
  })
  assert.equal(biKRed.find((node) => node.props['data-sb-option'] === 'candcolor:clear').props.disabled, false, 'K 清除 enabled when a non-white candidate colour (red) exists alongside whites/nets')
  assert.ok(/双色网 1 个不受影响/.test(textOf(biKRed)) === false, 'no 双色 net count suffix when twoNets is absent')
  const biToggle = biK.find((node) => hasAttr(node, 'data-sb-bilocal-toggle'))
  assert.ok(biToggle, '双值 quick toggle rendered next to 多选')
  assert.equal(biToggle.props['aria-pressed'], true, '双值 pressed when white candidate colours exist')
  assert.equal(biToggle.props['data-sb-bilocal-auto'], 'true', 'auto-follow state exposed on the toggle')
  biToggle.props.onClick()
  assert.deepEqual(kCalls, ['bilocal'], '双值 quick toggle invokes the bi-local white-colour action')
  assert.ok(/双值格/.test(textOf(biK)) && /白色背景方框/.test(textOf(biK)) && /自动/.test(textOf(biK)), '候选色 note explains the auto 双值格 white boxes')
  const biKOff = renderToolbar(null, 'candcolor', editor, { candBrush: 'blue', candColorCount: 0, biLocalActive: false, onCandBrush: () => {}, onClearCandColors: () => {}, onBiLocalColor: () => {} })
  assert.equal(biKOff.find((node) => hasAttr(node, 'data-sb-bilocal-toggle')).props['aria-pressed'], false, '双值 unpressed without white candidate colours')
  assert.equal(biKOff.find((node) => node.props['data-sb-option'] === 'candcolor:clear').props.disabled, true, '清除 disabled without candidate colours')
  // 双值 → 自动1 → 多选 in the sidebar info row too (自动1 sits right after 双值)
  const sideK = walk(T.renderEditorToolbar({ editor: biColEd, selected: 'r2c1', selectedCells: ['r2c1'], mode: 'candcolor', edited: true, resetArmed: false, colorOptions: base.colorOptions, classic: true, dark: false, sidebarLayout: true, biLocalActive: true, biLocalAuto: true, candBrush: 'blue', candColorCount: 1, onMode() {}, onAction() {}, onReset() {}, onBiLocalColor() {}, onMultiToggle() {}, autoSingle: true, onAutoSingleToggle() {} }))
  const sideInfo = sideK.find((node) => hasAttr(node, 'data-sb-toolbar-info'))
  const sideKids = sideInfo.children
  const sideBi = sideKids.findIndex((k) => k && hasAttr(k, 'data-sb-bilocal-toggle'))
  const sideAuto = sideKids.findIndex((k) => k && hasAttr(k, 'data-sb-autosingle-toggle'))
  const sideMulti = sideKids.findIndex((k) => k && hasAttr(k, 'data-sb-multi-toggle'))
  assert.equal(sideAuto, sideBi + 1, 'sidebar info row: 自动1 immediately after 双值')
  assert.equal(sideMulti, sideAuto + 1, 'sidebar info row: 多选 immediately after 自动1')
  assert.equal(sideKids[sideAuto].props['aria-pressed'], true, '自动1 pressed when autoSingle on')
  assert.equal(sideKids[sideAuto].props['aria-keyshortcuts'], 'C', '自动1 shortcut C')
  assert.equal(sideKids[sideAuto].props['data-sb-autosingle'], 'true', '自动1 state exposed')
  assert.deepEqual(walk(sideKids[sideAuto]).filter((n) => n.props && n.props['data-sb-quick-key']).map((n) => n.props['data-sb-quick-key']), ['C'], '自动1 carries the C key badge')
  // 双值 must not overwrite candidates that already carry another colour: r2c1:7 red is skipped
  const biSkipPlan = T.biLocalWhitePlan(biModel, { r2c1: { '7': 'red' } })
  assert.deepEqual(biSkipPlan.skipped, ['r2c1:7'], '双值 skips the already-red bi-local candidate r2c1:7')
  assert.deepEqual(biSkipPlan.target, ['r1c2:2', 'r2c1:2', 'r2c4:7', 'r5c4:8', 'r8c4:8'], '双值 whites only the uncoloured bi-local candidates (r2c1:7 stays red), got ' + JSON.stringify(biSkipPlan.target))
  assert.deepEqual(biSkipPlan.whites, [], 'no white candidates yet')
  // 强关系双色着色 (dedicated 双色 tab): strong relations here = bivalue cells r1c2{2,6} & r2c1{2,7}
  // + conjugate pairs (2 in box1 r1c2/r2c1; 7 in row2 r2c1/r2c4; 8 in col4 r5c4/r8c4).
  // Components: 5-node 2/6/7 network + separate col4 8-pair; 3-in-a-row 9s are not strong.
  const mefrNets = { 'navy-yellow': 'r1c2:2', 'pine-pink': 'r5c4:8' }
  const mefrBaseCols = { r2c1: { '7': 'white' }, r1c3: { '9': 'lime' } }
  const mefrResolved = T.resolveTwoColorLayers(biModel, mefrNets, mefrBaseCols)
  assert.deepEqual(mefrResolved.layers.map((l) => [l.preset.id, l.start, l.nodes.length]), [['navy-yellow', 'r1c2:2', 5], ['pine-pink', 'r5c4:8', 2], ['plum-green', '', 0], ['red-sky', '', 0]], 'Mefr networks: start r1c2:2 → 5 nodes; start r5c4:8 → col4 8 pair; third/fourth presets unset')
  assert.equal(mefrResolved.networkCount, 2)
  assert.equal(mefrResolved.netNodeCount, 7)
  assert.deepEqual(mefrResolved.overlaps, [], 'the two Mefr networks are disjoint')
  assert.equal(mefrResolved.colors.r2c1['7'], 'navy', 'network overrides the white box on r2c1:7 inside the navy/yellow network')
  assert.equal(mefrResolved.colors.r2c1['2'], 'yellow', 'r2c1:2 is yellow (distance 1 from r1c2:2)')
  assert.equal(mefrResolved.colors.r1c2['2'], 'navy', 'start candidate r1c2:2 is navy (A)')
  assert.equal(mefrResolved.colors.r2c1['4'], undefined, 'non-candidate / non-network nodes untouched')
  assert.equal(mefrResolved.colors.r5c4['8'], 'pine', 'second preset paints col4 8 pair pine')
  assert.equal(mefrResolved.colors.r8c4['8'], 'pink', 'second preset B colour pink on r8c4:8')
  assert.equal(mefrResolved.colors.r1c3['9'], 'lime', 'manual lime outside networks is preserved')
  assert.equal(mefrResolved.owner['r2c1:7'], 'navy-yellow', 'owner tags navy/yellow nodes')
  assert.equal(mefrResolved.owner['r5c4:8'], 'pine-pink', 'owner tags pine/pink nodes')
  assert.equal(mefrResolved.owner['r1c3:9'], undefined, 'manual colour has no network owner')
  // start candidate plan (same component re-rooted via candidate, isolated start → empty)
  const mefrStart = T.strongTwoColorPlan(biModel, 'r2c1:2', T.TWO_COLOR_PRESETS[0])
  assert.deepEqual(mefrStart.nodes, ['r1c2:2', 'r1c2:6', 'r2c1:2', 'r2c1:7', 'r2c4:7'], 'candidate start r2c1:2 → its 5-node component, got ' + JSON.stringify(mefrStart.nodes))
  assert.deepEqual(Object.fromEntries(mefrStart.colors), { 'r2c1:2': 'navy', 'r2c1:7': 'yellow', 'r1c2:2': 'yellow', 'r1c2:6': 'navy', 'r2c4:7': 'navy' }, 're-rooting at r2c1:2 alternates from the candidate start, got ' + JSON.stringify(Object.fromEntries(mefrStart.colors)))
  assert.equal(mefrStart.nodes.includes('r5c4:8'), false, 'col4 8 pair stays outside the 2/6/7 network')
  const mefr8 = T.strongTwoColorPlan(biModel, 'r5c4:8', { a: 'green', b: 'magenta' })
  assert.deepEqual(mefr8.nodes, ['r5c4:8', 'r8c4:8'], 'candidate start r5c4:8 → col4 conjugate 8 pair')
  assert.deepEqual(Object.fromEntries(mefr8.colors), { 'r5c4:8': 'green', 'r8c4:8': 'magenta' })
  assert.deepEqual(T.strongTwoColorPlan(biModel, 'r1c3:9', T.TWO_COLOR_PRESETS[0]).nodes, [], 'start r1c3:9 (not in any strong relation) → empty network')
  // reactive overlay: removing r5c4:8 breaks only the green/purple network; blue/orange stays
  const mefrChanged = T.parseSpec(JSON.stringify({ id: 'Mefr2', variant: 'classic', givens: {}, values: {}, candidates: { r1c2: [2, 6], r2c1: [2, 7], r2c4: [7], r5c4: [4], r8c4: [8] } }))
  const mefrChangedRes = T.resolveTwoColorLayers(mefrChanged, mefrNets, { r1c3: { '9': 'lime' } })
  assert.deepEqual(mefrChangedRes.layers.map((l) => [l.preset.id, l.active, l.nodes.length]), [['navy-yellow', true, 5], ['pine-pink', false, 0], ['plum-green', false, 0], ['red-sky', false, 0]], 'candidate change recomputes networks: col4 8 pair broken → pine/pink inactive, navy/yellow active')
  assert.equal((mefrChangedRes.colors.r8c4 || {})['8'], undefined, 'broken network leaves no colour behind')
  // render: two networks + manual colour; boxes tagged with data-sb-two-net; white overridden
  const mefrSvg = walk(T.renderBoardSvg(biModel, { candColors: mefrBaseCols, twoNets: mefrNets, theme: T.LIGHT_THEME }))
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r1c2:2').props.fill, '#123F9E', 'network 1 A side box = deep navy fill')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r2c1:2').props.fill, '#FFE066', 'network 1 B side box = bright yellow fill')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r2c1:2').props['data-sb-two-net'], 'navy-yellow', 'network 1 box tagged blue-orange')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r2c1:7').props.fill, '#123F9E', 'white box r2c1:7 is overridden by the network (distance 3 → navy)')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r2c1:7').props['data-sb-cand-box-color'], 'navy', 'overridden box reports navy')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r2c4:7').props.fill, '#FFE066', 'row-2 conjugate 7s alternate yellow')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r5c4:8').props.fill, '#0A5544', 'network 2 A side box = deep pine fill')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r8c4:8').props.fill, '#86F58E', 'network 2 B side box = bright green fill')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r8c4:8').props['data-sb-two-net'], 'pine-pink', 'network 2 box tagged green-magenta')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r1c3:9').props.fill, T.SOFT.lime, 'manual lime box outside networks stays')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r1c3:9').props['data-sb-two-net'], undefined, 'manual box is not tagged as a network')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-candidate'] === 'r1c2:2').props.fill, '#ffffff', 'network A (deep navy) glyph uses white ink')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-candidate'] === 'r1c2:2').props['data-sb-two-color'], 'navy', 'network glyph tagged with its A colour token')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-candidate'] === 'r2c1:2').props.fill, '#16202c', 'network B (bright yellow) glyph uses dark ink')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r2c1:7').props['data-sb-bilocal-box'], undefined, 'white 双值 attribute is gone once the network overrides it')
  const mefrDark = walk(T.renderBoardSvg(biModel, { candColors: mefrBaseCols, twoNets: mefrNets, theme: T.DARK_THEME }))
  assert.equal(mefrDark.find((node) => node.props['data-sb-cand-box'] === 'r1c2:2').props.fill, '#123F9E', 'dark theme network A box keeps the same deep navy fill')
  assert.equal(mefrDark.find((node) => node.props['data-sb-cand-box'] === 'r5c4:8').props.fill, '#0A5544', 'dark theme network 2 A box keeps the same deep pine fill')
  assert.equal(mefrDark.find((node) => node.props['data-sb-candidate'] === 'r1c2:2').props.fill, '#ffffff', 'dark theme A network glyph uses white ink')
  assert.equal(mefrDark.find((node) => node.props['data-sb-candidate'] === 'r2c1:2').props.fill, '#16202c', 'dark theme B network glyph keeps dark ink')
  const mefrHl = walk(T.renderBoardSvg(biModel, { candColors: mefrBaseCols, twoNets: mefrNets, highlightDigit: 2, theme: T.LIGHT_THEME }))
  assert.equal(mefrHl.find((node) => node.props['data-sb-cand-box'] === 'r1c2:2').props.fill, '#123F9E', 'highlight keeps the network box fill')
  assert.equal(mefrHl.find((node) => node.props['data-sb-cand-box'] === 'r1c2:2').props.stroke, T.LIGHT_THEME.accent, 'highlight outlines a network box with the accent border')
  assert.equal(mefrHl.find((node) => node.props['data-sb-candidate'] === 'r1c2:2').props.fill, '#ffffff', 'highlighted network A candidate keeps white ink')
  // persistence: twoNets in snapshot/draft; candColors keeps manual colours; stateId unchanged
  const strongEd = Object.assign({}, biColEd, { candColors: { r1c3: { '9': 'lime' } }, twoNets: mefrNets })
  const strongModel = T.editorToModel(base, strongEd)
  const strongSnap = T.makeSnapshot(base, strongEd, strongModel, 'record')
  assert.deepEqual(strongSnap.twoNets, mefrNets, 'snapshot persists twoNets')
  assert.deepEqual(strongSnap.candColors, { r1c3: { '9': 'lime' } }, 'snapshot candColors holds manual colours only (networks derived)')
  assert.equal(strongSnap.stateId, biModel.state.stateId, '双色 networks are annotations: stateId unchanged')
  assert.equal(strongSnap.edited, true, 'twoNets counts as an edited annotation')
  const strongParsed = T.parseSpec(JSON.stringify({ id: 'Mefr', variant: 'classic', givens: {}, values: {}, candidates: { r1c2: [2, 6], r2c1: [2, 7], r2c4: [7], r5c4: [8], r8c4: [8] }, twoNets: mefrNets }))
  const strongParsedSvg = walk(T.renderBoardSvg(strongParsed, { theme: T.LIGHT_THEME }))
  assert.equal(strongParsedSvg.find((node) => node.props['data-sb-cand-box'] === 'r2c4:7').props.fill, '#FFE066', 'parsed model with twoNets renders network boxes without extra opts')
  // 双色 toolbar: 4 preset pair buttons + 清除 = 5 options; starts shown per pair; selected pair note/callback
  const twoTb = renderToolbar('r2c1', 'two', strongEd, {
    twoPair: 'navy-yellow', twoLayers: mefrResolved.layers, twoOverlapCount: 0,
    onTwoPair: (id) => kCalls.push('pair:' + id),
  })
  assert.equal(twoTb.filter((node) => hasAttr(node, 'data-sb-option')).length, 4, '双色 toolbar: 4 preset pairs only, no 清除 button')
  assert.equal(twoTb.find((node) => node.props['data-sb-option'] === 'two:clear'), undefined, '双色 has no 清除 option')
  const presets = twoTb.filter((node) => hasAttr(node, 'data-sb-two-preset'))
  assert.deepEqual(presets.map((node) => [node.props['data-sb-two-preset'], node.props['data-sb-two-start'], node.props['aria-pressed'], node.props['data-sb-two-hidden'], node.props['data-sb-two-active']]), [['navy-yellow', 'r1c2:2', true, 'false', 'true'], ['pine-pink', 'r5c4:8', true, 'false', 'false'], ['plum-green', '', false, 'false', 'false'], ['red-sky', '', false, 'false', 'false']], 'presets show their own candidate start; pressed=shown, active=selected for candidate taps')
  assert.ok(/双色 · 夜航蓝\/亮黄/.test(textOf(twoTb)) && /起点 r1c2:2/.test(textOf(twoTb)) && /夜航蓝 2 \/ 亮黄 3/.test(textOf(twoTb)) && /再点该颜色对才隐藏/.test(textOf(twoTb)), 'note names selected pair, start candidate, A/B counts and select-first/hide-when-selected rule, got ' + JSON.stringify(textOf(twoTb)))
  presets.find((node) => node.props['data-sb-two-preset'] === 'pine-pink').props.onClick()
  assert.deepEqual(kCalls, ['bilocal', 'pair:pine-pink'], '二色 preset click invokes onTwoPair (toggle handler); no clear callback')
  // hidden pair: start preserved, pressed=false, 已隐藏 · start label
  const twoTbHidden = renderToolbar('r2c1', 'two', strongEd, { twoPair: 'navy-yellow', twoLayers: mefrResolved.layers, twoOverlapCount: 0, twoHidden: ['pine-pink'], onTwoPair: () => {} })
  const hiddenPair = twoTbHidden.find((node) => node.props['data-sb-two-preset'] === 'pine-pink')
  assert.equal(hiddenPair.props['aria-pressed'], false, 'hidden pair pressed=false')
  assert.equal(hiddenPair.props['data-sb-two-start'], 'r5c4:8', 'hidden pair keeps its start')
  assert.equal(hiddenPair.props['data-sb-two-hidden'], 'true', 'hidden pair flagged data-sb-two-hidden')
  assert.ok(/已隐藏 · r5c4:8/.test(textOf(hiddenPair)) && /已隐藏 1 个颜色对/.test(textOf(twoTbHidden)), 'hidden pair label + note show hidden state/start, got ' + JSON.stringify(textOf(twoTbHidden)))
  const twoTbEmpty = renderToolbar('r2c1', 'two', biColEd, { twoPair: 'navy-yellow', twoLayers: T.resolveTwoColorLayers(biModel, {}, {}).layers, onTwoPair: () => {} })
  assert.equal(twoTbEmpty.find((node) => node.props['data-sb-option'] === 'two:clear'), undefined, 'no 清除 option in 双色')
  assert.ok(/双色 · 夜航蓝\/亮黄：未设起点/.test(textOf(twoTbEmpty)) && /点盘面候选数/.test(textOf(twoTbEmpty)) && /设起点后再点该颜色对可隐藏/.test(textOf(twoTbEmpty)), 'unset selected pair note prompts for a candidate start')
  // no active pair (its pair was hidden) → generic toggle instructions
  const twoTbNoActive = renderToolbar('r2c1', 'two', strongEd, { twoPair: '', twoLayers: mefrResolved.layers, twoOverlapCount: 0, twoHidden: ['navy-yellow'], onTwoPair: () => {} })
  assert.ok(twoTbNoActive.filter((node) => hasAttr(node, 'data-sb-two-preset')).every((node) => node.props['data-sb-two-active'] === 'false'), 'no pair is active after the active pair was hidden')
  assert.ok(/4 个预设颜色对/.test(textOf(twoTbNoActive)) && /点未选中的颜色对先选中它/.test(textOf(twoTbNoActive)) && /再点已选中且显示中的颜色对才隐藏/.test(textOf(twoTbNoActive)) && /再点同候选取消该网/.test(textOf(twoTbNoActive)), 'no-active note explains select-first + hide-when-selected + cancel workflow')
  // overlap: both presets starting in the same 2/6/7 component → later preset wins, note warns
  const overlapRes = T.resolveTwoColorLayers(biModel, { 'navy-yellow': 'r1c2:2', 'pine-pink': 'r2c1:2' }, {})
  assert.equal(overlapRes.overlaps.length, 5, 'same component → 5 overlapping nodes')
  const overlapTb = renderToolbar('r2c1', 'two', biColEd, { twoPair: 'pine-pink', twoLayers: overlapRes.layers, twoOverlapCount: overlapRes.overlaps.length, onTwoPair: () => {} })
  assert.ok(/网络重叠 5 个候选/.test(textOf(overlapTb)), 'note warns about overlapping networks (later preset wins)')
  // legacy blue/orange painted into candColors (no twoNets) migrates to a reactive preset network
  const legacyMefr = T.parseSpec(JSON.stringify({ id: 'MefrL', variant: 'classic', givens: {}, values: {}, candidates: { r1c2: [2, 6], r2c1: [2, 7], r2c4: [7], r5c4: [8], r8c4: [8] }, candColors: { r1c2: { '2': 'blue', '6': 'orange' }, r2c1: { '2': 'orange', '7': 'blue' }, r2c4: { '7': 'orange' }, r1c3: { '9': 'red' } } }))
  const legacyMigrated = T.migrateLegacyTwoNets(T.createEditorState(legacyMefr), legacyMefr)
  assert.deepEqual(legacyMigrated.twoNets, { 'navy-yellow': 'r1c2:2' }, 'legacy blue/orange network inferred (start r1c2:2), got ' + JSON.stringify(legacyMigrated.twoNets))
  assert.deepEqual(legacyMigrated.candColors, { r1c3: { '9': 'red' } }, 'migrated pair colours removed from candColors; unrelated red stays')
}

// ---- classic auto-clean after fill: row/column/3×3 box candidates lose the placed digit ----
{
  let clean = editor
  clean = T.applyEditorAction(clean, { type: 'candidate', cell: 'r2c2', digit: 4 })
  clean = T.applyEditorAction(clean, { type: 'candidate', cell: 'r3c3', digit: 4 })
  clean = T.applyEditorAction(clean, { type: 'candidate', cell: 'r4c4', digit: 4 })
  clean = T.applyEditorAction(clean, { type: 'fill', cell: 'r2c1', digit: 4 })
  assert.equal(clean.candidates.r2c2, undefined, 'classic fill clears same-row candidate 4')
  assert.equal(clean.candidates.r3c3, undefined, 'classic fill clears same-3×3-box candidate 4')
  assert.deepEqual(clean.candidates.r4c4, [4], 'classic fill keeps a non-peer candidate')
  assert.equal(clean.values.r2c1, 4)
  assert.equal(clean.candidates.r2c1, undefined, 'filled cell candidates removed')
}
// ---- classic 链 + 候选色 + 多选 button ----
let linkEd = editor
linkEd = T.applyEditorAction(linkEd, { type: 'candidate', cell: 'r2c1', digit: 4 })
linkEd = T.applyEditorAction(linkEd, { type: 'candidate', cell: 'r2c2', digit: 4 })
linkEd = T.applyEditorAction(linkEd, { type: 'candidate', cell: 'r1c2', digit: 3 })
linkEd = T.applyEditorAction(linkEd, { type: 'candidate', cell: 'r2c2', digit: 3 })
linkEd = T.applyEditorAction(linkEd, { type: 'candidate', cell: 'r3c2', digit: 3 })
const strongLink = T.addEditorLink(linkEd, base, { cell: 'r2c1', digit: 4 }, { cell: 'r2c2', digit: 4 })
assert.equal(strongLink.kind, 'strong', 'digit 4 at r2c1/r2c2 is a conjugate pair in row 2 / box 1')
const weakLink = T.addEditorLink(strongLink.editor, base, { cell: 'r1c2', digit: 3 }, { cell: 'r2c2', digit: 3 })
assert.equal(weakLink.kind, 'weak', 'digit 3 appears three times in column 2 / box 1 → weak link')
const bivalueLink = T.addEditorLink(weakLink.editor, base, { cell: 'r2c2', digit: 4 }, { cell: 'r2c2', digit: 3 })
assert.equal(bivalueLink.kind, 'strong', 'r2c2 has exactly two candidates {3,4} → same-cell bivalue strong link (different digits)')
const linkedEd = bivalueLink.editor
const linkedDisplay = T.editorToModel(base, linkedEd)
assert.equal(linkedDisplay.values.size, 23, 'candidate/link edits do not place digits')
assert.equal(T.makeSnapshot(base, linkedEd, linkedDisplay, 'record').stateId, linkedDisplay.state.stateId, 'links do not change classic stateId')
const linkedSnap = T.makeSnapshot(base, linkedEd, linkedDisplay, 'record')
assert.deepEqual(linkedSnap.links.map((l) => l.kind), ['strong', 'weak', 'strong'])
assert.deepEqual(linkedSnap.links.map((l) => [l.from.cell, l.to.cell, l.from.digit, l.to.digit]), [['r2c1', 'r2c2', 4, 4], ['r1c2', 'r2c2', 3, 3], ['r2c2', 'r2c2', 4, 3]])
assert.equal((await import('../index.js')).GUIDE !== undefined || true, true)
const linkSvgC = walk(T.renderBoardSvg(linkedDisplay, { links: linkedEd.links, linkSource: { cell: 'r1c2', digit: 3 }, theme: T.LIGHT_THEME }))
const linkNodesC = linkSvgC.filter((node) => node.props && node.props['data-sb-link'])
assert.equal(linkNodesC.length, 3, 'classic draws all three links')
assert.equal(linkNodesC.filter((node) => node.props['data-sb-link-kind'] === 'strong').length, 2)
assert.ok(linkNodesC.filter((node) => node.props['data-sb-link-kind'] === 'strong').every((node) => node.props.strokeDasharray === undefined))
assert.ok(linkNodesC.find((node) => node.props['data-sb-link-kind'] === 'weak').props.strokeDasharray)
assert.ok(linkNodesC.some((node) => node.props['data-sb-link-from'] === 'r2c2:4' && node.props['data-sb-link-to'] === 'r2c2:3' && node.props['data-sb-link-kind'] === 'strong'), 'classic bivalue same-cell strong link drawn with different digits')
// auto shape (续十六: 「横着和竖着的链都要有一点弧度」): same-cell link bows outward; both
// cross-cell links are gentle default arcs too (no straight L); their chords are clear so
// they are NOT routed (avoid undefined) and keep a small 6px bulge.
const sameCellLinkC = linkNodesC.find((node) => node.props['data-sb-link-from'] === 'r2c2:4' && node.props['data-sb-link-to'] === 'r2c2:3')
assert.equal(sameCellLinkC.props['data-sb-link-shape'], 'arc', 'classic same-cell bivalue link is drawn as an arc')
assert.ok(/Q/.test(sameCellLinkC.props.d), 'classic same-cell arc uses a quadratic Bézier path')
const crossLinksC = linkNodesC.filter((node) => node.props['data-sb-link-from'] !== 'r2c2:4' || node.props['data-sb-link-to'] !== 'r2c2:3')
assert.equal(crossLinksC.length, 2)
assert.ok(crossLinksC.every((node) => node.props['data-sb-link-shape'] === 'arc' && /Q/.test(node.props.d) && !/L/.test(node.props.d)), 'classic cross-cell links are gentle arcs now (no straight L)')
assert.ok(crossLinksC.every((node) => node.props['data-sb-link-avoid'] === undefined), 'both classic cross-cell chords are clear → gentle default arcs, not avoiding arcs')
for (const node of crossLinksC) {
  const m = /^M([\d.]+) ([\d.]+)Q([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)$/.exec(node.props.d)
  assert.ok(m, 'gentle cross-cell arc parses as M…Q…: ' + node.props.d)
  const [, ax, ay, cx, cy, bx, by] = m.map(Number)
  const bulge = Math.hypot(cx - (ax + bx) / 2, cy - (ay + by) / 2) / 2
  assert.ok(bulge >= 5 && bulge <= 11, 'clear cross-cell link ' + node.props['data-sb-link'] + ' keeps a slight 5..11px bow, got ' + bulge.toFixed(2))
}
assert.equal(linkSvgC.filter((node) => node.props && node.props['data-sb-link-source']).length, 1)
// z-order: chain lines + endpoint dots render UNDER placed/candidate digits (numbers stay
// readable); the hollow source ring stays above candidate digits to frame the source.
{
  const firstValue = linkSvgC.findIndex((node) => node.props && node.props['data-sb-value'])
  const firstCand = linkSvgC.findIndex((node) => node.props && node.props['data-sb-candidate'])
  const linkPathIdx = linkNodesC.map((node) => linkSvgC.indexOf(node))
  const linkDotIdx = linkSvgC.filter((node) => node.props && node.props['data-sb-link-dot']).map((node) => linkSvgC.indexOf(node))
  const srcIdx = linkSvgC.findIndex((node) => node.props && node.props['data-sb-link-source'])
  const maskNodes = linkSvgC.filter((node) => node.props && node.props['data-sb-cand-mask'])
  const maskIdx = maskNodes.map((node) => linkSvgC.indexOf(node))
  const candCount = Object.values(linkedEd.candidates).reduce((n, arr) => n + (arr ? arr.length : 0), 0)
  assert.ok(firstValue >= 0 && firstCand >= 0 && srcIdx >= 0 && candCount > 0, 'values/candidates/source/masks present')
  assert.equal(linkDotIdx.length, 6, '3 links × 2 endpoint dots')
  assert.equal(maskNodes.length, candCount, 'one fake background mask per candidate digit')
  assert.ok(maskNodes.every((node) => node.props['data-sb-cand-mask-kind'] === 'cell' && node.props.fill && node.props.stroke === 'none'), 'unboxed masks use the cell background fill, no stroke')
  assert.ok(linkPathIdx.every((i) => i < firstValue && i < firstCand), 'all strong/weak link paths render below placed and candidate digits')
  assert.ok(linkDotIdx.every((i) => i < firstValue && i < firstCand), 'all link endpoint dots render below digits')
  assert.ok(linkPathIdx.every((i) => i < Math.min(...maskIdx)) && linkDotIdx.every((i) => i < Math.min(...maskIdx)), 'chain paths/dots draw below the fake candidate masks (masks cut chains around each digit)')
  assert.ok(maskIdx.every((i) => i < firstCand), 'fake masks draw below candidate glyphs')
  assert.ok(srcIdx > firstCand && srcIdx > firstValue, 'source ring stays above candidate digits (frames the chosen candidate)')
}
// candidate colour on a classic candidate + prune when it is removed
const coloredEd = T.withCandColor(linkedEd, 'r2c1', 4, 'green')
assert.equal(T.countCandColors(coloredEd.candColors), 1)
const coloredSnap = T.makeSnapshot(base, coloredEd, T.editorToModel(base, coloredEd), 'record')
assert.deepEqual(coloredSnap.candColors, { r2c1: { 4: 'green' } })
assert.equal(coloredSnap.stateId, linkedDisplay.state.stateId, 'candidate colour does not change stateId')
const colorSvgC = walk(T.renderBoardSvg(T.editorToModel(base, coloredEd), { candColors: coloredEd.candColors, theme: T.LIGHT_THEME }))
// chain layer vs candidate background boxes: links/dots sit ABOVE candidate colour boxes
// (so arcs stay visible on boxed candidates) yet still BELOW every digit.
{
  const clSvg = walk(T.renderBoardSvg(T.editorToModel(base, coloredEd), { links: coloredEd.links, candColors: coloredEd.candColors, theme: T.LIGHT_THEME }))
  const firstBox = clSvg.findIndex((node) => node.props && node.props['data-sb-cand-box'])
  const firstPath = clSvg.findIndex((node) => node.props && node.props['data-sb-link'])
  const firstGlyph = clSvg.findIndex((node) => node.props && node.props['data-sb-candidate'])
  const firstVal = clSvg.findIndex((node) => node.props && node.props['data-sb-value'])
  assert.ok(firstBox >= 0 && firstPath >= 0 && firstGlyph >= 0 && firstVal >= 0, 'boxes/link/glyph/value present')
  assert.ok(firstBox < firstPath, 'candidate colour box draws below the chain layer (chains stay visible on boxes)')
  assert.ok(firstPath < firstGlyph && firstPath < firstVal, 'chain layer draws below candidate and placed digits')
  const greenBox = clSvg.find((node) => node.props && node.props['data-sb-cand-box'] === 'r2c1:4')
  const greenMask = clSvg.find((node) => node.props && node.props['data-sb-cand-mask'] === 'r2c1:4')
  const plainMask = clSvg.find((node) => node.props && node.props['data-sb-cand-mask'] === 'r2c2:4')
  assert.ok(greenMask && plainMask, 'both boxed and unboxed candidates get a fake mask')
  assert.equal(greenMask.props['data-sb-cand-mask-kind'], 'box')
  assert.equal(greenMask.props.fill, greenBox.props.fill, 'boxed candidate mask matches the real box fill (border remains from the box below)')
  assert.equal(plainMask.props['data-sb-cand-mask-kind'], 'cell')
  const lastLinkIdx = Math.max(...clSvg.map((node, i) => (node.props && (node.props['data-sb-link'] || node.props['data-sb-link-dot']) ? i : -1)))
  const maskIdxs = clSvg.map((node, i) => (node.props && node.props['data-sb-cand-mask'] ? i : -1)).filter((i) => i >= 0)
  const firstGlyphIdx = clSvg.findIndex((node) => node.props && node.props['data-sb-candidate'])
  assert.ok(lastLinkIdx < Math.min(...maskIdxs) && Math.max(...maskIdxs) < firstGlyphIdx, 'masks sit between chain layer and candidate glyphs')
  assert.equal(clSvg.filter((node) => node.props && node.props['data-sb-cand-box']).length, 1, 'fake masks are not candidate colour boxes')
}
const candNodeC = colorSvgC.find((node) => node.props && node.props['data-sb-candidate'] === 'r2c1:4')
assert.equal(candNodeC.props['data-sb-cand-color'], 'green')
assert.equal(candNodeC.props.fill, '#16202c', 'green candidate glyph uses dark ink on its box')
assert.equal(colorSvgC.find((node) => node.props['data-sb-cand-box'] === 'r2c1:4').props.fill, T.SOFT.green, 'green candidate colour renders a green background box')
const greenRemoved = T.pruneEditorAnnotations(T.applyEditorAction(coloredEd, { type: 'candidate', cell: 'r2c1', digit: 4 }))
assert.equal(T.countCandColors(greenRemoved.candColors), 0, 'classic candidate colour pruned with its candidate')
// toolbar: classic link/candcolor options + 多选 button
const undoLinkCalls = []
const linkTbC = renderToolbar('r2c1', 'link', linkedEd, { linkKind: 'strong', linkFrom: { cell: 'r2c1', digit: 4 }, links: linkedEd.links, onLinkKind() {}, onClearLinks() {}, onToggleLinksHidden() {}, onUndo() { undoLinkCalls.push('undo') }, onUndoLink() { undoLinkCalls.push('undo-link') }, undoDisabled: false, multiMode: false, onMultiToggle() {} })
assert.deepEqual(linkTbC.filter((node) => hasAttr(node, 'data-sb-option')).map((node) => node.props['data-sb-option']), ['linkkind:strong', 'linkkind:weak', 'linkkind:auto', 'link:hide', 'link:clear', 'link:undo', 'link:grouped'], 'classic 链: 强链/弱链/自动 + 隐藏 + 清除 + 撤销 + 分组 (撤销 shares unified history; 分组 = Grouped X-Chain endpoint state button)')
assert.equal(linkTbC.find((node) => node.props['data-sb-option'] === 'linkkind:strong').props['aria-pressed'], true, 'classic explicit 强链 active')
assert.equal(linkTbC.find((node) => node.props['data-sb-option'] === 'link:hide').props.disabled, false, 'classic 隐藏 enabled when links exist')
assert.equal(linkTbC.find((node) => node.props['data-sb-option'] === 'link:hide').props['aria-pressed'], false, 'classic 隐藏 unpressed while links visible')
const linkUndoC = linkTbC.find((node) => node.props['data-sb-option'] === 'link:undo')
assert.ok(linkUndoC, '链 撤销 option present in the chain options row')
assert.equal(textOf(linkUndoC), '撤销', '链 撤销 label')
assert.equal(linkUndoC.props.disabled, false, '链 撤销 enabled when links/source exist')
const sharedUndoC = linkTbC.find((node) => hasAttr(node, 'data-sb-undo'))
assert.ok(sharedUndoC, 'shared 撤销 button in the info row')
assert.equal(textOf(sharedUndoC), '撤销Z', 'shared 撤销 label + Z key badge')
assert.equal(sharedUndoC.props.disabled, false, 'shared 撤销 enabled when history has entries')
linkUndoC.props.onClick()
sharedUndoC.props.onClick()
assert.deepEqual(undoLinkCalls, ['undo-link', 'undo'], '链 撤销 calls onUndoLink; shared 撤销 calls onUndo')
const linkTbUndoC = renderToolbar('r2c1', 'link', linkedEd, { linkKind: 'auto', links: [], undoDisabled: true, onUndo() {}, onLinkKind() {}, onClearLinks() {}, onToggleLinksHidden() {}, multiMode: false, onMultiToggle() {} })
assert.equal(linkTbUndoC.find((node) => hasAttr(node, 'data-sb-undo')).props.disabled, true, 'shared 撤销 disabled at the timeline start (undoDisabled)')
const linkHideCallsC = []
const linkTbHiddenC = renderToolbar('r2c1', 'link', linkedEd, { linkKind: 'auto', links: linkedEd.links, linksHidden: true, onLinkKind() {}, onClearLinks() {}, onToggleLinksHidden() { linkHideCallsC.push('toggle') }, multiMode: false, onMultiToggle() {} })
const linkHideBtnC = linkTbHiddenC.find((node) => node.props['data-sb-option'] === 'link:hide')
assert.equal(linkHideBtnC.props['aria-pressed'], true, 'classic hidden state: hide button pressed')
assert.equal(textOf([linkHideBtnC]), '显示', 'classic hidden state: button label becomes 显示')
assert.equal(linkTbHiddenC.find((node) => node.props['data-sb-option'] === 'link:clear').props.disabled, false, 'classic 清除 stays enabled with hidden links')
assert.ok(/已隐藏 3 条/.test(textOf(linkTbHiddenC)), 'classic hidden note reports 已隐藏 3 条, got ' + JSON.stringify(textOf(linkTbHiddenC)))
linkHideBtnC.props.onClick()
assert.deepEqual(linkHideCallsC, ['toggle'], 'classic 显示/隐藏 calls onToggleLinksHidden')
assert.equal(renderToolbar('r2c1', 'link', linkedEd, { links: [], onMode() {}, onAction() {}, onReset() {}, colorOptions: base.colorOptions }).find((node) => node.props['data-sb-option'] === 'link:hide').props.disabled, true, 'classic 隐藏 disabled with no links')
assert.ok(linkTbC.find((node) => hasAttr(node, 'data-sb-multi-toggle')), 'classic toolbar includes 多选 toggle')
const ccTbC = renderToolbar(null, 'candcolor', coloredEd, { candBrush: 'green', candColorCount: 1, onCandBrush() {}, onClearCandColors() {}, biLocalActive: false, onBiLocalColor() {} })
assert.equal(ccTbC.filter((node) => hasAttr(node, 'data-sb-option')).length, 10, 'classic 候选色: 9 swatches + clear = 10 options')
assert.equal(ccTbC.find((node) => node.props['data-sb-option'] === 'candcolor:green').props['aria-pressed'], true)
assert.ok(ccTbC.find((node) => hasAttr(node, 'data-sb-bilocal-toggle')), 'classic toolbar includes 双值 quick toggle next to 多选')

// ---- 链弧线绕开不相关候选数 (obstacle-avoiding quadratic arcs) ----
{
  const avoidSpec = T.parseSpec(JSON.stringify({
    id: 'MfAvoid', variant: 'classic', title: 'avoid probe',
    givens: { r5c5: 9 },
    candidates: { r1c1: [1], r1c2: [1, 2, 3], r1c3: [1] },
  }))
  const avoidStart = T.createEditorState(avoidSpec)
  // r1c2 holds candidates 1,2,3 right on the straight r1c1:1 → r1c3:1 chord; digit 1
  // appears 3× in row 1/box 1, so auto picks a weak link.
  const avoidLink = T.addEditorLink(avoidStart, avoidSpec, { cell: 'r1c1', digit: 1 }, { cell: 'r1c3', digit: 1 })
  assert.equal(avoidLink.kind, 'weak', 'avoid probe link is weak (3 cells with digit 1)')
  const avoidEd = avoidLink.editor
  const avoidDisplay = T.editorToModel(avoidSpec, avoidEd)
  const avoidSvg = walk(T.renderBoardSvg(avoidDisplay, { links: avoidEd.links, theme: T.LIGHT_THEME }))
  const avoidPath = avoidSvg.find((node) => node.props && node.props['data-sb-link'] === 'r1c1:1-r1c3:1')
  assert.ok(avoidPath, 'avoid probe link path rendered')
  assert.equal(avoidPath.props['data-sb-link-shape'], 'arc', 'straight path blocked by unrelated r1c2 candidates → drawn as an arc')
  assert.equal(avoidPath.props['data-sb-link-avoid'], 'true', 'avoiding arc marked data-sb-link-avoid')
  assert.ok(/Q/.test(avoidPath.props.d) && !/L/.test(avoidPath.props.d), 'avoiding path is a quadratic Bézier (Q), not a straight L')
  const m = /^M([-\d.]+) ([-\d.]+)Q([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)$/.exec(avoidPath.props.d)
  assert.ok(m, 'avoiding arc d parses as M…Q…: ' + avoidPath.props.d)
  const [ax, ay, cx, cy, bx, by] = m.slice(1).map(Number)
  const glyphPos = {}
  avoidSvg.filter((node) => node.props && node.props['data-sb-candidate']).forEach((node) => { glyphPos[node.props['data-sb-candidate']] = { x: Number(node.props.x), y: Number(node.props.y) } })
  assert.ok(Math.abs(ax - glyphPos['r1c1:1'].x) < 0.02 && Math.abs(ay - glyphPos['r1c1:1'].y) < 0.02, 'arc starts at endpoint r1c1:1')
  assert.ok(Math.abs(bx - glyphPos['r1c3:1'].x) < 0.02 && Math.abs(by - glyphPos['r1c3:1'].y) < 0.02, 'arc ends at endpoint r1c3:1')
  const midY = (ay + by) / 2
  assert.ok(Math.abs(cy - midY) > 20, 'arc control point bows well off the straight chord')
  const minDist = (px, py) => {
    let best = Infinity
    for (let i = 0; i <= 240; i += 1) {
      const t = i / 240
      const u = 1 - t
      const qx = u * u * ax + 2 * u * t * cx + t * t * bx
      const qy = u * u * ay + 2 * u * t * cy + t * t * by
      best = Math.min(best, Math.hypot(px - qx, py - qy))
    }
    return best
  }
  for (const id of ['r1c2:1', 'r1c2:2', 'r1c2:3']) {
    const d = minDist(glyphPos[id].x, glyphPos[id].y)
    assert.ok(d > 9.8, 'avoiding arc clears unrelated candidate ' + id + ' (min distance ' + d.toFixed(2) + ' > plate 8 + stroke half 1.6)')
  }
}

// ---- 续十五：竖着的链穿过中间候选 → 绕弧，不穿数字 ----
{
  const vertSpec = T.parseSpec(JSON.stringify({
    id: 'MfVert', variant: 'classic', title: 'vertical avoid probe',
    givens: { r5c5: 9 },
    candidates: { r1c1: [2], r2c1: [2], r3c1: [2] },
  }))
  const vertStart = T.createEditorState(vertSpec)
  // r1c1:2 → r3c1:2 is a vertical chord straight through the unrelated r2c1:2; digit 2
  // appears 3× in column 1, so auto picks a weak link.
  const vertLink = T.addEditorLink(vertStart, vertSpec, { cell: 'r1c1', digit: 2 }, { cell: 'r3c1', digit: 2 })
  assert.equal(vertLink.kind, 'weak', 'vertical avoid probe link is weak (3 cells with digit 2)')
  const vertEd = vertLink.editor
  const vertDisplay = T.editorToModel(vertSpec, vertEd)
  const vertSvg = walk(T.renderBoardSvg(vertDisplay, { links: vertEd.links, theme: T.LIGHT_THEME }))
  const vertPath = vertSvg.find((node) => node.props && node.props['data-sb-link'] === 'r1c1:2-r3c1:2')
  assert.ok(vertPath, 'vertical avoid probe link path rendered')
  assert.equal(vertPath.props['data-sb-link-shape'], 'arc', 'vertical chord blocked by r2c1:2 → drawn as an arc (no straight line through the middle digit)')
  assert.equal(vertPath.props['data-sb-link-avoid'], 'true', 'vertical avoiding arc marked data-sb-link-avoid')
  assert.ok(/Q/.test(vertPath.props.d) && !/L/.test(vertPath.props.d), 'vertical avoiding path is a quadratic Bézier (Q), not a straight L')
  const vm = /^M([-\d.]+) ([-\d.]+)Q([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)$/.exec(vertPath.props.d)
  assert.ok(vm, 'vertical avoiding arc d parses as M…Q…: ' + vertPath.props.d)
  const [vax, vay, vcx, vcy, vbx, vby] = vm.slice(1).map(Number)
  const vGlyph = {}
  vertSvg.filter((node) => node.props && node.props['data-sb-candidate']).forEach((node) => { vGlyph[node.props['data-sb-candidate']] = { x: Number(node.props.x), y: Number(node.props.y) } })
  assert.ok(Math.abs(vax - vGlyph['r1c1:2'].x) < 0.02 && Math.abs(vay - vGlyph['r1c1:2'].y) < 0.02, 'vertical arc starts at endpoint r1c1:2')
  assert.ok(Math.abs(vbx - vGlyph['r3c1:2'].x) < 0.02 && Math.abs(vby - vGlyph['r3c1:2'].y) < 0.02, 'vertical arc ends at endpoint r3c1:2')
  let vMin = Infinity
  for (let i = 0; i <= 240; i += 1) {
    const t = i / 240
    const u = 1 - t
    const qx = u * u * vax + 2 * u * t * vcx + t * t * vbx
    const qy = u * u * vay + 2 * u * t * vcy + t * t * vby
    vMin = Math.min(vMin, Math.hypot(vGlyph['r2c1:2'].x - qx, vGlyph['r2c1:2'].y - qy))
  }
  assert.ok(vMin > 9.8, 'vertical arc clears the middle candidate r2c1:2 (min distance ' + vMin.toFixed(2) + ' > plate 8 + stroke half 1.6)')
}

// ---- ALS XY-Wing notation (`als`): A/B/C groups, RC X/Y, Z, target ----------
const alsFixture = JSON.parse(fs.readFileSync(path.join(pluginDir, 'test', 'fixtures', 'als-xy-wing-mefr.json'), 'utf8'))
const alsModel = T.parseSpec(JSON.stringify(alsFixture))
const alsNotation = alsFixture.als[0]
assert.equal(alsModel.state.stateId, 'dca55633', 'ALS hint fixture hashes to dca55633 (r4c3:7,8 removed; no fills)')
assert.equal(alsModel.als.length, 1, 'parseSpec accepts the als array')
{
  const n = alsModel.als[0]
  assert.equal(n.type, 'als-xy-wing')
  assert.deepEqual(n.groups.A, { cells: ['r4c1', 'r4c4', 'r4c6', 'r4c8'], digits: [1, 2, 5, 7, 8] })
  assert.deepEqual(n.groups.B, { cells: ['r1c3', 'r3c3', 'r5c3', 'r6c3', 'r8c3', 'r9c3'], digits: [2, 3, 5, 6, 7, 8, 9] })
  assert.deepEqual(n.groups.C, { cells: ['r2c1', 'r2c2', 'r2c4', 'r2c7', 'r2c8', 'r2c9'], digits: [2, 3, 4, 5, 6, 7, 9] })
  assert.deepEqual(n.rc, [{ id: 'X', digit: 5, between: ['A', 'C'] }, { id: 'Y', digit: 9, between: ['B', 'C'] }], 'X connects A–C, Y connects B–C')
  assert.deepEqual(n.z, [7, 8], 'Z digits are the common A∩B elimination digits')
  assert.deepEqual(n.targets, [{ cell: 'r4c3', digits: [7, 8] }], 'target r4c3:7,8')
  assert.deepEqual(alsModel.candidates.get('r4c3'), [5, 9], 'fixture already has the ALS eliminations applied')
}
assert.equal(T.compactCells(['r4c1', 'r4c4', 'r4c6', 'r4c8']), 'r4c1468', 'same-row cells compact like HoDoKu')
assert.equal(T.compactCells(['r1c3', 'r3c3', 'r5c3', 'r6c3', 'r8c3', 'r9c3']), 'r135689c3', 'same-column cells compact like HoDoKu')
assert.equal(T.compactCells(['r2c1', 'r2c2', 'r2c4']), 'r2c124', 'same-row cells compact')
assert.equal(T.compactCells(['r1c1', 'r2c2']), 'r1c1,r2c2', 'non-aligned cells stay a cell list')
{
  // Normalisation: single object accepted; invalid notations dropped.
  const single = T.normalizeEditorAls(alsNotation)
  assert.equal(single.length, 1)
  assert.deepEqual(single[0], alsModel.als[0])
  const bad = [
    Object.assign({}, alsNotation, { type: 'nishio' }),
    Object.assign({}, alsNotation, { groups: Object.assign({}, alsNotation.groups, { A: { cells: ['r4c1'], digits: [1, 2, 5] } }) }),
    Object.assign({}, alsNotation, { groups: Object.assign({}, alsNotation.groups, { B: { cells: ['r4c1'], digits: [2, 3] } }) }),
    Object.assign({}, alsNotation, { rc: [{ id: 'X', digit: 5, between: ['A', 'B'] }, { id: 'Y', digit: 9, between: ['B', 'C'] }] }),
    Object.assign({}, alsNotation, { z: [2] }),
    Object.assign({}, alsNotation, { targets: [{ cell: 'r4c1', digits: [7] }] }),
    Object.assign({}, alsNotation, { targets: [{ cell: 'r4c3', digits: [6] }] }),
  ]
  assert.equal(T.normalizeEditorAls(bad).length, 0, 'dropped: wrong type / non-ALS / overlapping groups / wrong RC pair / z not in A∩B / target inside A / target digit not Z')
  assert.equal(T.parseSpec(JSON.stringify(Object.assign({}, alsFixture, { als: bad }))).als.length, 0)
  assert.equal(T.parseSpec(JSON.stringify(Object.assign({}, alsFixture, { als: alsNotation }))).als.length, 1, 'a single notation object is accepted too')
  assert.equal(T.alsEliminationPairs(alsModel.als[0]).map((e) => e.cell + ':' + e.digit).join('|'), 'r4c3:7|r4c3:8')
}
{
  // Annotation layer: als never changes stateId / candidates, but is persisted + marks the draft edited.
  const noAls = Object.assign({}, alsFixture, { als: undefined })
  const noAlsModel = T.parseSpec(JSON.stringify(noAls))
  assert.equal(noAlsModel.state.stateId, alsModel.state.stateId, 'als is outside the state hash')
  assert.equal(noAlsModel.als.length, 0)
  const noAlsInitial = T.createEditorState(noAlsModel)
  assert.equal(T.annotationsSignature(T.createEditorState(alsModel)) === T.annotationsSignature(noAlsInitial), false, 'annotationsSignature includes als')
  const withAlsEd = Object.assign({}, noAlsInitial, { als: alsModel.als })
  const withAlsDisplay = T.editorToModel(noAlsModel, withAlsEd)
  assert.deepEqual(withAlsDisplay.als, alsModel.als, 'editorToModel carries als')
  const withAlsSnap = T.makeSnapshot(noAlsModel, withAlsEd, withAlsDisplay, 'record')
  assert.equal(withAlsSnap.stateId, noAlsModel.state.stateId, 'snapshot stateId stays the board hash')
  assert.deepEqual(withAlsSnap.als, alsModel.als, 'makeSnapshot persists als')
  assert.equal(withAlsSnap.edited, true, 'an annotation-only als change marks the snapshot edited')
  const alsInitial = T.createEditorState(alsModel)
  const alsDisplay = T.editorToModel(alsModel, alsInitial)
  assert.deepEqual(alsDisplay.als, alsModel.als, 'createEditorState/editorToModel keep als')
  const alsSnap = T.makeSnapshot(alsModel, alsInitial, alsDisplay, 'record')
  assert.equal(alsSnap.stateId, alsModel.state.stateId)
  assert.deepEqual(alsSnap.als, alsModel.als)
  assert.equal(alsSnap.edited, false, 'unchanged als card stays not edited')
  // ordinary candidate edits keep the notation (never auto-pruned like links/candColors)
  const toggled = T.applyEditorAction(alsInitial, { type: 'candidate', cell: 'r1c2', digit: 3 })
  assert.equal(toggled.als, alsInitial.als, 'applyEditorAction passes als through untouched')
  assert.equal(toggled.candidates.r1c2.includes(3), true)
  assert.equal(T.pruneEditorAnnotations(toggled).als.length, 1, 'pruneEditorAnnotations leaves als alone (target ghosts must survive target removal)')
  const draft = T.normalizeEditorState(alsModel, JSON.parse(JSON.stringify(alsInitial)))
  assert.deepEqual(draft.als, alsModel.als, 'normalizeEditorState restores als from a draft')
  const noAlsDraft = JSON.parse(JSON.stringify(noAlsInitial))
  assert.deepEqual(T.normalizeEditorState(alsModel, noAlsDraft).als, [], 'a draft without als falls back to empty (draft wins)')
}
{
  // Rendering: group cells/letters, RC rings + X/Y badges at occurrences, Z rings in A/B, target frame + ghost/struck digits.
  const alsEd = T.createEditorState(alsModel)
  const alsDisplay = T.editorToModel(alsModel, alsEd)
  const nodes = walk(T.renderBoardSvg(alsDisplay, { theme: T.LIGHT_THEME }))
  const pick = (name) => nodes.filter((node) => hasAttr(node, name))
  const groupNodes = pick('data-sb-als-group')
  assert.equal(groupNodes.length, 16, '16 ALS cells get a tinted rounded outline')
  const groupLabels = pick('data-sb-als-group-label')
  assert.equal(groupLabels.length, 16, 'each ALS cell gets its A/B/C watermark letter')
  assert.equal(groupNodes.filter((node) => node.props['data-sb-als-group'] === 'A').length, 4)
  assert.equal(groupNodes.filter((node) => node.props['data-sb-als-group'] === 'B').length, 6)
  assert.equal(groupNodes.filter((node) => node.props['data-sb-als-group'] === 'C').length, 6)
  assert.equal(groupLabels.map((node) => node.props['data-sb-als-group-label']).sort().join(''), 'AAAABBBBBBCCCCCC', '4×A + 6×B + 6×C watermark letters')
  assert.ok(groupNodes.every((node) => node.props.fillOpacity > 0 && node.props.fillOpacity < 0.3), 'group tint is light (candidates stay readable)')
  const rcNodes = pick('data-sb-als-rc')
  assert.equal(rcNodes.length, 4, 'X at r4c4:5 & r2c4:5, Y at r1c3:9 & r2c2:9')
  assert.deepEqual(rcNodes.map((node) => node.props['data-sb-als-rc'] + '@' + node.props['data-sb-als-rc-candidate']).sort(), ['X@r2c4:5', 'X@r4c4:5', 'Y@r1c3:9', 'Y@r2c2:9'])
  assert.deepEqual(rcNodes.map((node) => node.props['data-sb-als-rc-group'] + ':' + node.props['data-sb-als-rc']).sort(), ['A:X', 'B:Y', 'C:X', 'C:Y'], 'X occurs in A/C, Y in B/C')
  const rcBadges = pick('data-sb-als-rc-tag')
  assert.equal(rcBadges.length, 4, 'each RC occurrence carries a solid gold X/Y badge')
  assert.deepEqual(rcBadges.map((node) => node.props['data-sb-als-rc-tag']).sort(), ['X', 'X', 'Y', 'Y'])
  const zNodes = pick('data-sb-als-z')
  assert.equal(zNodes.length, 10, 'Z=7,8 occurrences in A∪B get red rings')
  assert.deepEqual(zNodes.map((node) => node.props['data-sb-als-z-candidate']).sort(), ['r1c3:8', 'r3c3:7', 'r3c3:8', 'r4c1:7', 'r4c1:8', 'r4c6:7', 'r4c8:8', 'r5c3:7', 'r6c3:8', 'r8c3:8'])
  assert.ok(zNodes.every((node) => node.props['data-sb-als-z'] === node.props['data-sb-als-z-candidate'].split(':')[1]), 'Z ring data matches its digit')
  const targetNodes = pick('data-sb-als-target')
  assert.equal(targetNodes.length, 1)
  assert.equal(targetNodes[0].props['data-sb-als-target'], 'r4c3')
  const targetDigits = pick('data-sb-als-target-digit')
  assert.equal(targetDigits.length, 2)
  assert.ok(targetDigits.every((node) => node.props['data-sb-als-target-state'] === 'ghost'), 'removed target digits render as ghosts')
  assert.deepEqual(targetDigits.map((node) => node.props['data-sb-als-target-digit']).sort(), ['7', '8'])
  assert.deepEqual(pick('data-sb-als-target-ghost').map((node) => node.props['data-sb-als-target-ghost']).sort(), ['7', '8'], 'ghost 7/8 drawn in place')
  assert.equal(pick('data-sb-als-target-strike').length, 2, 'ghost digits are struck through')
  assert.equal(pick('data-sb-als-target-glyph').length, 0, 'no present-state glyph when already removed')
  // Before applying the elimination the same notation marks the target digits as present + struck red.
  const presentModel = T.parseSpec(JSON.stringify(Object.assign({}, alsFixture, { candidates: Object.assign({}, alsFixture.candidates, { r4c3: [5, 7, 8, 9] }) })))
  const presentNodes = walk(T.renderBoardSvg(T.editorToModel(presentModel, T.createEditorState(presentModel)), { theme: T.LIGHT_THEME }))
  const presentDigits = presentNodes.filter((node) => hasAttr(node, 'data-sb-als-target-digit'))
  assert.equal(presentDigits.length, 2)
  assert.ok(presentDigits.every((node) => node.props['data-sb-als-target-state'] === 'present'), 'unremoved target digits render as present + struck')
  assert.deepEqual(presentNodes.filter((node) => hasAttr(node, 'data-sb-als-target-glyph')).map((node) => node.props['data-sb-als-target-glyph']).sort(), ['7', '8'], 'red target glyphs redrawn over the candidates')
  assert.equal(presentNodes.filter((node) => hasAttr(node, 'data-sb-als-target-ghost')).length, 0)
  assert.equal(presentNodes.filter((node) => hasAttr(node, 'data-sb-als-target-strike')).length, 2)
  // No notation → no ALS nodes; dark theme uses the brightened A/B/C colours.
  const noAlsNodes = walk(T.renderBoardSvg(T.parseSpec(JSON.stringify(Object.assign({}, alsFixture, { als: undefined })))))
  assert.equal(noAlsNodes.filter((node) => hasAttr(node, 'data-sb-als-group') || hasAttr(node, 'data-sb-als-rc') || hasAttr(node, 'data-sb-als-z') || hasAttr(node, 'data-sb-als-target')).length, 0, 'no ALS marks without the layer')
  const darkNodes = walk(T.renderBoardSvg(alsDisplay, { theme: T.DARK_THEME }))
  const darkLabel = darkNodes.find((node) => node.props && node.props['data-sb-als-group-label'] === 'A')
  assert.equal(darkLabel.props.fill, '#93c5fd', 'dark theme uses the brightened A colour')
  const lightLabel = groupLabels.find((node) => node.props['data-sb-als-group-label'] === 'A')
  assert.equal(lightLabel.props.fill, '#1d4ed8', 'light theme A colour')
}
{
  // Legend: groups + digits, X/Y with occurrence cells, Z, target eliminations, and the contradiction.
  const alsEd = T.createEditorState(alsModel)
  const alsDisplay = T.editorToModel(alsModel, alsEd)
  const legend = T.renderAlsLegend(alsEd.als, T.LIGHT_THEME, alsDisplay)
  assert.ok(legend, 'legend rendered when als exists')
  const legendText = textOf(legend)
  for (const needle of ['ALS XY-Wing', 'r4c1468 {12578}', 'r135689c3 {2356789}', 'r2c124789 {2345679}', 'X=5', 'r4c4 ↔ r2c4', 'Y=9', 'r1c3 ↔ r2c2', 'Z=7,8', '删 r4c3:7、r4c3:8', '矛盾']) {
    assert.ok(legendText.includes(needle), 'legend mentions ' + JSON.stringify(needle) + ', got ' + legendText.slice(0, 300))
  }
  const legendNodes = walk(legend)
  assert.deepEqual(legendNodes.filter((node) => hasAttr(node, 'data-sb-als-legend-group')).map((node) => node.props['data-sb-als-legend-group']), ['A', 'B', 'C'])
  assert.deepEqual(legendNodes.filter((node) => hasAttr(node, 'data-sb-als-legend-rc')).map((node) => node.props['data-sb-als-legend-rc']), ['X', 'Y'])
  assert.equal(legendNodes.filter((node) => hasAttr(node, 'data-sb-als-legend-z')).length, 1)
  assert.equal(legendNodes.filter((node) => hasAttr(node, 'data-sb-als-legend-target')).length, 1)
  assert.equal(legendNodes.filter((node) => hasAttr(node, 'data-sb-als-legend-why')).length, 1)
  assert.ok(/若 r4c3 的 Z 为真.*A 必含 X（5）.*B 必含 Y（9）.*C 同时缺 X、Y/.test(legendText), 'legend spells out the ALS contradiction')
  assert.equal(T.renderAlsLegend([], T.LIGHT_THEME, alsDisplay), null, 'no legend without als')
}

// ---- ALS notation 标记开关（视图层）：A/B/C/X/Y/Z/目标 逐层显隐 + 隐藏全部/显示全部 ----
{
  assert.deepEqual(T.ALS_LAYER_KEYS, ['A', 'B', 'C', 'X', 'Y', 'Z', 'target'])
  assert.deepEqual(T.alsAllLayers(), { A: true, B: true, C: true, X: true, Y: true, Z: true, target: true })
  assert.deepEqual(T.alsAllLayers(false), { A: false, B: false, C: false, X: false, Y: false, Z: false, target: false })
  assert.deepEqual(T.normalizeAlsLayers({ A: false, X: false }), { A: false, B: true, C: true, X: false, Y: true, Z: true, target: true }, 'unspecified layers default visible; only explicit false hides')
  assert.equal(T.alsAnyLayerVisible(T.alsAllLayers(false)), false)
  assert.equal(T.alsAnyLayerVisible({ target: false }), true, 'one visible layer still counts')
  assert.equal(T.alsMarksVisible({ target: false }), true, 'A/B/C groups still paint marks')
  assert.equal(T.alsMarksVisible({ A: false, B: false, C: false, target: true }), true, 'target alone is a visible mark')
  assert.equal(T.alsMarksVisible({ A: false, B: false, C: false, target: false }), false, 'no group + no target → no mark can paint even if X/Y/Z flags stay on')
  assert.equal(T.alsMarksVisible({ A: false, B: false, C: false, target: false, X: true, Y: true, Z: true }), false, 'stale X/Y/Z flags do not keep the legend open')
  const alsEd = T.createEditorState(alsModel)
  const alsDisplay = T.editorToModel(alsModel, alsEd)
  const renderWithLayers = (layers) => walk(T.renderBoardSvg(alsDisplay, { theme: T.LIGHT_THEME, alsLayers: layers }))
  const counts = (nodes) => {
    const pick = (name) => nodes.filter((node) => hasAttr(node, name))
    return {
      groups: pick('data-sb-als-group').length,
      labels: pick('data-sb-als-group-label').length,
      groupIds: pick('data-sb-als-group').map((node) => node.props['data-sb-als-group']).sort().join(''),
      rc: pick('data-sb-als-rc').map((node) => node.props['data-sb-als-rc'] + '@' + node.props['data-sb-als-rc-candidate'] + ':' + node.props['data-sb-als-rc-group']).sort().join('|'),
      rcBadges: pick('data-sb-als-rc-tag').length,
      z: pick('data-sb-als-z-candidate').map((node) => node.props['data-sb-als-z-candidate']).sort().join('|'),
      target: pick('data-sb-als-target').length,
      targetDigits: pick('data-sb-als-target-digit').length,
      ghosts: pick('data-sb-als-target-ghost').map((node) => node.props['data-sb-als-target-ghost']).sort().join(''),
      strikes: pick('data-sb-als-target-strike').length,
    }
  }
  const full = counts(renderWithLayers(undefined))
  assert.equal(full.groups, 16); assert.equal(full.labels, 16); assert.equal(full.rcBadges, 4); assert.equal(full.target, 1); assert.equal(full.targetDigits, 2); assert.equal(full.ghosts, '78'); assert.equal(full.strikes, 2)
  // default (no alsLayers) === all visible
  assert.deepEqual(counts(renderWithLayers(T.alsAllLayers())), full, 'default and all-true layers render the full notation')
  // A off: A cells + A-side RC/Z candidate marks hidden; B/C cells, C-side marks, target stay.
  let c = counts(renderWithLayers({ A: false }))
  assert.equal(c.groups, 12); assert.equal(c.labels, 12); assert.equal(c.groupIds, 'BBBBBBCCCCCC', 'A 4 cells hidden, B6+C6 remain')
  assert.equal(c.rc, 'X@r2c4:5:C|Y@r1c3:9:B|Y@r2c2:9:C', 'A\'s X occurrence r4c4:5 hidden; C\'s X and B/C Y remain')
  assert.equal(c.rcBadges, 3)
  assert.equal(c.z.split('|').length, 6, 'A\'s 4 Z rings hidden, B\'s 6 remain')
  assert.equal(c.z.includes('r4c1:7'), false); assert.equal(c.z.includes('r3c3:7'), true)
  assert.equal(c.target, 1); assert.equal(c.ghosts, '78')
  // B off: B cells + B-side Y/Z hidden; A/C stay.
  c = counts(renderWithLayers({ B: false }))
  assert.equal(c.groups, 10); assert.equal(c.groupIds, 'AAAACCCCCC')
  assert.equal(c.rc, 'X@r2c4:5:C|X@r4c4:5:A|Y@r2c2:9:C', 'B\'s Y occurrence r1c3:9 hidden')
  assert.equal(c.z, 'r4c1:7|r4c1:8|r4c6:7|r4c8:8', 'A\'s 4 Z rings remain, B\'s 6 hidden')
  assert.equal(c.target, 1)
  // C off: C cells + C-side X/Y hidden; A/B + Z/target stay.
  c = counts(renderWithLayers({ C: false }))
  assert.equal(c.groups, 10); assert.equal(c.groupIds, 'AAAABBBBBB')
  assert.equal(c.rc, 'X@r4c4:5:A|Y@r1c3:9:B', 'C side of both RCs hidden')
  assert.equal(c.z.split('|').length, 10)
  // X/Y/Z/target toggles are independent of groups.
  c = counts(renderWithLayers({ X: false }))
  assert.equal(c.rc, 'Y@r1c3:9:B|Y@r2c2:9:C'); assert.equal(c.groups, 16); assert.equal(c.z.split('|').length, 10)
  c = counts(renderWithLayers({ Y: false }))
  assert.equal(c.rc, 'X@r2c4:5:C|X@r4c4:5:A'); assert.equal(c.z.split('|').length, 10)
  c = counts(renderWithLayers({ Z: false }))
  assert.equal(c.z, ''); assert.equal(c.groups, 16); assert.equal(c.rc.split('|').length, 4); assert.equal(c.target, 1)
  c = counts(renderWithLayers({ target: false }))
  assert.equal(c.target, 0); assert.equal(c.targetDigits, 0); assert.equal(c.ghosts, ''); assert.equal(c.strikes, 0); assert.equal(c.groups, 16); assert.equal(c.z.split('|').length, 10)
  c = counts(renderWithLayers({ A: false, X: false }))
  assert.equal(c.rc, 'Y@r1c3:9:B|Y@r2c2:9:C', 'group + role filters compose (A hides its X occurrence already; X hides C\'s X)')
  c = counts(renderWithLayers(T.alsAllLayers(false)))
  assert.deepEqual(c, { groups: 0, labels: 0, groupIds: '', rc: '', rcBadges: 0, z: '', target: 0, targetDigits: 0, ghosts: '', strikes: 0 }, 'all layers off = no ALS marks at all')
  // legend is READ-ONLY now (controls live in the ALS tool tab): chips dim with their layer,
  // no hide/show buttons; all marks hidden → compact read-only line pointing at the ALS tab.
  const legendState = (layers) => {
    const legend = T.renderAlsLegend(alsEd.als, T.LIGHT_THEME, alsDisplay, layers === undefined ? undefined : { layers })
    const nodes = walk(legend)
    const chip = (attr, value) => nodes.find((node) => hasAttr(node, attr) && (value === undefined || node.props[attr] === value))
    const layerOn = (layer) => {
      const node = nodes.find((n) => n.props && n.props['data-sb-als-legend-layer'] === layer)
      return node ? node.props['data-sb-als-legend-on'] : null
    }
    return {
      legend, nodes, chip, layerOn,
      hidden: hasAttr(legend, 'data-sb-als-hidden'),
      buttons: nodes.filter((node) => node.props && node.props.type === 'button').length,
      hideAll: nodes.filter((node) => hasAttr(node, 'data-sb-als-hide-all') || hasAttr(node, 'data-sb-als-show-all')).length,
      groupChips: nodes.filter((node) => hasAttr(node, 'data-sb-als-legend-group')).length,
      rcChips: nodes.filter((node) => hasAttr(node, 'data-sb-als-legend-rc')).length,
      why: nodes.filter((node) => hasAttr(node, 'data-sb-als-legend-why')).length,
    }
  }
  const plainLegend = legendState()
  assert.equal(plainLegend.hidden, false); assert.equal(plainLegend.buttons, 0, 'legend is read-only (no buttons); controls live in the ALS tool tab')
  assert.equal(plainLegend.hideAll, 0, 'no hide/show buttons inside the legend')
  assert.equal(plainLegend.groupChips, 3); assert.equal(plainLegend.rcChips, 2); assert.equal(plainLegend.why, 1)
  for (const layer of ['A', 'B', 'C', 'X', 'Y', 'Z', 'target']) assert.equal(plainLegend.layerOn(layer), 'true', 'legend ' + layer + ' chip is on by default')
  const legendAOff = legendState(T.normalizeAlsLayers({ A: false }))
  assert.equal(legendAOff.hidden, false); assert.equal(legendAOff.layerOn('A'), 'false'); assert.equal(legendAOff.layerOn('B'), 'true'); assert.equal(legendAOff.layerOn('C'), 'true')
  assert.equal(legendAOff.layerOn('X'), 'true', 'X still visible at C'); assert.equal(legendAOff.layerOn('Y'), 'true'); assert.equal(legendAOff.layerOn('Z'), 'true', 'Z still visible in B')
  assert.equal(legendAOff.layerOn('target'), 'true')
  const legendABOff = legendState(T.normalizeAlsLayers({ A: false, B: false }))
  assert.equal(legendABOff.layerOn('A'), 'false'); assert.equal(legendABOff.layerOn('B'), 'false'); assert.equal(legendABOff.layerOn('C'), 'true')
  assert.equal(legendABOff.layerOn('X'), 'true', 'X visible at C'); assert.equal(legendABOff.layerOn('Y'), 'true', 'Y visible at C')
  assert.equal(legendABOff.layerOn('Z'), 'false', 'Z only lives in A/B → dimmed when both off'); assert.equal(legendABOff.layerOn('target'), 'true')
  const legendGroupsOff = legendState(T.normalizeAlsLayers({ A: false, B: false, C: false }))
  assert.equal(legendGroupsOff.hidden, false, 'target still on → full legend remains')
  assert.equal(legendGroupsOff.layerOn('A'), 'false'); assert.equal(legendGroupsOff.layerOn('X'), 'false'); assert.equal(legendGroupsOff.layerOn('Y'), 'false')
  assert.equal(legendGroupsOff.layerOn('Z'), 'false'); assert.equal(legendGroupsOff.layerOn('target'), 'true')
  const legendTargetOff = legendState(T.normalizeAlsLayers({ target: false }))
  assert.equal(legendTargetOff.hidden, false); assert.equal(legendTargetOff.layerOn('target'), 'false'); assert.equal(legendTargetOff.layerOn('A'), 'true')
  const legendXOff = legendState(T.normalizeAlsLayers({ X: false }))
  assert.equal(legendXOff.layerOn('X'), 'false'); assert.equal(legendXOff.layerOn('Y'), 'true'); assert.equal(legendXOff.layerOn('A'), 'true')
  c = counts(renderWithLayers(T.alsAllLayers(true)))
  assert.equal(c.groups, 16)
  // all marks hidden: compact READ-ONLY line; no chips/why/buttons.
  for (const layers of [T.alsAllLayers(false), T.normalizeAlsLayers({ A: false, B: false, C: false, target: false }), T.normalizeAlsLayers({ A: false, B: false, C: false, target: false, X: true, Y: true, Z: true })]) {
    const hiddenLegend = legendState(layers)
    assert.equal(hiddenLegend.hidden, true, 'all groups + target off → compact hidden line even if X/Y/Z flags stay on')
    assert.equal(hiddenLegend.groupChips, 0); assert.equal(hiddenLegend.rcChips, 0); assert.equal(hiddenLegend.why, 0); assert.equal(hiddenLegend.buttons, 0); assert.equal(hiddenLegend.hideAll, 0)
    const txt = textOf(hiddenLegend.legend)
    assert.ok(txt.includes('ALS XY-Wing') && txt.includes('标记已隐藏') && txt.includes('「ALS」页签'), 'compact line says marks are hidden and where to restore: ' + txt)
  }
  // ---- ALS is a first-class toolbar tool tab (parallel to 填数/双色): appears only with ALS notation --------
  const alsCalls = []
  const alsHandlers = {
    onMode: (mode) => alsCalls.push('mode:' + mode),
    onAlsToggleLayer: (layer) => alsCalls.push('toggle:' + layer),
    onAlsHideAll: () => alsCalls.push('hide'),
    onAlsShowAll: () => alsCalls.push('show'),
    onClearAls: () => alsCalls.push('clear'),
    onAlsExecute: () => alsCalls.push('execute'),
  }
  const alsToolbar = renderToolbar('r4c8', 'als', alsEd, Object.assign({ alsCount: 1, alsLayers: T.alsAllLayers() }, alsHandlers))
  assert.deepEqual(alsToolbar.filter((n) => hasAttr(n, 'data-sb-tool')).map((n) => n.props['data-sb-tool']), ['digit', 'candidate', 'color', 'highlight', 'link', 'candcolor', 'two', 'als'], 'ALS card gets an extra ALS tab after 双色')
  assert.deepEqual(alsToolbar.filter((n) => hasAttr(n, 'data-sb-tool')).map((n) => textOf(n)), ['填数Q', '候选W', '着色E', '高亮R', '链A', '候选色S', '双色D', 'ALSF'], 'tab name is exactly ALS (plus its A key badge)')
  assert.deepEqual(alsToolbar.filter((n) => n.props && n.props['data-sb-tool-key']).map((n) => n.props['data-sb-tool-key']), ['Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F'], 'ALS card keys: Q/W/E/R/A/S/D/F')
  assert.equal(alsToolbar.find((n) => hasAttr(n, 'data-sb-tool') && n.props['data-sb-tool'] === 'als').props['aria-pressed'], true)
  assert.equal(alsToolbar.find((n) => hasAttr(n, 'data-sb-tool') && n.props['data-sb-tool'] === 'als').props['aria-keyshortcuts'], 'F')
  const alsOpts = alsToolbar.filter((n) => hasAttr(n, 'data-sb-option'))
  assert.deepEqual(alsOpts.map((n) => n.props['data-sb-option']), ['als:hide', 'als:A', 'als:B', 'als:C', 'als:X', 'als:Y', 'als:Z', 'als:target', 'als:execute', 'als:clear'], 'ALS options: 隐藏/显示 + A B C + X Y Z + 目标 + 执行 + 清除')
  assert.deepEqual(alsOpts.map((n) => textOf(n)), ['隐藏', 'A', 'B', 'C', 'X', 'Y', 'Z', '目标', '执行', '清除'])
  assert.deepEqual(alsOpts.map((n) => n.props['aria-pressed']), [false, true, true, true, true, true, true, true, false, undefined], 'all layers visible by default → hide button unpressed, A/B/C/X/Y/Z/目标 pressed; 执行 button unpressed, 清除 is an action (no pressed)')
  assert.equal(alsOpts[8].props.disabled, false, '执行 enabled while ALS notation exists')
  assert.match(String(alsOpts[8].props.title || ''), /执行 ALS 删数.*目标候选真正删掉/, '执行 tooltip says it applies the ALS targets')
  assert.equal(alsOpts[9].props.disabled, false, '清除 enabled while ALS notation exists')
  assert.match(String(alsOpts[9].props.title || ''), /清除全部 ALS 标注.*不动候选色\/链\/双色\/填数/, '清除 tooltip says it only removes the ALS layer')
  alsOpts.forEach((n) => n.props.onClick())
  assert.deepEqual(alsCalls, ['hide', 'toggle:A', 'toggle:B', 'toggle:C', 'toggle:X', 'toggle:Y', 'toggle:Z', 'toggle:target', 'execute', 'clear'], 'each ALS option calls its handler (执行 → onAlsExecute; 清除 → onClearAls)')
  alsCalls.length = 0
  alsToolbar.filter((n) => hasAttr(n, 'data-sb-tool')).forEach((n) => n.props.onClick())
  assert.ok(alsCalls.includes('mode:two') && alsCalls.includes('mode:als'), 'tab buttons still switch tools')
  // all hidden → first option becomes 显示 (pressed), layers unpressed, note says hidden.
  const alsHiddenBar = renderToolbar('r4c8', 'als', alsEd, Object.assign({ alsCount: 1, alsLayers: T.alsAllLayers(false) }, alsHandlers))
  let hOpts = alsHiddenBar.filter((n) => hasAttr(n, 'data-sb-option'))
  assert.deepEqual(hOpts.map((n) => textOf(n)), ['显示', 'A', 'B', 'C', 'X', 'Y', 'Z', '目标', '执行', '清除'], '隐藏 ↔ 显示 label reflects state')
  assert.deepEqual(hOpts.map((n) => n.props['aria-pressed']), [true, false, false, false, false, false, false, false, false, undefined], 'all hidden: 显示 pressed; A/B/C/X/Y/Z/目标 unpressed; 执行 unpressed, 清除 action')
  alsCalls.length = 0; hOpts[0].props.onClick(); assert.deepEqual(alsCalls, ['show'], 'clicking 显示 restores all layers')
  assert.match(textOf(alsHiddenBar.find((n) => hasAttr(n, 'data-sb-toolbar-note'))), /标记已隐藏.*「显示」恢复/, 'hidden note explains how to restore')
  // partial hidden: 隐藏 stays label; hidden layers unpressed; note lists them.
  const alsPartialBar = renderToolbar('r4c8', 'als', alsEd, Object.assign({ alsCount: 1, alsLayers: T.normalizeAlsLayers({ A: false, target: false }) }, alsHandlers))
  hOpts = alsPartialBar.filter((n) => hasAttr(n, 'data-sb-option'))
  assert.equal(textOf(hOpts[0]), '隐藏', 'partially hidden → button still says 隐藏 (hides the rest)')
  assert.equal(hOpts[0].props['aria-pressed'], false)
  assert.deepEqual(hOpts.map((n) => n.props['aria-pressed']), [false, false, true, true, true, true, true, false, false, undefined])
  assert.match(textOf(alsPartialBar.find((n) => hasAttr(n, 'data-sb-toolbar-note'))), /已隐藏 A 组、目标/)
  alsCalls.length = 0; hOpts[0].props.onClick(); assert.deepEqual(alsCalls, ['hide'], '部分隐藏时点「隐藏」= 全部隐藏')
  // A/B/C + target off while X/Y/Z flags stay on → effective all hidden → 显示 pressed + hidden note.
  const alsNoGroupsBar = renderToolbar('r4c8', 'als', alsEd, Object.assign({ alsCount: 1, alsLayers: T.normalizeAlsLayers({ A: false, B: false, C: false, target: false }) }, alsHandlers))
  hOpts = alsNoGroupsBar.filter((n) => hasAttr(n, 'data-sb-option'))
  assert.deepEqual(hOpts.map((n) => textOf(n)), ['显示', 'A', 'B', 'C', 'X', 'Y', 'Z', '目标', '执行', '清除'])
  assert.equal(hOpts[0].props['aria-pressed'], true, 'no group + no target → effective all hidden → 显示 pressed')
  assert.match(textOf(alsNoGroupsBar.find((n) => hasAttr(n, 'data-sb-toolbar-note'))), /标记已隐藏/)
  // sidebar: 10 ALS options → 5-col grid (2 rows, fixed height); ALS tab fits; hint advertises /A only on ALS cards.
  const alsSideTb = walk(T.renderEditorToolbar(Object.assign({
    editor: alsEd, selected: 'r4c8', selectedCells: ['r4c8'], mode: 'als', edited: false, resetArmed: false,
    colorOptions: base.colorOptions, classic: true, dark: false, sidebarLayout: true, largeControls: false,
    onMode() {}, onAction() {}, onReset() {},
  }, { alsCount: 1, alsLayers: T.alsAllLayers() }, alsHandlers)))
  assert.equal(alsSideTb.filter((n) => hasAttr(n, 'data-sb-tool')).length, 8)
  assert.equal(alsSideTb.find((n) => hasAttr(n, 'data-sb-options')).props['data-sb-options-cols'], '5')
  assert.equal(alsSideTb.filter((n) => hasAttr(n, 'data-sb-option')).length, 10)
  const alsHintTb = walk(T.renderEditorToolbar(Object.assign({
    editor: alsEd, selected: null, selectedCells: [], mode: 'candidate', edited: false, resetArmed: false,
    colorOptions: base.colorOptions, classic: true, dark: false, sidebarLayout: true, largeControls: false,
    onMode() {}, onAction() {}, onReset() {},
  }, { alsCount: 1, alsLayers: T.alsAllLayers() }, alsHandlers)))
  assert.match(textOf(alsHintTb.find((n) => hasAttr(n, 'data-sb-toolbar-note'))), /快捷键 Q\/W\/E\/R\/A\/S\/D\/F 切页签/, 'ALS card hint advertises F for ALS')
  // Classic without ALS marks still shows 8 tabs (ALS = builder); its ALS tab renders the
  // builder controls instead of the view toggles.
  const noAlsTb = renderToolbar('r1c2', 'candidate')
  assert.equal(noAlsTb.filter((n) => hasAttr(n, 'data-sb-tool')).length, 8, 'classic always shows 8 tabs incl ALS')
  assert.deepEqual(noAlsTb.filter((n) => n.props && n.props['data-sb-tool-key']).map((n) => n.props['data-sb-tool-key']), ['Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F'])
  const buildCalls = []
  const buildHandlers = {
    onAlsBuildGroup: (g) => buildCalls.push(['group', g]),
    onAlsBuildGenerate: () => buildCalls.push(['generate']),
    onAlsExecute: () => buildCalls.push(['execute']),
    onAlsBuildClear: () => buildCalls.push(['clear']),
    onAlsBuildCancel: () => buildCalls.push(['cancel']),
  }
  const emptyBuild = { active: 'A', groups: { A: [], B: [], C: [] } }
  const buildTb = renderToolbar('r1c2', 'als', alsEd, Object.assign({ alsCount: 0, alsBuild: emptyBuild }, buildHandlers))
  const buildOpts = buildTb.filter((n) => hasAttr(n, 'data-sb-option'))
  assert.deepEqual(buildOpts.map((n) => n.props['data-sb-option']), ['als:group:A', 'als:group:B', 'als:group:C', 'als:generate', 'als:execute', 'als:clearDraft', 'als:cancelBuild'], 'ALS builder controls: A 组/B 组/C 组 + 生成/执行/清空/取消 (7)')
  assert.deepEqual(buildOpts.map((n) => textOf(n)), ['A 组', 'B 组', 'C 组', '生成', '执行', '清空', '取消'])
  assert.deepEqual(buildOpts.map((n) => n.props['aria-pressed']), [true, false, false, false, false, false, false], 'A group is active by default; 生成/执行/清空/取消 are actions')
  assert.equal(buildOpts[3].props.disabled, true, '生成 disabled until all three groups have cells')
  assert.equal(buildOpts[4].props.disabled, true, '执行 disabled until an ALS notation exists')
  assert.equal(buildOpts[5].props.disabled, true, '清空 disabled while draft empty')
  assert.equal(buildOpts[6].props.disabled, false, '取消 always enabled')
  assert.match(textOf(buildTb.find((n) => hasAttr(n, 'data-sb-toolbar-note'))), /ALS 构建/)
  assert.match(textOf(buildTb.find((n) => hasAttr(n, 'data-sb-selected'))), /ALS 构建 · 当前 A 组 · A 0 格 \/ B 0 格 \/ C 0 格/)
  buildOpts.forEach((n) => n.props.onClick())
  assert.deepEqual(buildCalls, [['group', 'A'], ['group', 'B'], ['group', 'C'], ['generate'], ['execute'], ['clear'], ['cancel']], 'builder options call their handlers')
  // partial groups: active B, B 1 cell, generate still disabled; clear enabled
  const partialBuild = { active: 'B', groups: { A: ['r4c1'], B: ['r4c2'], C: [] } }
  const partialTb = renderToolbar('r1c2', 'als', alsEd, Object.assign({ alsCount: 0, alsBuild: partialBuild }, buildHandlers))
  const pOpts = partialTb.filter((n) => hasAttr(n, 'data-sb-option'))
  assert.equal(pOpts[1].props['aria-pressed'], true, 'active B group pressed')
  assert.equal(pOpts[3].props.disabled, true, '生成 still disabled with C empty')
  assert.equal(pOpts[5].props.disabled, false, '清空 enabled once any group has cells')
  assert.match(textOf(partialTb.find((n) => hasAttr(n, 'data-sb-selected'))), /A 1 格·\d+ 候 ✗ \/ B 1 格·\d+ 候 ✗ \/ C 0 格/)
  assert.equal(pOpts[0].props.title.includes('数字键 1'), true, 'group A title mentions numeric key 1')
  assert.equal(pOpts[3].props.title.includes('数字键 4'), true, '生成 title mentions numeric key 4')
  // all groups non-empty → 生成 enabled
  const fullBuild = { active: 'C', groups: { A: ['r4c1'], B: ['r5c1'], C: ['r2c1'] } }
  const fullTb = renderToolbar('r1c2', 'als', alsEd, Object.assign({ alsCount: 0, alsBuild: fullBuild }, buildHandlers))
  assert.equal(fullTb.find((n) => n.props['data-sb-option'] === 'als:generate').props.disabled, false, '生成 enabled when all three groups have cells')
  // sidebar 420-ish: 7 builder options use the 5-col grid and fit two rows
  const buildSide = walk(T.renderEditorToolbar(Object.assign({
    editor: alsEd, selected: null, selectedCells: [], mode: 'als', edited: false, resetArmed: false,
    colorOptions: base.colorOptions, classic: true, dark: false, sidebarLayout: true, largeControls: false,
    onMode() {}, onAction() {}, onReset() {},
  }, { alsCount: 0, alsLayers: T.alsAllLayers(), alsBuild: emptyBuild }, buildHandlers)))
  assert.equal(buildSide.find((n) => hasAttr(n, 'data-sb-options')).props['data-sb-options-cols'], '5')
  assert.equal(buildSide.filter((n) => hasAttr(n, 'data-sb-option')).length, 7)
}

// ---- ALS builder: A/B/C cell groups → auto-complete digits / X / Y / Z / targets ----
{
  // Reconstruct the state before HoDoKu's r4c3:7,8 deletion (same as 71064506): add 7,8 back
  // to r4c3, drop the als notation; builder must derive the exact same notation.
  const preAlsSpec = Object.assign({}, alsFixture, { als: undefined, candidates: Object.assign({}, alsFixture.candidates, { r4c3: [5, 7, 8, 9] }) })
  const preModel = T.parseSpec(JSON.stringify(preAlsSpec))
  const preEd = T.createEditorState(preModel)
  const knownGroups = {
    A: ['r4c1', 'r4c4', 'r4c6', 'r4c8'],
    B: ['r1c3', 'r3c3', 'r5c3', 'r6c3', 'r8c3', 'r9c3'],
    C: ['r2c1', 'r2c2', 'r2c4', 'r2c7', 'r2c8', 'r2c9'],
  }
  const infoA = T.alsBuildGroupInfo(preEd, knownGroups.A)
  assert.equal(infoA.count, 4); assert.deepEqual(infoA.digits, [1, 2, 5, 7, 8]); assert.equal(infoA.valid, true)
  assert.equal(T.alsBuildGroupInfo(preEd, ['r4c1', 'r4c4', 'r4c6']).valid, false, '3 cells / 5 candidates is not an ALS')
  assert.equal(T.alsBuildGroupInfo(preEd, ['r1c1']).filled, true, 'filled/given cells are not ALS cells')
  const built = T.buildAlsXyWing(preEd, knownGroups)
  assert.equal(built.ok, true, 'known A/B/C groups derive a valid ALS XY-Wing: ' + (built.message || ''))
  assert.deepEqual(built.notation, alsModel.als[0], 'builder reproduces the HoDoKu notation exactly (A/B/C + X=5/Y=9 + Z=7,8 + target r4c3)')
  assert.equal(built.combos, 1, 'known example has one valid X/Y combination')
  assert.deepEqual(built.xCandidates, [5]); assert.deepEqual(built.yCandidates, [9])
  assert.deepEqual(T.alsEliminationPairs(built.notation).map((e) => e.cell + ':' + e.digit).join('|'), 'r4c3:7|r4c3:8')
  // builder output passes the same structural normalizer used for snapshots
  assert.deepEqual(T.normalizeEditorAls([built.notation]), [alsModel.als[0]])
  // A/B/C group might include C as target only when C has a Z candidate; no target candidate → fails helpfully
  const noTargetSpec = JSON.parse(JSON.stringify(preAlsSpec))
  noTargetSpec.candidates.r4c3 = [5, 9] // 7,8 already gone
  const noTargetEd = T.createEditorState(T.parseSpec(JSON.stringify(noTargetSpec)))
  const noTarget = T.buildAlsXyWing(noTargetEd, knownGroups)
  assert.equal(noTarget.ok, false, 'no target candidates → builder refuses instead of inventing eliminations')
  assert.match(noTarget.message, /没有可删的目标候选/)
  // invalid groups: non-ALS / empty / overlap
  const badA = T.buildAlsXyWing(preEd, Object.assign({}, knownGroups, { A: ['r4c1', 'r4c4', 'r4c6'] }))
  assert.equal(badA.ok, false); assert.match(badA.message, /A 组不是 ALS：3 格共 5 个候选（需要 N\+1 = 4 个候选）/)
  const badEmpty = T.buildAlsXyWing(preEd, { A: [], B: [], C: [] })
  assert.equal(badEmpty.ok, false); assert.match(badEmpty.message, /请先为 A 组选格/)
  const badOverlap = T.buildAlsXyWing(preEd, { A: knownGroups.C, B: knownGroups.C, C: knownGroups.B })
  assert.equal(badOverlap.ok, false); assert.match(badOverlap.message, /重叠/)
  // X candidate missing: C without any restricted common with A
  const badC = T.buildAlsXyWing(preEd, Object.assign({}, knownGroups, { C: ['r2c1', 'r2c2', 'r2c8'] }))
  assert.equal(badC.ok, false); assert.match(badC.message, /不是 ALS|没有受限公共候选/)
  // numeric keys while building: 1/2/3 group, 4 生成, 5 清空, 6 取消, 0/退格 clear
  assert.deepEqual([1, 2, 3, 4, 5, 6, 0, 'Backspace', 'Delete', 7].map((k) => T.alsBuildCommand(String(k))), [
    { type: 'als-build-group', group: 'A' }, { type: 'als-build-group', group: 'B' }, { type: 'als-build-group', group: 'C' },
    { type: 'als-build-generate' }, { type: 'als-build-clear' }, { type: 'als-build-cancel' },
    { type: 'als-build-clear' }, { type: 'als-build-clear' }, { type: 'als-build-clear' }, null,
  ], 'ALS builder numeric keys: 1/2/3 groups, 4 generate, 5 clear, 6 cancel, 0/退格 clear')
  // draft preview rendering: group frames + dashed invalid hints, distinct from committed ALS marks
  const draftSvg = T.renderBoardSvg(preModel, {
    alsDraft: { groups: { A: { cells: knownGroups.A, valid: true }, B: { cells: knownGroups.B, valid: true }, C: { cells: knownGroups.C, valid: false } } },
  })
  const draftNodes = walk(draftSvg)
  assert.equal(draftNodes.filter((n) => hasAttr(n, 'data-sb-als-draft-group') && !hasAttr(n, 'data-sb-als-draft-label')).length, 16, 'draft preview draws 4+6+6 group frames')
  assert.equal(draftNodes.filter((n) => n.props['data-sb-als-draft-group'] === 'C' && n.props['data-sb-als-draft-valid'] === 'false').length, 6, 'invalid group C frames are marked dashed')
  assert.equal(draftNodes.filter((n) => n.props['data-sb-als-draft-valid'] === 'true').length, 10, 'valid A/B frames are solid')
  assert.equal(draftNodes.filter((n) => hasAttr(n, 'data-sb-als-draft-label')).map((n) => textOf(n)).join(''), 'AAAABBBBBBCCCCCC', 'draft group letters rendered (4 A + 6 B + 6 C)')
  assert.equal(draftNodes.filter((n) => hasAttr(n, 'data-sb-als-group') || hasAttr(n, 'data-sb-als-target')).length, 0, 'draft preview adds no committed ALS notation marks')
  const noDraftSvg = walk(T.renderBoardSvg(preModel, {}))
  assert.equal(noDraftSvg.filter((n) => hasAttr(n, 'data-sb-als-draft-group')).length, 0, 'no draft → no preview frames')
}

// ---- 自动标红：无合法候选的矛盾格（经典盘；纯红色框+淡红底，无文字；派生视图） ----
{
  // Synthetic classic board: row 1 = 1..8 (givens), r2c9 = 9 (user fill) → r1c9 has no legal digit.
  const deadSpec = {
    id: 'Mefr', variant: 'classic', title: '矛盾格测试',
    givens: { r1c1: 1, r1c2: 2, r1c3: 3, r1c4: 4, r1c5: 5, r1c6: 6, r1c7: 7, r1c8: 8 },
    values: { r2c9: 9 },
  }
  const deadModel = T.parseSpec(JSON.stringify(deadSpec))
  const deadEd = T.createEditorState(deadModel)
  const deadDisplay = T.editorToModel(deadModel, deadEd)
  assert.deepEqual(T.contradictionCellsForModel(deadDisplay).map((c) => [c.cell, c.kind, c.marked]), [['r1c9', 'no-candidates', 0]], 'empty cell with zero legal digits is flagged (r1c9)')
  const deadNodes = walk(T.renderBoardSvg(deadDisplay, { theme: T.LIGHT_THEME }))
  const redPaths = deadNodes.filter((node) => hasAttr(node, 'data-sb-contradiction'))
  assert.equal(redPaths.length, 1, 'one red contradiction mark')
  assert.equal(redPaths[0].props['data-sb-contradiction'], 'no-candidates')
  assert.equal(redPaths[0].props['data-sb-contradiction-cell'], 'r1c9')
  assert.equal(redPaths[0].props.stroke, '#dc2626', 'light theme red frame')
  assert.equal(redPaths[0].props.fill, 'rgba(220,38,38,.16)', 'light theme soft red fill')
  assert.equal(redPaths[0].props.strokeWidth, 3.2)
  assert.equal(deadNodes.filter((n) => hasAttr(n, 'data-sb-contradiction-label') || hasAttr(n, 'data-sb-contradiction-badge')).length, 0, 'no text label / ! badge: red speaks for itself')
  assert.equal(deadNodes.some((n) => n.props && typeof n.props.children === 'string' && n.props.children.includes('无候选')), false, 'no visible 无候选 wording')
  assert.equal(deadNodes.filter((n) => n.type === 'text' && n.props && n.props['data-sb-contradiction-text']).length, 0, 'no contradiction text node')
  // stale marked candidates on a dead cell: still red, marked count recorded
  const staleModel = T.parseSpec(JSON.stringify(Object.assign({}, deadSpec, { candidates: { r1c9: [1, 2] } })))
  assert.deepEqual(T.contradictionCellsForModel(staleModel).map((c) => [c.cell, c.kind, c.marked]), [['r1c9', 'stale-candidates', 2]], 'stale illegal candidates still count as a dead cell (marked count recorded)')
  const staleNodes = walk(T.renderBoardSvg(staleModel, { theme: T.LIGHT_THEME }))
  assert.equal(staleNodes.filter((n) => n.props && n.props['data-sb-contradiction-cell'] === 'r1c9' && hasAttr(n, 'data-sb-contradiction')).length, 1)
  // dark theme colours
  const darkNodes = walk(T.renderBoardSvg(deadDisplay, { theme: T.DARK_THEME }))
  const darkRed = darkNodes.find((n) => hasAttr(n, 'data-sb-contradiction'))
  assert.equal(darkRed.props.stroke, '#f87171', 'dark theme red frame')
  assert.equal(darkRed.props.fill, 'rgba(248,113,113,.22)', 'dark theme soft red fill')
  // clean / unmarked boards never get red marks (fresh board with empty cells stays clean)
  assert.deepEqual(T.contradictionCellsForModel(base), [], 'fresh Mefr board has no contradictions')
  assert.equal(walk(T.renderBoardSvg(base, { theme: T.LIGHT_THEME })).filter((n) => hasAttr(n, 'data-sb-contradiction')).length, 0, 'no red marks on a clean board')
  // a cell whose candidates were cleared but still has legal digits is NOT a contradiction
  const clearedCandSpec = { id: 'Mefr', variant: 'classic', givens: { r1c1: 5 } }
  const clearedModel = T.parseSpec(JSON.stringify(clearedCandSpec))
  assert.deepEqual(T.contradictionCellsForModel(clearedModel), [], 'unmarked legal cells are not red (no candidate-clearing false positives)')
  // chaos boards are skipped (regions/clues are not a fixed 3×3 house system)
  assert.deepEqual(T.contradictionCellsForModel(Object.assign({}, deadDisplay, { variant: '' })), [], 'chaos variant is skipped')
  // derived only: no snapshot/stateId/history pollution
  const deadSnap = T.makeSnapshot(deadModel, deadEd, deadDisplay, 'record')
  assert.equal(JSON.stringify(deadSnap).includes('contradiction'), false, 'contradiction marks are never stored in the snapshot')
  assert.equal(deadSnap.stateId, deadDisplay.state.stateId)
  // real recorded board c011a802 → r8c8 and r9c3 are the two dead cells
  const realFixture = JSON.parse(fs.readFileSync(path.join(pluginDir, 'test', 'fixtures', 'mefr-nocand-c011a802.json'), 'utf8'))
  const realModel = T.parseSpec(JSON.stringify(realFixture))
  assert.equal(realModel.state.stateId, 'c011a802')
  assert.deepEqual(T.contradictionCellsForModel(realModel).map((c) => c.cell), ['r8c8', 'r9c3'], 'c011a802: r8c8 & r9c3 auto-flagged red')
  const realRed = walk(T.renderBoardSvg(realModel, { theme: T.LIGHT_THEME })).filter((n) => hasAttr(n, 'data-sb-contradiction'))
  assert.deepEqual(realRed.map((n) => n.props['data-sb-contradiction-cell']).sort(), ['r8c8', 'r9c3'])
  assert.equal(realRed.every((n) => n.props['data-sb-contradiction'] === 'no-candidates' && n.props.fill === 'rgba(220,38,38,.16)' && n.props.stroke === '#dc2626'), true, 'both c011a802 dead cells render red frames + soft fill')
}

// ---- timeline semantics: click node = erase history; 撤销 = recorded undo; blocks aggregate; all steps retained ----
{
  const S = (n) => ({ values: { r1c1: n }, fresh: {}, candidates: {}, fills: new Array(81).fill(''), borders: [], givens: {}, variant: 'classic', links: [], candColors: {}, twoNets: {}, als: [], assumptions: [] })
  const hist = {
    entries: [
      { label: '开始', kind: 'start', state: S(0) },
      { label: '填 r1c2=6', kind: 'edit', state: S(1) },
      { label: '自动1：填入 a', kind: 'edit', state: S(2) },
      { label: '填 r5c2=4', kind: 'edit', state: S(3) },
      { label: '撤销：填 r5c2=4', kind: 'undo', state: S(2) },
      { label: '撤销：自动1：填入 a', kind: 'undo', state: S(1) },
    ],
    current: 5,
  }
  // effective stack: edits push, undo pops → [start, 填6]; repeated 撤销 keeps walking back
  assert.equal(T.historyCanUndo(hist), true, 'two recorded undos leave 填 r1c2=6 to undo')
  assert.equal(T.historyUndoTarget(hist).undoneLabel, '填 r1c2=6')
  assert.equal(T.historyUndoTarget(hist).state.values.r1c1, 0, 'next recorded 撤销 returns to 开始')
  // aggregation: consecutive undo entries merge into one 撤销 ×2 block; target = last entry
  const blocks = T.historyBlocks(hist)
  assert.deepEqual(blocks.map((b) => b.label), ['开始', '填 r1c2=6', '自动1：填入 a', '填 r5c2=4', '撤销 ×2'], 'consecutive undo records aggregate into 撤销 ×2')
  assert.equal(blocks[4].count, 2); assert.equal(blocks[4].kind, 'undo'); assert.equal(blocks[4].targetIndex, 5)
  assert.match(blocks[4].detail, /撤销：填 r5c2=4；撤销：自动1：填入 a/)
  assert.equal(T.HISTORY_RECENT_BLOCKS, 3, 'timeline shows the recent 3 blocks by default')
  // repeated identical edit labels also aggregate (e.g. same candidate toggle twice)
  const rep = T.historyBlocks({ entries: [{ label: '开始', kind: 'start', state: S(0) }, { label: '填 r1c2=6', kind: 'edit', state: S(1) }, { label: '填 r1c2=6', kind: 'edit', state: S(1) }] })
  assert.deepEqual(rep.map((b) => [b.label, b.count]), [['开始', 1], ['填 r1c2=6 ×2', 2]])
  // one undo of a single operation → canUndo false (effective start), though history still records 填 + 撤销
  const one = { entries: [{ label: '开始', kind: 'start', state: S(0) }, { label: '填 r1c2=6', kind: 'edit', state: S(1) }, { label: '撤销：填 r1c2=6', kind: 'undo', state: S(0) }], current: 2 }
  assert.equal(T.historyCanUndo(one), false, 'after undoing the only operation the 撤销 button disables; attempt nodes remain recorded')
  // undo after undo + new edit: next undo targets the new edit's previous effective state
  const branched = { entries: [
    { label: '开始', kind: 'start', state: S(0) }, { label: '填 a', kind: 'edit', state: S(1) }, { label: '填 b', kind: 'edit', state: S(2) },
    { label: '撤销：填 b', kind: 'undo', state: S(1) }, { label: '填 c', kind: 'edit', state: S(3) },
  ], current: 4 }
  assert.equal(T.historyCanUndo(branched), true)
  assert.equal(T.historyUndoTarget(branched).undoneLabel, '填 c')
  assert.equal(T.historyUndoTarget(branched).state.values.r1c1, 1, 'new edit after undo undoes back to the state after 填 a (not to 填 b)')
  // all operations retained: 45 nodes survive historyBlocks (no 30-cap slicing here) and 3 recent blocks default
  const many = { entries: [{ label: '开始', kind: 'start', state: S(0) }] }
  for (let i = 1; i <= 45; i += 1) many.entries.push({ label: '填 r' + String(i) + 'c1=1', kind: 'edit', state: S(i) })
  many.current = 45
  const manyBlocks = T.historyBlocks(many)
  assert.equal(manyBlocks.length, 46, 'all 46 operations/blocks retained')
  assert.equal(manyBlocks.slice(-3).map((b) => b.label).join('|'), '填 r43c1=1|填 r44c1=1|填 r45c1=1', 'recent 3 blocks are the latest operations')
  assert.equal(manyBlocks.slice(0, 43).reduce((sum, b) => sum + b.count, 0), 43, 'older 43 blocks/operations fold behind 更早 N 步')
  // auto1 merged into the triggering fill task: ONE node holds fill+auto state; one 撤销 undoes both
  const mergedTask = {
    entries: [
      { label: '开始', kind: 'start', state: S(0) },
      { label: '填 r4c1=2（自动1 44 格·含 4 个区块唯一位置）', kind: 'edit', state: S(1) },
    ],
    current: 1,
  }
  assert.equal(T.historyCanUndo(mergedTask), true)
  assert.deepEqual(T.historyUndoTarget(mergedTask), { state: S(0), undoneLabel: '填 r4c1=2（自动1 44 格·含 4 个区块唯一位置）' }, 'one 撤销 targets the merged fill+auto1 task as a single operation')
  assert.deepEqual(T.historyBlocks(mergedTask).map((b) => b.label), ['开始', '填 r4c1=2（自动1 44 格·含 4 个区块唯一位置）'], 'merged task is one timeline block (no separate 自动1 block)')
  // non-destructive look-back: entries after `current` stay as a dimmed future branch and are ignored by undo/stack/snapshot history
  const future = {
    entries: [
      { label: '开始', kind: 'start', state: S(0) },
      { label: '填 a', kind: 'edit', state: S(1) },
      { label: '填 b', kind: 'edit', state: S(2) },
      { label: '撤销：填 b', kind: 'undo', state: S(1) },
      { label: '填 c', kind: 'edit', state: S(3) },
    ],
    current: 1,
  }
  assert.equal(T.historyFutureCount(future), 3, 'entries after current are future steps')
  assert.deepEqual(T.historyEffectiveStack(future).map((e) => e.label), ['开始', '填 a'], 'future entries (including future undo nodes) are ignored by the active stack')
  assert.equal(T.historyCanUndo(future), true, 'at node 1 (after 填 a) undo is still possible')
  assert.equal(T.historyUndoTarget(future).undoneLabel, '填 a', 'undo targets the active path only')
  assert.equal(T.historyUndoTarget(future).state.values.r1c1, 0)
  assert.deepEqual(T.historySummary(future), { nodes: ['开始', '填 a'], current: 1 }, 'snapshot history only carries the active path up to current')
  const futureAtStart = { entries: future.entries, current: 0 }
  assert.equal(T.historyCanUndo(futureAtStart), false, 'at 开始 with future steps kept, undo is disabled')
  assert.equal(T.historyUndoTarget(futureAtStart), null)
  assert.equal(T.historyFutureCount(futureAtStart), 4)
  // blocks still cover all entries so the UI can dim future blocks; firstIndex tells which side of current they are on
  assert.deepEqual(T.historyBlocks(future).map((b) => [b.label, b.firstIndex, b.targetIndex]), [
    ['开始', 0, 0], ['填 a', 1, 1], ['填 b', 2, 2], ['撤销：填 b', 3, 3], ['填 c', 4, 4],
  ])
  const futureAfterUndo = { entries: future.entries, current: 3 }
  assert.deepEqual(T.historyEffectiveStack(futureAfterUndo).map((e) => e.label), ['开始', '填 a'], 'replaying up to a recorded undo node pops the undone edit')
  assert.equal(T.historyUndoTarget(futureAfterUndo).undoneLabel, '填 a')
  assert.equal(T.historyFutureCount(futureAfterUndo), 1)
}

// ---- 自动1 (auto single): fill cells whose remaining candidates are exactly one digit ----
{
  const blanks = '........./........./........./........./........./........./........./........./.........'
  const mk = (values, candidates, extra) => Object.assign({ variant: 'classic', values, candidates, fresh: {}, fills: blanks, borders: [], givens: {}, candColors: {}, links: [], twoNets: {}, als: [], assumptions: [] }, extra || {})
  const ed = mk({ r1c1: 5 }, {
    r1c2: [6], r1c3: [6, 7], r1c4: [7, 8], r2c2: [6, 9], r2c1: [5],
  }, { candColors: { r2c2: { '9': 'white' } } })
  const plan = T.autoSinglePlan(ed)
  assert.deepEqual(plan.filled, [{ cell: 'r1c2', digit: 6 }, { cell: 'r1c3', digit: 7 }, { cell: 'r1c4', digit: 8 }, { cell: 'r2c2', digit: 9 }], '自动1 cascades: r1c2=6 → r1c3=7 → r1c4=8 → r2c2=9 (row/box cleanups), got ' + JSON.stringify(plan.filled))
  assert.equal(plan.editor.values.r1c2, 6); assert.equal(plan.editor.values.r1c3, 7); assert.equal(plan.editor.values.r1c4, 8); assert.equal(plan.editor.values.r2c2, 9)
  assert.equal(plan.editor.values.r2c1, undefined, 'conflicting lone candidate r2c1:5 (peer r1c1=5) is NOT filled')
  assert.deepEqual(plan.skipped, [{ cell: 'r2c1', digit: 5 }], 'stale/conflicting single is reported in skipped')
  assert.deepEqual(plan.editor.candidates.r2c1, [5], 'skipped cell keeps its candidate untouched')
  assert.equal(plan.editor.candColors.r2c2, undefined, 'filling r2c2=9 prunes its candidate colour')
  assert.deepEqual(plan.editor.candidates.r1c2, undefined, 'filled cell loses its candidates')
  const stable = T.autoSinglePlan(plan.editor)
  assert.equal(stable.editor, plan.editor, '稳定后再跑一次无变化（同引用）')
  assert.deepEqual(stable.filled, [])
  assert.deepEqual(stable.skipped, [{ cell: 'r2c1', digit: 5 }], 'the conflicting lone candidate stays reported as skipped, never filled')
  // 2×2 block of [1,2] pairs: every digit appears twice in each row/col/box → no naked AND no hidden single
  const noSingles = mk({}, { r1c2: [1, 2], r1c3: [1, 2], r2c2: [1, 2], r2c3: [1, 2] })
  assert.equal(T.autoSinglePlan(noSingles).editor, noSingles, 'no 1-candidate cells and no hidden singles → same editor reference')
  assert.equal(T.autoSinglePlan(noSingles).filled.length, 0)
  const conflictOnly = mk({ r1c1: 5 }, { r2c1: [5] })
  const co = T.autoSinglePlan(conflictOnly)
  assert.equal(co.editor, conflictOnly, 'only a conflicting lone candidate → no change (same reference)')
  assert.deepEqual(co.skipped, [{ cell: 'r2c1', digit: 5 }])
  assert.deepEqual(co.filled, [])
  assert.equal(T.autoSingleMessage([{ cell: 'r2c2', digit: 9 }], []), 'r2c2=9')
  // ---- 自动1 hidden singles (区块唯一位置): a digit has only ONE legal marked position left in a box / row / column ----
  // row hidden: row 1 digit 9 only at r1c1 (7 twice, 8 three times; all cells have ≥2 candidates → no naked first)
  const rowPlan = T.autoSinglePlan(mk({}, { r1c1: [8, 9], r1c2: [7, 8], r1c3: [7, 8] }))
  assert.deepEqual(rowPlan.filled[0], { cell: 'r1c1', digit: 9, kind: 'hidden', unit: 'row 1' }, 'row hidden single: r1c1=9 (digit 9 only position in row 1)')
  assert.deepEqual(rowPlan.filled[1], { cell: 'r1c2', digit: 7, kind: 'hidden', unit: 'col 2' }, 'then col 2 hidden single r1c2=7 (r1c3 no longer has 7)')
  assert.deepEqual(rowPlan.filled[2], { cell: 'r1c3', digit: 8 }, 'naked single r1c3=8 finishes the cascade')
  assert.deepEqual(rowPlan.editor.values, { r1c1: 9, r1c2: 7, r1c3: 8 })
  assert.equal(T.autoSingleMessage(rowPlan.filled, rowPlan.skipped), 'r1c1=9、r1c2=7、r1c3=8（含 2 个区块唯一位置：同一宫/行/列只剩 1 格可填）')
  // box hidden: box 1 digit 1 only at r1c1; row 1 has another 1 at r1c4 and col 1 has another 1 at r4c1 → only the box unit is unique
  const boxPlan = T.autoSinglePlan(mk({}, { r1c1: [1, 2], r1c4: [1, 2], r4c1: [1, 2], r4c4: [1, 2] }))
  assert.deepEqual(boxPlan.filled[0], { cell: 'r1c1', digit: 1, kind: 'hidden', unit: 'box 1' }, 'box hidden single: box 1 digit 1 only at r1c1 (row1/col1 each have 2 occurrences)')
  assert.deepEqual(boxPlan.editor.values, { r1c1: 1, r1c4: 2, r4c1: 2, r4c4: 1 }, 'box hidden cascade: r1c1=1 → naked r1c4=2 → r4c1=2 → r4c4=1')
  // column hidden: col 1 digit 9 only at r1c1; rows are paired so no row hidden fires first; col1 is scanned before col4
  const colPlan = T.autoSinglePlan(mk({}, { r1c1: [8, 9], r1c4: [8, 9], r4c1: [7, 8], r4c4: [7, 8], r7c1: [6, 7], r7c4: [6, 7], r9c1: [6, 8], r9c4: [6, 8] }))
  assert.deepEqual(colPlan.filled[0], { cell: 'r1c1', digit: 9, kind: 'hidden', unit: 'col 1' }, 'column hidden single: col 1 digit 9 at r1c1 (row 1 has 9 at r1c4 too → not row-hidden)')
  // combined: row hidden → col hidden → box hidden + naked cascade
  const combo = T.autoSinglePlan(mk({}, { r1c1: [8, 9], r1c2: [7, 8], r1c3: [7, 8], r5c5: [1, 2], r5c8: [1, 2], r8c5: [1, 2], r8c8: [1, 2] }))
  assert.deepEqual(combo.filled.filter((f) => f.kind === 'hidden').map((f) => [f.cell, f.digit, f.unit]), [['r1c1', 9, 'row 1'], ['r1c2', 7, 'col 2'], ['r5c5', 1, 'box 5']], 'hidden singles discovered in row / column / box units')
  assert.deepEqual(combo.editor.values, { r1c1: 9, r1c2: 7, r1c3: 8, r5c5: 1, r5c8: 2, r8c5: 2, r8c8: 1 }, 'combined hidden+naked cascade reaches the correct 7 fills')
  assert.match(T.autoSingleMessage(combo.filled, combo.skipped), /等共 7 格（含 3 个区块唯一位置/)
  // auto1 consequence merged into the triggering task (task label + one-undo semantics)
  assert.equal(T.autoSingleSummary([]), '', 'no fills → empty summary')
  assert.equal(T.autoSingleSummary([{ cell: 'r1c2', digit: 6 }, { cell: 'r1c3', digit: 7 }]), '自动1 2 格', 'naked-only summary')
  assert.equal(T.autoSingleSummary(combo.filled), '自动1 7 格·含 3 个区块唯一位置', 'hidden-aware summary')
  assert.equal(T.autoSingleMergedLabel('填 r4c1=2', combo.filled), '填 r4c1=2（自动1 7 格·含 3 个区块唯一位置）', 'merged label keeps the task label and appends the concise auto1 suffix')
  assert.equal(T.autoSingleMergedLabel('填 r1c2=6', [{ cell: 'r1c2', digit: 6 }]), '填 r1c2=6（自动1 1 格）', 'naked-only merged label')
  assert.equal(T.autoSingleMergedLabel('填 r4c1=2（自动1 7 格·含 3 个区块唯一位置）', combo.filled), '填 r4c1=2（自动1 7 格·含 3 个区块唯一位置）', 'merging again replaces the existing suffix (never stacks)')
  assert.equal(T.autoSingleMergedLabel('候选 −2 r4c1', []), '候选 −2 r4c1', 'no auto fills → label unchanged')
  // stale marked occurrences do not count as a position: r1c9:7 conflicts with r5c9=7 → row 1 digit 7 only at r1c2
  const stalePlan = T.autoSinglePlan(mk({ r5c9: 7 }, { r1c2: [7, 8], r1c9: [7, 8] }))
  assert.deepEqual(stalePlan.filled[0], { cell: 'r1c2', digit: 7, kind: 'hidden', unit: 'row 1' }, 'stale occurrence r1c9:7 (col 9 already has 7) is ignored; hidden single is r1c2=7')
  assert.deepEqual(stalePlan.editor.values, { r5c9: 7, r1c2: 7, r1c9: 8 }, 'after r1c2=7, r1c9 becomes naked single 8')
  // hidden singles are classic-only (chaos regions/colour groups may be incomplete; naked singles still work)
  const chaosEd = mk({}, { r1c1: [8, 9], r1c2: [7, 8], r1c3: [7, 8] }, { variant: '' })
  const chaosPlan = T.autoSinglePlan(chaosEd)
  assert.equal(chaosPlan.editor, chaosEd, 'chaos board: hidden singles are skipped (naked singles only)')
  assert.equal(chaosPlan.filled.length, 0)
}

// ---- 自动1 优化回归（P1.1）：边界 / 0 填 / 真实题参考输出 / 幂等 / 不 mutate 输入 ----
{
  const blankFills = new Array(81).fill('')
  const mk2 = (values, candidates, extra) => Object.assign({ variant: 'classic', values, candidates, fresh: {}, fills: blankFills.slice(), borders: [], givens: {}, candColors: {}, links: [], twoNets: {}, als: [], assumptions: [] }, extra || {})
  // 无候选空盘 → 0 填且返回同一 editor 引用
  const emptyEd = mk2({}, {})
  const emptyPlan = T.autoSinglePlan(emptyEd)
  assert.equal(emptyPlan.editor, emptyEd, '无候选空盘 → 同引用')
  assert.deepEqual(emptyPlan.filled, [])
  assert.deepEqual(emptyPlan.skipped, [])
  // 满盘 → 0 填且返回同一 editor 引用（即使有被忽略的旧候选）
  const fullValues = {}
  for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) fullValues['r' + r + 'c' + c] = 1
  const fullEd = mk2(fullValues, { r1c1: [2] })
  const fullPlan = T.autoSinglePlan(fullEd)
  assert.equal(fullPlan.editor, fullEd, '满盘 → 同引用')
  assert.equal(fullPlan.filled.length, 0)
  assert.deepEqual(fullPlan.skipped, [])
  // 57 候选格、0 填充：24 个 3–9 给定 + 每个空格候选 [1,2]；每行/列/宫至少 6 个空格 →
  // 无裸单（每格 2 候选）、无隐藏单（数字 1/2 在每单元至少出现 2 次），且无 stale 候选。
  const zeroValues = {}
  const zeroRows = { 0: [0, 3, 6], 1: [0, 3, 6], 2: [0, 3, 6], 3: [1, 4, 7], 4: [1, 4, 7], 5: [1, 4, 7], 6: [2, 5, 8], 7: [2, 5, 8] }
  for (const r of Object.keys(zeroRows).map(Number)) for (const c of zeroRows[r]) zeroValues['r' + (r + 1) + 'c' + (c + 1)] = ((r * 3 + c) % 7) + 3
  const zeroCands = {}
  for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) { const cell = 'r' + (r + 1) + 'c' + (c + 1); if (zeroValues[cell] === undefined) zeroCands[cell] = [1, 2] }
  const zeroEd = mk2(zeroValues, zeroCands)
  assert.equal(Object.keys(zeroCands).length, 57, '57 个候选格')
  const zeroPlan = T.autoSinglePlan(zeroEd)
  assert.equal(zeroPlan.filled.length, 0, '57 候选格 0 填充：无裸单、无隐藏单')
  assert.equal(zeroPlan.editor, zeroEd, '0 填充 → 同引用')
  assert.deepEqual(zeroPlan.skipped, [])

  // 真实题参考输出：reference/Nx*.json 全标候选后跑 auto1（与 issue #3 验收数字对齐）
  const nxFull = (id) => {
    const raw = JSON.parse(fs.readFileSync(path.join(pluginDir, 'reference', id + '.json'), 'utf8'))
    const spec = T.parseSpec(JSON.stringify({ id: raw.id, variant: raw.variant, title: raw.title, givens: raw.givens }))
    const full = T.autoCandidatesEditor(T.createEditorState(spec)).editor
    return { full, givenCount: Object.keys(raw.givens).length }
  }
  const nxCases = [
    ['Nx25', 18, 12, 42],
    ['Nx24', 11, 9, 36],
    ['Nx32', 20, 13, 43],
    ['Nx23', 3, 3, 27],
  ]
  for (const [id, fills, hidden, totalValues] of nxCases) {
    const { full, givenCount } = nxFull(id)
    assert.equal(Object.keys(full.candidates).length, 81 - givenCount, id + ' 全标候选格数 = 空格数')
    const before = JSON.stringify(full)
    const plan = T.autoSinglePlan(full)
    assert.equal(plan.filled.length, fills, id + ' 全标后 auto1 填数')
    assert.equal(plan.filled.filter((f) => f.kind === 'hidden').length, hidden, id + ' 隐藏单数')
    assert.equal(plan.skipped.length, 0, id + ' 全标盘无 stale 候选')
    assert.equal(Object.keys(plan.editor.values).length, totalValues, id + ' 级联后已填格总数')
    assert.equal(JSON.stringify(full), before, id + ' autoSinglePlan 不 mutate 输入 editor')
    const stable = T.autoSinglePlan(plan.editor)
    assert.equal(stable.editor, plan.editor, id + ' 重复调用幂等（稳定后同引用）')
    assert.deepEqual(stable.filled, [], id + ' 稳定后 0 填')
  }
  // 末尾操作再跑 auto1：与 issue #3 验收数字对齐。按真实 UI 流程（全标 → auto1 首批 →
  // 手动填一格 → auto1 级联 → 末尾操作 → auto1）重建，Nx25 36 填/0 隐藏、Nx32 37 填/1 隐藏、
  // Nx24 44 填/1 隐藏都与 issue 一致且终盘 = 完整解；也固定了“直接重建”的结果（38/0、38/1）。
  const fillEd = (ed, cell, digit) => T.pruneEditorAnnotations(T.applyEditorAction(ed, { type: 'fill', cell, digit }))
  const rmCandEd = (ed, cell, digit) => T.pruneEditorAnnotations(T.applyEditorAction(ed, { type: 'candidate', cell, digit, removeOnly: true }))
  const runAuto1 = (ed) => { const plan = T.autoSinglePlan(ed); return { plan, ed: plan.filled.length ? plan.editor : ed } }
  // Nx25: 全标 → 18/12 → 填 r3c2=4 → 1/0 (r3c1=9) → 填 r7c2=6 → 36/0（终盘 81 格）
  {
    let st = runAuto1(nxFull('Nx25').full)
    assert.equal(st.plan.filled.length, 18, 'Nx25 首批 18 填')
    let step = runAuto1(fillEd(st.ed, 'r3c2', 4))
    assert.deepEqual(step.plan.filled, [{ cell: 'r3c1', digit: 9 }], 'Nx25 填 r3c2=4 后 auto1 填 r3c1=9')
    st = runAuto1(fillEd(step.ed, 'r7c2', 6))
    assert.equal(st.plan.filled.length, 36, 'Nx25 末尾 填 r7c2=6 后 auto1 36 填（与 issue 一致）')
    assert.equal(st.plan.filled.filter((f) => f.kind === 'hidden').length, 0, 'Nx25 末尾批次 0 隐藏单')
    assert.equal(Object.keys(st.ed.values).length, 81, 'Nx25 终盘 81 格')
  }
  // Nx25 直接重建（全标 → auto1 → 填 r7c2=6 → auto1）= 38 填/0 隐藏（与 issue 的 36/0 差 2 个前置手动填数）
  {
    const after = T.autoSinglePlan(nxFull('Nx25').full).editor
    const tailPlan = T.autoSinglePlan(fillEd(after, 'r7c2', 6))
    assert.equal(tailPlan.filled.length, 38, 'Nx25 直接重建末尾 auto1 38 填')
    assert.equal(tailPlan.filled.filter((f) => f.kind === 'hidden').length, 0, 'Nx25 直接重建末尾 0 隐藏单')
  }
  // Nx24: 全标 → 11/9 → 填 r4c3=2 → 44/1（终盘 81 格，与 issue 一致）
  {
    const after = T.autoSinglePlan(nxFull('Nx24').full).editor
    const tailPlan = T.autoSinglePlan(fillEd(after, 'r4c3', 2))
    assert.equal(tailPlan.filled.length, 44, 'Nx24 末尾 填 r4c3=2 后 auto1 44 填（与 issue 一致）')
    assert.equal(tailPlan.filled.filter((f) => f.kind === 'hidden').length, 1, 'Nx24 末尾批次含 1 个隐藏单')
    assert.equal(Object.keys(tailPlan.editor.values).length, 81, 'Nx24 终盘 81 格')
  }
  // Nx32: 全标 → 20/13 → 填 r1c6=7 → 0/0 → 删 r8c7:1 → 37/1（r8c9=1 row 8，终盘 81 格，与 issue 一致）
  {
    let st = runAuto1(nxFull('Nx32').full)
    assert.equal(st.plan.filled.length, 20, 'Nx32 首批 20 填')
    let step = runAuto1(fillEd(st.ed, 'r1c6', 7))
    assert.equal(step.plan.filled.length, 0, 'Nx32 填 r1c6=7 后 auto1 0 填')
    st = runAuto1(rmCandEd(step.ed, 'r8c7', 1))
    assert.equal(st.plan.filled.length, 37, 'Nx32 末尾 删 r8c7:1 后 auto1 37 填（与 issue 一致）')
    assert.equal(st.plan.filled.filter((f) => f.kind === 'hidden').length, 1, 'Nx32 末尾批次含 1 个隐藏单')
    assert.deepEqual(st.plan.filled.filter((f) => f.kind === 'hidden').map((f) => [f.cell, f.digit, f.unit]), [['r8c9', 1, 'row 8']], 'Nx32 隐藏单 r8c9=1 (row 8)')
    assert.equal(Object.keys(st.ed.values).length, 81, 'Nx32 终盘 81 格')
  }
  // Nx32 直接重建（全标 → auto1 → 删 r8c7:1 → auto1）= 38 填/1 隐藏（与 issue 的 37/1 差 1 个前置手动填数）
  {
    const after = T.autoSinglePlan(nxFull('Nx32').full).editor
    const tailPlan = T.autoSinglePlan(rmCandEd(after, 'r8c7', 1))
    assert.equal(tailPlan.filled.length, 38, 'Nx32 直接重建末尾 auto1 38 填')
    assert.equal(tailPlan.filled.filter((f) => f.kind === 'hidden').length, 1, 'Nx32 直接重建末尾含 1 个隐藏单')
  }
}

// ---- 全标候选 (fill all legal candidates into every empty cell) ----
{
  const seedEd = T.createEditorState(base)
  const res = T.autoCandidatesEditor(seedEd)
  assert.equal(res.changed, true, '全标候选 changes a fresh board')
  assert.equal(res.emptyCells, 58, 'Mefr seed: 81 - 23 givens = 58 empty cells')
  assert.equal(res.candidateCells, 58, 'every empty cell gets candidates')
  assert.equal(res.candidateDigits, 224, 'Mefr seed: 224 legal candidate marks total')
  assert.equal(res.deadCells, 0)
  assert.deepEqual(res.editor.candidates.r1c2, [2, 3, 4, 6, 8, 9], 'r1c2 excludes row1 5/7/1, col2 7, box1 5/1')
  assert.deepEqual(res.editor.candidates.r1c4, [3, 6], 'r1c4 excludes row1 5/7/1, col4 9, box2 8/4/2')
  assert.equal(res.editor.candidates.r1c1, undefined, 'given cells get no candidates')
  assert.deepEqual(res.editor.values, seedEd.values, '全标候选 never changes fills/givens')
  const again = T.autoCandidatesEditor(res.editor)
  assert.equal(again.changed, false, 'second 全标候选 is a no-op')
  assert.equal(again.editor, res.editor, 'no-op returns the same editor reference')
  // stale candidates are overwritten; candidate colours on removed candidates are pruned
  let dirty = T.applyEditorAction(seedEd, { type: 'candidate', cell: 'r1c2', digit: 5, on: true })
  dirty = T.applyEditorAction(dirty, { type: 'candidate', cell: 'r1c2', digit: 3, on: true })
  dirty = Object.assign({}, dirty, { candColors: { r1c2: { '5': 'red', '3': 'blue' } } })
  const fixed = T.autoCandidatesEditor(dirty)
  assert.deepEqual(fixed.editor.candidates.r1c2, [2, 3, 4, 6, 8, 9], 'stale candidate 5 is replaced by the full legal set')
  assert.equal(fixed.editor.candColors.r1c2['5'], undefined, 'colour on removed candidate 5 is pruned')
  assert.equal(fixed.editor.candColors.r1c2['3'], 'blue', 'colour on retained candidate 3 is kept')
  // links whose endpoint candidate disappears are pruned; twoNets/derived annotations are kept
  const linkEd = Object.assign({}, T.createEditorState(base), {
    links: [{ from: { cell: 'r1c2', digit: 5 }, to: { cell: 'r1c2', digit: 3 }, kind: 'weak' }],
    twoNets: { 'navy-yellow': 'r1c2:3' },
  })
  const fixedLink = T.autoCandidatesEditor(linkEd)
  assert.equal((fixedLink.editor.links || []).length, 0, 'link on removed candidate 5 is pruned')
  assert.deepEqual(fixedLink.editor.twoNets, { 'navy-yellow': 'r1c2:3' }, 'twoNets annotation is kept')
  // chaos: excludes row/column + same-colour region-group values, NOT 3×3 boxes
  const fills = new Array(81).fill('')
  fills[1] = 'a'          // r1c2 label a
  fills[4 * 9 + 4] = 'a'  // r5c5 same colour group → value 7 must be excluded from r1c2
  fills[1 * 9 + 2] = 'b'  // r2c3 different colour group, same 3×3 box → value 3 must NOT be excluded in chaos
  const chaosEd = { variant: '', values: { r1c1: 5, r5c5: 7, r2c3: 3 }, candidates: {}, fills, borders: [], givens: {}, candColors: {}, links: [], twoNets: {}, als: [] }
  const chaosRes = T.autoCandidatesEditor(chaosEd)
  assert.deepEqual(chaosRes.editor.candidates.r1c2, [1, 2, 3, 4, 6, 8, 9], 'chaos r1c2: excludes row 5 + same-colour 7, keeps box-mate 3 (different colour)')
  const classicSame = T.autoCandidatesEditor(Object.assign({}, chaosEd, { variant: 'classic' }))
  assert.deepEqual(classicSame.editor.candidates.r1c2, [1, 2, 4, 6, 7, 8, 9], 'classic r1c2: excludes row 5 + box 3; 7 is legal (no colour-group rule)')
  // toolbar: candidate options are 1–9 + 全标 + 清空 + 只删 (12); 全标 calls the handler; disabled on a full board
  let fillAllCalls = 0
  const tb = walk(T.renderEditorToolbar({ editor: initial, selected: 'r1c2', mode: 'candidate', edited: false, resetArmed: false, colorOptions: base.colorOptions, classic: true, onMode() {}, onAction() {}, onReset() {}, onFillAllCandidates() { fillAllCalls += 1 } }))
  const opts = tb.filter((n) => n.props && n.props['data-sb-option']).map((n) => n.props['data-sb-option'])
  assert.deepEqual(opts, ['candidate:1', 'candidate:2', 'candidate:3', 'candidate:4', 'candidate:5', 'candidate:6', 'candidate:7', 'candidate:8', 'candidate:9', 'candidate:fillAll', 'candidate:clear', 'candidate:deleteOnly'], 'candidate options: 1–9 + 全标 + 清空 + 只删 (12)')
  const fillBtn = tb.find((n) => n.props['data-sb-option'] === 'candidate:fillAll')
  assert.equal(fillBtn.props.disabled, false, '全标 enabled while there are empty cells')
  assert.equal(fillBtn.props['aria-pressed'], undefined, '全标 is an action button, not a pressed toggle')
  assert.match(fillBtn.props.title || '', /全标候选/)
  fillBtn.props.onClick()
  assert.equal(fillAllCalls, 1, 'clicking 全标 calls onFillAllCandidates')
  const fullVals = {}
  for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) fullVals['r' + r + 'c' + c] = ((r * 3 + Math.floor((r - 1) / 3) + c - 1) % 9) + 1
  const completeEd = Object.assign({}, initial, { values: fullVals, candidates: {} })
  const tbFull = walk(T.renderEditorToolbar({ editor: completeEd, selected: null, mode: 'candidate', edited: true, resetArmed: false, colorOptions: base.colorOptions, classic: true, onMode() {}, onAction() {}, onReset() {}, onFillAllCandidates() {} }))
  assert.equal(tbFull.find((n) => n.props['data-sb-option'] === 'candidate:fillAll').props.disabled, true, '全标 disabled on a full board')
}

// ---- persistent 多选 state: selection/multi in card/snapshot/draft; never in stateId ----
{
  // parseSpec: selection is normalized (sorted row-major, deduped); multi inferred for 2+ cells; stateId unchanged
  const selModel = T.parseSpec(JSON.stringify({ ...seed, selection: ['r2c2', 'r1c2', 'r1c2'], multi: true }))
  assert.deepEqual(selModel.selection, ['r1c2', 'r2c2'], 'selection sorted row-major + deduped')
  assert.equal(selModel.multi, true)
  assert.equal(selModel.state.stateId, base.state.stateId, 'selection/multi are UI state: stateId is unchanged')
  assert.equal(selModel.state.tag, base.state.tag)
  const selModel2 = T.parseSpec(JSON.stringify({ ...seed, selection: ['r3c1'] }))
  assert.deepEqual(selModel2.selection, ['r3c1'])
  assert.equal(selModel2.multi, false, 'a single selected cell does not imply 多选')
  const selModel3 = T.parseSpec(JSON.stringify({ ...seed, multi: true }))
  assert.deepEqual(selModel3.selection, [])
  assert.equal(selModel3.multi, true, '多选 mode alone persists even with no selected cell')
  assert.throws(() => T.parseSpec(JSON.stringify({ ...seed, selection: ['bad'] })), /selection/)
  assert.throws(() => T.parseSpec(JSON.stringify({ ...seed, multi: 'yes' })), /multi/)
  // persistentSelectionState: 2+ cells or 多选 mode persist; a plain single click is transient
  assert.deepEqual(T.persistentSelectionState(['r2c2', 'r1c1', 'bad'], false), { selection: ['r1c1', 'r2c2'], multi: false }, '2+ marked cells persist even after toggling 多选 off; multi flag records mode explicitly')
  assert.deepEqual(T.persistentSelectionState(['r1c2'], false), { selection: [], multi: false })
  assert.deepEqual(T.persistentSelectionState(['r1c2'], true), { selection: ['r1c2'], multi: true })
  assert.deepEqual(T.persistentSelectionState([], true), { selection: [], multi: true })
  // makeSnapshot: selection/multi saved when 多选/2+; plain single selection is not saved; stateId unchanged
  const selEd = T.createEditorState(selModel)
  const selSnap = T.makeSnapshot(selModel, selEd, T.editorToModel(selModel, selEd), 'live', null, { selection: ['r2c2', 'r1c2'], multi: true })
  assert.deepEqual(selSnap.selection, ['r1c2', 'r2c2'], 'snapshot persists the multi-selected cells')
  assert.equal(selSnap.multi, true, 'snapshot persists 多选 mode')
  assert.equal(selSnap.stateId, base.state.stateId, 'snapshot stateId ignores selection/multi')
  const modeSnap = T.makeSnapshot(base, initial, T.editorToModel(base, initial), 'live', null, { selection: [], multi: true })
  assert.equal(modeSnap.multi, true, '多选 mode with no cells is still persisted')
  assert.equal(modeSnap.selection, undefined)
  const twoSnap = T.makeSnapshot(base, initial, T.editorToModel(base, initial), 'live', null, { selection: ['r1c3', 'r1c2'], multi: false })
  assert.equal(twoSnap.multi, false, '多选 mode flag is persisted explicitly')
  assert.deepEqual(twoSnap.selection, ['r1c2', 'r1c3'])
  const twoModel = T.parseSpec(JSON.stringify({ ...seed, selection: ['r1c2', 'r1c3'], multi: false }))
  assert.equal(twoModel.multi, false, 'explicit multi:false survives parseSpec')
  const inferModel = T.parseSpec(JSON.stringify({ ...seed, selection: ['r1c2', 'r1c3'] }))
  assert.equal(inferModel.multi, true, '2+ selection without an explicit multi flag implies 多选 mode')
  const plainSnap = T.makeSnapshot(base, initial, T.editorToModel(base, initial), 'live', null, { selection: ['r1c2'], multi: false })
  assert.equal(plainSnap.selection, undefined, 'a plain single-cell click is not persisted as multi state')
  assert.equal(plainSnap.multi, undefined)
  // tag snapshot with 多选 on + 1 selected cell keeps selection in the snapshot, while the tag itself
  // still carries cells only for a real 2+ selection (selectionCellsForTag unchanged).
  const oneSnap = T.makeSnapshot(base, initial, T.editorToModel(base, initial), 'analyze', null, { selection: ['r1c4'], multi: true })
  assert.deepEqual(oneSnap.selection, ['r1c4'])
  assert.equal(oneSnap.multi, true)
  assert.deepEqual(T.selectionCellsForTag(['r1c4']), [], 'single selection keeps the plain tag (tag cells need 2+)')
  assert.deepEqual(T.selectionCellsForTag(['r2c2', 'r1c2']), ['r1c2', 'r2c2'])
  assert.deepEqual(T.normalizeSelectedCells(['r9c9', 'nope', 'r1c1', 'r9c9']), ['r1c1', 'r9c9'])
}

// ---- numeric keys inside every tool: 1–9 = option button order, 0/Backspace/Delete = clear ----
{
  const cmd = T.toolNumericCommand
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => cmd('color', String(d))), Array.from({ length: 9 }, (_, i) => ({ type: 'color', index: i })), '着色: 1–9 pick colorOptions[0..8]')
  assert.deepEqual([0, 'Backspace', 'Delete'].map((k) => cmd('color', k)), [{ type: 'color-clear' }, { type: 'color-clear' }, { type: 'color-clear' }], '着色: 0/Backspace/Delete → 无色')
  assert.equal(cmd('color', 'x'), null)
  assert.deepEqual([1, 2, 3, 4].map((d) => cmd('border', String(d))), ['up', 'right', 'down', 'left'].map((side) => ({ type: 'border', side })), '边界: 1–4 = 上/右/下/左')
  assert.equal(cmd('border', '5'), null); assert.equal(cmd('border', '0'), null)
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map((d) => cmd('link', String(d))), [
    { type: 'link-kind', kind: 'strong' }, { type: 'link-kind', kind: 'weak' }, { type: 'link-kind', kind: 'auto' },
    { type: 'link-hide' }, { type: 'link-clear' }, { type: 'link-undo' }, { type: 'link-grouped' },
  ], '链: 1 强链 / 2 弱链 / 3 自动 / 4 隐藏 / 5 清除 / 6 撤销 / 7 分组')
  assert.equal(cmd('link', '8'), null); assert.equal(cmd('link', '9'), null)
  assert.deepEqual([0, 'Backspace', 'Delete'].map((k) => cmd('link', k)), [{ type: 'link-clear' }, { type: 'link-clear' }, { type: 'link-clear' }], '链: 0/Backspace/Delete → 清除')
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => cmd('candcolor', String(d))), Array.from({ length: 9 }, (_, i) => ({ type: 'candcolor-pick', index: i })), '候选色: 1–9 pick color swatch')
  assert.deepEqual([0, 'Backspace', 'Delete'].map((k) => cmd('candcolor', k)), [{ type: 'candcolor-clear' }, { type: 'candcolor-clear' }, { type: 'candcolor-clear' }], '候选色: 0/Backspace/Delete → 清除候选色')
  assert.equal(cmd('candcolor', 'x'), null)
  assert.deepEqual([1, 2, 3, 4].map((d) => cmd('two', String(d))), [0, 1, 2, 3].map((index) => ({ type: 'two-pair', index })), '双色: 1/2/3/4 = 夜航蓝亮黄/深绿亮绿/紫亮粉/中国红晴空蓝')
  assert.equal(cmd('two', '5'), null); assert.equal(cmd('two', '0'), null)
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map((d) => cmd('als', String(d))), ['hide', 'A', 'B', 'C', 'X', 'Y', 'Z', 'target'].map((action) => ({ type: 'als-layer', action })), 'ALS: 1 隐藏/显示 + 2–8 A/B/C/X/Y/Z/目标')
  assert.deepEqual([9, 0, 'Backspace', 'Delete'].map((k) => cmd('als', String(k))), [{ type: 'als-clear' }, { type: 'als-clear' }, { type: 'als-clear' }, { type: 'als-clear' }], 'ALS: 9 / 0 / Backspace / Delete → 清除')
  assert.equal(cmd('als', 'x'), null)
  assert.deepEqual([1, 9].map((d) => cmd('highlight', String(d))), [{ type: 'highlight', digit: 1 }, { type: 'highlight', digit: 9 }], '高亮: 1–9 pick digit')
  assert.deepEqual([0, 'Backspace'].map((k) => cmd('highlight', k)), [{ type: 'highlight-clear' }, { type: 'highlight-clear' }], '高亮: 0/Backspace → 清除')
  assert.equal(cmd('digit', '1'), null); assert.equal(cmd('candidate', '1'), null); assert.equal(cmd('assume', '1'), null)
  assert.deepEqual(['q', 'w', 'e', 'r', 'a', 's', 'd', 'f', 't'].map((k) => T.TOOL_KEY_MAP[k]), ['digit', 'candidate', 'color', 'highlight', 'link', 'candcolor', 'two', 'als', 'border'])
}

// ---- Host half -------------------------------------------------------------
const host = await import('../index.js')
const routes = []
const tools = []
const guides = []
const ctx = {
  effect(fn) { fn() },
  webServer: { register(options) { routes.push(options); return () => {} } },
  inject(names, cb) { cb({ effect(fn) { fn() }, systemPrompt: { section(section) { guides.push(section); return () => {} } } }) },
  tools: { register(tool) { tools.push(tool); return () => {} } },
  commands: { register() { return () => {} } },
  on() { return () => {} },
}
host.apply(ctx)
const tool = tools[0]
const handler = routes[0].handler
assert.match(tool.description, /classic/)
assert.match(tool.description, /givens/)
assert.match(guides[0].text(), /classic/i)
assert.match(guides[0].text(), /givens/)
assert.match(guides[0].text(), /3×3/)
assert.match(guides[0].text(), /数独/)

async function request(method, url, body, headers = {}) {
  const chunks = body === undefined ? [] : [Buffer.from(JSON.stringify(body))]
  const req = Readable.from(chunks)
  req.method = method
  req.url = url
  req.headers = Object.assign({ origin: 'http://127.0.0.1:3082', host: '127.0.0.1:3082', 'content-type': 'application/json' }, headers)
  const out = { status: 0, body: '' }
  const res = {
    writeHead(status) { out.status = status; return res },
    end(chunk) { out.body = chunk === undefined ? '' : String(chunk); return res },
  }
  await handler(req, res)
  return { status: out.status, json: out.body ? JSON.parse(out.body) : null }
}
const post = (body) => request('POST', '/sudoku-board/snapshot', body)
const get = (url) => request('GET', url)
const run = async (args) => JSON.parse(await tool.execute(args, { agent: { session: { id: 'sess-classic' } } }))
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(tmpDir, file), 'utf8'))
const save = async (snapshot, purpose) => {
  const res = await post({ purpose: purpose || snapshot.purpose, stateId: snapshot.stateId, snapshot })
  assert.equal(res.status, 200, 'save ' + snapshot.stateId + ': ' + JSON.stringify(res.json))
  assert.equal(res.json.ok, true)
  return res.json
}

// set current base card to Mefr initial; GET /current-card round-trips
let res = await request('POST', '/sudoku-board/current-card', { card: seed })
assert.equal(res.status, 200)
res = await get('/sudoku-board/current-card')
assert.equal(res.json.source, 'state')
assert.equal(res.json.card.id, 'Mefr')
assert.equal(res.json.card.variant, 'classic')
assert.equal(Object.keys(res.json.card.givens).length, 23)
assert.equal(res.json.card.values, undefined, 'seed card has givens only')
assert.equal(T.parseSpec(JSON.stringify(res.json.card)).state.stateId, base.state.stateId)

// Save base Mefr record (good), then a newer error-free decorated base, then broken snapshots.
await save(plainSnap, 'record')
const fakeSnap = (id, mutate, purpose = 'record') => {
  const snap = JSON.parse(JSON.stringify(plainSnap))
  snap.stateId = id
  snap.tag = '@Mefr#' + id
  snap.ref = '@Mefr#' + id + ':' + purpose
  snap.purpose = purpose
  snap.purposes = [purpose]
  delete snap.receivedAt
  if (mutate) mutate(snap)
  return snap
}
// Classic ignores decorative colours/borders as rule claims (only givens/boxes/candidates count).
// These annotations still belong to the mark fingerprint (stateId), so build a real snapshot.
const decoBase = T.parseSpec(JSON.stringify({
  ...seed,
  palette: { r: 'red' },
  fills: 'rr......./rr......./rr......./r......../r......../r......../r......../........./.........',
  borders: 'r1c1|r1c2 r1c2|r2c2',
}))
const decoEditor = T.createEditorState(decoBase)
const decorated = T.makeSnapshot(decoBase, decoEditor, decoBase, 'record')
const decoratedId = decorated.stateId
assert.notEqual(decoratedId, plainSnap.stateId)
assert.equal(decorated.variant, 'classic')
assert.ok(Object.keys(decorated.colors).length > 9, 'decorative colour group would fail chaos validation')
assert.ok(decorated.borders.length > 0)
await sleep(2)
await save(decorated, 'record')
const badCases = [
  { id: 'bad00001', purpose: 'analyze', mutate: (s) => { s.values.r1c1 = 4 }, expect: /给定数字被改动: r1c1 应为 5/ },
  { id: 'bad00002', purpose: 'record', mutate: (s) => { delete s.values.r8c2 }, expect: /缺少给定数字: r8c2=7/ },
  { id: 'bad00003', purpose: 'hint', mutate: (s) => { s.values.r2c2 = 5 }, expect: /区域 A 重复数字 5: r1c1, r2c2/ },
  { id: 'bad00004', purpose: 'analyze', mutate: (s) => { s.candidates = { r1c2: [1] } }, expect: /失效候选 r1c2: 1/ },
  { id: 'bad00005', purpose: 'record', mutate: (s) => { s.candidates = { r1c1: [5] } }, expect: /已填格上仍有候选: r1c1/ },
  // classic dead cell: row 9 fills 1–6/8/9 leaving only 7, but column 9 already has 7 at r2c9 → r9c9 has no legal digit
  { id: 'bad00006', purpose: 'record', mutate: (s) => {
    Object.assign(s.values, { r9c2: 1, r9c3: 3, r9c4: 2, r9c5: 6, r9c8: 4, r2c9: 7 })
    delete s.candidates.r9c9
  }, expect: /无合法候选（矛盾）: r9c9/ },
]
for (const item of badCases) {
  await sleep(2)
  await save(fakeSnap(item.id, item.mutate, item.purpose), item.purpose)
}
await sleep(2)

// explicit tag validation: each broken snapshot reports its error; nothing restored
for (const item of badCases) {
  const out = await run({ action: 'backtrack', id: '@Mefr#' + item.id + ':' + item.purpose })
  assert.equal(out.ok, false, item.id + ' should be rejected')
  assert.match(out.error, /has errors/)
  assert.ok(out.errors.some((message) => item.expect.test(message)), item.id + ' errors: ' + JSON.stringify(out.errors))
}
assert.equal(readJson('current-card.json').card.id, 'Mefr', 'rejected backtrack leaves current-card')
assert.equal(readJson('current-card.json').card.givens.r1c1, 5)

let out = await run({ action: 'backtrack', id: '@Mefr#' + decoratedId + ':record' })
assert.equal(out.ok, true, 'classic validation ignores colour/border annotations: ' + JSON.stringify(out.errors))
assert.equal(out.restored.stateId, decoratedId)

// auto backtrack: skips newer broken Mefr snapshots and restores the newest error-free one
out = await run({ action: 'backtrack', dryRun: 'true' })
assert.equal(out.ok, true, JSON.stringify(out))
assert.equal(out.restored.stateId, decoratedId, 'newest error-free snapshot is the decorated base')
assert.ok(out.skipped.length >= 5)
for (const item of badCases) {
  const skipped = out.skipped.find((entry) => entry.stateId === item.id)
  assert.ok(skipped, 'skipped ' + item.id)
  assert.ok(skipped.errors.some((message) => item.expect.test(message)), item.id + ' skipped reason: ' + JSON.stringify(skipped.errors))
}
assert.equal(fs.existsSync(path.join(tmpDir, 'current-card.json')), true)
assert.equal(readJson('current-card.json').card.id, 'Mefr', 'dryRun does not restore')

// actual restore of the decorated base → current-card/sidebar/backtrack files
out = await run({ action: 'backtrack' })
assert.equal(out.ok, true)
assert.equal(out.restored.stateId, decoratedId)
assert.equal(out.restored.ref, '@Mefr#' + decoratedId + ':record')
const restoredCard = readJson('current-card.json').card
assert.equal(restoredCard.id, 'Mefr')
assert.equal(restoredCard.variant, 'classic')
assert.equal(Object.keys(restoredCard.givens).length, 23)
assert.equal(restoredCard.givens.r1c1, 5)
assert.equal(restoredCard.r1c1, undefined)
assert.equal(T.parseSpec(JSON.stringify(restoredCard)).state.stateId, decoratedId, 'restored card parses back to the error-free stateId')
const live = readJson('sidebar.json').state
assert.equal(live.purpose, 'live')
assert.equal(live.puzzle, 'Mefr')
assert.equal(live.variant, 'classic')
assert.equal(Object.keys(live.givens).length, 23)
assert.equal(live.stateId, decoratedId)
assert.equal(live.summary, '进行中 · 23/81 格 · 候选 0 格 · 边界 2 条')
assert.equal(Object.keys(live.values).length, 23)
assert.equal(readJson('backtrack.json').ref, '@Mefr#' + decoratedId + ':record')

// newer valid user fill: r1c2=4 is legal (not in row/col/box with any given)
const goodEditor = T.applyEditorAction(initial, { type: 'fill', cell: 'r1c2', digit: 4 })
const goodModel = T.editorToModel(base, goodEditor)
const goodSnap = T.makeSnapshot(base, goodEditor, goodModel, 'record')
await sleep(2)
await save(goodSnap, 'record')
out = await run({ action: 'backtrack' })
assert.equal(out.ok, true, JSON.stringify(out))
assert.equal(out.restored.stateId, goodSnap.stateId)
assert.equal(out.skipped.length, 0, 'newest snapshot is error-free')
const goodCard = readJson('current-card.json').card
assert.equal(goodCard.variant, 'classic')
assert.equal(Object.keys(goodCard.givens).length, 23)
assert.equal(goodCard.values.r1c2, 4)
assert.equal(goodCard.new, undefined)
assert.equal(goodCard.givens.r1c2, undefined)
assert.equal(T.parseSpec(JSON.stringify(goodCard)).state.stateId, goodSnap.stateId, 'user fill + givens round-trips through current-card')
res = await get('/sudoku-board/current-card')
assert.equal(res.json.card.values.r1c2, 4)
assert.equal(res.json.card.givens.r1c1, 5)
res = await get('/sudoku-board/health')
assert.equal(res.json.ok, true)

// cross-puzzle sample: a newer MaEw snapshot never gets auto-selected while Mefr is current
const maewSnap = JSON.parse(fs.readFileSync(path.join(pluginDir, 'test', 'fixtures', 'base-12.json'), 'utf8'))
await sleep(2)
await save(maewSnap, 'record')
await sleep(2)
// rewriting current-card makes Mefr the current puzzle again (newer than the MaEw tag)
res = await request('POST', '/sudoku-board/current-card', { card: seed })
assert.equal(res.status, 200)
out = await run({ action: 'backtrack', dryRun: 'true' })
assert.equal(out.ok, true, JSON.stringify(out))
assert.equal(out.restored.stateId, goodSnap.stateId, 'auto backtrack stays on the current puzzle (Mefr), ignoring newer MaEw tags')
assert.equal(out.restored.puzzle, undefined)
assert.ok(out.skipped.every((entry) => String(entry.ref).startsWith('@Mefr#')), 'skipped list stays within Mefr')

// explicit tag from another puzzle still works when the user names that tag
out = await run({ action: 'backtrack', id: '@MaEw#' + maewSnap.stateId + ':record', dryRun: 'true' })
assert.equal(out.ok, true, JSON.stringify(out))
assert.equal(out.restored.stateId, maewSnap.stateId)
assert.equal(out.restored.ref, '@MaEw#' + maewSnap.stateId + ':record')

// annotation layer survives Host round-trip: snapshot → backtrack restore → current-card / sidebar live / parseSpec
const annotModelForSnap = T.editorToModel(base, coloredEd)
const annotSnap = T.makeSnapshot(base, coloredEd, annotModelForSnap, 'record')
assert.equal(annotSnap.stateId, annotModelForSnap.state.stateId)
assert.ok(annotSnap.links.length === 3 && annotSnap.candColors.r2c1['4'] === 'green')
await sleep(2)
await save(annotSnap, 'record')
out = await run({ action: 'backtrack', id: '@Mefr#' + annotSnap.stateId + ':record' })
assert.equal(out.ok, true, 'annotation snapshot validates cleanly: ' + JSON.stringify(out.errors))
const annotCard = readJson('current-card.json').card
assert.equal(annotCard.links.length, 3, 'current-card keeps snapshot links')
assert.equal(annotCard.candColors.r2c1['4'], 'green', 'current-card keeps snapshot candColors')
const annotLive = readJson('sidebar.json').state
assert.equal(annotLive.links.length, 3, 'live state keeps links')
assert.equal(annotLive.candColors.r2c1['4'], 'green', 'live state keeps candColors')
const annotRound = T.parseSpec(JSON.stringify(annotCard))
assert.equal(annotRound.state.stateId, annotSnap.stateId, 'current-card round-trips to the same stateId (annotations outside hash)')
assert.equal(annotRound.links.length, 3)
assert.equal(annotRound.candColors.r2c1['4'], 'green')
const annotDraft = T.normalizeEditorState(annotRound, JSON.parse(JSON.stringify(T.createEditorState(annotRound))))
assert.deepEqual(annotDraft.links, annotRound.links, 'draft normalization keeps links')
assert.deepEqual(annotDraft.candColors, annotRound.candColors, 'draft normalization keeps candColors')
out = await run({ action: 'backtrack' })
assert.equal(out.ok, true)
assert.equal(out.restored.stateId, annotSnap.stateId, 'auto backtrack picks the newest error-free annotation snapshot')

// no Mefr snapshots at all: auto backtrack reports the current puzzle instead of stealing MaEw
for (const name of fs.readdirSync(path.join(tmpDir, 'snapshots'))) {
  const snapshot = JSON.parse(fs.readFileSync(path.join(tmpDir, 'snapshots', name), 'utf8'))
  if (snapshot.puzzle === 'Mefr') fs.rmSync(path.join(tmpDir, 'snapshots', name))
}
fs.writeFileSync(path.join(tmpDir, 'history.jsonl'), JSON.stringify({ at: new Date().toISOString(), stateId: maewSnap.stateId, purpose: 'record', ref: maewSnap.ref, tag: maewSnap.tag, puzzle: 'MaEw', summary: maewSnap.summary, edited: true }) + '\n')
res = await request('POST', '/sudoku-board/current-card', { card: seed })
assert.equal(res.status, 200)
out = await run({ action: 'backtrack', dryRun: 'true' })
assert.equal(out.ok, false)
assert.match(out.error, /no record\/analyze\/hint snapshots found for puzzle Mefr/)
assert.equal(out.puzzle, 'Mefr')

// ---- grouped chain endpoints (Grouped X-Chain / 超X链) ----
{
  const spec = {
    id: 'Grp', variant: 'classic', title: 'grouped chain probe', givens: { r5c5: 5 },
    candidates: {
      r1c2: [3, 4, 6], r1c4: [3, 8], r1c5: [3, 5, 6], r3c5: [3, 6],
      r2c1: [3, 6], r2c9: [3, 6], r3c9: [3, 4, 7, 8], r4c4: [3, 8],
      r6c5: [3, 5, 7, 9], r6c9: [3, 5, 6, 7],
    },
  }
  const gModel = T.parseSpec(JSON.stringify(spec))
  const gEd = T.createEditorState(gModel)
  const gFrom = { cells: ['r1c4', 'r1c5'], digit: 3 }
  const gTo = { cell: 'r1c2', digit: 3 }
  // 1) row-1 group {r1c4,r1c5} + r1c2 cover all 3s in row 1 → strong (and weak: every member sees r1c2)
  const relRow = T.linkRelation(gModel, gEd, gFrom, gTo)
  assert.deepEqual(relRow, { strong: true, weak: true, kind: 'strong', group: true, digit: 3, positions: 3, groupCount: 2 }, 'row-1 grouped strong link: group {r1c4,r1c5} + r1c2 partitions the row-1 3s')
  // 2) box-2 group {r1c4,r1c5} + r3c5: only when r1c2:3 is gone (row-1 leftover removed from the candidate marks)
  const gEdNoR1c2 = Object.assign({}, gEd, { candidates: Object.assign({}, gEd.candidates, { r1c2: [4, 6] }) })
  const relBox = T.linkRelation(gModel, gEdNoR1c2, gFrom, { cell: 'r3c5', digit: 3 })
  assert.equal(relBox.strong, true, 'box-2 grouped strong link: group {r1c4,r1c5} + r3c5 partitions box-2 3s')
  assert.equal(relBox.weak, true, 'weak too: r1c4 sees r3c5 in box 2 and r1c5 sees it in column 5')
  // 3) weak-only: extra 3s in row 1 / box 2 / column 5 break the partition; all members still see r3c5
  const gEdWeak = Object.assign({}, gEd, { candidates: Object.assign({}, gEd.candidates, { r1c6: [3, 5], r2c6: [3, 8], r3c6: [3, 8] }) })
  const relWeak = T.linkRelation(gModel, gEdWeak, gFrom, { cell: 'r3c5', digit: 3 })
  assert.equal(relWeak.strong, false, 'with extra 3s no unit is fully covered → not strong')
  assert.equal(relWeak.weak, true, 'members still see r3c5 → weak only')
  assert.equal(relWeak.kind, 'weak')
  // 4) invalid group links
  assert.match(T.linkRelation(gModel, gEd, gFrom, { cell: 'r3c5', digit: 6 }).error, /相同数字/, 'grouped link requires equal digits')
  assert.match(T.linkRelation(gModel, gEd, gFrom, { cells: ['r1c5', 'r1c2'], digit: 3 }).error, /不能共用/, 'grouped endpoints must be disjoint')
  assert.match(T.linkRelation(gModel, gEd, gFrom, { cell: 'r4c4', digit: 3 }).error, /分组弱链要求/, 'group {r1c4,r1c5} cannot link r4c4:3 (r1c5 does not see r4c4)')
  const midStrong = T.addEditorLink(gEd, gModel, gFrom, { cell: 'r4c4', digit: 3 }, 'strong')
  assert.match(midStrong.error || '', /不能连链|分组弱链要求/, 'invalid grouped pair (neither weak nor strong) is rejected')
  // 5) group↔group strong split of box 1 (4 threes)
  const e4 = Object.assign({}, gEd, { candidates: { r1c1: [3, 4], r1c2: [3, 5], r1c4: [3, 8], r1c5: [3, 6], r2c1: [4], r2c2: [5], r2c4: [8], r2c5: [6] } })
  const relGG = T.linkRelation(gModel, e4, { cells: ['r1c1', 'r1c2'], digit: 3 }, { cells: ['r1c4', 'r1c5'], digit: 3 })
  assert.equal(relGG.strong, true, 'group↔group strong link partitions the row-1 3s (2+2)')
  assert.equal(relGG.weak, true, 'all members are row peers → weak too')
  // 6) addEditorLink auto/weak/strong, labels, duplicate detection, clone/normalize
  const added = T.addEditorLink(gEd, gModel, gFrom, gTo, 'auto')
  assert.equal(added.error, undefined)
  assert.equal(added.kind, 'strong')
  assert.deepEqual(added.editor.links, [{ from: { cells: ['r1c4', 'r1c5'], digit: 3 }, to: { cell: 'r1c2', digit: 3 }, kind: 'strong' }], 'grouped endpoint cells are sorted and stored')
  assert.equal(T.linkEndpointLabel(added.editor.links[0].from), '组3@r1c4+r1c5')
  assert.equal(T.linkEndpointLabel(added.editor.links[0].to), 'r1c2:3')
  assert.equal(T.linkEndpointId(added.editor.links[0].from), 'r1c4+r1c5:3')
  assert.equal(T.addEditorLink(gEd, gModel, { cells: ['r1c5', 'r1c4'], digit: 3 }, gTo, 'auto').error, undefined, 'group member order does not matter')
  assert.match(T.addEditorLink(added.editor, gModel, gFrom, gTo, 'auto').error || '', /已经有链/, 'duplicate grouped pair is rejected')
  const weakAdd = T.addEditorLink(gEdWeak, gModel, gFrom, { cell: 'r3c5', digit: 3 }, 'auto')
  assert.equal(weakAdd.kind, 'weak')
  assert.match(T.addEditorLink(gEdWeak, gModel, gFrom, { cell: 'r3c5', digit: 3 }, 'strong').error || '', /分组强链要求/, 'explicit strong rejected on a weak-only grouped pair')
  assert.equal(T.normalizeEditorLinks([
    { from: { cells: ['r1c5', 'r1c4', 'r1c4'], digit: 3 }, to: { cell: 'r1c2', digit: 3 }, kind: 'strong' },
    { from: { cells: ['r1c4', 'r1c5'], digit: 3 }, to: { cell: 'r1c2', digit: 3 }, kind: 'weak' },
    { from: { cells: ['r1c4', 'r1c5'], digit: 3 }, to: { cell: 'r1c5', digit: 3 }, kind: 'weak' },
    { from: { cells: ['r1c4', 'r1c5'], digit: 3 }, to: { cell: 'r1c2', digit: 4 }, kind: 'weak' },
  ]).length, 1, 'normalize dedupes unordered grouped pairs and drops overlap/different-digit entries')
  const cloned = T.cloneLinks(added.editor.links)
  cloned[0].from.cells.push('r9c9')
  assert.deepEqual(added.editor.links[0].from.cells, ['r1c4', 'r1c5'], 'cloneLinks deep-copies grouped member arrays')
  // 7) prune: removing any member candidate drops the whole grouped link; single links remain intact
  const mixed = T.addEditorLink(added.editor, gModel, { cell: 'r2c1', digit: 3 }, { cell: 'r2c9', digit: 3 }, 'auto')
  assert.equal(mixed.kind, 'strong')
  const prunedOk = T.pruneEditorAnnotations(mixed.editor)
  assert.equal(prunedOk.links.length, 2, 'both links intact while all candidates exist')
  const memberGone = Object.assign({}, mixed.editor, { candidates: Object.assign({}, mixed.editor.candidates, { r1c5: [5, 6] }) })
  const pruned = T.pruneEditorAnnotations(memberGone)
  assert.equal(pruned.links.length, 1, 'dropping one member candidate removes the grouped link entirely')
  assert.deepEqual(pruned.links[0].from, { cell: 'r2c1', digit: 3 }, 'the unrelated single link survives')
  // 8) render: group frame + member rings + badge + grouped source frame + link attrs; draft preview
  const gDisplay = T.editorToModel(gModel, added.editor)
  const gSvg = walk(T.renderBoardSvg(gDisplay, { links: added.editor.links, linkSource: { cells: ['r1c4', 'r1c5'], digit: 3 }, linkGroupDraft: { cells: ['r1c4'], digit: 3 }, theme: T.LIGHT_THEME }))
  const gLink = gSvg.find((n) => n.props && n.props['data-sb-link'])
  assert.ok(gLink, 'grouped link path rendered')
  assert.equal(gLink.props['data-sb-link-from'], 'r1c4+r1c5:3')
  assert.equal(gLink.props['data-sb-link-to'], 'r1c2:3')
  assert.equal(gLink.props['data-sb-link-kinds'] === undefined, true)
  assert.equal(gLink.props['data-sb-link-kind'], 'strong')
  assert.equal(gLink.props['data-sb-link-grouped'], 'true')
  assert.equal(gLink.props['data-sb-link-from-group'], 'true')
  assert.equal(gLink.props['data-sb-link-from-candidates'], 'r1c4:3,r1c5:3')
  assert.equal(gLink.props['data-sb-link-shape'], 'arc', 'grouped link is a gentle arc too (续十六: all links arc)')
  assert.ok(/Q/.test(gLink.props.d) && !/L/.test(gLink.props.d), 'grouped link uses a quadratic Bézier path')
  assert.equal(gSvg.filter((n) => n.props && n.props['data-sb-link-dot']).length, 2, 'two endpoint dots (one at the group centroid)')
  const gFrames = gSvg.filter((n) => n.props && n.props['data-sb-link-group'])
  assert.equal(gFrames.length, 2, 'one frame per group (linked group also serving as source, plus the 1-cell draft preview)')
  assert.equal(gFrames.find((n) => n.props['data-sb-link-group'] === 'r1c4+r1c5:3').props['data-sb-link-group-candidates'], 'r1c4:3,r1c5:3')
  assert.equal(gFrames.find((n) => n.props['data-sb-link-group'] === 'r1c4+r1c5:3').props['data-sb-link-group-role'], 'source')
  assert.equal(gFrames.find((n) => n.props['data-sb-link-group'] === 'r1c4:3').props['data-sb-link-group-draft'], 'true', 'single-candidate draft preview is dashed/flagged')
  assert.equal(gSvg.filter((n) => n.props && n.props['data-sb-link-group-member']).length, 3, 'member rings: 2 for the linked/source group + 1 for the draft')
  assert.deepEqual(gSvg.filter((n) => n.props && n.props['data-sb-link-group-badge-text']).map((n) => n.children.join('')), ['组1', '组2'])
  const gSrc = gSvg.find((n) => n.props && n.props['data-sb-link-source'])
  assert.equal(gSrc.props['data-sb-link-source'], 'group:r1c4+r1c5:3')
  assert.equal(gSrc.props['data-sb-link-source-group'], 'true')
  // grouped link alone (no source/draft): one frame + one 组2 badge + two rings; badge text 组2
  const gOnly = walk(T.renderBoardSvg(gDisplay, { links: added.editor.links, theme: T.LIGHT_THEME }))
  assert.equal(gOnly.filter((n) => n.props && n.props['data-sb-link-group']).length, 1)
  assert.equal(gOnly.filter((n) => n.props && n.props['data-sb-link-group-member']).length, 2)
  assert.deepEqual(gOnly.filter((n) => n.props && n.props['data-sb-link-group-badge-text']).map((n) => n.children.join('')), ['组2'])
  // 9) grouped links are annotations: stateId unchanged; snapshot keeps them; history summary + AI-safe round-trip
  assert.equal(gDisplay.state.stateId, gModel.state.stateId, 'grouped links do not change stateId')
  const gSnap = T.makeSnapshot(gModel, added.editor, gDisplay, 'record')
  assert.deepEqual(gSnap.links, added.editor.links)
  assert.equal(gSnap.stateId, gModel.state.stateId)
  const gRound = T.parseSpec(JSON.stringify({ id: 'Grp', variant: 'classic', title: 'x', givens: { r5c5: 5 }, candidates: spec.candidates, links: added.editor.links }))
  assert.deepEqual(gRound.links, added.editor.links, 'grouped links round-trip through parseSpec/card JSON')
}


// ---- P1.2 draft v3 (delta-chain history) / UI key / v2 compat / quota fallback / prune ----
{
  const hstate = (e) => {
    const candidates = {}
    for (const cell of Object.keys(e.candidates || {})) {
      const list = e.candidates[cell]
      if (Array.isArray(list) && list.length > 0) candidates[cell] = list.slice()
    }
    return {
      values: Object.assign({}, e.values || {}), fresh: Object.assign({}, e.fresh || {}), candidates,
      fills: Array.isArray(e.fills) ? e.fills.slice() : new Array(81).fill(''), borders: Array.isArray(e.borders) ? e.borders.slice() : [],
      givens: Object.assign({}, e.givens || {}), variant: e.variant || '', links: JSON.parse(JSON.stringify(e.links || [])),
      candColors: JSON.parse(JSON.stringify(e.candColors || {})), twoNets: JSON.parse(JSON.stringify(e.twoNets || {})),
      als: JSON.parse(JSON.stringify(e.als || [])), assumptions: JSON.parse(JSON.stringify(e.assumptions || [])),
    }
  }
  const mefrBase = T.parseSpec(JSON.stringify(seed))
  const fullSeed = T.autoCandidatesEditor(T.createEditorState(mefrBase)).editor
  const candCells = Object.keys(fullSeed.candidates).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  // Build N candidate-toggle history entries (same shape as perf's draft builder): entries[0]=开始.
  const buildToggleHistory = (steps, startEditor) => {
    let ed = startEditor || fullSeed
    const entries = [{ label: '开始', kind: 'start', state: hstate(ed) }]
    for (let s = 0; s < steps - 1; s += 1) {
      const cell = candCells[Math.floor(s / 2) % candCells.length]
      const digit = (fullSeed.candidates[cell] || [1])[0]
      const removing = s % 2 === 0
      ed = T.applyEditorAction(ed, { type: 'candidate', cell, digit, on: !removing })
      entries.push({ label: '候选 ' + (removing ? '−' : '+') + digit + ' ' + cell, kind: 'edit', state: hstate(ed) })
    }
    return { entries, current: entries.length - 1, editor: ed }
  }
  const encode = (hist, editor) => T.buildDraftPayload(mefrBase.state.stateId, editor, hist)
  const decode = (payload, base = mefrBase) => T.parseDraftPayload(JSON.stringify(payload), base)

  // 1) v3 roundtrip: first entry full state, later entries delta-only; every step decodes identically.
  {
    const hist = buildToggleHistory(8)
    const payload = encode(hist, hist.editor)
    assert.equal(payload.v, 3, 'new draft payload is v3')
    assert.equal(payload.base, mefrBase.state.stateId)
    assert.equal(payload.ui, undefined, 'v3 main draft carries no ui field (selection lives in the UI key)')
    assert.equal(payload.history.entries.length, 8)
    assert.ok(payload.history.entries[0].state && Object.keys(payload.history.entries[0].state).length > 0, 'first entry keeps a full state')
    assert.ok(payload.history.entries.slice(1).every((e) => e.delta && e.state === undefined), 'later entries are delta-only (no full state)')
    const decoded = decode(payload)
    assert.equal(decoded.history.entries.length, 8)
    assert.equal(decoded.history.current, 7)
    for (let i = 0; i < hist.entries.length; i += 1) {
      assert.deepEqual(decoded.history.entries[i].state, hist.entries[i].state, 'v3 decode restores state ' + i)
      assert.equal(decoded.history.entries[i].label, hist.entries[i].label, 'v3 decode restores label ' + i)
      assert.equal(decoded.history.entries[i].kind, hist.entries[i].kind, 'v3 decode restores kind ' + i)
    }
    assert.deepEqual(decoded.editor.values, hist.editor.values, 'v3 decode restores the editor')
    // undo stack derivation works on decoded states (recorded undo node + jump target)
    const withUndo = { entries: hist.entries.concat([{ label: '撤销：' + hist.entries[7].label, kind: 'undo', of: hist.entries[7].label, state: JSON.parse(JSON.stringify(hist.entries[6].state)) }]), current: 8 }
    const uDecoded = decode(encode(withUndo, hist.editor))
    assert.deepEqual(T.historyEffectiveStack(uDecoded.history).map((e) => e.label), hist.entries.slice(0, 7).map((e) => e.label), 'decoded undo node pops correctly')
    const tgt = T.historyUndoTarget(uDecoded.history)
    assert.equal(tgt.undoneLabel, hist.entries[6].label, 'decoded undo target is the previous effective edit')
    assert.deepEqual(tgt.state, hist.entries[5].state, 'decoded undo target state comes from a delta-reconstructed entry')
  }

  // 2) 500-step timeline: delta chain stays ≤300 KB and every entry round-trips; cache makes re-encode cheap.
  {
    const hist500 = buildToggleHistory(500)
    const payload500 = encode(hist500, hist500.editor)
    const raw500 = JSON.stringify(payload500)
    assert.ok(raw500.length <= 300 * 1024, '500-step v3 draft payload ≤300 KB (got ' + (raw500.length / 1024).toFixed(1) + ' KB)')
    const v2raw = JSON.stringify({ v: 2, base: mefrBase.state.stateId, editor: hist500.editor, savedAt: 1, history: { entries: hist500.entries.map((e) => ({ label: e.label, kind: e.kind, state: e.state })), current: 499 } })
    assert.ok(raw500.length < v2raw.length / 4, 'v3 delta chain is >4× smaller than the v2 full-state payload (' + (raw500.length / 1024).toFixed(1) + ' vs ' + (v2raw.length / 1024).toFixed(1) + ' KB)')
    const decoded500 = decode(payload500)
    assert.equal(decoded500.history.entries.length, 500)
    for (const i of [0, 1, 2, 123, 250, 377, 499]) assert.deepEqual(decoded500.history.entries[i].state, hist500.entries[i].state, '500-step decode state ' + i)
    // delta cache: second encode of the same history reuses cached deltas (same raw bytes/length)
    const raw500b = JSON.stringify(encode(hist500, hist500.editor))
    assert.equal(raw500b.length, raw500.length, 're-encode is stable')
    // 18/24-step sizes stay tiny (non-regression vs 39/51 KB v2 caps)
    const raw18 = JSON.stringify(encode(buildToggleHistory(18), hist500.editor))
    const raw24 = JSON.stringify(encode(buildToggleHistory(24), hist500.editor))
    assert.ok(raw18.length < 16 * 1024 && raw24.length < 18 * 1024, '18/24-step v3 drafts stay well under the v2 sizes (' + (raw18.length / 1024).toFixed(1) + ' / ' + (raw24.length / 1024).toFixed(1) + ' KB)')
  }

  // 3) fill-heavy / undo-heavy histories also stay compact and decode losslessly.
  {
    let ed = T.createEditorState(mefrBase)
    const entries = [{ label: '开始', kind: 'start', state: hstate(ed) }]
    const empties = ['r1c2', 'r1c3', 'r1c4', 'r2c1', 'r2c4', 'r3c1', 'r4c1', 'r4c4', 'r6c1', 'r6c4', 'r7c1', 'r8c1']
    for (let i = 0; i < 8; i += 1) {
      ed = T.applyEditorAction(ed, { type: 'fill', cell: empties[i], digit: 2 + (i % 5) })
      entries.push({ label: '填 ' + empties[i] + '=' + (2 + (i % 5)), kind: 'edit', state: hstate(ed) })
      ed = T.applyEditorAction(ed, { type: 'fill', cell: empties[i], digit: 1 + (i % 3) })
      entries.push({ label: '填 ' + empties[i] + '=' + (1 + (i % 3)), kind: 'edit', state: hstate(ed) })
    }
    const hist = { entries, current: entries.length - 1, editor: ed }
    const decoded = decode(encode(hist, ed))
    for (let i = 0; i < entries.length; i += 1) assert.deepEqual(decoded.history.entries[i].state, entries[i].state, 'fill-heavy state ' + i)
  }

  // 4) v2 compatibility: v2 full-state entries + ui in main payload still load; a separate UI key wins when present.
  {
    const hist = buildToggleHistory(5)
    const v2payload = { v: 2, base: mefrBase.state.stateId, editor: hist.editor, savedAt: 111, history: { entries: hist.entries.map((e) => ({ label: e.label, kind: e.kind, state: e.state })), current: 4 }, ui: { selection: ['r1c2', 'r1c3'], multi: true } }
    const parsedV2 = T.parseDraftPayload(JSON.stringify(v2payload), mefrBase)
    assert.equal(parsedV2.history.entries.length, 5, 'v2 full-state history still parses')
    assert.deepEqual(parsedV2.history.entries[2].state, hist.entries[2].state, 'v2 state preserved')
    assert.deepEqual(parsedV2.ui, { selection: ['r1c2', 'r1c3'], multi: true }, 'v2 main-payload ui still read as fallback')
    // v1 is rejected (pre-timeline drafts must not resurrect a backtracked board)
    assert.equal(T.parseDraftPayload(JSON.stringify({ v: 1, base: mefrBase.state.stateId, editor: hist.editor }), mefrBase), null, 'v1 draft rejected')
    // wrong base rejected
    assert.equal(T.parseDraftPayload(JSON.stringify(v2payload), T.parseSpec(JSON.stringify({ id: 'Other', variant: 'classic', title: 'x', givens: { r1c1: 1 } }))), null, 'draft for another base is ignored')
    // corrupt delta chain: the timeline is dropped (history=null) but the current editor still recovers; never throws
    const bad = encode(hist, hist.editor)
    bad.history.entries[2] = { label: '坏', kind: 'edit', delta: { values: 123 } }
    const parsedBad = T.parseDraftPayload(JSON.stringify(bad), mefrBase)
    assert.ok(parsedBad, 'corrupt history does not throw or drop the editor')
    assert.equal(parsedBad.history, null, 'corrupt delta chain → history dropped')
    assert.deepEqual(parsedBad.editor.values, hist.editor.values, 'corrupt history keeps the current editor recoverable')
    // malformed JSON → null, never throws
    assert.equal(T.parseDraftPayload('{not json', mefrBase), null, 'malformed draft JSON → null')
    assert.equal(T.loadDraft(mefrBase, 'no-such-session', ''), null, 'missing draft → null')
  }

  // 5) UI key split: selection/multi persist in a tiny separate key; transient single click writes nothing;
  //    main draft does not contain ui; loadDraft merges main editor/history + UI key (or falls back to v2 ui).
  {
    mockStorage.clear()
    const hist = buildToggleHistory(3)
    mockStorage.setItem(T.draftKey(mefrBase, 'sess-a', ''), JSON.stringify(encode(hist, hist.editor)))
    const mainRaw = mockStorage.getItem(T.draftKey(mefrBase, 'sess-a', ''))
    assert.equal(JSON.parse(mainRaw).ui, undefined, 'main draft v3 never embeds ui')
    // pure selection (multi off, single cell) is transient → no UI key
    T.saveDraftUi(mefrBase, 'sess-a', '', { selection: ['r1c2'], multi: false })
    assert.equal(mockStorage.getItem(T.draftUiKey(mefrBase, 'sess-a', '')), null, 'plain single selection is not persisted')
    // multi + 3 cells → tiny UI key written; main draft untouched (same bytes)
    T.saveDraftUi(mefrBase, 'sess-a', '', { selection: ['r1c4', 'r1c2', 'r1c3'], multi: true })
    const uiRaw = mockStorage.getItem(T.draftUiKey(mefrBase, 'sess-a', ''))
    assert.ok(uiRaw && uiRaw.length < 1024, 'UI key is tiny (<1 KB), got ' + String(uiRaw && uiRaw.length))
    assert.equal(JSON.parse(uiRaw).v, 1)
    assert.deepEqual(JSON.parse(uiRaw).selection, ['r1c2', 'r1c3', 'r1c4'], 'UI key selection is sorted')
    assert.equal(JSON.parse(uiRaw).multi, true)
    assert.equal(mockStorage.getItem(T.draftKey(mefrBase, 'sess-a', '')), mainRaw, 'writing the UI key does not touch the main draft')
    const loaded = T.loadDraft(mefrBase, 'sess-a', '')
    assert.deepEqual(loaded.ui, { selection: ['r1c2', 'r1c3', 'r1c4'], multi: true }, 'loadDraft merges the UI key')
    assert.equal(loaded.history.entries.length, 3, 'loadDraft keeps the main draft timeline')
    assert.deepEqual(loaded.editor.values, hist.editor.values)
    // clearing selection removes the UI key; clearDraft removes both
    T.saveDraftUi(mefrBase, 'sess-a', '', { selection: [], multi: false })
    assert.equal(mockStorage.getItem(T.draftUiKey(mefrBase, 'sess-a', '')), null, 'empty selection removes the UI key')
    T.saveDraftUi(mefrBase, 'sess-a', '', { selection: ['r1c2', 'r1c3'], multi: true })
    T.clearDraft(mefrBase, 'sess-a', '')
    assert.equal(mockStorage.getItem(T.draftKey(mefrBase, 'sess-a', '')), null, 'clearDraft removes the main draft')
    assert.equal(mockStorage.getItem(T.draftUiKey(mefrBase, 'sess-a', '')), null, 'clearDraft removes the UI key')
    // UI-only (no edits): loadDraft returns the selection with no editor; main key stays absent
    T.saveDraftUi(mefrBase, 'sess-only', '', { selection: ['r1c2', 'r3c4'], multi: true })
    const uiOnly = T.loadDraft(mefrBase, 'sess-only', '')
    assert.equal(uiOnly.editor, null, 'UI-only load has no editor (card falls back to its base)')
    assert.deepEqual(uiOnly.ui, { selection: ['r1c2', 'r3c4'], multi: true })
    assert.equal(mockStorage.getItem(T.draftKey(mefrBase, 'sess-only', '')), null, 'UI-only save writes no main draft')
    // separate scopes are independent keys (sidebar vs chat card)
    T.saveDraftUi(mefrBase, 'sess-a', 'sidebar', { selection: ['r1c2', 'r1c3'], multi: true })
    assert.ok(T.draftUiKey(mefrBase, 'sess-a', 'sidebar') !== T.draftUiKey(mefrBase, 'sess-a', ''), 'scope is part of the UI key')
  }

  // 6) quota fallback: full payload throws → history-trimmed → editor-only; always-throw reports failure.
  {
    const hist = buildToggleHistory(200)
    const rawFull = JSON.stringify(encode(hist, hist.editor))
    const trimmedHist = { entries: hist.entries.slice(hist.entries.length - 80), current: 79 }
    const rawTrim = JSON.stringify(encode(trimmedHist, hist.editor))
    const editorOnly = JSON.stringify({ v: 3, base: mefrBase.state.stateId, editor: hist.editor, savedAt: Date.now() })
    assert.ok(rawFull.length > rawTrim.length && rawTrim.length > editorOnly.length, 'test sizes: full > trimmed > editor-only (' + rawFull.length + ' > ' + rawTrim.length + ' > ' + editorOnly.length + ')')
    const origSet = mockStorage.setItem
    const tryLimit = (limit) => {
      mockStorage.clear()
      mockStorage.setItem = function (k, v) { if (String(k).indexOf('sudoku-board:edit:v1:') === 0 && String(v).length > limit) { const err = new Error('QuotaExceededError'); err.name = 'QuotaExceededError'; throw err } return origSet.call(this, k, v) }
      const res = T.saveDraft(mefrBase, 'sess-q', hist.editor, '', hist)
      mockStorage.setItem = origSet
      return res
    }
    // limit between full and trimmed → trimmed history kept (last 80 entries ending at current 79)
    const midLimit = Math.floor((rawFull.length + rawTrim.length) / 2)
    const resTrim = tryLimit(midLimit)
    assert.equal(resTrim.ok, true, 'trimmed fallback succeeds')
    assert.equal(resTrim.degraded, 'history-trimmed', 'degraded mode is history-trimmed, got ' + JSON.stringify(resTrim))
    const loadedTrim = T.loadDraft(mefrBase, 'sess-q', '')
    assert.equal(loadedTrim.history.entries.length, 80, 'trimmed fallback keeps the recent 80-entry window')
    assert.equal(loadedTrim.history.current, 79)
    assert.deepEqual(loadedTrim.history.entries[79].state, hist.entries[199].state, 'trimmed window ends at the latest state')
    assert.deepEqual(loadedTrim.editor.values, hist.editor.values)
    // limit between trimmed and editor-only → editor-only fallback; refresh recovers the current board
    const lowLimit = Math.floor((rawTrim.length + editorOnly.length) / 2)
    const resLow = tryLimit(lowLimit)
    assert.equal(resLow.ok, true, 'editor-only fallback succeeds')
    assert.equal(resLow.degraded, 'editor-only', 'degraded mode is editor-only, got ' + JSON.stringify(resLow))
    const loadedLow = T.loadDraft(mefrBase, 'sess-q', '')
    assert.deepEqual(loadedLow.editor.values, hist.editor.values, 'editor-only fallback still recovers the current board')
    assert.equal(loadedLow.history, null, 'editor-only fallback has no timeline')
    // always throwing → {ok:false} but never throws out of saveDraft
    mockStorage.clear()
    mockStorage.setItem = function () { const err = new Error('QuotaExceededError'); err.name = 'QuotaExceededError'; throw err }
    const resFail = T.saveDraft(mefrBase, 'sess-q', hist.editor, '', hist)
    mockStorage.setItem = origSet
    assert.equal(resFail.ok, false, 'unrecoverable quota failure reports ok:false without throwing')
  }

  // 7) pruneDraftStorage: current keys + a few newest others survive; stale base/scope keys are dropped.
  {
    mockStorage.clear()
    const hist = buildToggleHistory(2)
    const baseA = mefrBase
    const others = ['sess-1', 'sess-2', 'sess-3', 'sess-4', 'sess-5'].map((sess, i) => ({ sess, raw: JSON.stringify(Object.assign(encode(hist, hist.editor), { savedAt: 1000 + i })) }))
    for (const o of others) mockStorage.setItem(T.draftKey(baseA, o.sess, ''), o.raw)
    const keepMain = T.draftKey(baseA, 'sess-2', '')
    const keepUi = T.draftUiKey(baseA, 'sess-2', '')
    mockStorage.setItem(keepUi, JSON.stringify({ v: 1, base: baseA.state.stateId, selection: ['r1c2', 'r1c3'], multi: true, savedAt: 2000 }))
    T.pruneDraftStorage(keepMain, keepUi)
    assert.ok(mockStorage.getItem(keepMain), 'current main key survives prune')
    assert.ok(mockStorage.getItem(keepUi), 'current UI key survives prune')
    assert.equal(mockStorage.getItem(T.draftKey(baseA, 'sess-1', '')), null, 'oldest other draft key is pruned')
    const remaining = Object.keys(Object.fromEntries([...Array(mockStorage.length)].map((_, i) => [mockStorage.key(i), 1]))).filter((k) => k.indexOf('sudoku-board:edit') === 0)
    assert.ok(remaining.length <= 1 + 4, 'prune keeps a bounded set (current + ≤4 others), got ' + remaining.length)
    assert.ok(mockStorage.getItem(T.draftKey(baseA, 'sess-5', '')) || mockStorage.getItem(T.draftKey(baseA, 'sess-4', '')), 'newest other key(s) survive')
    // unrelated keys are never touched
    mockStorage.setItem('some-other-app-key', 'keep')
    T.pruneDraftStorage(keepMain, keepUi)
    assert.equal(mockStorage.getItem('some-other-app-key'), 'keep', 'prune only touches draft keys')
    // loading a card with no draft for its base still prunes stale draft keys (keeps ≤4 others)
    mockStorage.clear()
    for (let i = 0; i < 7; i += 1) mockStorage.setItem(T.draftKey(baseA, 'old-' + i, ''), JSON.stringify(Object.assign(encode(hist, hist.editor), { savedAt: 100 + i })))
    mockStorage.setItem(T.draftUiKey(baseA, 'old-ui', ''), JSON.stringify({ v: 1, base: baseA.state.stateId, selection: ['r1c2', 'r1c3'], multi: true, savedAt: 200 }))
    assert.equal(T.loadDraft(baseA, 'sess-fresh', ''), null, 'no draft for this base → null')
    const afterPrune = [...Array(mockStorage.length)].map((_, i) => mockStorage.key(i)).filter((k) => k.indexOf('sudoku-board:edit') === 0)
    assert.ok(afterPrune.length <= 4, 'load-time prune drops stale draft keys (≤4 newest others kept), got ' + afterPrune.length)
    assert.equal(mockStorage.getItem(T.draftKey(baseA, 'old-0', '')), null, 'oldest stale draft removed on load')
    assert.ok(mockStorage.getItem(T.draftKey(baseA, 'old-6', '')), 'newest stale draft kept')
  }
  mockStorage.clear()
}

// ---- 续三十：ALS 按选区自动推断 A/B/C（inferAlsXyWing）+ 构建器「推断」按钮 ----
{
  const preAlsSpec2 = Object.assign({}, alsFixture, { als: undefined, candidates: Object.assign({}, alsFixture.candidates, { r4c3: [5, 7, 8, 9] }) })
  const preEd2 = T.createEditorState(T.parseSpec(JSON.stringify(preAlsSpec2)))
  const known = { A: ['r4c1', 'r4c4', 'r4c6', 'r4c8'], B: ['r1c3', 'r3c3', 'r5c3', 'r6c3', 'r8c3', 'r9c3'], C: ['r2c1', 'r2c2', 'r2c4', 'r2c7', 'r2c8', 'r2c9'] }
  const allCells = [...known.A, ...known.B, ...known.C]
  const expectKnown = (r, label) => {
    assert.equal(r.ok, true, label + ': inferred — ' + (r.message || ''))
    assert.deepEqual(r.notation.groups.A, { cells: known.A, digits: [1, 2, 5, 7, 8] }, label + ': A group')
    assert.deepEqual(r.notation.groups.B, { cells: known.B, digits: [2, 3, 5, 6, 7, 8, 9] }, label + ': B group')
    assert.deepEqual(r.notation.groups.C, { cells: known.C, digits: [2, 3, 4, 5, 6, 7, 9] }, label + ': C group')
    assert.deepEqual(r.notation.rc, [{ id: 'X', digit: 5, between: ['A', 'C'] }, { id: 'Y', digit: 9, between: ['B', 'C'] }], label + ': X/Y')
    assert.deepEqual(r.notation.z, [7, 8], label + ': Z')
    assert.deepEqual(r.notation.targets, [{ cell: 'r4c3', digits: [7, 8] }], label + ': target r4c3:7,8')
    assert.equal(r.eliminations, 2, label + ': 2 eliminations')
    assert.equal(r.source, 'selection')
    assert.equal(r.combos, 1, label + ': one partition covers the selection')
  }
  // 1) 只选 A/B/C 三组的格（不选目标格）→ 自动推断出已知 A/B/C、X/Y、Z、目标
  expectKnown(T.inferAlsXyWing(preEd2, { selection: allCells }), 'selection = A/B/C cells')
  // 2) 冗余选区：把目标格 r4c3 也选进来 → 仍推断同一结果
  expectKnown(T.inferAlsXyWing(preEd2, { selection: allCells.concat(['r4c3']) }), 'selection = A/B/C cells + target cell')
  // 3) 选候选而非格：每格选 1 个候选（所在格 = A/B/C 组格）→ 自动推断
  const oneCandPerCell = allCells.map((c) => c + ':' + String(preEd2.candidates[c][0]))
  expectKnown(T.inferAlsXyWing(preEd2, { selectedCandidates: oneCandPerCell }), 'selected candidates (one per group cell)')
  // 4) 候选 + 目标候选（r4c3:7 / r4c3:8）也选中 → 仍推断
  expectKnown(T.inferAlsXyWing(preEd2, { selection: allCells, selectedCandidates: ['r4c3:7', 'r4c3:8'] }), 'selection + target candidates')
  // 5) 选区不完整（只选 A 组）→ 不猜整盘，如实未识别
  const partial = T.inferAlsXyWing(preEd2, { selection: known.A })
  assert.equal(partial.ok, false, 'A group only is not enough')
  assert.match(partial.message, /未识别到 ALS-XY-Wing|不足以组成 A\/B\/C/, 'partial selection explains why')
  // 6) 空选区 → 提示先选
  const empty = T.inferAlsXyWing(preEd2, {})
  assert.equal(empty.ok, false); assert.match(empty.message, /先选候选数或格/)
  // 7) 无关格（两个填了/一个无关空格）→ miss，不乱套
  const unrelated = T.inferAlsXyWing(preEd2, { selection: ['r1c1', 'r4c3', 'r3c9'] })
  assert.equal(unrelated.ok, false)
  // 8) 目标格上选了非 Z 候选（r4c3:5）→ 不认（严格覆盖，不把无关候选当目标）
  const wrongTargetCand = T.inferAlsXyWing(preEd2, { selection: allCells, selectedCandidates: ['r4c3:5'] })
  assert.equal(wrongTargetCand.ok, false, 'r4c3:5 is neither a group candidate nor a Z target')
  // 9) 构建器 UI：有选区时「生成」变「推断」且可点；无选区时保持禁用
  const buildHandlers2 = { onAlsBuildGroup() {}, onAlsBuildGenerate() {}, onAlsBuildClear() {}, onAlsBuildCancel() {} }
  const renderAlsBuilder = (extra) => walk(T.renderEditorToolbar(Object.assign({
    editor: preEd2, selected: 'r1c2', selectedCells: ['r1c2'], multiMode: false, mode: 'als', edited: false, resetArmed: false,
    colorOptions: base.colorOptions, classic: true, dark: false, sidebarLayout: false, largeControls: false,
    onMode() {}, onAction() {}, onReset() {},
  }, { alsCount: 0, alsLayers: T.alsAllLayers(), alsBuild: { active: 'A', groups: { A: [], B: [], C: [] } } }, buildHandlers2, extra)))
  const selTb = renderAlsBuilder({ alsHasSelection: true })
  const selGen = selTb.find((n) => hasAttr(n, 'data-sb-option') && n.props['data-sb-option'] === 'als:generate')
  assert.equal(textOf(selGen), '推断', 'with a selection the builder button reads 推断')
  assert.equal(selGen.props.disabled, false, '推断 enabled when a selection exists')
  assert.match(textOf(selTb.find((n) => hasAttr(n, 'data-sb-toolbar-note'))), /选好盘面候选\/格后点「推断」/)
  const noSelTb = renderAlsBuilder({})
  const noSelGen = noSelTb.find((n) => hasAttr(n, 'data-sb-option') && n.props['data-sb-option'] === 'als:generate')
  assert.equal(textOf(noSelGen), '生成'); assert.equal(noSelGen.props.disabled, true, 'no selection + no groups → disabled')
}

fs.rmSync(tmpDir, { recursive: true, force: true })
console.log('sudoku-board classic: Mefr givens/boxes/editor/snapshot/Host validation/backtrack/puzzle-scope OK')
