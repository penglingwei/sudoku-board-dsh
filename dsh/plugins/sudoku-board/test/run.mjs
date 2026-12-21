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
const { BoardFence, BoardCard, parseSpec, parseGrid, parseCell, SpecError, createEditorState, applyEditorAction, editorToModel, makeSnapshot, tagRefFor, normalizeEditorState, renderBoardSvg, renderMetaRow, renderEditorToolbar, neighborFor, DEFAULT_TOOL, LIGHT_THEME, DARK_THEME, CAND_COLOR_INKS, addEditorLink, linkRelation, annotationsSignature, pruneEditorAnnotations, withCandColor, countCandColors, countCandColorName, normalizeCandColors, biLocalKeysForModel, strongTwoColorPlan, isStrongTwoColorActive, biLocalWhitePlan, syncBiLocalWhites, normalizeTwoPair } = T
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
assert.equal(DEFAULT_TOOL, 'candidate', 'the editor opens on the candidate tool')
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
const noSelToolbar = renderEditorToolbar({ editor: initial, selected: null, mode: 'digit', edited: false, resetArmed: false, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {} })
assert.equal(Object.prototype.hasOwnProperty.call(noSelToolbar.children[0].props, 'data-sb-options'), true, 'option row (digits/directions) is the first toolbar row')
assert.equal(noSelToolbar.children[0].props['data-sb-options'], '', 'option row marker present')
assert.equal(Object.prototype.hasOwnProperty.call(noSelToolbar.children[0].props, 'data-sb-tabs'), false, 'first row is not the tabs row')
assert.equal(Object.prototype.hasOwnProperty.call(noSelToolbar.children[1].props, 'data-sb-tabs'), true, 'function tabs row sits below the options row')
assert.equal(walk(noSelToolbar).filter((n) => n.props['data-sb-tool']).length, 7, 'seven tool tabs: 填数/候选/颜色/边界/高亮/链/候选色')
assert.equal(walk(noSelToolbar).filter((n) => n.props['data-sb-option']).length, 10, 'digit keypad is shown even without a selected cell')
assert.equal(walk(noSelToolbar).find((n) => n.props['data-sb-option'] === 'digit:clear').props.disabled, true, 'clear is disabled without a selected cell')
assert.equal(walk(noSelToolbar).find((n) => has(n, 'data-sb-tool-hint')), undefined, 'no 点盘面选一格 hint replaces the keypad')
// candidate mode on a filled cell: buttons stay visible; 清空 is enabled to delete the 填数 digit
const candFilledBar = walk(renderEditorToolbar({ editor: filledEditor, selected: 'r5c1', mode: 'candidate', edited: true, resetArmed: false, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {} }))
assert.equal(candFilledBar.filter((n) => n.props['data-sb-option']).length, 10, 'candidate keypad is shown on a filled cell (no 该格已有数字 hint)')
assert.equal(candFilledBar.find((n) => has(n, 'data-sb-tool-hint')), undefined, 'no 该格已有数字 hint replaces the keypad')
assert.equal(candFilledBar.find((n) => n.props['data-sb-option'] === 'candidate:clear').props.disabled, false, 'candidate 清空 is enabled on a filled cell so it can delete the 填数 digit')
assert.equal(candFilledBar.find((n) => n.props['data-sb-option'] === 'candidate:4').props.disabled, false, 'candidate digits are clickable on a filled cell (converts fill to candidate)')
// border mode without selection: directions are shown but disabled
const noSelBorder = walk(renderEditorToolbar({ editor: initial, selected: null, mode: 'border', edited: false, resetArmed: false, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {} }))
assert.equal(noSelBorder.filter((n) => n.props['data-sb-option']).length, 4)
assert.ok(noSelBorder.filter((n) => n.props['data-sb-option']).every((n) => n.props.disabled === true), 'border directions are disabled without a selected cell')
const selToolbar = renderEditorToolbar({ editor: filledEditor, selected: 'r5c1', mode: 'digit', edited: true, resetArmed: false, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {} })
const selNodes = walk(selToolbar)
assert.equal(selNodes.filter((n) => n.props['data-sb-option']).length, 10, '9 digits + clear')
assert.equal(selNodes.find((n) => n.props['data-sb-option'] === 'digit:4').props['aria-pressed'], true)
assert.equal(selNodes.find((n) => n.props['data-sb-selected']).props['data-sb-selected'], 'r5c1')
assert.match(flattenText(selNodes.find((n) => n.props['data-sb-selected'])), /r5c1 · = 4/)
const modeCalls = []
const optCalls = []
const resetCalls = []
const toolSpy = renderEditorToolbar({ editor: filledEditor, selected: 'r5c1', mode: 'border', edited: true, resetArmed: true, colorOptions: model.colorOptions, onMode: (m) => modeCalls.push(m), onAction: (a) => optCalls.push(a), onReset: () => resetCalls.push(1) })
const spyNodes = walk(toolSpy)
assert.equal(spyNodes.filter((n) => n.props['data-sb-option']).length, 4, 'four border directions')
assert.equal(spyNodes.find((n) => n.props['data-sb-option'] === 'border:up').props.disabled, false)
assert.equal(spyNodes.find((n) => n.props['data-sb-option'] === 'border:right').props.disabled, false)
spyNodes.filter((n) => n.props['data-sb-tool']).forEach((n) => n.props.onClick())
assert.deepEqual(modeCalls, ['digit', 'candidate', 'color', 'border', 'highlight', 'link', 'candcolor'])
spyNodes.filter((n) => n.props['data-sb-option']).forEach((n) => n.props.onClick())
assert.deepEqual(optCalls.map((a) => a.type + ':' + (a.side || '')), ['border:up', 'border:right', 'border:down', 'border:left'])
spyNodes.find((n) => has(n, 'data-sb-reset')).props.onClick()
assert.equal(resetCalls.length, 1)
const armedText = flattenText(spyNodes.find((n) => has(n, 'data-sb-reset')))
assert.equal(armedText, '再点一次恢复')
// color mode exposes the six palette swatches + 无色
const colorBar = walk(renderEditorToolbar({ editor: filledEditor, selected: 'r5c1', mode: 'color', edited: true, resetArmed: false, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {} }))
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
  editor: filledEditor, selected: null, mode: 'highlight', highlightDigit: 4, edited: true, resetArmed: false,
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
  editor: filledEditor, selected: null, mode: 'highlight', highlightDigit: 0, edited: true, resetArmed: false,
  colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {}, onHighlight: () => {},
}))
assert.equal(hlBarEmpty.find((n) => n.props['data-sb-option'] === 'highlight:clear').props.disabled, true, 'clear disabled when nothing is highlighted')
assert.equal(hlBarEmpty.filter((n) => /^highlight:[1-9]$/.test(n.props['data-sb-option'] || '')).every((n) => n.props.disabled === false), true)
const hlBarXY = walk(renderEditorToolbar({
  editor: filledEditor, selected: null, mode: 'highlight', highlightDigit: 'xy', edited: true, resetArmed: false,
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
assert.ok(hlPaths.some((n) => n.props['data-sb-highlight'] === 'candidate' && n.props['data-sb-highlight-cell'] === 'r5c2'), 'candidate highlight tints the cell whose candidate is the digit')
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
assert.equal(biHlSvg.filter((n) => has(n, 'data-sb-highlight')).length > 0, true, 'digit highlight still paints its own tint/ring nodes')
// dark theme: white box + dark ink; highlighted white candidate uses the dark accent (#0b4fbd)
const biSvgDark = walk(renderBoardSvg(biModel, { candColors: biCols, theme: DARK_THEME }))
const biBoxDark = biSvgDark.find((n) => n.props['data-sb-bilocal-box'] === 'r2c1:5')
assert.equal(biBoxDark && biBoxDark.props.fill, '#ffffff', 'dark theme keeps the white background box')
assert.equal(biBoxDark && biBoxDark.props.stroke, 'rgba(15,21,29,.32)', 'dark theme white box gets a dark hairline border')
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
assert.ok(biBlueHl.filter((n) => has(n, 'data-sb-highlight')).length > 0, 'highlight layer still paints its tint/ring')
// candidate colour round-trip: white is accepted by normalization even when not a cell palette colour;
// snapshot carries it; candidate colour clear clears it.
assert.deepEqual(normalizeCandColors({ r1c1: { '2': 'white' }, r2c1: { '1': 'red' } }, new Set(['blue'])), { r1c1: { '2': 'white' } }, 'normalizeCandColors always allows white; other names follow palette')
const whiteEd = withCandColor(hlEditor, 'r5c2', 4, 'white')
assert.equal(countCandColors(whiteEd.candColors), 1, 'white counts as a candidate colour')
assert.equal(countCandColorName(whiteEd.candColors, 'white'), 1, 'white candidate colour counted')
assert.deepEqual(makeSnapshot(model, whiteEd, editorToModel(model, whiteEd), 'record').candColors, { r5c2: { '4': 'white' } }, 'snapshot persists white candidate colour (双值格)')
assert.deepEqual(parseSpec(JSON.stringify({ ...example, candColors: { r5c2: { '4': 'white' } } })).candColors, { r5c2: { '4': 'white' } }, 'parseSpec keeps white candidate colour in candColors')
// 候选色 K toolbar: 9 swatches + 双值 + 清除 = 11; 双值 pressed when white exists, action callback fires.
const biBarCalls = []
const biBar = walk(renderEditorToolbar({
  editor: whiteEd, selected: null, mode: 'candcolor', candBrush: 'blue', candColorCount: countCandColors(whiteEd.candColors),
  biLocalActive: true, onCandBrush: () => {}, onClearCandColors: () => {}, onBiLocalColor: () => biBarCalls.push(1),
  edited: true, resetArmed: false, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {},
}))
assert.deepEqual(biBar.filter((n) => n.props['data-sb-option']).map((n) => n.props['data-sb-option']), ['candcolor:blue', 'candcolor:magenta', 'candcolor:green', 'candcolor:orange', 'candcolor:yellow', 'candcolor:red', 'candcolor:purple', 'candcolor:grey', 'candcolor:lime', 'candcolor:bilocal', 'candcolor:two', 'candcolor:clear'], '候选色 K: 9 swatches + 双值 + 双色 + 清除 = 12 options')
assert.equal(biBar.find((n) => n.props['data-sb-option'] === 'candcolor:bilocal').props['aria-pressed'], true, '双值 pressed when white candidate colour exists')
assert.equal(biBar.find((n) => n.props['data-sb-option'] === 'candcolor:clear').props.disabled, false, '清除 enabled when white candidate colour exists')
assert.equal(biBar.find((n) => n.props['data-sb-option'] === 'candcolor:blue').props['aria-pressed'], true, 'current brush (blue) stays pressed independently of the white boxes')
biBar.find((n) => n.props['data-sb-option'] === 'candcolor:bilocal').props.onClick()
assert.deepEqual(biBarCalls, [1], '双值 button invokes the bi-local white-colour action')
assert.ok(/双值格/.test(flattenText(biBar)) && /白色背景方框/.test(flattenText(biBar)), '候选色 note explains the 双值格 white boxes')
const biBarOff = walk(renderEditorToolbar({
  editor: filledEditor, selected: null, mode: 'candcolor', candBrush: 'blue', candColorCount: 0,
  biLocalActive: false, onCandBrush: () => {}, onClearCandColors: () => {}, onBiLocalColor: () => {},
  edited: true, resetArmed: false, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {},
}))
assert.equal(biBarOff.find((n) => n.props['data-sb-option'] === 'candcolor:bilocal').props['aria-pressed'], false, '双值 unpressed with no white candidate colour')
assert.equal(biBarOff.find((n) => n.props['data-sb-option'] === 'candcolor:clear').props.disabled, true, '清除 disabled with no candidate colours')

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

// 强关系双色着色: strong relations = same-cell exactly-2-candidates pair + same-digit
// exactly-2-candidate-cells in a row/col/3×3 box. BFS 2-colours each component blue/red
// alternating; isolated candidates are not coloured; odd cycles surface as conflicts.
const strongModel = parseSpec(JSON.stringify({
  id: 'StT', title: '强关系双色测试',
  candidates: { r1c1: [1, 2], r1c2: [1, 3], r2c1: [2, 4], r3c3: [7, 8], r4c4: [5, 6, 9], r4c5: [5], r6c6: [1, 2, 3] },
}))
const strongPlan = strongTwoColorPlan(strongModel)
assert.deepEqual(strongPlan.nodes, ['r1c1:1', 'r1c1:2', 'r1c2:1', 'r1c2:3', 'r2c1:2', 'r2c1:4', 'r3c3:7', 'r3c3:8', 'r4c4:5', 'r4c5:5'], 'strong graph nodes: bivalue cells + conjugate pairs, got ' + JSON.stringify(strongPlan.nodes))
assert.deepEqual(Object.fromEntries(strongPlan.colors), {
  'r1c1:1': 'blue', 'r1c1:2': 'orange', 'r1c2:1': 'orange', 'r1c2:3': 'blue', 'r2c1:2': 'blue', 'r2c1:4': 'orange',
  'r3c3:7': 'blue', 'r3c3:8': 'orange', 'r4c4:5': 'blue', 'r4c5:5': 'orange',
}, 'default pair = cool blue + warm orange, alternating along strong relations (same-cell bivalue + conjugate pairs), got ' + JSON.stringify(Object.fromEntries(strongPlan.colors)))
assert.deepEqual(strongPlan.roots, strongPlan.nodes, 'without start cells every strong node is a root')
// start-cell scoping: only the connected components containing strong candidates of the start cell
const startPlanA = strongTwoColorPlan(strongModel, ['r1c1'])
assert.deepEqual(startPlanA.nodes, ['r1c1:1', 'r1c1:2', 'r1c2:1', 'r1c2:3', 'r2c1:2', 'r2c1:4'], 'start r1c1 → only its strong component, got ' + JSON.stringify(startPlanA.nodes))
assert.deepEqual(startPlanA.roots, ['r1c1:1', 'r1c1:2'], 'start cell strong candidates are the roots')
assert.deepEqual(Object.fromEntries(startPlanA.colors), {
  'r1c1:1': 'blue', 'r1c1:2': 'orange', 'r1c2:1': 'orange', 'r1c2:3': 'blue', 'r2c1:2': 'blue', 'r2c1:4': 'orange',
}, 'start-scoped component alternates from the start roots')
const startPlanB = strongTwoColorPlan(strongModel, ['r4c4'])
assert.deepEqual(startPlanB.nodes, ['r4c4:5', 'r4c5:5'], 'start r4c4 → only the r4c4:5/r4c5:5 component (r4c4:6/r4c4:9 stay outside), got ' + JSON.stringify(startPlanB.nodes))
assert.deepEqual(Object.fromEntries(startPlanB.colors), { 'r4c4:5': 'blue', 'r4c5:5': 'orange' })
const startPlanNone = strongTwoColorPlan(strongModel, ['r6c6'])
assert.deepEqual(startPlanNone.nodes, [], 'start cell without strong candidates → empty network')
assert.deepEqual(startPlanNone.roots, [])
assert.deepEqual(strongTwoColorPlan(strongModel, []).nodes, [], 'empty start selection → empty network')
assert.deepEqual(strongTwoColorPlan(strongModel, ['r1c1', 'r4c4']).nodes, ['r1c1:1', 'r1c1:2', 'r1c2:1', 'r1c2:3', 'r2c1:2', 'r2c1:4', 'r4c4:5', 'r4c5:5'], 'multiple start cells → union of their components')
// custom colour pair (e.g. green + purple) and pair normalization
const customPlan = strongTwoColorPlan(strongModel, ['r4c4'], { a: 'green', b: 'purple' })
assert.deepEqual(Object.fromEntries(customPlan.colors), { 'r4c4:5': 'green', 'r4c5:5': 'purple' }, '双色 can use any two palette colours')
assert.deepEqual(normalizeTwoPair({ a: 'green', b: 'purple' }), { a: 'green', b: 'purple' })
assert.deepEqual(normalizeTwoPair({ a: 'green', b: 'green' }), T.DEFAULT_TWO_COLORS, 'equal pair falls back to default')
assert.deepEqual(normalizeTwoPair({ a: 'white', b: 'red' }), T.DEFAULT_TWO_COLORS, 'white is reserved for 双值; pair falls back to default')
assert.deepEqual(T.DEFAULT_TWO_COLORS, { a: 'blue', b: 'orange' }, 'default pair is cool blue + warm orange')
assert.deepEqual(strongPlan.conflicts, [], 'this strong graph is bipartite (no same-colour strong edge)')
assert.equal(strongPlan.nodes.includes('r4c4:6') || strongPlan.nodes.includes('r4c4:9'), false, 'r4c4:6 / r4c4:9 are not in any strong relation (cell has 3 candidates, no conjugate) → not coloured')
let strongCols = {}
for (const node of strongPlan.nodes) { const [cell, d] = node.split(':'); if (!strongCols[cell]) strongCols[cell] = {}; strongCols[cell][d] = strongPlan.colors.get(node) }
assert.equal(isStrongTwoColorActive(strongCols, strongModel), true, 'all strong nodes blue/orange → 双色 active (all components, no start)')
assert.equal(isStrongTwoColorActive(strongCols, strongModel, ['r1c1']), true, 'start r1c1 network is coloured blue/orange → active')
assert.equal(isStrongTwoColorActive(strongCols, strongModel, ['r4c4']), true, 'start r4c4 network is coloured blue/orange → active')
assert.equal(isStrongTwoColorActive(strongCols, strongModel, ['r6c6']), false, 'start cell with no strong candidates → inactive')
assert.equal(isStrongTwoColorActive(strongCols, strongModel, []), false, 'no start selection → inactive')
assert.equal(isStrongTwoColorActive({}, strongModel), false, 'no candidate colours → 双色 inactive')
assert.equal(isStrongTwoColorActive({ r1c1: { '1': 'blue' } }, strongModel), false, 'only some strong nodes coloured → 双色 inactive')
assert.equal(isStrongTwoColorActive({ r4c4: { '5': 'green' }, r4c5: { '5': 'purple' } }, strongModel, ['r4c4'], { a: 'green', b: 'purple' }), true, 'active check follows the chosen pair')
assert.equal(isStrongTwoColorActive({ r4c4: { '5': 'blue' }, r4c5: { '5': 'orange' } }, strongModel, ['r4c4'], { a: 'green', b: 'purple' }), false, 'old pair colours are not active after switching pair')
// start-scoped colouring: only r1c1 component coloured → start r4c4 network still uncoloured → inactive
let startOnlyCols = {}
for (const node of startPlanA.nodes) { const [cell, d] = node.split(':'); if (!startOnlyCols[cell]) startOnlyCols[cell] = {}; startOnlyCols[cell][d] = startPlanA.colors.get(node) }
assert.equal(isStrongTwoColorActive(startOnlyCols, strongModel, ['r1c1']), true, 'r1c1 network coloured → active for r1c1')
assert.equal(isStrongTwoColorActive(startOnlyCols, strongModel, ['r4c4']), false, 'r4c4 network not coloured → inactive for r4c4')
const strongSvg = walk(renderBoardSvg(strongModel, { candColors: strongCols, theme: LIGHT_THEME }))
const strongBlueBox = strongSvg.find((n) => n.props['data-sb-cand-box'] === 'r1c1:1')
const strongRedBox = strongSvg.find((n) => n.props['data-sb-cand-box'] === 'r1c2:1')
assert.equal(strongBlueBox && strongBlueBox.props.fill, T.SOFT.blue, 'A side (blue) gets a light-blue background box')
assert.equal(strongRedBox && strongRedBox.props.fill, T.SOFT.orange, 'B side (orange) gets a light-orange background box')
assert.equal(strongSvg.find((n) => n.props['data-sb-candidate'] === 'r1c1:1').props.fill, '#16202c', 'blue box glyph uses dark ink')
assert.equal(strongSvg.find((n) => n.props['data-sb-candidate'] === 'r4c4:6').props.fill, T.LIGHT_THEME.candidate, 'unrelated candidate keeps normal ink (no box)')
// odd cycle (7 strong edges) → BFS still colours, conflicts report exactly the same-colour strong edge
const conflictModel = parseSpec(JSON.stringify({
  id: 'CgT', title: '强关系奇环',
  candidates: { r1c1: [1, 5, 9], r1c3: [5, 6], r5c3: [6, 7], r5c1: [7, 5] },
}))
const conflictPlan = strongTwoColorPlan(conflictModel)
assert.deepEqual(conflictPlan.conflicts, ['r5c3:6|r5c3:7'], 'odd strong cycle is reported as a same-colour conflict edge, got ' + JSON.stringify(conflictPlan.conflicts))
assert.equal(conflictPlan.colors.get('r5c3:6'), 'orange', 'conflict edge endpoints share a colour')
assert.equal(conflictPlan.colors.get('r5c3:7'), 'orange', 'conflict edge endpoints share a colour')
const conflictBar = walk(renderEditorToolbar({
  editor: withCandColor(hlEditor, 'r5c2', 4, 'blue'), selected: null, mode: 'candcolor', candBrush: 'blue', candColorCount: 1,
  biLocalActive: false, strongTwoActive: true, onCandBrush: () => {}, onClearCandColors: () => {}, onBiLocalColor: () => {}, onStrongTwoColor: () => {},
  edited: true, resetArmed: false, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {},
}))
assert.equal(conflictBar.find((n) => n.props['data-sb-option'] === 'candcolor:two').props['aria-pressed'], true, '双色 pressed when strong nodes are blue/orange')
assert.ok(/强关系双色/.test(flattenText(conflictBar)) && /蓝/.test(flattenText(conflictBar)) && /橙/.test(flattenText(conflictBar)), '候选色 note explains 强关系双色 blue/orange alternating')
assert.equal(conflictBar.filter((n) => n.props['data-sb-two-slot']).length, 2, 'two A/B colour chips rendered in the info row (not counted as options)')
assert.deepEqual(conflictBar.filter((n) => n.props['data-sb-two-slot']).map((n) => n.props['data-sb-two-color']), ['blue', 'orange'], 'A/B chips default to blue/orange')
assert.equal(conflictBar.filter((n) => n.props['data-sb-option']).length, 12, 'K still has 12 options (A/B chips live in the info row)')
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
  edited: true, resetArmed: false, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {}, onLinkKind: (k) => linkCalls.push(['kind', k]), onClearLinks: () => linkCalls.push(['clear']),
}))
assert.deepEqual(linkTb.filter((n) => n.props['data-sb-option']).map((n) => n.props['data-sb-option']), ['linkkind:strong', 'linkkind:weak', 'linkkind:auto', 'link:clear'], '链 offers explicit 强链/弱链/自动 + 清除')
assert.equal(linkTb.find((n) => n.props['data-sb-option'] === 'linkkind:strong').props['aria-pressed'], true, 'active explicit 强链 reflected')
assert.deepEqual(linkTb.filter((n) => /^linkkind:/.test(n.props['data-sb-option'] || '')).map((n) => n.props['aria-pressed']), [true, false, false], 'exactly one link kind pressed')
assert.equal(linkTb.find((n) => n.props['data-sb-option'] === 'link:clear').props.disabled, false, 'link clear enabled when links/source exist')
linkTb.find((n) => n.props['data-sb-option'] === 'linkkind:weak').props.onClick()
linkTb.find((n) => n.props['data-sb-option'] === 'linkkind:auto').props.onClick()
linkTb.find((n) => n.props['data-sb-option'] === 'link:clear').props.onClick()
assert.deepEqual(linkCalls, [['kind', 'weak'], ['kind', 'auto'], ['clear']])
const linkTbEmpty = walk(renderEditorToolbar({ editor: linkEditor, selected: null, mode: 'link', linkKind: 'auto', links: [], onMode: () => {}, onAction: () => {}, onReset: () => {}, colorOptions: model.colorOptions }))
assert.equal(linkTbEmpty.find((n) => n.props['data-sb-option'] === 'link:clear').props.disabled, true, 'link clear disabled when no links and no source')
assert.equal(linkTbEmpty.find((n) => n.props['data-sb-option'] === 'linkkind:auto').props['aria-pressed'], true, 'default link kind is 自动')
const linkTbStrongNoSource = walk(renderEditorToolbar({ editor: linkEditor, selected: null, mode: 'link', linkKind: 'weak', links: [], onMode: () => {}, onAction: () => {}, onReset: () => {}, colorOptions: model.colorOptions }))
assert.equal(linkTbStrongNoSource.find((n) => n.props['data-sb-option'] === 'linkkind:weak').props['aria-pressed'], true, 'explicit 弱链 button active regardless of selection')
assert.equal(linkTbStrongNoSource.find((n) => n.props['data-sb-option'] === 'link:clear').props.disabled, true)
// candcolor options use palette names; brush pressed; clear count
const ccCalls = []
const ccTb = walk(renderEditorToolbar({
  editor: redEditor, selected: null, mode: 'candcolor', candBrush: 'red', candColorCount: 2, colorOptions: model.colorOptions,
  edited: true, resetArmed: false, onMode: () => {}, onAction: () => {}, onReset: () => {}, onCandBrush: (name) => ccCalls.push(['brush', name]), onClearCandColors: () => ccCalls.push(['clear']), onMultiToggle: () => ccCalls.push(['multi']),
}))
assert.deepEqual(ccTb.filter((n) => n.props['data-sb-option']).map((n) => n.props['data-sb-option']), model.colorOptions.map((o) => 'candcolor:' + o.name).concat(['candcolor:bilocal', 'candcolor:two', 'candcolor:clear']), '候选色: 9 swatches + 双值 + 双色 + 清除 = 12')
assert.equal(ccTb.find((n) => n.props['data-sb-option'] === 'candcolor:red').props['aria-pressed'], true)
assert.equal(ccTb.find((n) => n.props['data-sb-option'] === 'candcolor:clear').props.disabled, false)
ccTb.find((n) => n.props['data-sb-option'] === 'candcolor:green').props.onClick()
ccTb.find((n) => n.props['data-sb-option'] === 'candcolor:clear').props.onClick()
assert.deepEqual(ccCalls, [['brush', 'green'], ['clear']])
assert.equal(ccTb.find((n) => has(n, 'data-sb-multi-toggle')).props['aria-pressed'], false, '多选 toggle rendered in the toolbar and currently off')
ccTb.find((n) => has(n, 'data-sb-multi-toggle')).props.onClick()
// multi toggle active state + no 多选 on old callers that omit handler
const ccTbMulti = walk(renderEditorToolbar({ editor: redEditor, selected: null, mode: 'candcolor', candBrush: 'blue', colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {}, multiMode: true, onMultiToggle: () => {} }))
assert.equal(ccTbMulti.find((n) => has(n, 'data-sb-multi-toggle')).props['aria-pressed'], true, '多选 toggle reflects multiMode')
assert.equal(walk(renderEditorToolbar({ editor: filledEditor, selected: null, mode: 'digit', edited: false, resetArmed: false, colorOptions: model.colorOptions, onMode: () => {}, onAction: () => {}, onReset: () => {} })).some((n) => has(n, 'data-sb-multi-toggle')), true, '多选 toggle is always present in the toolbar (info row)')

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
assert.ok(darkSvg.filter((n) => has(n, 'data-sb-candidate')).every((n) => n.props.fill === T.DARK_THEME.candidate), 'dark candidates')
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

console.log('sudoku-board client: parse, editor (fill/candidate/color/border), snapshots (+live), 3 tag refs, toolbar/meta trees, sidebar tab registration, border geometry, error fallbacks OK')
