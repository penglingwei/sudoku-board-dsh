import base64, json, os
ROOT='/tmp/sudoku-work2/r26-evidence'
B=json.load(open(ROOT+'/before/results-before.json',encoding='utf-8')); A=json.load(open(ROOT+'/after-local/results-after.json',encoding='utf-8'))
def b64(p): return 'data:image/png;base64,'+base64.b64encode(open(p,'rb').read()).decode()
def esc(s): return str(s).replace('&','&amp;').replace('<','&lt;').replace('>','&gt;')
html=f'''<!doctype html><html><head><meta charset="utf-8"><style>
*{{box-sizing:border-box}}body{{margin:0;background:#f4f3ef;color:#1b2330;font-family:-apple-system,'PingFang SC','Heiti SC',sans-serif}}
.wrap{{width:1320px;padding:22px 26px 26px}} h1{{font-size:21px;margin:0 0 6px}} .sub{{font-size:13px;color:#4b5563;margin:0 0 12px;line-height:1.6}}
h2{{font-size:15.5px;margin:0 0 4px;line-height:1.4}} .detail{{font-size:12.5px;color:#4b5563;margin:0 0 8px;line-height:1.55}}
.pair{{display:flex;gap:14px}} .col{{flex:1;min-width:0}} .tag{{font-size:12px;font-weight:700;padding:5px 10px;border-radius:8px;margin-bottom:6px;display:inline-block}}
.tag.b{{background:#fde8e8;color:#9b1c1c}} .tag.a{{background:#e3f4ea;color:#14603c}} img{{width:100%;border:1px solid #d7d3ca;border-radius:10px;display:block}}
.note{{font-size:12px;line-height:1.55;margin-top:5px;color:#374151}} .note b{{color:#111827}} .box{{background:#fff;border:1px solid #d7d3ca;border-radius:10px;padding:10px 12px;font-size:12.5px;line-height:1.7;margin-top:10px}}
</style></head><body><div class="wrap">
<h1>续二十六 Before / After：带鳍鱼漏选 1 格（漏点鳍格 / 鱼身）也认 —— Nx57 带鳍三剑鱼不再「识别了却不删数」</h1>
<p class="sub">用户 10:46 反馈（Nx57 · 状态 3166aabc）：「带鳍剑鱼识别出来了，但是没有正确删数」。同一脚本 <code>probe-r26-finned.mjs</code>：注入用户导出盘面（同一盘/同一选区 8 格/同一「鱼」键/1280×900）。Before = 线上续二十五 <code>{B['version']}</code>（10:55 CST 抓），After = 本地续二十六 <code>{A['version']}</code>。</p>
<h2>盘面：Nx57（37 已填 / 44 候选）；带鳍三剑鱼 8 格 = r4c2, r4c6, r7c3, r7c6, r7c7, r8c3, r8c6, r8c7；用户选 8 格 = r4c6, r6c9, r7c3, r7c6, r7c7, r8c3, r8c6, r8c7（漏了鳍格 r4c2、多选 r6c9）</h2>
<p class="detail">同一 8 格鱼有两条有效实例：① 鳍 <b>r4c2</b>（宫 4）→ 删 <b>r5c3:9</b>；② 鳍 <b>r7c3,r8c3</b>（宫 7）→ 删 <b>r9c2:9</b>。Before 要求 8 格（含鳍）全选 → 两条有效鱼被滤掉，但双色网注释的 20 格并入选区后凑出别的「成鱼但无可排除」带鳍三剑鱼 → 结果卡显示带鳍三剑鱼却 inert「盘面不变」；After 带鳍鱼允许漏 1 格 → 命中两条有效实例，删 r9c2:9、r5c3:9。</p>
<div class="pair">
<div class="col"><div class="tag b">Before · 线上 续二十五 <code>{B['version']}</code></div><img src="{b64(ROOT+'/before/finned-before.png')}"><div class="note">选区：{esc(B['beforeSel'])}<br>结果：<b>{esc(B['fb'])}</b>（status={esc(B['resStatus'])}）<br>r9c2 候选：{esc(B['cands']['r9c2'])} · r5c3 候选：{esc(B['cands']['r5c3'])}（9 未删）<br>时间轴：{esc(json.dumps(B['hist'],ensure_ascii=False))}</div></div>
<div class="col"><div class="tag a">After · 本地 续二十六 <code>{A['version']}</code></div><img src="{b64(ROOT+'/after-local/finned-after.png')}"><div class="note">选区：{esc(A['beforeSel'])}<br>结果：<b>{esc(A['fb'])}</b>（status={esc(A['resStatus'])} · matched={esc(A['resMatched'])}）<br>r9c2 候选：{esc(A['cands']['r9c2'])} · r5c3 候选：{esc(A['cands']['r5c3'])}（9 已删）<br>时间轴：{esc(json.dumps(A['hist'],ensure_ascii=False))}</div></div>
</div>
<div class="box"><b>临时绕过（线上旧版）</b>：把鳍格 <b>r4c2</b> 也选上（凑齐 8 个鱼格：r4c2, r4c6, r7c3, r7c6, r7c7, r8c3, r8c6, r8c7）再点「鱼」，旧版也能命中并删 r9c2:9、r5c3:9（已用同一 fixture 验证）。<br><b>修复范围</b>：带鳍 X 翼 / 带鳍三剑鱼 / 带鳍水母（finned-fish-2/3/4）统一允许漏选 ≤1 格；普通鱼仍要求整条鱼都在所选格内；漏 2 格以上不命中；删数仍严格来自引擎的合法实例。</div>
</div></body></html>'''
open('/tmp/sudoku-work2/evidence-r26.html','w',encoding='utf-8').write(html)
print('html', len(html))
