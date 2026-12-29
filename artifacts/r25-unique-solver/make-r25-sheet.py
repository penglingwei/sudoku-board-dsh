import base64, json, os
ROOT='/tmp/sudoku-work2/r25-evidence'
B=json.load(open(os.path.join(ROOT,'before/results-before.json'),encoding='utf-8'))
A=json.load(open(os.path.join(ROOT,'after-local/results-after.json'),encoding='utf-8'))
def b64(p): return 'data:image/png;base64,'+base64.b64encode(open(p,'rb').read()).decode()
def img(p): return '<img src="'+b64(p)+'">'
def esc(s): return s.replace('&','&amp;').replace('<','&lt;').replace('>','&gt;')
bu=B['cases']['U']; au=A['cases']['U']; bm=B['cases']['M']; am=A['cases']['M']; ac=am.get('afterClick') or {}
urow=f'''<div class="case"><h2>U · 1280×900：新增「唯一解」工具 —— Nx56 真实中盘（36 已填）唯一矩形 1：r4c6/r4c8/r5c6/r5c8 = {2,4} × 3 + r4c6 多 5</h2>
<p class="detail">选 4 角后：Before（线上 R24 <code>{B['version']}</code>）无「唯一解」键（7 个逻辑键里没有它，面盘不变）；After（本地 R25）3×3 逻辑键含「唯一解」，点它 → 命中唯一矩形 1，删 r4c6:2、r4c6:4，r4c6 候选 2/4/5 → 只剩 5，时间轴记「逻辑工具：唯一解（唯一矩形…）」。</p>
<div class="pair"><div class="col"><div class="tag b">Before · 线上 续二十四 <code>{B['version']}</code></div>{img(bu['shot'] if 'shot' in bu else '/tmp/sudoku-work2/r25-evidence/before/U-before.png')}<div class="note">选 4 格：{esc(bu.get('sel',''))} · 唯一解键：{bu.get('uniqueBtn')} · r4c6 候选：{esc(bu.get('cands',''))}<br>反馈：<b>{esc(bu.get('fb','') or '（无唯一解键，面盘不变）')}</b></div></div>
<div class="col"><div class="tag a">After · 本地 续二十五 <code>{A['version']}</code></div>{img('/tmp/sudoku-work2/r25-evidence/after-local/U-after.png')}<div class="note">选 4 格：{esc(au.get('sel',''))} · 唯一解键：{au.get('uniqueBtn')} · r4c6 候选：{esc(au.get('cands',''))}<br>反馈：<b>{esc(au.get('fb',''))}</b></div></div></div></div>'''
mrow=f'''<div class="case"><h2>M · 390×844：逻辑键 3×3（7 键：数对/数链/翼；鱼/剩余/唯一解；ALS/清空所选/极简命中）—— Nx25 全标选 r3c1:9 + r6c3:9 → 唯一解（先点，miss）→ 数链（X链、摩天楼）</h2>
<p class="detail">Before（R24）：6 键 3×2 + 清空所选 111px + 命中标签 227px「命中：X链、摩天楼」；After（R25）：7 键 3×3 + 清空所选 111px + 标签 111px「命中：X链+1」（首个策略名 +N，完整名单在 title/详细卡）；标签仍在首屏内（y 584–626），详细卡 y 848–1002 在首屏 844 下沿外；点标签 scrollY 0→503、详细卡 y 345–499 完整进首屏。</p>
<div class="pair3"><div class="col"><div class="tag b">Before · 线上 续二十四 <code>{B['version']}</code></div>{img('/tmp/sudoku-work2/r25-evidence/before/M-before.png')}<div class="note">键：数对/数链/翼/鱼/剩余/ALS（6 个）· 标签「{esc(bm['mini']['text'] if bm.get('mini') else '')}」{esc(str(bm.get('clear') and bm['clear']['w']))}px 清空 / {esc(str(bm.get('mini') and bm['mini']['rect']['w']))}px 标签</div></div>
<div class="col"><div class="tag a">After · 本地 续二十五 <code>{A['version']}</code></div>{img('/tmp/sudoku-work2/r25-evidence/after-local/M-after.png')}<div class="note">键：+唯一解（7 个，3×3）· 标签「{esc(am['mini']['text'] if am.get('mini') else '')}」{esc(str(am.get('clear') and am['clear']['w']))}px 清空 / {esc(str(am.get('mini') and am['mini']['rect']['w']))}px 标签 · 唯一解先点 miss（label 唯一解）</div></div>
<div class="col"><div class="tag a">After · 点极简标签后（scrollY {ac.get('scrollY','—')}）</div>{img('/tmp/sudoku-work2/r25-evidence/after-local/M-after-click-after.png')}<div class="note">详细命中卡 y {esc(str(ac.get('resRect') and ac['resRect']['t']))}–{esc(str(ac.get('resRect') and ac['resRect']['b']))} 完整进首屏（vh 844）· 标签文字不变「{esc(ac.get('mini',{}).get('text',''))}」</div></div></div></div>'''
html=f'''<!doctype html><html><head><meta charset="utf-8"><style>
*{{box-sizing:border-box}}body{{margin:0;background:#f4f3ef;color:#1b2330;font-family:-apple-system,'PingFang SC','Heiti SC',sans-serif}}
.wrap{{width:1320px;padding:22px 26px 26px}}
h1{{font-size:21px;margin:0 0 6px}} .sub{{font-size:13px;color:#4b5563;margin:0 0 14px;line-height:1.6}}
.case{{margin-top:14px}} h2{{font-size:15.5px;margin:0 0 2px;line-height:1.4}} .detail{{font-size:12.5px;color:#4b5563;margin:0 0 6px;line-height:1.55}}
.pair{{display:flex;gap:14px}} .pair .col{{flex:1;min-width:0}} .pair3{{display:flex;gap:12px}} .pair3 .col{{flex:1;min-width:0}}
.tag{{font-size:12px;font-weight:700;padding:5px 10px;border-radius:8px;margin-bottom:6px;display:inline-block}}
.tag.b{{background:#fde8e8;color:#9b1c1c}} .tag.a{{background:#e3f4ea;color:#14603c}}
img{{width:100%;border:1px solid #d7d3ca;border-radius:10px;display:block}}
.note{{font-size:12px;line-height:1.55;margin-top:5px;color:#374151}} .note b{{color:#111827}}
</style></head><body><div class="wrap">
<h1>续二十五 Before / After：「唯一解」工具（唯一矩形 1/2 类 + BUG+1）+ 逻辑键 3×3（7 键 + 清空所选 + 极简命中）</h1>
<p class="sub">同一脚本 <code>probe-r25.mjs</code>（真实页面点击格子/按钮）；Before = 线上续二十四 <code>{B['version']}</code>（2026-12-29 10:08 CST 抓），After = 本地续二十五 <code>{A['version']}</code>。U：Nx56 中盘 UR1（选 4 角 → 唯一解）；M：390×844 Nx25 全标选 r3c1:9+r6c3:9 → 唯一解（miss）→ 数链（X链、摩天楼）。</p>
{urow}{mrow}
</div></body></html>'''
open('/tmp/sudoku-work2/evidence-r25.html','w',encoding='utf-8').write(html)
print('html', len(html))
