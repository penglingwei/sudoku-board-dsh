// Real-Chrome probe for R52 (2027-01-02 11:07 用户「各种翼可能都有问题哦，你都排查一下」): real mouse clicks + DOM reads + screenshots.
// Run: STATES=./states BASE=http://127.0.0.1:8811/ OUT=./after TAG=after node probe-r52.mjs   (ONLY=A,B,... optional; BEFORE dir uses BASE=before server + TAG=before)
import fs from 'node:fs'
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import net from 'node:net'
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms))
let _dbgOut=process.env.OUT||'/tmp/sudoku-r52/shots'
const dbg=(m)=>{ try{ fs.mkdirSync(_dbgOut,{recursive:true}); fs.appendFileSync(join(_dbgOut,'debug.log'), new Date().toISOString()+' '+m+'\n') }catch{} }
function findChrome(){ const cands=[process.env.CHROME_PATH,'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Applications/Chromium.app/Contents/MacOS/Chromium','/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'].filter(Boolean); for(const p of cands){ try{ if(fs.existsSync(p)) return p }catch{} } const cache=join(process.env.HOME||'', '.cache/ms-playwright'); try{ for(const d of fs.readdirSync(cache)){ for(const sub of ['chrome-headless-shell','chrome-mac/Chromium.app/Contents/MacOS/Chromium','chrome-mac/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing']){ const p=join(cache,d,sub); if(fs.existsSync(p)) return p } } }catch{} return null }
function freePort(){ return new Promise((res,rej)=>{ const s=net.createServer(); s.once('error',rej); s.listen(0,'127.0.0.1',()=>{ const p=s.address().port; s.close(()=>res(p)) }) }) }
class CDP { constructor(ws){ this.ws=ws; this.id=1; this.pending=new Map(); ws.addEventListener('message',(ev)=>{ let m; try{m=JSON.parse(ev.data)}catch{return} if(m.id){ const p=this.pending.get(m.id); if(!p) return; this.pending.delete(m.id); if(m.error) p.reject(new Error(m.error.message)); else p.resolve(m.result) } }); this.ready=new Promise((res,rej)=>{ ws.addEventListener('open',()=>res()); ws.addEventListener('error',rej) }) } send(method,params={}){ const id=this.id++; return new Promise((resolve,reject)=>{ this.pending.set(id,{resolve,reject}); this.ws.send(JSON.stringify({id,method,params})) }) } }
async function launch(){ const chrome=findChrome(); if(!chrome) throw new Error('no chrome'); const port=await freePort(); const profile=mkdtempSync(join(tmpdir(),'r52-chrome-')); const child=spawn(chrome,['--headless','--disable-gpu','--hide-scrollbars','--no-first-run','--no-default-browser-check','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--disable-sync','--mute-audio','--remote-debugging-port='+port,'--user-data-dir='+profile,'--window-size=1280,900','about:blank'],{stdio:'ignore'}); let wsUrl=''; for(let i=0;i<80;i++){ await sleep(250); try{ const r=await fetch(`http://127.0.0.1:${port}/json/list`); const arr=await r.json(); const page=arr.find(x=>x.type==='page'); if(page&&page.webSocketDebuggerUrl){ wsUrl=page.webSocketDebuggerUrl; break } }catch{} } if(!wsUrl) throw new Error('devtools not ready'); const ws=new WebSocket(wsUrl); const cdp=new CDP(ws); await cdp.ready; await cdp.send('Page.enable'); await cdp.send('Runtime.enable'); return { child, cdp } }
function makeDriver(cdp, outDir, tag, dbg){
  const ev=async(expression)=>{ const r=await cdp.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true}); if(r.exceptionDetails) throw new Error('eval: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text)); return r.result.value }
  const waitFor=async(expr,ms=12000,label='')=>{ const t=Date.now()+ms; while(Date.now()<t){ try{ if(await ev(expr)) return true }catch{} await sleep(100) } throw new Error('waitFor timeout '+label+' :: '+String(expr).slice(0,90)) }
  const shot=async(name)=>{ const r=await cdp.send('Page.captureScreenshot',{format:'png'}); fs.mkdirSync(outDir,{recursive:true}); fs.writeFileSync(join(outDir,name+'.png'),Buffer.from(r.data,'base64')); return name+'.png' }
  const click=async(sel,mods=0)=>{ const info=await ev(`(()=>{const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return {missing:true}; el.scrollIntoView({block:'center',inline:'center'}); const r=el.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,disabled:!!el.disabled}})()`); if(info.missing) throw new Error('no element '+sel); if(info.disabled) throw new Error('disabled '+sel); for(const type of ['mouseMoved','mousePressed','mouseReleased']) await cdp.send('Input.dispatchMouseEvent',{type,x:info.x,y:info.y,button:type==='mouseMoved'?'none':'left',clickCount:1,modifiers:mods}); await sleep(80) }
  const key=async(k,code)=>{ code=code||(/^[0-9]$/.test(k)?'Digit'+k:(k==='Escape'?'Escape':/^[a-z]$/i.test(k)?'Key'+k.toUpperCase():k)); await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:k,code:code,windowsVirtualKeyCode:k==='Escape'?27:k.toUpperCase().charCodeAt(0),nativeVirtualKeyCode:k==='Escape'?27:k.toUpperCase().charCodeAt(0)}); await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:k,code:code,windowsVirtualKeyCode:k==='Escape'?27:k.toUpperCase().charCodeAt(0),nativeVirtualKeyCode:k==='Escape'?27:k.toUpperCase().charCodeAt(0)}); await sleep(60) }
  const fresh=async(base)=>{ await ev(`(()=>{try{localStorage.clear();sessionStorage.clear()}catch(e){};return true})()`); await cdp.send('Page.navigate',{url:base+'?x='+Date.now()}); await waitFor(`!!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]')`,240000,'board'); await sleep(700) }
  const read=()=>ev(`(()=>{const f=document.querySelector('figure'); if(!f) return null; const q=(s)=>f.querySelector(s); const qa=(s)=>[...f.querySelectorAll(s)]; const res=q('[data-sb-tool-result]'); return { tab:(q('[data-sb-tool][aria-pressed="true"]')||{getAttribute:()=>''}).getAttribute('data-sb-tool')||'', multi:(q('[data-sb-multi-toggle]')||{getAttribute:()=>null}).getAttribute('aria-pressed'), sel:qa('[data-sb-selection-cell]').map(e=>e.getAttribute('data-sb-selection-cell')).sort(), toolCands:qa('[data-sb-tool-cand]').map(e=>e.getAttribute('data-sb-tool-cand')), valuesN:qa('[data-sb-value]').length, candKeys:qa('[data-sb-candidate-hit]').length, unsolvedCands:qa('[data-sb-candidate-hit]').length, fb:((q('[data-sb-tag-feedback]')||{}).textContent||'').trim(), result:res?{status:res.getAttribute('data-sb-tool-status')||'',matched:res.getAttribute('data-sb-tool-matched')||'',elim:res.getAttribute('data-sb-tool-elim')||'',place:res.getAttribute('data-sb-tool-place')||'',exec:res.getAttribute('data-sb-tool-executed')||'',text:(res.textContent||'').replace(/\\s+/g,' ').trim().slice(0,900)}:null, blocks:qa('[data-sb-history-block]').map(e=>e.getAttribute('data-sb-history-label')||''), pat:qa('figure [data-sb-logic-pattern-cell]').length, hasExec:!!q('[data-sb-tool-execute]')}})()`)
  const ensureTools=async()=>{ const d=await read(); if(d.tab!=='tools'){ await click('figure [data-sb-tool="tools"]'); await sleep(200) } const d2=await read(); if(d2.multi!=='true'){ await click('figure [data-sb-multi-toggle]'); await sleep(150) } }
  const clearSel=async()=>{ await key('Escape'); await ensureTools(); await sleep(120) }
  const cellPoint=async(cell)=>{ return ev(`(()=>{const e=document.querySelector('[data-cell="${cell}"]'); if(!e) return null; const b=e.getBoundingClientRect(); const pts=[[b.left+b.width/2,b.top+b.height/2],[b.left+3,b.top+3],[b.left+b.width-3,b.top+3],[b.left+3,b.top+b.height-3],[b.left+b.width-3,b.top+b.height-3],[b.left+b.width/2,b.top+3]]; for(const [x,y] of pts){ const t=document.elementFromPoint(x,y); if(t && !t.closest('[data-sb-candidate-hit]')) return {x,y} } return {x:b.left+b.width/2,y:b.top+b.height/2} })()`) }
  const clickCell=async(cell)=>{ const p=await cellPoint(cell); if(!p) throw new Error('no cell '+cell); await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y,button:'none'}); await cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',clickCount:1}); await cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',clickCount:1}); await sleep(100) }
  const selectCells=async(cells)=>{ await clearSel(); for(const c of cells) await clickCell(c); await sleep(260); for(let a=0;a<3;a++){ const d=await read(); const sel=d.sel||[]; const missing=cells.filter(c=>!sel.includes(c)); if(!missing.length) return; dbg('select retry missing '+missing.join(',')); for(const c of missing){ await clickCell(c); await sleep(200) } await sleep(240) } }
  const importState=async(st)=>{ dbg('imp clearSel'); await clearSel(); dbg('imp clickOpen'); await click('[data-web-import-open]'); dbg('imp waitTa'); await waitFor(`!!document.querySelector('[data-web-import-textarea]')`,5000,'import textarea'); dbg('imp setTa'); await ev(`(()=>{const ta=document.querySelector('[data-web-import-textarea]'); const set=Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set; set.call(ta, ${JSON.stringify(JSON.stringify(st))}); ta.dispatchEvent(new Event('input',{bubbles:true})); return true})()`); await sleep(250); dbg('imp submit'); await click('[data-web-import-submit]'); await sleep(1000); dbg('imp ensure'); await ensureTools(); await sleep(350); dbg('imp done') }
  return { ev, waitFor, shot, click, key, fresh, read, ensureTools, clearSel, selectCells, importState }
}
const base=process.env.BASE||'http://127.0.0.1:8811/'; const out=process.env.OUT||'/tmp/sudoku-r52/shots'; _dbgOut=out; const tag=process.env.TAG||'after'; const stDir=process.env.STATES||new URL('./states', import.meta.url).pathname
const load=(f)=>JSON.parse(fs.readFileSync(join(stDir,f),'utf8'))
const { child, cdp }=await launch(); const { ev, waitFor, shot, click, key, fresh, read, ensureTools, clearSel, selectCells, importState }=makeDriver(cdp,out,tag,dbg)
const facts={base,tag,at:new Date().toISOString()}
const ONLY=(process.env.ONLY||'').toUpperCase(); const want=(k)=>!ONLY||ONLY.includes(k)
const resOf=(r)=>({status:r.status,matched:r.matched,elim:r.elim,place:r.place||'',exec:r.exec||'',text:(r.text||'').replace(/\s+/g,' ').slice(0,420)})
const snap=async(d)=>({...resOf(d.result||{}),blocks:d.blocks.slice(-3),sel:d.sel,toolCands:d.toolCands,candKeys:d.candKeys,pat:d.pat,fb:d.fb,hasExec:d.hasExec})
try{
  await fresh(base); facts.title=await ev('document.title'); facts.version=await ev(`(()=>{const m=document.querySelector('meta[name="sb-version"]'); return m?m.getAttribute('content'):''})()`)
  let d=null
  if(want('A')){
  // A) Nx26 WXYZ 4 cells → 翼
  dbg('A import'); await importState(load('nx26-full.json')); dbg('A imported')
  const dA0=await read(); facts.importedNx26={valuesN:dA0.valuesN,candKeys:dA0.candKeys}
  await selectCells(['r4c6','r5c6','r6c6','r8c6']); dbg('A selected'); await click('figure [data-sb-option="family:wings"]'); await sleep(1100); d=await read(); dbg('A preview read '+JSON.stringify(d.result))
  facts.wxyz4=await snap(d); await shot(tag+'-wxyz4-preview')
  if(d.hasExec){ dbg('A exec click'); await click('[data-sb-tool-execute]'); await sleep(950); dbg('A exec read'); d=await read(); dbg('A exec done '+JSON.stringify(d.result)); facts.wxyz4_exec=await snap(d); await shot(tag+'-wxyz4-exec'); dbg('A shot done') }
  }
  if(want('B')){
  // B) Nx26 two WXYZ (8 cells) → 翼
  dbg('B start'); await selectCells(['r4c1','r4c2','r4c3','r4c6','r1c7','r2c7','r8c7','r9c7']); await click('figure [data-sb-option="family:wings"]'); await sleep(1100); d=await read()
  facts.wxyz_multi=await snap(d); await shot(tag+'-wxyz-multi-preview')
  if(d.hasExec){ await click('[data-sb-tool-execute]'); await sleep(950); d=await read(); facts.wxyz_multi_exec=await snap(d) }
  }
  if(want('C')){
  // C) Nx79 mixed Y + XYZ (6 cells) → 翼
  await importState(load('nx79-full.json'))
  await selectCells(['r4c8','r5c8','r6c8','r2c7','r3c7','r7c7']); await click('figure [data-sb-option="family:wings"]'); await sleep(1100); d=await read()
  facts.y_xyz_mixed=await snap(d); await shot(tag+'-y-xyz-mixed-preview')
  if(d.hasExec){ await click('[data-sb-tool-execute]'); await sleep(950); d=await read(); facts.y_xyz_mixed_exec=await snap(d); await shot(tag+'-y-xyz-mixed-exec') }
  }
  if(want('D')){
  // D) inert Y: R50 fixture r6c1/r7c1/r9c1 → 翼
  await importState(load('nx76-r50.json'))
  await selectCells(['r6c1','r7c1','r9c1']); await click('figure [data-sb-option="family:wings"]'); await sleep(1100); d=await read()
  facts.inert_y=await snap(d); await shot(tag+'-inert-y')
  }
  if(want('E')){
  // E) inert XYZ: ring r1c1/r1c2/r6c1 → 翼
  await importState(load('ring.json'))
  await selectCells(['r1c1','r1c2','r6c1']); await click('figure [data-sb-option="family:wings"]'); await sleep(1100); d=await read()
  facts.inert_xyz=await snap(d); await shot(tag+'-inert-xyz')
  }
  if(want('F')){
  // F) boundary R32 r9c9+r3c2+r5c3 → 翼 miss
  await importState(load('r32-wwing.json'))
  await selectCells(['r9c9','r3c2','r5c3']); await click('figure [data-sb-option="family:wings"]'); await sleep(1100); d=await read()
  facts.r32_boundary=await snap(d); await shot(tag+'-r32-boundary')
  }
  { const fp=join(out,tag+'-facts.json'); if(ONLY && fs.existsSync(fp)){ try{ const old=JSON.parse(fs.readFileSync(fp,'utf8')); for(const k of Object.keys(old)) if(!(k in facts)) facts[k]=old[k] }catch{} } fs.writeFileSync(fp,JSON.stringify(facts,null,1)) } console.log('PROBE DONE',tag,JSON.stringify({version:facts.version,wxyz4:facts.wxyz4,wxyz_multi:facts.wxyz_multi,y_xyz_mixed:facts.y_xyz_mixed,inert_y:facts.inert_y,inert_xyz:facts.inert_xyz,r32_boundary:facts.r32_boundary}))
}catch(e){ console.error('ERR',e&&e.stack||e); try{await shot(tag+'-error')}catch{} }
try{ child.kill('SIGKILL') }catch{}; process.exit(0)
