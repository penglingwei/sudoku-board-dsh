import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const args=Object.fromEntries(process.argv.slice(2).reduce((a,v,i,arr)=>{ if(v.startsWith('--')) a.push([v.slice(2), arr[i+1]]); return a; },[]));
const base=args.base, tag=args.tag, out=args.out;
fs.mkdirSync(out,{recursive:true});
const adFull=JSON.parse(fs.readFileSync('/tmp/sudoku-work2/nx57-ad310558-full.json','utf8'));
const p=await openPage({url:'about:blank',port:17400+Math.floor(Math.random()*50),profile:'/tmp/sudoku-work2/chrome-r28e-'+tag+'-'+Date.now(),w:1280,h:900});
const {c,ev,mouse,child}=p;
const shot=async(name)=>{ const r=await c.send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(out+'/'+name+'.png', Buffer.from(r.data,'base64')); };
const clickAt=async(sel,wait=360)=>{ const r=await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; e.scrollIntoView({block:'center'}); const b=e.getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+b.height/2};})()`); if(!r) throw new Error('missing '+sel); await mouse(r.x,r.y); await sleep(wait); };
const read=()=>ev(`(()=>{const q=s=>document.querySelector(s); const qa=s=>[...document.querySelectorAll(s)]; const res=q('figure [data-sb-tool-result]');
 const t=q('[data-web-timer]'), row=t?t.closest('[data-web-timer-row]'):null, card=q('[data-sb-web-right]'), col=q('[data-sb-web-right-col]'), board=q('[data-sb-web-left] [data-sb-board]');
 const rd=e=>e?(()=>{const b=e.getBoundingClientRect(); return {l:Math.round(b.left*100)/100,t:Math.round(b.top*100)/100,r:Math.round(b.right*100)/100,b:Math.round(b.bottom*100)/100,w:Math.round(b.width*100)/100,h:Math.round(b.height*100)/100,cx:Math.round((b.left+b.width/2)*100)/100,cy:Math.round((b.top+b.height/2)*100)/100}})():null;
 return {active:(q('[data-web-puzzle-picker]')||{}).textContent||'', status:(q('.status')||{}).textContent||'', res:res?{st:res.getAttribute('data-sb-tool-status'),matched:res.getAttribute('data-sb-tool-matched'),elim:res.getAttribute('data-sb-tool-elim')||''}:null, blocks:qa('figure [data-sb-history-block]').map(e=>e.getAttribute('data-sb-history-label')), cands:qa('figure [data-sb-candidate]').map(e=>e.getAttribute('data-sb-candidate')),
  timer: rd(t), row: rd(row), rowDir: row?row.getAttribute('data-web-timer-row'):null, card: rd(card), col: rd(col), board: rd(board), inRight: !!(card&&t&&card.contains(t)), inCol: !!(col&&t&&col.contains(t)), scrollH: document.documentElement.scrollHeight, scrollW: document.documentElement.scrollWidth, vw: innerWidth, vh: innerHeight,
  cardStyle: card?(()=>{const s=getComputedStyle(card); return {radius:s.borderRadius,bg:s.backgroundColor,pad:s.padding,oy:s.overflowY}})():null};})()`);
const fresh=async()=>{ await c.send('Page.navigate',{url:base+'?e='+Date.now()}); await sleep(3200); await ev(`(()=>{try{localStorage.clear();sessionStorage.clear()}catch(e){}; return true})()`); await c.send('Page.reload',{ignoreCache:true}); await sleep(3000); };
const importText=async(text)=>{ await clickAt('[data-web-import-open]',350); await ev(`(()=>{const ta=document.querySelector('[data-web-import-textarea]'); const setter=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set; setter.call(ta, ${JSON.stringify(text)}); ta.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`); await sleep(250); await clickAt('[data-web-import-submit]',1300); await sleep(400); };
const results={tag,base,shots:{}};
// 1) timer
await fresh(); let s=await read(); results.timer={timer:s.timer,row:s.row,rowDir:s.rowDir,card:s.card,col:s.col,board:s.board,inRight:s.inRight,inCol:s.inCol,cardStyle:s.cardStyle,scrollH:s.scrollH,scrollW:s.scrollW,vw:s.vw,vh:s.vh}; await shot('r28-timer-'+tag); console.log('timer', JSON.stringify({inRight:s.inRight,inCol:s.inCol,pillCx:s.timer&&s.timer.cx,cardCx:s.card&&s.card.cx,rowB:s.row&&s.row.b,cardT:s.card&&s.card.t,cardH:s.card&&s.card.h,board:s.board&&[s.board.l,s.board.t,s.board.w,s.board.h]}));
// 2) ad310558 skyscraper + wings
await fresh(); await importText(JSON.stringify(adFull)); await clickAt('figure [data-sb-tool="tools"]',360);
for(const k of ['r3c2:5','r9c2:5','r9c9:5','r1c9:5']){ await clickAt(`figure [data-sb-candidate-hit="${k}"]`,150); await sleep(120); }
await sleep(220); await clickAt('figure [data-sb-option="family:chains"]',900); s=await read();
results.skyscraper={active:s.active,res:s.res,blocks:s.blocks,cands:s.cands.length,has_r3c1_5:s.cands.includes('r3c1:5'),has_r9c3_5:s.cands.includes('r9c3:5'),has_r1c3_5:s.cands.includes('r1c3:5')}; await shot('r28-skyscraper-'+tag); console.log('skyscraper', JSON.stringify(results.skyscraper));
// undo chains hit, then reselect 4 cands & wings
await clickAt('[data-sb-undo]',520);
for(const k of ['r3c2:5','r9c2:5','r9c9:5','r1c9:5']){ await clickAt(`figure [data-sb-candidate-hit="${k}"]`,150); await sleep(120); }
await sleep(220); await clickAt('figure [data-sb-option="family:wings"]',900); s=await read();
results.wings={res:s.res,blocks:s.blocks,cands:s.cands.length,has_r1c3_5:s.cands.includes('r1c3:5'),has_r8c1_5:s.cands.includes('r8c1:5')}; await shot('r28-wings-'+tag); console.log('wings', JSON.stringify(results.wings));
// 3) redundancy hidden pair target candidates (Nx25)
await fresh(); await clickAt('figure [data-sb-tool="candidate"]',260); await clickAt('figure [data-sb-option="candidate:fillAll"]',850); await clickAt('figure [data-sb-tool="tools"]',360);
for(const k of ['r3c1:6','r3c2:2']){ await clickAt(`figure [data-sb-candidate-hit="${k}"]`,150); await sleep(120); }
await sleep(220); await clickAt('figure [data-sb-option="family:subsets"]',900); s=await read();
results.redundancy={res:s.res,blocks:s.blocks,cands:s.cands.length,has_r3c1_6:s.cands.includes('r3c1:6'),has_r3c2_2:s.cands.includes('r3c2:2')}; await shot('r28-redundancy-'+tag); console.log('redundancy', JSON.stringify(results.redundancy));
fs.writeFileSync(out+'/results-'+tag+'.json', JSON.stringify(results,null,1));
try{child.kill()}catch{}; process.exit(0);
