/**
 * Host store maintenance tests: bounded key-state architecture + cleanup.
 * Uses a temporary state dir; exercises history trimming, key snapshot retention,
 * reference pointer compaction, log/session pruning, dryRun and protection rules.
 */
import assert from 'node:assert'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { cleanupStateStore, formatCleanupReport, stateSignature, STORE_LIMITS } from '../lib/store.mjs'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-board-store-'))
const write = (rel, value) => {
  const file = path.join(dir, rel)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n')
}
const read = (rel) => JSON.parse(fs.readFileSync(path.join(dir, rel), 'utf8'))
const exists = (rel) => fs.existsSync(path.join(dir, rel))

// ---- constants -----------------------------------------------------------------
assert.deepEqual({ ...STORE_LIMITS }, { snapshots: 40, history: 120, references: 8, vibeLog: 100, fastLog: 100, sessionFiles: 8 }, 'bounded defaults')
assert.equal(typeof stateSignature({ values: { r1c1: 1 } }), 'string', 'stateSignature exported for dedupe')
assert.equal(stateSignature({ values: { r1c1: 1 }, savedAt: 'x' }), stateSignature({ values: { r1c1: 1 } }), 'meta fields do not change the signature')
assert.notEqual(stateSignature({ values: { r1c1: 1 } }), stateSignature({ values: { r1c1: 2 } }), 'different boards differ')

// ---- fixture: 6 key snapshots (with history), refs, logs, session caches --------
const ids = ['a0000001', 'a0000002', 'a0000003', 'a0000004', 'a0000005', 'a0000006']
const baseTime = Date.parse('2026-12-21T10:00:00.000Z')
const snap = (id, i) => ({
  schema: 'sudoku-board/snapshot@1', puzzle: 'Mefr', stateId: id, tag: '@Mefr#' + id, ref: '@Mefr#' + id + ':record',
  purpose: 'record', purposes: ['record'], summary: 'board ' + i, values: { r1c1: 1 + i }, candidates: { r2c2: [1, 2] }, fills: '.'.repeat(81), borders: [],
  savedAt: new Date(baseTime + i * 1000).toISOString(), receivedAt: new Date(baseTime + i * 1000).toISOString(),
})
for (let i = 0; i < ids.length; i += 1) {
  const id = ids[i]
  const snapRec = snap(id, i)
  if (i === 3) snapRec.selection = ['r2c1', 'r2c2']
  write('snapshots/' + id + '.json', snapRec)
  const cells = i === 4 ? ['r2c1', 'r2c2'] : undefined
  const entry = { at: new Date(baseTime + i * 1000).toISOString(), stateId: id, purpose: 'record', ref: '@Mefr#' + id + ':record', tag: '@Mefr#' + id, puzzle: 'Mefr', summary: 'board ' + i, edited: true, filled: 1 }
  if (cells) entry.cells = cells
  fs.appendFileSync(path.join(dir, 'history.jsonl'), JSON.stringify(entry) + '\n')
}
write('latest.json', snap(ids[5], 5))
// references:
//  r1: full state identical to snapshot a0000003 → must compact to pointer
write('references/a0000003.json', { stateId: 'a0000003', puzzle: 'Mefr', selection: ['r2c1', 'r2c2'], state: snap('a0000003', 2), at: new Date(baseTime + 3000).toISOString(), source: 'selection' })
//  r2: full state NOT in snapshots (vibe base) → keep full state
write('references/b0000001.json', { stateId: 'b0000001', puzzle: 'Mefr', selection: [], state: { ...snap('b0000001', 9), stateId: 'b0000001' }, at: new Date(baseTime + 9000).toISOString(), source: 'pre-vibe' })
//  r3: pointer to kept snapshot → keep, add selection from snapshot if missing
write('references/a0000004.json', { stateId: 'a0000004', puzzle: 'Mefr', selection: [], stateRef: 'snapshots/a0000004.json', at: new Date(baseTime + 10000).toISOString(), source: 'selection' })
//  r4: pointer to a snapshot that will be pruned → dropped
write('references/a0000001.json', { stateId: 'a0000001', puzzle: 'Mefr', selection: ['r1c1'], stateRef: 'snapshots/a0000001.json', at: new Date(baseTime + 1).toISOString(), source: 'selection' })
// logs + session files
write('vibe-log.jsonl', ['v1', 'v2', 'v3', 'v4'].map((x) => JSON.stringify({ x })).join('\n') + '\n')
write('fast-think-log.jsonl', ['f1', 'f2', 'f3', 'f4'].map((x) => JSON.stringify({ x })).join('\n') + '\n')
for (let i = 0; i < 4; i += 1) {
  write('live-sess-' + i + '.json', { sessionId: 'sess-' + i, at: '2026-12-21T00:0' + i + ':00.000Z', state: { stateId: 'c000000' + i } })
  write('sidebar-sess-' + i + '.json', { sessionId: 'sess-' + i, at: '2026-12-21T00:0' + i + ':00.000Z', state: { stateId: 'c000000' + i } })
}
fs.writeFileSync(path.join(dir, 'live.json'), JSON.stringify({ sessionId: 'sess-3', state: { stateId: 'c0000003' } }, null, 2))
fs.writeFileSync(path.join(dir, 'sidebar.json'), JSON.stringify({ sessionId: 'sess-3', state: { stateId: 'c0000003' } }, null, 2))
fs.writeFileSync(path.join(dir, 'current-card.json'), JSON.stringify({ updatedAt: '2026-12-21T10:00:00.000Z', card: { id: 'Mefr' } }, null, 2))
write('backtrack.json', { at: '2026-12-21T09:00:00.000Z', stateId: 'a0000002', ref: '@Mefr#a0000002:record' })

// ---- dry run changes nothing -----------------------------------------------------
const beforeSnapFiles = fs.readdirSync(path.join(dir, 'snapshots')).sort()
const dry = cleanupStateStore({ stateDir: dir, dryRun: true, limits: { snapshots: 3, history: 4, references: 2, vibeLog: 2, fastLog: 2, sessionFiles: 1 } })
assert.equal(dry.dryRun, true)
assert.deepEqual(fs.readdirSync(path.join(dir, 'snapshots')).sort(), beforeSnapFiles, 'dry-run leaves snapshots untouched')
assert.equal(fs.readFileSync(path.join(dir, 'history.jsonl'), 'utf8').trim().split('\n').length, 6, 'dry-run leaves history untouched')
assert.equal(dry.bytesAfter, dry.bytesBefore, 'dry-run reports unchanged bytes')

// ---- real cleanup with small limits ---------------------------------------------
const report = cleanupStateStore({ stateDir: dir, keepSessions: ['sess-3'], limits: { snapshots: 3, history: 4, references: 2, vibeLog: 2, fastLog: 2, sessionFiles: 1 } })
assert.equal(report.dryRun, false)
// snapshots: newest a6,a5,a4 kept (3); history references a2/a3 too but snapshot limit 3 → dropped;
// history trimmed to entries whose snapshots stayed → only a4,a5,a6 entries, then max 4 (3 kept).
assert.deepEqual(report.snapshots.kept, ['a0000002', 'a0000004', 'a0000005', 'a0000006'], 'newest 3 key states + backtrack-protected a2 kept, got ' + JSON.stringify(report.snapshots.kept))
assert.deepEqual(fs.readdirSync(path.join(dir, 'snapshots')).sort(), ['a0000002.json', 'a0000004.json', 'a0000005.json', 'a0000006.json'], 'old snapshot files removed')
assert.deepEqual(report.snapshots.removed.sort(), ['a0000001', 'a0000003'], 'old ids reported removed (a2 kept as backtrack anchor)')
assert.equal(report.history.before, 6)
assert.equal(report.history.after, 4, 'history keeps only clicks for retained key states (a2,a4,a5,a6), got ' + report.history.after)
const histLines = fs.readFileSync(path.join(dir, 'history.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line))
assert.deepEqual(histLines.map((x) => x.stateId), ['a0000002', 'a0000004', 'a0000005', 'a0000006'], 'history lines match retained snapshots')
assert.deepEqual(histLines[2].cells, ['r2c1', 'r2c2'], 'history keeps tag cells for the multi-selected click (a5)')
assert.equal(histLines.filter((x) => x.cells).length, 1, 'only the multi-selected click carries cells')
// references: a3 full state == snapshot a3 (but a3 snapshot was pruned) → kept as full state?
// newest refs: a4 (10s), b1 (9s), a3 (3s), a1 (1ms). references limit 2 → keep a4 + b1.
assert.equal(report.references.before, 4)
assert.equal(report.references.after, 2)
assert.deepEqual(report.references.removed.sort(), ['a0000001', 'a0000003'], 'oldest/broken refs removed, got ' + JSON.stringify(report.references.removed))
assert.equal(exists('references/a0000004.json'), true, 'pointer ref for kept snapshot retained')
const refA4 = read('references/a0000004.json')
assert.equal(refA4.state, undefined, 'pointer ref stays state-less')
assert.deepEqual(refA4.selection, ['r2c1', 'r2c2'], 'pointer ref picks up snapshot.selection when its own selection was empty')
const refB1 = read('references/b0000001.json')
assert.ok(refB1.state && refB1.state.stateId === 'b0000001', 'vibe base reference keeps its full state (not in snapshots)')
// logs trimmed to 2 lines each
assert.equal(fs.readFileSync(path.join(dir, 'vibe-log.jsonl'), 'utf8').trim().split('\n').length, 2, 'vibe-log trimmed')
assert.equal(fs.readFileSync(path.join(dir, 'fast-think-log.jsonl'), 'utf8').trim().split('\n').length, 2, 'fast-think-log trimmed')
assert.equal(report.logs.vibeLog.removed, 2)
assert.equal(report.logs.fastLog.removed, 2)
// session files: live.json/sidebar.json kept; per-session: sess-3 protected + newest 1 (sess-3) → all others removed
assert.equal(exists('live.json') && exists('sidebar.json') && exists('current-card.json') && exists('backtrack.json') && exists('latest.json'), true, 'working caches / latest / backtrack / current-card are never removed')
assert.deepEqual(fs.readdirSync(dir).filter((n) => /^(live|sidebar)-sess-/.test(n)).sort(), ['live-sess-3.json', 'sidebar-sess-3.json'], 'only the protected/newest session file per kind kept')
assert.equal(report.sessionFiles.removed.length, 6, '6 stale session files removed')
// latest still points at a kept key state; bytes shrink
assert.equal(read('latest.json').stateId, 'a0000006', 'latest.json points at a kept snapshot')
assert.ok(report.bytesAfter <= report.bytesBefore, 'bytes non-increasing')
assert.ok(formatCleanupReport(report).includes('snapshots: 6 → 4'), 'human report summarises snapshots')

// ---- compaction of a full-state reference when its snapshot IS kept --------------
{
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-board-store2-'))
  const w2 = (rel, value) => { const file = path.join(dir2, rel); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n') }
  const st = { schema: 'sudoku-board/snapshot@1', puzzle: 'Mefr', stateId: 'd0000001', tag: '@Mefr#d0000001', ref: '@Mefr#d0000001:record', purpose: 'record', purposes: ['record'], values: { r1c1: 3 }, candidates: {}, fills: '.'.repeat(81), borders: [], savedAt: new Date(baseTime + 5000).toISOString(), receivedAt: new Date(baseTime + 5000).toISOString(), selection: ['r1c1', 'r1c2'] }
  w2('snapshots/d0000001.json', st)
  w2('references/d0000001.json', { stateId: 'd0000001', puzzle: 'Mefr', selection: [], state: JSON.parse(JSON.stringify(st)), at: new Date(baseTime + 6000).toISOString(), source: 'selection' })
  fs.appendFileSync(path.join(dir2, 'history.jsonl'), JSON.stringify({ at: new Date(baseTime + 5000).toISOString(), stateId: 'd0000001', purpose: 'record', ref: '@Mefr#d0000001:record', tag: '@Mefr#d0000001' }) + '\n')
  const rep2 = cleanupStateStore({ stateDir: dir2 })
  assert.deepEqual(rep2.references.compacted, ['d0000001'], 'identical full-state reference compacted to a pointer')
  const r2 = JSON.parse(fs.readFileSync(path.join(dir2, 'references', 'd0000001.json'), 'utf8'))
  assert.equal(r2.state, undefined, 'state body removed from reference')
  assert.equal(r2.stateRef, 'snapshots/d0000001.json', 'stateRef points at the key-state snapshot')
  assert.deepEqual(r2.selection, ['r1c1', 'r1c2'], 'selection inherited from snapshot when the reference had none')
  assert.equal(rep2.snapshots.after, 1, 'snapshot untouched')
  // idempotent second run
  const again = cleanupStateStore({ stateDir: dir2 })
  assert.equal(again.history.removed + again.snapshots.removed.length + again.references.removed.length + again.references.compacted.length + again.sessionFiles.removed.length, 0, 'second cleanup is a no-op')
  // pending undo base + latest are protected from snapshot pruning
  const dir3 = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-board-store3-'))
  for (let i = 0; i < 5; i += 1) {
    const id = 'e000000' + i
    const s = { stateId: id, puzzle: 'Mefr', values: { r1c1: i + 1 }, candidates: {}, fills: '.'.repeat(81), borders: [], receivedAt: new Date(baseTime + i * 1000).toISOString() }
    fs.mkdirSync(path.join(dir3, 'snapshots'), { recursive: true })
    fs.writeFileSync(path.join(dir3, 'snapshots', id + '.json'), JSON.stringify(s, null, 2) + '\n')
    fs.appendFileSync(path.join(dir3, 'history.jsonl'), JSON.stringify({ at: s.receivedAt, stateId: id, purpose: 'record', ref: '@Mefr#' + id + ':record', tag: '@Mefr#' + id }) + '\n')
  }
  const rep3 = cleanupStateStore({ stateDir: dir3, keepStateIds: ['e0000000'], limits: { snapshots: 2 } })
  assert.ok(rep3.snapshots.kept.includes('e0000000'), 'keepStateIds state protected even when oldest')
  assert.equal(rep3.snapshots.kept.length, 3, 'newest 2 + protected old state kept')
}
console.log('sudoku-board store: cleanup / key-state retention / pointer compaction / logs & sessions OK')
