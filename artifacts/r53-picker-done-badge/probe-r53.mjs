// R53 evidence probe: picker 做过/✓/评分 badge geometry + finish-card/timer visibility, across desktop/mobile.
import fs from 'node:fs'
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import net from 'node:net'
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms))
function findChrome(){ for(const p of [process.env.CHROME_PATH,'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Applications/Chromium.app/Contents/MacOS/Chromium'].filter(Boolean)){ try{ if(fs.existsSync(p)) return p }catch{} } return null }
function freePort(){ return new Promise((res,rej)=>{ const s=net.createServer(); s.once('error',rej); s.listen(0,'127.0.0.1',()=>{ const p=s.address().port; s.close(()=>res(p)) }) }) }
class CDP { constructor(ws){ this.ws=ws; this.id=1; this.pending=new Map(); ws.addEventListener('message',(ev)=>{ let m; try{m=JSON.parse(ev.data)}catch{return} if(m.id){ const p=this.pending.get(m.id); if(!p) return; this.pending.delete(m.id); if(m.error) p.reject(new Error(m.error.message)); else p.resolve(m.result) } }); this.ready=new Promise((res,rej)=>{ ws.addEventListener('open',()=>res()); ws.addEventListener('error',rej) }) } send(method,params={}){ const id=this.id++; return new Promise((resolve,reject)=>{ this.pending.set(id,{resolve,reject}); this.ws.send(JSON.stringify({id,method,params})) }) } }
async function launch(){ const chrome=findChrome(); const port=await freePort(); const profile=mkdtempSync(join(tmpdir(),'r53-chrome-')); const child=spawn(chrome,['--headless','--disable-gpu','--hide-scrollbars','--no-first-run','--no-default-browser-check','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--disable-sync','--mute-audio','--remote-debugging-port='+port,'--user-data-dir='+profile,'--window-size=1280,900','about:blank'],{stdio:'ignore'}); let wsUrl=''; for(let i=0;i<80;i++){ await sleep(250); try{ const r=await fetch(`http://127.0.0.1:${port}/json/list`); const arr=await r.json(); const page=arr.find(x=>x.type==='page'); if(page&&page.webSocketDebuggerUrl){ wsUrl=page.webSocketDebuggerUrl; break } }catch{} } if(!wsUrl) throw new Error('devtools not ready'); const ws=new WebSocket(wsUrl); const cdp=new CDP(ws); await cdp.ready; await cdp.send('Page.enable'); await cdp.send('Runtime.enable'); return { child, cdp } }
const base=process.env.BASE||'https://penglingwei.github.io/sudoku-board-dsh/'; const out=process.env.OUT||'/tmp/sudoku-r53/out'; const tag=process.env.TAG||'probe'
const bank=JSON.parse(fs.readFileSync(process.env.BANK||new URL('../../puzzles/hard5-bank.json', import.meta.url).pathname,'utf8')); const nx86=bank.puzzles.find(p=>p.id==='Nx86'); const solRows=Array.isArray(nx86.solutionRows)?nx86.solutionRows:String(nx86.solution).match(/.{9}/g)
const { child, cdp }=await launch()
const ev=async(expression)=>{ const r=await cdp.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true}); if(r.exceptionDetails) throw new Error('eval: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text)); return r.result.value }
const waitFor=async(expr,ms=120000,label='')=>{ const t=Date.now()+ms; while(Date.now()<t){ try{ if(await ev(expr)) return true }catch{} await sleep(120) } throw new Error('waitFor timeout '+label) }
const shot=async(name,clip)=>{ const p={format:'png'}; if(clip) p.clip=Object.assign({scale:1},clip); const r=await cdp.send('Page.captureScreenshot',p); fs.mkdirSync(out,{recursive:true}); fs.writeFileSync(join(out,name+'.png'),Buffer.from(r.data,'base64')) }
const clickAt=async(x,y)=>{ for(const type of ['mouseMoved','mousePressed','mouseReleased']) await cdp.send('Input.dispatchMouseEvent',{type,x,y,button:type==='mouseMoved'?'none':'left',clickCount:1}); await sleep(80) }
const click=async(sel)=>{ const info=await ev(`(()=>{const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return {missing:true}; el.scrollIntoView({block:'center',inline:'center'}); const r=el.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,disabled:!!el.disabled}})()`); if(info.missing) throw new Error('missing '+sel); if(info.disabled) throw new Error('disabled '+sel); await clickAt(info.x,info.y) }
const key=async(k)=>{ const code=/^[0-9]$/.test(k)?'Digit'+k:k; const vk=k.toUpperCase().charCodeAt(0); for(const type of ['keyDown','keyUp']) await cdp.send('Input.dispatchKeyEvent',{type,key:k,code,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk}); await sleep(80) }
const setVp=async(w,h,mobile=false)=>{ await cdp.send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile}); await sleep(450) }
const clickCell=async(cell)=>{ const pt=await ev(`(()=>{const e=document.querySelector('figure [data-cell="${cell}"]'); const b=e.getBoundingClientRect(); const pts=[[b.left+b.width/2,b.top+b.height/2],[b.left+4,b.top+4],[b.left+b.width-4,b.top+4],[b.left+4,b.top+b.height-4],[b.left+b.width-4,b.top+b.height-4]]; for(const [x,y] of pts){ const t=document.elementFromPoint(x,y); if(t && !t.closest('[data-sb-candidate-hit]') && t.closest('[data-cell]')) return {x,y} } return {x:b.left+b.width/2,y:b.top+b.height/2} })()`); await clickAt(pt.x,pt.y) }
const centerCard=(id)=>ev(`(()=>{const card=document.querySelector('[data-web-picker-card][data-puzzle-id="${id}"]'); const sc=document.querySelector('[data-web-picker-scroll]'); if(!card||!sc) return false; const cb=card.getBoundingClientRect(), sb=sc.getBoundingClientRect(); sc.scrollTop=Math.max(0,Math.min(sc.scrollHeight-sc.clientHeight,sc.scrollTop+(cb.top-sb.top)-(sb.height-cb.height)/2)); return true})()`)
const measureCard=(id)=>ev(`(()=>{
  const card=document.querySelector('[data-web-picker-card][data-puzzle-id="${id}"]'); const sc=document.querySelector('[data-web-picker-scroll]'); if(!card) return {missing:true};
  const R=(e)=>{const r=e.getBoundingClientRect(); return {l:Math.round(r.left),t:Math.round(r.top),r:Math.round(r.right),b:Math.round(r.bottom),w:Math.round(r.width),h:Math.round(r.height)}};
  const hit=(e)=>{ if(!e) return null; const b=e.getBoundingClientRect(); const x=b.left+b.width/2,y=b.top+b.height/2; const h=(x>=0&&y>=0&&x<=innerWidth&&y<=innerHeight)?document.elementFromPoint(x,y):null; return {rect:R(e),inVp:x>=0&&y>=0&&x<=innerWidth&&y<=innerHeight,hitSelf:!!h&&(h===e||e.contains(h)),hit:h?h.tagName+'.'+String(h.className).slice(0,30):''} };
  const cr=card.getBoundingClientRect(); const cs=getComputedStyle(card); const pl=parseFloat(cs.paddingLeft)||0, pr=parseFloat(cs.paddingRight)||0, pt=parseFloat(cs.paddingTop)||0, pb=parseFloat(cs.paddingBottom)||0;
  const content={l:cr.left+pl,t:cr.top+pt,r:cr.right-pr,b:cr.bottom-pb}; const contentR={l:Math.round(content.l),t:Math.round(content.t),r:Math.round(content.r),b:Math.round(content.b)};
  const items={}; for(const [k,s] of [['id','.level-card-id'],['check','.level-card-check'],['flag','.level-card-flag'],['scores','.level-card-ratings'],['ux','[data-web-picker-rating-ux]'],['se','[data-web-picker-rating]'],['title','.level-card-title'],['meta','.level-card-meta']]){ const e=card.querySelector(s); if(!e){items[k]=null; continue} const r=e.getBoundingClientRect(); items[k]={...hit(e),text:(e.textContent||'').trim().slice(0,24),inCard:r.left>=cr.left-1&&r.right<=cr.right+1&&r.top>=cr.top-1&&r.bottom<=cr.bottom+1,inContent:r.left>=content.l-1&&r.right<=content.r+1&&r.top>=content.t-1&&r.bottom<=content.b+1}; }
  return {card:R(card),content:contentR,scroll:sc?{top:Math.round(sc.scrollTop),rect:R(sc)}:null,vw:innerWidth,vh:innerHeight,sw:document.documentElement.scrollWidth,attempted:card.getAttribute('data-attempted'),selected:card.getAttribute('aria-current'),items};
})()`)
const setPickerAttempt=async(id)=>{ // opened by caller; ensure attempted by filling one cell? done outside
}
const facts={base,tag,at:new Date().toISOString()}
try{
  await setVp(1280,900,false)
  await cdp.send('Page.navigate',{url:base+'?x='+Date.now()}); await waitFor(`!!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]')`,180000,'board'); await sleep(700)
  facts.version=await ev(`(()=>{const m=document.querySelector('meta[name="sb-version"]'); return m?m.getAttribute('content'):''})()`)
  // pick Nx86 via picker, fill first empty cell with its solution digit -> 做过
  await click('[data-web-puzzle-picker]'); await waitFor(`!!document.querySelector('[data-web-picker-modal]')`,6000,'picker'); await sleep(300); await click('[data-puzzle-id="Nx86"]'); await waitFor(`!document.querySelector('[data-web-picker-modal]')`,6000,'picker closed'); await sleep(650)
  let fc=null; for(let r=0;r<9&&!fc;r++) for(let c=0;c<9&&!fc;c++){ const cell='r'+(r+1)+'c'+(c+1); const g=await ev(`!!document.querySelector('figure [data-sb-given="${cell}"]') || !!document.querySelector('figure [data-sb-value="${cell}"]')`); if(!g) fc={cell,digit:String(solRows[r][c])} }
  await click('figure [data-sb-tool="digit"]'); await sleep(200); await clickCell(fc.cell); await key(fc.digit); await sleep(650)
  await click('[data-web-puzzle-picker]'); await waitFor(`!!document.querySelector('[data-web-picker-modal]')`,6000,'picker2'); await sleep(550)
  for(const [w,h,mobile] of [[1280,900,false],[1024,768,false],[390,844,true],[360,740,true]]){
    await setVp(w,h,mobile); await sleep(450)
    await centerCard('Nx86'); await sleep(360)
    const mm=await measureCard('Nx86'); facts['nx86_'+w]=mm
    const cr=mm.card; const clip={x:Math.max(0,cr.l-8),y:Math.max(0,cr.t-8-(await ev('scrollY'))),width:cr.w+16,height:cr.h+16,scale:w<=390?2:2}
    // scroll container clips card; screenshot clip coordinates are viewport coords
    try{ await shot(`${tag}-nx86-${w}-card`, {x:Math.max(0,cr.l-6),y:Math.max(0,cr.t-6),width:cr.w+12,height:cr.h+12,scale:2}) }catch(e){ facts['cropErr_'+w]=String(e) }
    await shot(`${tag}-picker-${w}`)
    if(w===360){ await centerCard('Nx25'); await sleep(320); facts['nx25_360']=await measureCard('Nx25'); const c2=facts['nx25_360'].card; try{ await shot(`${tag}-nx25-360-card`, {x:Math.max(0,c2.l-6),y:Math.max(0,c2.t-6),width:c2.w+12,height:c2.h+12,scale:2}) }catch{} }
  }
  // close picker → finish state (custom 80-given) at 1280 & 390: timer 完成卡 button + finish modal actions
  await setVp(1280,900,false); await sleep(400); await key('Escape'); await sleep(350)
  await ev(`(()=>{try{localStorage.clear(); return true}catch(e){return false}})()`)
  await cdp.send('Page.navigate',{url:base+'?y='+Date.now()}); await waitFor(`!!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]')`,180000,'board2'); await sleep(600)
  const sol='534678912672195348198342567859761423426853791713924856961537284287419635345286179'
  const rows=[sol.slice(0,9),sol.slice(9,18),sol.slice(18,27),sol.slice(27,36),sol.slice(36,45),sol.slice(45,54),sol.slice(54,63),sol.slice(63,72),sol.slice(72,81)]; rows[0]='.'+rows[0].slice(1)
  await click('[data-web-import-open]'); await waitFor(`!!document.querySelector('[data-web-import-textarea]')`,6000,'import ta'); await ev(`(()=>{const ta=document.querySelector('[data-web-import-textarea]'); const set=Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set; set.call(ta, ${JSON.stringify(rows.join('\n'))}); ta.dispatchEvent(new Event('input',{bubbles:true})); return true})()`); await sleep(250); await click('[data-web-import-submit]'); await sleep(1000)
  await click('figure [data-sb-tool="digit"]'); await sleep(250); await clickCell('r1c1'); await key('5'); await sleep(1100)
  await waitFor(`!!document.querySelector('[data-web-finish-modal]')`,7000,'finish modal'); await click('[data-web-finish-close]'); await sleep(500)
  for(const [w,h,mobile] of [[1280,900,false],[390,844,true]]){
    await setVp(w,h,mobile); await sleep(500)
    facts['finishBar_'+w]=await ev(`(()=>{const q=(s)=>document.querySelector(s); const R=(e)=>{if(!e)return null; const r=e.getBoundingClientRect(); return {l:Math.round(r.left),t:Math.round(r.top),r:Math.round(r.right),b:Math.round(r.bottom),w:Math.round(r.width),h:Math.round(r.height)}}; const btn=q('[data-web-finish-open]'); const timer=q('[data-web-timer]'); let hit=null; if(btn){const b=btn.getBoundingClientRect(); const x=b.left+b.width/2,y=b.top+b.height/2; const h=(x>=0&&y>=0&&x<=innerWidth&&y<=innerHeight)?document.elementFromPoint(x,y):null; hit={inVp:x>=0&&y>=0&&x<=innerWidth&&y<=innerHeight,hitSelf:!!h&&(h===btn||btn.contains(h)),hit:h?h.tagName+'.'+String(h.className).slice(0,36):''}} return {vw:innerWidth,vh:innerHeight,sw:document.documentElement.scrollWidth,finished:timer?timer.getAttribute('data-web-timer-finished'):null,btn:btn?{rect:R(btn),text:(btn.textContent||'').trim(),inTimer:!!(timer&&timer.contains(btn)),hit}:null,timer:R(timer)}})()`)
    await shot(`${tag}-finish-${w}`)
    // re-open finish card modal; capture actions in view (scroll modal if needed)
    await click('[data-web-finish-open]'); await sleep(550)
    await ev(`(()=>{const m=document.querySelector('[data-web-finish-card]'); if(m) m.scrollTop=m.scrollHeight; return true})()`); await sleep(260)
    facts['finishModal_'+w]=await ev(`(()=>{const m=document.querySelector('[data-web-finish-card]'); if(!m) return {open:false}; const R=(e)=>{const r=e.getBoundingClientRect(); return {l:Math.round(r.left),t:Math.round(r.top),r:Math.round(r.right),b:Math.round(r.bottom)}}; const btns=[...m.querySelectorAll('button')].filter(e=>/分享战绩|关闭/.test(e.textContent||'')).map(e=>{const r=e.getBoundingClientRect(); const x=r.left+r.width/2,y=r.top+r.height/2; const h=(x>=0&&y>=0&&x<=innerWidth&&y<=innerHeight)?document.elementFromPoint(x,y):null; return {text:(e.textContent||'').trim(),rect:R(e),inVp:x>=0&&y>=0&&x<=innerWidth&&y<=innerHeight,hit:!!h&&(h===e||e.contains(h))}}); return {open:true,modal:R(m),scroll:{top:Math.round(m.scrollTop),sh:m.scrollHeight,ch:m.clientHeight},btns}})()`)
    if(mobile) await shot(`${tag}-finish-${w}-modal`)
    if(await ev(`!!document.querySelector('[data-web-finish-close]')`)){ await click('[data-web-finish-close]'); await sleep(450) }
  }
  fs.writeFileSync(join(out,tag+'-facts.json'),JSON.stringify(facts,null,1)); console.log('R53 PROBE DONE',tag,facts.version,JSON.stringify({nx86_1280:facts.nx86_1280.items,nx86_390:facts.nx86_390.items,nx25_360:facts.nx25_360.items,finishBar_1280:facts.finishBar_1280,finishBar_390:facts.finishBar_390},null,1).slice(0,2600))
}catch(e){ console.error('ERR',e&&e.stack||e); try{await shot(tag+'-error')}catch{} }
try{ child.kill('SIGKILL') }catch{}; process.exit(0)
