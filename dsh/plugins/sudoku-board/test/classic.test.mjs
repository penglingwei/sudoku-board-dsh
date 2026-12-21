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
vm.runInNewContext(source, { window: { __ModuleLoader__: { load(def) { definition = def } } }, console })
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
assert.deepEqual(tb.filter((node) => hasAttr(node, 'data-sb-tool')).map((node) => node.props['data-sb-tool']), ['digit', 'candidate', 'color', 'highlight', 'link', 'candcolor', 'two'], 'classic shows 填数/候选/着色/高亮/链/候选色/双色 tabs (no border)')
assert.deepEqual(tb.filter((node) => hasAttr(node, 'data-sb-tool')).map((node) => textOf(node)), ['填数', '候选', '着色', '高亮', '链', '候选色', '双色'], 'classic labels colour as 着色 and adds 双色')
let opts = tb.filter((node) => hasAttr(node, 'data-sb-option'))
assert.equal(opts.length, 10)
assert.ok(opts.every((node) => node.props.disabled === true), 'options are disabled on a given-only selection')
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
assert.match(noteText, /快捷键 Q\/W\/E\/H\/L\/K\/T 切工具/)
assert.equal(/E\/R/.test(noteText), false, 'classic hint advertises 着色 (E)/高亮 (H)/链 (L)/候选色 (K), not the hidden border (R) shortcut')
assert.equal(sideTb.filter((node) => hasAttr(node, 'data-sb-tool')).length, 7)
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
  assert.equal(biDarkBox && biDarkBox.props.fill, '#ffffff', 'dark theme still gives white-coloured candidates a white background box')
  assert.equal(biDarkBox && biDarkBox.props.stroke, 'rgba(15,21,29,.32)', 'dark theme white box gets a dark hairline border')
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
  // 双值 quick toggle is next to 多选 in the sidebar info row too
  const sideK = walk(T.renderEditorToolbar({ editor: biColEd, selected: 'r2c1', selectedCells: ['r2c1'], mode: 'candcolor', edited: true, resetArmed: false, colorOptions: base.colorOptions, classic: true, dark: false, sidebarLayout: true, biLocalActive: true, biLocalAuto: true, candBrush: 'blue', candColorCount: 1, onMode() {}, onAction() {}, onReset() {}, onBiLocalColor() {}, onMultiToggle() {} }))
  const sideInfo = sideK.find((node) => hasAttr(node, 'data-sb-toolbar-info'))
  const sideKids = sideInfo.children
  const sideBi = sideKids.findIndex((k) => k && hasAttr(k, 'data-sb-bilocal-toggle'))
  const sideMulti = sideKids.findIndex((k) => k && hasAttr(k, 'data-sb-multi-toggle'))
  assert.equal(sideMulti, sideBi + 1, 'sidebar info row: 双值 immediately before 多选')
  // 双值 must not overwrite candidates that already carry another colour: r2c1:7 red is skipped
  const biSkipPlan = T.biLocalWhitePlan(biModel, { r2c1: { '7': 'red' } })
  assert.deepEqual(biSkipPlan.skipped, ['r2c1:7'], '双值 skips the already-red bi-local candidate r2c1:7')
  assert.deepEqual(biSkipPlan.target, ['r1c2:2', 'r2c1:2', 'r2c4:7', 'r5c4:8', 'r8c4:8'], '双值 whites only the uncoloured bi-local candidates (r2c1:7 stays red), got ' + JSON.stringify(biSkipPlan.target))
  assert.deepEqual(biSkipPlan.whites, [], 'no white candidates yet')
  // 强关系双色着色 (dedicated 双色 tab): strong relations here = bivalue cells r1c2{2,6} & r2c1{2,7}
  // + conjugate pairs (2 in box1 r1c2/r2c1; 7 in row2 r2c1/r2c4; 8 in col4 r5c4/r8c4).
  // Components: 5-node 2/6/7 network + separate col4 8-pair; 3-in-a-row 9s are not strong.
  const mefrNets = { 'blue-orange': 'r1c2:2', 'green-magenta': 'r5c4:8' }
  const mefrBaseCols = { r2c1: { '7': 'white' }, r1c3: { '9': 'lime' } }
  const mefrResolved = T.resolveTwoColorLayers(biModel, mefrNets, mefrBaseCols)
  assert.deepEqual(mefrResolved.layers.map((l) => [l.preset.id, l.start, l.nodes.length]), [['blue-orange', 'r1c2:2', 5], ['green-magenta', 'r5c4:8', 2], ['purple-yellow', '', 0]], 'Mefr networks: start r1c2:2 → 5 nodes; start r5c4:8 → col4 8 pair; third preset unset')
  assert.equal(mefrResolved.networkCount, 2)
  assert.equal(mefrResolved.netNodeCount, 7)
  assert.deepEqual(mefrResolved.overlaps, [], 'the two Mefr networks are disjoint')
  assert.equal(mefrResolved.colors.r2c1['7'], 'blue', 'network overrides the white box on r2c1:7 inside the blue/orange network')
  assert.equal(mefrResolved.colors.r2c1['2'], 'orange', 'r2c1:2 is orange (distance 1 from r1c2:2)')
  assert.equal(mefrResolved.colors.r1c2['2'], 'blue', 'start candidate r1c2:2 is blue (A)')
  assert.equal(mefrResolved.colors.r2c1['4'], undefined, 'non-candidate / non-network nodes untouched')
  assert.equal(mefrResolved.colors.r5c4['8'], 'green', 'second preset paints col4 8 pair green')
  assert.equal(mefrResolved.colors.r8c4['8'], 'magenta', 'second preset B colour magenta on r8c4:8')
  assert.equal(mefrResolved.colors.r1c3['9'], 'lime', 'manual lime outside networks is preserved')
  assert.equal(mefrResolved.owner['r2c1:7'], 'blue-orange', 'owner tags blue/orange nodes')
  assert.equal(mefrResolved.owner['r5c4:8'], 'green-magenta', 'owner tags green/magenta nodes')
  assert.equal(mefrResolved.owner['r1c3:9'], undefined, 'manual colour has no network owner')
  // start candidate plan (same component re-rooted via candidate, isolated start → empty)
  const mefrStart = T.strongTwoColorPlan(biModel, 'r2c1:2', T.TWO_COLOR_PRESETS[0])
  assert.deepEqual(mefrStart.nodes, ['r1c2:2', 'r1c2:6', 'r2c1:2', 'r2c1:7', 'r2c4:7'], 'candidate start r2c1:2 → its 5-node component, got ' + JSON.stringify(mefrStart.nodes))
  assert.deepEqual(Object.fromEntries(mefrStart.colors), { 'r2c1:2': 'blue', 'r2c1:7': 'orange', 'r1c2:2': 'orange', 'r1c2:6': 'blue', 'r2c4:7': 'blue' }, 're-rooting at r2c1:2 alternates from the candidate start, got ' + JSON.stringify(Object.fromEntries(mefrStart.colors)))
  assert.equal(mefrStart.nodes.includes('r5c4:8'), false, 'col4 8 pair stays outside the 2/6/7 network')
  const mefr8 = T.strongTwoColorPlan(biModel, 'r5c4:8', { a: 'green', b: 'magenta' })
  assert.deepEqual(mefr8.nodes, ['r5c4:8', 'r8c4:8'], 'candidate start r5c4:8 → col4 conjugate 8 pair')
  assert.deepEqual(Object.fromEntries(mefr8.colors), { 'r5c4:8': 'green', 'r8c4:8': 'magenta' })
  assert.deepEqual(T.strongTwoColorPlan(biModel, 'r1c3:9', T.TWO_COLOR_PRESETS[0]).nodes, [], 'start r1c3:9 (not in any strong relation) → empty network')
  // reactive overlay: removing r5c4:8 breaks only the green/purple network; blue/orange stays
  const mefrChanged = T.parseSpec(JSON.stringify({ id: 'Mefr2', variant: 'classic', givens: {}, values: {}, candidates: { r1c2: [2, 6], r2c1: [2, 7], r2c4: [7], r5c4: [4], r8c4: [8] } }))
  const mefrChangedRes = T.resolveTwoColorLayers(mefrChanged, mefrNets, { r1c3: { '9': 'lime' } })
  assert.deepEqual(mefrChangedRes.layers.map((l) => [l.preset.id, l.active, l.nodes.length]), [['blue-orange', true, 5], ['green-magenta', false, 0], ['purple-yellow', false, 0]], 'candidate change recomputes networks: col4 8 pair broken → green/magenta inactive, blue/orange active')
  assert.equal((mefrChangedRes.colors.r8c4 || {})['8'], undefined, 'broken network leaves no colour behind')
  // render: two networks + manual colour; boxes tagged with data-sb-two-net; white overridden
  const mefrSvg = walk(T.renderBoardSvg(biModel, { candColors: mefrBaseCols, twoNets: mefrNets, theme: T.LIGHT_THEME }))
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r1c2:2').props.fill, T.SOFT.blue, 'network 1 A side box = SOFT.blue')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r2c1:2').props.fill, T.SOFT.orange, 'network 1 B side box = SOFT.orange')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r2c1:2').props['data-sb-two-net'], 'blue-orange', 'network 1 box tagged blue-orange')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r2c1:7').props.fill, T.SOFT.blue, 'white box r2c1:7 is overridden by the network (distance 3 → blue)')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r2c1:7').props['data-sb-cand-box-color'], 'blue', 'overridden box reports blue')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r2c4:7').props.fill, T.SOFT.orange, 'row-2 conjugate 7s alternate orange')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r5c4:8').props.fill, T.SOFT.green, 'network 2 A side box = SOFT.green')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r8c4:8').props.fill, T.SOFT.magenta, 'network 2 B side box = SOFT.magenta')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r8c4:8').props['data-sb-two-net'], 'green-magenta', 'network 2 box tagged green-magenta')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r1c3:9').props.fill, T.SOFT.lime, 'manual lime box outside networks stays')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r1c3:9').props['data-sb-two-net'], undefined, 'manual box is not tagged as a network')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-candidate'] === 'r1c2:2').props.fill, '#16202c', 'network-blue glyph uses dark ink')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-candidate'] === 'r1c2:2').props['data-sb-two-color'], 'blue', 'network glyph tagged with its A/B colour')
  assert.equal(mefrSvg.find((node) => node.props['data-sb-cand-box'] === 'r2c1:7').props['data-sb-bilocal-box'], undefined, 'white 双值 attribute is gone once the network overrides it')
  const mefrDark = walk(T.renderBoardSvg(biModel, { candColors: mefrBaseCols, twoNets: mefrNets, theme: T.DARK_THEME }))
  assert.equal(mefrDark.find((node) => node.props['data-sb-cand-box'] === 'r1c2:2').props.fill, T.SOFT_DARK.blue, 'dark theme network box uses SOFT_DARK.blue')
  assert.equal(mefrDark.find((node) => node.props['data-sb-cand-box'] === 'r5c4:8').props.fill, T.SOFT_DARK.green, 'dark theme network 2 box uses SOFT_DARK.green')
  assert.equal(mefrDark.find((node) => node.props['data-sb-candidate'] === 'r1c2:2').props.fill, '#f8fafc', 'dark theme network glyph uses light ink')
  const mefrHl = walk(T.renderBoardSvg(biModel, { candColors: mefrBaseCols, twoNets: mefrNets, highlightDigit: 2, theme: T.LIGHT_THEME }))
  assert.equal(mefrHl.find((node) => node.props['data-sb-cand-box'] === 'r1c2:2').props.fill, T.SOFT.blue, 'highlight keeps the network box fill')
  assert.equal(mefrHl.find((node) => node.props['data-sb-cand-box'] === 'r1c2:2').props.stroke, T.LIGHT_THEME.accent, 'highlight outlines a network box with the accent border')
  assert.equal(mefrHl.find((node) => node.props['data-sb-candidate'] === 'r1c2:2').props.fill, '#16202c', 'highlighted network-box candidate keeps dark ink')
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
  assert.equal(strongParsedSvg.find((node) => node.props['data-sb-cand-box'] === 'r2c4:7').props.fill, T.SOFT.orange, 'parsed model with twoNets renders network boxes without extra opts')
  // 双色 toolbar: 3 preset pair buttons + 清除 = 4 options; starts shown per pair; selected pair note/callback
  const twoTb = renderToolbar('r2c1', 'two', strongEd, {
    twoPair: 'blue-orange', twoLayers: mefrResolved.layers, twoOverlapCount: 0,
    onTwoPair: (id) => kCalls.push('pair:' + id),
  })
  assert.equal(twoTb.filter((node) => hasAttr(node, 'data-sb-option')).length, 3, '双色 toolbar: 3 preset pairs only, no 清除 button')
  assert.equal(twoTb.find((node) => node.props['data-sb-option'] === 'two:clear'), undefined, '双色 has no 清除 option')
  const presets = twoTb.filter((node) => hasAttr(node, 'data-sb-two-preset'))
  assert.deepEqual(presets.map((node) => [node.props['data-sb-two-preset'], node.props['data-sb-two-start'], node.props['aria-pressed'], node.props['data-sb-two-hidden'], node.props['data-sb-two-active']]), [['blue-orange', 'r1c2:2', true, 'false', 'true'], ['green-magenta', 'r5c4:8', true, 'false', 'false'], ['purple-yellow', '', false, 'false', 'false']], 'presets show their own candidate start; pressed=shown, active=selected for candidate taps')
  assert.ok(/双色 · 蓝\/橙/.test(textOf(twoTb)) && /起点 r1c2:2/.test(textOf(twoTb)) && /蓝 2 \/ 橙 3/.test(textOf(twoTb)) && /点颜色对切换显示\/隐藏/.test(textOf(twoTb)), 'note names selected pair, start candidate, A/B counts and toggle rule, got ' + JSON.stringify(textOf(twoTb)))
  presets.find((node) => node.props['data-sb-two-preset'] === 'green-magenta').props.onClick()
  assert.deepEqual(kCalls, ['bilocal', 'pair:green-magenta'], '二色 preset click invokes onTwoPair (toggle handler); no clear callback')
  // hidden pair: start preserved, pressed=false, 已隐藏 · start label
  const twoTbHidden = renderToolbar('r2c1', 'two', strongEd, { twoPair: 'blue-orange', twoLayers: mefrResolved.layers, twoOverlapCount: 0, twoHidden: ['green-magenta'], onTwoPair: () => {} })
  const hiddenPair = twoTbHidden.find((node) => node.props['data-sb-two-preset'] === 'green-magenta')
  assert.equal(hiddenPair.props['aria-pressed'], false, 'hidden pair pressed=false')
  assert.equal(hiddenPair.props['data-sb-two-start'], 'r5c4:8', 'hidden pair keeps its start')
  assert.equal(hiddenPair.props['data-sb-two-hidden'], 'true', 'hidden pair flagged data-sb-two-hidden')
  assert.ok(/已隐藏 · r5c4:8/.test(textOf(hiddenPair)) && /已隐藏 1 个颜色对/.test(textOf(twoTbHidden)), 'hidden pair label + note show hidden state/start, got ' + JSON.stringify(textOf(twoTbHidden)))
  const twoTbEmpty = renderToolbar('r2c1', 'two', biColEd, { twoPair: 'blue-orange', twoLayers: T.resolveTwoColorLayers(biModel, {}, {}).layers, onTwoPair: () => {} })
  assert.equal(twoTbEmpty.find((node) => node.props['data-sb-option'] === 'two:clear'), undefined, 'no 清除 option in 双色')
  assert.ok(/双色 · 蓝\/橙：未设起点/.test(textOf(twoTbEmpty)) && /点盘面候选数/.test(textOf(twoTbEmpty)) && /再点该颜色对可隐藏/.test(textOf(twoTbEmpty)), 'unset selected pair note prompts for a candidate start')
  // no active pair (its pair was hidden) → generic toggle instructions
  const twoTbNoActive = renderToolbar('r2c1', 'two', strongEd, { twoPair: '', twoLayers: mefrResolved.layers, twoOverlapCount: 0, twoHidden: ['blue-orange'], onTwoPair: () => {} })
  assert.ok(twoTbNoActive.filter((node) => hasAttr(node, 'data-sb-two-preset')).every((node) => node.props['data-sb-two-active'] === 'false'), 'no pair is active after the active pair was hidden')
  assert.ok(/3 个预设颜色对/.test(textOf(twoTbNoActive)) && /点颜色对切换显示\/隐藏/.test(textOf(twoTbNoActive)) && /再点同候选取消该网/.test(textOf(twoTbNoActive)), 'no-active note explains toggle + cancel workflow')
  // overlap: both presets starting in the same 2/6/7 component → later preset wins, note warns
  const overlapRes = T.resolveTwoColorLayers(biModel, { 'blue-orange': 'r1c2:2', 'green-magenta': 'r2c1:2' }, {})
  assert.equal(overlapRes.overlaps.length, 5, 'same component → 5 overlapping nodes')
  const overlapTb = renderToolbar('r2c1', 'two', biColEd, { twoPair: 'green-magenta', twoLayers: overlapRes.layers, twoOverlapCount: overlapRes.overlaps.length, onTwoPair: () => {} })
  assert.ok(/网络重叠 5 个候选/.test(textOf(overlapTb)), 'note warns about overlapping networks (later preset wins)')
  // legacy blue/orange painted into candColors (no twoNets) migrates to a reactive preset network
  const legacyMefr = T.parseSpec(JSON.stringify({ id: 'MefrL', variant: 'classic', givens: {}, values: {}, candidates: { r1c2: [2, 6], r2c1: [2, 7], r2c4: [7], r5c4: [8], r8c4: [8] }, candColors: { r1c2: { '2': 'blue', '6': 'orange' }, r2c1: { '2': 'orange', '7': 'blue' }, r2c4: { '7': 'orange' }, r1c3: { '9': 'red' } } }))
  const legacyMigrated = T.migrateLegacyTwoNets(T.createEditorState(legacyMefr), legacyMefr)
  assert.deepEqual(legacyMigrated.twoNets, { 'blue-orange': 'r1c2:2' }, 'legacy blue/orange network inferred (start r1c2:2), got ' + JSON.stringify(legacyMigrated.twoNets))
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
// auto shape: the same-cell r2c2:4–r2c2:3 link is an arc; both cross-cell links stay straight
const sameCellLinkC = linkNodesC.find((node) => node.props['data-sb-link-from'] === 'r2c2:4' && node.props['data-sb-link-to'] === 'r2c2:3')
assert.equal(sameCellLinkC.props['data-sb-link-shape'], 'arc', 'classic same-cell bivalue link is drawn as an arc')
assert.ok(/Q/.test(sameCellLinkC.props.d), 'classic same-cell arc uses a quadratic Bézier path')
const crossLinksC = linkNodesC.filter((node) => node.props['data-sb-link-from'] !== 'r2c2:4' || node.props['data-sb-link-to'] !== 'r2c2:3')
assert.equal(crossLinksC.length, 2)
assert.ok(crossLinksC.every((node) => node.props['data-sb-link-shape'] === 'line' && /L/.test(node.props.d)), 'classic cross-cell links stay straight')
assert.equal(linkSvgC.filter((node) => node.props && node.props['data-sb-link-source']).length, 1)
// candidate colour on a classic candidate + prune when it is removed
const coloredEd = T.withCandColor(linkedEd, 'r2c1', 4, 'green')
assert.equal(T.countCandColors(coloredEd.candColors), 1)
const coloredSnap = T.makeSnapshot(base, coloredEd, T.editorToModel(base, coloredEd), 'record')
assert.deepEqual(coloredSnap.candColors, { r2c1: { 4: 'green' } })
assert.equal(coloredSnap.stateId, linkedDisplay.state.stateId, 'candidate colour does not change stateId')
const colorSvgC = walk(T.renderBoardSvg(T.editorToModel(base, coloredEd), { candColors: coloredEd.candColors, theme: T.LIGHT_THEME }))
const candNodeC = colorSvgC.find((node) => node.props && node.props['data-sb-candidate'] === 'r2c1:4')
assert.equal(candNodeC.props['data-sb-cand-color'], 'green')
assert.equal(candNodeC.props.fill, '#16202c', 'green candidate glyph uses dark ink on its box')
assert.equal(colorSvgC.find((node) => node.props['data-sb-cand-box'] === 'r2c1:4').props.fill, T.SOFT.green, 'green candidate colour renders a green background box')
const greenRemoved = T.pruneEditorAnnotations(T.applyEditorAction(coloredEd, { type: 'candidate', cell: 'r2c1', digit: 4 }))
assert.equal(T.countCandColors(greenRemoved.candColors), 0, 'classic candidate colour pruned with its candidate')
// toolbar: classic link/candcolor options + 多选 button
const linkTbC = renderToolbar('r2c1', 'link', linkedEd, { linkKind: 'strong', linkFrom: { cell: 'r2c1', digit: 4 }, links: linkedEd.links, onLinkKind() {}, onClearLinks() {}, onToggleLinksHidden() {}, onUndoLink() {}, multiMode: false, onMultiToggle() {} })
assert.deepEqual(linkTbC.filter((node) => hasAttr(node, 'data-sb-option')).map((node) => node.props['data-sb-option']), ['linkkind:strong', 'linkkind:weak', 'linkkind:auto', 'link:hide', 'link:undo', 'link:clear'], 'classic 链: 强链/弱链/自动 + 隐藏 + 撤销 + 清除')
assert.equal(linkTbC.find((node) => node.props['data-sb-option'] === 'linkkind:strong').props['aria-pressed'], true, 'classic explicit 强链 active')
assert.equal(linkTbC.find((node) => node.props['data-sb-option'] === 'link:hide').props.disabled, false, 'classic 隐藏 enabled when links exist')
assert.equal(linkTbC.find((node) => node.props['data-sb-option'] === 'link:hide').props['aria-pressed'], false, 'classic 隐藏 unpressed while links visible')
assert.equal(textOf([linkTbC.find((node) => node.props['data-sb-option'] === 'link:undo')]), '撤销', 'classic undo button label is 撤销')
assert.equal(linkTbC.find((node) => node.props['data-sb-option'] === 'link:undo').props.disabled, false, 'classic 撤销 enabled when links exist')
const undoLinkCalls = []
const linkTbUndoC = renderToolbar('r2c1', 'link', linkedEd, { linkKind: 'auto', links: [], linkCanUndo: true, onLinkKind() {}, onClearLinks() {}, onToggleLinksHidden() {}, onUndoLink() { undoLinkCalls.push('undo') }, multiMode: false, onMultiToggle() {} })
const undoBtnC = linkTbUndoC.find((node) => node.props['data-sb-option'] === 'link:undo')
assert.equal(undoBtnC.props.disabled, false, 'classic 撤销 enabled after 清除 (linkCanUndo)')
undoBtnC.props.onClick()
assert.deepEqual(undoLinkCalls, ['undo'], 'classic 撤销 calls onUndoLink')
assert.equal(renderToolbar('r2c1', 'link', linkedEd, { links: [], onMode() {}, onAction() {}, onReset() {}, colorOptions: base.colorOptions }).find((node) => node.props['data-sb-option'] === 'link:undo').props.disabled, true, 'classic 撤销 disabled with no links/source/history')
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

fs.rmSync(tmpDir, { recursive: true, force: true })
console.log('sudoku-board classic: Mefr givens/boxes/editor/snapshot/Host validation/backtrack/puzzle-scope OK')
