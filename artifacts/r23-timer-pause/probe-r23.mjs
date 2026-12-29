// 续二十三 Before/After probe：暂停=灰盘+中间「▶ 继续」+ 退到后台自动暂停（visibilitychange/freeze）
// Before = 线上 R22（e31ed50313bb / app R22）；After = R23 本地。同脚本/同场景/同视口/同初始盘面。
import fs from 'node:fs';
import { openPage, sleep } from './probe-r23-lib.mjs';
const base = process.argv[2];
const outDir = process.argv[3];
const tag = process.argv[4] || 'after';
fs.mkdirSync(outDir, { recursive: true });
const port = 14800 + Math.floor(Math.random() * 300);
const p = await openPage({ url: 'about:blank', port, profile: '/tmp/sudoku-work2/chrome-r23-' + tag + '-' + Date.now(), w: 1280, h: 900 });
const { c, ev, waitBoard } = p;
const viewport = async (w, h) => { await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 960 }); await sleep(700); };
const shot = async (name) => { const r = await c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(outDir + '/' + name + '.png', Buffer.from(r.data, 'base64')); };
const waitFor = async (expr, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(expr)) return true; await sleep(220); } return false };
const clickSel = async (sel, tries = 15) => { for (let i = 0; i < tries; i++) { const r = await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const b=e.getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+b.height/2,w:b.width,h:b.height}})()`); if (r && r.w > 0) { await p.mouse(r.x, r.y); await sleep(280); return true } await sleep(280) } throw new Error('missing ' + sel) };
const clickPoint = async (x, y) => { await p.mouse(x, y); await sleep(280) };
const read = async () => await ev(`(() => {
  const q=(s,r=document)=>r.querySelector(s);
  const rc=(e)=>{ if(!e) return null; const b=e.getBoundingClientRect(); return {l:Math.round(b.left),t:Math.round(b.top),r:Math.round(b.right),b:Math.round(b.bottom),w:Math.round(b.width),h:Math.round(b.height),cx:Math.round(b.left+b.width/2),cy:Math.round(b.top+b.height/2)} };
  const rgb=(s)=>{const m=String(s||'').match(/rgba?\\(([^)]+)\\)/); if(!m) return null; const a=m[1].split(',').map(x=>Number(x.trim())); return {r:a[0],g:a[1],b:a[2],a:a.length>3?a[3]:1}};
  const lum=(c0)=>{const f=(v)=>{v/=255; return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)}; return 0.2126*f(c0.r)+0.7152*f(c0.g)+0.0722*f(c0.b)};
  const contrast=(a,b)=>{const x=rgb(a),y=rgb(b); if(!x||!y) return 0; const l1=lum(x),l2=lum(y); return Math.round(((Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05))*100)/100};
  const timer=q('[data-web-timer]'), ov=q('[data-web-timer-paused-overlay]'), left=q('[data-sb-web-left]'), board=q('[data-sb-web-left] [data-sb-board]'), btn=q('.timer-paused-resume'), host=q('[data-web-board-host]'), st=q('.status');
  const cs=btn?getComputedStyle(btn):null, ocs=ov?getComputedStyle(ov):null, bcs=board?getComputedStyle(board):null;
  return {
    vw:innerWidth, sw:document.documentElement.scrollWidth, path:location.pathname,
    paused: timer ? timer.getAttribute('data-web-timer-paused')==='true' : null, sec: timer ? Number(timer.getAttribute('data-web-timer-seconds')) : null,
    timerText: timer ? timer.textContent.replace(/\\s+/g,' ').trim() : '', timerAria: q('[data-web-timer-toggle]')?.getAttribute('aria-label')||'',
    ov: rc(ov), left: rc(left), board: rc(board), btn: rc(btn), btnText: btn?btn.textContent.replace(/\\s+/g,'').trim():'',
    btnBg: cs?cs.backgroundColor:null, btnColor: cs?cs.color:null, btnContrast: cs?contrast(cs.backgroundColor, cs.color):0, btnFs: cs?cs.fontSize:null, btnRadius: cs?cs.borderRadius:null,
    ovBg: ocs?ocs.backgroundColor:null, ovCursor: ocs?ocs.cursor:null,
    filter: bcs?bcs.filter:'none', hostClass: host?host.className:'', hostPaused: host?host.getAttribute('data-web-timer-paused'):null,
    overlayFocused: !!ov && document.activeElement===ov,
    status: st?st.textContent:'', sel: q('[data-sb-selected]')?.textContent||'',
    valuesText: [...document.querySelectorAll('figure [data-sb-value]')].map(e=>e.getAttribute('data-sb-value')+'='+e.textContent.trim()).join(','),
    candCount: document.querySelectorAll('figure [data-sb-candidate-hit]').length,
  }
})()`);
const setHidden = (hidden) => ev(`(() => { try { Object.defineProperty(document,'hidden',{configurable:true,get:()=>${hidden}}); Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>${hidden ? "'hidden'" : "'visible'"} }); document.dispatchEvent(new Event('visibilitychange')); return true } catch(e){ return String(e) } })()`);
const restoreVis = () => ev(`(() => { try { delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); return true } catch(e){ return String(e) } })()`);
let appVersion = ''
try { const vj = await (await fetch(base + 'version.json?t=' + Date.now())).json(); appVersion = String(vj.version || '') } catch { /* ignore */ }
const results = { tag, base, appVersion, generatedAt: new Date().toISOString() };

await viewport(1280, 900);
await c.send('Page.navigate', { url: base + 'v2/?t=' + Date.now() });
await sleep(3200);
if (!(await waitFor(`!!document.querySelector('[data-sb-web-left]') && !!document.querySelector('[data-web-timer]')`, 30000))) {
  await c.send('Page.navigate', { url: base + 'v2/?t=' + Date.now() }); await sleep(3500);
  if (!(await waitFor(`!!document.querySelector('[data-sb-web-left]') && !!document.querySelector('[data-web-timer]')`, 30000))) throw new Error('app never mounted');
}
await sleep(900);
let d = await read(); results.initial = { paused: d.paused, sec: d.sec, ov: !!d.ov, filter: d.filter, host: d.hostClass };

// A. manual pause
await clickSel('[data-web-timer-toggle]'); await sleep(650);
d = await read(); results.desktopPaused = { paused: d.paused, sec: d.sec, timerText: d.timerText, timerAria: d.timerAria, ov: d.ov, left: d.left, board: d.board, btn: d.btn, btnText: d.btnText, btnBg: d.btnBg, btnColor: d.btnColor, btnContrast: d.btnContrast, btnFs: d.btnFs, btnRadius: d.btnRadius, ovBg: d.ovBg, ovCursor: d.ovCursor, filter: d.filter, host: d.hostClass, focused: d.overlayFocused, status: d.status, valuesText: d.valuesText, sel: d.sel };
await shot('d-paused');
await sleep(2200);
const p2 = await read(); results.desktopPausedAfter2s = { paused: p2.paused, sec: p2.sec, ov: !!p2.ov };
// click the board center (in R23 = overlay continue button; in R22 = board cell click)
const ctr = results.desktopPaused.left ? { x: results.desktopPaused.left.cx, y: results.desktopPaused.left.cy } : { x: 456, y: 497 };
await clickPoint(ctr.x, ctr.y); await sleep(800);
d = await read(); results.desktopClickCenter = { paused: d.paused, sec: d.sec, ov: d.ov, filter: d.filter, sel: d.sel, valuesText: d.valuesText, status: d.status, timerAria: d.timerAria };
await shot('d-after-center-click');
// normalize to running for the background test
if (d.paused) { await clickSel('[data-web-timer-toggle]'); await sleep(700); }
d = await read(); results.beforeBackground = { paused: d.paused, sec: d.sec };

// B. background: visibilitychange hidden
await setHidden(true); await sleep(700);
d = await read(); results.hiddenImmediate = { paused: d.paused, sec: d.sec, ov: d.ov, filter: d.filter, status: d.status, timerAria: d.timerAria, focused: d.overlayFocused };
await sleep(2300);
const h2 = await read(); results.hiddenAfter23 = { paused: h2.paused, sec: h2.sec, ov: !!h2.ov, filter: h2.filter, status: h2.status };
await shot('d-hidden');
await setHidden(false); await sleep(900);
d = await read(); results.visibleAgain = { paused: d.paused, sec: d.sec, ov: d.ov, filter: d.filter, status: d.status, focused: d.overlayFocused, timerAria: d.timerAria };
// normalize to running (R23: click overlay; R22: click timer toggle if paused)
if (d.paused) { await clickSel('[data-web-timer-toggle]'); await sleep(700); }
d = await read(); results.afterVisibleResume = { paused: d.paused, sec: d.sec };

// C. freeze event (Page Lifecycle)
await ev(`document.dispatchEvent(new Event('freeze')); true`); await sleep(700);
d = await read(); results.freeze = { paused: d.paused, sec: d.sec, ov: d.ov, filter: d.filter, status: d.status };
if (d.paused) { await clickSel('[data-web-timer-toggle]'); await sleep(700); }

// D. mobile 390x844 pause
await viewport(390, 844);
await sleep(900);
d = await read(); results.mobileRunning = { vw: d.vw, sw: d.sw, left: d.left, board: d.board, paused: d.paused };
await clickSel('[data-web-timer-toggle]'); await sleep(700);
d = await read(); results.mobilePaused = { paused: d.paused, sec: d.sec, timerText: d.timerText, timerAria: d.timerAria, ov: d.ov, left: d.left, board: d.board, btn: d.btn, btnText: d.btnText, btnBg: d.btnBg, btnContrast: d.btnContrast, filter: d.filter, host: d.hostClass, focused: d.overlayFocused, status: d.status };
await shot('m390-paused');
const mctr = results.mobilePaused.left ? { x: results.mobilePaused.left.cx, y: results.mobilePaused.left.cy } : { x: 195, y: 285 };
await clickPoint(mctr.x, mctr.y); await sleep(850);
d = await read(); results.mobileClickCenter = { paused: d.paused, sec: d.sec, ov: d.ov, filter: d.filter, sel: d.sel, status: d.status, timerAria: d.timerAria };
await shot('m390-resumed');
if (d.paused) { await clickSel('[data-web-timer-toggle]'); await sleep(600); }

// E. reload while running → must NOT pause (pagehide does not auto-pause; reload != background)
await viewport(1280, 900); await sleep(600);
d = await read(); const preReload = { paused: d.paused, sec: d.sec };
await c.send('Page.reload', { ignoreCache: true }); await sleep(2000); await waitFor(`!!document.querySelector('[data-web-timer]') && !!document.querySelector('[data-sb-web-left]')`, 15000); await sleep(900);
d = await read(); results.reloadRunning = { pre: preReload, paused: d.paused, sec: d.sec, ov: !!d.ov, filter: d.filter, timerAria: d.timerAria };

await restoreVis();
fs.writeFileSync(outDir + '/results.json', JSON.stringify(results, null, 2) + '\n');
console.log(JSON.stringify({ tag, initial: results.initial, desktopPaused: { paused: results.desktopPaused.paused, ov: !!results.desktopPaused.ov, left: results.desktopPaused.left, btn: results.desktopPaused.btn, btnText: results.desktopPaused.btnText, filter: results.desktopPaused.filter, contrast: results.desktopPaused.btnContrast, focused: results.desktopPaused.focused }, paused2s: results.desktopPausedAfter2s, clickCenter: results.desktopClickCenter, hidden: results.hiddenImmediate, hidden23: results.hiddenAfter23, visible: results.visibleAgain, freeze: results.freeze, mobilePaused: { ov: !!results.mobilePaused.ov, left: results.mobilePaused.left, btn: results.mobilePaused.btn, filter: results.mobilePaused.filter, sw: results.mobileRunning.sw, vw: results.mobileRunning.vw }, mobileClick: results.mobileClickCenter, reload: results.reloadRunning }, null, 1));
p.child.kill(); process.exit(0);
