import base64, json
ROOT='/tmp/sudoku-work2/r28-evidence2'
B=json.load(open(ROOT+'/before/results-before.json',encoding='utf-8')); A=json.load(open(ROOT+'/after/results-after.json',encoding='utf-8'))
SB=json.load(open(ROOT+'/before/solver-before.json',encoding='utf-8')); SA=json.load(open(ROOT+'/after/solver-after.json',encoding='utf-8'))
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
<div class="pair"><div class="col"><div class="tag b">Before · 线上续二十七 <code>10bdc9cb375b</code></div><img src="{b64(ROOT+'/before/'+bimg)}"><div class="note">{bnote}</div></div>
<div class="col"><div class="tag a">After · 本地续二十八 <code>c400ffba5d4a-dirty</code>（计时 c400ffb + 逻辑/求解器/测试改动；同代码树）</div><img src="{b64(ROOT+'/after/'+aimg)}"><div class="note">{anote}</div></div></div></div>'''
tb=B['timer']; ta=A['timer']
timer=pair({'title':'① 计时按钮：从右侧「工具卡片」内右上角移到卡片外上方居中（11:43/11:44 用户）','detail':'用户 11:43「计时按钮贴在工具卡片上面中间，而不是在工具卡片内右上角，白白占一行」→ 11:44 更正「应该贴在右侧『工具卡片』外上面」。1280×900，默认 Nx25，同一场景；Before = 线上续二十七，After = 本地续二十八。'},
 'r28-timer-before.png','r28-timer-after.png',
 f'卡内右上角：药丸中心 x={tb["timer"]["cx"]}，卡片中心 x={tb["card"]["cx"]}（偏右 {round(tb["timer"]["cx"]-tb["card"]["cx"],1)}px），药丸在卡片内（inRight=true），卡片高 {tb["card"]["h"]}px（被按钮行垫高）。',
 f'卡片外上方居中：在右侧工具列 <code>[data-sb-web-right-col]</code> 内、<b>不在卡片内</b>（inRight=false、inCol=true）；药丸中心=卡片中心 x={ta["timer"]["cx"]}（偏差 0）；行底 {ta["row"]["b"]} ≤ 卡片顶 {ta["card"]["t"]}（间隙 8px）；卡片高 {ta["card"]["h"]}px（比 Before 矮 {round(tb["card"]["h"]-ta["card"]["h"],1)}px＝少一行）；棋盘位置/尺寸不变（[52,70,808,808]）；无横向溢出。')
sky=pair({'title':'② 数链：选 r3c2:5 r9c2:5 r9c9:5 r1c9:5（数字 5 的摩天楼）→ 报「摩天楼」只删 r1c3:5，不再报 X链/多删 2 个','detail':'用户 12:17「这个 r3c2n5 r9c2n5 r9c9n5 r1c9n5 的摩天楼，被判定成 X链，简单的技巧被判定成复杂的技巧」。盘面 = Nx57 状态 <code>ad310558</code>（导入状态 JSON 后点选 4 个候选 5 → 点「数链」）。'},
 'r28-skyscraper-before.png','r28-skyscraper-after.png',
 'hit「X链、摩天楼」，删 <b>r1c3:5、r3c1:5、r9c3:5</b>（3 个）；r3c1:5/r9c3:5 被无关 X链 多删；候选 103→100；时间轴记「数链（X链+1） → 删 r1c3:5、r3c1:5、r9c3:5」。',
 'hit「<b>摩天楼</b>」，只删 <b>r1c3:5</b>（1 个）；r3c1:5、r9c3:5 保留（候选 103→102）；时间轴记「逻辑工具：数链（摩天楼） → 删 r1c3:5」。更简单的链型（摩天楼/双线风筝/起重机）能完整解释选区时不再被 X链 替代；选 X链 整条链时仍报 X链。')
wing=pair({'title':'③ 翼：同一摩天楼选区 → 不再拿无关 W 翼顶替，如实「未命中」','detail':'用户 12:17「翼技巧有问题…直接用和被选中候选数无关的 W 翼替代，逻辑工具太越界了」。同一盘面/选区（4 个候选 5）；撤销数链删数后点「翼」。'},
 'r28-wings-before.png','r28-wings-after.png',
 'hit「W-Wing」，删 <b>r1c3:5、r8c1:5</b>；W 翼用的是 r5c3/r9c3/r3c1/r6c1 等<b>没被选中</b>的格，只擦到选中的 r3c2/r9c2 两个 5；时间轴记「翼（W翼） → 删 r1c3:5、r8c1:5」。',
 '<b>未命中（miss）</b>：候选仍 103，r1c3:5/r8c1:5 都保留，不写时间轴；提示可手动删候选。翼要求所选格/候选落在该翼（聚合）模式格或待删里；真 W 翼（选中其 6 格模式）与 XY-Wing 两端仍命中；只点 1 个已填格+双色网仍允许按注释兜底。')
red=pair({'title':'④ 冗余选区（12:02/12:05）：把「要删的候选」也选进来仍命中并只删该技巧的删数','detail':'用户 12:02「他有可能把可以删除的那个候选数也选进来，对不对？我们的工具要有这种冗余性」+ 12:05「不要把和选中的候选数无关的链搞进来删数」。Nx25 全标候选后：点选隐藏数对 4/9 的两个<b>待删候选</b> r3c1:6 + r3c2:2 → 点「数对」。'},
 'r28-redundancy-before.png','r28-redundancy-after.png',
 '未命中（miss）：旧版要求选格/端点，只选待删候选不认；候选仍 231，无时间轴节点（用户只能自己手动删）。',
 'hit「隐性数对」，删 <b>r3c1:6、r3c2:2、r3c2:3、r3c2:6</b>（4 个，含所选的 2 个待删候选）；候选 231→227；时间轴记「逻辑工具：数对（隐性数对） → 删 …」。同批：AIC 两端+待删 r3c6:5 只删 r3c6:5；X链 8 节点+待删 3 候选只删 3（不带强链环 r8c1:5）；AIC+无关 r9c2:3 只删 r3c6:5；强链环+待删 2 候选只删 2；带鳍 X翼/起重机+待删格候选仍报原技巧。')
sol=pair({'title':'⑤ 12:26：写明「逻辑」工具不是数独求解器；求解器另开独立入口（说明 / 手机更多），按题目给定求完整解','detail':'用户 12:26「设定相关程度的单元测试，没识别到就是没识别到，还能手动删除候选数。诚实一点…它不是数独求解器…或者你在右上角二级菜单等地方加上数独求解器吧，然后再次强调这个逻辑工具不是数独求解器」。Before = 线上续二十七说明弹层（无求解器说明/入口）；After = 本地续二十八：说明写明两段话+「打开数独求解器（独立）」按钮；点开为只读完整解弹层（Nx25 示例）。'},
 'r28-solver-before.png','r28-solver-modal-after.png',
 '说明弹层只有原有说明：<b>没有</b>「逻辑工具不是数独求解器」的澄清，也<b>没有</b>求解器入口（想直接看答案只能靠逻辑工具猜/外部求解器）。',
 '说明弹层新增两段：<b>「逻辑」工具不是数独求解器</b>（只按选区识别技巧、没识别到如实报未命中、不替你求解/找下一步）+ <b>数独求解器（独立入口，不是逻辑工具）</b>（按题目给定求完整解、只读可复制、不改盘面、仅经典 9×9）+ 打开按钮；弹层标题/正文再次强调「不是逻辑工具」，显示 81 格完整解（每行每列 1–9，只读），可复制；手机「更多」也有「数独求解器」入口。')
sheet1=f'''<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style></head><body><div class="wrap">
<h1>续二十八 Before / After（1/2）：计时按钮移出卡片外上方居中 + 摩天楼不再被 X链 顶替 + 翼不越界</h1>
<p class="sub">用户 11:43/11:44（计时按钮位置）、12:17（数链把摩天楼认成 X链；翼拿无关 W 翼顶替）。Before = 线上续二十七 <code>10bdc9cb375b</code>（12:19 CST 起）；After = 本地续二十八 <code>c400ffba5d4a-dirty</code>（计时提交 c400ffb + 逻辑/求解器/测试改动；最终代码同树）。同一 <code>probe-r28-evidence.mjs</code>、同一 Chrome 1280×900、同一状态 JSON 导入（ad310558），无 mock。</p>
{timer}{sky}{wing}
<p class="foot">限制：眼下的「相关程度」取严格口径——数链/数对/鱼/翼/环 只按所选格/候选与技巧自身的模式格+待删格对得上的部分判；无关候选不驱动链，选不够/选错就 miss（可手动删候选）；B2「把模式格里所有候选全选」不保证（错数字/无关候选不触发）；AIC 只按端点；真机未手测。详见 changelog #r28 / artifacts/r28-timer-and-redundancy/。</p>
</div></body></html>'''
sheet2=f'''<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style></head><body><div class="wrap">
<h1>续二十八 Before / After（2/2）：冗余选区（把待删候选也选进来）+「逻辑」工具不是求解器 / 独立求解器入口</h1>
<p class="sub">用户 12:02/12:05（选区冗余性、不要把无关链搞进来删数）、12:26（相关程度单测、诚实报 miss、逻辑不是求解器、求解器另开入口）。Before = 线上续二十七 <code>10bdc9cb375b</code>；After = 本地续二十八 <code>c400ffba5d4a-dirty</code>；同一 Chrome 1280×900、同一 Nx25 全标状态/说明弹层。</p>
{red}{sol}
<p class="foot">同批单测：新增 <code>web/test/solver.test.mjs</code>；矩阵 59/59 active + 续二十八相关程度/冗余/摩天楼/翼/起重机/带鳍鱼回归；logicsel 34/34（含 ad310558 摩天楼+翼、隐藏数对错选待删候选、X链+待删候选）；solver 7/7；testdev 37/37；全量 <code>37/37 loops / __R28_CHECKS__ checks</code>。限制：求解器只支持经典 9×9、按给定求完整解、只读不自动填盘（无给定/自定义盘按当前盘面）；逻辑工具不整盘扫描/不自动找下一步；真机触摸未手测。详见 changelog #r28 与 artifacts/r28-timer-and-redundancy/。</p>
</div></body></html>'''
open('/tmp/sudoku-work2/evidence-r28-1.html','w',encoding='utf-8').write(sheet1)
open('/tmp/sudoku-work2/evidence-r28-2.html','w',encoding='utf-8').write(sheet2)
print('html written', len(sheet1), len(sheet2))
