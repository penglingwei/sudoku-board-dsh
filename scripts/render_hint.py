#!/usr/bin/env python3
"""Render an annotated hint image (HTML/SVG) for the MaEw H-region hint."""
import json, html, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]
out_html = ROOT / '.browser' / 'hint-h.html'
out_html.parent.mkdir(exist_ok=True)

# ---- user state (decoded from SCv7_32_...) ----
user = json.loads((ROOT / '.browser' / 'user-state.json').read_text())
colours = user['colours']
uc = user['userColours'].split(',')
user_digits = user['userDigits']
color_names = [colours[int(x)] if x != '' else None for x in uc]

def rc(r, c): return f'r{r+1}c{c+1}'

# ---- geometry ----
X0, Y0, CELL = 84, 78, 62
G = CELL * 9
X1, Y1 = X0 + G, Y0 + G
SVG_W, SVG_H = 740, 730

def cx(c): return X0 + (c + 0.5) * CELL
def cy(r): return Y0 + (r + 0.5) * CELL

# ---- palette ----
fills = {
    'blue': '#d3e9fb', 'magenta': '#f7dcf5', 'green': '#d2efd9',
    'orange': '#fce6ca', 'yellow': '#fbf5bd', 'red': '#f9dada',
}
solved_h = {
    (7, 2): 3, (7, 3): 8,
}
existing = [(6, 1, 7), (7, 1, 1), (7, 7, 5)]  # r6c3=7, r7c1=1, r7c7=5
cand_cells = [(5, 7), (6, 7)]

# ---- clues ----
top = [20, 19, 3, 8, 7, 11, 12, 13, 20]
right = [12, 17, 8, 5, 9, 14, 11, 19, 16]
bottom = [10, 9, 26, 17, 11, 17, 25, 11, 9]
left = [11, 23, 11, 14, 9, 10, 1, 13, 14]
hot_clues = {('left', 7), ('left', 8), ('bottom', 0), ('bottom', 1), ('bottom', 2)}

# user's 22 drawn border line keys
user_lines = [
    # G outer boundary (11)
    '8/7=>9/7', '7/7=>8/7', '7/6=>7/7', '7/5=>7/6', '7/4=>7/5',
    '6/4=>7/4', '6/4=>6/5', '6/5=>6/6', '6/6=>6/7', '6/7=>6/8', '6/8=>6/9',
    # H outer boundary (9)
    '1/6=>1/7', '0/7=>1/7', '1/6=>2/6', '2/5=>2/6', '2/5=>3/5',
    '3/5=>3/6', '3/6=>3/7', '3/7=>3/8', '3/8=>3/9',
    # A|D two drawn borders
    '0/3=>1/3', '1/3=>2/3',
]

s = []
def add(x): s.append(x)

# fills
for r in range(9):
    for c in range(9):
        name = color_names[r * 9 + c]
        f = fills.get(name, '#ffffff')
        add(f'<rect x="{X0+c*CELL}" y="{Y0+r*CELL}" width="{CELL}" height="{CELL}" fill="{f}"/>')

# subtle grid
for i in range(10):
    x = X0 + i * CELL
    add(f'<line x1="{x}" y1="{Y0}" x2="{x}" y2="{Y1}" stroke="#c5ccd6" stroke-width="1"/>')
    y = Y0 + i * CELL
    add(f'<line x1="{X0}" y1="{y}" x2="{X1}" y2="{y}" stroke="#c5ccd6" stroke-width="1"/>')

# H highlight subtle extra tint + boundary glow? keep
# user borders
segments = []
for key in user_lines:
    a, b = key.split('=>')
    x1, y1 = map(int, a.split('/'))
    x2, y2 = map(int, b.split('/'))
    segments.append((x1, y1, x2, y2))
for x1, y1, x2, y2 in segments:
    add(f'<line x1="{X0+x1*CELL}" y1="{Y0+y1*CELL}" x2="{X0+x2*CELL}" y2="{Y0+y2*CELL}" stroke="#b23a30" stroke-width="4.6" stroke-linecap="round"/>')

# highlight key pair r7c2,r7c3 (zero-based r=6, c=1..2)
px, py = X0 + 1 * CELL, Y0 + 6 * CELL
pw, ph = 2 * CELL, CELL
add(f'<rect x="{px+5}" y="{py+5}" width="{pw-10}" height="{ph-10}" rx="10" fill="none" stroke="#1257c4" stroke-width="3.2"/>')

# existing digits
for r, c, d in existing:
    add(f'<text x="{cx(c-1)}" y="{cy(r-1)}" text-anchor="middle" dominant-baseline="central" font-size="37" font-weight="700" fill="#1b2230">{d}</text>')
# new digits (blue, with white halo)
for (r, c), d in solved_h.items():
    add(f'<text x="{cx(c-1)}" y="{cy(r-1)}" text-anchor="middle" dominant-baseline="central" font-size="38" font-weight="800" fill="#1055c2" stroke="#ffffff" stroke-width="4" paint-order="stroke" stroke-linejoin="round">{d}</text>')
# candidates
for r, c in cand_cells:
    add(f'<text x="{cx(c-1)}" y="{cy(r-1)+15}" text-anchor="middle" dominant-baseline="central" font-size="13.5" font-weight="700" fill="#5c6879" letter-spacing="0.5">1234</text>')

# board outline
add(f'<rect x="{X0}" y="{Y0}" width="{G}" height="{G}" fill="none" stroke="#1f2836" stroke-width="3"/>')

# clue text helper
def clue(side, idx, value):
    hot = (side, idx) in hot_clues
    fill = '#0f55c0' if hot else '#6b7686'
    weight = '800' if hot else '600'
    size = '23' if hot else '20'
    if side == 'top':
        x, y = cx(idx), 50
    elif side == 'bottom':
        x, y = cx(idx), 660
    elif side == 'left':
        x, y = 54, cy(idx)
    else:
        x, y = 668, cy(idx)
    return f'<text x="{x}" y="{y}" text-anchor="middle" dominant-baseline="central" font-size="{size}" font-weight="{weight}" fill="{fill}">{value}</text>'

for i, v in enumerate(top): add(clue('top', i, v))
for i, v in enumerate(bottom): add(clue('bottom', i, v))
for i, v in enumerate(left): add(clue('left', i, v))
for i, v in enumerate(right): add(clue('right', i, v))
# second clues
add(f'<text x="{cx(5)}" y="23" text-anchor="middle" dominant-baseline="central" font-size="19" font-weight="600" fill="#6b7686">28</text>')
add(f'<text x="{X1+56}" y="{cy(6)}" text-anchor="middle" dominant-baseline="central" font-size="19" font-weight="600" fill="#6b7686">16</text>')
add(f'<text x="{cx(0)}" y="695" text-anchor="middle" dominant-baseline="central" font-size="19" font-weight="600" fill="#6b7686">25</text>')
add(f'<text x="20" y="{cy(5)}" text-anchor="middle" dominant-baseline="central" font-size="19" font-weight="600" fill="#6b7686">17</text>')

# small axis hints (letters/numbers) faint, outside the clue bands? place close to grid edges inside margin
# skip to avoid clutter

svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{SVG_W}" height="{SVG_H}" viewBox="0 0 {SVG_W} {SVG_H}">' + ''.join(s) + '</svg>'

# ---- page ----
page = f'''<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<style>
  * {{ box-sizing: border-box; }}
  html, body {{ margin:0; padding:0; background:#f2f4f7; }}
  body {{ width:1440px; height:1000px; overflow:hidden;
    font-family: -apple-system, "PingFang SC", "Hiragino Sans GB", "Heiti SC", "Songti SC", sans-serif;
    color:#172033; }}
  .wrap {{ width:1440px; height:1000px; padding:30px 30px 28px; display:flex; gap:26px;
    background: radial-gradient(1100px 600px at 8% 0%, #eaf2fc 0%, #f4f6f9 55%, #f2f4f7 100%); }}
  .board {{ width:748px; height:940px; background:#fff; border-radius:22px;
    box-shadow:0 14px 44px rgba(23,48,90,.12), 0 1px 0 rgba(255,255,255,.6) inset; padding:14px 4px 10px;
    display:flex; flex-direction:column; align-items:center; }}
  .board-head {{ width:100%; padding:0 26px; display:flex; align-items:baseline; justify-content:space-between; }}
  .board-head .t {{ font-size:17px; font-weight:800; color:#1c2637; letter-spacing:.2px; }}
  .board-head .s {{ font-size:13px; color:#738093; }}
  .legend {{ width:100%; padding:2px 24px 0; display:grid; grid-template-columns:1fr 1fr; gap:7px 14px; }}
  .lg {{ display:flex; align-items:center; gap:8px; font-size:12.5px; color:#4e5b6d; line-height:1.25; }}
  .sw {{ width:14px; height:14px; border-radius:4px; flex:0 0 14px; }}
  .side {{ flex:1; height:940px; display:flex; flex-direction:column; gap:12px; }}
  .kicker {{ display:inline-flex; align-items:center; gap:8px; background:#e7f0ff; color:#1257c4;
    font-size:13px; font-weight:800; padding:6px 12px; border-radius:999px; width:max-content; }}
  h1 {{ font-size:32px; line-height:1.18; margin:11px 0 6px; letter-spacing:-.3px; color:#121a29; }}
  h1 em {{ font-style:normal; color:#1257c4; }}
  .sub {{ font-size:14px; color:#5a6678; line-height:1.55; margin:0 0 2px; }}
  .card {{ background:#fff; border-radius:18px; padding:16px 18px; box-shadow:0 8px 26px rgba(23,48,90,.08); }}
  .card.blue {{ border-left:6px solid #2f7be0; }}
  .card.gold {{ border-left:6px solid #d99a1e; }}
  .card.green {{ border-left:6px solid #22a06b; background:linear-gradient(180deg,#ffffff, #f3fbf7); }}
  .lbl {{ font-size:12px; font-weight:800; letter-spacing:.6px; color:#7c8798; text-transform:uppercase; margin-bottom:6px; }}
  .eq {{ font-size:21px; font-weight:800; color:#13203a; margin:2px 0 4px; letter-spacing:.1px; }}
  .eq .mut {{ color:#6f7b8d; font-weight:700; }}
  .eq .hot {{ color:#1257c4; }}
  .note {{ font-size:13px; color:#5f6b7c; line-height:1.5; }}
  .steps {{ display:flex; flex-direction:column; gap:9px; }}
  .step {{ display:flex; gap:10px; align-items:flex-start; font-size:14.5px; line-height:1.5; color:#243047; }}
  .num {{ flex:0 0 22px; width:22px; height:22px; border-radius:50%; background:#eaf1fd; color:#1257c4;
    font-size:12.5px; font-weight:800; display:flex; align-items:center; justify-content:center; margin-top:1px; }}
  .step b {{ color:#111b2c; }}
  .step .blue {{ color:#1257c4; font-weight:800; }}
  .step .no {{ color:#b23a30; font-weight:700; }}
  .step .mini {{ font-size:12.8px; color:#647084; }}
  .result {{ display:flex; flex-direction:column; gap:8px; }}
  .pair {{ display:flex; gap:10px; align-items:center; flex-wrap:wrap; }}
  .chipbig {{ background:#1257c4; color:#fff; font-size:20px; font-weight:800; padding:7px 13px; border-radius:11px; letter-spacing:.2px; }}
  .chipbig span {{ color:#bcd6ff; font-weight:700; font-size:15px; margin-right:6px; }}
  .rest {{ display:flex; gap:8px; flex-wrap:wrap; }}
  .chip {{ background:#eef4fd; color:#17458f; font-size:15px; font-weight:800; padding:5px 10px; border-radius:9px; }}
  .chip i {{ font-style:normal; color:#6b86ad; font-weight:700; font-size:13px; margin-right:5px; }}
  .check {{ display:flex; gap:8px; flex-wrap:wrap; margin-top:4px; }}
  .ok {{ background:#edf8f2; color:#1c7a52; font-size:12.5px; font-weight:800; padding:5px 9px; border-radius:999px; }}
  .foot {{ font-size:12.5px; color:#6b7688; line-height:1.5; padding:0 4px; }}
  .foot b {{ color:#38455b; }}
  .svgbox {{ margin-top:2px; }}
</style></head>
<body><div class="wrap">
  <div class="board">
    <div class="board-head"><div class="t">你的盘面 · MaEw (Double-Stuffed Crust #1)</div><div class="s">标注已核对 ✓ · 蓝字 = 本步新填 2 格</div></div>
    <div class="svgbox">{svg}</div>
    <div class="legend">
      <div class="lg"><span class="sw" style="background:#fbf5bd;border:1px solid #e0d788"></span>黄 = H 区（已画完整）</div>
      <div class="lg"><span class="sw" style="background:#fce6ca;border:1px solid #e8c79c"></span>橙 = G 区（已画完整）</div>
      <div class="lg"><span class="sw" style="background:#d3e9fb;border:1px solid #b3d4f0"></span>蓝 = A 组（部分同区）</div>
      <div class="lg"><span class="sw" style="background:#f7dcf5;border:1px solid #e5bce2"></span>品红 = C 组（部分同区）</div>
      <div class="lg"><span class="sw" style="background:#d2efd9;border:1px solid #b3dcbe"></span>绿 = D 组（部分同区）</div>
      <div class="lg"><span class="sw" style="background:#f9dada;border:1px solid #ebb9b9"></span>红 = E 组（部分同区）</div>
      <div class="lg"><span class="sw" style="background:#b23a30"></span>粗线 = 你画的 22 条边界（全对）</div>
      <div class="lg"><span class="sw" style="background:#fff;border:2px solid #1257c4"></span>蓝框 = 关键一对 · 蓝字 = 本步新填</div>
    </div>
  </div>
  <div class="side">
    <div>
      <div class="kicker">一步关键提示 · 黄区 H</div>
      <h1>先定 <em>黄区 H</em> 的关键一对</h1>
      <p class="sub">你画的 H 区 9 条边、G 区 11 条边全对；3 个已填数字和 1234 候选也都对。<br>这步只用“H 满区 = 1–9 各一次”和首段和值，只推出 2 格：<b>r7c2=3、r7c3=8</b>。</p>
    </div>
    <div class="card blue">
      <div class="lbl">① 先抓总和</div>
      <div class="eq">45 <span class="mut">=</span> <span class="hot">7</span> <span class="mut">+ (r7c2+r7c3) +</span> <span class="hot">13</span> <span class="mut">+</span> <span class="hot">14</span></div>
      <div class="eq" style="margin-top:4px">⇒ r7c2 + r7c3 <span class="mut">=</span> <span class="hot">11</span></div>
      <div class="note">45 = H 区 1–9 和；7 = 已填的 r6c3；13 = 左 r8 首段（r8c1–3）；14 = 左 r9 首段（r9c1–3）。</div>
    </div>
    <div class="card gold">
      <div class="lbl">② 用行 7 与 H 已有数字缩范围</div>
      <div class="steps">
        <div class="step"><span class="num">②</span><div>行 7 已有 <b>1</b>（r7c1）、<b>5</b>（r7c7），H 内已有 <b>7</b>（r6c3）⇒ r7c2、r7c3 不能取 1、5、7，且互异。和为 11 ⇒ 只能是无序对 <b>{2,9}</b> 或 <b>{3,8}</b>。</div></div>
        <div class="step"><span class="num">③</span><div>排除 <span class="no">{2,9}</span>：若 r7c2=9，下 c2 剩 0 不可能；若 r7c2=2、r7c3=9，则下 c1 要 <span class="mini">r9c1+r8c1=10</span>、下 c3 要 <span class="mini">r9c3+r8c3=10</span>；剩余 <span class="mini">{1,3,4,5,6,8}</span> 中和为 10 的只有 <span class="mini">{4,6}</span>，两对都要用 4、6 ⇒ 重复矛盾。</div></div>
        <div class="step"><span class="num">④</span><div>定向：若 r7c2=8，则下 c2 的 <span class="mini">r9c2+r8c2=1</span> 不可能。所以 <b class="blue">r7c2=3、r7c3=8</b>（盘面蓝框那一对）。</div></div>
      </div>
    </div>
    <div class="card green">
      <div class="lbl">这一步只落这两格</div>
      <div class="result">
        <div class="pair">
          <div class="chipbig"><span>蓝框左</span>r7c2=3</div>
          <div class="chipbig"><span>蓝框右</span>r7c3=8</div>
        </div>
        <div class="note">其余 H 的 6 格（r8c1–3、r9c1–3）这次不提前填；同一组和式可以接着收，需要的话我再单独给下一步。</div>
      </div>
    </div>
    <div class="card" style="padding:12px 16px">
      <div class="check">
        <span class="ok">数字 1 / 7 / 5 ✓</span>
        <span class="ok">22 条边界全对 ✓</span>
        <span class="ok">色块无跨区 ✓</span>
        <span class="ok">候选 1234 ✓</span>
      </div>
      <div class="foot" style="margin-top:7px">注：蓝、品红、绿、红四组目前都是各自真区域内的子集（部分同区）；橙、黄两块是完整区域。若你是把它们当“完整区域”在用，请告诉我。</div>
    </div>
  </div>
</div></body></html>'''

out_html.write_text(page, encoding='utf-8')
print('wrote', out_html, len(page))
