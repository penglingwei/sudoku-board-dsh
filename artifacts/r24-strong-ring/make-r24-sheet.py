import base64, json, os
ROOT='/tmp/sudoku-work2/r24-evidence'
B=json.load(open(os.path.join(ROOT,'before/results-before.json'),encoding='utf-8'))
A=json.load(open(os.path.join(ROOT,'after-local/results-after.json'),encoding='utf-8'))
def b64p(p): return 'data:image/png;base64,'+base64.b64encode(open(p,'rb').read()).decode()
def img(p): return '<img src="'+b64p(p)+'">'
def esc(s): return s.replace('&','&amp;').replace('<','&lt;').replace('>','&gt;')
def row(key, title, detail):
    bb=B['cases'][key]; aa=A['cases'][key]
    return f'''<div class="case"><h2>{title}</h2><p class="detail">{detail}</p>
<div class="pair"><div class="col"><div class="tag b">Before · 线上 续二十三 <code>{B['version']}</code></div>{img(bb['shot'])}<div class="note">选区：{esc(bb['selection'])} · r5c5 候选：{esc(bb['candsR5c5'])} · r2c5 候选：{esc(bb['candsR2c5'])}<br>反馈：<b>{esc(bb['fb'])}</b></div></div>
<div class="col"><div class="tag a">After · 本地 续二十四 <code>{A['version']}</code></div>{img(aa['shot'])}<div class="note">选区：{esc(aa['selection'])} · r5c5 候选：{esc(aa['candsR5c5'])} · r2c5 候选：{esc(aa['candsR2c5'])}<br>反馈：<b>{esc(aa['fb'][:120])}</b></div></div></div></div>'''
def mrow():
    b=B['cases']['M']; a=A['cases']['M']
    mb=b['before']; ma=a['before']; mc=a.get('afterChipClick') or {}
    img3 = lambda p,label: f'<div class="col"><div class="tag {"b" if "Before" in label else "a"}">{label}</div>{img(p)}</div>'
    def geo(x):
        if not x: return '—'
        c=x.get('clear'); m=x.get('mini'); r=x.get('res')
        return f"清空所选 w={c['rect']['w']} · 标签={m['text'] if m else '无'} · 详细卡 y={r['rect']['t']}–{r['rect']['b']}"
    return f'''<div class="case"><h2>M · 390×844：逻辑页「清空所选」收窄 + 同行极简命中策略（Nx25 全标 → 选 r3c1:9+r6c3:9 → 数链 = X链、摩天楼）</h2>
<p class="detail">Before：清空所选独占整行（344px）、无策略标签、详细命中卡 y=848–1002（首屏 844 下沿之外）；After：清空所选 111px（约 1/3 行）+ 同行右侧标签「命中：X链、摩天楼」227px；详细卡仍在 y=848–1002（需下滑）；点标签后自动滚到详细卡（y=345–499 完整进首屏、scrollY 0→503）。</p>
<div class="pair3">{img3(b['before']['__shot'] if False else '/tmp/sudoku-work2/r24-evidence/before/M-before.png','Before · 线上 续二十三 22cbe43f4400 · '+geo(mb))}{img3('/tmp/sudoku-work2/r24-evidence/after-local/M-after.png','After · 本地 续二十四 c1a2c4f · '+geo(ma))}{img3('/tmp/sudoku-work2/r24-evidence/after-local/M-after-click-after.png','After · 点极简标签后（scrollY 503） · '+geo(mc))}</div></div>'''
html=f'''<!doctype html><html><head><meta charset="utf-8"><style>
*{{box-sizing:border-box}}body{{margin:0;background:#f4f3ef;color:#1b2330;font-family:-apple-system,'PingFang SC','Heiti SC',sans-serif}}
.wrap{{width:1320px;padding:22px 26px 26px}}
h1{{font-size:21px;margin:0 0 6px}} .sub{{font-size:13px;color:#4b5563;margin:0 0 14px;line-height:1.6}}
.case{{margin-top:14px}} h2{{font-size:16px;margin:0 0 2px}} .detail{{font-size:12.5px;color:#4b5563;margin:0 0 6px}}
.pair{{display:flex;gap:14px}} .col{{flex:1;min-width:0}} .tag{{font-size:12px;font-weight:700;padding:5px 10px;border-radius:8px;margin-bottom:6px;display:inline-block}}
.tag.b{{background:#fde8e8;color:#9b1c1c}} .tag.a{{background:#e3f4ea;color:#14603c}}
img{{width:100%;border:1px solid #d7d3ca;border-radius:10px;display:block}} .pair3{{display:flex;gap:12px}} .pair3 .col{{flex:1;min-width:0}} .pair3 img{{width:100%}}
.note{{font-size:12px;line-height:1.55;margin-top:5px;color:#374151}} .note b{{color:#111827}}
</style></head><body><div class="wrap">
<h1>续二十四 Before / After：数链 → 强链环 漏删修复（同格冲突 + 同色互见）</h1>
<p class="sub">同一脚本 <code>probe-r24.mjs</code>（真实页面点击候选 → 点「数链」）；Before = 线上 续二十三 <code>{B['version']}</code>（09:36 CST 抓），After = 本地 续二十四 <code>{A['version']}</code>。A：6ad76ad7 选 r5c5:2 + r5c5:6；B：5110ff80 选 r2c5:2 + r2c5:4。</p>
{row('A','A · 6ad76ad7：r2c5:2(A) 与 r5c5:6(B) 成强关系；r5c5:2 同列看见 A、同格看见 B → 应删 r5c5:2','Before 只报「成环但无可排除」盘面不变；After 命中强链环删 r5c5:2（r5c5 候选 2/4/6 → 4/6）。')}
{row('B','B · 5110ff80：r2c5 的 2/4 分属 A/B 两色 → 同格 r2c5:5 看见两色；另有 B 色同色互见（r9c9:8 与 r7c7:8、r9c5:8）','Before 只报「成环但无可排除」盘面不变；After 命中强链环：该色全假 + 看见真色者全删，共 31 个（含 r2c5:5、r2c5:2），r2c5 候选 2/4/5 → 4，r4c1 → 6。')}{mrow()}
</div></body></html>'''
open('/tmp/sudoku-work2/evidence-r24.html','w',encoding='utf-8').write(html)
print('html written', len(html))
