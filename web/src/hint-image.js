// 续三十八（2026-12-30 12:08 用户：「求解器的提示请用图片表示，九宫格加上标注」）：
// 把 nextStepHint() 的下一步提示画成一张独立的 9×9 九宫格图（SVG → data URL <img>）：
//   · 已填数字照抄（给定加粗；试填错误格红框红字）
//   · 技巧涉及格：蓝框 + 淡蓝底；待删候选：红框 + 红色删除线（该格候选表里被删的数字红字划线）；可填格：绿框 + 绿字
//   · 链类（X链/XY链/摩天楼/双线风筝/起重机/环）：按强链实线蓝 / 弱链虚线橙把链画在格心之间
//   · 底部图例 + 标题（技巧名）；深色/浅色两套配色；纯函数无 DOM 依赖，方便单测/复用。
// 只读、不修改盘面；不含完整答案。
const CELLS = []
for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) CELLS.push('r' + r + 'c' + c)
const ALL_DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9]

const esc = (s) => String(s === undefined || s === null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const cellOK = (c) => /^r[1-9]c[1-9]$/.test(String(c || ''))
const cellPos = (c) => { const m = /^r([1-9])c([1-9])$/.exec(String(c)); return m ? { r: Number(m[1]) - 1, c: Number(m[2]) - 1 } : null }
const digitOf = (v) => { const d = Number(v && typeof v === 'object' ? (v.digit !== undefined ? v.digit : v.value) : v); return Number.isInteger(d) && d >= 1 && d <= 9 ? d : 0 }

/** Candidate digits for one cell: provided marks first, else legal candidates from placed values minus eliminations? we keep current set + eliminated digits. */
function candidateDigitsFor(cell, values, candidates) {
  const given = Array.isArray(candidates && candidates[cell]) && candidates[cell].length ? candidates[cell].map(Number).filter((d) => d >= 1 && d <= 9) : []
  if (given.length) return [...new Set(given)].sort((a, b) => a - b)
  const used = new Set()
  const p = cellPos(cell); if (!p) return []
  for (const other of CELLS) {
    const q = cellPos(other); if (!q) continue
    if (other === cell) continue
    if (q.r !== p.r && q.c !== p.c && (Math.floor(q.r / 3) !== Math.floor(p.r / 3) || Math.floor(q.c / 3) !== Math.floor(p.c / 3))) continue
    const d = digitOf(values && values[other]); if (d) used.add(d)
  }
  return ALL_DIGITS.filter((d) => !used.has(d))
}

/** Normalise one hint link endpoint → list of cells. */
function linkCells(ep) {
  if (!ep) return []
  if (typeof ep === 'string') {
    if (/^r[1-9]c[1-9](,r[1-9]c[1-9])+$/.test(ep)) return ep.split(',').filter(cellOK)
    if (/^r[1-9]c[1-9]:[1-9]$/.test(ep)) return [ep.split(':')[0]]
    if (cellOK(ep)) return [ep]
    return []
  }
  if (Array.isArray(ep.cells)) return ep.cells.map(String).filter(cellOK)
  if (cellOK(ep.cell)) return [String(ep.cell)]
  return []
}

/**
 * Build the hint diagram.
 * @param {{values?:object,candidates?:object,givens?:object,hint?:object,dark?:boolean,cell?:number}} input
 * @returns {{svg:string,dataUrl:string,alt:string,width:number,height:number,annotations:{patternCells:string[],eliminations:string[],placements:string[],links:number,wrongCells:string[]}}}
 */
export function buildHintFigure(input = {}) {
  const values = input.values && typeof input.values === 'object' ? input.values : {}
  const candidates = input.candidates && typeof input.candidates === 'object' ? input.candidates : {}
  const givens = input.givens && typeof input.givens === 'object' ? input.givens : {}
  const hint = input.hint && typeof input.hint === 'object' ? input.hint : {}
  const dark = input.dark === true
  const CS = Math.max(30, Math.min(56, Number(input.cell) || 44))
  const pad = 14
  const titleH = 34
  const legendH = 40
  const grid = CS * 9
  const width = grid + pad * 2
  const height = titleH + grid + pad * 2 + legendH
  const x0 = pad
  const y0 = titleH + pad

  const kind = String(hint.kind || '')
  const placements = (Array.isArray(hint.placements) ? hint.placements : (hint.placement ? [hint.placement] : [])).map((p) => ({ cell: String(p.cell || ''), digit: Number(p.digit) })).filter((p) => cellOK(p.cell) && p.digit >= 1 && p.digit <= 9)
  const eliminations = (Array.isArray(hint.eliminations) ? hint.eliminations : []).map((e) => ({ cell: String(e.cell || ''), digit: Number(e.digit) })).filter((e) => cellOK(e.cell) && e.digit >= 1 && e.digit <= 9)
  const wrongCells = (Array.isArray(hint.wrongCells) ? hint.wrongCells : []).map((w) => ({ cell: String(w.cell || ''), value: digitOf(w.value) })).filter((w) => cellOK(w.cell))
  const patternCells = []
  if (Array.isArray(hint.patternCells)) for (const c of hint.patternCells) if (cellOK(c) && patternCells.indexOf(c) < 0) patternCells.push(String(c))
  const linksRaw = Array.isArray(hint.links) ? hint.links : []
  const links = []
  for (const lk of linksRaw) {
    if (!lk || typeof lk !== 'object') continue
    const a = linkCells(lk.from); const b = linkCells(lk.to)
    if (!a.length || !b.length) continue
    links.push({ kind: lk.kind === 'strong' ? 'strong' : 'weak', from: a, to: b })
  }
  // Patterns also include link cells so they get a light frame; elimination/placement cells handled separately.
  const placeMap = new Map(placements.map((p) => [p.cell, p.digit]))
  const wrongMap = new Map(wrongCells.map((w) => [w.cell, w.value]))
  const elimMap = new Map()
  for (const e of eliminations) { if (!elimMap.has(e.cell)) elimMap.set(e.cell, new Set()); elimMap.get(e.cell).add(e.digit) }
  const linkCellsAll = new Set()
  for (const lk of links) for (const c of lk.from.concat(lk.to)) linkCellsAll.add(c)
  const patSet = new Set(patternCells.concat([...linkCellsAll]))
  const annotCells = new Set(patternCells.concat(placements.map((p) => p.cell), eliminations.map((e) => e.cell), wrongCells.map((w) => w.cell), [...linkCellsAll]))

  // palette
  const P = dark
    ? { bg: '#111827', grid: '#94a3b8', ink: '#e5e7eb', given: '#f8fafc', muted: '#94a3b8', cand: '#94a3b8', pat: '#60a5fa', patFill: 'rgba(96,165,250,.16)', elim: '#f87171', elimFill: 'rgba(248,113,113,.16)', place: '#86efac', placeFill: 'rgba(134,239,172,.18)', wrong: '#fca5a5', wrongFill: 'rgba(248,113,113,.18)', strong: '#60a5fa', weak: '#fbbf24', title: '#f1f5f9', legend: '#cbd5e1' }
    : { bg: '#ffffff', grid: '#334155', ink: '#1b2230', given: '#0f172a', muted: '#64748b', cand: '#64748b', pat: '#2563eb', patFill: 'rgba(37,99,235,.12)', elim: '#dc2626', elimFill: 'rgba(220,38,38,.12)', place: '#15803d', placeFill: 'rgba(21,128,61,.13)', wrong: '#dc2626', wrongFill: 'rgba(220,38,38,.14)', strong: '#1d4ed8', weak: '#d97706', title: '#0f172a', legend: '#334155' }

  const out = []
  out.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + ' ' + height + '" font-family="-apple-system,BlinkMacSystemFont,PingFang SC,Hiragino Sans GB,Microsoft YaHei,Helvetica Neue,Arial,sans-serif" role="img" aria-label="' + esc(figureAlt(techniqueName(hint), kind)) + '">')
  out.push('<rect x="0" y="0" width="' + width + '" height="' + height + '" rx="12" fill="' + P.bg + '"/>')
  // title
  const title = kind === 'hint' ? '下一步：' + techniqueName(hint) : kind === 'fallback' ? '下一步提示（唯一解回退）' : kind === 'wrong' ? '试填有误：先撤销红框格' : kind === 'done' ? '已完成' : '提示'
  out.push('<text x="' + pad + '" y="23" font-size="15" font-weight="800" fill="' + P.title + '" data-hint-title="' + esc(title) + '">' + esc(title) + '</text>')
  out.push('<rect x="' + x0 + '" y="' + y0 + '" width="' + grid + '" height="' + grid + '" fill="' + P.bg + '"/>')
  // cell backgrounds / frames
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      const cell = 'r' + (r + 1) + 'c' + (c + 1)
      const cx = x0 + c * CS; const cy = y0 + r * CS
      const isPat = patSet.has(cell), isPlace = placeMap.has(cell), isElim = elimMap.has(cell), isWrong = wrongMap.has(cell)
      let fill = 'none'
      if (isWrong) fill = P.wrongFill
      else if (isPlace && !values[cell]) fill = P.placeFill
      else if (isElim) fill = P.elimFill
      else if (isPat) fill = P.patFill
      if (fill !== 'none') out.push('<rect x="' + (cx + 1) + '" y="' + (cy + 1) + '" width="' + (CS - 2) + '" height="' + (CS - 2) + '" rx="5" fill="' + fill + '" data-hint-cell-bg="' + cell + '"/>')
      if (isPat) out.push('<rect x="' + (cx + 2.2) + '" y="' + (cy + 2.2) + '" width="' + (CS - 4.4) + '" height="' + (CS - 4.4) + '" rx="6" fill="none" stroke="' + P.pat + '" stroke-width="2.3" data-hint-pattern="' + cell + '"/>')
      if (isPlace) out.push('<rect x="' + (cx + 2.2) + '" y="' + (cy + 2.2) + '" width="' + (CS - 4.4) + '" height="' + (CS - 4.4) + '" rx="6" fill="none" stroke="' + P.place + '" stroke-width="2.6" data-hint-place-box="' + cell + '"/>')
      if (isElim) out.push('<rect x="' + (cx + 2.2) + '" y="' + (cy + 2.2) + '" width="' + (CS - 4.4) + '" height="' + (CS - 4.4) + '" rx="6" fill="none" stroke="' + P.elim + '" stroke-width="2.3" data-hint-elim-box="' + cell + '"/>')
      if (isWrong) out.push('<rect x="' + (cx + 2.2) + '" y="' + (cy + 2.2) + '" width="' + (CS - 4.4) + '" height="' + (CS - 4.4) + '" rx="6" fill="none" stroke="' + P.wrong + '" stroke-width="2.6" data-hint-wrong="' + cell + '"/>')
    }
  }
  // link lines (under digits): cell-center to cell-center; strong = solid blue, weak = dashed orange
  const centerOf = (cells) => {
    let sx = 0; let sy = 0; let n = 0
    for (const c of cells) { const p = cellPos(c); if (!p) continue; sx += x0 + p.c * CS + CS / 2; sy += y0 + p.r * CS + CS / 2; n += 1 }
    return n ? { x: sx / n, y: sy / n } : null
  }
  for (const lk of links) {
    const a = centerOf(lk.from); const b = centerOf(lk.to)
    if (!a || !b) continue
    const strong = lk.kind === 'strong'
    out.push('<line x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) + '" stroke="' + (strong ? P.strong : P.weak) + '" stroke-width="' + (strong ? 3 : 2.2) + '" stroke-linecap="round"' + (strong ? '' : ' stroke-dasharray="5 4"') + ' opacity="0.9" data-hint-link="' + esc(lk.kind) + '"/>')
    out.push('<circle cx="' + a.x.toFixed(1) + '" cy="' + a.y.toFixed(1) + '" r="3.4" fill="' + (strong ? P.strong : P.weak) + '"/>')
    out.push('<circle cx="' + b.x.toFixed(1) + '" cy="' + b.y.toFixed(1) + '" r="3.4" fill="' + (strong ? P.strong : P.weak) + '"/>')
  }
  // grid lines
  for (let i = 0; i <= 9; i += 1) {
    const thick = i % 3 === 0
    out.push('<line x1="' + (x0 + i * CS) + '" y1="' + y0 + '" x2="' + (x0 + i * CS) + '" y2="' + (y0 + grid) + '" stroke="' + P.grid + '" stroke-width="' + (thick ? 2.1 : 0.8) + '" opacity="' + (thick ? 0.95 : 0.55) + '"/>')
    out.push('<line x1="' + x0 + '" y1="' + (y0 + i * CS) + '" x2="' + (x0 + grid) + '" y2="' + (y0 + i * CS) + '" stroke="' + P.grid + '" stroke-width="' + (thick ? 2.1 : 0.8) + '" opacity="' + (thick ? 0.95 : 0.55) + '"/>')
  }
  // digits & candidate marks
  const candFont = Math.max(9, Math.round(CS * 0.235))
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      const cell = 'r' + (r + 1) + 'c' + (c + 1)
      const cx = x0 + c * CS; const cy = y0 + r * CS
      const v = digitOf(values[cell])
      if (v) {
        const isGiven = digitOf(givens[cell]) === v
        const wrong = wrongMap.has(cell)
        out.push('<text x="' + (cx + CS / 2) + '" y="' + (cy + CS / 2 + 1) + '" text-anchor="middle" dominant-baseline="central" font-size="' + Math.round(CS * 0.54) + '" font-weight="' + (isGiven || wrong ? 800 : 650) + '" fill="' + (wrong ? P.wrong : (isGiven ? P.given : P.ink)) + '" data-hint-value="' + cell + '=' + v + '"' + (isGiven ? ' data-hint-given="true"' : '') + '>' + v + '</text>')
        continue
      }
      const isPlace = placeMap.has(cell)
      if (isPlace) {
        out.push('<text x="' + (cx + CS / 2) + '" y="' + (cy + CS / 2 + 1) + '" text-anchor="middle" dominant-baseline="central" font-size="' + Math.round(CS * 0.56) + '" font-weight="900" fill="' + P.place + '" data-hint-place="' + cell + '=' + placeMap.get(cell) + '">' + placeMap.get(cell) + '</text>')
        out.push('<circle cx="' + (cx + CS - 8) + '" cy="' + (cy + 8) + '" r="3.2" fill="' + P.place + '"/>')
        continue
      }
      if (!annotCells.has(cell)) continue
      const elims = elimMap.get(cell) || new Set()
      let digits = candidateDigitsFor(cell, values, candidates)
      if (elims.size) { const merged = new Set(digits); for (const d of elims) merged.add(d); digits = [...merged].sort((a, b) => a - b) }
      for (const d of digits) {
        const idx = d - 1; const along = idx % 3; const band = Math.floor(idx / 3)
        const px = cx + CS * (0.22 + 0.28 * along); const py = cy + CS * (0.22 + 0.28 * band)
        const dead = elims.has(d)
        out.push('<text x="' + px.toFixed(1) + '" y="' + (py + 1).toFixed(1) + '" text-anchor="middle" dominant-baseline="central" font-size="' + candFont + '" font-weight="' + (dead ? 800 : 500) + '" fill="' + (dead ? P.elim : P.cand) + '" data-hint-candidate="' + cell + ':' + d + '"' + (dead ? ' data-hint-elim="' + cell + ':' + d + '"' : '') + '>' + d + '</text>')
        if (dead) out.push('<line x1="' + (px - candFont * 0.52).toFixed(1) + '" y1="' + (py + candFont * 0.42).toFixed(1) + '" x2="' + (px + candFont * 0.52).toFixed(1) + '" y2="' + (py - candFont * 0.42).toFixed(1) + '" stroke="' + P.elim + '" stroke-width="1.9" stroke-linecap="round" data-hint-elim-strike="' + cell + ':' + d + '"/>')
      }
    }
  }
  // highlight ring over the annotated target candidates (stronger than the cell red frame)
  for (const e of eliminations) {
    const p = cellPos(e.cell); if (!p) continue
    const cx = x0 + p.c * CS; const cy = y0 + p.r * CS
    const idx = e.digit - 1; const along = idx % 3; const band = Math.floor(idx / 3)
    const px = cx + CS * (0.22 + 0.28 * along); const py = cy + CS * (0.22 + 0.28 * band)
    out.push('<rect x="' + (px - candFont * 0.72).toFixed(1) + '" y="' + (py - candFont * 0.72).toFixed(1) + '" width="' + (candFont * 1.44).toFixed(1) + '" height="' + (candFont * 1.44).toFixed(1) + '" rx="4" fill="none" stroke="' + P.elim + '" stroke-width="1.8" data-hint-elim-ring="' + e.cell + ':' + e.digit + '"/>')
  }
  // legend
  const ly = y0 + grid + pad + 12
  let lx = pad
  const legendItems = [
    ['pat', '技巧涉及格'], ['elim', '待删候选（红框/红线）'], ['place', '可填格'],
  ]
  for (const [k, label] of legendItems) {
    if (k === 'pat' && !patSet.size) continue
    if (k === 'elig' || (k === 'elim') && !eliminations.length) continue
    if (k === 'place' && !placements.length) continue
    const color = k === 'pat' ? P.pat : k === 'elim' ? P.elim : P.place
    out.push('<rect x="' + lx + '" y="' + (ly - 7) + '" width="11" height="11" rx="3" fill="' + (k === 'pat' ? P.patFill : k === 'elim' ? P.elimFill : P.placeFill) + '" stroke="' + color + '" stroke-width="1.8"/>')
    out.push('<text x="' + (lx + 16) + '" y="' + (ly + 2) + '" font-size="11.5" font-weight="650" fill="' + P.legend + '">' + esc(label) + '</text>')
    lx += 22 + label.length * 11.5
  }
  if (links.length) {
    out.push('<line x1="' + lx + '" y1="' + (ly - 1) + '" x2="' + (lx + 16) + '" y2="' + (ly - 1) + '" stroke="' + P.strong + '" stroke-width="3" stroke-linecap="round"/><text x="' + (lx + 20) + '" y="' + (ly + 2) + '" font-size="11.5" font-weight="650" fill="' + P.legend + '">强链</text>')
    lx += 62
    out.push('<line x1="' + lx + '" y1="' + (ly - 1) + '" x2="' + (lx + 16) + '" y2="' + (ly - 1) + '" stroke="' + P.weak + '" stroke-width="2.2" stroke-dasharray="4 3" stroke-linecap="round"/><text x="' + (lx + 20) + '" y="' + (ly + 2) + '" font-size="11.5" font-weight="650" fill="' + P.legend + '">弱链</text>')
  }
  out.push('</svg>')
  const svg = out.join('')
  const alt = figureAlt(techniqueName(hint), kind)
  return {
    svg, dataUrl: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), alt, width, height,
    annotations: {
      patternCells: patternCells.slice(),
      eliminations: eliminations.map((e) => e.cell + ':' + e.digit),
      placements: placements.map((p) => p.cell + '=' + p.digit),
      wrongCells: wrongCells.map((w) => w.cell),
      links: links.length,
    },
  }
}

function techniqueName(hint) {
  const zh = String((hint && hint.techniqueZh) || '').trim()
  return zh || '逻辑提示'
}
function figureAlt(name, kind) {
  if (kind === 'fallback') return '下一步提示图（唯一解回退）'
  if (kind === 'wrong') return '试填有误提示图：红框格需先撤销'
  if (kind === 'done') return '已完成盘面图'
  return '下一步提示图：' + name + '（九宫格标注：蓝框技巧格、红框/红线待删候选、绿框可填格）'
}

export default { buildHintFigure }
