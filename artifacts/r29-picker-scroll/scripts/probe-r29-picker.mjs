import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const args=Object.fromEntries(process.argv.slice(2).reduce((a,v,i,arr)=>{ if(v.startsWith('--')) a.push([v.slice(2), arr[i+1]]); return a; },[]));
const base=args.base, tag=args.tag, out=args.out;
fs.mkdirSync(out,{recursive:true});
const p=await openPage({url:'about:blank',port:17800+Math.floor(Math.random()*40),profile:'/tmp/sudoku-work2/chrome-r29p-'+tag+'-'+Date.now(),w:1280,h:900});
const {c,ev,mouse,child}=p;
const shot=async(name)=>{ const r=await c.send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(out+'/'+name+'.png', Buffer.from(r.data,'base64')); };
const clickAt=async(sel,wait=380)=>{ const r=await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; e.scrollIntoView({block:'center'}); const b=e.getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+b.height/2};})()`); if(!r) throw new Error('missing '+sel); await mouse(r.x,r.y); await sleep(wait); };
const geo=()=>ev(`(()=>{const sc=document.querySelector('[data-web-picker-scroll]'); if(!sc) return null; const sel=document.querySelector('[data-web-picker-card][aria-current="true"]'); const next=document.querySelector('[data-web-picker-card][data-puzzle-id="Nx58"]'); const rr=e=>{if(!e)return null; const b=e.getBoundingClientRect(); return {t:Math.round(b.top),b:Math.round(b.bottom),h:Math.round(b.height)}}; const s=rr(sc), sr=rr(sel), nr=rr(next); return {id:sel&&sel.getAttribute('data-puzzle-id'), scrollTop:Math.round(sc.scrollTop), max:Math.round(sc.scrollHeight-sc.clientHeight), sc:s, sel:sr, next:nr, centerDiff:sr?Math.round((sr.t+sr.b)/2-(s.t+s.b)/2):null, selVisible:!!(sr&&s&&sr.t>=s.t-2&&sr.b<=s.b+2), nextVisible:!!(nr&&s&&nr.t<s.b&&nr.b>s.t), vw:innerWidth, vh:innerHeight, scrollW:document.documentElement.scrollWidth};})()`);
const waitFor=async(sel,ms=16000)=>{ const t0=Date.now(); while(Date.now()-t0<ms){ try{ if(await ev(`!!document.querySelector(${JSON.stringify(sel)})`)) return true }catch(e){} await sleep(220) } throw new Error('timeout waiting '+sel) };
const fresh=async(w=1280,h=900,mobile=false)=>{ await c.send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile}); await c.send('Page.navigate',{url:base+'?p='+Date.now()}); await sleep(2500); await ev(`(()=>{try{localStorage.clear();sessionStorage.clear()}catch(e){}; return true})()`); await c.send('Page.reload',{ignoreCache:true}); await waitFor('[data-web-puzzle-picker]', 18000); await sleep(800); };
await fresh(1280,900,false);
// choose Nx57: open picker, click its card (probe clickAt scrolls card into view)
await clickAt('[data-web-puzzle-picker]',480);
await clickAt('[data-web-picker-card][data-puzzle-id="Nx57"]',1200);
await waitFor('figure [data-sb-value]', 12000); await sleep(900);
const active=await ev(`(document.querySelector('[data-web-puzzle-picker]')||{}).textContent||''`);
// open picker: geometry on open
await clickAt('[data-web-puzzle-picker]',620);
const openG=await geo(); await shot('r29-picker-'+tag);
// close, scroll to top manually? (to make Before deterministic: R28 opens at top by default anyway; also ensure manual scroll top then close/reopen for Before/After consistency)
await clickAt('[data-web-picker-filter="硬核"]',420); const hardG=await geo();
await clickAt('[data-web-picker-filter="宗师"]',420); const zongG=await geo();
await clickAt('[data-web-picker-filter="all"]',460); const allG=await geo();
await clickAt('[data-web-picker-modal] .modal-close',350).catch(async()=>{ await ev(`(()=>{const b=document.querySelector('[data-web-picker-modal] .modal-close'); if(b) b.click(); return true})()`); await sleep(350) });
// mobile
await c.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true}); await sleep(400);
await clickAt('[data-web-puzzle-picker]',700); const mobG=await geo(); await shot('r29-picker-mobile-'+tag);
await ev(`(()=>{const b=document.querySelector('[data-web-picker-modal] .modal-close'); if(b) b.click(); return true})()`); await sleep(300);
const R={tag,base,active,openG,hardG,zongG,allG,mobG};
fs.writeFileSync(out+'/results-'+tag+'.json',JSON.stringify(R,null,1));
console.log(JSON.stringify(R));
try{child.kill()}catch{}; process.exit(0);
