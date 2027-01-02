import { states, peers } from './detect-audit.mjs'
import { detectTechnique } from '/tmp/sudoku-r35/dsh/plugins/sudoku-board/lib/techniques.mjs'
import { runLogicTool } from '/tmp/sudoku-r35/dsh/plugins/sudoku-board/lib/logic-tools.mjs'
const sts=states()
const wingTechs=['y-wing','xyz-wing','w-wing','wxyz-wing']
function dedupe(ms){ const seen=new Set(); const out=[]; for(const m of ms){ const k=(m.inert?'I':'A')+'|'+m.patternCells.slice().sort().join(',')+'|'+m.eliminations.map(e=>e.cell+':'+e.digit).sort().join(',')+'|'+(m.pair?.join(',')||'')+'|'+(m.digit??''); if(seen.has(k))continue; seen.add(k); out.push(m) } return out }
const cats={ allCells:{ok:0,fail:[]}, allCands:{ok:0,fail:[]}, oneCand:{ok:0,fail:[]}, patPlusElim:{ok:0,fail:[]}, twoCells:{ok:0,fail:[]}, inertAllCells:{ok:0,fail:[]} }
function mkState(st){ return {variant:'classic', values:st.values, candidates:st.candidates} }
function rb(st, opt){ return runLogicTool(mkState(st),'wings',Object.assign({strictSelection:true, includeInert:true, autoCandidates:'none'},opt)) }
function hasElims(res, elims){ const set=new Set(res.eliminations.map(e=>e.cell+':'+e.digit)); return elims.every(e=>set.has(e.cell+':'+e.digit)) }
for(const st of sts){
  for(const tech of wingTechs){
    const det=detectTechnique(mkState(st),tech,{autoCandidates:'none',includeInert:true})
    const ms=dedupe(det.matches||[])
    for(const m of ms){
      const pat=m.patternCells.slice().sort(); const inert=!!m.inert
      if(inert){ if(tech!=='wxyz-wing'&&tech!=='w-wing') continue; const r=rb(st,{selection:pat}); if(r.status==='inert' && r.matchedIds.includes(tech)) cats.inertAllCells.ok++; else cats.inertAllCells.fail.push({st:st.name,tech,pat,got:r.status,ids:r.matchedIds,names:r.matchedNames,el:r.eliminations.map(e=>e.cell+':'+e.digit)}); continue }
      let r=rb(st,{selection:pat}); if(r.status==='hit'&&hasElims(r,m.eliminations)) cats.allCells.ok++; else cats.allCells.fail.push({st:st.name,tech,pat,got:r.status,ids:r.matchedIds,names:r.matchedNames,el:r.eliminations.map(e=>e.cell+':'+e.digit),want:m.eliminations.map(e=>e.cell+':'+e.digit)})
      const allC=pat.flatMap(c=>(st.candidates[c]||[]).map(d=>c+':'+d)); r=rb(st,{selectedCandidates:allC}); if(r.status==='hit'&&hasElims(r,m.eliminations)) cats.allCands.ok++; else cats.allCands.fail.push({st:st.name,tech,pat,got:r.status,ids:r.matchedIds,names:r.matchedNames,el:r.eliminations.map(e=>e.cell+':'+e.digit),want:m.eliminations.map(e=>e.cell+':'+e.digit)})
      const oneC=pat.map(c=>c+':'+(st.candidates[c]||[])[0]); r=rb(st,{selectedCandidates:oneC}); if(r.status==='hit'&&hasElims(r,m.eliminations)) cats.oneCand.ok++; else cats.oneCand.fail.push({st:st.name,tech,pat,oneC,got:r.status,ids:r.matchedIds,names:r.matchedNames,el:r.eliminations.map(e=>e.cell+':'+e.digit),want:m.eliminations.map(e=>e.cell+':'+e.digit)})
      const eCells=[...new Set(m.eliminations.map(e=>e.cell))]; r=rb(st,{selection:[...new Set([...pat,...eCells])]}); if(r.status==='hit'&&hasElims(r,m.eliminations)) cats.patPlusElim.ok++; else cats.patPlusElim.fail.push({st:st.name,tech,pat,eCells,got:r.status,ids:r.matchedIds,names:r.matchedNames,el:r.eliminations.map(e=>e.cell+':'+e.digit),want:m.eliminations.map(e=>e.cell+':'+e.digit)})
      for(let i=0;i<pat.length;i++)for(let j=i+1;j<pat.length;j++){ r=rb(st,{selection:[pat[i],pat[j]]}); if(r.status==='hit'&&hasElims(r,m.eliminations)) cats.twoCells.ok++; else cats.twoCells.fail.push({st:st.name,tech,pat,sub:[pat[i],pat[j]],got:r.status,ids:r.matchedIds,names:r.matchedNames,el:r.eliminations.map(e=>e.cell+':'+e.digit),want:m.eliminations.map(e=>e.cell+':'+e.digit)}) }
    }
  }
}
for(const [k,v] of Object.entries(cats)){ console.log('\n== '+k+': ok',v.ok,'fail',v.fail.length); const by={}; for(const f of v.fail){ const key=f.tech+'|'+(f.got)+'|'+(f.ids||[]).join('+'); by[key]=(by[key]||0)+1 } console.log('  by:',JSON.stringify(by)); for(const f of v.fail.slice(0,8)) console.log('  ',JSON.stringify(f).slice(0,300)) }
