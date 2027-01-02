import { states } from './detect-audit.mjs'
import { detectTechnique } from '/tmp/sudoku-r35/dsh/plugins/sudoku-board/lib/techniques.mjs'
import { runLogicTool } from '/tmp/sudoku-r35/dsh/plugins/sudoku-board/lib/logic-tools.mjs'
const sts=states().filter(s=>s.name.startsWith('fix:')||s.name.startsWith('puz:'))
const techs=['x-wing','finned-x-wing','swordfish','finned-swordfish','jellyfish','finned-jellyfish']
function dedupe(ms){const seen=new Set(),out=[];for(const m of ms){const k=m.patternCells.slice().sort().join(',')+'|'+m.eliminations.map(e=>e.cell+':'+e.digit).sort().join(',');if(seen.has(k))continue;seen.add(k);out.push(m)}return out}
const r={cells:{ok:0,fail:[]},plusE:{ok:0,fail:[]},multi:{ok:0,miss:0,partial:0,bad:[]},mixed:{ok:0,miss:0,partial:0,bad:[]}}
for(const st of sts){
 const state={variant:'classic',values:st.values,candidates:st.candidates}
 const act={}
 for(const t of techs){ act[t]=dedupe((detectTechnique(state,t,{autoCandidates:'none',includeInert:true}).matches||[]).filter(m=>!m.inert&&m.eliminations.length)) }
 for(const t of techs){
  for(const m of act[t].slice(0,10)){
   const pat=m.patternCells.slice().sort()
   let x=runLogicTool(state,'fish',{strictSelection:true,includeInert:true,autoCandidates:'none',selection:pat})
   const has=(res,el)=>{const s=new Set(res.eliminations.map(e=>e.cell+':'+e.digit));return el.every(e=>s.has(e.cell+':'+e.digit))}
   if(x.status==='hit'&&has(x,m.eliminations)) r.cells.ok++; else r.cells.fail.push({st:st.name,t,pat,got:x.status,ids:x.matchedIds,el:x.eliminations.map(e=>e.cell+':'+e.digit),want:m.eliminations.map(e=>e.cell+':'+e.digit)})
   const ec=[...new Set(m.eliminations.map(e=>e.cell))]
   x=runLogicTool(state,'fish',{strictSelection:true,includeInert:true,autoCandidates:'none',selection:[...new Set([...pat,...ec])]})
   if(x.status==='hit'&&has(x,m.eliminations)) r.plusE.ok++; else r.plusE.fail.push({st:st.name,t,pat,got:x.status,ids:x.matchedIds})
  }
  // same tech pairs
  for(let i=0;i<Math.min(act[t].length,8);i++)for(let j=i+1;j<Math.min(act[t].length,8);j++){
   const a=act[t][i],b=act[t][j]; const sel=[...new Set([...a.patternCells,...b.patternCells])]
   const want=[...new Map([...a.eliminations,...b.eliminations].map(e=>[e.cell+':'+e.digit,e])).values()]
   const x=runLogicTool(state,'fish',{strictSelection:true,includeInert:true,autoCandidates:'none',selection:sel})
   const got=new Set(x.eliminations.map(e=>e.cell+':'+e.digit)); const miss=want.filter(e=>!got.has(e.cell+':'+e.digit))
   if(x.status==='hit'&&!miss.length) r.multi.ok++; else if(x.status==='hit'){ r.multi.partial++; if(r.multi.bad.length<5) r.multi.bad.push({st:st.name,t,sel,ids:x.matchedIds,miss:miss.map(e=>e.cell+':'+e.digit)}) } else { r.multi.miss++; if(r.multi.bad.length<5) r.multi.bad.push({st:st.name,t,sel,got:x.status,ids:x.matchedIds}) }
  }
 }
 // mixed first 4 per tech
 for(let a=0;a<techs.length;a++)for(let b=a+1;b<techs.length;b++){
  for(const m1 of act[techs[a]].slice(0,4))for(const m2 of act[techs[b]].slice(0,4)){
   const sel=[...new Set([...m1.patternCells,...m2.patternCells])]
   const want=[...new Map([...m1.eliminations,...m2.eliminations].map(e=>[e.cell+':'+e.digit,e])).values()]
   const x=runLogicTool(state,'fish',{strictSelection:true,includeInert:true,autoCandidates:'none',selection:sel})
   const got=new Set(x.eliminations.map(e=>e.cell+':'+e.digit)); const miss=want.filter(e=>!got.has(e.cell+':'+e.digit))
   if(x.status==='hit'&&!miss.length) r.mixed.ok++; else if(x.status==='hit'){ r.mixed.partial++; if(r.mixed.bad.length<5) r.mixed.bad.push({st:st.name,t:techs[a]+'+'+techs[b],sel,ids:x.matchedIds,miss:miss.map(e=>e.cell+':'+e.digit)}) } else { r.mixed.miss++; if(r.mixed.bad.length<5) r.mixed.bad.push({st:st.name,t:techs[a]+'+'+techs[b],sel,got:x.status,ids:x.matchedIds}) }
  }
 }
}
for(const k of ['cells','plusE']){ console.log('==',k,'ok',r[k].ok,'fail',r[k].fail.length); for(const f of r[k].fail.slice(0,5)) console.log(' ',JSON.stringify(f).slice(0,260)) }
for(const k of ['multi','mixed']){ console.log('==',k,'ok',r[k].ok,'miss',r[k].miss,'partial',r[k].partial); for(const f of r[k].bad.slice(0,6)) console.log(' ',JSON.stringify(f).slice(0,260)) }
