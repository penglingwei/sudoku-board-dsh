import base64, json
ROOT='/tmp/sudoku-work2/r31-evidence'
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
<div class="pair"><div class="col"><div class="tag b">Before · 线上续三十 <code>feaa43dcaa03</code>（14:37 CST 起）</div><img src="{b64(ROOT+'/before/'+bimg)}"><div class="note">{bnote}</div></div>
<div class="col"><div class="tag a">After · 本地续三十一 <code>5c70ef6c1a17-dirty</code>（R30 + SE 参考分；同代码树）</div><img src="{b64(ROOT+'/after/'+aimg)}"><div class="note">{anote}</div></div></div></div>'''
seA=', '.join(f'{x["id"]}={x["se"]}' for x in A['desktop']['se'])
seB=', '.join(f'{x["id"]}={x["se"] or "（无）"}' for x in B['desktop']['se'])
d1=pair('① 桌面 1280×900：当前题 Nx57 → 打开选关（自动停在当前卡），卡片右上显示 SE 参考分',
 '用户 14:21 选 SE 评分（Sudoku Explainer 1.0–11.9，按最难技巧）；本批给内置 40 题算好「SE 风格参考分（自算，非官方）」并显示在选关卡片右上 + 底部说明。同一盘面 Nx57、同一选关弹层、同一 1280×900；Before=线上续三十，After=本地续三十一。',
 'r31-picker-desktop.png','r31-picker-desktop.png',
 f'卡片只有关卡标签/给定数/做过，无 SE 分；底部说明无 SE 文案。当前卡居中（scrollTop={B["desktop"]["scrollTop"]}/{B["desktop"]["max"]}、中心差 {B["desktop"]["centerDiff"]}、卡高 {B["desktop"]["se"][0]["h"]}px）——选关定位不变。',
 f'40 张卡右上都有「SE x.x」（{seA}）；悬浮/aria 带「SE 参考 6.0（自算非官方；最难技巧、步数）」；底部说明写明「SE 风格参考分（1.0–11.9，按最难技巧自算，非官方；与关卡标签不一一对应）」。当前卡仍居中（scrollTop={A["desktop"]["scrollTop"]}/{A["desktop"]["max"]}、中心差 {A["desktop"]["centerDiff"]}、卡高 {A["desktop"]["se"][0]["h"]}px 不变）→ 续二十九选关定位/续三十 WXYZ/ALS 不受影响。')
m1=pair('② 手机 390×844：同样显示 SE 参考分、0 横向溢出、当前卡居中不变',
 '同一 Nx57、同一选关弹层（390×844 真实视口）。Before=线上续三十，After=本地续三十一。',
 'r31-picker-mobile.png','r31-picker-mobile.png',
 f'手机无 SE 分（卡片只有关卡/给定/做过）；当前卡居中差 {B["mobile"]["centerDiff"]}、无横向溢出。',
 f'手机 40 张卡同样有「SE x.x」（{", ".join(x["id"]+"="+x["se"] for x in A["mobile"]["se"])}）；当前卡居中差 {A["mobile"]["centerDiff"]}、scrollW={A["mobile"]["scrollW"]}≤vw；无横向溢出。')
html=f'''<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style></head><body><div class="wrap">
<h1>续三十一 Before / After：内置题显示 SE 风格参考分（1.0–11.9，自算非官方）</h1>
<p class="sub">用户 14:21 选 SE 评分（Sudoku Explainer，1.0–11.9，按最难技巧）。Before = 线上续三十 <code>feaa43dcaa03</code>（14:37 CST 起）；After = 本地续三十一 <code>5c70ef6c1a17-dirty</code>（R30 代码 + SE 参考分；与合并后同代码树）。同一 <code>probe-r31.mjs</code>、同一 Chrome 1280×900 / 390×844、先选 Nx57 再打开选关；无 mock。</p>
{d1}{m1}
<p class="foot">算法：由简到难逻辑求解（我们已实现的检测器阶梯）→ 难度分 = 最难技巧权重 + 0.1×(该技巧多用次数−1)，1.0–11.9；权重表见 web/src/se-rating.js（单数 1.0–1.5、区块 2.0、数组 3.0–4.2、X翼 4.0、XY/XYZ/W/WXYZ 4.2–4.6、带鳍鱼 5.0–5.6、染色 5.0、UR 4.6–5.0、BUG+1 5.6、X链 6.0、XY链/环 6.5–6.8、强制链 8.5、回溯 9.6–11.9）。内置 40 题当前全部可由逻辑阶梯解出（0 题用到强制/回溯），分数 4.5–6.7（Nx36=4.6 用到 WXYZ；Nx57=6.0 X链；Nx25=6.5 XY链；Nx41=4.8 UR；Nx42=5.6 BUG+1）。限制：只内置 40 题；自选/导入题不显示；权重是社区 SE 档位近似、非 Sudoku Explainer 源码逐字实现（所以称「SE 参考分/自算非官方」）；与关卡标签不严格单调。详见 changelog #r31 / artifacts/r31-se-rating/。</p>
</div></body></html>'''
open('/tmp/sudoku-work2/evidence-r31-1.html','w',encoding='utf-8').write(html); print('r31 html',len(html))
