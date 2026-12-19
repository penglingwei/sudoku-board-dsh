#!/usr/bin/env node
/**
 * 把逻辑链最终候选层写回当前盘面（current-card.json + 右侧栏 sidebar.json 状态）。
 * 只改候选层与副标题，不动数值/颜色/边界；用客户端 parseSpec 重算 stateId/summary，
 * 保证 sidebar 状态与 current-card 一致。运行：node sync-board.mjs [--dry]
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const STATE_DIR = path.join(os.homedir(), '.dsh', 'state', 'sudoku-board')
const dry = process.argv.includes('--dry')

const logic = JSON.parse(fs.readFileSync(path.join(HERE, 'logic.json'), 'utf8'))
const finalCandidates = logic.final.candidates
const finalValues = logic.steps[logic.steps.length - 1].values
const finalColors = logic.steps[logic.steps.length - 1].colors
const finalBorders = logic.steps[logic.steps.length - 1].borders

/* ---- load client module (same fake window as test/run.mjs) ---- */
const source = fs.readFileSync(path.join(ROOT, 'dsh/plugins/sudoku-board/client.js'), 'utf8')
let definition = null
const window = { __ModuleLoader__: { load(def) { definition = def } } }
vm.runInNewContext(source, { window, console })
if (!definition) throw new Error('client.js did not register')
const mod = definition.factory((name) => {
  if (name === 'react') return { createElement: (type, props, ...children) => ({ type, props: props || {}, children }) }
  if (name === 'react-dom') return { createPortal: (children) => children }
  throw new Error('unexpected require: ' + name)
})
const parseSpec = mod.__test.parseSpec

/* ---- read current card + sidebar ---- */
const cardPath = path.join(STATE_DIR, 'current-card.json')
const sidebarPath = path.join(STATE_DIR, 'sidebar.json')
const cardWrap = JSON.parse(fs.readFileSync(cardPath, 'utf8'))
const sidebarWrap = JSON.parse(fs.readFileSync(sidebarPath, 'utf8'))
const card = cardWrap.card
if (!card || !card.values) throw new Error('current-card.json missing card')

// safety: chain final state must match the live board's non-candidate marks
const liveState = sidebarWrap.state
const sortObj = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)))
const sortColors = (c) => Object.fromEntries(Object.keys(c).sort().map((k) => [k, [...c[k]].sort()]))
if (JSON.stringify(sortObj(liveState.values)) !== JSON.stringify(sortObj(finalValues))) throw new Error('live values differ from logic chain final state')
if (JSON.stringify(sortColors(liveState.colorGroups)) !== JSON.stringify(sortColors(finalColors))) throw new Error('live colors differ from logic chain final state')
if (JSON.stringify([...liveState.borders].sort()) !== JSON.stringify([...finalBorders].sort())) throw new Error('live borders differ from logic chain final state')

const stamp = new Date().toISOString()
const backupDir = path.join('/tmp', 'maew-board-before-logic-chain')
fs.mkdirSync(backupDir, { recursive: true })
if (!dry) {
  fs.copyFileSync(cardPath, path.join(backupDir, 'current-card.json'))
  fs.copyFileSync(sidebarPath, path.join(backupDir, 'sidebar.json'))
}
const newCard = {
  ...card,
  subtitle: '逻辑链盘面 · 20/81 已填 · 候选 42 格（恢复你的候选格范围）',
  candidates: finalCandidates,
}
const model = parseSpec(JSON.stringify(newCard))
const tag = model.state.tag
const stateId = model.state.stateId
const summary = model.state.summary
const newSidebarState = {
  ...liveState,
  stateId,
  tag,
  ref: tag + ':live',
  summary,
  originalTag: tag,
  edited: false,
  newCells: [],
  candidates: finalCandidates,
  title: newCard.title,
  subtitle: newCard.subtitle,
  savedAt: stamp,
}
for (const [cell, digit] of Object.entries(finalValues)) {
  if (newSidebarState.values[cell] !== digit) throw new Error('values mismatch ' + cell)
}
const newCardWrap = { updatedAt: stamp, card: newCard }
const newSidebarWrap = { ...sidebarWrap, at: stamp, state: newSidebarState }

if (dry) {
  console.log('[dry] card tag', tag, 'stateId', stateId, 'summary', summary)
  process.exit(0)
}
fs.writeFileSync(cardPath, JSON.stringify(newCardWrap, null, 2) + '\n')
fs.writeFileSync(sidebarPath, JSON.stringify(newSidebarWrap, null, 2) + '\n')
console.log('[sync-board] current-card.json + sidebar.json updated')
console.log('  stateId:', stateId, 'tag:', tag)
console.log('  summary:', summary)
console.log('  candidates:', Object.keys(finalCandidates).length, 'cells /', Object.values(finalCandidates).reduce((n, l) => n + l.length, 0), 'digits')
console.log('  backups ->', backupDir)
