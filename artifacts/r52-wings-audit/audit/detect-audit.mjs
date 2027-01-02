import fs from 'node:fs'
import path from 'node:path'
import { detectTechnique } from '/tmp/sudoku-r35/dsh/plugins/sudoku-board/lib/techniques.mjs'
import { BUILTIN_PUZZLES } from '/tmp/sudoku-r35/web/src/puzzles.js'
import { EXTRA_PUZZLES } from '/tmp/sudoku-r35/web/src/puzzles-extra.js'

const R='/tmp/sudoku-r35'
export const ALL=[]; for(let r=1;r<=9;r++)for(let c=1;c<=9;c++)ALL.push('r'+r+'c'+c)
export function peers(c){const r=+c[1],col=+c[3],s=new Set();for(let i=1;i<=9;i++){s.add('r'+r+'c'+i);s.add('r'+i+'c'+col)}const br=Math.floor((r-1)/3)*3+1,bc=Math.floor((col-1)/3)*3+1;for(let i=0;i<3;i++)for(let j=0;j<3;j++)s.add('r'+(br+i)+'c'+(bc+j));s.delete(c);return s}
export function legal(values){
  const filled=new Set(Object.keys(values).filter(c=>values[c]>=1&&values[c]<=9))
  const byUnit=new Map(); for(const c of ALL) if(filled.has(c)){const d=values[c];for(const p of peers(c)){if(!byUnit.has(p))byUnit.set(p,new Set());byUnit.get(p).add(d)}}
  const cand={}; for(const c of ALL){if(filled.has(c))continue;const s=[];for(let d=1;d<=9;d++){if(!(byUnit.get(c)&&byUnit.get(c).has(d)))s.push(d)};cand[c]=s}
  return cand
}
export function loadFixture(name){ const s=JSON.parse(fs.readFileSync(path.join(R,'web/test/fixtures',name),'utf8')); return s }
export function states(){
  const out=[]
  const files=fs.readdirSync(path.join(R,'web/test/fixtures')).filter(f=>f.endsWith('.json'))
  for(const f of files){ const s=loadFixture(f); if(!s.values||!Object.keys(s.values).length) continue; const vals=s.values; out.push({name:'fix:'+f, values:vals, candidates:s.candidates||legal(vals)}); if(s.candidates) out.push({name:'fixfull:'+f, values:vals, candidates:legal(vals)}) }
  for(const p of [...BUILTIN_PUZZLES,...EXTRA_PUZZLES]) out.push({name:'puz:'+p.id, values:p.givens, candidates:legal(p.givens)})
  return out
}
if(process.argv[1]&&process.argv[1].endsWith('detect-audit.mjs')){
  const sts=states(); console.log('states',sts.length)
  for(const tech of ['y-wing','xyz-wing','w-wing','wxyz-wing']){
    const t0=Date.now(); let total=0, act=0, inert=0, slowest=[]
    for(const st of sts){ const t=Date.now(); const d=detectTechnique({variant:'classic',values:st.values,candidates:st.candidates},tech,{autoCandidates:'none',includeInert:true}); const dt=Date.now()-t; if(dt>300) slowest.push(st.name+':'+dt+'ms'); const ms=d.matches||[]; total+=ms.length; act+=ms.filter(m=>!m.inert).length; inert+=ms.filter(m=>m.inert).length }
    console.log(tech,'total',total,'active',act,'inert',inert,'ms',Date.now()-t0, slowest.slice(0,5).join(' '))
  }
}
