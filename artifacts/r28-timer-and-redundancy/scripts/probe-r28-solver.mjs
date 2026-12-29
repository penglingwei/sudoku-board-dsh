import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const args=Object.fromEntries(process.argv.slice(2).reduce((a,v,i,arr)=>{ if(v.startsWith('--')) a.push([v.slice(2), arr[i+1]]); return a; },[]));
const base=args.base, tag=args.tag, out=args.out;
fs.mkdirSync(out,{recursive:true});
const p=await openPage({url:'about:blank',port:17500+Math.floor(Math.random()*40),profile:'/tmp/sudoku-work2/chrome-r28s-'+tag+'-'+Date.now(),w:1280,h:900});
const {c,ev,mouse,child}=p;
const shot=async(name)=>{ const r=await c.send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(out+'/'+name+'.png', Buffer.from(r.data,'base64')); };
const clickAt=async(sel,wait=380)=>{ const r=await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; e.scrollIntoView({block:'center'}); const b=e.getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+b.height/2};})()`); if(!r) throw new Error('missing '+sel); await mouse(r.x,r.y); await sleep(wait); };
await c.send('Page.navigate',{url:base+'?s='+Date.now()}); await sleep(3200); await ev(`(()=>{try{localStorage.clear();sessionStorage.clear()}catch(e){}; return true})()`); await c.send('Page.reload',{ignoreCache:true}); await sleep(3000);
await clickAt('[data-web-help-open]',560);
const help=await ev(`(()=>{const q=s=>document.querySelector(s); const note=q('[data-web-help-logic-note]'), sol=q('[data-web-help-solver-note]'); return {logic:note?note.textContent:'', solver:sol?sol.textContent:'', btn:!!q('[data-web-help-modal] [data-web-solver-open]'), helpOpen:!!q('[data-web-help-modal]')};})()`);
await shot('r28-solver-'+tag);
const r={tag,base,help};
if (help.btn) {
  await clickAt('[data-web-help-modal] [data-web-solver-open]',650);
  const modal=await ev(`(()=>{const q=s=>document.querySelector(s); const g=c=>{const e=q('[data-web-solver-cell="'+c+'"]'); return e?Number(e.textContent):0}; const cells=[...document.querySelectorAll('[data-web-solver-cell]')].map(e=>Number(e.textContent)); return {open:!!q('[data-web-solver-modal]'), helpOpen:!!q('[data-web-help-modal]'), reason:(q('[data-web-solver-reason]')||{}).textContent||'', panel:((q('[data-web-solver-panel]')||{}).innerText||'').slice(0,300), title:(q('[data-web-solver-title]')||{}).textContent||'', note:(q('[data-web-solver-logic-note]')||{}).textContent||'', r1c3:g('r1c3'), r3c6:g('r3c6'), r8c1:g('r8c1'), n:cells.length, values:document.querySelectorAll('figure [data-sb-value]').length};})()`);
  r.modal=modal; await shot('r28-solver-modal-'+tag);
}
fs.writeFileSync(out+'/solver-'+tag+'.json', JSON.stringify(r,null,1)); console.log(JSON.stringify(r).slice(0,700));
try{child.kill()}catch{}; process.exit(0);
