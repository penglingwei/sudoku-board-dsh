// Live-after vs local After for R25: 唯一解 family (UR1 real mid-game) + 3×3 logic grid + compact chip.
import fs from 'node:fs';
const A=JSON.parse(fs.readFileSync('/tmp/sudoku-work2/r25-evidence/after-local/results-after.json','utf8'));
const L=JSON.parse(fs.readFileSync('/tmp/sudoku-work2/r25-evidence/live-after/results-live.json','utf8'));
let pass=0, fail=0;
const chk=(name,cond,detail='')=>{ if(cond){pass++; console.log('PASS',name, detail?('— '+detail):'')} else {fail++; console.log('FAIL',name, detail?('— '+detail):'')} };
const near=(a,b,t=2)=>Math.abs(a-b)<=t;
const aU=A.cases.U, lU=L.cases.U;
chk('U1 线上有「唯一解」键；选 UR1 四角 → 命中唯一矩形 1，删 r4c6:2、r4c6:4（r4c6 候选 → 5）', lU.uniqueBtn===true && /命中：唯一矩形 1，删 r4c6:2、r4c6:4/.test(lU.fb) && /r4c6=5/.test(lU.cands||'') && lU.resLabel==='唯一解' && lU.resStatus==='hit' && lU.resMatched==='唯一矩形 1' && lU.clicked===true, JSON.stringify({fb:lU.fb.slice(0,60),cands:lU.cands,label:lU.resLabel,status:lU.resStatus,clicked:lU.clicked}) );
chk('U2 与本地 After 一致（反馈/候选/时间轴/结果卡）', lU.fb===aU.fb && lU.cands===aU.cands && lU.hist===aU.hist && lU.resMatched===aU.resMatched && lU.resStatus===aU.resStatus && lU.sel===aU.sel && lU.clicked===aU.clicked);
chk('U3 3×3 逻辑键（7 键含 unique + ALS；清空所选 1/3 行 + 标签 1/3 行；标签「命中：UR1」）', JSON.stringify(lU.fams)===JSON.stringify(['subsets','chains','wings','fish','remainders','unique','als']) && lU.mini && lU.mini.text==='命中：UR1' && lU.mini.status==='hit' && lU.clear && lU.clear.w<=140 && lU.mini.rect && lU.mini.rect.w<=140 && lU.mini.rect.t===lU.clear.t, JSON.stringify({fams:lU.fams,mini:lU.mini,clear:lU.clear}) );
const aM=A.cases.M, lM=L.cases.M, am=lM, am0=lM.afterClick;
chk('M1 手机 390「唯一解」键可点 → Nx25 全标选 r3c1:9+r6c3:9 唯一解 miss（label 唯一解）', lM.uniqueRes && lM.uniqueRes.label==='唯一解' && lM.uniqueRes.status==='miss' && aM.uniqueRes && lM.uniqueRes.status===aM.uniqueRes.status, JSON.stringify(lM.uniqueRes) );
chk('M2 3×3：7 键 + 清空所选 111px + 标签 111px「命中：X链+1」同一行；详细卡 y 848–1002；点标签滚到 345–499', lM.mini && lM.mini.text==='命中：X链+1' && lM.mini.role==='button' && lM.clear && lM.clear.w===111 && lM.mini.rect.w===111 && lM.mini.rect.t===lM.clear.t && lM.mini.rect.l>lM.clear.r && lM.clear.l>100 && lM.resRect && lM.resRect.t===848 && lM.resRect.b===1002 && lM.scrollY===0 && am0 && am0.scrollY===503 && am0.resRect && am0.resRect.t===345 && am0.resRect.b===499 && am0.mini.text==='命中：X链+1', JSON.stringify({mini:lM.mini&&lM.mini.text,clear:lM.clear&&lM.clear.w,res:lM.resRect,after:am0&&{s:am0.scrollY,r:am0.resRect}}) );
chk('M3 与本地 After 几何一致（±2px）', lM.mini && aM.mini && near(lM.mini.rect.l,aM.mini.rect.l) && near(lM.mini.rect.w,aM.mini.rect.w) && lM.clear && aM.clear && near(lM.clear.w,aM.clear.w) && lM.resRect && aM.resRect && near(lM.resRect.t,aM.resRect.t) && am0 && aM.afterClick && near(am0.scrollY,aM.afterClick.scrollY,4), JSON.stringify({live:{l:lM.mini.rect.l,w:lM.mini.rect.w,c:lM.clear.w,rt:lM.resRect.t},local:{l:aM.mini.rect.l,w:aM.mini.rect.w,c:aM.clear.w,rt:aM.resRect.t}}) );
console.log(`\nTOTAL: ${pass} PASS / ${fail} FAIL`);
process.exit(fail?1:0);
