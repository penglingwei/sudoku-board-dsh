import base64, json
ROOT='/tmp/sudoku-work2/r29-evidence'
B=json.load(open(ROOT+'/before/results-before.json',encoding='utf-8')); A=json.load(open(ROOT+'/after/results-after.json',encoding='utf-8'))
def b64(p): return 'data:image/png;base64,'+base64.b64encode(open(p,'rb').read()).decode()
CSS='''*{box-sizing:border-box}body{margin:0;background:#f4f3ef;color:#1b2330;font-family:-apple-system,'PingFang SC','Heiti SC',sans-serif}
.wrap{width:1320px;padding:20px 26px 24px} h1{font-size:20px;margin:0 0 5px} .sub{font-size:12.5px;color:#4b5563;margin:0 0 10px;line-height:1.55}
.row{background:#fff;border:1px solid #d7d3ca;border-radius:12px;padding:12px 14px 12px;margin:0 0 12px}
h2{font-size:15px;margin:0 0 3px;line-height:1.4} .detail{font-size:12px;color:#4b5563;margin:0 0 8px;line-height:1.5}
.pair{display:flex;gap:14px} .col{flex:1;min-width:0} .tag{font-size:12px;font-weight:700;padding:4px 9px;border-radius:8px;margin-bottom:5px;display:inline-block}
.tag.b{background:#fde8e8;color:#9b1c1c} .tag.a{background:#e3f4ea;color:#14603c} img{width:100%;border:1px solid #d7d3ca;border-radius:9px;display:block}
.note{font-size:11.6px;line-height:1.5;margin-top:5px;color:#374151} .note b{color:#111827}
.foot{font-size:11.6px;color:#4b5563;line-height:1.55;margin-top:2px}'''
def g(v): return {'scrollTop':v.get('scrollTop'),'max':v.get('max'),'selVisible':v.get('selVisible'),'nextVisible':v.get('nextVisible'),'centerDiff':v.get('centerDiff'),'vw':v.get('vw'),'scrollW':v.get('scrollW')}
def pair(row,bimg,aimg,bnote,anote):
    return f'''<div class="row"><h2>{row['title']}</h2><p class="detail">{row['detail']}</p>
<div class="pair"><div class="col"><div class="tag b">Before · 线上续二十八 <code>82a0914a4bc1</code></div><img src="{b64(ROOT+'/before/'+bimg)}"><div class="note">{bnote}</div></div>
<div class="col"><div class="tag a">After · 本地续二十九 <code>82a0914a4bc1-dirty</code>（R28 合并 + 选关定位；与合并后同代码树）</div><img src="{b64(ROOT+'/after/'+aimg)}"><div class="note">{anote}</div></div></div></div>'''
ob=B['openG']; nb=A['openG']; mb=B['mobG']; ma=A['mobG']
desk=pair({'title':'① 桌面 1280×900：当前题 Nx57（硬核 ⑫，列表靠下）→ 打开选关自动停在当前卡片居中，下一题 Nx58 紧接可见','detail':'用户 13:03「选题卡片请展开的时候停在那个当前正在做的卡片这一块，现在我要往下滑很多。这个设计的动机是因为大部分人打开选题卡片是想做下一题」。同一盘面（先选 Nx57）→ 点关卡胶囊打开选关；Before=线上续二十八，After=本地续二十九。'},
 'r29-picker-before.png','r29-picker-after.png',
 f'列表从顶部开始：`scrollTop={ob["scrollTop"]}/{ob["max"]}`，当前卡 Nx57 在滚动视口下方之外（selVisible={str(ob["selVisible"]).lower()}），下一题 Nx58 更不可见（nextVisible={str(ob["nextVisible"]).lower()}）——得往下滑很多才找到当前题。',
 f'自动滚到当前卡：`scrollTop={nb["scrollTop"]}/{nb["max"]}`；当前卡竖直居中（中心差 {nb["centerDiff"]}px、selVisible={str(nb["selVisible"]).lower()}）；下一题 Nx58 就在下面可见（nextVisible={str(nb["nextVisible"]).lower()}）；无横向溢出（scrollW={nb["scrollW"]}≤vw）。')
mob=pair({'title':'② 手机 390×844：同样停在当前卡片居中、下一题可见','detail':'同一盘面 Nx57、同一选关弹层（390×844 真实视口）。Before=线上续二十八，After=本地续二十九。'},
 'r29-picker-mobile-before.png','r29-picker-mobile-after.png',
 f'手机选关也从顶部开始：`scrollTop={mb["scrollTop"]}/{mb["max"]}`，Nx57 在视口外（selVisible={str(mb["selVisible"]).lower()}、nextVisible={str(mb["nextVisible"]).lower()}）。',
 f'手机自动滚到当前卡：`scrollTop={ma["scrollTop"]}/{ma["max"]}`；居中（中心差 {ma["centerDiff"]}px）、Nx58 可见、无横向溢出（scrollW={ma["scrollW"]}≤vw）。')
extra=f'''<div class="row"><h2>③ 筛选联动（After 实测；Before 无此与当前卡联动，均从顶部开始）</h2><p class="detail">同一选关弹层：点「硬核」→ 当前 Nx57 仍在结果里 → 仍停在当前卡居中；点「宗师」→ 当前题不在结果 → 回到列表顶部；切回「全部」→ 重新停在当前卡；手滚到顶后关闭再开 → 仍回到当前卡。</p>
<div class="pair"><div class="col"><div class="tag a">After · 硬核（含当前题）</div><div class="note">scrollTop={A["hardG"]["scrollTop"]}/{A["hardG"]["max"]}；居中差 {A["hardG"]["centerDiff"]}px；Nx58 可见={str(A["hardG"]["nextVisible"]).lower()}。</div></div>
<div class="col"><div class="tag a">After · 宗师（无当前题）</div><div class="note">scrollTop={A["zongG"]["scrollTop"]}/{A["zongG"]["max"]}；无选中卡（id={A["zongG"]["id"]}）→ 列表顶部。</div></div></div>
<div class="pair" style="margin-top:8px"><div class="col"><div class="tag a">After · 切回全部</div><div class="note">scrollTop={A["allG"]["scrollTop"]}/{A["allG"]["max"]}；居中差 {A["allG"]["centerDiff"]}px；Nx58 可见={str(A["allG"]["nextVisible"]).lower()}。</div></div>
<div class="col"><div class="tag b">Before · 线上续二十八</div><div class="note">打开选关始终从顶部（scrollTop=0）；当前题靠下时要手动往下滑。</div></div></div></div>'''
html=f'''<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style></head><body><div class="wrap">
<h1>续二十九 Before / After：选关打开自动停在当前题卡片（居中、下一题可见）</h1>
<p class="sub">用户 13:03「选题卡片请展开的时候停在那个当前正在做的卡片这一块，现在我要往下滑很多。这个设计的动机是因为大部分人打开选题卡片是想做下一题」。Before = 线上续二十八 <code>82a0914a4bc1</code>；After = 本地续二十九 <code>82a0914a4bc1-dirty</code>（R28 合并 + 选关定位；与合并后同代码树）。同一 <code>probe-r29-picker.mjs</code>、同一 Chrome 1280×900 / 390×844、先选 Nx57 再打开选关；无 mock。</p>
{desk}{mob}{extra}
<p class="foot">规则：打开选关或切换筛选时把滚动区定位到当前卡（竖直居中）一次——当前不在筛选结果则回列表顶部，回「全部」重新定位；用户手动滚动不被抢；自定义题不在内置列表时按无当前卡回顶部。不改卡片/筛选/做过/计时/切题/刷新保持。限制：不记住上次筛选（打开先回「全部」）；真机触摸未手测（headless + 单测）。详见 changelog #r29 / artifacts/r29-picker-scroll/。</p>
</div></body></html>'''
open('/tmp/sudoku-work2/evidence-r29-1.html','w',encoding='utf-8').write(html); print('r29 html written', len(html))
