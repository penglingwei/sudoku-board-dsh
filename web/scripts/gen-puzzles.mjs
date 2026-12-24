#!/usr/bin/env node
/**
 * 生成 web/src/puzzles.js：题库中难度最高的 10 道经典 9×9（宗师③–⑤、地狱①–⑤、炼狱①–②）。
 * 只导出题面与元信息；不带 solution / path / focus / tags（不在网页包里泄露答案）。
 *   node web/scripts/gen-puzzles.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..', '..')
const IDS = ['Nx25', 'Nx26', 'Nx27', 'Nx28', 'Nx29', 'Nx30', 'Nx33', 'Nx34', 'Nx31', 'Nx32']
const bank = JSON.parse(readFileSync(join(ROOT, 'puzzles', 'classic-bank.json'), 'utf8'))
const list = IDS.map((id) => {
  const p = bank.puzzles.find((x) => x.id === id)
  if (!p) throw new Error('classic-bank.json 缺题：' + id)
  if (!p.givens || Object.keys(p.givens).length < 17) throw new Error('题面异常：' + id)
  return { id: p.id, title: p.title, subtitle: p.subtitle, level: p.level, givensCount: p.givensCount, givens: p.givens }
})
const out = `// 10 道内置题（题库中难度最高的 10 道：宗师③–⑤、地狱①–⑤、炼狱①–②）；只含题面与元信息，不含答案/路径。\n// 由 puzzles/classic-bank.json 生成；重新生成：node web/scripts/gen-puzzles.mjs（或 npm run gen:puzzles）。\nexport const BUILTIN_PUZZLES = ${JSON.stringify(list, null, 2)}\n`
writeFileSync(join(ROOT, 'web', 'src', 'puzzles.js'), out)
console.log('gen-puzzles: wrote web/src/puzzles.js ·', list.map((p) => p.id + '(' + p.level + ')').join(' '))
