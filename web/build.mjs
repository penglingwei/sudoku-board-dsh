#!/usr/bin/env node
/**
 * 构建 sudoku-board 独立网页（GitHub Pages 用）。
 *
 *   cd web && npm install && npm run build      # 输出到 web/dist/
 *   node build.mjs --out /tmp/site               # 自定义输出目录
 *
 * 复用插件客户端 `dsh/plugins/sudoku-board/client.js`（含全部编辑器/标注/时间轴代码），
 * 只在本页加外层页面壳、30 道内置题与 sudoku.coach 题面导入。
 * 产物为静态文件：index.html + app.js + styles.css + site.webmanifest + icons/（app 图标）；无运行时网络依赖。
 */
import { build } from 'esbuild'
import { spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))

/**
 * Build version — used for update detection (2026-12-26):
 *   - CI: SB_BUILD_VERSION=${{ github.sha }} (see .github/workflows/deploy-web.yml) → first 12 chars;
 *   - local: `git rev-parse --short=12 HEAD` (+ `-dirty` when web/ or client.js has uncommitted edits);
 *   - fallback: timestamp.
 * The same version goes into index.html <meta name="sb-version">, app.js?v= / styles.css?v= query
 * strings and version.json (published to GitHub Pages) → old pages poll version.json and show the
 * 「新版本已就绪」 refresh notice; clicking refresh loads `?v=<new version>` + new assets.
 */
function computeBuildVersion() {
  const env = String(process.env.SB_BUILD_VERSION || '').trim()
  if (env) return env.slice(0, 12).replace(/[^A-Za-z0-9._-]/g, '') || 'dev'
  try {
    const sha = spawnSync('git', ['rev-parse', '--short=12', 'HEAD'], { cwd: HERE, encoding: 'utf8' })
    const base = (sha.status === 0 ? String(sha.stdout || '').trim() : '')
    if (base) {
      const st = spawnSync('git', ['status', '--porcelain', '--', 'web', 'dsh/plugins/sudoku-board/client.js'], { cwd: resolve(HERE, '..'), encoding: 'utf8' })
      const dirty = st.status === 0 && String(st.stdout || '').trim() !== ''
      return (base + (dirty ? '-dirty' : '')).slice(0, 32).replace(/[^A-Za-z0-9._-]/g, '')
    }
  } catch { /* fall through */ }
  return 'dev-' + Date.now().toString(36)
}
const BUILD_VERSION = computeBuildVersion()

const args = process.argv.slice(2)
const getArg = (name, dflt) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt
}
const outDir = resolve(process.cwd(), getArg('--out', join(HERE, 'dist')))
const srcDir = join(HERE, 'src')
const entry = join(srcDir, 'app.js')
const clientPath = resolve(HERE, '..', 'dsh', 'plugins', 'sudoku-board', 'client.js')

for (const f of [entry, clientPath, join(HERE, 'index.html'), join(HERE, 'styles.css'), join(HERE, 'changelog.html'), join(HERE, 'site.webmanifest'), join(HERE, 'icons', 'apple-touch-icon-180-v8.png'), join(HERE, 'icons', 'apple-touch-icon-167-v8.png'), join(HERE, 'icons', 'apple-touch-icon-152-v8.png'), join(HERE, 'icons', 'apple-touch-icon-120-v8.png'), join(HERE, 'icons', 'icon-192.png'), join(HERE, 'icons', 'icon-512.png'), join(HERE, 'icons', 'icon-maskable-512.png'), join(HERE, 'icons', 'favicon.svg'), join(HERE, 'icons', 'favicon-32.png'), join(HERE, 'icons', 'favicon-16.png')]) {
  readFileSync(f) // fail early with a clear ENOENT
}
rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })
// index.html: inject the build version into <meta sb-version> and cache-bust app.js / styles.css
// (new deploy → new ?v= URL → 「立即刷新」 always gets the new assets, not a cached app.js).
let indexHtml = readFileSync(join(HERE, 'index.html'), 'utf8')
indexHtml = indexHtml.replace('<meta name="sb-version" content="dev">', '<meta name="sb-version" content="' + BUILD_VERSION + '">')
indexHtml = indexHtml.replace('href="./styles.css"', 'href="./styles.css?v=' + BUILD_VERSION + '"')
indexHtml = indexHtml.replace('src="./app.js"', 'src="./app.js?v=' + BUILD_VERSION + '"')
if (!indexHtml.includes('<meta name="sb-version" content="' + BUILD_VERSION + '">') || !indexHtml.includes('./app.js?v=' + BUILD_VERSION) || !indexHtml.includes('./styles.css?v=' + BUILD_VERSION)) {
  throw new Error('build self-check failed: could not inject version ' + BUILD_VERSION + ' into index.html')
}
writeFileSync(join(outDir, 'index.html'), indexHtml)
copyFileSync(join(HERE, 'styles.css'), join(outDir, 'styles.css'))
// 更新日志 page (2026-12-28 晚 · 续十六): static, same-origin, linked from the top bar / hint / help modal
copyFileSync(join(HERE, 'changelog.html'), join(outDir, 'changelog.html'))
// version.json = the version currently published on GitHub Pages (polled by open pages).
writeFileSync(join(outDir, 'version.json'), JSON.stringify({ app: 'sudoku-board-web', version: BUILD_VERSION, builtAt: new Date().toISOString() }, null, 2) + '\n')
copyFileSync(join(HERE, 'site.webmanifest'), join(outDir, 'site.webmanifest'))
cpSync(join(HERE, 'icons'), join(outDir, 'icons'), { recursive: true })
// root-level fallbacks: iOS also probes /apple-touch-icon.png (and the 180x180 / precomposed
// names for older versions) when a <link> is missed/cached — ship the v6 art there too
for (const rootName of ['apple-touch-icon.png', 'apple-touch-icon-180x180.png', 'apple-touch-icon-precomposed.png']) {
  copyFileSync(join(HERE, 'icons', 'apple-touch-icon-180-v8.png'), join(outDir, rootName))
}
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
// icon / manifest self-check: the Add-to-Home-Screen assets must ship with every build
const distIndex = readFileSync(join(outDir, 'index.html'), 'utf8')
for (const need of ['./icons/apple-touch-icon-180-v8.png', './icons/apple-touch-icon-152-v8.png', './icons/favicon.svg?v=8', './site.webmanifest?v=8', './icons/apple-touch-icon-precomposed.png']) {
  if (!distIndex.includes(need)) throw new Error('build self-check failed: index.html missing ' + need)
}
for (const need of ['apple-touch-icon-180-v8.png', 'apple-touch-icon-167-v8.png', 'apple-touch-icon-152-v8.png', 'apple-touch-icon-120-v8.png', 'icon-192-v8.png', 'icon-512-v8.png', 'icon-maskable-512-v8.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'apple-touch-icon-180x180.png', 'apple-touch-icon-precomposed.png', 'favicon.svg', 'favicon-32.png', 'favicon-16.png']) {
  readFileSync(join(outDir, 'icons', need))
}
JSON.parse(readFileSync(join(outDir, 'site.webmanifest'), 'utf8'))
// version self-check: meta + version.json + cache-busted app.js/styles.css must all agree
const distVersion = JSON.parse(readFileSync(join(outDir, 'version.json'), 'utf8'))
if (!distVersion || distVersion.version !== BUILD_VERSION) throw new Error('build self-check failed: version.json mismatch')
if (!distIndex.includes('<meta name="sb-version" content="' + BUILD_VERSION + '">') || !distIndex.includes('./app.js?v=' + BUILD_VERSION) || !distIndex.includes('./styles.css?v=' + BUILD_VERSION)) throw new Error('build self-check failed: dist index version mismatch')

// ---- 测试开发页 /test/（2026-12-27 晚（续五））---------------------------------
// Subpage of the same static site: 地址链路 + 技巧工具模块（候选多选 → 三剑鱼 / XY-Wing / X链… → 删数/填数）。
// Bundles the pure technique engine (dsh/plugins/sudoku-board/lib/techniques.mjs) + built-in puzzle bank.
const devDir = join(HERE, 'dev')
const testOut = join(outDir, 'test')
mkdirSync(testOut, { recursive: true })
let devHtml = readFileSync(join(devDir, 'index.html'), 'utf8')
devHtml = devHtml.replace('<meta name="sb-version" content="dev">', '<meta name="sb-version" content="' + BUILD_VERSION + '">')
devHtml = devHtml.replace('href="./dev.css"', 'href="./dev.css?v=' + BUILD_VERSION + '"')
devHtml = devHtml.replace('src="./dev.js?v=dev"', 'src="./dev.js?v=' + BUILD_VERSION + '"')
if (!devHtml.includes('<meta name="sb-version" content="' + BUILD_VERSION + '">') || !devHtml.includes('./dev.js?v=' + BUILD_VERSION) || !devHtml.includes('./dev.css?v=' + BUILD_VERSION)) {
  throw new Error('build self-check failed: could not inject version ' + BUILD_VERSION + ' into dev/index.html')
}
writeFileSync(join(testOut, 'index.html'), devHtml)
copyFileSync(join(devDir, 'dev.css'), join(testOut, 'dev.css'))
await build({
  entryPoints: [join(devDir, 'dev.js')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  minify: true,
  legalComments: 'none',
  outfile: join(testOut, 'dev.js'),
  logLevel: 'silent',
})
const devBundle = readFileSync(join(testOut, 'dev.js'), 'utf8')
for (const need of ['data-dev-board', 'data-dev-tech', 'data-dev-tech-kind', 'data-dev-result-matched', 'single-chain', 'swordfish', 'y-wing', 'x-chain']) {
  if (!devBundle.includes(need)) throw new Error('build self-check failed: test/dev.js missing ' + need)
}
// GitHub Pages 404 fallback: /test/<地址...> deep links → /test/?addresses=<地址...>
copyFileSync(join(HERE, '404.html'), join(outDir, '404.html'))
writeFileSync(join(outDir, '.build-info.json'), JSON.stringify({
  version: BUILD_VERSION,
  builtAt: new Date().toISOString(),
  node: process.version,
  files: { 'index.html': bytes('index.html'), 'app.js': bytes('app.js'), 'styles.css': bytes('styles.css'), 'test/index.html': bytes('test/index.html'), 'test/dev.js': bytes('test/dev.js'), 'test/dev.css': bytes('test/dev.css'), '404.html': bytes('404.html'), 'site.webmanifest': bytes('site.webmanifest'), 'apple-touch-icon-180-v8.png': bytes('icons/apple-touch-icon-180-v8.png'), 'apple-touch-icon.png': bytes('apple-touch-icon.png') },
}, null, 2) + '\n')
console.log('web build:', outDir, '| version', BUILD_VERSION, '| app.js', Math.round(bytes('app.js') / 1024), 'KB | styles.css', Math.round(bytes('styles.css') / 1024), 'KB | index.html', bytes('index.html'), 'B | test/dev.js', Math.round(bytes('test/dev.js') / 1024), 'KB | 404.html', bytes('404.html'), 'B')
