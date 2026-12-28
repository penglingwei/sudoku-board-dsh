import { openPage, sleep } from './hl-lib.mjs';
const base = process.argv[2] || 'http://127.0.0.1:8802/';
const p = await openPage({ url: base, port: 9974, profile: '/tmp/sudoku-work2/chrome-cu4-' + Date.now(), w: 1280, h: 900 });
const c = p.c, ev = p.ev;
await c.send('Page.navigate', { url: base + '?t=' + Date.now() });
for (let i = 0; i < 100; i++) { if (await ev(`!!document.querySelector('[data-cell="r1c1"]')`)) break; await sleep(120); }
await sleep(700);
const click = async (sel) => { const r = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({block:'center'}); const b = e.getBoundingClientRect(); return { x: b.left + b.width/2, y: b.top + b.height/2 }; })()`); if (!r) throw new Error('missing ' + sel); await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y, button: 'none' }); await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }); await sleep(30); await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0, clickCount: 1 }); await sleep(180); };
const candClick = async (cell, digit) => { const sel = `[data-sb-candidate-hit="${cell}:${digit}"]`; const r = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left + b.width/2, y: b.top + b.height/2 }; })()`); if (!r) throw new Error('no hit ' + cell + ':' + digit); await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y, button: 'none' }); await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }); await sleep(30); await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0, clickCount: 1 }); await sleep(180); };
const key = async (k) => { await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, text: k, code: 'Digit' + k, windowsVirtualKeyCode: 48 + Number(k) }); await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: 'Digit' + k, windowsVirtualKeyCode: 48 + Number(k) }); await sleep(220); };
const state = async (tag) => { await sleep(240); const s = await ev(`(() => { const links = [...document.querySelectorAll('[data-sb-link]')].map((e) => e.getAttribute('data-sb-link')); const blocks = [...document.querySelectorAll('[data-sb-history-block]')].map((e) => e.getAttribute('data-sb-history-label')); const fb = document.querySelector('[data-sb-tag-feedback]'); const c8 = !!document.querySelector('[data-sb-candidate="r1c1:8"]'); return { links, blocks, feedback: fb ? fb.textContent : null, c8 }; })()`); console.log(tag, JSON.stringify(s)); return s; };
await click('[data-sb-tool="candidate"]'); await click('[data-sb-option="candidate:fillAll"]'); await sleep(900);
await click('[data-sb-tool="link"]'); await sleep(200);
await candClick('r1c2', 2); await candClick('r3c2', 2); await sleep(280);
await candClick('r1c2', 6); await candClick('r4c2', 6); await sleep(280); await state('1.after2links');
await click('[data-sb-tool="candidate"]'); await sleep(160);
await click('[data-cell="r1c1"]'); await sleep(140); await key('8'); await state('2.afterCandAdd');
await click('[data-sb-tool="link"]'); await sleep(180);
await click('[data-sb-option="link:undo"]'); await state('3.chainUndo1');
await click('[data-sb-option="link:undo"]'); await state('4.chainUndo2');
await click('[data-sb-option="link:undo"]'); await state('5.chainUndo3');
// shared undo Z
await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'z', text: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90 }); await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90 }); await state('6.sharedZ');
try { p.ws.close(); p.child.kill('SIGKILL'); } catch {}
process.exit(0);
