import { states, peers, ALL } from './detect-audit.mjs'
import { detectTechnique } from '/tmp/sudoku-r35/dsh/plugins/sudoku-board/lib/techniques.mjs'
const sts=states()
function bruteWXYZ(st){
  const C=st.candidates; const vals=st.values
  const empty=ALL.filter(c=>!Object.keys(vals).some(k=>vals[k]>=1&&vals[k]<=9&&k===c) && (C[c]||[]).length>=2)
  // fill empty with cands from C (full candidates supplied); if cell absent skip
  const data=new Map(); for(const c of empty){ const ds=[...new Set(C[c]||[])].sort((a,b)=>a-b); if(ds.length<2) continue; data.set(c,new Set(ds)) }
  const cells=[...data.keys()]
  const units=[]; for(let r=1;r<=9;r++){const u=[];for(let c=1;c<=9;c++)u.push('r'+r+'c'+c);units.push(u)}
  for(let c=1;c<=9;c++){const u=[];for(let r=1;r<=9;r++)u.push('r'+r+'c'+c);units.push(u)}
  for(let br=0;br<3;br++)for(let bc=0;bc<3;bc++){const u=[];for(let i=1;i<=3;i++)for(let j=1;j<=3;j++)u.push('r'+(br*3+i)+'c'+(bc*3+j));units.push(u)}
  const inUnit=(arr)=>{ const s=new Set(arr); return units.some(u=>arr.every(c=>u.includes(c))) }
  const union=(arr)=>{ const s=new Set(); for(const c of arr) for(const d of data.get(c)) s.add(d); return [...s].sort((a,b)=>a-b) }
  const m2=[]; for(let i=0;i<cells.length;i++)for(let j=i+1;j<cells.length;j++){ const a=cells[i],b=cells[j]; if(!inUnit([a,b])) continue; const ds=union([a,b]); if(ds.length===3) m2.push({cells:[a,b].sort(),ds}) }
  const m3=[]; for(let i=0;i<cells.length;i++)for(let j=i+1;j<cells.length;j++)for(let k=j+1;k<cells.length;k++){ const a=cells[i],b=cells[j],c=cells[k]; if(!inUnit([a,b,c])) continue; const ds=union([a,b,c]); if(ds.length===4) m3.push({cells:[a,b,c].sort(),ds}) }
  const occ=(g,d)=>g.cells.filter(c=>data.get(c).has(d))
  const restricted=(g1,g2,d)=>{ const a=occ(g1,d),b=occ(g2,d); return a.length>0&&b.length>0&&a.every(x=>b.every(y=>peers(x).has(y))) }
  const out=[]
  const add=(gA,gB)=>{ const common=gA.ds.filter(d=>gB.ds.includes(d)); if(common.length!==2) return; for(const x of common){ if(!restricted(gA,gB,x)) continue; const z=common.find(d=>d!==x); const occA=occ(gA,z),occB=occ(gB,z); const inPat=new Set([...gA.cells,...gB.cells]); const targets=cells.filter(c=>!inPat.has(c)&&data.get(c).has(z)&&occA.every(o=>peers(c).has(o))&&occB.every(o=>peers(c).has(o))); out.push({z,x,pat:[...gA.cells,...gB.cells].sort(),el:targets.map(c=>c+':'+z).sort()}) } }
  for(let i=0;i<m2.length;i++)for(let j=i+1;j<m2.length;j++){ if(m2[i].cells.some(c=>m2[j].cells.includes(c))) continue; if(union([...m2[i].cells,...m2[j].cells]).length!==4) continue; add(m2[i],m2[j]) }
  for(const s of cells.map(c=>({cells:[c],ds:union([c])})) ){ if(s.ds.length!==2) continue; for(const big of m3){ if(big.cells.includes(s.cells[0])) continue; if(union([...s.cells,...big.cells]).length!==4) continue; if(!s.ds.every(d=>big.ds.includes(d))) continue; add(s,big) } }
  return out
}
let tot=0, missing=0, extra=0; const ex=[]
for(const st of sts){
  const brute=bruteWXYZ(st); tot+=brute.length
  const state={variant:'classic',values:st.values,candidates:st.candidates}
  const det=detectTechnique(state,'wxyz-wing',{autoCandidates:'none',includeInert:true})
  const dset=new Set((det.matches||[]).map(m=>m.digit+'|'+m.patternCells.slice().sort().join(',')+'|'+m.eliminations.map(e=>e.cell+':'+e.digit).sort().join(',')))
  const bset=new Set(brute.map(m=>m.z+'|'+m.pat.join(',')+'|'+m.el.join(',')))
  for(const b of bset){ if(!dset.has(b)){ missing++; if(ex.length<6) ex.push({kind:'missing',st:st.name,b}) } }
  for(const d of dset){ if(!bset.has(d)){ extra++; if(ex.length<6) ex.push({kind:'extra',st:st.name,d}) } }
}
console.log('brute total',tot,'missing',missing,'extra',extra); for(const e of ex) console.log(JSON.stringify(e).slice(0,300))
