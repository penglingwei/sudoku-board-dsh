import base64, json
ROOT='/tmp/sudoku-work2/r27-evidence'
B=json.load(open(ROOT+'/before/results.json',encoding='utf-8')); A=json.load(open(ROOT+'/after-local/results.json',encoding='utf-8'))
def b64(p): return 'data:image/png;base64,'+base64.b64encode(open(p,'rb').read()).decode()
def esc(s): return str(s).replace('&','&amp;').replace('<','&lt;').replace('>','&gt;')
CSS='''*{box-sizing:border-box}body{margin:0;background:#f4f3ef;color:#1b2330;font-family:-apple-system,'PingFang SC','Heiti SC',sans-serif}
.wrap{width:1320px;padding:20px 26px 24px} h1{font-size:20px;margin:0 0 5px} .sub{font-size:12.5px;color:#4b5563;margin:0 0 10px;line-height:1.55}
.row{background:#fff;border:1px solid #d7d3ca;border-radius:12px;padding:12px 14px 12px;margin:0 0 12px}
h2{font-size:15px;margin:0 0 3px;line-height:1.4} .detail{font-size:12px;color:#4b5563;margin:0 0 8px;line-height:1.5}
.pair{display:flex;gap:14px} .col{flex:1;min-width:0} .tag{font-size:12px;font-weight:700;padding:4px 9px;border-radius:8px;margin-bottom:5px;display:inline-block}
.tag.b{background:#fde8e8;color:#9b1c1c} .tag.a{background:#e3f4ea;color:#14603c} img{width:100%;border:1px solid #d7d3ca;border-radius:9px;display:block}
.note{font-size:11.6px;line-height:1.5;margin-top:5px;color:#374151} .note b{color:#111827}
.foot{font-size:11.6px;color:#4b5563;line-height:1.55;margin-top:2px}'''
def pair(row,bimg,aimg,bnote,anote):
    return f'''<div class="row"><h2>{row['title']}</h2><p class="detail">{row['detail']}</p>
<div class="pair"><div class="col"><div class="tag b">Before · 线上续二十六 <code>ffa15627598f</code></div><img src="{b64(ROOT+'/before/'+bimg)}"><div class="note">{bnote}</div></div>
<div class="col"><div class="tag a">After · 本地续二十七 <code>c6636df0-dirty</code>（代码 c6636df）</div><img src="{b64(ROOT+'/after-local/'+aimg)}"><div class="note">{anote}</div></div></div></div>'''
imports=pair({'title':'① 导入记录：同一份导出记录 JSON（带每步完整状态）粘贴进「导入」','detail':'用户 10:41/10:44「网站的导出记录能不能导入当前网站呢？」「自动判断导入的数据是什么格式的」。同一 payload：由本地续二十七导出的 4 节点记录（Nx57 · 0600be06 + 逻辑工具：数链（强链环） → 删 r1c3:5、r8c1:5 + 填 r2c1=8）。'},
 'import-before.png','import-after.png',
 '把记录 JSON 当题面解析 → 载入成「自定义题目 DIY · 38 给定」：38 个值全变给定，候选/双色网/时间轴全丢（<code>已载入自定义题目 · 38 给定</code>，时间轴只有「开始」）。',
 '自动识别为导出记录 → 回到 Nx57（24 给定、38/81 格、43 候选格），3 组双色网（68 个色框）恢复，时间轴 4 节点：导入记录 → 逻辑工具：数链（强链环）→ 填 r2c1=8；刷新保持。')
aic=pair({'title':'② 异数链（AIC）：点 r3c2:5 + r3c6:2 再点「数链」','detail':'用户 11:11/11:13「r3c2n5 和 r3c6n2 的异数链，好像错误识别成 X 环了，还没有正确触发删数」。Nx57 状态 0600be06（3 组双色网）；正确解 r3c6=2、r3c2=3。'},
 'aic-before.png','aic-after.png',
 'inert「成立但无可排除：X环」——数字 2 的偶环 r3c5/r5c5/r5c6/r3c6；r3c6 候选仍是 <code>2 5 9</code>，0 删数；时间轴无逻辑节点。旧版 X环只看所选候选里有没有环上的数字，r3c6:2 在 2 的 X环上就被当成 X环。',
 'hit「异数链」删 <b>r3c6:5</b>（r3c6 候选 → <code>2 9</code>）；时间轴记「逻辑工具：数链（异数链） → 删 r3c6:5」；AIC 链 r3c2:5–r3c2:3–r3c1:3–r6c1:3–r5c3:3–r5c6:3–r5c6:2–r3c6:2（首尾至少一真 → 删同时看见两端的 r3c6:5）。')
ring=pair({'title':'③ 强链环 8 格 + 3 组双色网：选对就删，不被 inert 挤掉','detail':'用户 10:57「好多都是识别出来了，但是没有正确触发删数」。选区 = r3c1,r3c2,r5c3,r5c6,r6c1,r6c6,r9c2,r9c3（强链环 8 格；另有 3 组双色网 22 格注释）。'},
 'ring-before.png','ring-after.png',
 'inert「成立但无可排除：X环」——旧版把注释格并入选区交给检测器挑最高覆盖实例，inert X环把 active 强链环挤掉；0 删数，r1c3:5/r8c1:5 仍在。',
 'hit「强链环」删 <b>r1c3:5、r8c1:5</b>（两候选消失）；时间轴记「逻辑工具：数链（强链环） → 删 r1c3:5、r8c1:5」；撤销可回。')
hist=pair({'title':'④ 识别到的简化信息进历史记录','detail':'用户 11:11「我希望识别的简化信息也在历史记录里」。场景：Nx25 全标 → 点选 r3c1:9 + r6c3:9 → 数链（X链 + 摩天楼）。另外「成立但无可排除」的识别（真实 X环/成鱼，如 R22 环盘 r4c4:3+r4c4:9）也会写入时间轴（<code>逻辑工具：数链（X环+1） · 成立但无可排除</code>；盘面不变；撤销记「撤销：…」）。'},
 'history-before.png','history-after.png',
 '时间轴块：<code>逻辑工具：数链（X链、摩天楼） → 删 r1c3:9、r4c1:9</code>（完整名单）。',
 '时间轴块改用简化识别信息（与极简标签一致）：<code>逻辑工具：数链（X链+1） → 删 r1c3:9、r4c1:9</code>；详细卡/悬停仍给完整名单。')
upd=pair({'title':'⑤ 「更新」刷新后弹出更新说明面板（实现了什么 / 还没实现什么）','detail':'用户 11:14「“更新”按钮触发的刷新，能不能弹出一个通知面板，说明更新了哪些东西。我想知道究竟实现了什么需求，还有哪些需求没有实现」。用同一 sessionStorage reload 标记模拟「刚点过更新刷新」的到达页。'},
 'update-before.png','update-after.png',
 '只有「已更新到最新版本」确认条（底部），没有更新说明面板；用户看不到这次到底改了什么。',
 '自动弹出「更新说明 · 续二十七」面板：这次实现了（6 条）+ 还没实现/已知限制（4 条）；可关（×/知道了/Esc）、可去更新日志；确认条上加「更新说明：这次更新了什么？」可重开；手工刷新/直接打开不会弹。')
sheet1=f'''<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style></head><body><div class="wrap">
<h1>续二十七 Before / After（1/2）：导入记录（自动识别格式） + 异数链 AIC 误判修复</h1>
<p class="sub">用户 10:41/10:44（导入 / 自动判断格式）、11:11/11:13（异数链 r3c2:5 + r3c6:2 被认成 X环）。Before = 线上续二十六 <code>ffa15627598f</code>（11:12 CST 起）；After = 本地续二十七 <code>c6636df0-dirty</code>（c6636df + 本轮改动）；同一 <code>probe-r27-evidence.mjs</code>、同一盘面/同一操作、1280×900。Before 用同一份用户盘 localStorage 草稿载入（Nx57 · 0600be06）。</p>
{imports}{aic}
<p class="foot">范围：导入只支持经典 9×9（混沌盘/其它变体暂不支持）；导出状态与 .md 回放不含每步状态，导入后时间轴为「开始 → 导入记录」；AIC 只在「数链」里按所选两端候选找最短链（不整盘枚举；同数字端点仍走 X链/摩天楼/XY链）。详见 changelog #r27 与 artifacts/r27-records-and-logic/README.md。</p>
</div></body></html>'''
sheet2=f'''<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style></head><body><div class="wrap">
<h1>续二十七 Before / After（2/2）：强链环选对就删 + 识别信息进历史 + 更新说明面板</h1>
<p class="sub">用户 10:57（好多识别了却没触发删数）、11:11（简化识别信息进历史）、11:14（更新刷新弹说明面板）。Before = 线上续二十六 <code>ffa15627598f</code>；After = 本地续二十七 <code>c6636df0-dirty</code>；同一 <code>probe-r27-evidence.mjs</code>、1280×900。</p>
{ring}{hist}{upd}
<p class="foot">同一轮还修了：只选已填格 r4c8 + 3 组双色网时，数对/鱼/剩余/唯一解不再靠注释凑 inert 说「识别了但没删数」（改 miss；数链/翼仍能从注释命中 active）；X环选中候选必须全是环数字/环格内候选；带鳍鱼漏 1 格仍认（续二十六已上线，本轮纳入端到端/矩阵回归）。测试：矩阵 59/59 active 选区、logicsel 23/23、recordimport 14/14、全量 tool-loop + web/plugin 单测。</p>
</div></body></html>'''
open('/tmp/sudoku-work2/evidence-r27-1.html','w',encoding='utf-8').write(sheet1)
open('/tmp/sudoku-work2/evidence-r27-2.html','w',encoding='utf-8').write(sheet2)
print('html written', len(sheet1), len(sheet2))
