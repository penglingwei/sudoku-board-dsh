import { states } from './detect-audit.mjs'
import { detectTechnique } from '/tmp/sudoku-r35/dsh/plugins/sudoku-board/lib/techniques.mjs'
import { runLogicTool } from '/tmp/sudoku-r35/dsh/plugins/sudoku-board/lib/logic-tools.mjs'
const sts=states().filter(s=>s.name.startsWith('fix:')||s.name.startsWith('puz:'))
let ok=0,fail=[]; let multi={ok:0,miss:0,partial:0,bad:[]}
function dedupe(ms){const seen=new Set(),out=[];for(const m of ms){const k=m.patternCells.slice().sort().join(',');if(seen.has(k))continue;seen.add(k);out.push(m)}return out}
for(const st of sts){
 const state={variant:'classic',values:st.values,candidates:st.candidates}
 const inerts=[]
 for(const tech of ['y-wing','xyz-wing']){
  const det=detectTechnique(state,tech,{autoCandidates:'none',includeInert:true})
  for(const m of dedupe((det.matches||[]).filter(x=>x.inert))) inerts.push({tech,m})
  for(const {tech:tt,m} of inerts.filter(x=>x.tech===tech)){
   // don't test patterns that trigger active other wing? just run
   const r=runLogicTool(state,'wings',{strictSelection:true,includeInert:true,autoCandidates:'none',selection:m.patternCells})
   if(r.status==='inert' && r.matchedIds.includes(tech)) ok++; else if(r.status==='hit' && r.eliminations.length){ /* active shorter wing valid: count ok? record separately */ ok++ } else fail.push({st:st.name,tech,pat:m.patternCells,got:r.status,ids:r.matchedIds,el:r.eliminations.map(e=>e.cell+':'+e.digit)})
  }
 }
 // multi inert: first few pairs same/different
 const y=inerts.filter(x=>x.tech==='y-wing').slice(0,5), x=inerts.filter(x=>x.tech==='xyz-wing').slice(0,5)
 for(let i=0;i<y.length;i++)for(let j=i+1;j<y.length;j++){ const a=y[i].m,b=y[j].m; const sel=[...new Set([...a.patternCells,...b.patternCells])]; const r=runLogicTool(state,'wings',{strictSelection:true,includeInert:true,autoCandidates:'none',selection:sel}); if(r.status==='inert'&&r.matchedIds.includes('y-wing')) multi.ok++; else {multi.miss++; if(multi.bad.length<5) multi.bad.push({kind:'y+y',st:st.name,sel,got:r.status,ids:r.matchedIds,el:r.eliminations.map(e=>e.cell+':'+e.digit)})} }
 for(let i=0;i<x.length;i++)for(let j=i+1;j<x.length;j++){ const a=x[i].m,b=x[j].m; const sel=[...new Set([...a.patternCells,...b.patternCells])]; const r=runLogicTool(state,'wings',{strictSelection:true,includeInert:true,autoCandidates:'none',selection:sel}); if(r.status==='inert'&&r.matchedIds.includes('xyz-wing')) multi.ok++; else {multi.miss++; if(multi.bad.length<5) multi.bad.push({kind:'x+x',st:st.name,sel,got:r.status,ids:r.matchedIds,el:r.eliminations.map(e=>e.cell+':'+e.digit)})} }
 for(const a of y)for(const b of x){ const sel=[...new Set([...a.m.patternCells,...b.m.patternCells])]; const r=runLogicTool(state,'wings',{strictSelection:true,includeInert:true,autoCandidates:'none',selection:sel}); if(r.status==='inert'&&r.matchedIds.includes('y-wing')&&r.matchedIds.includes('xyz-wing')) multi.ok++; else {multi.miss++; if(multi.bad.length<5) multi.bad.push({kind:'y+x',st:st.name,sel,got:r.status,ids:r.matchedIds,el:r.eliminations.map(e=>e.cell+':'+e.digit)})} }
}
console.log('single inert Y/XYZ ok',ok,'fail',fail.length); for(const f of fail.slice(0,8)) console.log(' ',JSON.stringify(f).slice(0,240))
console.log('multi inert',multi.ok,'miss',multi.miss); for(const b of multi.bad) console.log(' ',JSON.stringify(b).slice(0,250))
// boundaries
for(const [name,sel,expect] of [['fix:r28-nx57-ad310558-state.json',['r3c2','r9c2','r9c9','r1c9'],'miss'],['fix:r32-wwing-state.json',['r9c9','r3c2','r5c3'],'miss'],['fix:r28-nx57-ad310558-state.json',['r4c8'],'miss']]){
 const st=sts.find(s=>s.name===name); if(!st){console.log('no state',name);continue}
 const r=runLogicTool({variant:'classic',values:st.values,candidates:st.candidates},'wings',{strictSelection:true,includeInert:true,autoCandidates:'none',selection:sel}); console.log('boundary',name,sel.join(','),'=>',r.status,r.matchedIds,expect)
}
