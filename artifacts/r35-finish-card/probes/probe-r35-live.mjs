import fs from 'node:fs';
const base='https://penglingwei.github.io/sudoku-board-dsh/';
const expectVer=(process.env.EXPECT_VERSION||'').trim();
const liveDir='/tmp/sudoku-work2/shots-r35/live-after';
const localDir='/tmp/sudoku-work2/shots-r35/after';
const A='/tmp/sudoku-r35/artifacts/r35-finish-card/';
const out={base,at:new Date().toISOString(),checks:[]};
const ok=(name,cond,detail)=>{out.checks.push({name,ok:!!cond,detail:detail||''}); console.log((cond?'PASS ':'FAIL ')+name+(detail?' — '+detail:''));};
const get=async(url)=>{const r=await fetch(url+'?t='+Date.now(),{headers:{'cache-control':'no-cache'}}); return {status:r.status, text:await r.text()};};
try{
  const ver=JSON.parse((await get(base+'version.json')).text); out.version=ver;
  ok('version.json app/version 存在', ver.app==='sudoku-board-web' && typeof ver.version==='string' && ver.version.length>=10, JSON.stringify(ver));
  if(expectVer) ok('version.json == 期望 '+expectVer, String(ver.version).startsWith(expectVer), ver.version);
  const ch=(await get(base+'changelog.html')).text; const head=await get(base);
  ok('changelog 含 #c35/续三十五/完成卡/我的技巧难度/假设/试填/更高阶', /id="c35"/.test(ch) && /续三十五/.test(ch) && /完成卡/.test(ch) && /我的技巧难度/.test(ch) && /假设 \/ 试填/.test(ch) && /更高阶/.test(ch), 'len '+ch.length);
  ok('changelog 无 __R35 / 待回填 / 占位符', !/__R35|待回填|R35_LIVE/.test(ch), (ch.match(/__R35|待回填|R35_LIVE/g)||[]).slice(0,3).join(','));
  ok('index meta sb-version == version.json', head.text.includes(ver.version), '');
  ok('changelog meta 线上信息已回填（合并后自动部署说明 + version.json/PR/live-after）', /version\.json/.test(ch) && /live-after/.test(ch) && /自动部署/.test(ch), '');
  const lf=JSON.parse(fs.readFileSync(liveDir+'/facts.json','utf8')); const af=JSON.parse(fs.readFileSync(localDir+'/facts.json','utf8'));
  const a=lf.cardA, b=lf.cardB;
  ok('live 80 给定卡：自动弹卡、标题完成、用时 mm:ss、题目难度 SE 1.0 · 入门、我的技巧 1.0 · 入门（唯一余数 1.0）、判定「稳：与标准解难度相当！」、计时已完成冻结', a.cardOpen===true && /完成！/.test(a.title||'') && /^\d{2}:\d{2}$/.test(a.time||'') && a.puzzleDiff==='SE 1.0 · 入门' && a.userDiff==='1.0 · 入门' && (a.chips||[]).includes('唯一余数 1.0') && /与标准解难度相当/.test(a.verdict||'') && /标准难度|相当/.test(a.verdictText||"") && /相当/.test(a.compare||'') && a.finished==='true' && a.state==='已完成', JSON.stringify({t:a.time,p:a.puzzleDiff,u:a.userDiff,v:a.verdict,vt:(a.verdictText||'').slice(0,40),chips:a.chips}));
  ok('live 71 给定卡：先猜+自动1 → 弹卡「硬核挑战成功」、题目 SE 1.3、我的技巧 8.5（假设/试填 8.5 + 自动1 1.0）、更高阶 +7.2、含更简单的路', b.cardOpen===true && /硬核挑战成功/.test(b.title||'') && b.puzzleDiff==='SE 1.3 · 入门' && b.userDiff==='8.5 · 极限' && (b.chips||[]).some(x=>/假设 \/ 试填 8\.5/.test(x)) && (b.chips||[]).some(x=>/自动1（唯一余数） 1\.0/.test(x)) && /挑战成功：你用了更高阶的技巧/.test(b.verdict||'') && /更高阶 \+7\.2/.test(b.compare||'') && /更简单的路/.test(b.verdictText||'') && b.finished==='true' && b.state==='已完成', JSON.stringify({t:b.time,p:b.puzzleDiff,u:b.userDiff,v:b.verdict,cmp:b.compare,chips:b.chips}));
  ok('live 与本地 After 关键读数一致（cardA/cardB）', a.cardOpen===af.cardA.cardOpen && a.puzzleDiff===af.cardA.puzzleDiff && a.userDiff===af.cardA.userDiff && a.verdict===af.cardA.verdict && a.chips.join('|')===af.cardA.chips.join('|') && b.cardOpen===af.cardB.cardOpen && b.puzzleDiff===af.cardB.puzzleDiff && b.userDiff===af.cardB.userDiff && b.verdict===af.cardB.verdict && b.chips.join('|')===af.cardB.chips.join('|'), '');
  fs.writeFileSync(A+'probes/live-after.json', JSON.stringify({version:ver,checks:out.checks},null,1));
}catch(e){ console.error('PROBE ERROR',e); out.error=String(e); }
const fails=out.checks.filter(c=>!c.ok); if(out.error){ fails.push({name:'probe error: '+out.error}); }
console.log(`\nLIVE PROBE: ${out.checks.length-fails.length}/${out.checks.length} PASS`+(fails.length?` — FAIL: ${fails.map(f=>f.name).join(' | ')}`:''));
process.exit(fails.length?1:0);
