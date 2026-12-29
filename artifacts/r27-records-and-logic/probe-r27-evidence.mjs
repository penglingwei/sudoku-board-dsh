import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const args=Object.fromEntries(process.argv.slice(2).reduce((a,v,i,arr)=>{ if(v.startsWith('--')) a.push([v.slice(2), arr[i+1]]); return a; },[]));
const base=args.base; const tag=args.tag; const out=args.out; const isAfter=tag==='after';
fs.mkdirSync(out,{recursive:true});
const recText=fs.readFileSync('/tmp/sudoku-work2/r27-demo-record.json','utf8');
const rec=JSON.parse(recText);
const ls=JSON.parse(fs.readFileSync('/tmp/sudoku-work2/r27-bug2-localstorage.json','utf8'));
const bug2=JSON.parse(fs.readFileSync('/tmp/sudoku-work2/nx57-bug2-state.json','utf8'));
const p=await openPage({url:'about:blank',port:17300+Math.floor(Math.random()*50),profile:'/tmp/sudoku-work2/chrome-r27e-'+tag+'-'+Date.now(),w:1280,h:900});
const {c,ev,mouse,child}=p;
const shot=async(name)=>{ const r=await c.send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(out+'/'+name+'.png', Buffer.from(r.data,'base64')); };
const clickAt=async(sel,wait=360)=>{ const r=await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; e.scrollIntoView({block:'center'}); const b=e.getBoundingClientRect(); const x=b.left+b.width/2,y=b.top+b.height/2; const el=document.elementFromPoint(x,y); return {x,y,ok:!!(el&&el.closest(${JSON.stringify(sel)}))};})()`); if(!r) throw new Error('missing '+sel); await mouse(r.x,r.y); await sleep(wait); };
const safeClick=async(sel,wait=180)=>{ const r=await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; e.scrollIntoView({block:'center'}); const b=e.getBoundingClientRect(); for(const fx of [0.12,0.5,0.88]) for(const fy of [0.12,0.5,0.88]){ const x=b.left+b.width*fx,y=b.top+b.height*fy; const el=document.elementFromPoint(x,y); if(el && el.closest(${JSON.stringify(sel)})) return {x,y}; } return {x:b.left+b.width/2,y:b.top+b.height/2};})()`); if(!r) throw new Error('missing '+sel); await mouse(r.x,r.y); await sleep(wait); };
const clickCellSafe=async(cell)=>{ const r=await ev(`(()=>{const e=document.querySelector('figure [data-cell="${cell}"]'); if(!e) return null; e.scrollIntoView({block:'center'}); const b=e.getBoundingClientRect(); for(const fx of [0.08,0.5,0.92]) for(const fy of [0.08,0.5,0.92]){ const x=b.left+b.width*fx,y=b.top+b.height*fy; const el=document.elementFromPoint(x,y); if(el && !el.closest('[data-sb-candidate-hit]') && !el.closest('[data-sb-value]') && el.closest('[data-cell="${cell}"]')) return {x,y}; } return {x:b.left+5,y:b.top+5};})()`); if(!r) throw new Error('missing cell '+cell); await mouse(r.x,r.y); await sleep(150); };
const clickCand=async(cell,digit)=>{ await safeClick(`figure [data-sb-candidate-hit="${cell}:${digit}"]`,140); };
const clearSel=async()=>{ const en=await ev(`(()=>{const e=document.querySelector('figure [data-sb-option="tool:clear"]'); return !!(e&&!e.disabled)})()`); if(en){ await clickAt('figure [data-sb-option="tool:clear"]',220); } };
const state=()=>ev(`(()=>{const q=s=>document.querySelector(s); const qa=s=>[...document.querySelectorAll(s)]; const res=q('figure [data-sb-tool-result]'); return {active:(q('[data-web-puzzle-picker]')||{}).textContent||'', status:(q('.status')||{}).textContent||'', fb:(q('figure [data-sb-tag-feedback]')||{}).textContent||'', res:res?{st:res.getAttribute('data-sb-tool-status'),matched:res.getAttribute('data-sb-tool-matched'),elim:res.getAttribute('data-sb-tool-elim')||'',text:res.textContent}:null, blocks:qa('figure [data-sb-history-block]').map(e=>e.getAttribute('data-sb-history-label')), steps:q('figure [data-sb-history]')?Number(q('figure [data-sb-history]').getAttribute('data-sb-history-steps')):-1, cands:qa('figure [data-sb-candidate]').map(e=>e.getAttribute('data-sb-candidate')), givens:qa('figure svg text[data-sb-value][data-sb-given]').length, netBoxes:qa('figure [data-sb-two-net]').length, whiteBoxes:qa('figure [data-sb-bilocal-box]').length, notes:!!q('[data-web-update-notes-modal]'), notesTitle:(q('[data-web-update-notes-title]')||{}).textContent||'', notesDone:qa('[data-web-update-notes-list="done"] li').length, notesPending:qa('[data-web-update-notes-list="pending"] li').length, doneBar:!!q('[data-web-update-done]'), noteOpenBtn:!!q('[data-web-update-notes-open]')};})()`);
const results={tag,base,shots:{}};
const fresh=async()=>{ await c.send('Page.navigate',{url:base+'?e='+Date.now()}); await sleep(3200); await ev(`(()=>{try{localStorage.clear();sessionStorage.clear()}catch(e){}; return true})()`); await c.send('Page.reload',{ignoreCache:true}); await sleep(3000); };

// ---------- 1) import record JSON ----------
await fresh();
await clickAt('[data-web-import-open]',350);
await ev(`(()=>{const ta=document.querySelector('[data-web-import-textarea]'); const setter=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set; setter.call(ta, ${JSON.stringify(recText)}); ta.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`); await sleep(250);
await clickAt('[data-web-import-submit]',1300);
await sleep(500);
let s=await state(); results.import={active:s.active,status:s.status,blocks:s.blocks,steps:s.steps,givens:s.givens,netBoxes:s.netBoxes,whiteBoxes:s.whiteBoxes,modal:await ev(`!!document.querySelector('[data-web-import-modal]')`),errs:await ev(`[...document.querySelectorAll('[data-web-import-errors] > div')].map(e=>e.textContent).join(' | ')`)};
await shot('import-'+tag);
fs.writeFileSync(out+'/results.json', JSON.stringify(results,null,1)); console.log('import', JSON.stringify(results.import).slice(0,400));

// ---------- 2) AIC endpoints r3c2:5 + r3c6:2 on bug2 board ----------
await fresh();
await ev(`(()=>{const o=${JSON.stringify(JSON.stringify(ls))}; const d=JSON.parse(o); for(const k of Object.keys(d)) localStorage.setItem(k,d[k]); return true})()`);
await c.send('Page.reload',{ignoreCache:true}); await sleep(3200);
await clickAt('figure [data-sb-tool="tools"]',360);
await clickCand('r3c2',5); await clickCand('r3c6',2); await sleep(250);
await clickAt('figure [data-sb-option="family:chains"]',900);
s=await state(); results.aic={res:s.res,blocks:s.blocks,fb:s.fb,status:s.status,cand_r3c6:await ev(`document.querySelector('figure [data-sb-candidate="r3c6:5"]') ? 'has-5' : 'no-5'`),cands:s.cands.length};
await shot('aic-'+tag);
fs.writeFileSync(out+'/results.json', JSON.stringify(results,null,1)); console.log('aic', JSON.stringify(results.aic).slice(0,420));

// ---------- 3) strong-ring 8 cells + nets ----------
if (isAfter) { // undo the AIC hit to restore candidate state
  await safeClick('[data-sb-undo]',480);
} else {
  // inert: nothing applied; clear candidate selection
  await clearSel();
}
await clearSel();
for (const cell of ['r3c1','r3c2','r5c3','r5c6','r6c1','r6c6','r9c2','r9c3']) await clickCellSafe(cell);
await sleep(260);
const sel=await ev(`[...document.querySelectorAll('figure [data-sb-selection-cell]')].map(e=>e.getAttribute('data-sb-selection-cell'))`);
await clickAt('figure [data-sb-option="family:chains"]',900);
s=await state(); results.ring={sel:sel.slice().sort(),res:s.res,blocks:s.blocks,fb:s.fb,cands:s.cands.length,has_r1c3_5:await ev(`!!document.querySelector('figure [data-sb-candidate="r1c3:5"]')`),has_r8c1_5:await ev(`!!document.querySelector('figure [data-sb-candidate="r8c1:5"]')`)};
await shot('ring-'+tag);
fs.writeFileSync(out+'/results.json', JSON.stringify(results,null,1)); console.log('ring', JSON.stringify(results.ring).slice(0,460));

// ---------- 4) history simplified: Nx25 fillAll + r3c1:9 + r6c3:9 -> chains ----------
await fresh();
await clickAt('figure [data-sb-tool="candidate"]',240);
await clickAt('figure [data-sb-option="candidate:fillAll"]',850);
await clickAt('figure [data-sb-tool="tools"]',340);
await clickCand('r3c1',9); await clickCand('r6c3',9); await sleep(260);
await clickAt('figure [data-sb-option="family:chains"]',900);
s=await state(); results.history={res:s.res,blocks:s.blocks,fb:s.fb,status:s.status};
await ev(`(()=>{const h=document.querySelector('figure [data-sb-history]'); if(h) h.scrollIntoView({block:'center'}); return true})()`); await sleep(350);
await shot('history-'+tag);
fs.writeFileSync(out+'/results.json', JSON.stringify(results,null,1)); console.log('history', JSON.stringify(results.history).slice(0,360));

// ---------- 5) update refresh -> update-notes panel ----------
await fresh();
await ev(`(()=>{try{sessionStorage.setItem('sudoku-board-web:update-reloading:v1','ffa15627598f')}catch(e){}; return true})()`);
await c.send('Page.reload',{ignoreCache:true}); await sleep(3300);
s=await state(); results.update={notes:s.notes,notesTitle:s.notesTitle,notesDone:s.notesDone,notesPending:s.notesPending,doneBar:s.doneBar,noteOpenBtn:s.noteOpenBtn};
await shot('update-'+tag);
fs.writeFileSync(out+'/results.json', JSON.stringify(results,null,1)); console.log('update', JSON.stringify(results.update).slice(0,360));
try{child.kill()}catch{}; process.exit(0);
