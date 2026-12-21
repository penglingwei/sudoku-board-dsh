#!/usr/bin/env node
/**
 * Prune / compact ~/.dsh/state/sudoku-board (key-state store).
 *
 *   node scripts/cleanup.mjs [--state-dir <dir>] [--dry-run] [--json]
 *
 * Keeps the key boards referenced by the retained tag history (last 120 clicks,
 * max 40 key states), compacts selection references to pointers when the board is
 * already a key state, trims logs and old per-session caches. Safe to run anytime.
 */
import { cleanupStateStore, formatCleanupReport, STORE_LIMITS } from '../lib/store.mjs'

const args = process.argv.slice(2)
let stateDir = process.env.SUDOKU_BOARD_STATE_DIR || ''
let dryRun = false
let json = false
for (let i = 0; i < args.length; i += 1) {
  const arg = args[i]
  if (arg === '--dry-run') dryRun = true
  else if (arg === '--json') json = true
  else if (arg === '--state-dir') { stateDir = args[i + 1] || ''; i += 1 }
  else if (arg.startsWith('--state-dir=')) stateDir = arg.slice('--state-dir='.length)
  else if (arg === '--help' || arg === '-h') {
    console.log('usage: node scripts/cleanup.mjs [--state-dir <dir>] [--dry-run] [--json]')
    console.log('limits: ' + JSON.stringify(STORE_LIMITS))
    process.exit(0)
  }
}
const report = cleanupStateStore({ stateDir: stateDir || undefined, dryRun })
if (json) console.log(JSON.stringify(report, null, 2))
else console.log(formatCleanupReport(report))
