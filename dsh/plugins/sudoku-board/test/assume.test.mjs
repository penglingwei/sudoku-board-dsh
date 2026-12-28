/**
 * 假设 / 试数 mode tests (client pure reducer + snapshots + toolbar/render).
 *
 * A trial is a special 填数 session: fills auto-clean peers, contradictions are
 * detected automatically, `撤销` pops one step and `撤销假设` restores the pre-trial
 * board. Fill + undo/rollback events stay in the append-only `assumptions` record
 * (they never cancel each other), which is saved in snapshots/current-card/live so
 * the agent can read what the user tried even after rolling back.
 */
import assert from 'node:assert'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const pluginDir = fileURLToPath(new URL('../', import.meta.url))
process.env.SUDOKU_BOARD_STATE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-board-assume-'))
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

const walk = (node, out = []) => {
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

// Candidate marks on column 8 (all empty col-8 cells marked) + row 1 cells used below.
const CARD = {
  id: 'Mefr', variant: 'classic', givens: seed.givens,
  candidates: {
    r1c2: [2, 4, 6, 8, 9], r1c3: [2, 6, 8, 9],
    r1c8: [2, 3, 4], r2c8: [2, 7], r4c8: [1, 8], r5c8: [9], r6c8: [1, 8], r8c8: [2, 3], r9c8: [4, 7],
  },
}
const base = T.parseSpec(JSON.stringify(CARD))
const baseStateId = base.state.stateId
const fresh = () => T.createEditorState(base)

const fill = (editor, cell, digit) => T.applyAssumptionAction(editor, { type: 'assumeFill', cell, digit })
const clear = (editor, cell) => T.applyAssumptionAction(editor, { type: 'assumeClear', cell })
const undo = (editor) => T.applyAssumptionAction(editor, { type: 'assumeUndo' })
const rollback = (editor) => T.applyAssumptionAction(editor, { type: 'assumeRollback' })
const trialOf = (editor) => T.activeAssumptionTrial(editor)
const allTrials = (editor) => T.normalizeAssumptions(editor.assumptions)
const stateIdOf = (editor) => T.editorToModel(base, editor).state.stateId

// ---- parse / normalize / export --------------------------------------------
assert.equal(typeof T.applyAssumptionAction, 'function')
assert.equal(typeof T.assumptionContradiction, 'function')
assert.deepEqual(fresh().assumptions, [], 'fresh editor has no assumption record')
assert.equal(stateIdOf(fresh()), baseStateId)

// ---- start a trial: assume r1c2=6 ------------------------------------------
let ed = fresh()
let res = fill(ed, 'r1c2', 6)
assert.equal(res.changed, true)
assert.equal(res.ok, true)
assert.match(res.message, /已开始假设 r1c2=6/)
ed = res.editor
assert.equal(ed.values.r1c2, 6)
assert.deepEqual(ed.candidates.r1c3, [2, 8, 9], 'filling 6 auto-cleans 6 from row-1 peers')
assert.equal(trialOf(ed).status, 'active')
assert.deepEqual(trialOf(ed).steps, [{ op: 'assume', cell: 'r1c2', digit: 6 }])
assert.ok(trialOf(ed).base, 'active trial keeps the pre-trial base snapshot')
assert.equal(trialOf(ed).base.values.r1c2, undefined, 'base is the board BEFORE the trial')
assert.notEqual(stateIdOf(ed), baseStateId, 'trial fills are real values → stateId changes while active')
let view = T.assumptionViewFor(ed)
assert.equal(view.active, true)
assert.deepEqual(view.cells, { r1c2: 'assume' })
assert.equal(view.contradiction, null)

// ---- derived fill inside the trial + single-step 撤销 (append-only) --------
res = fill(ed, 'r1c3', 2)
assert.equal(res.changed, true)
assert.match(res.message, /假设中填 r1c3=2（第 2 步）/)
ed = res.editor
assert.equal(ed.values.r1c3, 2)
assert.deepEqual(ed.candidates.r1c8, [3, 4], 'fill auto-cleans 2 from row-1 peers')
view = T.assumptionViewFor(ed)
assert.deepEqual(view.cells, { r1c2: 'assume', r1c3: 'derive' })
assert.deepEqual(trialOf(ed).steps.map((s) => s.op), ['assume', 'fill'])

res = undo(ed)
assert.equal(res.changed, true)
assert.match(res.message, /已撤销最后一步：填 r1c3=2（记录保留）/)
ed = res.editor
assert.equal(ed.values.r1c3, undefined, '撤销 removes the last fill from the board')
assert.deepEqual(ed.candidates.r1c3, [2, 8, 9], '撤销 restores the candidates of that step')
assert.deepEqual(ed.candidates.r1c8, [2, 3, 4])
assert.equal(ed.values.r1c2, 6, 'the assumption itself is still active')
assert.deepEqual(trialOf(ed).steps.map((s) => s.op), ['assume', 'fill', 'undo'], 'fill + undo both stay in the record (they do not cancel out)')
assert.equal(trialOf(ed).status, 'active')

// undo the assumption itself → trial closed, base board restored, record kept
res = undo(ed)
assert.equal(res.changed, true)
assert.match(res.message, /已撤销假设 r1c2=6（矛盾）|已撤销假设 r1c2=6；记录保留/)
ed = res.editor
assert.equal(ed.values.r1c2, undefined)
assert.equal(trialOf(ed), null)
let trials = allTrials(ed)
assert.equal(trials.length, 1)
assert.equal(trials[0].status, 'undone')
assert.equal(trials[0].outcome, 'manual')
assert.equal(trials[0].base, undefined, 'base snapshot is dropped once the trial is closed')
assert.deepEqual(trials[0].steps.map((s) => s.op), ['assume', 'fill', 'undo', 'undo'])
assert.equal(trials[0].steps[3].of, 'assume')
assert.equal(stateIdOf(ed), baseStateId, 'undoing the assumption restores the base stateId')

// ---- rollback: one click restores the pre-trial board; fill + rollback stay in the record
ed = fresh()
ed = fill(ed, 'r1c2', 6).editor
ed = fill(ed, 'r1c3', 2).editor
const activeStateId = stateIdOf(ed)
res = rollback(ed)
assert.equal(res.changed, true)
assert.match(res.message, /已回退假设 r1c2=6（手动）；记录保留/)
ed = res.editor
assert.equal(ed.values.r1c2, undefined)
assert.equal(ed.values.r1c3, undefined)
assert.deepEqual(ed.candidates.r1c3, [2, 6, 8, 9], 'rollback restores base candidates')
assert.deepEqual(ed.candidates.r1c8, [2, 3, 4], 'rollback restores pruned peer marks')
assert.equal(stateIdOf(ed), baseStateId)
assert.notEqual(activeStateId, baseStateId)
trials = allTrials(ed)
assert.equal(trials[0].status, 'undone')
assert.equal(trials[0].outcome, 'manual')
assert.deepEqual(trials[0].steps.map((s) => s.op), ['assume', 'fill', 'rollback'])
assert.equal(trials[0].steps[2].reason, 'manual')
assert.equal(T.activeAssumptionTrial(ed), null)

// a second trial is appended; the first undone trial is preserved (append-only)
res = fill(ed, 'r1c2', 4)
assert.equal(res.changed, true)
assert.match(res.message, /已开始假设 r1c2=4（记录 a2）/)
ed = res.editor
assert.equal(allTrials(ed).length, 2)
assert.equal(allTrials(ed)[0].steps.length, 3, 'older trial record untouched')
assert.equal(allTrials(ed)[1].id, 'a2')
assert.equal(allTrials(ed)[1].status, 'active')
assert.equal(trialOf(ed).id, 'a2')
res = rollback(ed)
ed = res.editor
assert.equal(allTrials(ed).length, 2)
assert.equal(allTrials(ed)[1].status, 'undone')

// ---- contradiction: duplicate digit in a row -------------------------------
ed = fill(fresh(), 'r1c2', 5).editor // r1c1=5 is a given
view = T.assumptionViewFor(ed)
assert.equal(view.contradiction.kind, 'duplicate')
assert.equal(view.contradiction.unit, '第1行')
assert.equal(view.contradiction.digit, 5)
assert.deepEqual(view.contradiction.cells, ['r1c1', 'r1c2'])
assert.match(view.contradiction.detail, /第1行数字 5 重复/)
assert.equal(trialOf(ed).status, 'contradiction')
assert.deepEqual(trialOf(ed).steps.map((s) => s.op), ['assume', 'contradiction'])
assert.equal(trialOf(ed).steps[1].kind, 'duplicate')
res = rollback(ed)
assert.match(res.message, /已回退假设 r1c2=5（矛盾）/)
ed = res.editor
trials = allTrials(ed)
assert.equal(trials[0].outcome, 'contradiction')
assert.deepEqual(trials[0].steps.map((s) => s.op), ['assume', 'contradiction', 'rollback'])
assert.equal(trials[0].steps[2].reason, 'contradiction')
assert.match(trials[0].steps[2].detail, /第1行数字 5 重复/, 'rollback keeps the contradiction detail in the record')
assert.equal(T.assumptionContradiction(ed), null)
assert.equal(T.editorToModel(base, ed).state.stateId, baseStateId)

// ---- contradiction: a marked cell loses its last candidate -----------------
const noCandBase = T.parseSpec(JSON.stringify({ ...CARD, candidates: { ...CARD.candidates, r1c3: [6] } }))
let ed2 = T.createEditorState(noCandBase)
res = fill(ed2, 'r1c2', 6)
assert.equal(res.changed, true)
assert.equal(res.ok, false, 'contradictory assumption reports ok:false (red feedback)')
ed2 = res.editor
view = T.assumptionViewFor(ed2)
assert.equal(view.contradiction.kind, 'no-candidates')
assert.equal(view.contradiction.cell, 'r1c3')
assert.deepEqual(view.contradiction.cells, ['r1c3'])
assert.match(view.contradiction.detail, /r1c3 没有候选/)
assert.match(res.message, /矛盾：r1c3 没有候选/)
assert.deepEqual(trialOf(ed2).steps.map((s) => s.op), ['assume', 'contradiction'])
ed2 = rollback(ed2).editor
assert.equal(allTrials(ed2)[0].outcome, 'contradiction')
assert.deepEqual(T.editorToModel(noCandBase, ed2).state.stateId, noCandBase.state.stateId)

// ---- contradiction: unit has no place for a digit (Nishio-style) -----------
ed = fresh()
res = fill(ed, 'r1c2', 6); ed = res.editor
res = fill(ed, 'r2c8', 2); ed = res.editor
assert.equal(res.ok, true)
assert.equal(T.assumptionViewFor(ed).contradiction, null)
res = fill(ed, 'r9c8', 4)
ed = res.editor
assert.equal(res.ok, false)
view = T.assumptionViewFor(ed)
assert.equal(view.contradiction.kind, 'no-place')
assert.equal(view.contradiction.unit, '第8列')
assert.equal(view.contradiction.digit, 7)
assert.match(view.contradiction.detail, /第8列没有数字 7 的位置/)
assert.equal(view.contradiction.cells.length, 5, 'highlights the empty cells of the dead unit')
assert.equal(trialOf(ed).status, 'contradiction')
assert.deepEqual(trialOf(ed).steps.map((s) => s.op), ['assume', 'fill', 'fill', 'contradiction'])
const contraEvent = trialOf(ed).steps[3]
assert.equal(contraEvent.kind, 'no-place')
assert.equal(contraEvent.digit, 7)
assert.equal(contraEvent.unit, '第8列')
res = rollback(ed)
assert.match(res.message, /已回退假设 r1c2=6（矛盾）/)
ed = res.editor
assert.equal(stateIdOf(ed), baseStateId, 'contradiction rollback restores the base board')
trials = allTrials(ed)
assert.equal(trials[0].outcome, 'contradiction')
assert.deepEqual(trials[0].steps.map((s) => s.op), ['assume', 'fill', 'fill', 'contradiction', 'rollback'])
assert.match(trials[0].steps[4].detail, /第8列没有数字 7 的位置/)
assert.equal(T.activeAssumptionTrial(ed), null)

// ---- contradiction can be resolved by 撤销 (record keeps the earlier 矛盾) ---
ed = fill(fresh(), 'r1c2', 5).editor
assert.equal(trialOf(ed).status, 'contradiction')
res = undo(ed) // removes the assumption itself (only step) → back to base
ed = res.editor
assert.equal(allTrials(ed)[0].outcome, 'contradiction')
assert.deepEqual(allTrials(ed)[0].steps.map((s) => s.op), ['assume', 'contradiction', 'undo'])
assert.equal(allTrials(ed)[0].steps[2].of, 'assume')
assert.equal(stateIdOf(ed), baseStateId)

// ---- clear inside a trial + undo of a clear --------------------------------
ed = fill(fresh(), 'r1c2', 6).editor
ed = fill(ed, 'r1c3', 2).editor
res = clear(ed, 'r1c3')
assert.equal(res.changed, true)
assert.match(res.message, /假设中清除 r1c3=2/)
ed = res.editor
assert.equal(ed.values.r1c3, undefined)
assert.deepEqual(trialOf(ed).steps.map((s) => s.op), ['assume', 'fill', 'clear'])
res = undo(ed)
assert.match(res.message, /已撤销最后一步：清除 r1c3=2/)
ed = res.editor
assert.equal(ed.values.r1c3, 2, 'undoing a clear brings the fill back')
assert.deepEqual(trialOf(ed).steps.map((s) => s.op), ['assume', 'fill', 'clear', 'undo'])

// ---- invalid / no-op actions ------------------------------------------------
assert.equal(fill(fresh(), 'r1c1', 3).changed, false, 'given cell cannot be assumed')
assert.match(fill(fresh(), 'r1c1', 3).message, /给定格/)
assert.equal(undo(fresh()).changed, false)
assert.match(undo(fresh()).message, /没有进行中的假设/)
assert.equal(rollback(fresh()).changed, false)
assert.equal(clear(fresh(), 'r1c2').changed, false)
res = fill(fresh(), 'r1c2', 6)
assert.equal(fill(res.editor, 'r1c2', 6).changed, false, 'same digit twice is a no-op')
assert.match(fill(res.editor, 'r1c2', 6).message, /已经是 6/)

// ---- annotation layer: not in stateId, in snapshot/parse/normalize/draft --
ed = fill(fresh(), 'r1c2', 6).editor
ed = fill(ed, 'r1c3', 2).editor
const dm = T.editorToModel(base, ed)
const snap = T.makeSnapshot(base, ed, dm, 'record')
assert.equal(snap.stateId, dm.state.stateId)
assert.equal(snap.assumptions.length, 1)
assert.equal(snap.assumptions[0].status, 'active')
assert.equal(snap.assumptions[0].start.cell, 'r1c2')
assert.ok(snap.assumptions[0].base, 'snapshot carries the base snapshot for rollback after reload')
assert.equal(snap.edited, true)
assert.equal(snap.values.r1c2, 6, 'active trial fills are part of snapshot values / stateId')

// snapshot → card spec → parseSpec → createEditorState round-trip
const cardSpec = { id: 'Mefr', variant: 'classic', givens: seed.givens, candidates: snap.candidates, values: snap.values, assumptions: snap.assumptions }
const parsedCard = T.parseSpec(JSON.stringify(cardSpec))
assert.equal(parsedCard.assumptions.length, 1)
const restored = T.createEditorState(parsedCard)
assert.equal(restored.values.r1c2, 6)
assert.equal(T.activeAssumptionTrial(restored).id, 'a1')
assert.deepEqual(T.assumptionReplay(T.activeAssumptionTrial(restored)).steps.map((s) => s.op), ['assume', 'fill'], 'replay rebuilds the 撤销 stack from base + steps after reload')
const restoredUndo = undo(restored)
assert.equal(restoredUndo.changed, true)
assert.equal(restoredUndo.editor.values.r1c3, undefined)
assert.equal(restoredUndo.editor.values.r1c2, 6)

// normalizeEditorState (draft restore) keeps the record
const draftEd = T.normalizeEditorState(base, ed)
assert.equal(T.activeAssumptionTrial(draftEd).id, 'a1')
assert.deepEqual(draftEd.assumptions[0].steps.map((s) => s.op), ['assume', 'fill'])

// once rolled back, the record alone is an annotation edit: same stateId, edited=true
ed = fill(fresh(), 'r1c2', 6).editor
ed = rollback(ed).editor
const dm2 = T.editorToModel(base, ed)
const snap2 = T.makeSnapshot(base, ed, dm2, 'record')
assert.equal(snap2.stateId, baseStateId)
assert.equal(snap2.assumptions[0].status, 'undone')
assert.equal(snap2.assumptions[0].outcome, 'manual')
assert.equal(snap2.assumptions[0].base, undefined)
assert.equal(snap2.edited, true, 'the trial record itself counts as an edit (annotationsSignature)')
assert.deepEqual(snap2.assumptions[0].steps.map((s) => s.op), ['assume', 'rollback'])
assert.notEqual(T.annotationsSignature(ed), T.annotationsSignature(fresh()), 'fill + undo/rollback do not cancel in the annotation signature')
const parsedEmpty = T.parseSpec(JSON.stringify({ id: 'Mefr', variant: 'classic', givens: seed.givens, candidates: snap2.candidates, assumptions: snap2.assumptions }))
assert.equal(T.createEditorState(parsedEmpty).assumptions[0].status, 'undone')

// ---- normalization / cap / active-only rules --------------------------------
const weird = T.normalizeAssumptions([
  { id: 'a1', status: 'active', start: { cell: 'r1c2', digit: 6 }, steps: [{ op: 'assume', cell: 'r1c2', digit: 6 }], base: { values: {}, candidates: { r1c2: [2, 6] } } },
  { id: 'a1', status: 'active', start: { cell: 'r2c2', digit: 3 }, steps: [{ op: 'assume', cell: 'r2c2', digit: 3 }], base: { values: {}, candidates: {} } },
  { id: 'bad', status: 'active', start: { cell: 'zz', digit: 9 }, steps: [] },
  'nope',
])
assert.equal(weird.length, 2)
assert.equal(weird[0].status, 'undone', 'only the last non-undone trial stays active')
assert.equal(weird[0].base, undefined)
assert.equal(weird[0].outcome, 'manual')
assert.equal(weird[1].status, 'active')
assert.notEqual(weird[0].id, weird[1].id, 'duplicate ids are re-assigned')
assert.equal(T.normalizeAssumptions('nope').length, 0)

// ---- board rendering: 假/推 badges, tints, contradiction rings ---------------
ed = fill(fresh(), 'r1c2', 5).editor // duplicate with r1c1=5
const viewDup = T.assumptionViewFor(ed)
let svg = T.renderBoardSvg(T.editorToModel(base, ed), { assumeView: viewDup })
let nodes = walk(svg)
let vals = nodes.filter((n) => n.props['data-sb-assume'] && n.props['data-sb-value'])
assert.deepEqual(vals.map((n) => [n.props['data-sb-value'], n.props['data-sb-assume']]), [['r1c2', 'assume']])
assert.ok(nodes.some((n) => n.props['data-sb-assume-badge'] === 'assume' && textOf(n) === '假'), 'assumed cell shows a 假 badge')
let contra = nodes.filter((n) => hasAttr(n, 'data-sb-assume-contradiction'))
assert.deepEqual(contra.map((n) => [n.props['data-sb-assume-contradiction-cell'], n.props['data-sb-assume-contradiction']]), [['r1c1', 'duplicate'], ['r1c2', 'duplicate']])
assert.ok(nodes.some((n) => n.props['data-sb-assume-tint'] === 'assume' && n.props['data-sb-assume-cell'] === 'r1c2'))

ed = fill(fresh(), 'r1c2', 6).editor
ed = fill(ed, 'r1c3', 2).editor
svg = T.renderBoardSvg(T.editorToModel(base, ed), { assumeView: T.assumptionViewFor(ed) })
nodes = walk(svg)
assert.ok(nodes.some((n) => n.props['data-sb-assume-badge'] === 'derive' && textOf(n) === '推'), 'derived fills show a 推 badge')
assert.deepEqual(nodes.filter((n) => n.props['data-sb-assume'] && n.props['data-sb-value']).map((n) => [n.props['data-sb-value'], n.props['data-sb-assume']]), [['r1c2', 'assume'], ['r1c3', 'derive']])
assert.equal(nodes.filter((n) => hasAttr(n, 'data-sb-assume-contradiction')).length, 0)
// after rollback the board renders clean; the record is not painted
ed = rollback(ed).editor
svg = T.renderBoardSvg(T.editorToModel(base, ed), { assumeView: T.assumptionViewFor(ed) })
nodes = walk(svg)
assert.equal(nodes.filter((n) => n.props['data-sb-assume'] || n.props['data-sb-assume-badge'] || hasAttr(n, 'data-sb-assume-contradiction') || n.props['data-sb-assume-tint']).length, 0)

const makeToolbar = (editor, mode, assumeMode, selected, extra) => T.renderEditorToolbar(Object.assign({
  editor, selected: selected || null, selectedCells: selected ? [selected] : [], multiMode: false, mode,
  edited: T.annotationsSignature(editor) !== T.annotationsSignature(fresh()), resetArmed: false, colorOptions: base.colorOptions, classic: true,
  onMode: () => {}, onAction: () => {}, onReset: () => {}, onAssumeToggle: () => {},
  highlightDigit: 0, onHighlight: () => {}, linkKind: 'auto', linkFrom: null, links: editor.links, linksHidden: false, linkCanUndo: false,
  onLinkKind: () => {}, onClearLinks: () => {}, onToggleLinksHidden: () => {}, onUndoLink: () => {},
  candBrush: 'blue', candColorCount: 0, candWhiteCount: 0, candClearableCount: 0, twoNetCount: 0, onCandBrush: () => {}, onClearCandColors: () => {},
  biLocalActive: false, biLocalAuto: false, onBiLocalColor: () => {}, twoPair: '', twoLayers: [], twoOverlapCount: 0, twoHidden: [], onTwoPair: () => {},
  alsCount: 0, alsLayers: T.alsAllLayers(), onAlsToggleLayer: () => {}, onAlsHideAll: () => {}, onAlsShowAll: () => {},
  onMultiToggle: () => {}, assumeMode,
}, extra || {}))

// ---- unified history: 填数 is always 假设-like (no 假设 toggle/mode); ONE shared 撤销 ----
// Pure assumption reducer/legacy helpers remain for old snapshots (tested above); the
// toolbar now has no 假设 button: digit options are 1–9 + 清除 and the info row holds the
// single shared 撤销 button (Z) for every tool.
{
  let tb = walk(makeToolbar(fresh(), 'digit', false, null))
  assert.equal(tb.filter((n) => hasAttr(n, 'data-sb-tool')).length, 8, 'classic always has the 8 tabs incl ALS builder')
  assert.equal(tb.some((n) => hasAttr(n, 'data-sb-assume-toggle')), false, 'no 假设 toggle (removed; 填数 is 假设 by default)')
  assert.equal(tb.some((n) => String(n.props['data-sb-option'] || '').indexOf('assume:') === 0), false, 'no 假设 options (撤销/撤销假设) in 填数')
  assert.deepEqual(tb.filter((n) => n.props && n.props['data-sb-tool-key']).map((n) => n.props['data-sb-tool-key']), ['Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F'], 'tool tabs show their keys top-right (Q/W/E/R/A/S/D/F)')
  assert.deepEqual(tb.filter((n) => n.props && n.props['data-sb-quick-key']).map((n) => n.props['data-sb-quick-key']).sort(), ['B', 'C', 'V', 'X', 'Z'], 'quick keys (续十七): Z 撤销 / X 双值 / C 自动1 / V 多选 / B 重做')
  const undo = tb.find((n) => hasAttr(n, 'data-sb-undo'))
  assert.ok(undo, 'shared 撤销 button in the info row')
  assert.equal(textOf(undo), '撤销Z', '撤销 label + Z key badge')
  assert.equal(undo.props['aria-keyshortcuts'], 'Z')
  assert.equal(undo.props.disabled, false, '撤销 enabled unless undoDisabled')
  assert.equal(textOf(tb.find((n) => hasAttr(n, 'data-sb-bilocal-toggle'))), '双值X', '双值 button label keeps 双值 + X key badge')
  let opts = tb.filter((n) => hasAttr(n, 'data-sb-option')).map((n) => n.props['data-sb-option'])
  assert.deepEqual(opts, ['digit:1', 'digit:2', 'digit:3', 'digit:4', 'digit:5', 'digit:6', 'digit:7', 'digit:8', 'digit:9', 'digit:clear'], '填数 options: 1–9 + 清除 (10)')
  const sideTb = walk(makeToolbar(fresh(), 'digit', false, null, { sidebarLayout: true }))
  assert.match(textOf(sideTb.find((n) => hasAttr(n, 'data-sb-toolbar-note'))), /快捷键 Q\/W\/E\/R\/A\/S\/D\/F 切页签 · Z 撤销 · X 双值 · C 自动1 · V 多选 · B 重做/)
  // undoDisabled drives the shared undo button (timeline start → disabled)
  const undoOff = walk(makeToolbar(fresh(), 'digit', false, null, { undoDisabled: true }))
  assert.equal(undoOff.find((n) => hasAttr(n, 'data-sb-undo')).props.disabled, true, 'shared 撤销 disabled at timeline start')
  // other tools also see the same single 撤销 button (no per-tool undo)
  const candTb = walk(makeToolbar(fresh(), 'candidate', false, 'r1c2'))
  assert.equal(candTb.filter((n) => hasAttr(n, 'data-sb-tool')).length, 8)
  assert.ok(candTb.some((n) => hasAttr(n, 'data-sb-undo')), 'candidate tool shares the same 撤销 button')
  assert.deepEqual(candTb.filter((n) => hasAttr(n, 'data-sb-option')).map((n) => n.props['data-sb-option']), ['candidate:1', 'candidate:2', 'candidate:3', 'candidate:4', 'candidate:5', 'candidate:6', 'candidate:7', 'candidate:8', 'candidate:9', 'candidate:fillAll', 'candidate:clear', 'candidate:deleteOnly'])
  // legacy active assumption trial still renders its view (old snapshots open fine)
  const legacy = fill(fresh(), 'r1c2', 5).editor
  const legacyView = T.assumptionViewFor(legacy)
  assert.equal(legacyView.active, true)
  assert.equal(legacyView.cells.r1c2, 'assume')
  const legacySvg = T.renderBoardSvg(T.editorToModel(base, legacy), { assumeView: legacyView, theme: T.LIGHT_THEME })
  assert.ok(walk(legacySvg).some((n) => n.props['data-sb-assume'] === 'assume' && n.props['data-sb-assume-cell'] === 'r1c2'), 'legacy trial cells still render 假')
}

console.log('sudoku-board assume: 假设/试数 reducer, 矛盾检测, 撤销/撤销假设 append-only 记录, snapshot/parse/render/toolbar OK')
