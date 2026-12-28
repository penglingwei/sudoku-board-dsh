import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const base = process.argv[2] || 'http://127.0.0.1:8802/';
const outDir = process.argv[3] || '/tmp/sudoku-work2/changelog-shots';
fs.mkdirSync(outDir, { recursive: true });
const p = await openPage({ url: base, port: 9976, profile: '/tmp/sudoku-work2/chrome-cl-' + Date.now(), w: 1280, h: 900 });
const c = p.c, ev = p.ev;
await c.send('Page.navigate', { url: base + '?t=' + Date.now() });
for (let i = 0; i < 100; i++) { if (await ev(`!!document.querySelector('[data-cell="r1c1"]')`)) break; await sleep(120); }
await sleep(800);
const top = await ev(`(() => { const a = document.querySelector('[data-web-changelog-link]'); const hint = document.querySelector('[data-web-changelog-hint]'); const help = document.querySelector('[data-web-help-open]'); const bs = [...document.querySelectorAll('.controls .btn')].filter((b) => b.getBoundingClientRect().width > 0).map((b) => b.innerText.replace(/\\s+/g, '')); return { link: a ? { text: a.innerText, href: a.getAttribute('href'), target: a.getAttribute('target'), visible: a.getBoundingClientRect().width > 0 } : null, hint: hint ? { text: hint.innerText, href: hint.getAttribute('href') } : null, help: !!help, btns: bs }; })()`);
console.log('TOP', JSON.stringify(top));
const shot = async (name, clipH) => { const r = await c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(outDir + '/' + name, Buffer.from(r.data, 'base64')); };
const fullShot = async (name) => {
  const m = await c.send('Page.getLayoutMetrics');
  const h = Math.ceil(m.cssContentSize.height);
  await c.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: Math.min(h, 9000), deviceScaleFactor: 1, mobile: false });
  await sleep(350);
  const r = await c.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  fs.writeFileSync(outDir + '/' + name, Buffer.from(r.data, 'base64'));
  await c.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(200);
  return h;
};
// screenshot board page top (with 更新日志 button in top bar)
await shot('board-top-with-changelog.png');
// open help modal and check link inside
await ev(`(() => { const b = document.querySelector('[data-web-help-open]'); if (b) b.click(); return true; })()`); await sleep(420);
const helpInfo = await ev(`(() => { const a = document.querySelector('[data-web-changelog-help]'); const m = document.querySelector('[data-web-help-modal]'); return { open: !!m, link: a ? { text: a.innerText, href: a.getAttribute('href') } : null }; })()`);
console.log('HELP', JSON.stringify(helpInfo));
await shot('help-modal-with-changelog.png');
await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(300);
// navigate to changelog page
await c.send('Page.navigate', { url: base + 'changelog.html?t=' + Date.now() });
for (let i = 0; i < 100; i++) { if (await ev(`!!document.querySelector('#live-ver')`)) break; await sleep(120); }
await sleep(700);
const cl = await ev(`(() => ({ title: document.title, h1: (document.querySelector('h1') || {}).innerText, ver: (document.getElementById('live-ver') || {}).innerText, items: document.querySelectorAll('article.item').length, gaps: document.querySelectorAll('.gap').length, back: (document.querySelector('a.back') || {}).getAttribute ? document.querySelector('a.back').getAttribute('href') : null, scrollW: document.documentElement.scrollWidth, iw: innerWidth }))()`);
console.log('CL', JSON.stringify(cl));
const h = await fullShot('changelog-full.png');
const h2 = await ev(`document.documentElement.scrollHeight`);
// narrow: 360px check (no horizontal overflow, topbar 4 buttons, hint visible)
await c.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
await sleep(400);
const narrow = await ev(`(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, items: document.querySelectorAll('article.item').length }))()`);
console.log('CL narrow 360', JSON.stringify(narrow));
const r2 = await c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(outDir + '/changelog-360.png', Buffer.from(r2.data, 'base64'));
// back on board at 360: topbar buttons count & hint link
await c.send('Page.navigate', { url: base + '?t=' + Date.now() });
for (let i = 0; i < 100; i++) { if (await ev(`!!document.querySelector('[data-cell="r1c1"]')`)) break; await sleep(120); }
await sleep(700);
const narrowBoard = await ev(`(() => { const bs = [...document.querySelectorAll('.controls .btn')].filter((b) => b.getBoundingClientRect().width > 0).map((b) => b.innerText.replace(/\\s+/g, '')); const a = document.querySelector('[data-web-changelog-link]'); const hint = document.querySelector('[data-web-changelog-hint]'); return { btns: bs, topLinkVisible: a ? a.getBoundingClientRect().width > 0 : null, hintVisible: hint ? hint.getBoundingClientRect().width > 0 : null, sw: document.documentElement.scrollWidth, iw: innerWidth }; })()`);
console.log('NARROW_BOARD', JSON.stringify(narrowBoard));
const r3 = await c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(outDir + '/board-360-hint.png', Buffer.from(r3.data, 'base64'));
try { p.ws.close(); p.child.kill('SIGKILL'); } catch {}
process.exit(0);
