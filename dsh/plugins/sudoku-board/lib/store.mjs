/**
 * Key-state store maintenance for ~/.dsh/state/sudoku-board.
 *
 * Record architecture (bounded):
 *   snapshots/<stateId>.json  canonical key boards (tag snapshots): ONE full state per
 *                             stateId, deduped; only states referenced by the retained
 *                             history (or protected: latest / backtrack / explicit) stay.
 *   history.jsonl             compact tag-click index (no board bodies, `cells` for
 *                             multi-selected tags); trimmed to the newest HISTORY_LIMIT.
 *   references/<stateId>.json selection pointers (no `state` when the same board is in
 *                             snapshots/**); full `state` only for vibe base/undo/live
 *                             selections not in the key-state store; newest REFERENCE_LIMIT.
 *   live*.json / sidebar*.json working caches (bounded per-session files, newest kept).
 *   vibe-log.jsonl / fast-think-log.jsonl  bounded logs.
 *
 * `cleanupStateStore` is idempotent, runs after tag/apply writes and at plugin load, and
 * is also exposed as `sudoku_board({action:"cleanup"})` + `scripts/cleanup.mjs`.
 */
import { existsSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const STORE_LIMITS = Object.freeze({
  snapshots: 40,      // key boards (full state each) kept
  history: 120,       // tag-click index lines kept
  references: 8,      // selection references kept (newest)
  vibeLog: 100,       // vibe-log.jsonl lines
  fastLog: 100,       // fast-think-log.jsonl lines
  sessionFiles: 8,    // per-session live-*.json / sidebar-*.json files per kind
})

const HEX_ID = /^[0-9a-f]{8}$/

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function readJson(file) {
  try {
    const value = JSON.parse(readFileSync(file, 'utf8'))
    return value && typeof value === 'object' ? value : null
  } catch {
    return null
  }
}

function normalizeCells(raw) {
  const list = Array.isArray(raw) ? raw : []
  const cells = []
  for (const cell of list) {
    if (typeof cell === 'string' && /^r[1-9]c[1-9]$/.test(cell) && cells.indexOf(cell) === -1) cells.push(cell)
  }
  return cells.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
}

/** Same rule/annotation signature as index.js: used to detect duplicate board bodies. */
export function stateSignature(state) {
  if (!isPlainObject(state)) return ''
  const keys = ['id', 'puzzle', 'variant', 'givens', 'values', 'candidates', 'fills', 'colors', 'borders', 'borderColor', 'frames', 'clues', 'links', 'candColors', 'twoNets']
  const canonical = (value) => {
    if (Array.isArray(value)) return value.map(canonical)
    if (isPlainObject(value)) {
      const out = {}
      for (const key of Object.keys(value).sort()) out[key] = canonical(value[key])
      return out
    }
    return value
  }
  const picked = {}
  for (const key of keys) if (state[key] !== undefined) picked[key] = canonical(state[key])
  return JSON.stringify(picked)
}

function stateIdOfHistoryEntry(value) {
  if (!isPlainObject(value)) return ''
  const direct = String(value.stateId || '')
  if (HEX_ID.test(direct)) return direct
  const m = /#([0-9a-f]{8})(?![0-9a-f])/.exec(String(value.ref || value.tag || ''))
  return m ? m[1] : ''
}

function dirBytes(dir) {
  let total = 0
  let entries = []
  try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return 0 }
  for (const entry of entries) {
    const file = join(dir, entry.name)
    try {
      if (entry.isDirectory()) total += dirBytes(file)
      else if (entry.isFile()) total += statSync(file).size
    } catch { /* ignore */ }
  }
  return total
}

function trimJsonl(file, limit, dryRun) {
  const before = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : []
  if (before.length <= limit) return { before: before.length, after: before.length, removed: 0 }
  const kept = before.slice(-limit)
  if (!dryRun) {
    try { writeFileSync(file, kept.join('\n') + '\n') } catch { /* best effort */ }
  }
  return { before: before.length, after: kept.length, removed: before.length - kept.length }
}

/**
 * Prune / compact the state directory. Never throws for missing files; returns a report
 * with before/after counts + byte sizes. `dryRun` computes the same report without writes.
 */
export function cleanupStateStore(options = {}) {
  const stateDir = options.stateDir || process.env.SUDOKU_BOARD_STATE_DIR || join(homedir(), '.dsh', 'state', 'sudoku-board')
  const limits = Object.assign({}, STORE_LIMITS, isPlainObject(options.limits) ? options.limits : {})
  const dryRun = Boolean(options.dryRun)
  const protectStates = new Set((Array.isArray(options.keepStateIds) ? options.keepStateIds : []).map(String).filter((id) => HEX_ID.test(id)))
  const keepSessions = new Set((Array.isArray(options.keepSessions) ? options.keepSessions : []).map(String).filter(Boolean))
  const report = {
    at: new Date().toISOString(),
    stateDir,
    dryRun,
    limits,
    bytesBefore: dirBytes(stateDir),
    bytesAfter: 0,
    history: { before: 0, after: 0, removed: 0 },
    snapshots: { before: 0, after: 0, kept: [], removed: [] },
    references: { before: 0, after: 0, removed: [], compacted: [] },
    logs: { vibeLog: { before: 0, after: 0, removed: 0 }, fastLog: { before: 0, after: 0, removed: 0 } },
    sessionFiles: { before: 0, after: 0, removed: [] },
  }
  if (!existsSync(stateDir)) return report
  const write = (fn) => { if (!dryRun) fn() }

  // ---- 1) history.jsonl: trim + parse -----------------------------------------------
  const historyFile = join(stateDir, 'history.jsonl')
  let historyLines = []
  try { historyLines = readFileSync(historyFile, 'utf8').split('\n').filter(Boolean) } catch { /* none */ }
  const parsedHistory = historyLines.map((line) => {
    try { return { line, value: JSON.parse(line) } } catch { return null }
  }).filter(Boolean)
  report.history.before = historyLines.length

  // ---- 2) snapshots: canonical key states -----------------------------------------
  const snapshotDir = join(stateDir, 'snapshots')
  const snapshotNames = existsSync(snapshotDir) ? readdirSync(snapshotDir).filter((name) => /^[0-9a-f]{8}\.json$/.test(name)) : []
  const snapshots = snapshotNames.map((name) => {
    const id = name.slice(0, 8)
    const record = readJson(join(snapshotDir, name))
    const at = Date.parse((record && (record.receivedAt || record.savedAt)) || '') || 0
    return { id, name, record, at }
  }).filter((item) => item.record)
  report.snapshots.before = snapshots.length
  const snapshotById = new Map(snapshots.map((item) => [item.id, item]))
  // protected: latest.json, backtrack.json anchors, explicit keepStateIds
  const latestRecord = readJson(join(stateDir, 'latest.json'))
  const latestId = latestRecord && typeof latestRecord.stateId === 'string' && HEX_ID.test(latestRecord.stateId) ? latestRecord.stateId : ''
  if (latestId) protectStates.add(latestId)
  const backtrackRecord = readJson(join(stateDir, 'backtrack.json'))
  if (backtrackRecord) {
    for (const id of [backtrackRecord.stateId, backtrackRecord.previous && backtrackRecord.previous.stateId]) {
      if (typeof id === 'string' && HEX_ID.test(id)) protectStates.add(id)
    }
  }
  const historyStateIds = new Set()
  for (const item of parsedHistory) {
    const id = stateIdOfHistoryEntry(item.value)
    if (id) historyStateIds.add(id)
  }
  // Keep newest up to limits.snapshots among history-referenced / protected states, plus
  // all protected states that exist; then keep only history entries pointing at kept states.
  const eligible = snapshots.filter((item) => historyStateIds.has(item.id) || protectStates.has(item.id))
    .sort((a, b) => b.at - a.at || a.id.localeCompare(b.id))
  const keepSnapIds = new Set()
  for (const item of eligible) {
    if (protectStates.has(item.id) || keepSnapIds.size < limits.snapshots) keepSnapIds.add(item.id)
  }
  let keptHistory = parsedHistory.filter((item) => {
    const id = stateIdOfHistoryEntry(item.value)
    return Boolean(id && keepSnapIds.has(id))
  })
  // Drop snapshots that lost their last history reference (unless protected), so every
  // retained snapshot is a real key board.
  const referencedNow = new Set()
  for (const item of keptHistory) referencedNow.add(stateIdOfHistoryEntry(item.value))
  for (const id of [...keepSnapIds]) {
    if (!referencedNow.has(id) && !protectStates.has(id)) keepSnapIds.delete(id)
  }
  if (keptHistory.length > limits.history) keptHistory = keptHistory.slice(-limits.history)
  if (keptHistory.length !== parsedHistory.length || keptHistory.some((item, index) => item.line !== parsedHistory[index].line)) {
    const text = keptHistory.map((item) => item.line).join('\n') + (keptHistory.length ? '\n' : '')
    write(() => { try { writeFileSync(historyFile, text) } catch { /* best effort */ } })
  }
  report.history.after = keptHistory.length
  report.history.removed = parsedHistory.length - keptHistory.length
  for (const item of snapshots) {
    if (keepSnapIds.has(item.id)) continue
    report.snapshots.removed.push(item.id)
    if (!dryRun) { try { unlinkSync(join(snapshotDir, item.name)) } catch { /* best effort */ } }
  }
  report.snapshots.kept = [...keepSnapIds].sort()
  report.snapshots.after = report.snapshots.kept.length
  // latest.json must point at a kept key state; rewrite it from the newest kept snapshot.
  if (latestId && !keepSnapIds.has(latestId)) {
    const best = snapshots.filter((item) => keepSnapIds.has(item.id)).sort((a, b) => b.at - a.at || a.id.localeCompare(b.id))[0]
    if (best && best.record) write(() => { try { writeFileSync(join(stateDir, 'latest.json'), JSON.stringify(best.record, null, 2) + '\n') } catch { /* best effort */ } })
  }

  // ---- 3) references: selection pointers / bounded full-state vibe bases -----------
  const refDir = join(stateDir, 'references')
  const refNames = existsSync(refDir) ? readdirSync(refDir).filter((name) => /^[0-9a-f]{8}\.json$/.test(name)) : []
  const references = refNames.map((name) => {
    const id = name.slice(0, 8)
    const record = readJson(join(refDir, name))
    return { id, name, record, at: Date.parse((record && record.at) || '') || 0 }
  })
  report.references.before = references.length
  for (const item of references) {
    if (!item.record) { item.drop = true; continue }
    const snap = keepSnapIds.has(item.id) ? snapshotById.get(item.id) : null
    if (!isPlainObject(item.record.state)) {
      // pointer reference: only valid while its key state exists
      if (!snap) { item.drop = true; continue }
      if (!Array.isArray(item.record.selection) || item.record.selection.length === 0) {
        item.record.selection = normalizeCells(snap.record.selection)
        item.touch = true
      }
    } else if (snap && stateSignature(item.record.state) === stateSignature(snap.record)) {
      // identical key board already stored → keep only the selection pointer
      delete item.record.state
      item.record.stateRef = 'snapshots/' + item.id + '.json'
      if (!Array.isArray(item.record.selection) || item.record.selection.length === 0) item.record.selection = normalizeCells(snap.record.selection)
      item.compact = true
    }
  }
  const refCandidates = references.filter((item) => !item.drop).sort((a, b) => b.at - a.at || a.id.localeCompare(b.id))
  const keptRefIds = new Set(refCandidates.slice(0, limits.references).map((item) => item.id))
  for (const item of references) {
    if (!keptRefIds.has(item.id)) {
      report.references.removed.push(item.id)
      if (!dryRun) { try { unlinkSync(join(refDir, item.name)) } catch { /* best effort */ } }
    } else if (item.compact || item.touch) {
      if (item.compact) report.references.compacted.push(item.id)
      write(() => { try { writeFileSync(join(refDir, item.name), JSON.stringify(item.record, null, 2) + '\n') } catch { /* best effort */ } })
    }
  }
  report.references.after = keptRefIds.size

  // ---- 4) logs + per-session caches -------------------------------------------------
  report.logs.vibeLog = trimJsonl(join(stateDir, 'vibe-log.jsonl'), limits.vibeLog, dryRun)
  report.logs.fastLog = trimJsonl(join(stateDir, 'fast-think-log.jsonl'), limits.fastLog, dryRun)
  let entries = []
  try { entries = readdirSync(stateDir) } catch { /* none */ }
  const sessionCandidates = entries.filter((name) => /^(?:live|sidebar)-.+\.json$/.test(name))
  report.sessionFiles.before = sessionCandidates.length
  for (const prefix of ['live-', 'sidebar-']) {
    const files = sessionCandidates.filter((name) => name.startsWith(prefix))
      .map((name) => {
        let mtime = 0
        try { mtime = statSync(join(stateDir, name)).mtimeMs } catch { /* ignore */ }
        const rec = readJson(join(stateDir, name))
        return { name, mtime, sessionId: rec && typeof rec.sessionId === 'string' ? rec.sessionId : '' }
      })
      .sort((a, b) => b.mtime - a.mtime || a.name.localeCompare(b.name))
    const keep = new Set()
    for (const item of files) {
      if (keepSessions.has(item.sessionId) || keep.size < limits.sessionFiles) keep.add(item.name)
    }
    for (const item of files) {
      if (keep.has(item.name)) continue
      report.sessionFiles.removed.push(item.name)
      if (!dryRun) { try { unlinkSync(join(stateDir, item.name)) } catch { /* best effort */ } }
    }
  }
  report.sessionFiles.after = report.sessionFiles.before - report.sessionFiles.removed.length
  report.bytesAfter = dryRun ? report.bytesBefore : dirBytes(stateDir)
  return report
}

export function formatCleanupReport(report) {
  const r = report || {}
  const lines = []
  lines.push('sudoku-board store cleanup' + (r.dryRun ? ' (dry-run)' : ''))
  lines.push('  dir: ' + String(r.stateDir || ''))
  lines.push('  bytes: ' + String(r.bytesBefore || 0) + ' → ' + String(r.bytesAfter || 0))
  lines.push('  snapshots: ' + String(r.snapshots && r.snapshots.before) + ' → ' + String(r.snapshots && r.snapshots.after) + ' (removed ' + String((r.snapshots && r.snapshots.removed || []).length) + ')')
  lines.push('  history: ' + String(r.history && r.history.before) + ' → ' + String(r.history && r.history.after))
  lines.push('  references: ' + String(r.references && r.references.before) + ' → ' + String(r.references && r.references.after) + ' (compacted ' + String((r.references && r.references.compacted || []).length) + ', removed ' + String((r.references && r.references.removed || []).length) + ')')
  lines.push('  logs: vibe ' + String(r.logs && r.logs.vibeLog && r.logs.vibeLog.after) + ', fast ' + String(r.logs && r.logs.fastLog && r.logs.fastLog.after))
  lines.push('  session files: ' + String(r.sessionFiles && r.sessionFiles.before) + ' → ' + String(r.sessionFiles && r.sessionFiles.after))
  return lines.join('\n')
}
