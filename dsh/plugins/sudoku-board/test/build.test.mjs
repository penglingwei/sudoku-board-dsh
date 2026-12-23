/**
 * P3 build guard: `client.js` is GENERATED from `src/*.js` by scripts/build-client.mjs
 * (single-file DSH client bundle: the browser loads `exports["./client"]` as one
 * `window.__ModuleLoader__.load` module, so sources are ordered fragments sharing the
 * module-factory closure and the build concatenates them).
 *
 * Asserts: `--check` passes (client.js is up to date), the generated banner + module
 * banners are present in order, the build is deterministic, and `node --check` accepts
 * the generated bundle. Run via `npm test` (or `node test/build.test.mjs`).
 */
import assert from 'node:assert'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { MODULES, GENERATED_BANNER, buildClientSource } from '../scripts/build-client.mjs'

const pluginDir = fileURLToPath(new URL('../', import.meta.url))
const clientPath = path.join(pluginDir, 'client.js')
const srcDir = path.join(pluginDir, 'src')
const client = fs.readFileSync(clientPath, 'utf8')
const pkg = JSON.parse(fs.readFileSync(path.join(pluginDir, 'package.json'), 'utf8'))

// 1) build script checks & determinism
const checkOut = execFileSync(process.execPath, [path.join(pluginDir, 'scripts', 'build-client.mjs'), '--check'], { encoding: 'utf8' })
assert.match(checkOut, /client\.js is up to date/, 'build --check reports up to date')
assert.equal(buildClientSource(), client, 'in-memory build === client.js on disk (deterministic)')
assert.equal(builtOnce(), client, 'second build is byte-identical')
function builtOnce() {
  const out = path.join(pluginDir, '.build-probe.tmp.js')
  try {
    execFileSync(process.execPath, [path.join(pluginDir, 'scripts', 'build-client.mjs'), '--out', out], { encoding: 'utf8' })
    return fs.readFileSync(out, 'utf8')
  } finally {
    try { fs.unlinkSync(out) } catch { /* ignore */ }
  }
}

// 2) generated banner + module order + every module present
assert.ok(client.startsWith(GENERATED_BANNER), 'client.js starts with the generated-file banner')
const preamble = fs.readFileSync(path.join(srcDir, '00-preamble.js'), 'utf8').replace(/\n+$/, '')
assert.ok(client.startsWith(GENERATED_BANNER + preamble), 'preamble follows the generated banner (module loader + require bindings)')
let cursor = GENERATED_BANNER.length + preamble.length
for (const name of MODULES.slice(1)) {
  assert.ok(fs.existsSync(path.join(srcDir, name)), 'src module exists: ' + name)
  const banner = '/* ===== src/' + name + ' —'
  const at = client.indexOf(banner, cursor)
  assert.ok(at >= cursor, 'module banner present in build order: ' + name)
  cursor = at + banner.length
}
// every module source (trimmed) is embedded verbatim in client.js
for (const name of MODULES) {
  const body = fs.readFileSync(path.join(srcDir, name), 'utf8').replace(/\n+$/, '')
  assert.ok(client.indexOf(body) >= 0, 'src/' + name + ' is embedded verbatim in client.js (run npm run build:client after editing src/)')
}

// 3) domain / render / ui / sync layering (P3): the four concern groups have dedicated modules
const names = MODULES.join(' ')
for (const expected of ['10-theme.js', '20-parse.js', '30-annotations.js', '40-auto-single.js', '45-history.js', '50-links.js', '60-editor-model.js', '70-render-board.js', '75-render-ui.js', '80-draft.js', '82-sync.js', '85-card-parts.js', '87-board-card.js', '90-sidebar.js', '95-apply.js']) {
  assert.ok(names.indexOf(expected) >= 0, 'module list contains ' + expected)
}
assert.equal(names.match(/82-sync\.js/g).length, 1, 'single sync module')
assert.ok(client.indexOf('function useLivePush(') >= 0 && client.indexOf('function useDarkTheme(') >= 0, 'client exposes the shared theme/live-sync primitives')

// 4) generated bundle parses as a classic script (module-factory wrapper)
execFileSync(process.execPath, ['--check', clientPath])
assert.ok(client.trimEnd().endsWith('})'), 'client.js closes the __ModuleLoader__.load wrapper')

// 5) package.json wiring
assert.equal(pkg.scripts['build:client'], 'node scripts/build-client.mjs')
assert.match(pkg.scripts.test, /node test\/build\.test\.mjs/)
assert.match(pkg.scripts.test, /node test\/host-sync\.test\.mjs/)

// 6) single-file DSH client contract is preserved (no relative imports / export syntax in client.js)
assert.ok(!/^\s*import\s/m.test(client), 'client.js has no ESM import (single module-factory bundle)')
assert.ok(!/^\s*export\s/m.test(client), 'client.js has no ESM export (single module-factory bundle)')
assert.ok(client.indexOf("window.__ModuleLoader__.load({") >= 0, 'client.js registers via __ModuleLoader__')

console.log('sudoku-board build: ' + MODULES.length + ' src modules → single client.js (up to date, deterministic, parses) OK')
