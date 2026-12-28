/**
 * Node unit tests for the sudoku-board Client half.
 *
 * Loads client.js with a fake window.__ModuleLoader__ and a minimal
 * createElement, then exercises parsing, registration, the pure editor
 * transitions (digits / candidates / colours / borders), snapshot + tag
 * generation, tag reference insertion and the static rendering tree.
 * Real-DOM rendering, focus toolbar and click flows are covered by ui-check.
 */
import assert from 'node:assert'
import fs from 'node:fs'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const root = new URL('../', import.meta.url)
const source = fs.readFileSync(fileURLToPath(new URL('client.js', root)), 'utf8')
const example = JSON.parse(fs.readFileSync(fileURLToPath(new URL('examples/hint-H.json', root)), 'utf8'))

let definition = null
const window = {
  __ModuleLoader__: {
    load(def) { definition = def },
  },
}
vm.runInNewContext(source, { window, console })

assert.ok(definition, 'client.js registered a module')
assert.equal(definition.id, 'sudoku-board')

function h(type, props, ...children) {
  return { type, props: props || {}, children: children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false) }
}
const react = { createElement: h }
const mod = definition.factory((name) => {
  if (name === 'react') return react
  if (name === 'react-dom') return { createPortal: (children) => children }
  throw new Error('unexpected require: ' + name)
})

assert.equal(typeof mod.apply, 'function')
assert.deepEqual(Array.from(mod.inject), ['slots', 'sidebarRightTabs'])

// --- registration through the fence slot + right-sidebar tab ---------------
const injected = []
const registrations = []
const sidebarTabs = []
const effects = []
const ctx = {
  effect(callback) {
    const dispose = callback()
    effects.push(dispose)
  },
  slots: {
    inject(name, callback) {
      injected.push(name)
      return callback()
    },
    register(options, component) {
      registrations.push({ options, component })
      return () => {}
    },
  },
  sidebarRightTabs: {
    register(options) {
      sidebarTabs.push(options)
      return () => {}
    },
  },
}
mod.apply(ctx)
assert.deepEqual(injected, ['conversation.chat.markdown.fence', 'sidebar.right.pane.tab'])
assert.equal(registrations.length, 2)
assert.equal(registrations[0].options.name, 'conversation.chat.markdown.fence')
assert.equal(registrations[0].options.key, 'sudoku-board')
assert.equal(registrations[0].options.id, 'sudoku-board/fence/board')
assert.equal(typeof registrations[0].options.inject, 'function', 'fence registration injects the tag-insertion callback')
assert.equal(typeof registrations[0].options.inject('s-1').insertBoardTag, 'function')
assert.equal(registrations[0].component, mod.__test.BoardFence)
assert.equal(registrations[1].options.name, 'sidebar.right.pane.tab')
assert.equal(registrations[1].options.key, 'sudoku-live', 'right-sidebar tab keeps the old tab key so DSH restores it')
assert.equal(typeof registrations[1].options.inject('s-2').insertBoardTag, 'function', 'sidebar registration injects insertBoardTag')
assert.equal(registrations[1].component, mod.__test.SidebarBoard)
assert.equal(sidebarTabs.length, 1)
assert.equal(sidebarTabs[0].id, 'sudoku-live')
assert.equal(sidebarTabs[0].kind, 'sudoku-live')
assert.equal(sidebarTabs[0].title(), '数独')
assert.equal(sidebarTabs[0].keepMounted, true)
assert.match(sidebarTabs[0].guide[0].description(), /交互式数独/)
assert.equal(effects.length, 3)
assert.equal(typeof effects[0], 'function', 'apply registers disposers with ctx.effect')
effects.forEach((dispose) => dispose())

const T = mod.__test
const { BoardFence, BoardCard, parseSpec, parseGrid, parseCell, SpecError, createEditorState, applyEditorAction, editorToModel, makeSnapshot, tagRefFor, selectionCellsForTag, tagRefWithCells, normalizeEditorState, renderBoardSvg, renderMetaRow, renderEditorToolbar, neighborFor, DEFAULT_TOOL, LIGHT_THEME, DARK_THEME, CAND_COLOR_INKS, addEditorLink, linkRelation, annotationsSignature, pruneEditorAnnotations, withCandColor, countCandColors, countCandColorName, normalizeCandColors, biLocalKeysForModel, strongTwoColorPlan, resolveTwoColorLayers, migrateLegacyTwoNets, TWO_COLOR_PRESETS, twoColorInfo, normalizeTwoNets, cloneTwoNets, twoPresetById, normalizeTwoHidden, visibleTwoNetsFor, twoPairClickState, biLocalWhitePlan, syncBiLocalWhites, normalizeTwoPair } = T
const code = JSON.stringify(example)

// --- example spec: normalized model ----------------------------------------
const model = parseSpec(code)
assert.equal(model.values.size, 5)
assert.deepEqual(model.values.get('r6c3'), { digit: 7, isNew: false })
assert.deepEqual(model.values.get('r7c1'), { digit: 1, isNew: false })
assert.deepEqual(model.values.get('r7c7'), { digit: 5, isNew: false })
assert.deepEqual(model.values.get('r7c2'), { digit: 3, isNew: true })
assert.deepEqual(model.values.get('r7c3'), { digit: 8, isNew: true })
assert.equal(model.borders.size, 22)
assert.equal(model.edgeKeys.length, 22)
assert.ok(model.edgeKeys.includes('r7c1|r7c2'))
assert.equal(model.fills[0], '#86c2f6')
assert.equal(model.fills[9 * 5 + 6], '#f7b96b')
assert.equal(model.fills[9 * 6 + 2], '#f1dd7d')
assert.equal(model.fills[1], '#86c2f6')
assert.equal(model.fills[9 * 3 + 3], null)
assert.deepEqual(model.candidates.get('r5c7'), [1, 2, 3, 4])
assert.deepEqual(model.candidates.get('r6c7'), [1, 2, 3, 4])
assert.equal(model.frames.length, 1)
assert.deepEqual(
  { minR: model.frames[0].minR, maxR: model.frames[0].maxR, minC: model.frames[0].minC, maxC: model.frames[0].maxC },
  { minR: 6, maxR: 6, minC: 1, maxC: 2 },
)
assert.equal(model.clues.hot.size, 5)
assert.deepEqual([...model.clues.hot].sort(), ['bottom:1', 'bottom:2', 'bottom:3', 'left:8', 'left:9'])
assert.equal(model.clues.sides.left[7], 13)
assert.equal(model.clues.sides.bottom[2], 26)
assert.equal(model.clues.second.top[6], 28)
assert.equal(model.clues.second.left[6], 17)
assert.equal(model.legend.length, 0, 'the hint card is self-explanatory: no legend')
assert.equal(model.notes.length, 0, 'the hint card is self-explanatory: no notes')
assert.equal(model.borderColor, '#b23a30')
assert.equal(model.width, 600)
assert.equal(model.id, 'MaEw')
assert.equal(model.status, '进行中')
assert.equal(model.statusInput, '')
assert.equal(DEFAULT_TOOL, 'highlight', 'the editor opens on the highlight tool')
assert.deepEqual(model.colorOptions.map((option) => option.key), ['b', 'm', 'd', 'o', 'y', 'r', 'p', 'e', 'l'])
assert.deepEqual(model.colorOptions.map((option) => option.name), ['blue', 'magenta', 'green', 'orange', 'yellow', 'red', 'purple', 'grey', 'lime'], 'the colour tool always offers nine colours (reusing palette labels)')
const plainColors = parseSpec(JSON.stringify({ title: 'plain' })).colorOptions
assert.deepEqual(plainColors.map((option) => option.key), ['b', 'm', 'g', 'o', 'y', 'r', 'p', 'e', 'l'])
assert.deepEqual(plainColors.map((option) => option.name), ['blue', 'magenta', 'green', 'orange', 'yellow', 'red', 'purple', 'grey', 'lime'])
const customColors = parseSpec(JSON.stringify({ title: 'custom', palette: { k: '#fde2c8' }, fills: 'k......../........./........./........./........./........./........./........./.........' })).colorOptions
assert.deepEqual(customColors.slice(0, 9).map((option) => option.name), ['blue', 'magenta', 'green', 'orange', 'yellow', 'red', 'purple', 'grey', 'lime'])
assert.equal(customColors.length, 10, 'a custom palette colour is appended after the nine standard colours')
assert.equal(customColors[9].key, 'k')
assert.equal(model.fillLabels.filter(Boolean).length, 40)
assert.match(model.state.stateId, /^[0-9a-f]{8}$/)
assert.equal(model.state.tag, '@MaEw#24ac54dd')
assert.equal(model.state.filled, 5)
assert.equal(model.state.newCount, 2)
assert.equal(model.state.candidateCells, 2)
assert.equal(model.state.borderCount, 22)
assert.equal(model.state.frameCount, 1)
assert.equal(model.state.summary, '进行中 · 5/81 格（新填 2） · 候选 2 格 · 边界 22 条 · 标注框 1')

// stable snapshot id: same content -> same tag; a changed mark -> another tag; id changes it too
assert.equal(parseSpec(JSON.stringify(example)).state.stateId, model.state.stateId)
assert.notEqual(parseSpec(JSON.stringify({ ...example, new: { r7c2: 3 } })).state.stateId, model.state.stateId)
assert.notEqual(parseSpec(JSON.stringify({ ...example, id: 'Other' })).state.stateId, model.state.stateId)
assert.equal(parseSpec(JSON.stringify({ values: { r1c1: 1 } })).id, 'MaEw', 'id defaults to MaEw')
assert.equal(parseSpec(JSON.stringify({ id: 'Custom_2', status: '卡住', values: { r1c1: 1 } })).status, '卡住')

// --- pure editor state ------------------------------------------------------
const initial = createEditorState(model)
assert.deepEqual(initial.values, { r6c3: 7, r7c1: 1, r7c2: 3, r7c3: 8, r7c7: 5 })
assert.deepEqual(Object.keys(initial.fresh).sort(), ['r7c2', 'r7c3'])
assert.equal(initial.fills.length, 81)
assert.equal(initial.fills[0], 'b')
assert.equal(initial.borders.length, 22)
assert.deepEqual(initial.candidates.r5c7, [1, 2, 3, 4])
// no edits => identical tag and summary
const same = editorToModel(model, initial)
assert.equal(same.state.stateId, model.state.stateId)
assert.equal(same.state.tag, model.state.tag)
assert.equal(same.state.summary, model.state.summary)

// fill / candidate / colour / border transitions
let ed = initial
ed = applyEditorAction(ed, { type: 'fill', cell: 'r5c1', digit: 4 })
assert.equal(ed.values.r5c1, 4)
assert.notEqual(ed, initial, 'actions return a new state')
assert.equal(initial.values.r5c1, undefined, 'previous state is not mutated')
// candidate mode on a filled cell: a candidate digit clears the 填数 value and toggles that candidate
ed = applyEditorAction(ed, { type: 'candidate', cell: 'r5c1', digit: 2 })
assert.equal(ed.values.r5c1, undefined, 'candidate action on a filled cell clears the fill')
assert.deepEqual(ed.candidates.r5c1, [2], 'candidate action on a filled cell adds the candidate')
ed = applyEditorAction(ed, { type: 'candidate', cell: 'r5c1', digit: 2 })
assert.equal(ed.candidates.r5c1, undefined, 'the candidate toggles off on a second press')
// candidate clear (清空) on a filled cell deletes the 填数 value too
ed = applyEditorAction(ed, { type: 'fill', cell: 'r5c1', digit: 4 })
ed = applyEditorAction(ed, { type: 'clearCandidates', cell: 'r5c1' })
assert.equal(ed.values.r5c1, undefined, 'clearCandidates removes a 填数 digit in candidate mode')
ed = applyEditorAction(ed, { type: 'candidate', cell: 'r1c1', digit: 7 })
ed = applyEditorAction(ed, { type: 'candidate', cell: 'r1c1', digit: 2 })
assert.deepEqual(ed.candidates.r1c1, [2, 7])
ed = applyEditorAction(ed, { type: 'candidate', cell: 'r1c1', digit: 2 })
assert.deepEqual(ed.candidates.r1c1, [7])
ed = applyEditorAction(ed, { type: 'clearCandidates', cell: 'r5c7' })
assert.equal(ed.candidates.r5c7, undefined)

// 只删候选 (removeOnly): only removes an existing candidate on a non-filled cell;
// absent candidate is a same-ref no-op; never adds, never clears/converts fills;
// candidatesOnly 清空 clears candidate marks only and keeps a filled value.
{
  const base = initial // r5c7 candidates [1,2,3,4]
  const filled = applyEditorAction(base, { type: 'fill', cell: 'r5c1', digit: 4 })
  const absent = applyEditorAction(base, { type: 'candidate', cell: 'r5c7', digit: 9, removeOnly: true })
  assert.equal(absent, base, '只删: an absent candidate is a no-op (same editor reference, no history node)')
  const removed = applyEditorAction(base, { type: 'candidate', cell: 'r5c7', digit: 2, removeOnly: true })
  assert.deepEqual(removed.candidates.r5c7, [1, 3, 4], '只删: removes only the requested existing candidate')
  assert.equal(removed.values.r5c7, undefined, '只删: never writes a value')
  const normalAdd = applyEditorAction(base, { type: 'candidate', cell: 'r5c7', digit: 9 })
  assert.deepEqual(normalAdd.candidates.r5c7, [1, 2, 3, 4, 9], 'normal candidate mode still adds (toggle off switch)')
  assert.equal(applyEditorAction(filled, { type: 'candidate', cell: 'r5c1', digit: 2, removeOnly: true }), filled, '只删: a filled cell is untouched (no fill conversion, no candidate written)')
  assert.equal(applyEditorAction(filled, { type: 'clearCandidates', cell: 'r5c1', candidatesOnly: true }), filled, '只删: 清空 refuses to delete a 填数 digit')
  const both = Object.assign({}, initial, { values: Object.assign({}, initial.values, { r5c7: 2 }), candidates: Object.assign({}, initial.candidates, { r5c7: [1, 2, 3, 4] }) })
  const cleared = applyEditorAction(both, { type: 'clearCandidates', cell: 'r5c7', candidatesOnly: true })
  assert.equal(cleared.candidates.r5c7, undefined, '只删: 清空 clears candidate marks')
  assert.equal(cleared.values.r5c7, 2, '只删: 清空 keeps the filled digit when candidatesOnly')
  const clearedNormal = applyEditorAction(both, { type: 'clearCandidates', cell: 'r5c7' })
  assert.equal(clearedNormal.values.r5c7, undefined, 'normal 清空 still deletes a 填数 digit')
}
ed = applyEditorAction(ed, { type: 'color', cell: 'r5c1', label: 'd' })
assert.equal(ed.fills[(5 - 1) * 9 + 0], 'd')
assert.equal(editorToModel(model, ed).fills[9 * 4], '#89d4ac')
ed = applyEditorAction(ed, { type: 'color', cell: 'r5c1', label: '' })
assert.equal(ed.fills[9 * 4], '')
// border: right of r5c1 = r5c1|r5c2; left/up of r1c1 do nothing
assert.equal(neighborFor('r5c1', 'right'), 'r5c2')
assert.equal(neighborFor('r1c1', 'up'), null)
assert.equal(neighborFor('r9c9', 'right'), null)
ed = applyEditorAction(ed, { type: 'border', cell: 'r5c1', side: 'right' })
assert.ok(ed.borders.includes('r5c1|r5c2'))
const withBorder = ed
assert.equal(applyEditorAction(withBorder, { type: 'border', cell: 'r1c1', side: 'up' }), withBorder, 'out-of-board border is a no-op')
assert.equal(applyEditorAction(withBorder, { type: 'border', cell: 'r1c1', side: 'left' }), withBorder, 'no-op when no neighbour')
ed = applyEditorAction(withBorder, { type: 'border', cell: 'r5c1', side: 'right' })
assert.equal(ed.borders.includes('r5c1|r5c2'), false, 'border toggles off again')
assert.equal(applyEditorAction(ed, { type: 'fill', cell: 'r1c1', digit: 0 }), ed, 'bad digit is a no-op')

// edited tag / summary
let edited = applyEditorAction(initial, { type: 'fill', cell: 'r5c1', digit: 4 })
let editedModel = editorToModel(model, edited)
assert.notEqual(editedModel.state.stateId, model.state.stateId)
assert.equal(editedModel.state.filled, 6)
assert.equal(editedModel.state.newCount, 2)
assert.equal(editedModel.state.summary, '进行中 · 6/81 格（新填 2） · 候选 2 格 · 边界 22 条 · 标注框 1')
// clearing a hint digit removes its "new" mark
edited = applyEditorAction(initial, { type: 'clearValue', cell: 'r7c2' })
editedModel = editorToModel(model, edited)
assert.equal(editedModel.state.filled, 4)
assert.equal(editedModel.state.newCount, 1)
assert.equal(tagRefFor('MaEw', model.state.stateId, 'record'), '@MaEw#' + model.state.stateId + ':record')
assert.equal(tagRefFor('MaEw', model.state.stateId, 'analyze'), '@MaEw#' + model.state.stateId + ':analyze')
assert.equal(tagRefFor('MaEw', model.state.stateId, 'hint'), '@MaEw#' + model.state.stateId + ':hint')
assert.deepEqual(Array.from(T.PURPOSE_KEYS), ['record', 'analyze', 'hint'])

// draft normalization: round-trip and garbage rejection
const roundTrip = normalizeEditorState(model, JSON.parse(JSON.stringify({
  values: { r5c1: 4 }, fresh: {}, candidates: { r1c1: [7, 2, 2] },
  fills: initial.fills.map((label, i) => (i === 9 * 4 ? 'd' : label)),
  borders: ['r5c1|r5c2', 'r5c1|r5c2', 'r5c1|r4c1', 'r1c1|r9c9', 'nonsense'],
})))
assert.equal(roundTrip.values.r5c1, 4)
assert.deepEqual(roundTrip.candidates.r1c1, [2, 7])
assert.equal(roundTrip.fills[9 * 4], 'd')
assert.deepEqual(roundTrip.borders, ['r4c1|r5c1', 'r5c1|r5c2'].sort(), 'only valid adjacent edges, deduped and canonicalized')
assert.equal(normalizeEditorState(model, null), null)
assert.equal(normalizeEditorState(model, { values: { zz: 9 } }).values.zz, undefined)

// --- snapshots for the three tag kinds --------------------------------------
const editForSnap = applyEditorAction(
  applyEditorAction(
    applyEditorAction(
      applyEditorAction(initial, { type: 'fill', cell: 'r5c1', digit: 4 }),
      { type: 'candidate', cell: 'r1c1', digit: 2 },
    ),
    { type: 'color', cell: 'r5c1', label: 'd' },
  ),
  { type: 'border', cell: 'r5c1', side: 'right' },
)
const snapModel = editorToModel(model, editForSnap)
const snap = makeSnapshot(model, editForSnap, snapModel, 'analyze')
assert.equal(snap.schema, 'sudoku-board/snapshot@1')
assert.equal(snap.puzzle, 'MaEw')
assert.equal(snap.stateId, snapModel.state.stateId)
assert.equal(snap.tag, snapModel.state.tag)
assert.equal(snap.ref, '@MaEw#' + snap.stateId + ':analyze')
assert.equal(snap.purpose, 'analyze')
assert.equal(snap.edited, true)
assert.equal(snap.originalTag, '@MaEw#24ac54dd')
assert.equal(snap.summary, snapModel.state.summary)
assert.equal(snap.values.r5c1, 4)
assert.equal(snap.valuesText.length, 81)
assert.equal(snap.valuesText[(5 - 1) * 9 + 0], '4')
assert.deepEqual(snap.candidates.r1c1, [2])
assert.equal(snap.candidates.r5c1, undefined)
assert.equal(snap.colors.r5c1, 'green')
assert.deepEqual(snap.colorGroups.green, ['r4c1', 'r4c2', 'r5c1', 'r6c1', 'r6c2', 'r7c1'])
assert.ok(snap.borders.includes('r5c1|r5c2'))
assert.equal(snap.fills.split('/').length, 9)
assert.equal(snap.clues.top[2], 3)
assert.equal(snap.clues.second.left['6'], 17)
assert.equal(snap.frames.length, 1)
assert.ok(snap.savedAt)
// unedited snapshot: same stateId as the card, edited=false
const plain = makeSnapshot(model, initial, same, 'record')
assert.equal(plain.stateId, model.state.stateId)
assert.equal(plain.ref, '@MaEw#24ac54dd:record')
assert.equal(plain.edited, false)
assert.equal(plain.valuesText.split("").filter((ch) => ch !== "0").length, 5)
// sidebar live-sync snapshot (purpose 'live'): same shape, :live ref, no saved tag meaning
const live = makeSnapshot(model, editForSnap, snapModel, 'live')
assert.equal(live.purpose, 'live')
assert.equal(live.ref, '@MaEw#' + snap.stateId + ':live')
assert.equal(live.stateId, snap.stateId)
assert.equal(live.values.r5c1, 4)
assert.deepEqual(live.candidates.r1c1, [2])
assert.equal(live.valuesText.length, 81)

// --- tag insertion through DSH conversation input ---------------------------
const insertedRefs = []
const fakeCtx = {
  get(name) {
    if (name === 'sessions') return { binding: (id) => (id === 's-1' ? { ctx: {} } : undefined) }
    if (name === 'conversation') {
      return {
        input: {
          for: () => ({
            canInsertReferences: () => true,
            addReferences: (refs) => { insertedRefs.push(...refs); return true },
            focus: () => {},
          }),
        },
      }
    }
    return undefined
  },
}
for (const purpose of ['record', 'analyze', 'hint']) {
  const ref = tagRefFor('MaEw', snap.stateId, purpose)
  const result = mod.__test.insertBoardTagFor(fakeCtx, 's-1', { ref, label: 'MaEw#' + snap.stateId + ' · ' + purpose })
  assert.deepEqual(result, { ok: true })
  const last = insertedRefs[insertedRefs.length - 1]
  assert.equal(last.source, 'reference')
  assert.equal(last.ref, ref)
  assert.equal(last.clipboardText, ref)
  assert.match(last.label, /MaEw#/)
}
assert.equal(insertedRefs.length, 3)
assert.equal(mod.__test.insertBoardTagFor(fakeCtx, 'missing', { ref: '@MaEw#abc:record' }).ok, false)

// multi-selected cells in tags: only real multi-selection (2+) is appended, sorted row-major
assert.deepEqual(selectionCellsForTag(['r2c3', 'r2c1', 'r2c1', 'bad', 'r10c1']), ['r2c1', 'r2c3'], 'tag cells: dedupe, validate, sort row-major')
assert.deepEqual(selectionCellsForTag(['r2c1']), [], 'single selected cell does not add [cells] to a tag')
assert.deepEqual(selectionCellsForTag([]), [], 'empty selection adds no cells')
assert.equal(tagRefWithCells('@Mefr#abcd1234:analyze', ['r2c3', 'r2c1']), '@Mefr#abcd1234:analyze[r2c1,r2c3]', 'tag ref appends sorted [cells] for multi-selection')
assert.equal(tagRefWithCells('@Mefr#abcd1234:record', ['r9c9']), '@Mefr#abcd1234:record', 'single-cell tag stays plain')
assert.equal(tagRefWithCells('@Mefr#abcd1234:hint', []), '@Mefr#abcd1234:hint', 'no-selection tag stays plain')
assert.equal(mod.__test.insertBoardTagFor(fakeCtx, 's-1', {}).ok, false)

// --- static rendering tree (pure element trees) -----------------------------
const tree = BoardFence({ code, streaming: false, children: null })
assert.equal(tree.type, BoardCard, 'BoardFence hands a valid card to BoardCard')
assert.equal(tree.props.model.state.stateId, model.state.stateId)
assert.equal(tree.props.sessionId, undefined)

function walk(node, out = []) {
  if (node === null || node === undefined || typeof node !== 'object') return out
  if (Array.isArray(node)) { node.forEach((n) => walk(n, out)); return out }
  out.push(node)
  if (node.children) node.children.forEach((n) => walk(n, out))
  return out
}
const byKey = (nodes, prefix) => nodes.filter((n) => typeof n.props.key === 'string' && n.props.key.startsWith(prefix))
const flattenText = (node) => {
  if (node === null || node === undefined || typeof node === 'string' || typeof node === 'number') return String(node === undefined || node === null ? '' : node)
  if (Array.isArray(node)) return node.map(flattenText).join('')
  return (node.children || []).map(flattenText).join('')
}

const svg = renderBoardSvg(model, { onSelectCell: () => {} })
assert.equal(svg.type, 'svg')
assert.equal(svg.props.viewBox, '0 0 740 730')
assert.equal(svg.props.role, 'img')
const svgNodes = walk(svg)
assert.equal(byKey(svgNodes, 'border:').length, 22)
assert.equal(byKey(svgNodes, 'frame:').length, 1)
assert.equal(byKey(svgNodes, 'value:').length, 5)
assert.equal(byKey(svgNodes, 'cand:').length, 8)
assert.equal(byKey(svgNodes, 'clue:').length, 36)
assert.equal(byKey(svgNodes, 'clue2:').length, 4)
const overlay = svg.children.find((child) => child && child.props && child.props.key === 'overlay')
assert.ok(overlay, 'overlay group present')
assert.equal(overlay.props.pointerEvents, 'none')
assert.equal(byKey(svgNodes, 'selection').length, 0)
// 81 clickable cell rects with data-cell
const cellRects = svgNodes.filter((n) => n.type === 'rect' && n.props['data-cell'])
assert.equal(cellRects.length, 81)
assert.equal(typeof cellRects[0].props.onClick, 'function')
let clickedCell = null
svg.children.find((c) => c.props && c.props.key === 'cells').children.find((r) => r.props['data-cell'] === 'r7c2').props.onClick()
// call the callback through a fresh svg with a spy
const cellSpy = []
renderBoardSvg(model, { onSelectCell: (cell) => cellSpy.push(cell) })
const introspective = renderBoardSvg(model, { onSelectCell: (cell) => cellSpy.push(cell) })
introspective.children.find((c) => c.props && c.props.key === 'cells').children.find((r) => r.props['data-cell'] === 'r7c2').props.onClick()
assert.deepEqual(cellSpy, ['r7c2'])
// selected highlight only when selected
const selSvg = renderBoardSvg(model, { selectedCell: 'r7c2', onSelectCell: () => {} })
assert.equal(byKey(walk(selSvg), 'selection').length, 1)

// border geometry: each edge spans exactly the boundary between its two cells
const redLines = svgNodes.filter((n) => n.type === 'line' && n.props.stroke === '#b23a30')
assert.equal(redLines.length, 22)
const expectedEdges = new Set()
for (const token of example.borders.split(/\s+/)) {
  const [a, b] = token.split('|').map((cell) => {
    const m = /^r([1-9])c([1-9])$/.exec(cell)
    return { r: Number(m[1]) - 1, c: Number(m[2]) - 1 }
  })
  if (a.r === b.r) {
    const bx = 84 + Math.max(a.c, b.c) * 62
    expectedEdges.add([bx, 78 + a.r * 62, bx, 78 + (a.r + 1) * 62].join(','))
  } else {
    const by = 78 + Math.max(a.r, b.r) * 62
    expectedEdges.add([84 + a.c * 62, by, 84 + (a.c + 1) * 62, by].join(','))
  }
}
const actualEdges = new Set(redLines.map((n) => [n.props.x1, n.props.y1, n.props.x2, n.props.y2].join(',')))
assert.deepEqual([...actualEdges].sort(), [...expectedEdges].sort(),
  'region borders must be vertical between column neighbours and horizontal between row neighbours')
const horizontalBorders = redLines.filter((n) => n.props.y1 === n.props.y2)
const verticalBorders = redLines.filter((n) => n.props.x1 === n.props.x2)
assert.equal(horizontalBorders.length + verticalBorders.length, 22, 'every border line is axis-aligned')
assert.equal(horizontalBorders.length, 8, 'edges between stacked cells draw horizontal lines')
assert.equal(verticalBorders.length, 14, 'edges between side-by-side cells draw vertical lines')

const new3 = svgNodes.find((n) => n.props.key === 'value:r7c2')
assert.equal(new3.children[0], '3')
assert.equal(new3.props.fill, '#0b4fbd')
assert.equal(new3.props.stroke, '#ffffff')
const existing7 = svgNodes.find((n) => n.props.key === 'value:r6c3')
assert.equal(existing7.children[0], '7')
assert.equal(existing7.props.fill, '#16202c')
const hotClue = svgNodes.find((n) => n.props.key === 'clue:left:8')
assert.equal(hotClue.children[0], '13')
assert.equal(hotClue.props.fill, '#0b4fbd')
assert.equal(hotClue.props.fontSize, 23)
const coldClue = svgNodes.find((n) => n.props.key === 'clue:top:1')
assert.equal(coldClue.children[0], '20')
assert.equal(coldClue.props.fill, '#4f5d6f')

// edited model renders the edit and drops the "new" styling on a changed hint cell
const editTree = renderBoardSvg(snapModel, { onSelectCell: () => {} })
const editNodes = walk(editTree)
const val5 = editNodes.find((n) => n.props.key === 'value:r5c1')
assert.equal(val5.children[0], '4')
assert.equal(val5.props.fill, '#16202c')

// meta row: id / tag + three purpose buttons + feedback (summary line intentionally not rendered)
const meta = renderMetaRow(model, { edited: false, busy: '', feedback: { text: '', ok: true }, onTag: () => {} })
const metaNodes = walk(meta)
const has = (node, attr) => Object.prototype.hasOwnProperty.call(node.props, attr)
assert.equal(metaNodes.filter((n) => has(n, 'data-sb-meta')).length, 1)
assert.equal(metaNodes.filter((n) => has(n, 'data-sb-id')).length, 1)
assert.equal(metaNodes.filter((n) => has(n, 'data-sb-state')).length, 0, 'status summary line is removed from the meta row')
assert.equal(metaNodes.filter((n) => n.props['data-sb-tag-value'] !== undefined).length, 1)
assert.equal(metaNodes.filter((n) => has(n, 'data-sb-tag-action')).length, 3)
assert.deepEqual(metaNodes.filter((n) => n.props['data-sb-tag-action']).map((n) => n.props['data-sb-tag-action']), ['record', 'analyze', 'hint'])
assert.deepEqual(metaNodes.filter((n) => n.props['data-sb-tag-action']).map((n) => flattenText(n)), ['记录', '分析', '提示'])
for (const btn of metaNodes.filter((n) => n.props['data-sb-tag-action'])) {
  assert.equal(btn.type, 'button')
  assert.equal(btn.props.type, 'button')
}
const tagValueNode = metaNodes.find((n) => has(n, 'data-sb-tag-value'))
assert.equal(tagValueNode.props['data-sb-tag-value'], '@MaEw#24ac54dd')
assert.equal(walk(meta).map((n) => flattenText(n)).join(' ').includes('进行中 ·'), false, 'summary text not rendered')
assert.equal(metaNodes.find((n) => has(n, 'data-sb-edited')), undefined)
assert.equal(metaNodes.find((n) => has(n, 'data-sb-tag-feedback')).props.role, 'status')
// edited meta row shows the live tag and the 已改 badge
const metaEdited = renderMetaRow(editedModel, { edited: true, busy: '', feedback: { text: '', ok: true }, onTag: () => {} })
const metaEditedNodes = walk(metaEdited)
assert.equal(metaEditedNodes.find((n) => n.props['data-sb-tag-value']).props['data-sb-tag-value'], editedModel.state.tag)
assert.notEqual(editedModel.state.tag, model.state.tag)
assert.equal(metaEditedNodes.filter((n) => has(n, 'data-sb-edited')).length, 1)
// button callbacks hand the purpose to onTag
const tagCalls = []
const metaClickable = renderMetaRow(model, { edited: false, busy: '', feedback: { text: '', ok: true }, onTag: (purpose) => tagCalls.push(purpose) })
walk(metaClickable).filter((n) => n.props['data-sb-tag-action']).forEach((n) => n.props.onClick())
assert.deepEqual(tagCalls, ['record', 'analyze', 'hint'])

// toolbar: tabs + option buttons are ALWAYS shown (even with no selected cell;
// no "点盘面选一格" hint state)
const filledEditor = applyEditorAction(initial, { type: 'fill', cell: 'r5c1', digit: 4 })
const noSelToolbar = renderEditorToolbar({ editor: initial, selected: null, mode: 'digit', edited: false, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {} })
assert.equal(Object.prototype.hasOwnProperty.call(noSelToolbar.children[0].props, 'data-sb-options'), true, 'option row (digits/directions) is the first toolbar row')
assert.equal(noSelToolbar.children[0].props['data-sb-options'], '', 'option row marker present')
assert.equal(Object.prototype.hasOwnProperty.call(noSelToolbar.children[0].props, 'data-sb-tabs'), false, 'first row is not the tabs row')
assert.equal(Object.prototype.hasOwnProperty.call(noSelToolbar.children[1].props, 'data-sb-tabs'), true, 'function tabs row sits below the options row')
assert.equal(walk(noSelToolbar).filter((n) => n.props['data-sb-tool']).length, 8, 'eight tool tabs: 填数/候选/颜色/边界/高亮/链/候选色/双色')
assert.deepEqual(walk(noSelToolbar).filter((n) => n.props['data-sb-tool-key']).map((n) => n.props['data-sb-tool-key']), ['Q', 'W', 'E', 'T', 'R', 'A', 'S', 'D'], 'MaEw tool tabs carry shortcut key badges Q/W/E/T/R/A/S/D (QWER+ASDF; T=边界)')
assert.deepEqual(walk(noSelToolbar).filter((n) => n.props['data-sb-quick-key']).map((n) => n.props['data-sb-quick-key']).sort(), ['B', 'C', 'V', 'X', 'Z'], 'MaEw quick keys (续十七): Z 撤销 / X 双值 / C 自动1 / V 多选 / B 重做')
assert.equal(walk(noSelToolbar).filter((n) => n.props['data-sb-option']).length, 10, 'digit keypad is shown even without a selected cell')
assert.equal(walk(noSelToolbar).find((n) => n.props['data-sb-option'] === 'digit:clear').props.disabled, true, 'clear is disabled without a selected cell')
assert.equal(walk(noSelToolbar).find((n) => has(n, 'data-sb-tool-hint')), undefined, 'no 点盘面选一格 hint replaces the keypad')
// no selected cell + 填数/候选: 1–9 option buttons trigger/toggle 高亮 (onHighlight) instead of a board edit;
// with a selected cell they still call onAction (fill/candidate). Pressed state follows the highlight when no cell is selected.
{
  const hlCalls = []
  const actCalls = []
  const baseProps = { editor: initial, selected: null, edited: false, colorOptions: model.colorOptions, onMode: () => {}, onAction: (a) => actCalls.push(a), onReset: () => {}, onHighlight: (d) => hlCalls.push(d) }
  const noSelDigit = walk(renderEditorToolbar(Object.assign({}, baseProps, { mode: 'digit' })))
  noSelDigit.find((n) => n.props['data-sb-option'] === 'digit:4').props.onClick()
  const noSelCand = walk(renderEditorToolbar(Object.assign({}, baseProps, { mode: 'candidate' })))
  noSelCand.find((n) => n.props['data-sb-option'] === 'candidate:6').props.onClick()
  assert.deepEqual(hlCalls, [4, 6], 'no selection: 填数/候选 digit buttons call onHighlight with the digit')
  assert.deepEqual(actCalls, [], 'no selection: digit buttons do not call onAction')
  const noSelDigitHl = walk(renderEditorToolbar(Object.assign({}, baseProps, { mode: 'digit', highlightDigit: 4 })))
  assert.equal(noSelDigitHl.find((n) => n.props['data-sb-option'] === 'digit:4').props['aria-pressed'], true, 'no selection: the highlighted digit is pressed in 填数')
  assert.equal(noSelDigitHl.find((n) => n.props['data-sb-option'] === 'digit:5').props['aria-pressed'], false, 'no selection: other digits are not pressed in 填数')
  assert.ok(/高亮数字 4/.test(noSelDigitHl.find((n) => n.props['data-sb-option'] === 'digit:4').props.title || ''), 'no selection: 填数 digit title says 高亮数字')
  const noSelCandHl = walk(renderEditorToolbar(Object.assign({}, baseProps, { mode: 'candidate', highlightDigit: 6 })))
  assert.equal(noSelCandHl.find((n) => n.props['data-sb-option'] === 'candidate:6').props['aria-pressed'], true, 'no selection: the highlighted digit is pressed in 候选')
  // with a selection the same buttons edit the board (fill / candidate), not highlight
  const selHlCalls = []
  const selActCalls = []
  const selBase = { editor: filledEditor, selected: 'r5c1', edited: true, colorOptions: model.colorOptions, onMode: () => {}, onAction: (a) => selActCalls.push(a), onReset: () => {}, onHighlight: (d) => selHlCalls.push(d) }
  walk(renderEditorToolbar(Object.assign({}, selBase, { mode: 'digit' }))).find((n) => n.props['data-sb-option'] === 'digit:2').props.onClick()
  walk(renderEditorToolbar(Object.assign({}, selBase, { mode: 'candidate' }))).find((n) => n.props['data-sb-option'] === 'candidate:3').props.onClick()
  assert.deepEqual(selActCalls, [{ type: 'fill', digit: 2 }, { type: 'candidate', digit: 3 }], 'with a selection: 填数/候选 digit buttons still fill/toggle candidates via onAction')
  assert.deepEqual(selHlCalls, [], 'with a selection: digit buttons do not trigger highlight directly')
}
// locked given selection (classic): nothing can be filled/toggled, so 1–9 fall back to the shared
// 高亮 switch instead of being disabled no-ops (user 20:24: 「点好几下数字才能切换高亮」).
{
  const lockModel = parseSpec(JSON.stringify({ id: 'MfLock', variant: 'classic', title: 'locked given', givens: { r1c1: 5, r4c4: 2 } }))
  const lockEd = createEditorState(lockModel)
  const lockHl = []
  const lockAct = []
  const lockBase = { editor: lockEd, selected: 'r1c1', classic: true, edited: false, colorOptions: lockModel.colorOptions, onMode: () => {}, onAction: (a) => lockAct.push(a), onReset: () => {}, onHighlight: (d) => lockHl.push(d) }
  const lockDigit = walk(renderEditorToolbar(Object.assign({}, lockBase, { mode: 'digit' })))
  const lockD3 = lockDigit.find((n) => n.props['data-sb-option'] === 'digit:3')
  assert.equal(lockD3.props.disabled, false, 'locked given selection: 填数 digits stay enabled as 高亮 fallback')
  assert.equal(lockD3.props['aria-pressed'], false, 'locked given selection: unpressed digit is not highlighted')
  lockD3.props.onClick()
  assert.deepEqual(lockHl, [3], 'locked given selection: 填数 digit calls onHighlight')
  assert.deepEqual(lockAct, [], 'locked given selection: 填数 digit does not call onAction (no fill on a given)')
  const lockDigitHl = walk(renderEditorToolbar(Object.assign({}, lockBase, { mode: 'digit', highlightDigit: 3 })))
  assert.equal(lockDigitHl.find((n) => n.props['data-sb-option'] === 'digit:3').props['aria-pressed'], true, 'locked given selection: pressed state follows highlight')
  assert.ok(/给定格/.test(lockDigitHl.find((n) => n.props['data-sb-option'] === 'digit:3').props.title || ''), 'locked given selection: 填数 digit title explains the highlight fallback')
  const lockCand = walk(renderEditorToolbar(Object.assign({}, lockBase, { mode: 'candidate' })))
  const lockC4 = lockCand.find((n) => n.props['data-sb-option'] === 'candidate:4')
  assert.equal(lockC4.props.disabled, false, 'locked given selection: 候选 digits stay enabled as 高亮 fallback')
  lockC4.props.onClick()
  assert.deepEqual(lockHl, [3, 4], 'locked given selection: 候选 digit calls onHighlight')
  assert.deepEqual(lockAct, [], 'locked given selection: 候选 digit does not call onAction')
  const lockCandHl = walk(renderEditorToolbar(Object.assign({}, lockBase, { mode: 'candidate', highlightDigit: 4 })))
  assert.equal(lockCandHl.find((n) => n.props['data-sb-option'] === 'candidate:4').props['aria-pressed'], true, 'locked given selection: 候选 pressed state follows highlight')
  // editable (non-given) selection in the same classic board still fills / toggles candidates
  const lockFillAct = []
  const lockFillHl = []
  const lockEditBase = Object.assign({}, lockBase, { selected: 'r5c1', onAction: (a) => lockFillAct.push(a), onHighlight: (d) => lockFillHl.push(d) })
  walk(renderEditorToolbar(Object.assign({}, lockEditBase, { mode: 'digit' }))).find((n) => n.props['data-sb-option'] === 'digit:2').props.onClick()
  walk(renderEditorToolbar(Object.assign({}, lockEditBase, { mode: 'candidate' }))).find((n) => n.props['data-sb-option'] === 'candidate:3').props.onClick()
  assert.deepEqual(lockFillAct, [{ type: 'fill', digit: 2 }, { type: 'candidate', digit: 3 }], 'editable selection still fills/toggles candidates')
  assert.deepEqual(lockFillHl, [], 'editable selection digits do not switch highlight directly')
}
// candidate mode on a filled cell: buttons stay visible; 清空 is enabled to delete the 填数 digit
const candFilledBar = walk(renderEditorToolbar({ editor: filledEditor, selected: 'r5c1', mode: 'candidate', edited: true, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {} }))
assert.equal(candFilledBar.filter((n) => n.props['data-sb-option']).length, 12, 'candidate keypad is shown on a filled cell (1–9 + 全标 + 清空 + 只删, no 该格已有数字 hint)')
assert.equal(candFilledBar.find((n) => has(n, 'data-sb-tool-hint')), undefined, 'no 该格已有数字 hint replaces the keypad')
assert.equal(candFilledBar.find((n) => n.props['data-sb-option'] === 'candidate:clear').props.disabled, false, 'candidate 清空 is enabled on a filled cell so it can delete the 填数 digit')
assert.equal(candFilledBar.find((n) => n.props['data-sb-option'] === 'candidate:4').props.disabled, false, 'candidate digits are clickable on a filled cell (converts fill to candidate)')
// 只删候选 switch in the candidate options row (12 options: 1–9 + 全标 + 清空 + 只删)
{
  const toggleCalls = []
  const actCalls = []
  const hlCalls = []
  const props = { editor: initial, selected: 'r5c7', mode: 'candidate', edited: false, colorOptions: model.colorOptions, onMode: () => {}, onAction: (a) => actCalls.push(a), onReset: () => {}, onHighlight: (d) => hlCalls.push(d), candidateDeleteOnly: true, onCandidateDeleteOnlyToggle: () => toggleCalls.push('toggle') }
  const bar = walk(renderEditorToolbar(props))
  const opts = bar.filter((n) => n.props['data-sb-option'])
  assert.deepEqual(opts.map((n) => n.props['data-sb-option']), ['candidate:1', 'candidate:2', 'candidate:3', 'candidate:4', 'candidate:5', 'candidate:6', 'candidate:7', 'candidate:8', 'candidate:9', 'candidate:fillAll', 'candidate:clear', 'candidate:deleteOnly'], '候选 options: 1–9 + 全标 + 清空 + 只删')
  const toggle = bar.find((n) => n.props['data-sb-option'] === 'candidate:deleteOnly')
  assert.equal(toggle.props['aria-pressed'], true, '只删 toggle is pressed when on')
  assert.equal(toggle.props['data-sb-candidate-delete-only'], 'true', '只删 toggle exposes its state')
  toggle.props.onClick()
  assert.deepEqual(toggleCalls, ['toggle'], 'clicking 只删 calls onCandidateDeleteOnlyToggle')
  const digit2 = bar.find((n) => n.props['data-sb-option'] === 'candidate:2')
  assert.match(String(digit2.props.title || ''), /只删候选 2/, 'only-delete digit title explains it deletes only')
  digit2.props.onClick()
  assert.deepEqual(actCalls, [{ type: 'candidate', digit: 2, removeOnly: true }], '只删: candidate digit calls onAction with removeOnly:true')
  bar.find((n) => n.props['data-sb-option'] === 'candidate:clear').props.onClick()
  assert.deepEqual(actCalls[1], { type: 'clearCandidates', candidatesOnly: true }, '只删: 清空 calls clearCandidates with candidatesOnly:true')
  const noteRow = bar.find((n) => n.props['data-sb-toolbar-note'] !== undefined)
  assert.ok(noteRow && /只删候选已开启/.test(noteRow.children.join('')), '只删 on: note row explains delete-only behaviour')
  // filled-only selection: digit buttons + 清空 disabled (no fill conversion), 全标/只删 stay usable
  const filledOnly = walk(renderEditorToolbar(Object.assign({}, props, { editor: filledEditor, selected: 'r5c1' })))
  assert.equal(filledOnly.find((n) => n.props['data-sb-option'] === 'candidate:2').props.disabled, true, '只删: filled-only selection disables candidate digits')
  assert.equal(filledOnly.find((n) => n.props['data-sb-option'] === 'candidate:clear').props.disabled, true, '只删: filled-only selection disables 清空 (it would not touch the fill)')
  assert.equal(filledOnly.find((n) => n.props['data-sb-option'] === 'candidate:fillAll').props.disabled, false, '只删: 全标 stays enabled (explicit fill-all is still allowed)')
  assert.equal(filledOnly.find((n) => n.props['data-sb-option'] === 'candidate:deleteOnly').props['aria-pressed'], true, '只删 toggle stays on')
  // no selection: digits still trigger highlight, 只删 toggles its preference
  const noSel = walk(renderEditorToolbar(Object.assign({}, props, { selected: null, selectedCells: [] })))
  noSel.find((n) => n.props['data-sb-option'] === 'candidate:4').props.onClick()
  assert.deepEqual(hlCalls, [4], '只删 + no selection: digit still toggles highlight')
  assert.deepEqual(actCalls.slice(2), [], '只删 + no selection: no candidate edit')
  // switch off: option is unpressed and digit action is the normal toggle (no removeOnly)
  const offCalls = []
  const offBar = walk(renderEditorToolbar(Object.assign({}, props, { candidateDeleteOnly: false, onAction: (a) => offCalls.push(a) })))
  assert.equal(offBar.find((n) => n.props['data-sb-option'] === 'candidate:deleteOnly').props['aria-pressed'], false, '只删 toggle unpressed when off')
  assert.equal(offBar.find((n) => n.props['data-sb-option'] === 'candidate:deleteOnly').props['data-sb-candidate-delete-only'], 'false', '只删 toggle off state attr')
  offBar.find((n) => n.props['data-sb-option'] === 'candidate:2').props.onClick()
  assert.deepEqual(offCalls, [{ type: 'candidate', digit: 2 }], 'switch off: candidate digit is the normal toggle action again')
  assert.equal(offBar.find((n) => n.props['data-sb-toolbar-note'] !== undefined), undefined, 'switch off: no delete-only note row')
}
// border mode without selection: directions are shown but disabled
const noSelBorder = walk(renderEditorToolbar({ editor: initial, selected: null, mode: 'border', edited: false, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {} }))
assert.equal(noSelBorder.filter((n) => n.props['data-sb-option']).length, 4)
assert.ok(noSelBorder.filter((n) => n.props['data-sb-option']).every((n) => n.props.disabled === true), 'border directions are disabled without a selected cell')
const selToolbar = renderEditorToolbar({ editor: filledEditor, selected: 'r5c1', mode: 'digit', edited: true, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {} })
const selNodes = walk(selToolbar)
assert.equal(selNodes.filter((n) => n.props['data-sb-option']).length, 10, '9 digits + clear')
assert.equal(selNodes.find((n) => n.props['data-sb-option'] === 'digit:4').props['aria-pressed'], true)
assert.equal(selNodes.find((n) => n.props['data-sb-selected']).props['data-sb-selected'], 'r5c1')
assert.match(flattenText(selNodes.find((n) => n.props['data-sb-selected'])), /r5c1 · = 4/)
const modeCalls = []
const optCalls = []
const resetCalls = []
const toolSpy = renderEditorToolbar({ editor: filledEditor, selected: 'r5c1', mode: 'border', edited: true, colorOptions: model.colorOptions, onMode: (m) => modeCalls.push(m), onAction: (a) => optCalls.push(a), onReset: () => resetCalls.push(1) })
const spyNodes = walk(toolSpy)
assert.equal(spyNodes.filter((n) => n.props['data-sb-option']).length, 4, 'four border directions')
assert.equal(spyNodes.find((n) => n.props['data-sb-option'] === 'border:up').props.disabled, false)
assert.equal(spyNodes.find((n) => n.props['data-sb-option'] === 'border:right').props.disabled, false)
spyNodes.filter((n) => n.props['data-sb-tool']).forEach((n) => n.props.onClick())
assert.deepEqual(modeCalls, ['digit', 'candidate', 'color', 'border', 'highlight', 'link', 'candcolor', 'two'])
spyNodes.filter((n) => n.props['data-sb-option']).forEach((n) => n.props.onClick())
assert.deepEqual(optCalls.map((a) => a.type + ':' + (a.side || '')), ['border:up', 'border:right', 'border:down', 'border:left'])
const resetNode = spyNodes.find((n) => has(n, 'data-sb-reset'))
assert.equal(resetNode.props.disabled, false, '重做 enabled while edited')
assert.equal(flattenText(resetNode), '重做B', '重做 label is always 重做 + B key badge — no 再点一次重做 armed label')
assert.match(resetNode.props.title, /重启/, '重做 title explains the appended 重启 node')
assert.match(resetNode.props.title, /时间轴/, '重做 title says 重启 is appended to the timeline')
assert.match(resetNode.props.title, /题目最初/, '重做 title says it returns to 题目最初')
assert.equal(String(resetNode.props.style.border).includes('sb-reset-armed'), false, '重做 button has no armed/confirm styling')
resetNode.props.onClick()
assert.equal(resetCalls.length, 1)
const cleanResetNode = walk(renderEditorToolbar({ editor: initial, selected: null, mode: 'digit', edited: false, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {} })).find((n) => has(n, 'data-sb-reset'))
assert.equal(cleanResetNode.props.disabled, true, '重做 disabled at 题目最初')
assert.match(cleanResetNode.props.title, /当前已在题目最初/, 'disabled 重做 explains why')
// color mode exposes the six palette swatches + 无色
const colorBar = walk(renderEditorToolbar({ editor: filledEditor, selected: 'r5c1', mode: 'color', edited: true, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {} }))
assert.deepEqual(colorBar.filter((n) => n.props['data-sb-option']).map((n) => n.props['data-sb-option']), ['color:b', 'color:m', 'color:d', 'color:o', 'color:y', 'color:r', 'color:p', 'color:e', 'color:l', 'color:clear'])
assert.equal(colorBar.filter((n) => (n.props['data-sb-option'] || '').indexOf('color:') === 0 && n.props['data-sb-option'] !== 'color:clear').length, 9, 'nine colour swatches')
assert.equal(colorBar.find((n) => n.props['data-sb-option'] === 'color:d').props['aria-pressed'], true)
const purpleEditor = applyEditorAction(filledEditor, { type: 'color', cell: 'r5c1', label: 'p' })
const purpleModel = editorToModel(model, purpleEditor)
assert.equal(purpleModel.fills[9 * 4], '#b59bf0')
assert.equal(makeSnapshot(model, purpleEditor, purpleModel, 'record').colors.r5c1, 'purple')

// highlight mode: 9 digit buttons + clear; works without a selected cell, no board edit
const hlCalls = []
const hlBar = walk(renderEditorToolbar({
  editor: filledEditor, selected: null, mode: 'highlight', highlightDigit: 4, edited: true,
  colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {}, onHighlight: (d) => hlCalls.push(d),
}))
assert.deepEqual(hlBar.filter((n) => n.props['data-sb-option']).map((n) => n.props['data-sb-option']), ['highlight:1', 'highlight:2', 'highlight:3', 'highlight:4', 'highlight:5', 'highlight:6', 'highlight:7', 'highlight:8', 'highlight:9', 'highlight:xy', 'highlight:clear'], 'highlight tab: 9 digits + XY + clear (双值格 moved to 候选色 K)')
assert.equal(hlBar.find((n) => n.props['data-sb-option'] === 'highlight:bilocal'), undefined, '双值 is not a highlight option anymore')
assert.ok(/候选色 K/.test(flattenText(hlBar)) || /候选色/.test(flattenText(hlBar)), 'highlight note points 双值格 white boxes to 候选色 K')
assert.ok(hlBar.find((n) => n.props['data-sb-option'] === 'highlight:4').props['aria-pressed'] === true, 'active highlight digit is pressed')
assert.equal(hlBar.find((n) => n.props['data-sb-option'] === 'highlight:xy').props['aria-pressed'], false, 'XY is not pressed while a digit is highlighted')
assert.ok(hlBar.filter((n) => /^highlight:[1-9]$/.test(n.props['data-sb-option'] || '')).every((n) => n.props.disabled === false), 'highlight digits work without a selected cell')
assert.equal(hlBar.find((n) => n.props['data-sb-option'] === 'highlight:xy').props.disabled, false, 'XY option works without a selected cell')
assert.equal(hlBar.find((n) => n.props['data-sb-option'] === 'highlight:clear').props.disabled, false, 'clear enabled when a digit is highlighted')
hlBar.find((n) => n.props['data-sb-option'] === 'highlight:3').props.onClick()
hlBar.find((n) => n.props['data-sb-option'] === 'highlight:xy').props.onClick()
hlBar.find((n) => n.props['data-sb-option'] === 'highlight:clear').props.onClick()
assert.deepEqual(hlCalls, [3, 'xy', 0], 'highlight options report the digit / xy / 0 to clear')
const hlBarEmpty = walk(renderEditorToolbar({
  editor: filledEditor, selected: null, mode: 'highlight', highlightDigit: 0, edited: true,
  colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {}, onHighlight: () => {},
}))
assert.equal(hlBarEmpty.find((n) => n.props['data-sb-option'] === 'highlight:clear').props.disabled, true, 'clear disabled when nothing is highlighted')
assert.equal(hlBarEmpty.filter((n) => /^highlight:[1-9]$/.test(n.props['data-sb-option'] || '')).every((n) => n.props.disabled === false), true)
const hlBarXY = walk(renderEditorToolbar({
  editor: filledEditor, selected: null, mode: 'highlight', highlightDigit: 'xy', edited: true,
  colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {}, onHighlight: () => {},
}))
assert.equal(hlBarXY.find((n) => n.props['data-sb-option'] === 'highlight:xy').props['aria-pressed'], true, 'XY button pressed when the shared state is xy')
assert.equal(hlBarXY.find((n) => n.props['data-sb-option'] === 'highlight:clear').props.disabled, false, 'clear enabled when XY is active')
assert.ok(hlBarXY.filter((n) => /^highlight:[1-9]$/.test(n.props['data-sb-option'] || '')).every((n) => n.props['aria-pressed'] === false), 'no digit pressed while XY is active')
assert.ok(/XY：/.test(flattenText(hlBarXY)), 'XY note explains the bivalue highlight')
// highlight rendering: value cells get tint+ring, candidate cells get tint and accent candidate glyph.
const hlEditor = applyEditorAction(filledEditor, { type: 'candidate', cell: 'r5c2', digit: 4 })
const hlModel = editorToModel(model, hlEditor)
// pick a digit that exists as a value in the example (r5c1=4 was filled above; other values may exist)
const hlValueCells = [...hlModel.values.entries()].filter(([, entry]) => entry.digit === 4).map(([cell]) => cell)
assert.ok(hlValueCells.length >= 1, 'example has at least one placed 4 to highlight')
const hlSvg = renderBoardSvg(hlModel, { highlightDigit: 4, theme: LIGHT_THEME })
const hlNodes = walk(hlSvg)
const hlPaths = hlNodes.filter((n) => has(n, 'data-sb-highlight'))
assert.equal(hlPaths.filter((n) => n.props['data-sb-highlight'] === 'value').map((n) => n.props['data-sb-highlight-cell']).sort().join(','), hlValueCells.slice().sort().join(','), 'value highlight tints exactly the cells containing the digit')
// 续九 (2026-12-27 晚, correcting 续八): candidate cells whose candidates include the highlighted
// digit get the pale highlight background again — user: 「有相同高亮的话，还是那个格子，包括候选数
// 是包含对应高亮数字的那个格子也要…背景蓝色/浅灰色…现在没了」. Filled same-digit cells and
// candidate cells both get the pale tint (values also the ring); highlighted candidates keep the
// accent glyph (+ accent box border for boxed candidates).
const hlCandTints = hlPaths.filter((n) => n.props['data-sb-highlight'] === 'candidate')
const hlCandCells = [...hlModel.candidates.entries()].filter(([cell, ds]) => !hlModel.values.has(cell) && ds.indexOf(4) >= 0).map(([cell]) => cell).sort().join(',')
assert.equal(hlCandTints.map((n) => n.props['data-sb-highlight-cell']).sort().join(','), hlCandCells, 'candidate highlight tints exactly the cells whose candidates include the digit (续九 restored), got ' + JSON.stringify(hlCandTints.map((n) => n.props['data-sb-highlight-cell'])))
assert.ok(hlCandCells.indexOf('r5c2') >= 0, 'r5c2 (added candidate 4) is tinted')
assert.ok(hlCandTints.every((n) => n.props.fill === LIGHT_THEME.highlightFill), 'candidate cells get the pale highlight background (浅灰/浅蓝)')
const hlCandGlyph = hlNodes.find((n) => n.props['data-sb-candidate'] === 'r5c2:4')
assert.equal(hlCandGlyph && hlCandGlyph.props.fill, LIGHT_THEME.accent, 'highlighted candidate still uses the accent glyph')
assert.equal(hlCandGlyph && hlCandGlyph.props.fontWeight, 800, 'highlighted candidate glyph stays bold')
// Unselected highlighted candidate: its unboxed fake plate adds the SAME highlightFill shade as
// the cell behind it (plate + shade == cell tint; no extra darker/lighter square).
const hlCandShade = hlNodes.find((n) => n.props['data-sb-cand-mask-shade'] === 'r5c2:4')
assert.equal(hlCandShade && hlCandShade.props.fill, LIGHT_THEME.highlightFill, 'unselected highlighted candidate plate shade == highlightFill (matches cell pale fill)')
// Selected + highlighted (续二十一 2026-12-28 21:34–21:36 user: 「selected 会把本来淡蓝色的
// 变成白色背景」): selection is a blue BORDER ONLY on top — it never repaints a highlighted cell
// white. The highlight tint stays on selected cells too, and a selected highlighted candidate's
// unboxed fake plate gets the SAME highlightFill shade so plate+shade == cell tint (uniform pale
// blue; the selection rect/outline are separate top layers, covered by tool-loop).
const hlSelValueCell = hlValueCells[0]
const hlSelSvg = walk(renderBoardSvg(hlModel, { highlightDigit: 4, selectedCells: ['r5c2', hlSelValueCell], theme: LIGHT_THEME }))
const hlSelCandTint = hlSelSvg.find((n) => n.props['data-sb-highlight'] === 'candidate' && n.props['data-sb-highlight-cell'] === 'r5c2')
assert.equal(hlSelCandTint && hlSelCandTint.props.fill, LIGHT_THEME.highlightFill, 'selected highlighted candidate cell keeps the highlight tint (selection never turns it white)')
assert.equal(hlSelSvg.find((n) => n.props['data-sb-cand-mask-shade'] === 'r5c2:4') && hlSelSvg.find((n) => n.props['data-sb-cand-mask-shade'] === 'r5c2:4').props.fill, LIGHT_THEME.highlightFill, 'selected highlighted candidate plate gets the highlightFill shade (matches the cell tint)')
assert.equal(hlSelSvg.find((n) => n.props['data-sb-cand-mask'] === 'r5c2:4').props.fill, LIGHT_THEME.blank, 'selected highlighted candidate plate keeps the blank fill under the shade')
// selected value cell: tint stays highlightFill; ring still marks the highlight.
const hlSelValueTint = hlSelSvg.find((n) => n.props['data-sb-highlight'] === 'value' && n.props['data-sb-highlight-cell'] === hlSelValueCell)
assert.equal(hlSelValueTint && hlSelValueTint.props.fill, LIGHT_THEME.highlightFill, 'selected highlighted value cell keeps the highlight tint (selection never turns it white)')
assert.ok(hlSelSvg.some((n) => n.props['data-sb-highlight-ring'] === hlSelValueCell), 'selected highlighted value cell keeps its accent ring')
assert.equal(hlNodes.filter((n) => has(n, 'data-sb-highlight-ring')).length, hlValueCells.length, 'each highlighted value gets an accent ring')
assert.equal(hlNodes.filter((n) => n.props['data-sb-highlight-digit'] === '4').length, hlPaths.length + hlValueCells.length, 'all highlight nodes carry the digit')
// 双值格 = bi-local helper (same digit in exactly two candidate cells of a row/column;
// chaos example rows/cols + same-colour groups, no 3×3 boxes). The white background box
// itself is candidate COLOUR 'white' (候选色 K → 双值), not a highlight mode.
const biModel = parseSpec(JSON.stringify({
  id: 'BiT', title: '双值格测试',
  candidates: { r1c1: [2, 3], r1c2: [2, 4], r1c3: [3, 4], r1c4: [2, 3, 4], r2c1: [2, 5], r2c2: [5, 6] },
}))
const biKeys = [...biLocalKeysForModel(biModel)].sort()
// row2: 5 in r2c1/r2c2 (2) → both; col1: 2 in r1c1/r2c1 (2) → both; row1 has 2/3/4 in 3 cells each → none.
assert.deepEqual(biKeys, ['r1c1:2', 'r2c1:2', 'r2c1:5', 'r2c2:5'], 'bi-local = same digit exactly two candidate cells in a row/col, got ' + JSON.stringify(biKeys))
// White candidate colour renders the box; only candidates coloured white are boxed.
const biCols = { r1c1: { '2': 'white' }, r2c1: { '2': 'white', '5': 'white' }, r2c2: { '5': 'white' }, r1c2: { '4': 'blue' } }
const biSvg = walk(renderBoardSvg(biModel, { candColors: biCols, theme: LIGHT_THEME }))
const biMarks = biSvg.filter((n) => has(n, 'data-sb-bilocal')).map((n) => ({ id: n.props['data-sb-bilocal'], fill: n.props.fill, weight: n.props.fontWeight, color: n.props['data-sb-cand-color'] })).sort((a, b) => a.id.localeCompare(b.id))
assert.deepEqual(biMarks.map((m) => m.id), biKeys, 'white candidate colours mark exactly the bi-local candidates, got ' + JSON.stringify(biMarks))
assert.ok(biMarks.every((m) => m.fill === '#16202c' && m.weight === 800 && m.color === 'white'), 'white candidate colour uses dark ink + 800 on the white box, got ' + JSON.stringify(biMarks))
const biBoxes = biSvg.filter((n) => has(n, 'data-sb-bilocal-box')).map((n) => ({ id: n.props['data-sb-bilocal-box'], fill: n.props.fill })).sort((a, b) => a.id.localeCompare(b.id))
assert.deepEqual(biBoxes.map((b) => b.id), biKeys, 'one white background box per white candidate colour')
assert.ok(biBoxes.every((b) => b.fill === '#ffffff'), 'bi-local boxes have a white background, got ' + JSON.stringify(biBoxes))
// Candidate colouring renders as a small box with a BACKGROUND colour for every palette
// colour (not just white): blue → light-blue box + dark ink, no data-sb-bilocal.
const biBlue = biSvg.find((n) => n.props['data-sb-candidate'] === 'r1c2:4')
assert.equal(biBlue && biBlue.props.fill, '#16202c', 'coloured candidate glyph uses dark ink on its box')
assert.equal(biBlue && biBlue.props.fontWeight, 800, 'coloured candidate glyph is bold')
assert.equal(biBlue && biBlue.props['data-sb-cand-color'], 'blue', 'coloured candidate carries data-sb-cand-color')
assert.equal(biBlue && has(biBlue, 'data-sb-bilocal'), false, 'non-white candidate colour is not a 双值格 white box')
const biBlueBox = biSvg.find((n) => n.props['data-sb-cand-box'] === 'r1c2:4')
assert.equal(biBlueBox && biBlueBox.props.fill, T.SOFT.blue, 'blue candidate gets a small light-blue background box')
assert.equal(biBlueBox && biBlueBox.props['data-sb-cand-box-color'], 'blue', 'box carries its colour name')
assert.equal(biBlueBox && has(biBlueBox, 'data-sb-bilocal-box'), false, 'blue box is not tagged as a 双值格 white box')
const biNon = biSvg.find((n) => n.props['data-sb-candidate'] === 'r1c2:2')
assert.equal(biNon && has(biNon, 'data-sb-bilocal'), false, 'candidate without a colour is not marked')
assert.equal(biSvg.filter((n) => has(n, 'data-sb-cand-box')).length, biKeys.length + 1, 'one background box per coloured candidate (4 white + 1 blue)')
assert.equal(biSvg.filter((n) => has(n, 'data-sb-highlight')).length, 0, '双值格 colouring uses its own box layer, not digit/XY tint nodes')
// White boxes are independent from highlight: H+2 keeps white boxes; highlighted white candidates
// use the dark accent on the white box (readable in both themes).
const biHlSvg = walk(renderBoardSvg(biModel, { candColors: biCols, highlightDigit: 2, theme: LIGHT_THEME }))
assert.equal(biHlSvg.filter((n) => has(n, 'data-sb-bilocal-box')).length, biKeys.length, 'highlighting digit 2 does not remove white background boxes')
assert.equal(biHlSvg.find((n) => n.props['data-sb-bilocal'] === 'r1c1:2').props.fill, LIGHT_THEME.accent, 'highlighted white candidate uses the dark accent on its white box')
// 续九 (correcting 续八): candidate-only highlight (no placed 2 here) tints the 双值格 cells
// whose candidates include 2 (r1c1, r2c1) with the pale highlight background again.
const biCandTints = biHlSvg.filter((n) => n.props['data-sb-highlight'] === 'candidate').map((n) => n.props['data-sb-highlight-cell']).sort()
// every candidate cell containing 2: 双值格 r1c1/r2c1 + candidate cells r1c2/r1c4.
assert.deepEqual(biCandTints, ['r1c1', 'r1c2', 'r1c4', 'r2c1'], 'candidate cells containing the highlighted candidate 2 get the pale highlight background (续九), incl. 双值格 r1c1/r2c1')
assert.ok(biHlSvg.filter((n) => n.props['data-sb-highlight'] === 'candidate').every((n) => n.props.fill === LIGHT_THEME.highlightFill), 'candidate highlight tints use highlightFill')
assert.equal(biHlSvg.find((n) => n.props['data-sb-candidate'] === 'r1c1:2').props.fill, LIGHT_THEME.accent, 'highlighted candidate glyph still uses the accent colour')
// Unselected highlighted 双值格 r1c1: the unboxed candidate 3's plate gets the highlightFill shade
// (so it matches the cell's pale background); the white-boxed candidate 2 stays a white box.
assert.equal(biHlSvg.find((n) => n.props['data-sb-cand-mask-shade'] === 'r1c1:3').props.fill, LIGHT_THEME.highlightFill, 'unselected highlighted 双值格: unboxed candidate 3 plate shade == highlightFill')
assert.equal(biHlSvg.some((n) => n.props['data-sb-cand-mask-shade'] === 'r1c1:2'), false, 'white-boxed candidate 2 never has a fake-plate shade')
// Selected highlighted 双值格 r1c1 (续二十一 21:34–21:36): selection is border-only — r1c1 keeps
// its pale highlight tint (highlightFill), and its unboxed candidate 3 plate gets the same shade
// (plate+shade == cell tint; no white patch); its white-boxed candidate 2 stays a white box.
// Unselected r2c1 keeps its pale background → the highlight no longer depends on selection.
const biHlSel = walk(renderBoardSvg(biModel, { candColors: biCols, highlightDigit: 2, selectedCells: ['r1c1'], theme: LIGHT_THEME }))
const biSelTint = biHlSel.find((n) => n.props['data-sb-highlight'] === 'candidate' && n.props['data-sb-highlight-cell'] === 'r1c1')
assert.equal(biSelTint && biSelTint.props.fill, LIGHT_THEME.highlightFill, 'selected 双值格 keeps the highlight tint (selection never turns it white)')
assert.equal(biHlSel.filter((n) => String(n.props['data-sb-cand-mask-shade'] || '').startsWith('r1c1:')).length, 1, 'selected 双值格 gets the highlightFill shade for its unboxed candidate 3 plate (matches cell tint)')
assert.equal(biHlSel.find((n) => n.props['data-sb-cand-mask-shade'] === 'r1c1:3').props.fill, LIGHT_THEME.highlightFill, 'selected 双值格 unboxed candidate 3 plate shade == highlightFill')
assert.equal(biHlSel.find((n) => n.props['data-sb-cand-mask'] === 'r1c1:3').props.fill, LIGHT_THEME.blank, 'selected 双值格 unboxed candidate plate keeps the blank fill under the shade')
assert.equal(biHlSel.find((n) => n.props['data-sb-highlight'] === 'candidate' && n.props['data-sb-highlight-cell'] === 'r2c1').props.fill, LIGHT_THEME.highlightFill, 'unselected highlighted 双值格 r2c1 keeps the pale highlight background')
assert.equal(biHlSel.filter((n) => String(n.props['data-sb-cand-mask-shade'] || '').startsWith('r2c1:')).length, 0, 'unselected r2c1 has only white-boxed candidates (2,5) → no fake-plate shade; its white boxes stay white on the pale cell')
assert.equal(biHlSel.filter((n) => String(n.props['data-sb-cand-mask-shade'] || '').startsWith('r1c2:')).length, 1, 'unselected candidate cell r1c2 keeps the highlightFill shade for its unboxed candidate 2')
// dark theme: white box + dark ink; highlighted white candidate uses the dark accent (#0b4fbd)
const biSvgDark = walk(renderBoardSvg(biModel, { candColors: biCols, theme: DARK_THEME }))
const biBoxDark = biSvgDark.find((n) => n.props['data-sb-bilocal-box'] === 'r2c1:5')
// 2026-12-27 annotation spec CON-02: dark white boxes use #e9eef5 (15.2:1 vs board, not
// pure-white 17.7:1 glare); light boxes get a .56 border (3.87:1, visible on white).
assert.equal(biBoxDark && biBoxDark.props.fill, '#e9eef5', 'dark theme white box = #e9eef5 (non-glare light fill, 15.2:1)')
assert.equal(biBoxDark && biBoxDark.props.stroke, 'rgba(15,21,29,.46)', 'dark theme white box gets a stronger dark border')
assert.equal(biBoxDark && biBoxDark.props.strokeWidth, 1.3, 'white box border is 1.3 (not the 1.1 palette hairline)')
const biBoxLight = biSvg.find((n) => n.props['data-sb-bilocal-box'] === 'r2c1:5')
assert.equal(biBoxLight && biBoxLight.props.stroke, 'rgba(22,34,54,.56)', 'light theme white box border .56 (3.87:1 vs white, visible)')
assert.equal(biBoxLight && biBoxLight.props.strokeWidth, 1.3, 'light white box border is 1.3')
assert.equal(biSvgDark.find((n) => n.props['data-sb-bilocal'] === 'r2c1:5').props.fill, '#16202c', 'dark theme white-coloured glyph stays dark on the white box')
const biHlDark = walk(renderBoardSvg(biModel, { candColors: biCols, highlightDigit: 2, theme: DARK_THEME }))
assert.equal(biHlDark.find((n) => n.props['data-sb-bilocal'] === 'r1c1:2').props.fill, '#0b4fbd', 'dark theme highlighted white candidate uses dark accent (#0b4fbd) on white')
// Palette candidate box in dark theme uses the dark soft fill + light ink; highlighted box keeps ink + accent border.
const biBlueDark = walk(renderBoardSvg(biModel, { candColors: biCols, theme: DARK_THEME }))
const biBlueDarkBox = biBlueDark.find((n) => n.props['data-sb-cand-box'] === 'r1c2:4')
assert.equal(biBlueDarkBox && biBlueDarkBox.props.fill, T.SOFT_DARK.blue, 'dark theme blue candidate box uses the dark soft fill')
assert.equal(biBlueDark.find((n) => n.props['data-sb-candidate'] === 'r1c2:4').props.fill, '#f8fafc', 'dark theme coloured glyph uses light ink on the dark box')
const biBlueHl = walk(renderBoardSvg(biModel, { candColors: biCols, highlightDigit: 4, theme: LIGHT_THEME }))
assert.equal(biBlueHl.find((n) => n.props['data-sb-candidate'] === 'r1c2:4').props.fill, '#16202c', 'highlighted blue-box candidate keeps dark ink for readability')
assert.equal(biBlueHl.find((n) => n.props['data-sb-cand-box'] === 'r1c2:4').props.stroke, '#0b4fbd', 'highlighted coloured box gets an accent border')
// 续九: candidate-only highlight (no placed 4 here) tints the candidate cells containing 4
// (r1c2, r1c3, r1c4); the highlighted blue-box candidate keeps its ink and gets the accent border.
assert.deepEqual(biBlueHl.filter((n) => n.props['data-sb-highlight'] === 'candidate').map((n) => n.props['data-sb-highlight-cell']).sort(), ['r1c2', 'r1c3', 'r1c4'], 'candidate-only highlight tints every candidate cell containing 4 (续九)')
// candidate colour round-trip: white is accepted by normalization even when not a cell palette colour;
// snapshot carries it; candidate colour clear clears it.
assert.deepEqual(normalizeCandColors({ r1c1: { '2': 'white' }, r2c1: { '1': 'red' } }, new Set(['blue'])), { r1c1: { '2': 'white' } }, 'normalizeCandColors always allows white; other names follow palette')
const whiteEd = withCandColor(hlEditor, 'r5c2', 4, 'white')
assert.equal(countCandColors(whiteEd.candColors), 1, 'white counts as a candidate colour')
assert.equal(countCandColorName(whiteEd.candColors, 'white'), 1, 'white candidate colour counted')
assert.deepEqual(makeSnapshot(model, whiteEd, editorToModel(model, whiteEd), 'record').candColors, { r5c2: { '4': 'white' } }, 'snapshot persists white candidate colour (双值格)')
assert.deepEqual(parseSpec(JSON.stringify({ ...example, candColors: { r5c2: { '4': 'white' } } })).candColors, { r5c2: { '4': 'white' } }, 'parseSpec keeps white candidate colour in candColors')
// 候选色 K toolbar: 9 swatches + 清除 = 10 options; 双值 is a quick toggle next to 多选 (any tool);
// 双色 is a dedicated tab (T). 双值 pressed reflects white/auto, action callback fires.
const biBarCalls = []
const biBar = walk(renderEditorToolbar({
  editor: whiteEd, selected: null, mode: 'candcolor', candBrush: 'blue', candColorCount: countCandColors(whiteEd.candColors), candClearableCount: 0,
  biLocalActive: true, onCandBrush: () => {}, onClearCandColors: () => {}, onBiLocalColor: () => biBarCalls.push(1),
  edited: true, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {},
}))
assert.deepEqual(biBar.filter((n) => n.props['data-sb-option']).map((n) => n.props['data-sb-option']), ['candcolor:blue', 'candcolor:magenta', 'candcolor:green', 'candcolor:orange', 'candcolor:yellow', 'candcolor:red', 'candcolor:purple', 'candcolor:grey', 'candcolor:lime', 'candcolor:clear'], '候选色 K: 9 swatches + 清除 = 10 options (双值/双色 live outside K)')
assert.equal(biBar.find((n) => n.props['data-sb-option'] === 'candcolor:clear').props.disabled, true, 'K 清除 disabled when only 双值 white boxes exist (清除 never clears 双值/双色)')
assert.ok(/清除只清候选色/.test(flattenText(biBar)) && /双值白框\/双色网保留/.test(flattenText(biBar)), 'K note says 清除 only clears candidate colours and keeps 双值 white boxes / 双色 nets, got ' + JSON.stringify(flattenText(biBar)))
assert.equal(biBar.find((n) => n.props['data-sb-option'] === 'candcolor:blue').props['aria-pressed'], true, 'current brush (blue) stays pressed independently of the white boxes')
const biToggle = biBar.find((n) => has(n, 'data-sb-bilocal-toggle'))
assert.ok(biToggle, '双值 quick toggle rendered in the info row')
assert.equal(biToggle.props['aria-pressed'], true, '双值 pressed when white candidate colour exists')
assert.equal(biToggle.props['data-sb-bilocal-auto'], 'false', 'auto-follow flag false when only static whites exist')
biToggle.props.onClick()
assert.deepEqual(biBarCalls, [1], '双值 quick toggle invokes the bi-local white-colour action')
assert.ok(/双值格/.test(flattenText(biBar)) && /白色背景方框/.test(flattenText(biBar)), '候选色 note explains the 双值格 white boxes')
const biBarAuto = walk(renderEditorToolbar({
  editor: whiteEd, selected: null, mode: 'candcolor', candBrush: 'blue', candColorCount: countCandColors(whiteEd.candColors),
  biLocalActive: true, biLocalAuto: true, onCandBrush: () => {}, onClearCandColors: () => {}, onBiLocalColor: () => {},
  edited: true, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {},
}))
assert.equal(biBarAuto.find((n) => has(n, 'data-sb-bilocal-toggle')).props['data-sb-bilocal-auto'], 'true', 'auto-follow flag exposed on the 双值 toggle')
assert.ok(/自动/.test(flattenText(biBarAuto)) && /随盘面自动更新/.test(flattenText(biBarAuto)), 'auto-follow note says 自动/随盘面自动更新')
const biBarOff = walk(renderEditorToolbar({
  editor: filledEditor, selected: null, mode: 'candcolor', candBrush: 'blue', candColorCount: 0, candClearableCount: 0,
  biLocalActive: false, onCandBrush: () => {}, onClearCandColors: () => {}, onBiLocalColor: () => {},
  edited: true, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {},
}))
assert.equal(biBarOff.find((n) => has(n, 'data-sb-bilocal-toggle')).props['aria-pressed'], false, '双值 unpressed with no white candidate colour')
assert.equal(biBarOff.find((n) => n.props['data-sb-option'] === 'candcolor:clear').props.disabled, true, '清除 disabled with no candidate colours')
// 双值 toggle sits immediately next to 多选 in every tool (card tabs row + sidebar info row).
for (const [layout, modes] of [[false, ['digit', 'candidate', 'highlight', 'link', 'two', 'candcolor']], [true, ['digit', 'two', 'candcolor']]]) {
  for (const m of modes) {
    const barRoot = renderEditorToolbar({ editor: initial, selected: 'r1c1', mode: m, edited: false, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {}, onMultiToggle: () => {}, onBiLocalColor: () => {}, onTwoPair: () => {}, onClearTwoNets: () => {}, sidebarLayout: layout, largeControls: false, twoPair: 'blue-orange', twoLayers: [], biLocalActive: true, biLocalAuto: true })
    const row = layout ? barRoot.children[2] : barRoot.children[1]
    const kids = Array.isArray(row.children) ? row.children : [row.children]
    const ti = kids.findIndex((k) => k && k.props && k.props['data-sb-bilocal-toggle'] !== undefined)
    const mi = kids.findIndex((k) => k && k.props && k.props['data-sb-multi-toggle'] !== undefined)
    const ai = row.children.findIndex((k) => k && has(k, 'data-sb-autosingle-toggle'))
    assert.ok(ti >= 0 && ai >= 0 && mi >= 0, '双值 + 自动1 + 多选 all rendered in ' + (layout ? 'sidebar info row' : 'card tabs row') + ' (' + m + ')')
    assert.equal(ai, ti + 1, '自动1 sits immediately after 双值 (' + m + ', ' + (layout ? 'sidebar' : 'card') + ')')
    assert.equal(mi, ai + 1, '多选 sits immediately after 自动1 (' + m + ', ' + (layout ? 'sidebar' : 'card') + ')')
    assert.equal(row.children[ai].props['aria-keyshortcuts'], 'C', '自动1 carries shortcut C')
    assert.equal(kids[ti].props['aria-pressed'], true, '双值 pressed state propagates in ' + m)
  }
}

// 双值 must NOT overwrite candidates that already have another candidate colour:
// biLocalWhitePlan returns white-box targets (uncoloured) and skipped (already coloured).
const biWhiteClean = biLocalWhitePlan(biModel, {})
assert.deepEqual(biWhiteClean.keys, biKeys, 'biLocalWhitePlan lists every bi-local candidate')
assert.deepEqual(biWhiteClean.target, biKeys, 'all uncoloured bi-local candidates are white targets')
assert.deepEqual(biWhiteClean.skipped, [], 'nothing skipped when there are no other colours')
assert.deepEqual(biWhiteClean.whites, [], 'no white candidates yet')
const biWhiteSkip = biLocalWhitePlan(biModel, { r2c1: { '5': 'red' }, r1c1: { '2': 'white' } })
assert.deepEqual(biWhiteSkip.skipped, ['r2c1:5'], 'a bi-local candidate with another colour (red) is skipped / preserved')
assert.deepEqual(biWhiteSkip.whites, ['r1c1:2'], 'existing white candidates are reported as whites')
assert.deepEqual(biWhiteSkip.target, ['r1c1:2', 'r2c1:2', 'r2c2:5'], 'targets = uncoloured + already-white; red r2c1:5 is not overwritten')
// 双值 toggling off removes whites only; a skipped colour stays
const biSkipEditor = withCandColor(withCandColor(hlEditor, 'r5c2', 4, 'red'), 'r5c2', 5, 'white')
assert.equal(countCandColorName(biSkipEditor.candColors, 'white'), 1)
const biSkipAfter = biLocalWhitePlan(biModel, { r2c1: { '5': 'red' } })
assert.equal(biSkipAfter.skipped.length, 1)

// Reactive 双值: syncBiLocalWhites reconciles the white layer to the CURRENT bi-local set.
const syncBase = createEditorState(biModel)
assert.deepEqual(syncBase.candColors, {}, 'fresh editor has no candidate colours')
const syncedEd = syncBiLocalWhites(syncBase, biModel)
assert.notEqual(syncedEd, syncBase, 'sync adds whites when bi-local candidates are uncoloured')
assert.deepEqual(syncedEd.candColors, { r1c1: { '2': 'white' }, r2c1: { '2': 'white', '5': 'white' }, r2c2: { '5': 'white' } }, 'sync whites every uncoloured bi-local candidate, got ' + JSON.stringify(syncedEd.candColors))
assert.equal(syncBiLocalWhites(syncedEd, biModel), syncedEd, 'no-op sync returns the same editor reference (effect safe)')
const dirtyAuto = withCandColor(withCandColor(withCandColor(syncedEd, 'r1c1', 2, 'blue'), 'r1c1', 3, 'white'), 'r2c1', 5, 'red')
const dirtySynced = syncBiLocalWhites(dirtyAuto, biModel)
assert.deepEqual(dirtySynced.candColors, { r1c1: { '2': 'blue' }, r2c1: { '2': 'white', '5': 'red' }, r2c2: { '5': 'white' } }, 'sync keeps other colours (blue/red), removes stale white on non-bi-local r1c1:3, whites only uncoloured bi-local nodes, got ' + JSON.stringify(dirtySynced.candColors))
// board/candidate change (model changes): r1c1:2 loses bi-local status and its white is removed;
// newly bi-local 7s (row2 pair + col1 pair) get white; other colours still preserved.
const biChangedModel = parseSpec(JSON.stringify({ title: '双值变化', candidates: { r1c1: [2, 3], r2c1: [2, 5, 7], r2c2: [5, 7], r3c1: [2, 7] } }))
const biChangedEd = syncBiLocalWhites(syncedEd, biChangedModel)
assert.deepEqual(biChangedEd.candColors, {
  r2c1: { '5': 'white', '7': 'white' }, r2c2: { '5': 'white', '7': 'white' }, r3c1: { '7': 'white' },
}, 'sync follows the changed bi-local set (r1c1:2 white removed; new row2/col1 7 pairs get white), got ' + JSON.stringify(biChangedEd.candColors))
assert.equal(syncBiLocalWhites(biChangedEd, biChangedModel), biChangedEd, 'second sync after board change is a no-op')
// no bi-local candidates → all whites removed (other colours keep)
const biEmptyModel = parseSpec(JSON.stringify({ title: '无双值', candidates: { r1c1: [1, 2, 3], r1c2: [1, 2, 3], r1c3: [1, 2, 3] } }))
const biEmptiedEd = syncBiLocalWhites(dirtyAuto, biEmptyModel)
assert.deepEqual(biEmptiedEd.candColors, { r1c1: { '2': 'blue' }, r2c1: { '5': 'red' } }, 'when no bi-local candidates remain, sync removes all whites but keeps blue/red, got ' + JSON.stringify(biEmptiedEd.candColors))

// 强关系双色着色 = dedicated 双色 tool (tab T): preset colour pairs + one candidate start
// each; strong relations = same-cell exactly-2-candidates pair + same-digit conjugate pair.
// Networks are DERIVED from current candidates on every render (reactive), multiple
// networks coexist, network colours override manual candColors inside the network.
const strongModel = parseSpec(JSON.stringify({
  id: 'StT', title: '强关系双色测试',
  candidates: { r1c1: [1, 2], r1c2: [1, 3], r2c1: [2, 4], r3c3: [7, 8], r4c4: [5, 6, 9], r4c5: [5], r6c6: [1, 2, 3] },
}))
const strongSpecRaw = { id: 'StT', title: '强关系双色测试', candidates: { r1c1: [1, 2], r1c2: [1, 3], r2c1: [2, 4], r3c3: [7, 8], r4c4: [5, 6, 9], r4c5: [5], r6c6: [1, 2, 3] } }
assert.deepEqual(TWO_COLOR_PRESETS.map((p) => [p.id, p.a, p.b, p.aHex, p.bHex, p.aInk, p.bInk, p.label]), [
  ['navy-yellow', 'navy', 'yellow', '#123F9E', '#FFE066', '#ffffff', '#16202c', '夜航蓝/亮黄'],
  ['pine-pink', 'pine', 'pink', '#0A5544', '#86F58E', '#ffffff', '#16202c', '深绿/亮绿'],
  ['plum-green', 'plum', 'green', '#6B24C9', '#FFB8DC', '#ffffff', '#16202c', '紫/亮粉'],
  ['red-sky', 'red', 'sky', '#991B1B', '#7DD3FC', '#ffffff', '#16202c', '中国红/晴空蓝'],
], 'four high-contrast preset pairs: A deep fill + white ink, B light fill + dark ink')
assert.equal(twoColorInfo('navy').fill, '#123F9E', 'A token navy maps to the deep navy fill')
assert.equal(twoColorInfo('yellow').ink, '#16202c', 'B token yellow maps to dark ink')
assert.equal(twoColorInfo('red').presetId, 'red-sky', 'token red belongs to the 4th preset')
assert.equal(twoPresetById('blue-orange').id, 'navy-yellow', 'legacy blue-orange → navy-yellow')
assert.equal(twoPresetById('green-magenta').id, 'pine-pink', 'legacy green-magenta → pine-pink')
assert.equal(twoPresetById('purple-yellow').id, 'plum-green', 'legacy purple-yellow → plum-green')
assert.equal(twoPresetById('green-purple').id, 'pine-pink', 'legacy green-purple alias → pine-pink')
assert.equal(twoPresetById('magenta-lime').id, 'plum-green', 'legacy magenta-lime alias → plum-green')
assert.deepEqual(normalizeTwoNets({ 'blue-orange': 'r1c1:1', 'green-magenta': 'bogus', 'purple-yellow': 'r4c4:5', 'red-sky': 'r6c6:1', nope: 'r1c1:1' }), { 'navy-yellow': 'r1c1:1', 'plum-green': 'r4c4:5', 'red-sky': 'r6c6:1' }, 'normalizeTwoNets migrates old ids and keeps valid new preset→candidate starts only')
assert.deepEqual(normalizeTwoNets({ 'green-purple': 'r4c4:5', 'magenta-lime': 'r9c9:1' }), { 'pine-pink': 'r4c4:5', 'plum-green': 'r9c9:1' }, 'legacy preset ids (green-purple / magenta-lime) migrate to the new presets with their starts preserved')
assert.deepEqual(normalizeTwoNets({ 'blue-orange': 'r1c1:1', 'navy-yellow': 'r2c1:2' }), { 'navy-yellow': 'r2c1:2' }, 'canonical id wins when both canonical and legacy ids exist')
assert.deepEqual(normalizeTwoNets(null), {}, 'normalizeTwoNets handles null')
assert.equal(twoPresetById('green-magenta').label, '深绿/亮绿', 'twoPresetById resolves a legacy id to its new preset')
assert.equal(twoPresetById('nope').id, 'navy-yellow', 'unknown preset id falls back to the first pair')
// candidate-start plan: root = start candidate (colour A); only its component; isolated/missing start → empty
const planR1 = strongTwoColorPlan(strongModel, 'r1c1:1', TWO_COLOR_PRESETS[0])
assert.deepEqual(planR1.nodes, ['r1c1:1', 'r1c1:2', 'r1c2:1', 'r1c2:3', 'r2c1:2', 'r2c1:4'], 'start r1c1:1 → only its strong component, got ' + JSON.stringify(planR1.nodes))
assert.deepEqual(planR1.roots, ['r1c1:1'], 'the candidate start is the single root')
assert.deepEqual(Object.fromEntries(planR1.colors), {
  'r1c1:1': 'navy', 'r1c1:2': 'yellow', 'r1c2:1': 'yellow', 'r1c2:3': 'navy', 'r2c1:2': 'navy', 'r2c1:4': 'yellow',
}, 'BFS alternates navy(A)/yellow(B) from the start candidate, got ' + JSON.stringify(Object.fromEntries(planR1.colors)))
// a different start in the SAME component re-roots the colouring (r2c1:2 becomes navy, r1c1:1 becomes yellow)
const planR2 = strongTwoColorPlan(strongModel, 'r2c1:2', TWO_COLOR_PRESETS[0])
assert.equal(planR2.colors.get('r2c1:2'), 'navy', 'the start candidate always gets colour A')
assert.equal(planR2.colors.get('r1c1:1'), 'navy', 'same component started at r2c1:2 keeps r1c1:1 navy (even distance)')
assert.equal(planR2.colors.get('r1c1:2'), 'yellow', 'r1c1:2 flips to yellow (distance 1 from the new root)')
assert.equal(planR2.colors.get('r1c2:1'), 'yellow', 'r1c2:1 is yellow at distance 3')
const planR4 = strongTwoColorPlan(strongModel, 'r4c4:5', TWO_COLOR_PRESETS[0])
assert.deepEqual(planR4.nodes, ['r4c4:5', 'r4c5:5'], 'start r4c4:5 → only the r4c4:5/r4c5:5 component (r4c4:6/r4c4:9 outside), got ' + JSON.stringify(planR4.nodes))
assert.deepEqual(Object.fromEntries(planR4.colors), { 'r4c4:5': 'navy', 'r4c5:5': 'yellow' })
assert.deepEqual(strongTwoColorPlan(strongModel, 'r4c4:6', TWO_COLOR_PRESETS[0]).nodes, [], 'a 3-candidate cell candidate with no strong relation → empty network')
assert.deepEqual(strongTwoColorPlan(strongModel, 'r6c6:1', TWO_COLOR_PRESETS[0]).nodes, [], 'isolated candidate → empty network')
assert.deepEqual(strongTwoColorPlan(strongModel, 'r9c9:1', TWO_COLOR_PRESETS[0]).nodes, [], 'missing candidate → empty network')
assert.deepEqual(strongTwoColorPlan(strongModel, '', TWO_COLOR_PRESETS[0]).nodes, [], 'empty start → empty network')
assert.deepEqual(strongTwoColorPlan(strongModel, 'r1c1:1', { a: 'green', b: 'purple' }).nodes, planR1.nodes, 'custom palette pair keeps the same network')
// pair normalization / presets
assert.deepEqual(normalizeTwoPair({ a: 'green', b: 'purple' }), { a: 'green', b: 'purple' })
assert.deepEqual(normalizeTwoPair({ a: 'navy', b: 'sky' }), { a: 'navy', b: 'sky' }, 'new two-colour tokens are accepted as a pair')
assert.deepEqual(normalizeTwoPair({ a: 'green', b: 'green' }), T.DEFAULT_TWO_COLORS, 'equal pair falls back to default')
assert.deepEqual(normalizeTwoPair({ a: 'white', b: 'red' }), T.DEFAULT_TWO_COLORS, 'white is reserved for 双值; pair falls back to default')
assert.deepEqual(T.DEFAULT_TWO_COLORS, { a: 'navy', b: 'yellow' }, 'default pair is deep navy (A) + bright yellow (B)')
// odd cycle (7 strong edges) → BFS still colours from the start; conflicts report same-colour edges
const conflictModel = parseSpec(JSON.stringify({
  id: 'CgT', title: '强关系奇环',
  candidates: { r1c1: [1, 5, 9], r1c3: [5, 6], r5c3: [6, 7], r5c1: [7, 5] },
}))
const conflictPlan = strongTwoColorPlan(conflictModel, 'r5c3:6', TWO_COLOR_PRESETS[0])
assert.equal(conflictPlan.colors.get('r5c3:6'), 'navy', 'odd cycle still BFS-colours from the start')
assert.equal(conflictPlan.colors.get('r5c3:7'), 'yellow', 'neighbour of the root gets B')
assert.equal(conflictPlan.conflicts.length, 1, 'odd strong cycle reports exactly one same-colour edge, got ' + JSON.stringify(conflictPlan.conflicts))
const badConflict = conflictPlan.conflicts[0].split('|')
assert.equal(conflictPlan.colors.get(badConflict[0]), conflictPlan.colors.get(badConflict[1]), 'the conflict endpoints share a colour')
assert.deepEqual(normalizeTwoNets({ 'navy-yellow': 'r1c1:1', 'pine-pink': 'r4c4:5' }), { 'navy-yellow': 'r1c1:1', 'pine-pink': 'r4c4:5' }, 'two networks: navy/yellow from r1c1:1 + pine/pink from r4c4:5')
// overlay: 2 networks + manual colours; inside network overrides white; outside manual colour kept
const strongBaseCols = { r1c1: { '2': 'white' }, r6c6: { '1': 'red' }, r3c3: { '7': 'lime' } }
const strongNets = { 'navy-yellow': 'r1c1:1', 'pine-pink': 'r4c4:5' }
const strongResolved = resolveTwoColorLayers(strongModel, strongNets, strongBaseCols)
assert.equal(strongResolved.networkCount, 2, 'two active networks resolved')
assert.equal(strongResolved.netNodeCount, 8, 'network node union = 6 (navy/yellow) + 2 (pine/pink), got ' + String(strongResolved.netNodeCount))
assert.deepEqual(strongResolved.overlaps, [], 'disjoint components → no overlap')
assert.deepEqual(strongResolved.layers.map((l) => [l.preset.id, l.start, l.active, l.nodes.length]), [['navy-yellow', 'r1c1:1', true, 6], ['pine-pink', 'r4c4:5', true, 2], ['plum-green', '', false, 0], ['red-sky', '', false, 0]], 'layers: each of the 4 presets has its own start/net (unset presets inactive)')
assert.equal(strongResolved.colors.r1c1['2'], 'yellow', 'network overrides the white box on r1c1:2 inside the network')
assert.equal(strongResolved.colors.r4c4['5'], 'pine', 'second preset paints its own network pine/pink')
assert.equal(strongResolved.colors.r4c5['5'], 'pink', 'second preset B colour pink on r4c5:5')
assert.equal(strongResolved.colors.r6c6['1'], 'red', 'manual colour outside networks is preserved')
assert.equal(strongResolved.colors.r3c3['7'], 'lime', 'manual colour outside networks is preserved (2)')
assert.equal(strongResolved.owner['r1c1:1'], 'navy-yellow', 'owner map tags network nodes')
assert.equal(strongResolved.owner['r4c4:5'], 'pine-pink', 'owner map tags second network')
assert.equal(strongResolved.owner['r6c6:1'], undefined, 'manual colour has no network owner')
// render: network boxes carry data-sb-two-net/color; A = deep fill + white ink, B = light fill + dark ink; white overridden; outside box stays manual
const strongSvg = walk(renderBoardSvg(strongModel, { candColors: strongBaseCols, twoNets: strongNets, theme: LIGHT_THEME }))
const strongABox = strongSvg.find((n) => n.props['data-sb-cand-box'] === 'r1c1:1')
const strongBBox = strongSvg.find((n) => n.props['data-sb-cand-box'] === 'r1c1:2')
const strongPineBox = strongSvg.find((n) => n.props['data-sb-cand-box'] === 'r4c4:5')
const strongPinkBox = strongSvg.find((n) => n.props['data-sb-cand-box'] === 'r4c5:5')
const strongRedBox = strongSvg.find((n) => n.props['data-sb-cand-box'] === 'r6c6:1')
assert.equal(strongABox && strongABox.props.fill, '#123F9E', 'A side of network 1 gets the deep navy fill')
assert.equal(strongABox && strongABox.props['data-sb-two-net'], 'navy-yellow', 'network box tagged with its preset id')
assert.equal(strongABox && strongABox.props['data-sb-cand-box-color'], 'navy', 'network box reports token navy')
assert.equal(strongABox && strongABox.props['data-sb-two-color'], 'navy', 'network box tagged with A token navy')
assert.equal(strongBBox && strongBBox.props.fill, '#FFE066', 'B side of network 1 gets the bright yellow fill (overrides white)')
assert.equal(strongBBox && strongBBox.props['data-sb-cand-box-color'], 'yellow', 'overridden white box now reports yellow')
assert.equal(strongSvg.find((n) => n.props['data-sb-bilocal-box'] === 'r1c1:2'), undefined, 'white 双值 box is hidden inside a 双色 network')
assert.equal(strongPineBox && strongPineBox.props.fill, '#0A5544', 'network 2 A side gets the deep pine fill')
assert.equal(strongPinkBox && strongPinkBox.props.fill, '#86F58E', 'network 2 B side gets the bright green fill')
assert.equal(strongPinkBox && strongPinkBox.props['data-sb-two-net'], 'pine-pink', 'network 2 box tagged pine-pink')
assert.equal(strongRedBox && strongRedBox.props.fill, T.SOFT.red, 'manual red box outside networks stays on the K palette')
assert.equal(strongRedBox && strongRedBox.props['data-sb-two-net'], undefined, 'manual box is not tagged as a network')
const strongAGlyph = strongSvg.find((n) => n.props['data-sb-candidate'] === 'r1c1:1')
const strongBGlyph = strongSvg.find((n) => n.props['data-sb-candidate'] === 'r1c1:2')
assert.equal(strongAGlyph.props['data-sb-two-color'], 'navy', 'network glyph tagged with its A colour token')
assert.equal(strongAGlyph.props.fill, '#ffffff', 'A deep box uses white ink')
assert.equal(strongBGlyph.props['data-sb-two-color'], 'yellow', 'network glyph tagged with its B colour token')
assert.equal(strongBGlyph.props.fill, '#16202c', 'B light box uses dark ink')
assert.equal(strongSvg.find((n) => n.props['data-sb-candidate'] === 'r4c4:6').props.fill, T.LIGHT_THEME.candidate, 'unrelated candidate keeps normal ink (no box)')
const strongDark = walk(renderBoardSvg(strongModel, { candColors: strongBaseCols, twoNets: strongNets, theme: DARK_THEME }))
assert.equal(strongDark.find((n) => n.props['data-sb-cand-box'] === 'r4c4:5').props.fill, '#0A5544', 'dark theme keeps the same custom deep fill for A (not SOFT_DARK)')
assert.equal(strongDark.find((n) => n.props['data-sb-candidate'] === 'r4c4:5').props.fill, '#ffffff', 'dark theme A glyph uses white ink')
assert.equal(strongDark.find((n) => n.props['data-sb-cand-box'] === 'r4c5:5').props.fill, '#86F58E', 'dark theme keeps the same custom bright-green fill for B')
assert.equal(strongDark.find((n) => n.props['data-sb-candidate'] === 'r4c5:5').props.fill, '#16202c', 'dark theme B glyph keeps dark ink (fill is light)')
const strongHl = walk(renderBoardSvg(strongModel, { candColors: strongBaseCols, twoNets: strongNets, highlightDigit: 1, theme: LIGHT_THEME }))
assert.equal(strongHl.find((n) => n.props['data-sb-cand-box'] === 'r1c1:1').props.fill, '#123F9E', '高亮 does not change the network box fill')
assert.equal(strongHl.find((n) => n.props['data-sb-cand-box'] === 'r1c1:1').props.stroke, T.LIGHT_THEME.accent, 'highlighted network box gets the accent border')
assert.equal(strongHl.find((n) => n.props['data-sb-candidate'] === 'r1c1:1').props.fill, '#ffffff', 'highlighted A box keeps its white ink')
// reactive: board/candidate change recomputes networks from scratch
const strongChangedModel = parseSpec(JSON.stringify({
  id: 'StT', title: '强关系双色测试',
  candidates: { r1c1: [1, 2, 3], r1c2: [3], r2c1: [2, 4], r3c3: [7, 8], r4c4: [5, 6, 9], r4c5: [5], r6c6: [1, 2, 3] },
}))
const strongChanged = resolveTwoColorLayers(strongChangedModel, strongNets, strongBaseCols)
assert.deepEqual(strongChanged.layers.map((l) => [l.preset.id, l.active, l.nodes.length]), [['navy-yellow', false, 0], ['pine-pink', true, 2], ['plum-green', false, 0], ['red-sky', false, 0]], 'removing r1c2:1 isolates start r1c1:1 → navy/yellow network inactive while pine/pink stays')
assert.equal(strongChanged.colors.r4c4['5'], 'pine', 'surviving network still painted')
assert.equal(strongChanged.colors.r1c1['1'], undefined, 'network-derived r1c1:1 colour disappears (not in candColors)')
assert.equal(strongChanged.colors.r1c1['2'], 'white', 'manual white outside the broken network shows through again')
const strongChangedSvg = walk(renderBoardSvg(strongChangedModel, { candColors: strongBaseCols, twoNets: strongNets, theme: LIGHT_THEME }))
assert.equal(strongChangedSvg.filter((n) => n.props['data-sb-two-net'] === 'navy-yellow').length, 0, 'no navy/yellow boxes remain after the network breaks')
assert.equal(strongChangedSvg.find((n) => n.props['data-sb-bilocal-box'] === 'r1c1:2').props.fill, '#ffffff', 'white box outside the broken network is visible again')
assert.equal(strongChangedSvg.filter((n) => n.props['data-sb-cand-box'] && n.props['data-sb-two-net'] === 'pine-pink').length, 2, 'pine/pink boxes remain (reactive overlay)')
// overlap: two presets whose starts are in the SAME component → later preset wins; overlaps reported
const strongOverlap = resolveTwoColorLayers(strongModel, { 'navy-yellow': 'r1c1:1', 'pine-pink': 'r1c2:1' }, {})
assert.equal(strongOverlap.networkCount, 2, 'both layers active (same component, different starts)')
assert.equal(strongOverlap.overlaps.length, 6, 'all 6 component nodes overlap, got ' + String(strongOverlap.overlaps.length))
assert.equal(strongOverlap.owner['r1c1:1'], 'pine-pink', 'preset later in the order wins overlapping nodes')
assert.equal(strongOverlap.colors.r1c1['1'], 'pink', 'overlap node takes the later preset B colour (pine/pink BFS from r1c2:1)')
assert.equal(strongOverlap.colors.r1c2['1'], 'pine', 'later preset root keeps colour A')
assert.equal(strongOverlap.colors.r2c1['4'], 'pine', 'overlap node r2c1:4 gets the later preset A colour')
// snapshot / parseSpec / editor draft: twoNets persists as annotation, stateId unchanged
const twoEd = Object.assign({}, createEditorState(strongModel), { candColors: { r6c6: { '1': 'red' } }, twoNets: strongNets })
const twoSnapBase = makeSnapshot(strongModel, twoEd, editorToModel(strongModel, twoEd), 'record')
assert.deepEqual(twoSnapBase.twoNets, strongNets, 'snapshot persists twoNets (preset→candidate start map)')
assert.deepEqual(twoSnapBase.candColors, { r6c6: { '1': 'red' } }, 'snapshot candColors keeps only manual colours (networks are derived)')
assert.equal(twoSnapBase.stateId, strongModel.state.stateId, 'twoNets is an annotation: stateId unchanged')
assert.equal(twoSnapBase.edited, true, 'twoNets changes count as edited annotations')
const parsedTwo = parseSpec(JSON.stringify({ ...strongSpecRaw, candColors: { r6c6: { '1': 'red' } }, twoNets: strongNets }))
assert.deepEqual(parsedTwo.twoNets, strongNets, 'parseSpec accepts twoNets')
assert.equal(parseSpec(JSON.stringify(strongSpecRaw)).twoNets, undefined, 'legacy card without twoNets stays undefined (migration eligible)')
assert.deepEqual(parseSpec(JSON.stringify({ ...strongSpecRaw, twoNets: {} })).twoNets, {}, 'explicit empty twoNets stays {} (not migrated)')
assert.deepEqual(parseSpec(JSON.stringify({ ...strongSpecRaw, twoNets: { 'blue-orange': 'r4c4:5' } })).twoNets, { 'navy-yellow': 'r4c4:5' }, 'parseSpec normalizes old twoNets ids to the new presets')
const parsedTwoSvg = walk(renderBoardSvg(parsedTwo, { theme: LIGHT_THEME }))
assert.equal(parsedTwoSvg.find((n) => n.props['data-sb-cand-box'] === 'r4c4:5').props.fill, '#0A5544', 'renderBoardSvg derives network boxes (custom fill) straight from a parsed model with twoNets')
const normalizedTwo = normalizeEditorState(strongModel, { values: {}, candidates: {}, fills: Array(81).fill(''), borders: [], twoNets: { 'blue-orange': 'r1c1:1', 'green-magenta': 'bad', 'purple-yellow': 'r4c4:5', 'red-sky': 'r1c2:1' } })
assert.deepEqual(normalizedTwo.twoNets, { 'navy-yellow': 'r1c1:1', 'plum-green': 'r4c4:5', 'red-sky': 'r1c2:1' }, 'normalizeEditorState normalizes old twoNets ids in saved drafts')
assert.notEqual(annotationsSignature(twoEd), annotationsSignature(createEditorState(strongModel)), 'twoNets is part of the annotation signature (dirty/edited)')
// legacy migration: old palette-painted network in candColors (no twoNets) → inferred new preset start + white/red kept
const legacySpec = JSON.parse(JSON.stringify(strongSpecRaw))
delete legacySpec.twoNets
legacySpec.candColors = { r1c1: { '1': 'blue', '2': 'orange' }, r1c2: { '1': 'orange', '3': 'blue' }, r2c1: { '2': 'blue', '4': 'orange' }, r6c6: { '1': 'red' } }
const legacyModel = parseSpec(JSON.stringify(legacySpec))
const legacyEd = migrateLegacyTwoNets(createEditorState(legacyModel), legacyModel)
assert.deepEqual(legacyEd.twoNets, { 'navy-yellow': 'r1c1:1' }, 'legacy blue/orange network is inferred into the new navy-yellow preset, got ' + JSON.stringify(legacyEd.twoNets))
assert.deepEqual(legacyEd.candColors, { r6c6: { '1': 'red' } }, 'legacy network pair colours move out of candColors; unrelated red stays')
const legacySvg = walk(renderBoardSvg(editorToModel(legacyModel, legacyEd), {}))
assert.equal(legacySvg.find((n) => n.props['data-sb-cand-box'] === 'r1c1:2').props.fill, '#FFE066', 'migrated network renders the new bright-yellow B fill')
assert.equal(legacySvg.find((n) => n.props['data-sb-cand-box'] === 'r1c1:2').props['data-sb-two-net'], 'navy-yellow', 'migrated box is tagged as a reactive network')
const legacyGreenSpec = JSON.parse(JSON.stringify(strongSpecRaw))
delete legacyGreenSpec.twoNets
legacyGreenSpec.candColors = { r4c4: { '5': 'green' }, r4c5: { '5': 'magenta' } }
const legacyGreenModel = parseSpec(JSON.stringify(legacyGreenSpec))
const legacyGreenEd = migrateLegacyTwoNets(createEditorState(legacyGreenModel), legacyGreenModel)
assert.deepEqual(legacyGreenEd.twoNets, { 'pine-pink': 'r4c4:5' }, 'legacy green/magenta network migrates to pine-pink, got ' + JSON.stringify(legacyGreenEd.twoNets))
const legacyNewCard = parseSpec(JSON.stringify({ ...strongSpecRaw, twoNets: {} }))
assert.deepEqual(migrateLegacyTwoNets(createEditorState(legacyNewCard), legacyNewCard).twoNets, {}, 'explicit twoNets in the card disables legacy migration')
// 2026-12-26 双色颜色对点击优先级「先选中」：点未选中的颜色对先选中它（不隐藏），
// 只有点「已选中且显示中」的颜色对才隐藏并清除选中（起点保留）；已隐藏的再点 → 显示并选中。
assert.deepEqual(
  twoPairClickState('pine-pink', 'navy-yellow', [], { 'navy-yellow': 'r1c1:1', 'pine-pink': 'r4c4:5' }),
  { action: 'select', selected: 'pine-pink', hidden: [], wasShown: true, wasHidden: false, hasStart: true },
  'clicking a SHOWN but unselected pair selects it first and does NOT hide it (new priority: select before hide)')
assert.deepEqual(
  twoPairClickState('navy-yellow', 'navy-yellow', [], { 'navy-yellow': 'r1c1:1', 'pine-pink': 'r4c4:5' }),
  { action: 'hide', selected: '', hidden: ['navy-yellow'], wasShown: true, wasHidden: false, hasStart: true },
  'clicking the SELECTED shown pair hides its network and clears the selection (start kept)')
assert.deepEqual(
  twoPairClickState('pine-pink', 'navy-yellow', ['pine-pink'], { 'navy-yellow': 'r1c1:1', 'pine-pink': 'r4c4:5' }),
  { action: 'select', selected: 'pine-pink', hidden: [], wasShown: false, wasHidden: true, hasStart: true },
  'clicking a HIDDEN unselected pair re-shows it AND selects it')
assert.deepEqual(
  twoPairClickState('plum-green', 'navy-yellow', [], { 'navy-yellow': 'r1c1:1' }),
  { action: 'select', selected: 'plum-green', hidden: [], wasShown: false, wasHidden: false, hasStart: false },
  'clicking an unset unselected pair selects it for placing a start')
assert.deepEqual(
  twoPairClickState('plum-green', 'plum-green', [], { 'navy-yellow': 'r1c1:1' }),
  { action: 'select', selected: 'plum-green', hidden: [], wasShown: false, wasHidden: false, hasStart: false },
  'clicking the selected unset pair keeps it selected (nothing shown to hide)')
assert.deepEqual(
  twoPairClickState('navy-yellow', 'blue-orange', [], { 'navy-yellow': 'r1c1:1' }),
  { action: 'hide', selected: '', hidden: ['navy-yellow'], wasShown: true, wasHidden: false, hasStart: true },
  'legacy selected pair id (blue-orange) normalizes to navy-yellow: clicking the selected shown pair hides it')
// 双色 toolbar: 4 preset pair buttons ONLY (no 清除); pair = show/hide toggle; start shown per pair; callbacks fire
assert.deepEqual(normalizeTwoHidden(['green-purple', 'magenta-lime', 'nope', 'green-magenta', 'blue-orange', 'red-sky']), ['pine-pink', 'plum-green', 'navy-yellow', 'red-sky'], 'normalizeTwoHidden remaps legacy ids, dedupes, validates')
assert.deepEqual(visibleTwoNetsFor({ 'navy-yellow': 'r1c1:1', 'pine-pink': 'r4c4:5', 'plum-green': 'r9c9:1', 'red-sky': 'r6c6:1' }, ['pine-pink']), { 'navy-yellow': 'r1c1:1', 'plum-green': 'r9c9:1', 'red-sky': 'r6c6:1' }, 'visibleTwoNetsFor drops hidden pairs but keeps their starts in twoNets')
const twoCalls = []
const twoBar = walk(renderEditorToolbar({
  editor: strongModel, selected: null, mode: 'two', twoPair: 'navy-yellow', twoLayers: strongResolved.layers, twoOverlapCount: 0, twoHidden: [],
  onTwoPair: (id) => twoCalls.push('pair:' + id),
  onMode: () => {}, onAction: () => {}, onReset: () => {}, colorOptions: model.colorOptions, edited: true,
}))
assert.deepEqual(twoBar.filter((n) => n.props['data-sb-option']).map((n) => n.props['data-sb-option']), ['two:pair:navy-yellow', 'two:pair:pine-pink', 'two:pair:plum-green', 'two:pair:red-sky'], '双色 toolbar: exactly 4 preset pairs, no 清除 option')
assert.equal(twoBar.find((n) => n.props['data-sb-option'] === 'two:clear'), undefined, '双色 has no 清除 button')
const presetBtns = twoBar.filter((n) => n.props['data-sb-two-preset'])
assert.deepEqual(presetBtns.map((n) => [n.props['data-sb-two-preset'], n.props['data-sb-two-start'], n.props['aria-pressed'], n.props['data-sb-two-hidden'], n.props['data-sb-two-active']]), [
  ['navy-yellow', 'r1c1:1', true, 'false', 'true'],
  ['pine-pink', 'r4c4:5', true, 'false', 'false'],
  ['plum-green', '', false, 'false', 'false'],
  ['red-sky', '', false, 'false', 'false'],
], 'pair buttons: pressed=shown (both started pairs on), active marks the pair selected for candidate taps, unset pairs off')
assert.equal(twoBar.find((n) => n.props['data-sb-two-preset'] === 'navy-yellow').children[1].children[0], 'r1c1:1', 'shown preset start label shows the candidate start')
// 续十七: selected pair uses the active (blue) background token; shown-but-unselected pair only gets the secondary chip border/text
assert.ok(String(presetBtns[0].props.style.background).includes('--sb-active-bg'), 'selected pair paints the active blue background')
assert.ok(String(presetBtns[1].props.style.border).includes('--sb-chip-border') && String(presetBtns[1].props.style.color).includes('--sb-chip-text'), 'shown-but-unselected pair gets the secondary chip border + text')
assert.ok(String(presetBtns[1].props.style.background).includes('--sb-control-bg'), 'shown-but-unselected pair keeps the neutral tile background')
assert.ok(String(presetBtns[0].props.style.boxShadow || '') === '' && String(presetBtns[1].props.style.boxShadow || '').includes('--sb-chip-border'), 'selected pair has no inset ring; used pair gets a subtle inset chip ring')
assert.equal(twoBar.find((n) => n.props['data-sb-two-preset'] === 'plum-green').children[1].children[0], '未设起点', 'preset without start shows 未设起点')
assert.ok(/双色 · 夜航蓝\/亮黄/.test(flattenText(twoBar)) && /起点 r1c1:1/.test(flattenText(twoBar)) && /夜航蓝 3 \/ 亮黄 3/.test(flattenText(twoBar)) && /再点该颜色对才隐藏/.test(flattenText(twoBar)) && /点其它颜色对先选中它/.test(flattenText(twoBar)), '双色 note names the active pair, start candidate, A/B names+counts and the select-first/hide-when-selected rule, got ' + JSON.stringify(flattenText(twoBar)))
assert.ok(/数字键 1–4 选颜色对/.test(flattenText(twoBar)) && /1 夜航蓝\/亮黄 2 深绿\/亮绿 3 紫\/亮粉 4 中国红\/晴空蓝/.test(flattenText(twoBar)), '双色 note advertises 4 numeric shortcuts with the new pair labels, got ' + JSON.stringify(flattenText(twoBar)))
twoBar.find((n) => n.props['data-sb-two-preset'] === 'pine-pink').props.onClick()
assert.deepEqual(twoCalls, ['pair:pine-pink'], 'clicking a pair calls onTwoPair (toggle handler); no clear callback exists')
// hidden pair: start preserved, pressed=false, "已隐藏 · start" label, note counts hidden pairs
const twoBarHidden = walk(renderEditorToolbar({ editor: strongModel, selected: null, mode: 'two', twoPair: 'navy-yellow', twoLayers: strongResolved.layers, twoOverlapCount: 0, twoHidden: ['pine-pink'], onTwoPair: () => {}, onMode: () => {}, onAction: () => {}, onReset: () => {}, colorOptions: model.colorOptions }))
const hiddenBtn = twoBarHidden.find((n) => n.props['data-sb-two-preset'] === 'pine-pink')
assert.equal(hiddenBtn.props['aria-pressed'], false, 'hidden pair is pressed=false')
assert.equal(hiddenBtn.props['data-sb-two-hidden'], 'true', 'hidden pair tagged data-sb-two-hidden=true')
assert.equal(hiddenBtn.props['data-sb-two-start'], 'r4c4:5', 'hidden pair keeps its start candidate')
assert.equal(hiddenBtn.children[1].children[0], '已隐藏 · r4c4:5', 'hidden pair label says 已隐藏 + start')
assert.equal(twoBarHidden.find((n) => n.props['data-sb-two-preset'] === 'navy-yellow').props['aria-pressed'], true, 'visible pair stays pressed=true')
assert.ok(/已隐藏 1 个颜色对/.test(flattenText(twoBarHidden)) && /点颜色对显示并选中/.test(flattenText(twoBarHidden)), 'note mentions the hidden pair can be shown and selected again, got ' + JSON.stringify(flattenText(twoBarHidden)))
// selecting an unset pair → its own prompt; no active pair → generic toggle hint
const twoBarEmpty = walk(renderEditorToolbar({ editor: strongModel, selected: null, mode: 'two', twoPair: 'plum-green', twoLayers: resolveTwoColorLayers(strongModel, {}, {}).layers, onMode: () => {}, onAction: () => {}, onReset: () => {}, colorOptions: model.colorOptions }))
assert.ok(/双色 · 紫\/亮粉：未设起点/.test(flattenText(twoBarEmpty)) && /点盘面候选数/.test(flattenText(twoBarEmpty)) && /设起点后再点该颜色对可隐藏/.test(flattenText(twoBarEmpty)), 'selecting an unset pair prompts for a candidate start, got ' + JSON.stringify(flattenText(twoBarEmpty)))
assert.equal(twoBarEmpty.find((n) => n.props['data-sb-two-preset'] === 'plum-green').props['data-sb-two-active'], 'true', 'unset pair selected via data-sb-two-active')
const twoBarNoActive = walk(renderEditorToolbar({ editor: strongModel, selected: null, mode: 'two', twoPair: '', twoLayers: strongResolved.layers, twoOverlapCount: 0, twoHidden: ['navy-yellow'], onTwoPair: () => {}, onMode: () => {}, onAction: () => {}, onReset: () => {}, colorOptions: model.colorOptions }))
assert.ok(/4 个预设颜色对/.test(flattenText(twoBarNoActive)) && /点未选中的颜色对先选中它/.test(flattenText(twoBarNoActive)) && /再点已选中且显示中的颜色对才隐藏/.test(flattenText(twoBarNoActive)) && /再点同候选取消该网/.test(flattenText(twoBarNoActive)), 'with no active pair the note explains the select-first + hide-when-selected + cancel workflow, got ' + JSON.stringify(flattenText(twoBarNoActive)))
assert.equal(twoBarNoActive.filter((n) => n.props['data-sb-two-preset']).every((n) => n.props['data-sb-two-active'] === 'false'), true, 'no pair is active when the active pair was hidden')
const twoBarOverlap = walk(renderEditorToolbar({ editor: strongModel, selected: null, mode: 'two', twoPair: 'pine-pink', twoLayers: strongOverlap.layers, twoOverlapCount: strongOverlap.overlaps.length, onMode: () => {}, onAction: () => {}, onReset: () => {}, colorOptions: model.colorOptions }))
assert.ok(/网络重叠 6 个候选/.test(flattenText(twoBarOverlap)), 'note warns when networks overlap (later pair wins), got ' + JSON.stringify(flattenText(twoBarOverlap)))
// invalid start after board change: note says the start is not in the strong graph and network is hidden
const twoLayersStale = resolveTwoColorLayers(strongChangedModel, { 'navy-yellow': 'r1c1:1' }, {}).layers
const twoBarStale = walk(renderEditorToolbar({ editor: strongChangedModel, selected: null, mode: 'two', twoPair: 'navy-yellow', twoLayers: twoLayersStale, onMode: () => {}, onAction: () => {}, onReset: () => {}, colorOptions: model.colorOptions }))
assert.ok(/不在强关系网中/.test(flattenText(twoBarStale)) && /网络暂不显示/.test(flattenText(twoBarStale)) && /再点 r1c1:1 取消/.test(flattenText(twoBarStale)), 'stale start note explains the hidden network and how to clear it, got ' + JSON.stringify(flattenText(twoBarStale)))
// 双色 tool has 4 options; K has 9 swatches + 清除 = 10
// 双色 tool has 4 options; K has 9 swatches + 清除 = 10
const kBarFresh = walk(renderEditorToolbar({ editor: strongModel, selected: null, mode: 'candcolor', candBrush: 'blue', candColorCount: 0, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {}, onCandBrush: () => {}, onClearCandColors: () => {} }))
assert.equal(kBarFresh.filter((n) => n.props['data-sb-option']).length, 10, 'K has 10 options (9 swatches + 清除)')
assert.equal(kBarFresh.find((n) => n.props['data-sb-option'] === 'candcolor:clear').props.disabled, true, 'K 清除 disabled when there are no candidate colours')
const kClearCalls = []
const kBarWithNets = walk(renderEditorToolbar({ editor: strongModel, selected: null, mode: 'candcolor', candBrush: 'blue', candColorCount: 0, candClearableCount: 0, twoNetCount: 2, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {}, onCandBrush: () => {}, onClearCandColors: () => kClearCalls.push('clear') }))
assert.equal(kBarWithNets.find((n) => n.props['data-sb-option'] === 'candcolor:clear').props.disabled, true, 'K 清除 disabled when only 双色 nets exist (清除 must not clear 双色)')
assert.ok(/清除只清候选色/.test(flattenText(kBarWithNets)) && /双值白框\/双色网保留/.test(flattenText(kBarWithNets)) && /双色网 2 个不受影响/.test(flattenText(kBarWithNets)), 'K note says 清除 only clears candidate colours, keeps 双值/双色, and the 2 双色 nets are unaffected, got ' + JSON.stringify(flattenText(kBarWithNets)))
// 双值 whites + 双色 nets + one manual candidate colour → only the manual colour is clearable
const kBarWithAll = walk(renderEditorToolbar({ editor: strongModel, selected: null, mode: 'candcolor', candBrush: 'blue', candColorCount: 4, candWhiteCount: 2, candClearableCount: 2, twoNetCount: 2, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {}, onCandBrush: () => {}, onClearCandColors: () => kClearCalls.push('clear') }))
assert.equal(kBarWithAll.find((n) => n.props['data-sb-option'] === 'candcolor:clear').props.disabled, false, 'K 清除 enabled when at least one non-white candidate colour exists')
kBarWithAll.find((n) => n.props['data-sb-option'] === 'candcolor:clear').props.onClick()
assert.deepEqual(kClearCalls, ['clear'], 'K 清除 button calls onClearCandColors (which removes only non-white candColors)')
// default derivation from candColorCount/candWhiteCount when candClearableCount is omitted
const kBarWhiteOnly = walk(renderEditorToolbar({ editor: strongModel, selected: null, mode: 'candcolor', candBrush: 'blue', candColorCount: 3, candWhiteCount: 3, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {}, onCandBrush: () => {}, onClearCandColors: () => {} }))
assert.equal(kBarWhiteOnly.find((n) => n.props['data-sb-option'] === 'candcolor:clear').props.disabled, true, 'clearable count defaults to candColorCount - candWhiteCount (3 white + 0 other → disabled)')
const kBarMixed = walk(renderEditorToolbar({ editor: strongModel, selected: null, mode: 'candcolor', candBrush: 'blue', candColorCount: 3, candWhiteCount: 1, twoNetCount: 2, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {}, onCandBrush: () => {}, onClearCandColors: () => {} }))
assert.equal(kBarMixed.find((n) => n.props['data-sb-option'] === 'candcolor:clear').props.disabled, false, '2 non-white + 1 white → 清除 enabled')
const hBarFresh = walk(renderEditorToolbar({ editor: strongModel, selected: null, mode: 'highlight', colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {}, onHighlight: () => {} }))
assert.equal(hBarFresh.filter((n) => n.props['data-sb-option']).length, 11, 'H stays 11 options (1–9 + XY + 清除)')
assert.ok(/双值/.test(flattenText(kBarFresh)) && /双色/.test(flattenText(kBarFresh)), 'K note mentions both 双值 quick toggle and 双色 tab')
assert.equal(hlNodes.find((n) => n.props['data-sb-candidate'] === 'r5c2:4').props.fill, LIGHT_THEME.accent, 'highlighted candidate uses the accent colour')
assert.equal(walk(renderBoardSvg(hlModel, { theme: LIGHT_THEME })).filter((n) => has(n, 'data-sb-highlight')).length, 0, 'no highlight nodes when highlightDigit is absent')
assert.equal(hlModel.state.stateId, editorToModel(model, hlEditor).state.stateId, 'highlight is a view-only state (not part of stateId)')

// XY highlight: tint/ring only unfilled cells whose current candidates are exactly two; their two candidates use accent.
const xyModel = parseSpec(JSON.stringify({ title: 'xy probe', candidates: { r1c1: [1, 2], r1c2: [1, 2, 3], r1c3: [4, 5], r1c4: [6] } }))
const xySvg = renderBoardSvg(xyModel, { highlightDigit: 'xy', theme: LIGHT_THEME })
const xyNodes = walk(xySvg)
const xyPaths = xyNodes.filter((n) => has(n, 'data-sb-highlight'))
assert.deepEqual(xyPaths.map((n) => n.props['data-sb-highlight-cell']).sort(), ['r1c1', 'r1c3'], 'XY highlights exactly the 2-candidate cells (not 1- or 3-candidate cells)')
assert.ok(xyPaths.every((n) => n.props['data-sb-highlight'] === 'xy' && n.props['data-sb-highlight-xy'] === 'true'), 'XY highlight paths carry data-sb-highlight="xy"')
const xyRings = xyNodes.filter((n) => has(n, 'data-sb-highlight-ring'))
assert.deepEqual(xyRings.map((n) => n.props['data-sb-highlight-ring']).sort(), ['r1c1', 'r1c3'], 'XY cells get accent rings')
assert.ok(xyRings.every((n) => n.props['data-sb-highlight-xy'] === 'true'), 'XY rings carry data-sb-highlight-xy')
assert.equal(xyNodes.find((n) => n.props['data-sb-candidate'] === 'r1c1:1').props.fill, LIGHT_THEME.accent, 'candidate in an XY cell uses the accent colour')
assert.equal(xyNodes.find((n) => n.props['data-sb-candidate'] === 'r1c3:5').props.fill, LIGHT_THEME.accent, 'both candidate digits of an XY cell use the accent colour')
assert.notEqual(xyNodes.find((n) => n.props['data-sb-candidate'] === 'r1c2:1').props.fill, LIGHT_THEME.accent, 'a 3-candidate cell is not accent-highlighted by XY')
assert.notEqual(xyNodes.find((n) => n.props['data-sb-candidate'] === 'r1c4:6').props.fill, LIGHT_THEME.accent, 'a 1-candidate cell is not accent-highlighted by XY')
assert.equal(walk(renderBoardSvg(xyModel, { highlightDigit: 1, theme: LIGHT_THEME })).filter((n) => n.props['data-sb-highlight'] === 'xy').length, 0, 'XY nodes only render for highlightDigit=xy')
assert.equal(walk(renderBoardSvg(xyModel, { highlightDigit: 'xy', theme: LIGHT_THEME })).filter((n) => n.props['data-sb-highlight'] === 'xy').length, 2, 'exactly two XY highlight paths')

// --- link annotations, candidate colours, multi-select toolbar, candidate hit targets ---
const linkModel = parseSpec(JSON.stringify({ title: 'link probe', candidates: { r1c1: [1, 2], r1c2: [1], r1c3: [1], r2c1: [2], r2c2: [2] } }))
let linkEditor = createEditorState(linkModel)
assert.equal(linkModel.links.length, 0, 'no links by default')
const weakRes = addEditorLink(linkEditor, linkModel, { cell: 'r1c1', digit: 1 }, { cell: 'r1c2', digit: 1 })
assert.equal(weakRes.kind, 'weak', 'digit 1 appears three times in row 1 → r1c1:1–r1c2:1 is auto-weak')
linkEditor = weakRes.editor
assert.deepEqual(linkEditor.links[0], { from: { cell: 'r1c1', digit: 1 }, to: { cell: 'r1c2', digit: 1 }, kind: 'weak' })
const bivalueRes = addEditorLink(linkEditor, linkModel, { cell: 'r1c1', digit: 1 }, { cell: 'r1c1', digit: 2 })
assert.equal(bivalueRes.kind, 'strong', 'same-cell different digits in a 2-candidate cell → auto-strong (bivalue)')
linkEditor = bivalueRes.editor
const strongRes = addEditorLink(linkEditor, linkModel, { cell: 'r2c1', digit: 2 }, { cell: 'r2c2', digit: 2 })
assert.equal(strongRes.kind, 'strong', 'digit 2 appears only at r2c1/r2c2 in row 2 → auto-strong conjugate link')
linkEditor = strongRes.editor
const explicitWeak = addEditorLink(linkEditor, linkModel, { cell: 'r1c1', digit: 2 }, { cell: 'r2c1', digit: 2 }, 'weak')
assert.equal(explicitWeak.kind, 'weak', 'explicit 弱链 on a conjugate pair is allowed and stays weak')
linkEditor = explicitWeak.editor
assert.equal(linkEditor.links.length, 4)
assert.deepEqual(linkEditor.links.map((l) => l.kind), ['weak', 'strong', 'strong', 'weak'])
const dupRes = addEditorLink(linkEditor, linkModel, { cell: 'r2c2', digit: 2 }, { cell: 'r2c1', digit: 2 })
assert.match(dupRes.error || '', /已经有链/, 'unordered duplicate candidate pair is rejected')
const badStrong = addEditorLink(linkEditor, linkModel, { cell: 'r1c1', digit: 1 }, { cell: 'r1c3', digit: 1 }, 'strong')
assert.match(badStrong.error || '', /不是强链/, 'explicit 强链 rejects a non-conjugate same-digit pair')
assert.match(badStrong.error || '', /3 个候选位置/, 'error explains how many positions the digit has')
assert.equal(badStrong.editor, undefined, 'rejected strong link adds nothing')
const badStrongCell = addEditorLink(linkEditor, linkModel, { cell: 'r1c1', digit: 1 }, { cell: 'r1c1', digit: 2 }, 'strong')
assert.match(badStrongCell.error || '', /已经有链/, 'bivalue pair already linked')
const unrelated = addEditorLink(linkEditor, linkModel, { cell: 'r1c1', digit: 1 }, { cell: 'r2c2', digit: 2 })
assert.match(unrelated.error || '', /只能连接相同数字/, 'different cells with different digits are rejected')
const missingCand = addEditorLink(linkEditor, linkModel, { cell: 'r1c1', digit: 1 }, { cell: 'r1c2', digit: 2 })
assert.match(missingCand.error || '', /没有候选/, 'missing candidate endpoint is rejected')
assert.equal(linkRelation(linkModel, linkEditor, { cell: 'r1c1', digit: 1 }, { cell: 'r1c2', digit: 1 }).kind, 'weak')
assert.equal(linkRelation(linkModel, linkEditor, { cell: 'r1c1', digit: 1 }, { cell: 'r1c1', digit: 2 }).kind, 'strong')
assert.equal(linkRelation(linkModel, linkEditor, { cell: 'r1c1', digit: 1 }, { cell: 'r1c1', digit: 2 }).strong, true)
assert.equal(linkRelation(linkModel, linkEditor, { cell: 'r1c1', digit: 1 }, { cell: 'r2c2', digit: 2 }).error !== undefined, true)
assert.equal(addEditorLink(linkEditor, linkModel, { cell: 'r1c1', digit: 1 }, { cell: 'r1c3', digit: 1 }).kind, 'weak', 'auto mode on a 3-position row pair adds a weak link')
assert.equal(annotationsSignature(linkEditor) !== annotationsSignature(createEditorState(linkModel)), true, 'link annotations change the annotation signature (dirty flag)')
assert.equal(makeSnapshot(linkModel, linkEditor, editorToModel(linkModel, linkEditor), 'record').stateId, linkModel.state.stateId, 'links do not change stateId')
const linkSnap = makeSnapshot(linkModel, linkEditor, editorToModel(linkModel, linkEditor), 'record')
assert.equal(linkSnap.edited, true, 'snapshot edited reflects annotation-only changes')
assert.deepEqual(linkSnap.links.map((l) => l.kind), ['weak', 'strong', 'strong', 'weak'])
assert.deepEqual(linkSnap.links, linkEditor.links)
const linkRound = createEditorState(parseSpec(JSON.stringify({ title: 'link probe', candidates: { r1c1: [1, 2], r1c2: [1], r1c3: [1], r2c1: [2], r2c2: [2] }, links: linkSnap.links })))
assert.deepEqual(linkRound.links, linkSnap.links, 'mixed same-digit + bivalue links round-trip through the card spec')
// prune: removing candidate r1c2:1 drops the weak r1c1:1–r1c2:1 link; the other three survive.
const prunedEditor = pruneEditorAnnotations(applyEditorAction(linkEditor, { type: 'candidate', cell: 'r1c2', digit: 1 }))
assert.equal(prunedEditor.links.length, 3, 'stale link pruned when its candidate is removed')
assert.equal(prunedEditor.links.some((l) => l.from.cell === 'r1c2' || l.to.cell === 'r1c2'), false)
// render: strong solid blue vs weak dashed orange, endpoint dots, source ring.
const linkBaseModel = linkModel
const linkDisplay = editorToModel(linkBaseModel, linkEditor)
const linkSvg = walk(renderBoardSvg(linkDisplay, { links: linkEditor.links, linkSource: { cell: 'r1c1', digit: 2 }, theme: LIGHT_THEME }))
const linkNodes = linkSvg.filter((n) => has(n, 'data-sb-link'))
assert.equal(linkNodes.length, 4, 'four link paths drawn')
const weakNodes = linkNodes.filter((n) => n.props['data-sb-link-kind'] === 'weak')
const strongNodes = linkNodes.filter((n) => n.props['data-sb-link-kind'] === 'strong')
assert.equal(weakNodes.length, 2, 'two weak links')
assert.equal(strongNodes.length, 2, 'two strong links (bivalue + conjugate)')
assert.ok(weakNodes.every((n) => n.props.strokeDasharray && n.props.stroke === LIGHT_THEME.linkWeak), 'weak links are dashed orange')
assert.ok(strongNodes.every((n) => !n.props.strokeDasharray && n.props.stroke === LIGHT_THEME.accent), 'strong links are solid blue')
// auto shape (续十六 2026-12-28: 「横着和竖着的链都要有一点弧度」): ALL links are gentle
// arcs — same-cell links bow outward (16..24); cross-cell links get a small default bow
// (6..10px; 6 here) on the roomier side, and only a chord blocked by an unrelated
// candidate is re-routed (avoid) with the smallest clean bow. In this fixture r1c1:2 sits
// on the r1c1:1→r1c2:1 chord, so that weak link is an avoiding arc; the r2c1:2→r2c2:2
// conjugate link and the r1c1:2→r2c1:2 weak link have clear chords → gentle default arcs.
const arcNodes = linkNodes.filter((n) => n.props['data-sb-link-shape'] === 'arc')
const lineNodes = linkNodes.filter((n) => n.props['data-sb-link-shape'] === 'line')
assert.equal(arcNodes.length, 4, 'all four links are arcs now (no straight cross-cell link)')
assert.equal(lineNodes.length, 0, 'no straight L links remain')
const sameCellArcNode = arcNodes.find((n) => n.props['data-sb-link-from'] === 'r1c1:1' && n.props['data-sb-link-to'] === 'r1c1:2')
const avoidArcNode = arcNodes.find((n) => n.props['data-sb-link-from'] === 'r1c1:1' && n.props['data-sb-link-to'] === 'r1c2:1')
assert.ok(sameCellArcNode && avoidArcNode, 'same-cell arc + avoiding arc both present')
assert.equal(sameCellArcNode.props['data-sb-link-avoid'], undefined, 'unobstructed same-cell base arc is not marked avoid')
assert.equal(avoidArcNode.props['data-sb-link-avoid'], 'true', 'r1c1:1–r1c2:1 chord is blocked by unrelated candidate r1c1:2 → marked data-sb-link-avoid')
assert.ok(/^M[\d.]+ [\d.]+Q[\d.]+ [\d.]+ [\d.]+ [\d.]+$/.test(sameCellArcNode.props.d), 'arc link uses a quadratic Bézier path (M…Q…), got ' + JSON.stringify(sameCellArcNode.props.d))
assert.ok(/^M[\d.]+ [\d.]+Q[\d.]+ [\d.]+ [\d.]+ [\d.]+$/.test(avoidArcNode.props.d), 'avoiding arc also uses Q, got ' + JSON.stringify(avoidArcNode.props.d))
const arcQ = /Q([\d.]+) ([\d.]+)/.exec(sameCellArcNode.props.d)
assert.ok(arcQ && Number(arcQ[2]) < 20, 'same-cell r1c1:1–r1c1:2 arc bows upward (away from the cell centre, control y < candidate y), got ' + JSON.stringify(arcQ && arcQ[0]))
// gentle default arcs for clear cross-cell links: control offset = 2*bulge = 12 → bulge 6
const gentleBulge = (node, ax, ay, bx, by) => {
  const m = /^M([\d.]+) ([\d.]+)Q([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)$/.exec(node.props.d)
  if (!m) return NaN
  const [, , , cx, cy] = m.map(Number)
  const mx = (ax + bx) / 2
  const my = (ay + by) / 2
  return Math.hypot(cx - mx, cy - my) / 2
}
const clearConj = arcNodes.find((n) => n.props['data-sb-link'] === 'r2c1:2-r2c2:2')
const clearWeak = arcNodes.find((n) => n.props['data-sb-link'] === 'r1c1:2-r2c1:2')
assert.ok(clearConj && clearWeak, 'clear cross-cell links present')
assert.equal(clearConj.props['data-sb-link-avoid'], undefined, 'clear r2c1:2–r2c2:2 conjugate link is a default gentle arc (not avoid)')
assert.equal(clearWeak.props['data-sb-link-avoid'], undefined, 'clear r1c1:2–r2c1:2 weak link is a default gentle arc (not avoid)')
const bConj = gentleBulge(clearConj, 41, 82.33, 103, 82.33)
const bWeak = gentleBulge(clearWeak, 41, 20.33, 41, 82.33)
assert.ok(bConj >= 5 && bConj <= 11, 'clear conjugate link gets a slight bow 5..11px, got ' + bConj.toFixed(2))
assert.ok(bWeak >= 5 && bWeak <= 11, 'clear weak link gets a slight bow 5..11px, got ' + bWeak.toFixed(2))
assert.ok(weakNodes.some((n) => n.props['data-sb-link'] === 'r1c1:2-r2c1:2' && n.props['data-sb-link-shape'] === 'arc'), 'weak cross-cell link r1c1:2–r2c1:2 is now an arc too')
// same-cell links are ALWAYS arcs, even when the two candidates are far apart (diagonal 1↔9 would cross the centre candidate 5 otherwise)
const farLinkModel = parseSpec(JSON.stringify({ title: 'far link probe', candidates: { r1c1: [1, 9] } }))
const farLinkEd = createEditorState(farLinkModel)
const farLinkRes = addEditorLink(farLinkEd, farLinkModel, { cell: 'r1c1', digit: 1 }, { cell: 'r1c1', digit: 9 })
assert.equal(farLinkRes.kind, 'strong')
const farSvg = walk(renderBoardSvg(editorToModel(farLinkModel, farLinkRes.editor), { links: farLinkRes.editor.links, theme: LIGHT_THEME }))
const farLinkNode = farSvg.find((n) => has(n, 'data-sb-link'))
assert.equal(farLinkNode.props['data-sb-link-shape'], 'arc', 'far same-cell link (1↔9) is still an arc (not a straight line through the centre)')
assert.ok(/Q/.test(farLinkNode.props.d), 'far same-cell arc uses Q')
// no straight cross-cell links remain (see arcNodes above): every link is an arc
assert.ok(strongNodes.some((n) => n.props['data-sb-link-from'] === 'r1c1:1' && n.props['data-sb-link-to'] === 'r1c1:2'), 'bivalue same-cell strong link endpoints carried in data attrs')
assert.ok(weakNodes.some((n) => n.props['data-sb-link'] === 'r1c1:1-r1c2:1'), 'link key carries endpoint candidate ids')
assert.equal(linkSvg.filter((n) => has(n, 'data-sb-link-dot')).length, 8, 'two endpoint dots per link')
assert.equal(linkSvg.filter((n) => has(n, 'data-sb-link-source')).length, 1, 'source candidate ring drawn')
assert.equal(linkSvg.filter((n) => has(n, 'data-sb-link-source'))[0].props['data-sb-link-source'], 'r1c1:2')
assert.equal(walk(renderBoardSvg(linkDisplay, { theme: LIGHT_THEME })).filter((n) => has(n, 'data-sb-link') || has(n, 'data-sb-link-source')).length, 0, 'no link nodes without links/linkSource')
// candidate colours: annotation, render, priority, prune
const redEditor = withCandColor(withCandColor(linkEditor, 'r1c1', 1, 'red'), 'r1c2', 1, 'blue')
assert.equal(countCandColors(redEditor.candColors), 2)
assert.equal(countCandColors(withCandColor(redEditor, 'r1c1', 1, 'red').candColors), 1, 'same colour toggles the candidate colour off')
assert.equal(countCandColors(withCandColor(redEditor, 'r1c1', 1, 'green').candColors), 2, 'different colour replaces it')
const colorDisplay = editorToModel(linkBaseModel, redEditor)
const colorSvg = walk(renderBoardSvg(colorDisplay, { candColors: redEditor.candColors, theme: LIGHT_THEME }))
const redCand = colorSvg.find((n) => n.props['data-sb-candidate'] === 'r1c1:1')
assert.equal(redCand.props.fill, '#16202c', 'coloured candidate glyph uses dark ink on its box in light theme')
assert.equal(redCand.props['data-sb-cand-color'], 'red')
assert.equal(redCand.props.fontWeight, 800, 'coloured candidate is bold')
const redBoxLight = colorSvg.find((n) => n.props['data-sb-cand-box'] === 'r1c1:1')
assert.equal(redBoxLight && redBoxLight.props.fill, T.SOFT.red, 'red candidate colour renders as a red background box')
assert.equal(redBoxLight && redBoxLight.props['data-sb-cand-box-color'], 'red')
const candDarkSvg = walk(renderBoardSvg(colorDisplay, { candColors: redEditor.candColors, theme: DARK_THEME, dark: true }))
assert.equal(candDarkSvg.find((n) => n.props['data-sb-candidate'] === 'r1c1:1').props.fill, '#f8fafc', 'dark theme uses light ink on dark boxes')
assert.equal(candDarkSvg.find((n) => n.props['data-sb-cand-box'] === 'r1c1:1').props.fill, T.SOFT_DARK.red, 'dark theme red box uses the dark soft fill')
const hlOverColorSvg = walk(renderBoardSvg(colorDisplay, { candColors: redEditor.candColors, highlightDigit: 1, theme: LIGHT_THEME }))
const hlOverColor = hlOverColorSvg.find((n) => n.props['data-sb-candidate'] === 'r1c1:1')
assert.equal(hlOverColor.props.fill, '#16202c', 'highlighted boxed candidate keeps dark ink for readability')
assert.equal(hlOverColorSvg.find((n) => n.props['data-sb-cand-box'] === 'r1c1:1').props.stroke, '#0b4fbd', 'digit highlight outlines the candidate box with the accent colour')
const colorSnap = makeSnapshot(linkBaseModel, redEditor, colorDisplay, 'record')
assert.deepEqual(colorSnap.candColors, redEditor.candColors)
assert.equal(colorSnap.stateId, linkBaseModel.state.stateId, 'candidate colours do not change stateId')
const colorRound = createEditorState(parseSpec(JSON.stringify({ title: 'link probe', candidates: { r1c1: [1, 2], r1c2: [1], r1c3: [1], r2c1: [2], r2c2: [2] }, candColors: colorSnap.candColors })))
assert.deepEqual(colorRound.candColors, colorSnap.candColors, 'candidate colours round-trip through the card spec')
const colorPruned = pruneEditorAnnotations(applyEditorAction(redEditor, { type: 'candidate', cell: 'r1c2', digit: 1 }))
assert.equal(countCandColors(colorPruned.candColors), 1, 'candidate colour pruned when its candidate is removed')
// candidate hit targets only appear when onSelectCandidate is supplied
const hitSvg = walk(renderBoardSvg(colorDisplay, { onSelectCandidate: () => {}, theme: LIGHT_THEME }))
assert.ok(hitSvg.filter((n) => has(n, 'data-sb-candidate-hit')).length >= 5, 'candidate hit targets rendered in 候选色 mode')
assert.equal(hitSvg.find((n) => n.props['data-sb-candidate-hit'] === 'r1c1:1').props['data-sb-candidate-hit-cell'], 'r1c1')
assert.equal(walk(renderBoardSvg(colorDisplay, { theme: LIGHT_THEME })).filter((n) => has(n, 'data-sb-candidate-hit')).length, 0, 'no candidate hit targets outside 候选色 mode')
// toolbar: link mode options / clear, candcolor swatches / clear, multi toggle
const linkCalls = []
const linkTb = walk(renderEditorToolbar({
  editor: linkEditor, selected: 'r1c1', selectedCells: ['r1c1'], mode: 'link', linkKind: 'strong', linkFrom: { cell: 'r1c1', digit: 1 }, links: linkEditor.links,
  edited: true, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {}, onLinkKind: (k) => linkCalls.push(['kind', k]), onClearLinks: () => linkCalls.push(['clear']), onToggleLinksHidden: () => linkCalls.push(['hide']), onUndo: () => linkCalls.push(['undo']), onUndoLink: () => linkCalls.push(['undo-link']), onLinkGroupedToggle: () => linkCalls.push(['grouped']), undoDisabled: false,
}))
assert.deepEqual(linkTb.filter((n) => n.props['data-sb-option']).map((n) => n.props['data-sb-option']), ['linkkind:strong', 'linkkind:weak', 'linkkind:auto', 'link:hide', 'link:clear', 'link:undo', 'link:grouped'], '链 offers 强链/弱链/自动 + 隐藏 + 清除 + 撤销 + 分组 (撤销 shares unified history; 分组 = grouped endpoint state button for Grouped X-Chain)')
const sharedUndoBtn = linkTb.find((n) => n.props['data-sb-undo'] !== undefined)
assert.ok(sharedUndoBtn, 'shared 撤销 button rendered')
assert.equal(sharedUndoBtn.props['aria-keyshortcuts'], 'Z', 'shared 撤销 shortcut Z')
assert.equal(sharedUndoBtn.props.disabled, false, 'shared 撤销 enabled when history has entries')
assert.equal(linkTb.find((n) => n.props['data-sb-option'] === 'link:undo').props.disabled, false, 'chain 撤销 enabled when a chain/source/history exists')
assert.equal(flattenText(linkTb.find((n) => n.props['data-sb-option'] === 'link:undo')), '撤销', 'chain undo option label is 撤销')
assert.equal(linkTb.find((n) => n.props['data-sb-option'] === 'link:hide').props.disabled, false, '隐藏 enabled when links exist')
assert.equal(linkTb.find((n) => n.props['data-sb-option'] === 'link:hide').props['aria-pressed'], false, '隐藏 unpressed when links are visible')
assert.equal(flattenText([linkTb.find((n) => n.props['data-sb-option'] === 'link:hide')]), '隐藏', 'hide button label is 隐藏 while links are shown')
assert.equal(linkTb.find((n) => n.props['data-sb-option'] === 'linkkind:strong').props['aria-pressed'], true, 'active explicit 强链 reflected')
assert.deepEqual(linkTb.filter((n) => /^linkkind:/.test(n.props['data-sb-option'] || '')).map((n) => n.props['aria-pressed']), [true, false, false], 'exactly one link kind pressed')
assert.equal(linkTb.find((n) => n.props['data-sb-option'] === 'link:clear').props.disabled, false, 'link clear enabled when links/source exist')
linkTb.find((n) => n.props['data-sb-option'] === 'linkkind:weak').props.onClick()
linkTb.find((n) => n.props['data-sb-option'] === 'linkkind:auto').props.onClick()
linkTb.find((n) => n.props['data-sb-option'] === 'link:hide').props.onClick()
sharedUndoBtn.props.onClick()
linkTb.find((n) => n.props['data-sb-option'] === 'link:undo').props.onClick()
linkTb.find((n) => n.props['data-sb-option'] === 'link:clear').props.onClick()
linkTb.find((n) => n.props['data-sb-option'] === 'link:grouped').props.onClick()
assert.deepEqual(linkCalls, [['kind', 'weak'], ['kind', 'auto'], ['hide'], ['undo'], ['undo-link'], ['clear'], ['grouped']])
const groupedTb = walk(renderEditorToolbar({ editor: linkEditor, selected: 'r1c1', mode: 'link', linkKind: 'auto', links: [], linkGrouped: true, groupDraftCount: 2, onLinkGroupedToggle: () => linkCalls.push(['grouped', 'toggle']), onMode: () => {}, onAction: () => {}, onReset: () => {}, colorOptions: model.colorOptions }))
const groupedBtn = groupedTb.find((n) => n.props['data-sb-option'] === 'link:grouped')
assert.equal(groupedBtn.props['aria-pressed'], true, '分组 state button pressed while grouping')
assert.equal(flattenText(groupedBtn), '分组 2', '分组 button shows draft count while grouping')
assert.equal(groupedBtn.props['data-sb-link-grouped'], 'true')
assert.equal(groupedBtn.props['data-sb-group-draft-count'], '2')
assert.match(flattenText(groupedTb), /分组中（2 个）/, 'note explains grouped draft state')
const linkTbEmpty = walk(renderEditorToolbar({ editor: linkEditor, selected: null, mode: 'link', linkKind: 'auto', links: [], onMode: () => {}, onAction: () => {}, onReset: () => {}, colorOptions: model.colorOptions }))
assert.equal(linkTbEmpty.find((n) => n.props['data-sb-option'] === 'link:clear').props.disabled, true, 'link clear disabled when no links and no source')
assert.equal(linkTbEmpty.find((n) => n.props['data-sb-option'] === 'link:hide').props.disabled, true, '隐藏 disabled when there are no links (nothing to hide)')
assert.equal(linkTbEmpty.find((n) => n.props['data-sb-option'] === 'link:undo').props.disabled, true, '链 撤销 disabled with no links/source/history')
assert.equal(linkTbEmpty.find((n) => n.props['data-sb-undo'] !== undefined).props.disabled, false, 'shared 撤销 default enabled unless undoDisabled is passed')
assert.equal(linkTbEmpty.find((n) => n.props['data-sb-option'] === 'linkkind:auto').props['aria-pressed'], true, 'default link kind is 自动')
const linkTbStrongNoSource = walk(renderEditorToolbar({ editor: linkEditor, selected: null, mode: 'link', linkKind: 'weak', links: [], onMode: () => {}, onAction: () => {}, onReset: () => {}, colorOptions: model.colorOptions }))
assert.equal(linkTbStrongNoSource.find((n) => n.props['data-sb-option'] === 'linkkind:weak').props['aria-pressed'], true, 'explicit 弱链 button active regardless of selection')
assert.equal(linkTbStrongNoSource.find((n) => n.props['data-sb-option'] === 'link:clear').props.disabled, true)
assert.equal(linkTbStrongNoSource.find((n) => n.props['data-sb-option'] === 'link:hide').props.disabled, true)
assert.equal(linkTbStrongNoSource.find((n) => n.props['data-sb-option'] === 'link:undo').props.disabled, true)
// hidden state: label flips to 显示, pressed reflects hidden, links count stays for 清除, note says 已隐藏
const linkHideCalls = []
const linkTbHidden = walk(renderEditorToolbar({
  editor: linkEditor, selected: 'r1c1', selectedCells: ['r1c1'], mode: 'link', linkKind: 'auto', links: linkEditor.links, linksHidden: true,
  edited: true, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {}, onToggleLinksHidden: () => linkHideCalls.push('hide'),
}))
const linkHiddenBtn = linkTbHidden.find((n) => n.props['data-sb-option'] === 'link:hide')
assert.equal(flattenText([linkHiddenBtn]), '显示', 'hidden state flips the button label to 显示')
assert.equal(linkHiddenBtn.props['aria-pressed'], true, '显示 pressed while links are hidden')
assert.equal(linkHiddenBtn.props.disabled, false, '显示 enabled while hidden')
assert.equal(linkTbHidden.find((n) => n.props['data-sb-option'] === 'link:clear').props.disabled, false, '清除 still enabled with hidden links (link count retained)')
assert.equal(linkTbHidden.find((n) => n.props['data-sb-option'] === 'link:undo').props.disabled, false, '链 撤销 stays enabled with hidden links when links exist')
assert.ok(/已隐藏 4 条/.test(flattenText(linkTbHidden)), 'hidden note reports 已隐藏 N 条, got ' + JSON.stringify(flattenText(linkTbHidden)))
linkHiddenBtn.props.onClick()
assert.deepEqual(linkHideCalls, ['hide'], '显示/隐藏 button calls onToggleLinksHidden')
const linkTbHiddenEmpty = walk(renderEditorToolbar({ editor: linkEditor, selected: null, mode: 'link', linkKind: 'auto', links: [], linksHidden: true, onMode: () => {}, onAction: () => {}, onReset: () => {}, colorOptions: model.colorOptions }))
assert.equal(flattenText([linkTbHiddenEmpty.find((n) => n.props['data-sb-option'] === 'link:hide')]), '显示', 'stale hidden flag with 0 links still shows 显示')
assert.equal(linkTbHiddenEmpty.find((n) => n.props['data-sb-option'] === 'link:hide').props.disabled, false, 'stale hidden flag with 0 links can be reset via 显示')
assert.equal(linkTbHiddenEmpty.find((n) => n.props['data-sb-option'] === 'link:clear').props.disabled, true, '清除 disabled with 0 links even when hidden')
assert.equal(linkTbHiddenEmpty.find((n) => n.props['data-sb-option'] === 'link:undo').props.disabled, true, '链 撤销 disabled with 0 links and no source/history')
assert.ok(linkTbHiddenEmpty.find((n) => n.props['data-sb-undo'] !== undefined), 'shared 撤销 button still present in 链 mode (one button for all tools)')
// after 清除 the unified history is non-empty → shared 撤销 can restore the cleared links even with links=[]
const linkUndoRestoreCalls = []
const linkTbUndoRestore = walk(renderEditorToolbar({ editor: linkEditor, selected: null, mode: 'link', linkKind: 'auto', links: [], undoDisabled: false, linkCanUndo: true, onUndo: () => linkUndoRestoreCalls.push('undo'), onUndoLink: () => linkUndoRestoreCalls.push('undo-link'), onMode: () => {}, onAction: () => {}, onReset: () => {}, colorOptions: model.colorOptions }))
const undoRestoreBtn = linkTbUndoRestore.find((n) => n.props['data-sb-undo'] !== undefined)
assert.equal(undoRestoreBtn.props.disabled, false, 'shared 撤销 enabled after 清除 (history has entries)')
assert.equal(linkTbUndoRestore.find((n) => n.props['data-sb-option'] === 'link:clear').props.disabled, true, '清除 stays disabled with 0 links')
assert.equal(linkTbUndoRestore.find((n) => n.props['data-sb-option'] === 'link:undo').props.disabled, false, '链 撤销 enabled after 清除 (linkCanUndo from history)')
linkTbUndoRestore.find((n) => n.props['data-sb-option'] === 'link:undo').props.onClick()
undoRestoreBtn.props.onClick()
assert.deepEqual(linkUndoRestoreCalls, ['undo-link', 'undo'], '链 撤销 calls onUndoLink; shared 撤销 click calls onUndo')
// candcolor options use palette names; brush pressed; clear count
const ccCalls = []
const ccTb = walk(renderEditorToolbar({
  editor: redEditor, selected: null, mode: 'candcolor', candBrush: 'red', candColorCount: 2, colorOptions: model.colorOptions,
  edited: true, onMode: () => {}, onAction: () => {}, onReset: () => {}, onCandBrush: (name) => ccCalls.push(['brush', name]), onClearCandColors: () => ccCalls.push(['clear']), onMultiToggle: () => ccCalls.push(['multi']), onBiLocalColor: () => ccCalls.push(['bilocal']),
}))
assert.deepEqual(ccTb.filter((n) => n.props['data-sb-option']).map((n) => n.props['data-sb-option']), model.colorOptions.map((o) => 'candcolor:' + o.name).concat(['candcolor:clear']), '候选色: 9 swatches + 清除 = 10 options (双值 quick toggle + 双色 tab live outside)')
assert.equal(ccTb.find((n) => n.props['data-sb-option'] === 'candcolor:red').props['aria-pressed'], true)
assert.equal(ccTb.find((n) => n.props['data-sb-option'] === 'candcolor:clear').props.disabled, false)
ccTb.find((n) => n.props['data-sb-option'] === 'candcolor:green').props.onClick()
ccTb.find((n) => n.props['data-sb-option'] === 'candcolor:clear').props.onClick()
assert.deepEqual(ccCalls, [['brush', 'green'], ['clear']])
const ccToggle = ccTb.find((n) => has(n, 'data-sb-bilocal-toggle'))
assert.ok(ccToggle, '双值 quick toggle present in K too')
ccToggle.props.onClick()
assert.deepEqual(ccCalls, [['brush', 'green'], ['clear'], ['bilocal']], '双值 quick toggle invokes onBiLocalColor')
assert.equal(ccTb.find((n) => has(n, 'data-sb-multi-toggle')).props['aria-pressed'], false, '多选 toggle rendered in the toolbar and currently off')
ccTb.find((n) => has(n, 'data-sb-multi-toggle')).props.onClick()
// multi toggle active state + no 多选 on old callers that omit handler
const ccTbMulti = walk(renderEditorToolbar({ editor: redEditor, selected: null, mode: 'candcolor', candBrush: 'blue', colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {}, multiMode: true, onMultiToggle: () => {} }))
assert.equal(ccTbMulti.find((n) => has(n, 'data-sb-multi-toggle')).props['aria-pressed'], true, '多选 toggle reflects multiMode')
assert.equal(walk(renderEditorToolbar({ editor: filledEditor, selected: null, mode: 'digit', edited: false, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {} })).some((n) => has(n, 'data-sb-multi-toggle')), true, '多选 toggle is always present in the toolbar (info row)')

// --- auto-clean conflicting candidate digits after fill ---------------------
// Chaos: peers are row/column + same-colour region group. A same-3×3-box cell that is
// neither a row/column peer nor same-coloured keeps its candidate (boxes are not regions).
const cleanChaos = createEditorState(parseSpec(JSON.stringify({ title: 'clean probe', candidates: { r1c2: [4], r2c2: [4], r1c4: [4], r5c5: [4] } })))
let cleanEd = applyEditorAction(cleanChaos, { type: 'fill', cell: 'r1c1', digit: 4 })
assert.equal(cleanEd.candidates.r1c2, undefined, 'chaos fill clears same-row candidate 4')
assert.equal(cleanEd.candidates.r1c4, undefined, 'chaos fill clears same-row candidate 4 (r1c4)')
assert.deepEqual(cleanEd.candidates.r2c2, [4], 'chaos fill does NOT clear a same-3×3-box-only candidate (no box regions in chaos)')
assert.deepEqual(cleanEd.candidates.r5c5, [4], 'chaos fill leaves unrelated candidates alone')
let cleanGroup = applyEditorAction(applyEditorAction(cleanChaos, { type: 'color', cell: 'r1c1', label: 'd' }), { type: 'color', cell: 'r5c5', label: 'd' })
cleanGroup = applyEditorAction(cleanGroup, { type: 'fill', cell: 'r1c1', digit: 4 })
assert.equal(cleanGroup.candidates.r5c5, undefined, 'chaos fill clears the same-colour region group candidate')
assert.deepEqual(cleanGroup.candidates.r2c2, [4], 'chaos fill keeps an uncoloured same-box-only candidate')
// Classic: peers are row/column/3×3 box (free colours are ignored as regions).
const cleanClassicModel = parseSpec(JSON.stringify({ variant: 'classic', givens: { r1c1: 5 }, candidates: { r2c2: [4], r3c3: [4], r4c4: [4], r2c4: [4] } }))
const cleanClassicEditor = createEditorState(cleanClassicModel)
let cleanClassic = applyEditorAction(cleanClassicEditor, { type: 'fill', cell: 'r2c1', digit: 4 })
assert.equal(cleanClassic.candidates.r2c2, undefined, 'classic fill clears same-row candidate 4')
assert.equal(cleanClassic.candidates.r3c3, undefined, 'classic fill clears same-3×3-box candidate 4')
assert.equal(cleanClassic.candidates.r2c4, undefined, 'classic fill clears same-row candidate 4 (r2c4)')
assert.deepEqual(cleanClassic.candidates.r4c4, [4], 'classic fill leaves a non-peer candidate alone')
// Auto-clean is consistent across all fill paths (same pure action) and prunes annotations after it.
const cleanAnnot = withCandColor(createEditorState(parseSpec(JSON.stringify({ title: 'clean annot', candidates: { r1c2: [4], r1c3: [4] } }))), 'r1c2', 4, 'red')
const cleanAnnot2 = applyEditorAction(cleanAnnot, { type: 'fill', cell: 'r1c1', digit: 4 })
assert.equal(cleanAnnot2.candidates.r1c2, undefined, 'fill auto-clean removes candidate')
assert.equal(countCandColors(pruneEditorAnnotations(cleanAnnot2).candColors), 0, 'candidate colour on the auto-cleaned candidate is pruned')
assert.equal(applyEditorAction(cleanChaos, { type: 'fill', cell: 'r1c1', digit: 4 }).values.r1c1, 4, 'fill value set before cleanup')
assert.equal(cleanChaos.candidates.r1c2[0], 4, 'auto-clean does not mutate the previous editor state')

// --- theme palettes: light/dark fills, contrast, dark SVG rendering ----------
function relLum(hex) {
  let h = String(hex || '').replace('#', '')
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
  const lin = [0, 2, 4].map((i) => { const x = parseInt(h.slice(i, i + 2), 16) / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4) })
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
}
function contrast(a, b) {
  const la = relLum(a)
  const lb = relLum(b)
  const hi = Math.max(la, lb)
  const lo = Math.min(la, lb)
  return (hi + 0.05) / (lo + 0.05)
}
assert.equal(T.fillForTheme('#86c2f6', false), '#86c2f6', 'light theme keeps the stored fill')
assert.equal(T.fillForTheme('#86c2f6', true), '#244f86', 'blue maps to its dark fill')
assert.equal(T.fillForTheme('#ffffff', true), T.DARK_THEME.blank, 'white fill maps to the dark blank cell')
assert.notEqual(T.fillForTheme('#fde2c8', true), '#fde2c8', 'custom light fills are darkened in dark mode')
assert.equal(T.strongForTheme('#b23a30', true), '#ff9186', 'default border brightens in dark mode')
assert.equal(T.strongForTheme('#6a46c4', true), '#c0a8ff', 'named strong purple brightens in dark mode')
for (const [name, fill] of Object.entries(T.SOFT)) {
  if (name === 'white') continue
  assert.ok(contrast(fill, T.LIGHT_THEME.digit) >= 4.5, 'light fill ' + name + ' needs readable ink')
  assert.ok(contrast(T.SOFT_DARK[name], T.DARK_THEME.digit) >= 4.5, 'dark fill ' + name + ' needs readable ink')
  assert.ok(contrast(T.SOFT_DARK[name], T.DARK_THEME.blank) >= 1.8, 'dark fill ' + name + ' must stand out from the dark board')
}
assert.ok(contrast(T.LIGHT_THEME.candidate, T.LIGHT_THEME.blank) >= 4.5, 'light candidate contrast')
assert.ok(contrast(T.DARK_THEME.candidate, T.DARK_THEME.blank) >= 7, 'dark candidate contrast')
assert.ok(contrast(T.DARK_THEME.clue, '#0f151d') >= 4.5, 'dark clue contrast')
const darkSvg = walk(renderBoardSvg(model, { dark: true, theme: T.DARK_THEME }))
const darkByKey = (key) => darkSvg.find((n) => n.props.key === key)
assert.equal(darkByKey('fill:0:0').props.fill, '#244f86', 'dark SVG uses dark fill for b')
assert.equal(darkByKey('fill:0:8').props.fill, '#7a3470', 'dark SVG uses dark magenta')
assert.equal(darkByKey('outline').props.stroke, '#d9e1ea', 'dark outline')
assert.equal(darkByKey('gv:0').props.stroke, '#334253', 'dark grid')
const darkValues = darkSvg.filter((n) => has(n, 'data-sb-value') && !has(n, 'data-sb-new'))
assert.ok(darkValues.length > 0 && darkValues.every((n) => n.props.fill === T.DARK_THEME.digit), 'dark existing digits use light ink')
assert.equal(darkSvg.find((n) => has(n, 'data-sb-new')).props.fill, T.DARK_THEME.accent, 'dark new digits use dark accent')
// CON-01: candidates on blank cells use the muted candidate ink; candidates on filled
// cells use the primary ink (light ink on dark fills — readable on every SOFT_DARK fill).
const darkCands = darkSvg.filter((n) => has(n, 'data-sb-candidate'))
assert.ok(darkCands.length > 0 && darkCands.every((n) => n.props.fill === T.DARK_THEME.candidate || n.props.fill === T.DARK_THEME.digit), 'dark candidates: muted on blank, primary ink on filled cells')
assert.ok(darkSvg.filter((n) => has(n, 'data-sb-border')).every((n) => n.props.stroke === '#ff9186'), 'dark borders')
const darkClueFills = new Set(darkSvg.filter((n) => /^clue:/.test(n.props.key || '')).map((n) => n.props.fill))
assert.ok(darkClueFills.has(T.DARK_THEME.clue) && darkClueFills.has(T.DARK_THEME.clueHot), 'dark clues')

// --- streaming and error fallbacks -----------------------------------------
const fallback = h('code', null, 'partial')
assert.equal(BoardFence({ code: '{"title":', streaming: true, children: fallback }), fallback)

const badJson = BoardFence({ code: '{oops', streaming: false, children: null })
assert.equal(badJson.type, 'figure')
assert.match(JSON.stringify(badJson), /"role":"alert"/)
const badText = JSON.stringify(badJson)
assert.match(badText, /JSON parse error/)
assert.match(badText, /invalid card data/)

const badSpec = BoardFence({ code: '{"fills":"xx"}', streaming: false, children: null })
assert.match(JSON.stringify(badSpec), /"role":"alert"/)
assert.match(JSON.stringify(badSpec), /fills: expected 9 rows/)
// null/undefined props must not throw either
const badProps = { code: null, streaming: false, children: null }
assert.match(JSON.stringify(BoardFence(badProps)), /"role":"alert"/)

// --- accepted shorthands ---------------------------------------------------
const shorthand = parseSpec(JSON.stringify({
  title: 'shorthand',
  values: 'r1c1=1 a2=2',
  new: 'r3c3=3',
  fills: 'b......../........./........./........./........./........./........./........./.........',
  palette: { b: 'blue' },
  regions: 'AA......./AA......./........./........./........./........./........./........./.........',
  borders: ['r1c1|r2c1', 'r1c1|r1c2'],
  candidates: { r4c4: [4, 1, 9] },
}))
assert.equal(shorthand.values.get('r1c1').digit, 1)
assert.equal(shorthand.values.get('r2c1').digit, 2)
assert.equal(shorthand.values.get('r3c3').isNew, true)
assert.equal(shorthand.values.size, 3)
assert.deepEqual(shorthand.candidates.get('r4c4'), [1, 4, 9])
// the two explicit edges; the AA region adds no extra boundary
assert.equal(shorthand.borders.size, 2)
assert.equal(shorthand.fills[0], '#86c2f6')
assert.equal(shorthand.clues, null)

// no clues => compact SVG viewBox
const noClueSvg = renderBoardSvg(parseSpec(JSON.stringify({ values: { r1c1: 9 } })))
assert.equal(noClueSvg.props.viewBox, '0 0 578 578')

// --- rejected input ---------------------------------------------------------
const rejects = (body, pattern) => {
  assert.throws(() => parseSpec(typeof body === 'string' ? body : JSON.stringify(body)), (error) => {
    assert.ok(error instanceof SpecError)
    assert.match(error.message, pattern)
    return true
  })
}
rejects('', /empty/)
rejects('[]', /root must be a JSON object/)
rejects({ values: { r1c1: 0 } }, /digit must be 1\.\.9/)
rejects({ values: { z9: 1 } }, /invalid cell reference/)
rejects({ fills: 'b'.repeat(81) }, /expected 9 rows/)
rejects({ fills: '........./......../........./........./........./........./........./........./.........' }, /row 2 must have 9 cells/)
rejects({ fills: 'z......../........./........./........./........./........./........./........./.........' }, /unknown fill label "z"/)
rejects({ palette: { z: 'nope' }, fills: 'z......../........./........./........./........./........./........./........./.........' }, /unknown soft colour/)
rejects({ borders: 'r1c1|r2c2' }, /not between two orthogonally adjacent cells/)
rejects({ borders: 'r1c1-r1c2' }, /bad edge/)
rejects({ candidates: { r1c1: '11' } }, /duplicate candidate/)
rejects({ candidates: { r1c1: 10 } }, /candidates must be digits 1\.\.9/)
rejects({ clues: { top: [1, 2] } }, /array of 9 clue values/)
rejects({ clues: { hot: ['left0'] } }, /bad clue name/)
rejects({ frames: [{ cells: [] }] }, /expected one or more cells/)
rejects({ legend: [{ label: 'x' }] }, /exactly one of color/)
rejects({ notes: [3] }, /note must be a string/)

// helper sanity
assert.deepEqual(parseCell('r7c2'), { r: 6, c: 1 })
assert.deepEqual(parseCell('b7'), { r: 6, c: 1 })
assert.equal(parseGrid('........./........./........./........./........./........./........./........./.........', 'x', '.').length, 81)


// ---- Phase 0 touch/stylus helpers (2026-12-26) ---------------------------------
{
  const t = mod.__test
  // paintSelectionAdd: union preserving order, append only new cells, drop invalid/dupes
  assert.deepEqual(t.paintSelectionAdd(['r2c2'], ['r2c2', 'r2c3', 'r2c4', 'r3c4']), ['r2c2', 'r2c3', 'r2c4', 'r3c4'])
  assert.deepEqual(t.paintSelectionAdd([], ['r1c1', 'r1c1', 'bad', 'r1c2']), ['r1c1', 'r1c2'])
  assert.deepEqual(t.paintSelectionAdd(['r1c1', 'r1c2'], ['r1c2', 'r1c3', 'r1c1']), ['r1c1', 'r1c2', 'r1c3'], 'revisit / already-selected cells never duplicate or toggle off')
  // isPalmTouch (2026-12-27 late: threshold 56 → 140 CSS px ≈ 37 mm): a fat-thumb contact
  // patch is 15–25 mm (56–95 px) — the old 56px "palm" cutoff silently dropped thick-finger
  // taps on filled/given cells (no selection, no 高亮 switch, no feedback: "有时候能切换，
  // 有时候不能切换"). Real palm/cheek contacts are 40–80 mm (150–300 px); pen / unknown
  // geometry never match.
  assert.equal(t.PALM_CONTACT_MIN_PX, 140, 'palm threshold raised to 140 CSS px (~37 mm)')
  assert.equal(t.isPalmTouch('touch', 80, 60), false, 'fat thumb 80×60 contact is NOT a palm any more')
  assert.equal(t.isPalmTouch('touch', 100, 80), false, 'thick-finger contact up to ~100px still taps')
  assert.equal(t.isPalmTouch('touch', 30, 30), false)
  assert.equal(t.isPalmTouch('touch', 0, 0), false)
  assert.equal(t.isPalmTouch('pen', 160, 160), false)
  assert.equal(t.isPalmTouch('mouse', 160, 160), false)
  assert.equal(t.isPalmTouch('touch', 140, 80), false, '140 is the inclusive boundary')
  assert.equal(t.isPalmTouch('touch', t.PALM_CONTACT_MIN_PX, t.PALM_CONTACT_MIN_PX), false)
  assert.equal(t.isPalmTouch('touch', t.PALM_CONTACT_MIN_PX + 1, 10), true, 'palm-sized contact (>140px in one axis) ignored')
  assert.equal(t.isPalmTouch('touch', 160, 160), true, 'real palm/cheek contact ignored')
  // gesturePointerDecision (2026-12-27 late, simplified — user: hand/mouse jitter must not
  // be read as multi-select while neither 多选 nor 高亮 happens; selecting a cell for
  // candidates must be easy; no long-press / one-shot paint on touch or mouse):
  // pen direct paint; mouse + touch with 多选 OFF are plain taps (native click / slop tap);
  // 多选 ON paints for all; palm / pen / multi-touch still ignored.
  const g = t.gesturePointerDecision
  assert.equal(g({ pointerType: 'pen', multiMode: false }), 'pen-paint')
  assert.equal(g({ pointerType: 'pen', multiMode: true }), 'multi-paint')
  assert.equal(g({ pointerType: 'touch', multiMode: false }), 'tap', 'touch 多选 OFF = plain tap/scroll, NO long-press timer')
  assert.equal(g({ pointerType: 'touch', multiMode: true }), 'multi-paint')
  assert.equal(g({ pointerType: 'mouse', multiMode: false }), 'tap', 'mouse 多选 OFF = native click, NO long-press paint')
  assert.equal(g({ pointerType: 'mouse', multiMode: true }), 'multi-paint')
  assert.equal(g({ pointerType: 'touch', multiMode: false, palm: true }), 'ignore')
  assert.equal(g({ pointerType: 'touch', multiMode: false, penActive: true }), 'ignore')
  assert.equal(g({ pointerType: 'touch', multiMode: false, penRecent: true }), 'ignore')
  assert.equal(g({ pointerType: 'touch', multiMode: false, activeTouchCount: 1 }), 'ignore', 'a second finger is ignored (multi-touch cancels the gesture)')
  assert.equal(g({ pointerType: 'pen', multiMode: false, palm: true }), 'ignore', 'palm flag wins even if a caller passes it')
  assert.equal(g({ pointerType: 'touch', multiMode: true, activeTouchCount: 1 }), 'ignore')
  assert.equal(g({ pointerType: '', multiMode: false }), 'tap', 'missing pointerType is treated as mouse')
  // Generous tap slop (user 2026-12-27: 「手啊、鼠标啊总会抖一下」「按的时候稍微有一点
  // 偏移就会认为是多选…又没有多选，又没有切换高亮」): touch 40px (second pass 2026-12-27
  // late: 「手指头粗」「有时候能切换，有时候不能切换」— 28px dropped 30–40px finger rolls
  // with neither tap nor scroll) / pen 18px / mouse 24px (mouse clicks don't use it at all
  // — native click; only multi-drag paint does).
  assert.equal(t.TAP_SLOP_TOUCH, 40)
  assert.equal(t.TAP_SLOP_PEN, 18)
  assert.equal(t.TAP_SLOP_MOUSE, 24)
  assert.equal(t.TAP_MAX_DRIFT_TOUCH, 72)
  assert.equal(t.TAP_SCROLL_DOMINANCE, 1.2)
  assert.equal(t.gestureTapSlop('touch'), 40)
  assert.equal(t.gestureTapSlop('pen'), 18)
  assert.equal(t.gestureTapSlop('mouse'), 24)
  assert.equal(t.gestureTapSlop(''), 24)
  // gestureTouchDragIntent (2026-12-27 late): thick-finger rolls stay taps; only a clear
  // vertical drag becomes page scroll; long sideways/diagonal drags are abandoned.
  const intent = t.gestureTouchDragIntent
  assert.equal(intent(0, 0), 'pending')
  assert.equal(intent(0, 20), 'pending', 'small roll = tap')
  assert.equal(intent(10, 38), 'pending', '38px thick-finger roll = still a tap')
  assert.equal(intent(36, 0), 'pending', '36px sideways roll across a cell border = still a tap')
  assert.equal(intent(0, 40), 'pending', 'exactly 40px = still a tap')
  assert.equal(intent(30, 38), 'pending', 'diagonal-ish 38/30 roll = still a tap')
  assert.equal(intent(0, 41), 'scroll', 'clear vertical drag (>40px) = manual page scroll')
  assert.equal(intent(10, 45), 'scroll', 'vertical-dominant 45/10 = scroll')
  assert.equal(intent(30, 45), 'scroll', 'vertical-dominant 45/30 = scroll (45 ≥ 36)')
  assert.equal(intent(40, 45), 'pending', '45/40 diagonal is not vertical-dominant (45 < 48) = still a tap')
  assert.equal(intent(70, 0), 'pending', '70px sideways roll (≤72) = still a tap')
  assert.equal(intent(73, 0), 'abandon', 'long sideways drag >72px is abandoned (not a tap, no scroll)')
  assert.equal(intent(80, 20), 'abandon', 'long diagonal drag >72px abandoned')
  assert.equal(intent(0, -60), 'scroll', 'upward vertical drag scrolls the page down')
  assert.equal(intent(0, -30), 'pending', 'upward 30px roll = tap')
  const releaseIsTap = t.gestureReleaseIsTap
  assert.equal(releaseIsTap({}), true, 'quick tap (no drift, no drag)')
  assert.equal(releaseIsTap({ moved: false, scrollMode: false, dragged: false }), true)
  assert.equal(releaseIsTap({ moved: true }), false, 'touch drag past slop / multi drag is not a tap')
  assert.equal(releaseIsTap({ scrollMode: true }), false, 'touch scroll is not a tap')
  assert.equal(releaseIsTap({ dragged: true }), false, 'pen / multi drag that painted other cells is not a tap')
  assert.equal(releaseIsTap({ longFired: true, moved: false, dragged: false }), true, 'hold without drag = slow tap → highlight switches on release (no long-press timer any more)')
  assert.equal(releaseIsTap({ moved: true, dragged: true, scrollMode: false }), false)
  assert.equal(releaseIsTap(null), true)
  // the long-press / one-shot timer code is gone: no 500ms timer in handleCellPointerDown,
  // and mouse 多选 OFF returns before pointer capture (native click path).
  assert.ok(!/press\.timer = setTimeout/.test(source), 'no 500ms long-press timer remains')
  assert.ok(/if \(decision === 'tap' && ptype === 'mouse'\) \{/.test(source), 'mouse 多选 OFF goes to the native click path (modifier clicks handled on pointerup)')
  // renderer (2026-12-27 晚（续四）): peer tint REMOVED — selecting a cell no longer paints
  // the row / column / box (chaos: row / column / same-colour group) soft grey fill
  // (user: “同工、同行、同列的灰色让整个画面很乱，我更关注同数字的区块”); the merged
  // selection outline + per-cell selection rects and the same-digit highlight remain.
  const classicModel = parseSpec(JSON.stringify({ id: 'MfPeer', variant: 'classic', title: 'peer test', givens: { r1c1: 5, r4c4: 2 } }))
  // chaos: row + column (+ same-colour group when fills exist), no 3×3 box — still NO peer tint.
  const chaosNodes = walk(renderBoardSvg(model, { selectedCells: ['r4c4'], onSelectCell: () => {} }))
  assert.equal(chaosNodes.filter((n) => 'data-sb-peer' in n.props).length, 0, 'chaos: no peer tint (row/col/same-colour group grey removed)')
  const peerSvg = renderBoardSvg(classicModel, { selectedCells: ['r4c4'], onSelectCell: () => {} })
  const peerNodes = walk(peerSvg)
  assert.equal(byKey(peerNodes, 'selection').length, 1, 'one per-cell selection rect')
  assert.equal(peerNodes.filter((n) => 'data-sb-selection-outline' in n.props).length, 1, 'one merged outline path')
  assert.equal(peerNodes.filter((n) => 'data-sb-peer' in n.props).length, 0, 'classic r4c4: no peer tint (row 8 + col 8 + box 8 − overlaps grey removed)')
  const out1 = peerNodes.find((n) => 'data-sb-selection-outline' in n.props)
  assert.equal((out1.props.d.match(/M/g) || []).length, 4, 'single cell outline = 4 boundary runs')
  // 续二十 (2026-12-28 20:22 user): 「Selected 的UI…只是边框变蓝，背景不需要淡蓝色」— the per-cell
  // selection rect is now transparent (contract/selector only); the blue border is the outline path.
  const selRect0 = byKey(peerNodes, 'selection')[0]
  assert.equal(selRect0.props.fill, 'none', 'selected cell rect: no pale-blue background (border-only)')
  assert.equal(selRect0.props.stroke, 'none', 'selected cell rect: outline path paints the border, not the rect')
  assert.equal(out1.props.stroke, LIGHT_THEME.accent, 'selection border is the accent blue')
  assert.equal(out1.props.strokeWidth, 3.2, 'selection border width 3.2')
  assert.equal(out1.props.fill, 'none', 'selection outline is stroke-only')
  const adjSvg = renderBoardSvg(classicModel, { selectedCells: ['r1c1', 'r1c2'], onSelectCell: () => {} })
  const adjNodes = walk(adjSvg)
  assert.equal(byKey(adjNodes, 'selection').length, 2)
  assert.equal(adjNodes.filter((n) => 'data-sb-peer' in n.props).length, 0, 'adjacent selection: no peer tint')
  const adjOut = adjNodes.find((n) => 'data-sb-selection-outline' in n.props)
  assert.equal((adjOut.props.d.match(/M/g) || []).length, 4, 'adjacent cells merge into ONE contour (4 runs, not 8)')
  assert.ok(adjOut.props.d.includes('H') && adjOut.props.d.includes('V'))
  const disSvg = renderBoardSvg(classicModel, { selectedCells: ['r1c1', 'r3c3'], onSelectCell: () => {} })
  const disOut = walk(disSvg).find((n) => 'data-sb-selection-outline' in n.props)
  assert.equal((disOut.props.d.match(/M/g) || []).length, 8, 'two disjoint cells = two contours (8 runs)')
  assert.equal(walk(disSvg).filter((n) => 'data-sb-peer' in n.props).length, 0, 'disjoint selection: no peer tint')
  // no selection → no outline; selecting a filled cell still gets the same-digit highlight tint
  const emptySvg = renderBoardSvg(classicModel, { selectedCells: [], onSelectCell: () => {} })
  assert.equal(walk(emptySvg).filter((n) => 'data-sb-peer' in n.props || 'data-sb-selection-outline' in n.props).length, 0)
  const hlSvg = renderBoardSvg(classicModel, { selectedCells: ['r4c4'], highlightDigit: 2, onSelectCell: () => {} })
  assert.equal(walk(hlSvg).filter((n) => 'data-sb-peer' in n.props).length, 0, 'filled selection + 高亮: still no peer grey')
  assert.ok(walk(hlSvg).some((n) => n.props['data-sb-highlight'] === 'value'), 'same-digit highlight tint still rendered alongside selection')
  // SVG is touch-action:none + callout/user-select off, with contextmenu prevented
  assert.equal(peerSvg.props.style.touchAction, 'none')
  assert.equal(peerSvg.props.style.WebkitTouchCallout, 'none')
  assert.equal(typeof peerSvg.props.onContextMenu, 'function')
}

console.log('sudoku-board client: parse, editor (fill/candidate/color/border), snapshots (+live), 3 tag refs, toolbar/meta trees, sidebar tab registration, border geometry, error fallbacks OK')
