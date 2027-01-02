import { states } from './detect-audit.mjs'
import { detectTechnique } from '/tmp/sudoku-r35/dsh/plugins/sudoku-board/lib/techniques.mjs'
import { runLogicTool } from '/tmp/sudoku-r35/dsh/plugins/sudoku-board/lib/logic-tools.mjs'
const sts=states().filter(s=>s.name.startsWith('fix:')||s.name.startsWith('puz:'))
const techs=['y-wing','xyz-wing','wxyz-wing','w-wing']
const mk=st=>({variant:'classic',values:st.values,candidates:st.candidates})
function dedupe(ms){ const seen=new Set(); const out=[]; for(const m of ms){ const k=(m.inert?'I':'A')+'|'+m.patternCells.slice().sort().join(',')+'|'+m.eliminations.map(e=>e.cell+':'+e.digit).sort().join(','); if(seen.has(k))continue; seen.add(k); out.push(m) } return out }
const same={}; for(const t of techs) same[t]={ok:0,miss:0,partial:0,ex:[]}
const mixed={}
for(const st of sts){
  const state=mk(st); const act={}
  for(const t of techs) act[t]=dedupe((detectTechnique(state,t,{autoCandidates:'none',includeInert:true}).matches||[]).filter(m=>!m.inert))
  for(const t of techs){
    const arr=act[t]
    for(let i=0;i<arr.length;i++)for(let j=i+1;j<arr.length;j++){
      const a=arr[i],b=arr[j]
      const sel=[...new Set([...a.patternCells,...b.patternCells])]
      const want=[...new Map([...a.eliminations,...b.eliminations].map(e=>[e.cell+':'+e.digit,e])).values()]
      const r=runLogicTool(state,'wings',{strictSelection:true,includeInert:true,autoCandidates:'none',selection:sel})
      const got=new Set(r.eliminations.map(e=>e.cell+':'+e.digit)); const missing=want.filter(e=>!got.has(e.cell+':'+e.digit))
      if(r.status==='hit'&&!missing.length) same[t].ok++; else if(r.status==='hit'){ same[t].partial++; if(same[t].ex.length<3) same[t].ex.push({st:st.name,sel,ids:r.matchedIds,missing:missing.map(e=>e.cell+':'+e.digit),got:r.eliminations.map(e=>e.cell+':'+e.digit)}) } else { same[t].miss++; if(same[t].ex.length<3) same[t].ex.push({st:st.name,sel,got:r.status,ids:r.matchedIds}) }
    }
  }
  for(let x=0;x<techs.length;x++)for(let y=x+1;y<techs.length;y++){
    const t1=techs[x],t2=techs[y]; const key=t1+'+'+t2; mixed[key]??={ok:0,miss:0,partial:0,ex:[]}
    for(const a of act[t1].slice(0,12))for(const b of act[t2].slice(0,12)){
      const sel=[...new Set([...a.patternCells,...b.patternCells])]
      const want=[...new Map([...a.eliminations,...b.eliminations].map(e=>[e.cell+':'+e.digit,e])).values()]
      const r=runLogicTool(state,'wings',{strictSelection:true,includeInert:true,autoCandidates:'none',selection:sel})
      const got=new Set(r.eliminations.map(e=>e.cell+':'+e.digit)); const missing=want.filter(e=>!got.has(e.cell+':'+e.digit))
      if(r.status==='hit'&&!missing.length) mixed[key].ok++; else if(r.status==='hit'){ mixed[key].partial++; if(mixed[key].ex.length<2) mixed[key].ex.push({st:st.name,sel,ids:r.matchedIds,missing:missing.map(e=>e.cell+':'+e.digit),got:r.eliminations.map(e=>e.cell+':'+e.digit)}) } else { mixed[key].miss++; if(mixed[key].ex.length<2) mixed[key].ex.push({st:st.name,sel,got:r.status,ids:r.matchedIds}) }
    }
  }
}
console.log('== same'); for(const t of techs){ const s=same[t]; console.log(t,'ok',s.ok,'miss',s.miss,'partial',s.partial); for(const e of s.ex) console.log('  ',JSON.stringify(e).slice(0,260)) }
console.log('\n== mixed'); for(const [k,s] of Object.entries(mixed)){ console.log(k,'ok',s.ok,'miss',s.miss,'partial',s.partial); for(const e of s.ex) console.log('  ',JSON.stringify(e).slice(0,260)) }
