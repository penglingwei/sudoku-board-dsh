#!/usr/bin/env node
/**
 * 生成 web/src/puzzles-extra.js：硬核第二弹 10 道（Nx56–Nx65）+ 硬核第三弹 10 道（Nx66–Nx75）+ 硬核第四弹 10 道（Nx76–Nx85）+ 硬核第五弹 10 道（Nx86–Nx95）。
 * 网页内置题 = json 版原 30 道（web/src/puzzles.js）+ 本文件 40 道（硬核第二/三/四/五弹）= 70 道。
 * 只导出题面与元信息；不带 solution / path / focus / tags / stats / oneFill（不在网页包里泄露答案）。
 *   node web/scripts/gen-puzzles-extra.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..', '..')
const banks = ['hard2-bank.json', 'hard3-bank.json', 'hard4-bank.json', 'hard5-bank.json'].map((f) => JSON.parse(readFileSync(join(ROOT, 'puzzles', f), 'utf8')))
const list = banks.flatMap((bank) => bank.puzzles.map((p) => {
  if (!p.givens || Object.keys(p.givens).length < 17) throw new Error('题面异常：' + p.id)
  return { id: p.id, title: p.title, subtitle: p.subtitle, level: p.level, givensCount: Number(p.givensCount), givens: p.givens }
}))
const out = `// 硬核第二弹 10 道（Nx56–Nx65，2026-12-27）+ 硬核第三弹 10 道（Nx66–Nx75，2026-12-29：7 道有趣逻辑硬核 + 3 道 7 分以上示例）+ 硬核第四弹 10 道（Nx76–Nx85，2026-12-31：10 道纯逻辑有趣硬核，SE 5.4–6.8 / 体验 6.5–9.2）+ 硬核第五弹 10 道（Nx86–Nx95，2027-01-01：10 道纯逻辑高难有趣硬核，SE 6.6–7.1 / 体验 8.4–9.6）；只含题面与元信息，不含答案/路径/一招格统计。\n// 由 puzzles/hard2-bank.json + puzzles/hard3-bank.json + puzzles/hard4-bank.json + puzzles/hard5-bank.json 生成；重新生成：node web/scripts/gen-puzzles-extra.mjs。\nexport const EXTRA_PUZZLES = ${JSON.stringify(list, null, 2)}\n`
writeFileSync(join(ROOT, 'web', 'src', 'puzzles-extra.js'), out)
console.log('gen-puzzles-extra: wrote web/src/puzzles-extra.js ·', list.map((p) => p.id + '(' + p.level + ')').join(' '))
