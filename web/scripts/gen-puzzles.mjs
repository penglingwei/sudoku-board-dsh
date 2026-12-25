#!/usr/bin/env node
/**
 * 生成 web/src/puzzles.js：20 道内置经典 9×9 = 原 10 道高难题（宗师③–⑤、地狱①–⑤、炼狱①–②）
 * + 10 道「奇趣」精选（Nx36–Nx45：每题有不同看家技巧，鱼/翼/唯一矩形/四数组/双色链…）。
 * 只导出题面与元信息；不带 solution / path / focus / tags（不在网页包里泄露答案）。
 *   node web/scripts/gen-puzzles.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..', '..')
const IDS = [
  // 原有 10 道高难题（顺序保持不变）：宗师③–⑤、地狱①–⑤、炼狱①–②
  'Nx25', 'Nx26', 'Nx27', 'Nx28', 'Nx29', 'Nx30', 'Nx33', 'Nx34', 'Nx31', 'Nx32',
  // 2026-12-25 新增 10 道「奇趣」精选：Nx36–Nx45（每道一个看家技巧，见 puzzles/README.md）
  'Nx36', 'Nx37', 'Nx38', 'Nx39', 'Nx40', 'Nx41', 'Nx42', 'Nx43', 'Nx44', 'Nx45',
]
const bank = JSON.parse(readFileSync(join(ROOT, 'puzzles', 'classic-bank.json'), 'utf8'))
const list = IDS.map((id) => {
  const p = bank.puzzles.find((x) => x.id === id)
  if (!p) throw new Error('classic-bank.json 缺题：' + id)
  if (!p.givens || Object.keys(p.givens).length < 17) throw new Error('题面异常：' + id)
  return { id: p.id, title: p.title, subtitle: p.subtitle, level: p.level, givensCount: p.givensCount, givens: p.givens }
})
const out = `// 20 道内置题：原 10 道高难题（宗师③–⑤、地狱①–⑤、炼狱①–②）+ 10 道「奇趣」精选（Nx36–Nx45）；只含题面与元信息，不含答案/路径。\n// 由 puzzles/classic-bank.json 生成；重新生成：node web/scripts/gen-puzzles.mjs（或 npm run gen:puzzles）。\nexport const BUILTIN_PUZZLES = ${JSON.stringify(list, null, 2)}\n`
writeFileSync(join(ROOT, 'web', 'src', 'puzzles.js'), out)
console.log('gen-puzzles: wrote web/src/puzzles.js ·', list.map((p) => p.id + '(' + p.level + ')').join(' '))
