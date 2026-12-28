// 续十二 /test/ 测试页简化聚合工具组 probe（真实鼠标 + 手机真触摸；Before=线上旧版 / After=新版）
// --base <url> --dir <out> --tag before|after --mode old|new
import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const base = arg('base', 'http://127.0.0.1:8802/');
const dir = arg('dir', '/tmp/sudoku-work2/r12-evidence/after-test');
const tag = arg('tag', 'after');
const mode = arg('mode', 'new');
fs.mkdirSync(dir, { recursive: true });
const p = await openPage({ url: base, port: 9912, profile: '/tmp/sudoku-work2/chrome-r12-test-' + tag + '-' + Date.now(), w: 1280, h: 900 });
const ev = p.ev;
const shot = async (name) => { const r = await p.c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(dir + '/' + name + '.png', Buffer.from(r.data, 'base64')); };
const click = async (sel) => { await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (e) e.scrollIntoView({ block: 'center', inline: 'center' }) })()`); await sleep(110); await p.clickSel(sel); await sleep(260); };
const say = async (name, sel) => { await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (e) e.scrollIntoView({ block: 'center', inline: 'center' }) })()`); await sleep(140); await shot(name); };
const waitFor = async (expr, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await ev(expr)) return true } catch { /* retry */ } await sleep(150) } throw new Error('waitFor timeout: ' + expr) };
const goto = async (addr) => { await p.c.send('Page.navigate', { url: base + 'test/?addresses=' + encodeURIComponent(addr) + '&t=' + Date.now() }); await waitFor(`!!document.querySelector('[data-dev-board] [data-dev-cell="r1c1"]')`); await sleep(800); };
const state = () => ev(`(() => {
  const q = (s, r = document) => r.querySelector(s); const qa = (s, r = document) => [...r.querySelectorAll(s)];
  const res = q('[data-dev-result]');
  const txt = (s) => { const e = q(s); return e ? e.textContent.trim() : '' };
  return {
    addr: txt('[data-dev-board-addr]'), cand: Number(txt('[data-dev-cand-count]')), sel: Number(txt('[data-dev-sel-count]')),
    techCount: qa('[data-dev-tech]').length, groupCount: qa('.tech-group[data-dev-tech-group]').length, aggCount: qa('[data-dev-tech-kind="aggregate"]').length,
    groupTitles: qa('.tech-group .tech-group-title').map((e) => e.textContent),
    techLabels: qa('[data-dev-tech]').map((e) => e.getAttribute('data-dev-tech-label') || e.textContent.trim()),
    result: res && !res.hidden ? {
      status: res.getAttribute('data-dev-result-status'), kind: res.getAttribute('data-dev-result-kind'), tech: res.getAttribute('data-dev-result-tech'),
      headline: res.getAttribute('data-dev-result-headline'), matched: res.getAttribute('data-dev-result-matched'),
      chips: qa('[data-dev-result-matched-tech]').map((e) => e.textContent),
      whys: qa('[data-dev-result-why]').map((e) => e.getAttribute('data-dev-result-why')),
      text: q('[data-dev-result-text]') ? q('[data-dev-result-text]').textContent : '',
      elims: qa('[data-dev-result-elim]').map((e) => e.getAttribute('data-dev-result-elim')),
      places: qa('[data-dev-result-place]').map((e) => e.getAttribute('data-dev-result-place')),
    } : null,
    ghosts: qa('[data-dev-ghost]').map((e) => e.getAttribute('data-dev-ghost')),
    pattern: qa('.dev-cell.is-pattern').length,
    log: qa('[data-dev-log-entry]').map((e) => ({ tech: e.getAttribute('data-dev-log-tech'), label: e.getAttribute('data-dev-log-label'), matched: e.getAttribute('data-dev-log-matched'), text: e.textContent.replace(/\\s+/g, ' ').trim() })),
    scrollW: document.documentElement.scrollWidth, vw: innerWidth,
  };
})()`);
const select7 = async () => { for (const k of ['r1c1:4', 'r1c2:4', 'r1c5:4', 'r2c2:4', 'r2c5:4', 'r9c1:4', 'r9c2:4']) await click(`[data-dev-cand="${k}"]`); };
const select4 = async () => { for (const k of ['r3c1:9', 'r3c2:9', 'r6c2:9', 'r6c3:9']) await click(`[data-dev-cand="${k}"]`); };
const out = { tag, mode, base, steps: {} };

// ---------- desktop ----------
await goto('Nx36/Nx34/Nx25');
out.steps.initial = await state();
await shot(tag + '-1-desktop-initial');
await select7();
out.steps.selected7 = await state();
await shot(tag + '-2-selected7');
await click('[data-dev-tech="swordfish"]'); await sleep(450);
out.steps.swordfish = await state();
await say(tag + '-3-swordfish-hit', '[data-dev-result]');
await click('[data-dev-addr="Nx25"]'); await sleep(320);
if (mode === 'new') {
  await select4();
  await click('[data-dev-tech="single-chain"]'); await sleep(500);
  out.steps.singleChain = await state();
  await say(tag + '-4-singlechain-hit', '[data-dev-result]');
  await click('[data-dev-addr="Nx34"]'); await sleep(320);
  await click('[data-dev-tech="pair"]'); await sleep(500);
  out.steps.pair = await state();
  await say(tag + '-5-pair-hit', '[data-dev-result]');
} else {
  await select4();
  await click('[data-dev-tech="x-chain"]'); await sleep(450);
  out.steps.xchain = await state();
  await say(tag + '-4-xchain-hit', '[data-dev-result]');
  await click('[data-dev-addr="Nx34"]'); await sleep(320);
  await click('[data-dev-tech="naked-pair"]'); await sleep(450);
  out.steps.nakedPair = await state();
  await say(tag + '-5-nakedpair-hit', '[data-dev-result]');
}

// ---------- mobile 390×844 (real touch) ----------
await p.c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await p.c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await goto('Nx34');
await ev(`window.scrollTo(0, 0)`); await sleep(250);
out.steps.mobileInitial = await state();
await shot(tag + '-m1-mobile-initial');
const tap = async (sel) => { const r = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'center' }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 } })()`); if (!r) throw new Error('tap missing ' + sel); const pt = { x: r.x, y: r.y, radiusX: 26, radiusY: 26, force: 1, id: 1 }; await p.c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt] }); await sleep(55); await p.c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(280); };
for (const k of ['r2c5:9', 'r2c2:8', 'r3c4:8']) await tap(`[data-dev-cand="${k}"]`);
out.steps.mobileSelected = await state();
await tap('[data-dev-tech="y-wing"]'); await sleep(450);
out.steps.mobileHit = await state();
await say(tag + '-m2-mobile-ywing-result', '[data-dev-result]');

// ---------- dark desktop ----------
await p.c.send('Emulation.setTouchEmulationEnabled', { enabled: false });
await p.c.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
await p.c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
await goto('Nx25');
if (mode === 'new') {
  await select4();
  await click('[data-dev-tech="single-chain"]'); await sleep(500);
  out.steps.darkSingleChain = await state();
  await say(tag + '-d1-dark-singlechain', '[data-dev-result]');
} else {
  await ev(`window.scrollTo(0, 0)`); await sleep(200);
  out.steps.darkInitial = await state();
  await shot(tag + '-d1-dark-initial');
}
fs.writeFileSync(dir + '/results.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify({ tag, mode, keys: Object.keys(out.steps), initial: out.steps.initial && { tech: out.steps.initial.techCount, groups: out.steps.initial.groupCount, titles: out.steps.initial.groupTitles, agg: out.steps.initial.aggCount }, swordfish: out.steps.swordfish && out.steps.swordfish.result && out.steps.swordfish.result.text, singleChain: out.steps.singleChain && out.steps.singleChain.result, pair: out.steps.pair && out.steps.pair.result && out.steps.pair.result.text, mobile: out.steps.mobileHit && out.steps.mobileHit.result && { status: out.steps.mobileHit.result.status, text: out.steps.mobileHit.result.text, scrollW: out.steps.mobileHit.scrollW, vw: out.steps.mobileHit.vw } }, null, 1));
try { p.ws.close(); p.child.kill('SIGKILL'); } catch {}
process.exit(0);
