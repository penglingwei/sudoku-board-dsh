#!/usr/bin/env node
/**
 * 构建 sudoku-board 独立网页（GitHub Pages 用）。
 *
 *   cd web && npm install && npm run build      # 输出到 web/dist/
 *   node build.mjs --out /tmp/site               # 自定义输出目录
 *
 * 复用插件客户端 `dsh/plugins/sudoku-board/client.js`（含全部编辑器/标注/时间轴代码），
 * 只在本页加外层页面壳、20 道内置题与 sudoku.coach 题面导入。
 * 产物为静态三件：index.html + app.js + styles.css；无运行时网络依赖。
 */
import { build } from 'esbuild'
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const getArg = (name, dflt) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt
}
const outDir = resolve(process.cwd(), getArg('--out', join(HERE, 'dist')))
const srcDir = join(HERE, 'src')
const entry = join(srcDir, 'app.js')
const clientPath = resolve(HERE, '..', 'dsh', 'plugins', 'sudoku-board', 'client.js')

for (const f of [entry, clientPath, join(HERE, 'index.html'), join(HERE, 'styles.css')]) {
  readFileSync(f) // fail early with a clear ENOENT
}
rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })
copyFileSync(join(HERE, 'index.html'), join(outDir, 'index.html'))
copyFileSync(join(HERE, 'styles.css'), join(outDir, 'styles.css'))
writeFileSync(join(outDir, '.nojekyll'), '')
const result = await build({
  entryPoints: [entry],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  minify: true,
  legalComments: 'none',
  outfile: join(outDir, 'app.js'),
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'info',
  metafile: true,
})
const bytes = (name) => {
  try { return readFileSync(join(outDir, name)).length } catch { return 0 }
}
// 构建时做一次轻量自检：client.js 里应包含 BoardCard / ModuleLoader，入口应已打进 bundle
const bundle = readFileSync(join(outDir, 'app.js'), 'utf8')
if (!bundle.includes('__ModuleLoader__') || !bundle.includes('sudoku-board')) {
  throw new Error('build self-check failed: client.js / module loader missing from bundle')
}
writeFileSync(join(outDir, '.build-info.json'), JSON.stringify({
  builtAt: new Date().toISOString(),
  node: process.version,
  files: { 'index.html': bytes('index.html'), 'app.js': bytes('app.js'), 'styles.css': bytes('styles.css') },
}, null, 2) + '\n')
console.log('web build:', outDir, '| app.js', Math.round(bytes('app.js') / 1024), 'KB | styles.css', Math.round(bytes('styles.css') / 1024), 'KB | index.html', bytes('index.html'), 'B')
