// 续三十八（12:08 用户：「求解器的提示请用图片表示，九宫格加上标注」）— hint-image.js 纯函数测试。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { buildHintFigure } from '../src/hint-image.js'
import { nextStepHint } from '../src/next-hint.js'

const load = (name) => JSON.parse(fs.readFileSync(new URL('./fixtures/' + name, import.meta.url), 'utf8'))
const wwing = load('r22-nx55-ring.json')
const xy = load('r24-nx56-net-both.json')
const hintOf = (j) => nextStepHint({ values: j.values, candidates: j.candidates || {}, givens: null })

// 1) W-Wing 提示：九宫格图 + 蓝框模式格 + 红框/红线待删候选 + 图例 + 标题
{
  const hint = hintOf(wwing)
  assert.equal(hint.kind, 'hint')
  assert.ok(hint.eliminations.length >= 1)
  const fig = buildHintFigure({ values: wwing.values, candidates: wwing.candidates || {}, hint })
  assert.ok(fig.svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'), 'svg root')
  assert.ok(fig.dataUrl.startsWith('data:image/svg+xml;charset=utf-8,'), 'data URL image')
  assert.equal(fig.dataUrl, 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(fig.svg))
  assert.ok(fig.alt.includes('九宫格标注') && fig.alt.includes(hint.techniqueZh), 'alt names technique + annotations')
  assert.ok(fig.svg.includes('data-hint-title="下一步：' + hint.techniqueZh), 'title shows 下一步 + technique')
  for (const c of hint.patternCells) assert.ok(fig.svg.includes('data-hint-pattern="' + c + '"'), 'pattern cell frame ' + c)
  for (const e of hint.eliminations) {
    const k = e.cell + ':' + e.digit
    assert.ok(fig.svg.includes('data-hint-elim="' + k + '"'), 'elim candidate red ' + k)
    assert.ok(fig.svg.includes('data-hint-elim-strike="' + k + '"'), 'elim strike ' + k)
    assert.ok(fig.svg.includes('data-hint-elim-box="' + e.cell + '"'), 'elim cell red frame ' + e.cell)
    assert.ok(fig.svg.includes('data-hint-elim-ring="' + k + '"'), 'elim ring ' + k)
  }
  assert.deepEqual(fig.annotations.eliminations, hint.eliminations.map((e) => e.cell + ':' + e.digit))
  assert.ok(fig.svg.includes('红框/红线') && fig.svg.includes('绿框'), 'legend explains colors')
  assert.ok(/data-hint-value="r[1-9]c[1-9]=[1-9]"/.test(fig.svg), 'filled digits drawn')
  // 9 rows + 9 cols grid lines (thick/thin) and 81 cell positions
  assert.ok((fig.svg.match(/<line /g) || []).length >= 18, 'grid lines')
}

// 2) XY 链提示：链类带 links → 图里画强链实线 + 弱链虚线 + 端点圆点
{
  const hint = hintOf(xy)
  assert.equal(hint.kind, 'hint')
  assert.equal(hint.techniqueId, 'xy-chain')
  assert.ok(hint.links.length >= 3, 'hint carries chain links: ' + hint.links.length)
  const fig = buildHintFigure({ values: xy.values, candidates: xy.candidates || {}, hint })
  assert.equal(fig.annotations.links, hint.links.length)
  // XY 链的格间连接是弱链（同格双候选的强链不适合画格心连线）；图里弱链虚线画在格心之间
  assert.ok(hint.links.every((l) => l.kind === 'weak'))
  assert.ok(fig.svg.includes('data-hint-link="weak"'), 'weak links drawn')
  assert.ok(fig.svg.includes('stroke-dasharray="5 4"'), 'weak link dashed')
  assert.ok(fig.svg.includes('<circle '), 'endpoint dots')
  assert.ok(fig.svg.includes('弱链'), 'link legend')
  // 强链（实线蓝）+ 弱链（虚线橙）混合：X链/摩天楼/双线风筝/起重机等
  const mixed = buildHintFigure({
    values: {}, hint: {
      kind: 'hint', techniqueZh: 'X链',
      patternCells: ['r1c1', 'r1c2', 'r2c2', 'r2c3'],
      links: [{ kind: 'strong', from: 'r1c1', to: 'r1c2' }, { kind: 'weak', from: 'r1c2', to: 'r2c2' }, { kind: 'strong', from: 'r2c2', to: 'r2c3' }],
      eliminations: [{ cell: 'r3c3', digit: 5 }],
    },
  })
  assert.equal(mixed.annotations.links, 3)
  assert.ok(mixed.svg.includes('data-hint-link="strong"') && mixed.svg.includes('data-hint-link="weak"'), 'strong + weak links drawn')
  assert.ok(mixed.svg.includes('强链') && mixed.svg.includes('弱链'), 'both link legend entries')
}

// 3) 裸单/唯一余数提示：绿框 + 绿字待填格
{
  const grid = '530070000600195000098000060800060003400803001700020006060000280000419005000080079'
  const values = {}
  for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) { const ch = grid[r * 9 + c]; if (ch !== '0') values['r' + (r + 1) + 'c' + (c + 1)] = Number(ch) }
  const hint = nextStepHint({ values, candidates: {}, givens: values })
  assert.equal(hint.kind, 'hint')
  assert.ok(hint.placements.length >= 1, 'placement hint')
  const fig = buildHintFigure({ values, candidates: {}, givens: values, hint })
  for (const p of hint.placements) {
    assert.ok(fig.svg.includes('data-hint-place="' + p.cell + '=' + p.digit + '"'), 'green placement digit ' + p.cell + '=' + p.digit)
    assert.ok(fig.svg.includes('data-hint-place-box="' + p.cell + '"'), 'green frame ' + p.cell)
  }
  assert.ok(fig.svg.includes('可填格') && fig.svg.includes('绿框'), 'placement legend')
  assert.ok(fig.svg.includes('data-hint-given="true"'), 'givens marked bold')
}

// 4) 唯一解回退提示：只有 placement 也能画（绿框绿字 + 回退标题）
{
  const hint = { kind: 'fallback', placement: { cell: 'r1c1', digit: 5 }, text: 'fallback' }
  const fig = buildHintFigure({ values: {}, hint })
  assert.ok(fig.svg.includes('data-hint-title="下一步提示（唯一解回退）"'))
  assert.ok(fig.svg.includes('data-hint-place="r1c1=5"'))
  assert.ok(fig.svg.includes('data-hint-place-box="r1c1"'))
}

// 5) 试填错误提示：红框红字格（wrongCells）
{
  const hint = { kind: 'wrong', wrongCells: [{ cell: 'r2c2', value: 3 }], text: 'wrong' }
  const fig = buildHintFigure({ values: { r2c2: 3 }, hint })
  assert.ok(fig.svg.includes('data-hint-wrong="r2c2"'), 'wrong cell red frame')
  assert.ok(fig.svg.includes('data-hint-title="试填有误：先撤销红框格"'))
  assert.ok(fig.svg.includes('fill="#dc2626"'), 'wrong digit red')
  assert.ok(fig.svg.includes('试填有误') && fig.annotations.wrongCells.join(',') === 'r2c2')
}

// 6) 深色模式独立配色（深底浅字）；标题/技巧名 XML 转义
{
  const hint = { kind: 'hint', techniqueZh: 'A<B>&"C"', eliminations: [{ cell: 'r1c1', digit: 1 }], patternCells: ['r1c1'] }
  const fig = buildHintFigure({ values: {}, hint, dark: true })
  assert.ok(fig.svg.includes('fill="#111827"'), 'dark background')
  assert.ok(fig.svg.includes('fill="#f1f5f9"') || fig.svg.includes('fill="#e5e7eb"') || fig.svg.includes('fill="#f8fafc"'), 'dark ink')
  assert.ok(!fig.svg.includes('<B>'), 'raw angle brackets escaped')
  assert.ok(fig.svg.includes('A&lt;B&gt;&amp;&quot;C&quot;'), 'escaped technique name')
}

// 7) 完成/空提示：仍输出合法九宫格图，无标注图例
{
  const fig = buildHintFigure({ values: {}, hint: { kind: 'done' } })
  assert.ok(fig.svg.startsWith('<svg ') && fig.svg.endsWith('</svg>'))
  assert.ok(fig.svg.includes('data-hint-title="已完成"'))
  assert.ok(!fig.svg.includes('data-hint-pattern=') && !fig.svg.includes('data-hint-elim=') && !fig.svg.includes('data-hint-place='))
  assert.equal(fig.annotations.links, 0)
}

console.log('web hint-image: next-hint 提示 → 9×9 SVG 图（W-Wing 红框/红线、XY链强/弱链、唯一余数绿框、回退、试填错误、深色、转义、完成）')
