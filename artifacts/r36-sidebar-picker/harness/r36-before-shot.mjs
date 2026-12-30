import fs from 'node:fs'; import { openAgent, sleep } from '/tmp/sudoku-test-agents/harness.mjs';
const pluginDir='/tmp/sudoku-r35/dsh/plugins/sudoku-board/'; const seed=JSON.parse(fs.readFileSync(pluginDir+'seed/current-board.json','utf8'));
const out='/tmp/sudoku-work2/out-r36ui-before'; fs.mkdirSync(out,{recursive:true});
const a=await openAgent({base:'http://127.0.0.1:8821/',tag:'r36before',port:19362,outDir:out});
await a.c.send('Page.navigate',{url:a.base+'?x='+Date.now()}); await sleep(2200);
for(let i=0;i<30;i++){ if(await a.ev('typeof window.__renderSidebar === "function"')) break; await sleep(250); }
await a.ev(`window.__renderSidebar(${JSON.stringify(seed)}, ${JSON.stringify({width:420,height:780})})`); await sleep(1300);
const facts=await a.ev(`(()=>{const q=s=>document.querySelector(s); return {ready:!!q('[data-sb-sidebar="ready"]'), trigger:!!q('[data-sb-puzzle-trigger]'), head:!!q('[data-sb-sidebar-head]'), title:(q('figure')||{}).textContent?q('figure').textContent.slice(0,60):'', errors:window.__errors||[]};})()`);
console.log('BEFORE facts:',JSON.stringify(facts));
await a.shot('r35-sidebar-before'); fs.writeFileSync(out+'/facts.json',JSON.stringify(facts,null,1));
try{a.child.kill()}catch{}; process.exit(0);
