// 续十八 probe: Before = 线上 R17 (旧正式页无计时器 + 旧 /test/ 开发页) / After = 本地 R18 (/ 计时器 + /v2/ 版本预览页)
import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const base = process.argv[2];
const outDir = process.argv[3];
const tag = process.argv[4] || 'after';
fs.mkdirSync(outDir, { recursive: true });
const p = await openPage({ url: base, port: 9977, profile: '/tmp/sudoku-work2/chrome-r18-' + tag + '-' + Date.now(), w: 1280, h: 900 });
const c = p.c, ev = p.ev;
const nav = async (u) => { await c.send('Page.navigate', { url: u }); await sleep(2600); };
const rect = async (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'center' }); const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height } })()`);
const mouseAt = async (x, y) => { await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }); await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }); await sleep(30); await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 }); await sleep(280) };
const click = async (sel) => { const r = await rect(sel); if (!r) throw new Error('missing ' + sel); await mouseAt(r.x + r.w / 2, r.y + r.h / 2) };
const shot = async (name) => { const r = await c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(outDir + '/' + name + '.png', Buffer.from(r.data, 'base64')) };
const info = () => ev(`(() => {
  const q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)]
  const timer = q('[data-web-timer]')
  const left = q('figure [data-sb-web-left]')
  const res = q('figure [data-sb-tool-result]')
  return {
    title: document.title, path: location.pathname, search: location.search,
    timer: timer ? { paused: timer.getAttribute('data-web-timer-paused') === 'true', sec: Number(timer.getAttribute('data-web-timer-seconds')), text: timer.textContent } : null,
    boardRect: left ? (() => { const r = left.getBoundingClientRect(); return { t: Math.round(r.top), b: Math.round(r.bottom), l: Math.round(r.left), r: Math.round(r.right) } })() : null,
    oldDev: !!q('[data-dev-board]'), oldDevTech: qa('[data-dev-tech]').length, oldDevAddr: qa('[data-dev-addr]').length,
    v2badge: !!q('[data-web-v2-badge]'), logicPanel: !!q('[data-sb-logic-tools]'), logicTools: qa('figure [data-sb-logic-tool]').length, logicGroups: qa('figure [data-sb-logic-group]').length,
    tabs: qa('figure [data-sb-tool]').map((e) => e.getAttribute('data-sb-tool') + (e.getAttribute('aria-pressed') === 'true' ? '*' : '')),
    chain: { chips: qa('[data-web-chain-chip]').map((e) => e.getAttribute('data-web-chain-chip') + (e.getAttribute('aria-pressed') === 'true' ? '*' : '')), input: !!q('[data-web-chain-input]') },
    pickerId: q('[data-web-puzzle-picker]') ? q('[data-web-puzzle-picker]').getAttribute('data-web-puzzle-id') : '',
    result: res ? { status: res.getAttribute('data-sb-tool-status'), matched: res.getAttribute('data-sb-tool-matched'), elim: res.getAttribute('data-sb-tool-elim'), text: res.textContent.slice(0, 140) } : null,
    toolPat: qa('figure [data-sb-tool-pattern-cell]').length,
    cands: qa('figure [data-sb-candidate]').length,
    r9c4_4: !!q('figure [data-sb-candidate="r9c4:4"]'),
    blocks: qa('figure [data-sb-history-block]').map((e) => e.getAttribute('data-sb-history-label')).slice(-3),
    scrollW: document.documentElement.scrollWidth, vw: innerWidth, vh: innerHeight,
  }
})()`);
const out = { tag, base, at: new Date().toISOString() };

if (tag === 'before') {
  // A) 旧正式页（R17）：无计时器、无 board-bar
  await nav(base + '?t=' + Date.now());
  out.official = await info();
  await shot('official');
  // B) 旧 /test/ 开发页（R17 仍在线上）
  await nav(base + 'test/?addresses=' + encodeURIComponent('Nx36/Nx34/Nx25') + '&t=' + Date.now());
  out.oldTest = await info();
  await shot('old-test');
} else {
  // A) 正式页 /：新增计时器（计时/暂停/继续），其余与正式页一致
  await nav(base + '?t=' + Date.now()); await sleep(600);
  out.official = await info();
  await shot('official');
  const t0 = (await info()).timer;
  await sleep(2300);
  const t1 = (await info()).timer;
  await click('[data-web-timer-toggle]'); await sleep(400);
  const t2 = (await info()).timer;
  await shot('official-paused');
  await sleep(2300);
  const t3 = (await info()).timer;
  await click('[data-web-timer-toggle]'); await sleep(1600);
  const t4 = (await info()).timer;
  out.timer = { t0, t1, t2, t3, t4 };
  // B) /v2/ 版本预览页（默认独立打开，无链路）→ 默认工具页签 + 18 工具
  await nav(base + 'v2/?t=' + Date.now()); await sleep(500);
  out.v2 = await info();
  await shot('v2');
  // C) /v2/ 整盘 数对（未选候选，盘面无候选 → 补全候选 + 删数 + pattern）
  await click('figure [data-sb-logic-tool="pair"]'); await sleep(800);
  out.v2Pair = await info();
  await shot('v2-pair');
  // D) /v2/?addresses=Nx36/Nx34/Nx25：Nx36 全标 + 选 7 候选 → 三剑鱼删 r9c4:4
  await nav(base + 'v2/?addresses=' + encodeURIComponent('Nx36/Nx34/Nx25') + '&t=' + Date.now()); await sleep(500);
  out.v2Chain = await info();
  await click('figure [data-sb-tool="candidate"]'); await sleep(260);
  await click('figure [data-sb-option="candidate:fillAll"]'); await sleep(950);
  await click('figure [data-sb-tool="tools"]'); await sleep(300);
  for (const k of ['r1c1:4', 'r1c2:4', 'r1c5:4', 'r2c2:4', 'r2c5:4', 'r9c1:4', 'r9c2:4']) { await click('figure [data-sb-candidate-hit="' + k + '"]'); await sleep(90) }
  out.v2Sel = await info();
  await click('figure [data-sb-logic-tool="swordfish"]'); await sleep(820);
  out.v2Sword = await info();
  await shot('v2-swordfish');
  // E) 链路下一题 → Nx34
  await click('[data-web-chain-next]'); await sleep(700);
  out.v2Next = await info();
  await shot('v2-chain-next');
}
fs.writeFileSync(outDir + '/results.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify({ tag, officialTimer: out.official.timer, oldDev: out.oldTest ? { oldDev: out.oldTest.oldDev, tech: out.oldTest.oldDevTech, addr: out.oldTest.oldDevAddr } : undefined, v2: out.v2 ? { badge: out.v2.v2badge, tools: out.v2.logicTools, groups: out.v2.logicGroups, tabs: out.v2.tabs, chain: out.v2.chain } : undefined, timer: out.timer, pair: out.v2Pair ? out.v2Pair.result : undefined, sword: out.v2Sword ? { result: out.v2Sword.result, pat: out.v2Sword.toolPat, r9c4_4: out.v2Sword.r9c4_4, cands: out.v2Sword.cands, blocks: out.v2Sword.blocks } : undefined, next: out.v2Next ? { pid: out.v2Next.pickerId, chain: out.v2Next.chain } : undefined }, null, 1));
try { p.ws.close(); p.child.kill('SIGKILL') } catch {}
process.exit(0);
