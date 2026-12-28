// 续十九 probe: (A) 一键「复制部署 Prompt」按钮（顶栏/说明/页脚）；(B) 工具页签 5 个主键（数对/数链/翼/鱼/ALS + 清空所选）在数字键位置 + 结果卡。
// Before = 线上 R18 (5314c752)；After = R19 本地构建 / 合并后线上。
import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const base = process.argv[2], outDir = process.argv[3], tag = process.argv[4] || 'after';
fs.mkdirSync(outDir, { recursive: true });
const probePort = 10000 + Math.floor(Math.random() * 800);
const p = await openPage({ url: 'about:blank', port: probePort, profile: '/tmp/sudoku-work2/chrome-r19-' + tag + '-' + Date.now(), w: 1280, h: 900 });
const c = p.c, ev = p.ev;
const viewport = async (w, h) => { await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 }); await sleep(280) };
const nav = async (path = '') => {
  await c.send('Page.navigate', { url: base + path + (path.includes('?') ? '&' : '?') + 't=' + Date.now() });
  let ok = false;
  for (let i = 0; i < 70; i += 1) { await sleep(400); try { ok = await ev(`!!document.querySelector('figure [data-cell="r1c1"]') && document.readyState === 'complete'`); } catch { ok = false } if (ok) break }
  await sleep(1100);
};
const rect = async (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; let b = e.getBoundingClientRect(); if (!b.width || !b.height) return null; e.scrollIntoView({ block: 'center', inline: 'nearest' }); b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; })()`);
const mouseAt = async (x, y) => { await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }); await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }); await sleep(30); await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 }); await sleep(340) };
const click = async (sel) => { const r = await rect(sel); if (!r) throw new Error('missing/zero ' + sel); await mouseAt(r.x + r.w / 2, r.y + r.h / 2) };
const shot = async (name) => { const r = await c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(outDir + '/' + name + '.png', Buffer.from(r.data, 'base64')) };
const stubClip = (mode = 'ok') => ev(`(() => {
  window.__copied = [];
  try {
    if (${JSON.stringify(mode)} === 'ok') Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => { window.__copied.push(String(t)); return Promise.resolve(); } } });
    else Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('blocked')) } });
  } catch (e) {}
  if (${JSON.stringify(mode)} !== 'ok') { try { document.execCommand = () => false } catch (e) {} }
  return true;
})()`);
const read = async () => JSON.parse(JSON.stringify(await ev(`(() => {
  const q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)];
  const vis = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left), y: Math.round(r.top), vis: !!(r.width && r.height) }; };
  const modalOpen = !!q('[data-web-help-modal]');
  const scope = modalOpen ? '[data-web-help-modal] ' : 'details.help ';
  const top = q('[data-web-deploy-prompt]'), gh = q('[data-web-github-link]'), foot = q('[data-web-deploy-prompt-footer]');
  const hb = q(scope + '[data-web-deploy-prompt-copy]'), hd = q(scope + '[data-web-deploy-help]'), ta = q(scope + '[data-web-deploy-prompt-text]');
  const res = q('figure [data-sb-tool-result]');
  return {
    path: location.pathname, modalOpen,
    top: top ? { text: top.textContent.trim(), copied: top.getAttribute('data-web-deploy-copied'), ...vis(top) } : null,
    gh: vis(gh), footer: foot ? { text: foot.textContent.trim(), ...vis(foot) } : null,
    help: hd ? { ...vis(hd), taLen: ta ? ta.value.length : -1, taHead: ta ? ta.value.slice(0, 40) : '' } : null,
    helpBtn: hb ? { text: hb.textContent.trim(), copied: hb.getAttribute('data-web-deploy-copied'), ...vis(hb) } : null,
    tabs: qa('figure [data-sb-tool]').map((e) => e.getAttribute('data-sb-tool') + (e.getAttribute('aria-pressed') === 'true' ? '*' : '')),
    mode: q('figure [data-sb-options]') ? q('figure [data-sb-options]').getAttribute('data-sb-options-mode') : '',
    opts: qa('figure [data-sb-option]').map((e) => e.getAttribute('data-sb-option') + (e.disabled ? ':dis' : '')),
    optLabels: qa('figure [data-sb-option]').map((e) => e.textContent.trim()),
    fams: qa('figure [data-sb-logic-family]').map((e) => e.getAttribute('data-sb-logic-family')),
    groups: qa('figure [data-sb-logic-group]').map((e) => e.getAttribute('data-sb-logic-group') + '=' + e.querySelectorAll('[data-sb-logic-tool]').length),
    tools: qa('figure [data-sb-logic-tool]').map((e) => e.getAttribute('data-sb-logic-tool')),
    panel: !!q('figure [data-sb-logic-tools]'), resultCard: !!q('figure [data-sb-logic-result]'),
    selectedText: (q('figure [data-sb-selected]') || {}).textContent || '',
    note: (q('figure [data-sb-toolbar-note]') || {}).textContent || '',
    result: res ? { status: res.getAttribute('data-sb-tool-status'), label: res.getAttribute('data-sb-tool-label'), matched: res.getAttribute('data-sb-tool-matched'), elim: res.getAttribute('data-sb-tool-elim'), text: (q('figure [data-sb-tool-text]') || {}).textContent || '' } : null,
    blocks: qa('figure [data-sb-history-block]').map((e) => e.getAttribute('data-sb-history-label')),
    values: qa('figure [data-sb-value]').length, cands: qa('figure [data-sb-candidate]').length, pat: qa('figure [data-sb-tool-pattern-cell]').length,
    copied: window.__copied || [], status: (q('.status') || {}).textContent || '',
    scrollW: document.documentElement.scrollWidth, vw: innerWidth,
    board: (() => { const e = q('figure [data-sb-web-left]'); if (!e) return null; const r = e.getBoundingClientRect(); return { t: Math.round(r.top), b: Math.round(r.bottom), r: Math.round(r.right) }; })(),
  };
})()`)));
const out = { tag, base, at: new Date().toISOString() };
const openDetails = async () => { await ev(`(() => { const d = document.querySelector('details.help'); if (d) d.open = true; return true })()`); await sleep(380) };
const scrollHelp = async (scope) => { await ev(`(() => { const el = document.querySelector(${JSON.stringify(scope + ' [data-web-deploy-help]')}); if (el) el.scrollIntoView({ block: 'center' }); return true })()`); await sleep(460) };

if (tag === 'before') {
  // 线上 R18：正式页无工具页签、无部署 Prompt 区；/v2/ 是 9 组 18 按钮的面板
  await viewport(1280, 900); await nav('');
  await stubClip('ok'); out.desktop = await read(); await shot('v1-official');
  await click('[data-web-help-open]'); await sleep(520);
  out.helpModal = await read();
  await ev(`window.__copied = []`);
  await ev(`(() => { const b = document.querySelector('.help-modal-body'); if (b) b.scrollTop = 99999; return true })()`); await sleep(400); await shot('help-bottom');
  await ev(`(() => { const b = document.querySelector('[data-web-help-modal] .modal-close'); if (b) b.click(); return true })()`); await sleep(380);
  await nav('v2/'); await sleep(300); out.v2 = await read(); await shot('v2-tools');
  await viewport(390, 844); await nav('');
  out.mobile = await read();
  await ev(`window.scrollTo(0, document.documentElement.scrollHeight)`); await sleep(420); await shot('mobile-footer');
} else {
  // A. 桌面 1280：顶栏一键复制 + 2.2s 复原；盘面不动
  await viewport(1280, 900); await nav(''); await stubClip('ok');
  out.v1Before = await read(); await shot('v1-official');
  await click('[data-web-deploy-prompt]'); await sleep(280);
  out.v1Copied = await read(); await shot('v1-copied');
  out.prompt = out.v1Copied.copied[0] || '';
  await sleep(2350); out.v1Reverted = await read();
  // B. 说明弹层：部署 Prompt 只读文本框 + 复制
  await click('[data-web-help-open]'); await sleep(560); await scrollHelp('[data-web-help-modal]');
  out.helpModal = await read(); await shot('help-modal');
  await click('[data-web-help-modal] [data-web-deploy-prompt-copy]'); await sleep(340);
  out.helpCopied = await read(); await shot('help-copied');
  await ev(`(() => { const b = document.querySelector('[data-web-help-modal] .modal-close'); if (b) b.click(); return true })()`); await sleep(4800); // let the copy toast auto-dismiss (4.6s) so tool screenshots are clean
  // C. 正式页 工具页签：5 个主键（数对/数链/翼/鱼/ALS + 清空所选）像数字键；数链整盘命中 → 结果卡；撤销；数对；ALS 入口
  await click('figure [data-sb-tool="tools"]'); await sleep(420);
  out.v1Tools = await read(); await shot('v1-tools');
  await click('figure [data-sb-option="family:chains"]'); await sleep(900);
  out.v1Chains = await read(); await shot('v1-chains');
  await click('figure [data-sb-undo]'); await sleep(620);
  await click('figure [data-sb-option="family:subsets"]'); await sleep(900);
  out.v1Subsets = await read(); await shot('v1-subsets');
  await click('figure [data-sb-undo]'); await sleep(620);
  await click('figure [data-sb-option="family:als"]'); await sleep(560);
  out.v1Als = await read(); await shot('v1-als');
  // D. /v2/ 同款 5 键（默认工具页签）+ 顶栏复制（清掉本机草稿，避免 V1 的时间轴带过去，画面干净）
  await ev(`(() => { try { localStorage.clear(); return true } catch (e) { return false } })()`);
  await nav('v2/'); await sleep(380); await stubClip('ok');
  out.v2Tools = await read(); await shot('v2-tools');
  await click('[data-web-deploy-prompt]'); await sleep(280);
  out.v2Copied = await read(); await shot('v2-copied');
  // E. 1024×768：顶栏按钮隐藏，说明弹层复制
  await viewport(1024, 768); await nav(''); await stubClip('ok');
  out.w1024 = await read();
  await click('[data-web-help-open]'); await sleep(560); await scrollHelp('[data-web-help-modal]');
  await shot('w1024-help');
  await click('[data-web-help-modal] [data-web-deploy-prompt-copy]'); await sleep(300);
  out.w1024.helpCopied = await read();
  await ev(`(() => { const b = document.querySelector('[data-web-help-modal] .modal-close'); if (b) b.click(); return true })()`); await sleep(380);
  // F. 768×900：顶栏隐藏；页脚按钮 + 说明 details 都复制
  await viewport(768, 900); await nav(''); await stubClip('ok');
  await openDetails(); await scrollHelp('details.help');
  out.w768 = await read(); await shot('w768-help');
  await click('details.help [data-web-deploy-prompt-copy]'); await sleep(300);
  out.w768.helpCopied = await read();
  await ev(`window.scrollTo(0, document.documentElement.scrollHeight)`); await sleep(420);
  await click('[data-web-deploy-prompt-footer]'); await sleep(300);
  out.w768.footerCopied = await read();
  // G. 390×844：顶栏隐藏；页脚按钮 + 说明 details；无横向溢出
  await viewport(390, 844); await nav(''); await stubClip('ok');
  out.w390 = await read();
  await ev(`window.scrollTo(0, document.documentElement.scrollHeight)`); await sleep(440); await shot('mobile-footer');
  await click('[data-web-deploy-prompt-footer]'); await sleep(300);
  out.w390.footerCopied = await read();
  await openDetails(); await scrollHelp('details.help');
  await shot('mobile-help');
  await click('details.help [data-web-deploy-prompt-copy]'); await sleep(300);
  out.w390.helpCopied = await read();
  // H. 复制失败回退：状态提示 + 说明弹层自动打开并滚到部署区（手动复制）
  await viewport(1280, 900); await nav(''); await stubClip('fail');
  await click('[data-web-deploy-prompt]'); await sleep(820);
  out.failed = await read(); await shot('copy-failed');
}
fs.writeFileSync(outDir + '/results.json', JSON.stringify(out, null, 2));
const brief = { tag, base, promptLen: (out.prompt || '').length };
if (tag === 'before') Object.assign(brief, { v1Tabs: out.desktop.tabs, v1Fams: out.desktop.fams, v1Panel: out.desktop.panel, v1Top: out.desktop.top, help: out.helpModal.help, helpBtn: out.helpModal.helpBtn, v2Tabs: out.v2.tabs, v2Groups: out.v2.groups, v2Tools: out.v2.tools.length, v2Opts: out.v2.opts, v2Panel: out.v2.panel, mobileTop: out.mobile.top, mobileFooter: out.mobile.footer, mobileScrollW: out.mobile.scrollW });
else Object.assign(brief, {
  top: out.v1Before.top, gh: out.v1Before.gh, copiedLabel: out.v1Copied.top && out.v1Copied.top.text, copiedStatus: out.v1Copied.status, reverted: out.v1Reverted.top && out.v1Reverted.top.text,
  boardUnchanged: out.v1Reverted.values === 24 && JSON.stringify(out.v1Reverted.blocks) === JSON.stringify(['开始']),
  help: out.helpModal.help, helpHint: out.helpModal.hint, helpBtn: out.helpModal.helpBtn, helpCopyLen: out.helpCopied.copied.map((x) => x.length), helpCopyLabel: out.helpCopied.helpBtn && out.helpCopied.helpBtn.text,
  v1Tabs: out.v1Before.tabs, v1ToolsTabs: out.v1Tools.tabs, v1ToolsOpts: out.v1Tools.opts, v1ToolsLabels: out.v1Tools.optLabels, v1Fams: out.v1Tools.fams, v1Panel: out.v1Tools.panel, v1OldTools: out.v1Tools.tools.length, v1Sel: out.v1Tools.selectedText,
  v1Chains: out.v1Chains.result && { status: out.v1Chains.result.status, label: out.v1Chains.result.label, matched: out.v1Chains.result.matched, elim: (out.v1Chains.result.elim || '').slice(0, 60), pat: out.v1Chains.pat, cands: out.v1Chains.cands }, v1ChainsBlock: out.v1Chains.blocks.slice(-1)[0], v1ChainsResultCard: out.v1Chains.resultCard,
  v1Subsets: out.v1Subsets.result && { label: out.v1Subsets.result.label, matched: out.v1Subsets.result.matched }, v1SubsetsBlock: out.v1Subsets.blocks.slice(-1)[0],
  v1AlsTabs: out.v1Als.tabs, v1AlsOpts: out.v1Als.opts, v1AlsNote: (out.v1Als.note || '').slice(0, 40),
  v2Tabs: out.v2Tools.tabs, v2Opts: out.v2Tools.opts, v2Fams: out.v2Tools.fams, v2Panel: out.v2Tools.panel, v2Top: out.v2Copied.top && out.v2Copied.top.text, v2CopyLen: out.v2Copied.copied.map((x) => x.length),
  w1024: { top: out.w1024.top, help: out.w1024.help, helpBtn: out.w1024.helpBtn, helpCopyLen: out.w1024.helpCopied && out.w1024.helpCopied.copied.map((x) => x.length), scrollW: out.w1024.scrollW },
  w768: { top: out.w768.top, footer: out.w768.footer, help: out.w768.help && { vis: out.w768.help.vis, taLen: out.w768.help.taLen }, helpLen: out.w768.helpCopied.copied.map((x) => x.length), footerLen: out.w768.footerCopied.copied.map((x) => x.length), scrollW: out.w768.scrollW },
  w390: { top: out.w390.top, footer: out.w390.footer, footerLen: out.w390.footerCopied.copied.map((x) => x.length), help: out.w390.helpCopied.help && { vis: out.w390.helpCopied.help.vis, taLen: out.w390.helpCopied.help.taLen }, helpLen: out.w390.helpCopied.copied.map((x) => x.length), scrollW: out.w390.scrollW, vw: out.w390.vw, helpScrollW: out.w390.helpCopied.scrollW },
  failed: { status: out.failed.status, modalOpen: out.failed.modalOpen, help: out.failed.help && { vis: out.failed.help.vis, taLen: out.failed.help.taLen, y: out.failed.help.y }, helpBtn: out.failed.helpBtn && { vis: out.failed.helpBtn.vis, text: out.failed.helpBtn.text } },
});
console.log(JSON.stringify(brief, null, 1));
try { p.ws.close(); p.child.kill('SIGKILL') } catch {}
process.exit(0);
