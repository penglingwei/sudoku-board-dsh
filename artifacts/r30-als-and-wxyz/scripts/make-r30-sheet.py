import base64, json
ROOT='/tmp/sudoku-work2/r30-evidence'
B=json.load(open(ROOT+'/before/results.json',encoding='utf-8')); A=json.load(open(ROOT+'/after/results.json',encoding='utf-8'))
def b64(p): return 'data:image/png;base64,'+base64.b64encode(open(p,'rb').read()).decode()
CSS='''*{box-sizing:border-box}body{margin:0;background:#f4f3ef;color:#1b2330;font-family:-apple-system,'PingFang SC','Heiti SC',sans-serif}
.wrap{width:1320px;padding:20px 26px 24px} h1{font-size:20px;margin:0 0 5px} .sub{font-size:12.5px;color:#4b5563;margin:0 0 10px;line-height:1.55}
.row{background:#fff;border:1px solid #d7d3ca;border-radius:12px;padding:12px 14px 12px;margin:0 0 12px}
h2{font-size:15px;margin:0 0 3px;line-height:1.4} .detail{font-size:12px;color:#4b5563;margin:0 0 8px;line-height:1.5}
.pair{display:flex;gap:14px} .col{flex:1;min-width:0} .tag{font-size:12px;font-weight:700;padding:4px 9px;border-radius:8px;margin-bottom:5px;display:inline-block}
.tag.b{background:#fde8e8;color:#9b1c1c} .tag.a{background:#e3f4ea;color:#14603c} img{width:100%;border:1px solid #d7d3ca;border-radius:9px;display:block}
.note{font-size:11.8px;line-height:1.5;margin-top:5px;color:#374151} .note b{color:#111827} code{font-size:11px;background:#f1f0ec;padding:1px 4px;border-radius:4px}
.foot{font-size:11.6px;color:#4b5563;line-height:1.55;margin-top:2px}'''
def pair(title,detail,bimg,aimg,bnote,anote):
 return f'''<div class="row"><h2>{title}</h2><p class="detail">{detail}</p>
<div class="pair"><div class="col"><div class="tag b">Before · 线上续二十九 <code>236fcdd41336</code></div><img src="{b64(ROOT+'/before/'+bimg)}"><div class="note">{bnote}</div></div>
<div class="col"><div class="tag a">After · 本地续三十 <code>236fcdd41336-dirty</code>（R29 + R30 改动；同代码树）</div><img src="{b64(ROOT+'/after/'+aimg)}"><div class="note">{anote}</div></div></div></div>'''
w1=pair('① WXYZ-Wings：Nx57 3166aabc 选 r2c4、r2c7、r3c5、r3c6 四格 → 工具→翼',
 '用户 13:47「补充 WXYZ-Wings，另外这个 WXYZ-Wings 不是有 r3c9n5 这个候选数可以删吗？」。A={r2c4,r2c7} 数字 {1,5,9}、B={r3c5,r3c6} 数字 {2,5,9}，公共数字 5/9、受限公共数 X=9、Z=5 → r3c9:5 同时看见 r2c7 与 r3c5/r3c6，可删。同一盘面/同一选区/同一 1280×900，无 mock。',
 'r30-wxyz.png','r30-wxyz.png',
 '翼只跑 Y翼/XYZ翼/W翼 → <b>未命中</b>；r3c9:5 仍在（候选 109 个 glyph），时间轴无记录。',
 '翼命中 <b>WXYZ-Wing</b>：删 <b>r3c9:5</b>（候选 109→108；r3c9:1/7、r2c4:9 保留）；结果卡写明 WXYZ翼（4Y翼）A/B 组、X=9、Z=5、目标；时间轴记「逻辑工具：翼（WXYZ-Wing）→ 删 r3c9:5」，可撤销。')
w2=pair('② ALS 工具：Mefr 预置盘选 A/B/C 16 格（或选候选）→ 工具→ALS，自动推断 A/B/C 不再手动分组',
 '用户 13:38「ALS 工具能重构一下…按照用户选的候选数或者候选格子来推断 A B C 分别是什么，不要再手动改了」。选 16 格（r4c1468 / r135689c3 / r2c124789）→ 工具→ALS；Before 进入手动 A/B/C 构建器（还清空了选区），After 直接按选区推断并画 notation。',
 'r30-als.png','r30-als.png',
 '点 ALS → 进旧构建器：A 组/B 组/C 组/生成/清空/取消；<b>notation 0</b>、无目标、无时间轴节点；16 格选区被清空（sel 0）。要手动把三组格分别点进 A/B/C 再点生成。',
 '点 ALS → <b>自动推断</b>：A 组 r4c1468 {1,2,5,7,8}、B 组 r135689c3 {2,3,5,6,7,8,9}、C 组 r2c124789 {2,3,4,5,6,7,9}；X=5（A–C）、Y=9（B–C）、Z=7,8 → 删 <b>r4c3:7、r4c3:8</b>；notation 53 个元素 + legend 2 行 + 目标 r4c3；时间轴记「ALS：按选区推断 ALS-XY-Wing：X=5 Y=9 Z=7,8」；候选/stateId 不变。选区不足时如实报「未识别到」并保留选区可再点「推断」或手动分组。')
html=f'''<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style></head><body><div class="wrap">
<h1>续三十 Before / After：ALS 按选区自动推断 A/B/C + WXYZ-Wings（4Y翼）</h1>
<p class="sub">Before = 线上续二十九 <code>236fcdd41336</code>（13:51 CST 起）；After = 本地续三十 <code>236fcdd41336-dirty</code>（R29 代码 + R30 改动；与合并后同代码树）。同一 <code>probe-r30.mjs</code>、同一 Chrome 1280×900；WXYZ 用 Nx57 3166aabc（r26-nx57-finned.json），ALS 用 Mefr 预置盘（r4c3 补回 7,8、无 ALS 标注）。无 mock。</p>
{w1}{w2}
<p class="foot">WXYZ 形状：单元内 ALS 的 2+2 或 1+3（4 格 4 数字；受限公共数 X + 另一公共数 Z）；无目标格时仍识别为「成立但无可排除」inert。已知边界：非单元的 1+3 大组 ALS-XZ（如 Nx57 同 4 格的 r3c4:9）暂不自动报；5Y/VWXYZ、M/S-Wing 未做。ALS 自动推断用选中的格/候选所在格作为 A/B/C 候选池（可带目标格/候选；不完整如实未识别）。详见 changelog #r30 / artifacts/r30-als-and-wxyz/。</p>
</div></body></html>'''
open('/tmp/sudoku-work2/evidence-r30-1.html','w',encoding='utf-8').write(html); print('r30 html', len(html))
