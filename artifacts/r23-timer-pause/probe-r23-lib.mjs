import fs from 'node:fs';
import { spawn } from 'node:child_process';
export const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export async function openPage({port=9480, profile='/tmp/sudoku-work2/chrome-prof-hl', url='http://127.0.0.1:8801/', w=1280, h=900}={}) {
  const CHROME='/Users/penglingwei/.cache/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell';
  try{fs.rmSync(profile,{recursive:true,force:true})}catch{}
  const child=spawn(CHROME,['--headless','--disable-gpu','--hide-scrollbars','--no-sandbox','--remote-debugging-port='+port,'--user-data-dir='+profile,'--window-size='+w+','+h,'about:blank'],{stdio:'ignore'});
  let target=null; for(let i=0;i<120&&!target;i++){ try{ const l=await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target=l.find(t=>t.type==='page'&&t.webSocketDebuggerUrl); }catch{} if(!target) await sleep(150); }
  if(!target) throw new Error('no chrome target');
  class C{constructor(ws){this.ws=ws;this.id=0;this.pending=new Map();ws.addEventListener('message',ev=>{const m=JSON.parse(ev.data);if(m.id){const p=this.pending.get(m.id);if(p){this.pending.delete(m.id);m.error?p.reject(new Error(m.error.message)):p.resolve(m.result)}}})}send(method,params={}){const id=++this.id;return new Promise((res,rej)=>{this.pending.set(id,{resolve:res,reject:rej});this.ws.send(JSON.stringify({id,method,params}))})}}
  const ws=new WebSocket(target.webSocketDebuggerUrl); await new Promise(r=>ws.addEventListener('open',r,{once:true})); const c=new C(ws);
  await c.send('Runtime.enable'); await c.send('Page.enable'); await c.send('Network.enable'); await c.send('Network.setCacheDisabled',{cacheDisabled:true});
  const ev=async e=>{const r=await c.send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true,userGesture:true}); if(r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0,300)); return r.result?.value};
  await c.send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});
  const waitBoard=async()=>{ for(let i=0;i<120;i++){ if(await ev(`!!document.querySelector('figure svg[data-sb-svg] [data-cell="r1c1"]')`)) break; await sleep(150);} await sleep(500); };
  const fresh=async()=>{ await ev(`(()=>{try{localStorage.clear()}catch(e){};return true})()`); await c.send('Page.navigate',{url:url+'?x='+Date.now()}); await waitBoard(); };
  const rect=async(sel)=>{ const r=await ev(`(()=>{const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return null; const b=el.getBoundingClientRect(); return {x:b.left,y:b.top,w:b.width,h:b.height,cx:b.left+b.width/2,cy:b.top+b.height/2}})()`); return r };
  const mouse=async(x,y,opts={})=>{ await c.send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y,button:'none'}); await sleep(25); await c.send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1}); await sleep(35); await c.send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',buttons:0,clickCount:1}); await sleep(180); };
  const clickSel=async(sel,{dx=0,dy=0}={})=>{ const r=await rect(sel); if(!r) throw new Error('missing '+sel); await mouse(r.cx+dx, r.cy+dy); };
  // click a board cell at an offset within its rect (default center; corner avoids candidate hits)
  const clickCell=async(cell,{corner=false}={})=>{ const r=await rect(`[data-cell="${cell}"]`); if(!r) throw new Error('missing cell '+cell); let x=r.x+r.w/2, y=r.y+r.h/2; if(corner){ x=r.x+8; y=r.y+8; } await mouse(x,y); };
  const state=async()=>ev(`(()=>{
    const hl=[...document.querySelectorAll('[data-sb-highlight-cell]')].map(e=>({c:e.getAttribute('data-sb-highlight-cell'), k:e.getAttribute('data-sb-highlight')||''}));
    const pressed=[...document.querySelectorAll('[data-sb-options] [aria-pressed="true"]')].map(e=>e.getAttribute('data-sb-option')||e.textContent.trim());
    const opt=[...document.querySelectorAll('[data-sb-options] [data-sb-option]')].map(e=>e.getAttribute('data-sb-option'));
    const selEl=document.querySelector('[data-sb-selected]');
    const fb=document.querySelector('[data-sb-tag-feedback]');
    const note=document.querySelector('[data-sb-toolbar-note]');
    const hist=document.querySelector('[data-sb-history-steps]');
    const active=document.querySelector('[data-sb-toolbar]')?.getAttribute('data-sb-active-tool');
    const vals=[...document.querySelectorAll('[data-sb-value]')].map(e=>e.getAttribute('data-sb-value')+'='+e.textContent.trim());
    const candCount=document.querySelectorAll('[data-sb-candidate-hit]').length;
    return { active, pressed, sel: selEl?selEl.textContent.trim():'', selCount: selEl?selEl.getAttribute('data-sb-selected-count'):'', hlCount:hl.length, hlKeys:[...new Set(hl.map(x=>x.k))], fb: fb?fb.textContent.trim():'', note: note?note.textContent.trim().slice(0,90):'', hist: hist?hist.getAttribute('data-sb-history-steps'):'', vals: vals.join(','), candCount, opts: opt.slice(0,12) };
  })()`);
  return { c, ev, child, ws, fresh, mouse, clickSel, clickCell, rect, state, waitBoard };
}
