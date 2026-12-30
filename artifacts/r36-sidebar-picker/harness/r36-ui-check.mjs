import fs from 'node:fs'; import vm from 'node:vm';
import { openAgent, sleep } from '/tmp/sudoku-test-agents/harness.mjs';
import { PUZZLE_CATALOG, PUZZLE_LEVEL_ORDER } from '/tmp/sudoku-r35/dsh/plugins/sudoku-board/lib/puzzle-catalog.mjs';
const TMP='/tmp/sudoku-work2/out-r36ui'; fs.mkdirSync(TMP,{recursive:true});
const pluginDir='/tmp/sudoku-r35/dsh/plugins/sudoku-board/';
// load client in node for stateIds/draft payload
const src=fs.readFileSync(pluginDir+'client.js','utf8'); let definition=null;
vm.runInNewContext(src,{window:{__ModuleLoader__:{load(def){definition=def}}},console});
const mod=definition.factory((n)=>{ if(n==='react') return {createElement:(type,props,...children)=>({type,props:props||{},children})}; if(n==='react-dom') return {createPortal:(c)=>c}; throw new Error('unexpected '+n) });
const T=mod.__test;
const seed=JSON.parse(fs.readFileSync(pluginDir+'seed/current-board.json','utf8'));
const puzzles=PUZZLE_CATALOG.map(p=>({id:p.id,n:p.n,title:p.title,subtitle:p.subtitle,level:p.level,givensCount:p.givensCount,se:p.se,seScore:p.seScore,seLevel:p.seLevel,current:false,
  progress:{filled:p.givensCount,candidates:0,candidateCells:0,hasProgress:false,atInitial:true,edited:false,percent:Math.round(p.givensCount/81*100),saved:false,savedAt:'',stateId:''}}));
const puzzleCards=Object.fromEntries(PUZZLE_CATALOG.map(p=>[p.id,{id:p.id,title:p.title,subtitle:p.subtitle,variant:'classic',givens:p.givens}]));
const nx55=puzzleCards.Nx55, nx56=puzzleCards.Nx56;
const m55=T.parseSpec(JSON.stringify(nx55)); const state55=m55.state.stateId;
const emptyCell=['r1c1','r1c2','r1c3','r1c4','r1c5','r1c6','r1c7','r1c8','r1c9'].find(c=>!(c in nx55.givens));
let ded=T.createEditorState(m55); ded=T.applyEditorAction(ded,{type:'fill',cell:emptyCell,digit:1});
const draftRaw=JSON.stringify(Object.assign(T.buildDraftPayload(state55,ded,{entries:[{label:'开始',state:m55.state,kind:'start'}],current:0}),{savedAt:1000}));
const draftKey=T.draftKey(m55,'sess-ui','sidebar:Nx55');

const a=await openAgent({base:'http://127.0.0.1:8820/',tag:'r36ui',port:19360,outDir:TMP});
const R={}; const log=(k,v)=>{R[k]=v; console.log(k+':',JSON.stringify(v).slice(0,420));};
const ev=(x)=>a.ev(x);
const readSide=()=>ev(`(()=>{const q=(s)=>document.querySelector(s); const t=(s)=>{const e=q(s); return e?e.textContent.replace(/\\s+/g,' ').trim():''}; const st=window.__sidebarState; return {ready:!!q('[data-sb-sidebar="ready"]'), trigger:t('[data-sb-puzzle-trigger]'), currentId:q('[data-sb-puzzle-current]')?q('[data-sb-puzzle-current]').getAttribute('data-sb-puzzle-current'):null, currentText:t('[data-sb-puzzle-current]'), picker:!!q('[data-sb-puzzle-picker]'), cards:document.querySelectorAll('[data-sb-puzzle-card]').length, filters:[...document.querySelectorAll('[data-sb-puzzle-filter]')].map(e=>e.getAttribute('data-sb-puzzle-filter')+'='+e.textContent.trim()+(e.getAttribute('aria-pressed')==='true'?'*':'')), switches:st.puzzleSwitches.map(x=>x&&x.id), clears:st.progressClears.map(x=>x&&x.id), posts:st.posts.length, lastPost:(()=>{const p=st.posts[st.posts.length-1]; return p&&p.state?{puzzle:p.state.puzzle,values:Object.keys(p.state.values||{}).length,cell:${JSON.stringify(emptyCell)},val:p.state.values?p.state.values[${JSON.stringify(emptyCell)}]:undefined,stateId:p.state.stateId}:null})(), currentCard:st.currentCard&&st.currentCard.id, updatedAt:st.updatedAt, errors:window.__errors.slice(0,3)};})()`);
const render=(opts)=>ev(`window.__renderSidebar(${JSON.stringify(seed)}, ${JSON.stringify(Object.assign({width:420,height:780,levels:PUZZLE_LEVEL_ORDER,puzzles,puzzleCards},opts||{}))})`);
const openPicker=async()=>{ await a.clickSel('[data-sb-puzzle-trigger]',{wait:260}); await sleep(420); };
const closePicker=async()=>{ await a.clickSel('[data-sb-puzzle-close]',{wait:240}); await sleep(260); };
try {
  await a.c.send('Page.navigate',{url:a.base+'?x='+Date.now()}); await sleep(1700);
  for(let i=0;i<40;i++){ if(await ev('typeof window.__renderSidebar === "function"')) break; await sleep(250); }
  let rr=await render(); await sleep(500); await a.waitFor('[data-sb-sidebar="ready"]',12000); await sleep(400);
  log('A render', await readSide());
  await openPicker();
  const p0=await ev(`(()=>{const q=(s)=>document.querySelector(s); const cards=[...document.querySelectorAll('[data-sb-puzzle-card]')]; const c55=q('[data-sb-puzzle-card="Nx55"]'); return {picker:!!q('[data-sb-puzzle-picker]'), cards:cards.length, first:cards[0]&&cards[0].getAttribute('data-sb-puzzle-card'), last:cards[cards.length-1]&&cards[cards.length-1].getAttribute('data-sb-puzzle-card'), filters:[...document.querySelectorAll('[data-sb-puzzle-filter]')].map(e=>e.getAttribute('data-sb-puzzle-filter')+':'+e.textContent.trim()+(e.getAttribute('aria-pressed')==='true'?'*':'')), c55: c55?{level:c55.getAttribute('data-sb-puzzle-level'),se:c55.getAttribute('data-sb-puzzle-se'),filled:c55.getAttribute('data-sb-puzzle-filled'),cand:c55.getAttribute('data-sb-puzzle-candidates'),progress:c55.getAttribute('data-sb-puzzle-progress'),text:c55.textContent.replace(/\\s+/g,' ').trim()}:null, random:!!q('[data-sb-puzzle-random]'), count:!!q('[data-sb-puzzle-count]')};})()`);
  log('B picker all', p0); await a.shot('r36-picker-all');
  await a.clickSel('[data-sb-puzzle-filter="硬核"]',{wait:240}); await sleep(300);
  log('C filter 硬核', await ev(`({cards:document.querySelectorAll('[data-sb-puzzle-card]').length, allHard:[...document.querySelectorAll('[data-sb-puzzle-card]')].every(e=>e.getAttribute('data-sb-puzzle-level')==='硬核'), pressed:[...document.querySelectorAll('[data-sb-puzzle-filter][aria-pressed="true"]')].map(e=>e.getAttribute('data-sb-puzzle-filter'))})`));
  await a.shot('r36-picker-hard');
  await a.clickSel('[data-sb-puzzle-filter="中等"]',{wait:240}); await sleep(280);
  log('D filter 中等', await ev(`({cards:document.querySelectorAll('[data-sb-puzzle-card]').length, ids:[...document.querySelectorAll('[data-sb-puzzle-card]')].map(e=>e.getAttribute('data-sb-puzzle-card'))})`));
  await a.clickSel('[data-sb-puzzle-filter="all"]',{wait:240}); await sleep(260);
  // 做过 filter: mark Nx56 hasProgress
  await ev(`(()=>{window.__sidebarState.puzzles=window.__sidebarState.puzzles.map(p=>p.id==='Nx56'?Object.assign({},p,{progress:Object.assign({},p.progress,{filled:30,candidates:12,hasProgress:true,edited:true,percent:37})}):p); return true})()`);
  // real Host /puzzles recomputes progress from saved state; harness stub needs a refresh: close + reopen picker (open triggers refreshCatalog)
  await closePicker(); await openPicker(); await sleep(320);
  await a.clickSel('[data-sb-puzzle-filter="做过"]',{wait:240}); await sleep(340);
  log('E filter 做过', await ev(`({cards:document.querySelectorAll('[data-sb-puzzle-card]').length, ids:[...document.querySelectorAll('[data-sb-puzzle-card]')].map(e=>e.getAttribute('data-sb-puzzle-card')), text:String((document.querySelector('[data-sb-puzzle-card]')||{}).textContent||'').replace(/\\s+/g,' ').trim()})`));
  await a.shot('r36-picker-done');
  await a.clickSel('[data-sb-puzzle-filter="all"]',{wait:240}); await sleep(260);
  // choose Nx55
  await a.clickSel('[data-sb-puzzle-card="Nx55"]',{wait:400}); await sleep(1100);
  log('F switch Nx55', await readSide()); await a.shot('r36-sidebar-nx55');
  // switch to Nx56
  await openPicker(); await a.clickSel('[data-sb-puzzle-card="Nx56"]',{wait:400}); await sleep(1000);
  log('G switch Nx56', await readSide());
  // seed draft for Nx55 (old savedAt) + restoredIds, switch back → draft restored despite new updatedAt (skip stale guard)
  await ev(`localStorage.setItem(${JSON.stringify(draftKey)}, ${JSON.stringify(draftRaw)}); window.__sidebarState.restoredIds=['Nx55']; true`);
  await openPicker(); await a.clickSel('[data-sb-puzzle-card="Nx55"]',{wait:400}); await sleep(1300);
  const restored=await readSide();
  log('H restore Nx55 draft', {currentId:restored.currentId, lastPost:restored.lastPost, errors:restored.errors});
  await a.shot('r36-sidebar-restored');
  // reset (重做) → clear saved base
  await a.clickSel('figure [data-sb-reset]',{wait:520}); await sleep(900);
  const afterReset=await readSide();
  log('I after reset', {clears:afterReset.clears, lastPost:afterReset.lastPost, currentId:afterReset.currentId, errors:afterReset.errors});
  await a.shot('r36-sidebar-after-reset');
  // random pick
  await openPicker(); const beforeRand=(await readSide()).switches.length;
  await a.clickSel('[data-sb-puzzle-random]',{wait:500}); await sleep(900);
  const afterRand=await readSide();
  log('J random', {before:beforeRand, switches:afterRand.switches, currentId:afterRand.currentId, picker:afterRand.picker});
  // esc closes picker
  await openPicker(); await a.c.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27}); await a.c.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27}); await sleep(420);
  log('K esc close', {picker:(await readSide()).picker});
  // narrow 360 width picker fits
  await a.c.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true}); await sleep(300);
  await render({width:360,height:720}); await sleep(700); await openPicker(); await sleep(450);
  log('L narrow picker', await ev(`(()=>{const p=document.querySelector('[data-sb-puzzle-picker]'); const r=p?p.getBoundingClientRect():null; return {picker:!!p, rect:r?{l:Math.round(r.left),r:Math.round(r.right),t:Math.round(r.top),b:Math.round(r.bottom)}:null, vw:innerWidth, vh:innerHeight, sw:document.documentElement.scrollWidth, cards:document.querySelectorAll('[data-sb-puzzle-card]').length};})()`));
  await a.shot('r36-picker-narrow');
  await closePicker();
  log('M close', {picker:(await readSide()).picker});
  fs.writeFileSync(TMP+'/facts.json',JSON.stringify(R,null,1));
  console.log('UI CHECK DONE');
} catch(e) { console.error('UI CHECK ERR', e && e.stack || e); try{await a.shot('r36-error');}catch{}; fs.writeFileSync(TMP+'/facts.json',JSON.stringify(Object.assign({error:String(e&&e.message||e)},R),null,1)); }
try{a.child.kill()}catch{}; process.exit(0);
