#!/usr/bin/env node
/**
 * Zero-dependency build for the sudoku-board Client half.
 *
 * DSH loads a client plugin as ONE file (`exports["./client"]` → `client.js`, a
 * self-contained `window.__ModuleLoader__.load({ id, factory(require) { ... } })`
 * bundle; the browser cannot resolve relative ESM imports from a plugin dir).
 * To keep that single-file contract while making the source maintainable, the
 * implementation lives in ordered fragments under `src/` that share the same
 * factory closure, and this script concatenates them into `client.js`.
 *
 *   node scripts/build-client.mjs            # write client.js from src/
 *   node scripts/build-client.mjs --check    # verify client.js is up to date (exit 1 if stale)
 *   node scripts/build-client.mjs --out f    # write to another path (for probes)
 *
 * Module order matters: consts/functions are declared in dependency order.
 * `test/build.test.mjs` runs `--check` so a stale client.js cannot be committed.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const PLUGIN_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const SRC_DIR = join(PLUGIN_DIR, 'src')
const OUT_FILE = join(PLUGIN_DIR, 'client.js')

export const MODULES = [
  '00-preamble.js',
  '10-theme.js',
  '20-parse.js',
  '30-annotations.js',
  '40-auto-single.js',
  '45-history.js',
  '50-links.js',
  '60-editor-model.js',
  '70-render-board.js',
  '75-render-ui.js',
  '76-logic-tools.js',
  '80-draft.js',
  '82-sync.js',
  '85-card-parts.js',
  '87-board-card.js',
  '90-sidebar.js',
  '95-apply.js',
  '99-exports.js',
]

export const GENERATED_BANNER = [
  '// GENERATED FILE — do not edit directly.',
  '// Source: src/*.js (domain / render / ui / sync fragments sharing one module-factory closure).',
  '// Rebuild: `npm run build:client` (node scripts/build-client.mjs); verify: `node scripts/build-client.mjs --check`.',
  '',
].join('\n')

export function buildClientSource() {
  const parts = MODULES.map((name) => {
    const text = readFileSync(join(SRC_DIR, name), 'utf8').replace(/\n+$/, '')
    return text
  })
  // Preamble starts the module-factory body; every other fragment is appended with a
  // blank separator. Fragment banners (`/* ===== src/… ===== */`) are part of the source.
  return GENERATED_BANNER + parts.join('\n\n') + '\n'
}

function main(argv) {
  const args = Array.isArray(argv) ? argv.slice(2) : []
  const check = args.includes('--check')
  const outIdx = args.indexOf('--out')
  const outFile = outIdx >= 0 && args[outIdx + 1] ? args[outIdx + 1] : OUT_FILE
  const built = buildClientSource()
  if (check) {
    let current = ''
    try { current = readFileSync(outFile, 'utf8') } catch { current = '' }
    if (current === built) {
      console.log('build-client: client.js is up to date (' + MODULES.length + ' modules, ' + built.length + ' bytes)')
      return 0
    }
    const curLines = current.split('\n')
    const newLines = built.split('\n')
    let at = 0
    while (at < curLines.length && at < newLines.length && curLines[at] === newLines[at]) at += 1
    console.error('build-client: client.js is STALE vs src/*.js (first diff at line ' + String(at + 1) + '); run `npm run build:client`')
    return 1
  }
  writeFileSync(outFile, built)
  console.log('build-client: wrote ' + outFile + ' (' + MODULES.length + ' modules, ' + built.length + ' bytes)')
  return 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = main(process.argv)
}
