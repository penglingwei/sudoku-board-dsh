#!/usr/bin/env node
/**
 * 生成 web/src/puzzles-extra.js：硬核第二弹 10 道（Nx56–Nx65）。
 * 网页内置题 = json 版原 30 道（web/src/puzzles.js）+ 本文件 10 道（硬核第二弹）= 40 道。
 * 只导出题面与元信息；不带 solution / path / focus / tags / stats / oneFill（不在网页包里泄露答案）。
 *   node web/scripts/gen-puzzles-extra.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..', '..')
const bank = JSON.parse(readFileSync(join(ROOT, 'puzzles', 'hard2-bank.json'), 'utf8'))
const list = bank.puzzles.map((p) => {
  if (!p.givens || Object.keys(p.givens).length < 17) throw new Error('题面异常：' + p.id)
  return { id: p.id, title: p.title, subtitle: p.subtitle, level: p.level, givensCount: p.givensCount, givens: p.givens }
})
const out = `// 硬核第二弹 10 道（Nx56–Nx65，2026-12-27）：按默认「全标 + 双值 + 自动1」低开局验收；只含题面与元信息，不含答案/路径/一招格统计。\n// 由 puzzles/hard2-bank.json 生成；重新生成：node web/scripts/gen-puzzles-extra.mjs。\nexport const EXTRA_PUZZLES = ${JSON.stringify(list, null, 2)}\n`
writeFileSync(join(ROOT, 'web', 'src', 'puzzles-extra.js'), out)
console.log('gen-puzzles-extra: wrote web/src/puzzles-extra.js ·', list.map((p) => p.id + '(' + p.level + ')').join(' '))
