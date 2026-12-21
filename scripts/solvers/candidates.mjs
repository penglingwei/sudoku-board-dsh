#!/usr/bin/env node
/**
 * solver-candidates —— 把多个求解器/提示引擎当作「解题候选」并列输出。
 *
 *   node scripts/solvers/candidates.mjs --ref 71064506 [--mode user|full|both]
 *        [--engines ours,coach,hodoku] [--limit 8] [--json] [--no-find]
 *   node scripts/solvers/candidates.mjs --state <file> ...
 *   node scripts/solvers/candidates.mjs --current ...
 *
 * 引擎：
 *   ours  —— 本项目引擎：lib/techniques.mjs 的已实现技巧检测（find）+ 本地强制链/西尾式反证搜索
 *            （scripts/solvers/ours/forcing.mjs：假设候选为真→单候选传播→矛盾）。
 *   coach —— sudoku.coach 提示系统拆解器（scripts/solvers/coach/**，由 team task-1 产出）。
 *   hodoku—— HoDoKu 求解器 harness（scripts/solvers/hodoku/**，由 team task-2 产出）。
 *
 * 候选模式（--mode）：
 *   user：按 state.candidates（用户盘面/已手删候选）计算；与 sudoku.coach 提示系统（按 cell candidates）一致。
 *   full：由 givens + values 重算全量合法候选；与只按 30 个已知数的求解器（官方 solver / HoDoKu）一致。
 *
 * 本脚本只读取盘面/候选，不改盘、不落子；输出候选下一步（删候选/落子/链/解释）。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { findAllTechniques } from '../../dsh/plugins/sudoku-board/lib/techniques.mjs'
import { findForcingEliminations, findForcingPlacements } from './ours/forcing.mjs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const ROOT = path.resolve(__dirname, '..', '..')
const STATE_DIR = process.env.SUDOKU_STATE_DIR || path.join(os.homedir(), '.dsh', 'state', 'sudoku-board')
const TMP = path.join(os.tmpdir(), 'sudoku-solver-candidates')
fs.mkdirSync(TMP, { recursive: true })

function parseArgs(argv) {
  const out = { _: [], flags: {} }
  const takes = new Set(['ref', 'state', 'mode', 'engines', 'limit', 'runner-coach', 'runner-hodoku'])
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--json' || a === '--current' || a === '--no-find' || a === '--help' || a === '-h') out.flags[a.replace(/^--?/, '')] = true
    else if (a.startsWith('--')) {
      const k = a.slice(2)
      if (takes.has(k)) { out.flags[k] = argv[i + 1]; i += 1 } else out.flags[k] = true
    } else out._.push(a)
  }
  return out.flags
}

function usage() {
  return `solver-candidates — 多求解器解题候选并列

Usage:
  node scripts/solvers/candidates.mjs --ref <stateId|@Puzzle#stateId[:purpose][[cells]]> [options]
  node scripts/solvers/candidates.mjs --state <state.json> [options]
  node scripts/solvers/candidates.mjs --current [options]

Options:
  --mode user|full|both   候选集：user=按 state.candidates；full=由 givens+values 重算（default: both）
  --engines ours,coach,hodoku   （default: all）
  --limit N               每个引擎展示前 N 条候选（default: 8）
  --json                  JSON 输出
  --no-find               跳过 ours 的已实现技巧检测（find）
  --runner-coach <path>   覆盖 sudoku.coach runner 路径
  --runner-hodoku <path>  覆盖 HoDoKu runner 路径
`
}

function readJson(p) { return JSON.parse(fs.readFileSync(p, 'utf8')) }

function unwrapState(obj) {
  if (!obj || typeof obj !== 'object') return obj
  if (obj.state && typeof obj.state === 'object' && !Array.isArray(obj.state)) return obj.state
  if (obj.card && typeof obj.card === 'object' && !Array.isArray(obj.card)) return obj.card
  if (obj.snapshot && typeof obj.snapshot === 'object') return obj.snapshot
  return obj
}

function loadState(flags) {
  let file = null
  if (flags.state) file = flags.state
  else if (flags.ref) {
    const m = String(flags.ref).match(/([0-9a-f]{8})/i)
    if (!m) throw new Error(`cannot parse stateId from --ref ${JSON.stringify(flags.ref)}`)
    const id = m[1].toLowerCase()
    const cands = [
      path.join(STATE_DIR, 'snapshots', `${id}.json`),
      path.join(STATE_DIR, 'references', `${id}.json`),
      path.join(STATE_DIR, 'live', `${id}.json`),
    ]
    file = cands.find((p) => fs.existsSync(p)) || null
    if (!file) {
      // reference may point at a snapshot via stateRef
      const refFile = cands[1]
      if (fs.existsSync(refFile)) {
        const r = readJson(refFile)
        const sid = r.stateRef && String(r.stateRef).match(/([0-9a-f]{8})/i)
        if (sid) {
          const f2 = path.join(STATE_DIR, 'snapshots', `${sid[1].toLowerCase()}.json`)
          if (fs.existsSync(f2)) file = f2
        }
      }
    }
    if (!file) throw new Error(`no snapshot/reference for ${id} under ${STATE_DIR}`)
  } else if (flags.current) {
    file = path.join(STATE_DIR, 'current-card.json')
    if (!fs.existsSync(file)) throw new Error(`no current-card.json under ${STATE_DIR}`)
  } else throw new Error('no state given: pass --ref <stateId>, --state <file>, or --current')
  const raw = readJson(file)
  const state = unwrapState(raw)
  const m = String(flags.ref || state.stateId || '').match(/([0-9a-f]{8})/i)
  return { state, file, stateId: m ? m[1].toLowerCase() : (state.stateId || null) }
}

function normalizerState(state, mode) {
  // external runners expect a snapshot-like state; always include user candidates + givens + values.
  return {
    schema: 'sudoku-board/snapshot@1',
    puzzle: state.puzzle || 'Mefr',
    variant: state.variant || 'classic',
    stateId: state.stateId || null,
    givens: state.givens || {},
    values: state.values || {},
    candidates: state.candidates || {},
    candidateMode: mode,
  }
}

function stateFileFor(state, mode) {
  const p = path.join(TMP, `state-${mode}.json`)
  fs.writeFileSync(p, JSON.stringify(normalizerState(state, mode), null, 0))
  return p
}

function runCmd(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: opts.timeout || 300000, cwd: ROOT, env: { ...process.env, ...(opts.env || {}) } })
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '', error: r.error ? String(r.error.message || r.error) : null }
}

function runnerKind(file) {
  if (/\.py$/.test(file)) return ['python3', []]
  if (/\.sh$/.test(file)) return ['bash', []]
  return ['node', []]
}

/** Normalize an engine result into a list of candidate steps. */
function normalizeCandidates(engine, payload, mode) {
  if (!payload) return []
  let items = []
  if (Array.isArray(payload)) items = payload
  else if (Array.isArray(payload.candidates)) items = payload.candidates
  else if (Array.isArray(payload.hints)) items = payload.hints
  else if (Array.isArray(payload.steps)) items = payload.steps
  else if (payload.start || payload.technique || payload.eliminations || payload.placements) items = [payload]
  return items.map((it) => {
    const start = it.start || (it.eliminations && it.eliminations[0]) || (it.placements && it.placements[0]) || null
    const net = it.net || null
    const clean = it.cleanCheck || null
    const cleanSummary = it.explanationClean || (net && net.summaryZh) || ''
    return {
      engine,
      mode,
      kind: it.kind || it.technique || 'candidate',
      technique: it.technique || it.techniqueId || it.id || it.kind || 'unknown',
      techniqueZh: it.techniqueZh || it.zh || it.techniqueName || it.name || null,
      tier: it.tier ?? null,
      difficulty: it.difficulty ?? it.score ?? it.depth ?? it.stepsCount ?? it.tier ?? null,
      start: start ? { cell: start.cell, digit: start.digit } : null,
      eliminations: Array.isArray(it.eliminations) ? it.eliminations : [],
      placements: Array.isArray(it.placements) ? it.placements : (it.placement ? [it.placement] : []),
      chain: it.chain || it.steps || null,
      net,
      cleanCheck: clean,
      explanation: it.explanation || it.text || it.summary || it.reason || '',
      explanationClean: cleanSummary,
      hintFlow: it.hintFlow || null,
      pattern: it.pattern || null,
      als: it.als || null,
      raw: it,
    }
  })
}

function runOurs(state, mode, flags) {
  const limit = Number(flags.limit || 8)
  const out = { engine: 'ours', mode, implemented: [], candidates: [], placements: [], notes: [] }
  // 1) implemented technique detectors (find)
  if (!flags['no-find']) {
    try {
      const st = { ...normalizerState(state, mode), candidates: mode === 'user' ? (state.candidates || {}) : {} }
      const r = findAllTechniques(st, { autoCandidates: mode === 'full' ? 'all' : 'none' })
      out.implemented = (r.techniques || []).map((t) => ({ technique: t.id, techniqueZh: t.zh, en: t.en, count: t.count, eliminations: t.eliminations || [], placements: t.placements || [], patternCells: t.patternCells || [], explanation: t.explanation || '' }))
      if (r.errors && r.errors.length) out.notes.push(...r.errors)
    } catch (e) { out.notes.push('find failed: ' + (e.message || e)) }
  }
  // 2) forcing-chain / nishio eliminations
  try {
    const f = findForcingEliminations(state, { mode, limit })
    out.candidates = f.candidates.map((c) => ({
      engine: 'ours', mode, kind: c.kind, technique: c.technique, techniqueZh: c.techniqueZh,
      difficulty: c.depth, depth: c.depth, stepsCount: c.stepsCount,
      start: c.start, eliminations: c.eliminations, placements: [], chain: c.steps, explanation: c.explanation, contradiction: c.contradiction,
    }))
    out.totalEliminations = f.total
  } catch (e) { out.notes.push('forcing search failed: ' + (e.message || e)) }
  // 3) forcing placements (assume false -> contradiction)
  try {
    const p = findForcingPlacements(state, { mode, limit: Math.min(limit, 5) })
    out.placements = p.placements.map((c) => ({
      engine: 'ours', mode, kind: c.kind, technique: c.technique, techniqueZh: c.techniqueZh,
      difficulty: c.depth, depth: c.depth, start: c.start, eliminations: [], placements: c.placements,
      chain: c.steps, explanation: c.explanation, contradiction: c.contradiction,
    }))
    out.totalPlacements = p.total
  } catch (e) { out.notes.push('placement search failed: ' + (e.message || e)) }
  return out
}

const RUNNERS = {
  coach: {
    env: 'SOLVER_COACH_RUNNER',
    candidates: [
      'scripts/solvers/coach/next-hint.mjs',
      'scripts/solvers/coach/next-hint.js',
      'scripts/solvers/coach/next-hint.py',
      'scripts/solvers/coach/run.mjs',
      'scripts/solvers/coach/run.py',
    ],
  },
  hodoku: {
    env: 'SOLVER_HODOKU_RUNNER',
    candidates: [
      'scripts/solvers/hodoku/next-step.mjs',
      'scripts/solvers/hodoku/next-step.py',
      'scripts/solvers/hodoku/next-step.sh',
      'scripts/solvers/hodoku/run.mjs',
      'scripts/solvers/hodoku/run.py',
      'scripts/solvers/hodoku/run.sh',
    ],
  },
}

function locateRunner(engine, flags) {
  const def = RUNNERS[engine]
  if (!def) return null
  const override = flags[`runner-${engine}`] || process.env[def.env]
  const list = override ? [override] : def.candidates.map((p) => path.join(ROOT, p))
  return list.find((p) => fs.existsSync(p)) || null
}

function runExternal(engine, state, mode, flags) {
  const runner = locateRunner(engine, flags)
  if (!runner) {
    return { engine, mode, available: false, candidates: [], placements: [], notes: [`runner not found (expected under scripts/solvers/${engine}/; override with --runner-${engine} or ${RUNNERS[engine].env})`] }
  }
  const sf = stateFileFor(state, mode)
  const [cmd, pre] = runnerKind(runner)
  const extra = engine === 'coach' ? ['--verify'] : []
  const args = [...pre, runner, '--state', sf, '--mode', mode, '--json', ...extra]
  const r = runCmd(cmd, args, { timeout: 600000 })
  if (r.error) return { engine, mode, available: true, runner, candidates: [], placements: [], notes: [`runner failed: ${r.error}`], stderr: r.stderr }
  let payload = null
  let parseErr = null
  try {
    // runner may print logs before the JSON; take the last JSON object/array in stdout
    const text = r.stdout.trim()
    try { payload = JSON.parse(text) } catch {
      const idx = Math.max(text.lastIndexOf('\n{'), text.lastIndexOf('\n['), text.startsWith('{') || text.startsWith('[') ? 0 : -1)
      if (idx >= 0) payload = JSON.parse(text.slice(idx).trim())
    }
  } catch (e) { parseErr = e.message || String(e) }
  if (!payload) {
    return { engine, mode, available: true, runner, candidates: [], placements: [], notes: [`runner output not JSON (status=${r.status}${parseErr ? ', ' + parseErr : ''})`], stdout: r.stdout.slice(0, 2000), stderr: r.stderr.slice(0, 2000) }
  }
  const rawItems = normalizeCandidates(engine, payload, mode)
  const elim = rawItems.filter((x) => (x.eliminations && x.eliminations.length) || !(x.placements && x.placements.length))
  const plac = rawItems.filter((x) => x.placements && x.placements.length && !(x.eliminations && x.eliminations.length))
  const limit = Number(flags.limit || 8)
  const result = {
    engine, mode, available: true, runner,
    candidates: elim.slice(0, limit),
    placements: plac.slice(0, limit),
    notes: payload.notes || payload.warnings || [],
  }
  // sudoku.coach: expose the ranked forcing-net candidates (alternatives) when present
  if (engine === 'coach') {
    const findings = (payload.cleanCheck && payload.cleanCheck.applicable && payload.cleanCheck.cleanFindings) || []
    result.alternatives = findings.slice(0, 12).map((f) => ({
      start: f.start, kind: f.kind || null, unit: f.unit || null, digit: f.digit ?? null,
      chainLength: f.chainLength ?? null, targets: f.targets || null,
    }))
    result.hintFlow = payload.hintFlow || null
    result.engineName = payload.engine || 'sudoku.coach'
  }
  if (engine === 'hodoku') result.engineName = payload.engine || 'hodoku'
  return result
}

function fmtStep(x) {
  const elim = (x.eliminations || []).map((e) => `${e.cell}:${e.digit}`).join(', ')
  const plac = (x.placements || []).map((e) => `${e.cell}=${e.digit}`).join(', ')
  const what = elim ? `删 ${elim}` : (plac ? `落 ${plac}` : '')
  let alsSuffix = ''
  if (x.als && x.als.groups) {
    const g = x.als.groups
    const xr = (x.als.rc || []).find((r) => r.id === 'X')
    const yr = (x.als.rc || []).find((r) => r.id === 'Y')
    alsSuffix = `\n    ALS notation: A ${g.A.cells.join(',')} {${g.A.digits.join('')}} · B ${g.B.cells.join(',')} {${g.B.digits.join('')}} · C ${g.C.cells.join(',')} {${g.C.digits.join('')}} · X=${xr ? xr.digit : '?'} (A–C) · Y=${yr ? yr.digit : '?'} (B–C) · Z=${(x.als.z || []).join(',')} → 删 ${(x.als.targets || []).map((t) => `${t.cell}:${(t.digits || []).join('/')}`).join(', ')}`
  }
  let diff = ''
  if (x.engine === 'coach' && x.tier != null) diff = ` · tier ${x.tier}`
  else if (x.engine === 'hodoku' && x.difficulty != null) diff = ` · 难度 ${x.difficulty}`
  else if (x.difficulty != null) diff = ` · ${x.difficulty}${typeof x.difficulty === 'number' ? ' 步' : ''}`
  const tech = x.techniqueZh || x.technique
  return `    - [${tech}${diff}] ${what}${alsSuffix}`
}

function printHuman(result) {
  const { stateId, modes } = result
  console.log(`解题候选（state ${stateId || '?'}）`)
  for (const mode of Object.keys(modes)) {
    console.log(`\n================ 候选模式: ${mode} ${mode === 'user' ? '（按用户盘面 candidates）' : '（全量合法候选：givens+values）'} ================`)
    for (const engine of result.engines) {
      const r = modes[mode][engine]
      if (!r) continue
      console.log(`\n-- ${engine} --`)
      if (r.available === false) { console.log('  不可用：' + (r.notes || []).join('; ')); continue }
      if (r.implemented && r.implemented.length) {
        console.log(`  已实现技巧检测 (find): ${r.implemented.length} 条`)
        for (const t of r.implemented) console.log(`    - ${t.techniqueZh || t.technique} [${t.technique}] 删 ${(t.eliminations || []).map((e) => `${e.cell}:${e.digit}`).join(', ') || '—'}`)
      } else if (r.implemented) console.log('  已实现技巧检测 (find): 0 条')
      if (r.hintFlow) {
        const hf = r.hintFlow
        const p1 = hf.pass1 ? `${hf.pass1.techniqueKey || '?'} ${hf.pass1.technique || ''}${hf.pass1.basic === false ? '（非 basic）' : ''}` : '—'
        const p2 = hf.pass2 ? `${hf.pass2.techniqueKey || '?'} ${hf.pass2.technique || ''}` : '—'
        console.log(`  官方两段式 hint: pass1（全量候选）= ${p1} → pass2（用户候选）= ${p2} → chosen=${hf.chosenPass}/${hf.chosenTechniqueKey || hf.chosenTechnique}`)
      }
      if (r.candidates && r.candidates.length) {
        const total = r.candidates.length + (r.totalEliminations != null ? `/${r.totalEliminations}` : '')
        console.log(`  候选下一步（共 ${total} 条）:`)
        for (const x of r.candidates) {
          console.log(fmtStep(x))
          if (x.explanationClean) console.log(`        ${x.explanationClean.split('\n').join('\n        ')}`)
          else if (x.explanation) console.log(`        ${x.explanation}`)
          if (x.net && x.net.cellsInvolved != null) {
            const u = x.net.unit || {}
            console.log(`        [官方网] ${x.net.form}：${u.label || u.cell || '?'} 数字 ${x.net.digit ?? u.digit}；起点 ${x.net.assumedTrue?.candidate || '?'}；链上 ${x.net.cellsInvolved} 格；目标 ${ (x.net.contradictingCandidates || []).join(', ') }`)
          }
          if (x.pattern && x.pattern.cells) console.log(`        [模式] cells=${x.pattern.cells.join(',')} digits=${(x.pattern.digits || []).join(',')}`)
        }
      } else if (!r.implemented || !r.implemented.length) console.log('  候选下一步：无')
      if (r.alternatives && r.alternatives.length) {
        console.log('  同引擎候选排序（alternatives）:')
        for (const a of r.alternatives) {
          const t = a.targets ? ` targets=${a.targets.join(',')}` : ''
          console.log(`    - ${a.start}  ${a.kind || ''}${a.unit ? ' ' + a.unit : ''}${a.digit != null ? ' digit=' + a.digit : ''} len=${a.chainLength ?? '?'}${t}`)
        }
      }
      if (r.placements && r.placements.length) {
        console.log(`  反证落子候选（共 ${r.placements.length}${r.totalPlacements != null ? '/' + r.totalPlacements : ''} 条）:`)
        for (const x of r.placements) { console.log(fmtStep(x)); if (x.explanation) console.log(`        ${x.explanation}`) }
      }
      for (const n of (r.notes || [])) console.log('  note: ' + n)
    }
  }
}

async function main() {
  const flags = parseArgs(process.argv.slice(2))
  if (flags.help) { console.log(usage()); return }
  const { state, file, stateId } = loadState(flags)
  const modes = flags.mode === 'both' || !flags.mode ? ['user', 'full'] : [flags.mode]
  for (const m of modes) if (!['user', 'full'].includes(m)) throw new Error(`bad --mode ${m}`)
  let engines = flags.engines ? String(flags.engines).split(',').map((s) => s.trim()).filter(Boolean) : ['ours', 'coach', 'hodoku']
  for (const e of engines) if (!['ours', 'coach', 'hodoku'].includes(e)) throw new Error(`bad engine ${e}`)
  const out = { stateId, sourceFile: file, modes: {}, engines, generatedAt: new Date().toISOString() }
  for (const mode of modes) {
    out.modes[mode] = {}
    for (const engine of engines) {
      if (engine === 'ours') out.modes[mode].ours = runOurs(state, mode, flags)
      else out.modes[mode][engine] = runExternal(engine, state, mode, flags)
    }
  }
  if (flags.json) { console.log(JSON.stringify(out, null, 2)); return }
  printHuman(out)
}

main().catch((e) => { console.error('candidates: ' + (e && e.stack || e)); process.exit(1) })
