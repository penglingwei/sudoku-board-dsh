#!/usr/bin/env node
/**
 * 标注视觉规范静态 lint（Annotation Visual Spec — static lints）
 *
 * 对应 docs/annotation-visual-spec.md 的可测不变量（v0.2，2026-12-27）：
 *   CON-01 着色底上的候选字对比 ≥4.5（浅/深）
 *   CON-02 双值白框：浅色边框 ≥3.0（不再隐身）、深色填充非纯白（不刺眼）
 *   CON-03 深色 ALS X/Y 徽标：深墨压琥珀 ≥4.5（不再白字 1.67）
 *   CON-04 弱链浅色 ≥4.5 且强/弱链色弱可辨（ΔE≥20）
 *   CVD-01 双色 4 组预设：A 深底白字 / B 浅底深字、对比 ≥4.5、A/B 亮度与色差可辨
 *   OCC-01 候选方框留白：间隙 ≥3 单位、9 框覆盖 ≤72%、最小盒 ≥12
 *
 * 静态读 `dsh/plugins/sudoku-board/client.js` 的 token/公式并做 WCAG/CVD 计算；
 * 不启动浏览器（浏览器几何/遮挡/移动端 lint 见 spec §10 的 P1 计划）。
 * 运行：node web/test/annotation-spec.test.mjs（或 npm run lint:annotations；已并入 npm test）
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const SRC = readFileSync(resolve(HERE, '../../dsh/plugins/sudoku-board/client.js'), 'utf8')
let pass = 0
const fails = []
function check(name, cond, detail = '') {
  if (cond) { pass += 1; console.log('  ✓ ' + name + (detail ? ' — ' + detail : '')) }
  else { fails.push(name + (detail ? ' — ' + detail : '')); console.log('  ✗ ' + name + (detail ? ' — ' + detail : '')) }
}

/* ---- WCAG contrast + CVD helpers ---- */
const hex = (h) => { const s = String(h).replace('#', ''); return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)) }
const lin = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
const lum = (rgb) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2])
const contrast = (a, b) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05) }
const blend = (fg, bg, a) => fg.map((v, i) => Math.round(v * a + bg[i] * (1 - a)))
const rgb2lab = (rgb) => {
  const [r, g, b] = rgb.map((v) => v / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047, y = r * 0.2126 + g * 0.7152 + b * 0.0722, z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))]
}
const deltaE = (a, b) => { const A = rgb2lab(a), B = rgb2lab(b); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) }
const extractMap = (name) => {
  const m = SRC.match(new RegExp('const ' + name + ' = \\{([\\s\\S]*?)\\n\\s*\\}'))
  if (!m) throw new Error('cannot find const ' + name)
  const out = {}
  for (const mm of m[1].matchAll(/(\w+):\s*'(#[0-9a-fA-F]{6})'/g)) out[mm[1]] = mm[2]
  return out
}

const SOFT = extractMap('SOFT')
const SOFT_DARK = extractMap('SOFT_DARK')
const WHITE = hex('#ffffff'), DARK_BOARD = hex('#121922')
const LIGHT_PRIMARY_INK = '#16202c', LIGHT_MUTED_CAND = '#445063'
const DARK_PRIMARY_INK = '#f1f5fa', DARK_MUTED_CAND = '#c2ccda'

console.log('标注视觉规范静态 lint（docs/annotation-visual-spec.md v0.2）')

/* ---- CON-01: candidate ink on filled cells ---- */
{
  const lightMin = Math.min(...Object.values(SOFT).map((c) => contrast(hex(LIGHT_PRIMARY_INK), hex(c))))
  const darkMin = Math.min(...Object.values(SOFT_DARK).map((c) => contrast(hex(DARK_PRIMARY_INK), hex(c))))
  const oldLightMin = Math.min(...Object.values(SOFT).map((c) => contrast(hex(LIGHT_MUTED_CAND), hex(c))))
  const oldDarkMin = Math.min(...Object.values(SOFT_DARK).map((c) => contrast(hex(DARK_MUTED_CAND), hex(c))))
  check('CON-01 着色底候选字：源码对填色格用主字色（candidate = digit ink）', /if \(model\.fills\[i\] !== null\) cellInks\[i\] = Object\.assign\(\{\}, cellInks\[i\], \{ candidate: cellInks\[i\]\.digit \}\)/.test(SRC), 'client.js baseInfo')
  check('CON-01 浅色主字色压 9 个 SOFT 填色全部 ≥4.5', lightMin >= 4.5, `min ${lightMin.toFixed(2)}:1（旧灰字 ${oldLightMin.toFixed(2)}:1 <4.5）`)
  check('CON-01 深色主字色压 9 个 SOFT_DARK 填色全部 ≥4.5', darkMin >= 4.5, `min ${darkMin.toFixed(2)}:1（旧灰字 ${oldDarkMin.toFixed(2)}:1 <4.5）`)
  check('CON-01 反例：旧灰字确实会被这条 lint 咬住（浅/深都 <4.5）', oldLightMin < 4.5 && oldDarkMin < 4.5, `old light ${oldLightMin.toFixed(2)} / old dark ${oldDarkMin.toFixed(2)}`)
}

/* ---- CON-02: white (双值) box: visible border in light, non-glare fill in dark ---- */
{
  const borderLight = blend(hex('#16202c'), WHITE, 0.56)
  const borderOld = blend(hex('#16202c'), WHITE, 0.42)
  const darkFill = hex('#e9eef5')
  const darkFillContrast = contrast(darkFill, DARK_BOARD)
  const pureWhiteContrast = contrast(WHITE, DARK_BOARD)
  check('CON-02 双值白框浅色边框 alpha .56（源码）', /whiteColor \? \(dark \? 'rgba\(15,21,29,\.46\)' : 'rgba\(22,34,54,\.56\)'\)/.test(SRC), '')
  check('CON-02 浅色白框边框对白底 ≥3.0（可见）', contrast(borderLight, WHITE) >= 3.0, `${contrast(borderLight, WHITE).toFixed(2)}:1（旧 .42 = ${contrast(borderOld, WHITE).toFixed(2)}:1 不可见）`)
  check('CON-02 深色白框填充 = #e9eef5（非纯白）且对深底 12–16:1（不刺眼但清晰）', /whiteColor \? \(dark \? '#e9eef5' : '#ffffff'\)/.test(SRC) && darkFillContrast >= 12 && darkFillContrast <= 16, `${darkFillContrast.toFixed(2)}:1（旧纯白 ${pureWhiteContrast.toFixed(2)}:1 >16 刺眼）`)
  check('CON-02 白框描边加粗到 1.3（非高亮态）', /strokeWidth: hlMatch \? 1\.8 : \(v\.whiteColor \? 1\.3 : 1\.1\)/.test(SRC), '')
}

/* ---- CON-03: dark ALS X/Y badge ink ---- */
{
  const darkInkOnAmber = contrast(hex('#16202c'), hex('#fbbf24'))
  const whiteOnAmber = contrast(hex('#ffffff'), hex('#fbbf24'))
  const lightWhiteOnAmber = contrast(hex('#ffffff'), hex('#b45309'))
  check('CON-03 深色 X/Y 徽标用深墨 #16202c（源码）', /'data-sb-als-rc-tag-text'[\s\S]{0,220}fill: dark \? '#16202c' : '#ffffff'/.test(SRC), '')
  check('CON-03 深墨压琥珀 ≥4.5', darkInkOnAmber >= 4.5, `${darkInkOnAmber.toFixed(2)}:1（旧白字 ${whiteOnAmber.toFixed(2)}:1 <3）`)
  check('CON-03 反例：旧白字确实会被 lint 咬住（<3:1）', whiteOnAmber < 3, `${whiteOnAmber.toFixed(2)}:1`)
  check('CON-03 浅色保持白字压深琥珀 ≥4.5', lightWhiteOnAmber >= 4.5, `${lightWhiteOnAmber.toFixed(2)}:1`)
}

/* ---- CON-04: weak/strong link colours + CVD ---- */
{
  const weak = (SRC.match(/linkWeak: '(#[0-9a-fA-F]{6})'/) || [])[1]
  const strong = (SRC.match(/accent: '(#[0-9a-fA-F]{6})'/) || [])[1]
  const darkBlock = SRC.match(/const DARK_THEME = \{([\s\S]*?)\n\s*\}/)
  const darkWeakHex = darkBlock ? (darkBlock[1].match(/linkWeak: '(#[0-9a-fA-F]{6})'/) || [])[1] : null
  const darkAccentHex = darkBlock ? (darkBlock[1].match(/accent: '(#[0-9a-fA-F]{6})'/) || [])[1] : null
  check('CON-04 浅色弱链 = #a85a0f', weak === '#a85a0f', String(weak))
  check('CON-04 浅色弱链对白底 ≥4.5', contrast(hex(weak), WHITE) >= 4.5, `${contrast(hex(weak), WHITE).toFixed(2)}:1（旧 #c7771b = 3.45:1）`)
  check('CON-04 强/弱链色弱可辨（ΔE ≥20，非仅色相）', deltaE(hex(strong), hex(weak)) >= 20, `ΔE ${deltaE(hex(strong), hex(weak)).toFixed(1)}（#0b4fbd vs ${weak}）`)
  check('CON-04 深色弱链对深底 ≥4.5', darkWeakHex && contrast(hex(darkWeakHex), DARK_BOARD) >= 4.5, `${darkWeakHex} → ${darkWeakHex ? contrast(hex(darkWeakHex), DARK_BOARD).toFixed(2) : '?'} :1`)
  check('CON-04 深色强/弱链色弱可辨（ΔE ≥20）', darkAccentHex && darkWeakHex && deltaE(hex(darkAccentHex), hex(darkWeakHex)) >= 20, `${darkAccentHex} vs ${darkWeakHex} → ΔE ${darkAccentHex && darkWeakHex ? deltaE(hex(darkAccentHex), hex(darkWeakHex)).toFixed(1) : '?'}`)
}

/* ---- CVD-01: 双色 4 组预设（A 深底白字 / B 浅底深字；A 比 B 深；对比 ≥4.5；A/B 色差 ΔE ≥20） ---- */
{
  const m = SRC.match(/const TWO_COLOR_PRESETS = \[([\s\S]*?)\n\s*\]/)
  const rows = m ? [...m[1].matchAll(/id: '([^']+)'[^\n]*?aHex: '([^']+)'[^\n]*?bHex: '([^']+)'[^\n]*?aInk: '([^']+)'[^\n]*?bInk: '([^']+)'/g)] : []
  check('CVD-01 解析到 4 组双色预设', rows.length === 4, rows.map((r) => r[1]).join(','))
  for (const [, id, a, b, ai, bi] of rows) {
    const ca = contrast(hex(ai), hex(a)), cb = contrast(hex(bi), hex(b))
    const dE = deltaE(hex(a), hex(b))
    const aDarker = lum(hex(a)) < lum(hex(b))
    const pairContrast = contrast(hex(a), hex(b))
    check(`CVD-01 ${id}: A 深底白字 ≥4.5 / B 浅底深字 ≥4.5`, ca >= 4.5 && cb >= 4.5, `A ${ca.toFixed(2)}:1 · B ${cb.toFixed(2)}:1`)
    check(`CVD-01 ${id}: A 比 B 深 + A/B 色差 ΔE ≥20 + A↔B 对比 ≥4.5`, aDarker && dE >= 20 && pairContrast >= 4.5, `L ${lum(hex(a)).toFixed(2)}<${lum(hex(b)).toFixed(2)} · ΔE ${dE.toFixed(1)} · ${pairContrast.toFixed(2)}:1`)
  }
}

/* ---- OCC-01: 候选方框留白（gap ≥3 单位、9 框覆盖 ≤72%、最小盒 ≥12） ---- */
{
  const formulas = (SRC.match(/Math\.max\(12, Math\.min\((?:entry\.)?slotW - 3\.2, 22\)\)/g) || []).length
  const oldFormulas = (SRC.match(/Math\.min\((?:entry\.)?slotW - 1\.5, 22\)/g) || []).length
  const slotW = 62 / 3
  const box = Math.max(12, Math.min(slotW - 3.2, 22))
  const gap = slotW - box
  const coverage = (9 * box * box) / (62 * 62)
  const oldBox = Math.max(13, Math.min(slotW - 1.5, 22))
  const oldCoverage = (9 * oldBox * oldBox) / (62 * 62)
  check('OCC-01 候选盒尺寸公式 3 处统一为 max(12, min(slotW−3.2, 22))（盒/遮罩/链避让）', formulas === 3 && oldFormulas === 0, `new×${formulas} old×${oldFormulas}`)
  check('OCC-01 槽 20.67 下：间隙 ≥3 单位、盒 ≥12、9 框覆盖 ≤72%', gap >= 3 && box >= 12 && coverage <= 0.72, `box ${box.toFixed(2)} · gap ${gap.toFixed(2)} · 覆盖 ${(coverage * 100).toFixed(1)}%（旧 gap 1.5 / 覆盖 ${(oldCoverage * 100).toFixed(1)}%）`)
  check('OCC-01 反例：旧公式确实会红（gap <3 且覆盖 >72%）', slotW - oldBox < 3 && oldCoverage > 0.72, `旧 gap ${(slotW - oldBox).toFixed(2)} / 覆盖 ${(oldCoverage * 100).toFixed(1)}%`)
}

console.log(fails.length ? `\nFAIL: ${pass} passed, ${fails.length} failed` : `\nPASS: ${pass} checks (annotation visual spec static lints)`)
if (fails.length) { for (const f of fails) console.log('  ✗ ' + f); process.exit(1) }
