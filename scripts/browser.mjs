#!/usr/bin/env node
// Minimal CDP driver for the headless Chromium started on port 9222.
// Usage:
//   node scripts/browser.mjs goto <url>
//   node scripts/browser.mjs eval '<js expression>'   (await-able expression; result printed as JSON)
//   node scripts/browser.mjs shot <path>
//   node scripts/browser.mjs text
//   node scripts/browser.mjs html
//   node scripts/browser.mjs wait <ms>
//   node scripts/browser.mjs click <selector>
//   node scripts/browser.mjs key <key> [code]
import fs from 'node:fs';
import path from 'node:path';

const PORT = process.env.CDP_PORT || 9222;
const BASE = `http://127.0.0.1:${PORT}`;

async function getPageTarget() {
  const list = await (await fetch(`${BASE}/json/list`)).json();
  let target = list.find((t) => t.type === 'page');
  if (!target) {
    target = await (await fetch(`${BASE}/json/new?about:blank`, { method: 'PUT' })).json();
  }
  return target;
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.events = [];
    this.waiters = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id) {
        const p = this.pending.get(msg.id);
        if (p) {
          this.pending.delete(msg.id);
          if (msg.error) p.reject(new Error(`${msg.error.code}: ${msg.error.message}`));
          else p.resolve(msg.result);
        }
      } else {
        this.events.push(msg);
        for (const w of [...this.waiters]) {
          if (w.method === msg.method) {
            this.waiters.splice(this.waiters.indexOf(w), 1);
            w.resolve(msg.params);
          }
        }
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  waitEvent(method, timeout = 30000) {
    const hit = this.events.find((e) => e.method === method);
    if (hit) {
      this.events.splice(this.events.indexOf(hit), 1);
      return Promise.resolve(hit.params);
    }
    return new Promise((resolve, reject) => {
      const w = { method, resolve };
      this.waiters.push(w);
      setTimeout(() => {
        const i = this.waiters.indexOf(w);
        if (i >= 0) this.waiters.splice(i, 1);
        reject(new Error(`timeout waiting for ${method}`));
      }, timeout);
    });
  }
}

async function connect() {
  const target = await getPageTarget();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  const cdp = new CDP(ws);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  return cdp;
}

async function evalJS(cdp, expression) {
  const res = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  });
  if (res.exceptionDetails) {
    throw new Error(`JS exception: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
  }
  return res.result.value;
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  const cdp = await connect();
  try {
    switch (cmd) {
      case 'goto': {
        const url = args[0];
        const loaded = cdp.waitEvent('Page.loadEventFired', 60000).catch(() => null);
        await cdp.send('Page.navigate', { url });
        await loaded;
        console.log('navigated', url);
        break;
      }
      case 'eval': {
        let src = args[0];
        if (src.startsWith('@')) src = fs.readFileSync(src.slice(1), 'utf8');
        const v = await evalJS(cdp, src);
        console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));
        break;
      }
      case 'shot': {
        const out = path.resolve(args[0] || 'shot.png');
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
        fs.writeFileSync(out, Buffer.from(data, 'base64'));
        console.log('screenshot', out);
        break;
      }
      case 'text': {
        const v = await evalJS(cdp, 'document.body.innerText');
        console.log(v);
        break;
      }
      case 'html': {
        const v = await evalJS(cdp, 'document.documentElement.outerHTML');
        console.log(v);
        break;
      }
      case 'wait': {
        await new Promise((r) => setTimeout(r, Number(args[0] || 1000)));
        console.log('waited');
        break;
      }
      case 'click': {
        const sel = JSON.stringify(args[0]);
        const v = await evalJS(cdp, `(() => { const el = document.querySelector(${sel}); if (!el) return 'not found'; el.click(); return 'clicked ' + el.tagName; })()`);
        console.log(v);
        break;
      }
      case 'key': {
        const key = args[0];
        const code = args[1] || key;
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0 });
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0 });
        console.log('key', key);
        break;
      }
      case 'clickat': {
        const x = Number(args[0]);
        const y = Number(args[1]);
        let modifiers = 0;
        const modMap = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };
        for (const a of args.slice(2)) {
          if (modMap[a] !== undefined) modifiers |= modMap[a];
        }
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
        await new Promise((r) => setTimeout(r, 80));
        await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1, modifiers });
        await new Promise((r) => setTimeout(r, 40));
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1, modifiers });
        console.log('clicked at', x, y);
        break;
      }
      case 'hover': {
        const x = Number(args[0]);
        const y = Number(args[1]);
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
        await new Promise((r) => setTimeout(r, 700));
        const v = await evalJS(cdp, `(() => { const tip=[...document.querySelectorAll("div")].filter(e=>e.childElementCount===0 && getComputedStyle(e).position==="fixed" || (e.parentElement && getComputedStyle(e.parentElement).position==="fixed")); return [...document.querySelectorAll("*")].filter(e=>{const r=e.getBoundingClientRect(); const s=getComputedStyle(e); return r.width>0 && r.height>0 && s.position==="fixed" && e.childElementCount<=3 && (e.innerText||"").trim().length<80 && (e.innerText||"").trim().length>0 && r.top>0;}).slice(-6).map(e=>({txt:e.innerText.trim(),cls:e.className,rect:(({x,y,width,height})=>[Math.round(x),Math.round(y),Math.round(width),Math.round(height)])(e.getBoundingClientRect())})); })()`);
        console.log(JSON.stringify(v));
        break;
      }
      case 'drag': {
        const [x1, y1, x2, y2] = args.map(Number);
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1 });
        await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', clickCount: 1 });
        const steps = 8;
        for (let i = 1; i <= steps; i++) {
          await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1 + ((x2 - x1) * i) / steps, y: y1 + ((y2 - y1) * i) / steps, button: 'left', buttons: 1 });
          await new Promise((r) => setTimeout(r, 15));
        }
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', clickCount: 1 });
        console.log('dragged', x1, y1, x2, y2);
        break;
      }
      case 'press': {
        let key = args[0];
        let modifiers = 0;
        const modMap = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };
        while (key.includes('+')) {
          const [m, rest] = key.split('+', 2);
          if (modMap[m] !== undefined) {
            modifiers |= modMap[m];
            key = rest;
          } else break;
        }
        const code = args[1] || (key.length === 1 ? (/\d/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`) : key);
        const vk = key.length === 1 ? key.toUpperCase().charCodeAt(0) : ({ Enter: 13, Escape: 27, Backspace: 8, Tab: 9, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Space: 32 }[key] || 0);
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, modifiers, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
        console.log('pressed', key);
        break;
      }
      case 'type': {
        for (const ch of args[0]) {
          const code = /\d/.test(ch) ? `Digit${ch}` : ch === ' ' ? 'Space' : `Key${ch.toUpperCase()}`;
          const vk = ch.toUpperCase().charCodeAt(0);
          await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, code, windowsVirtualKeyCode: vk, text: ch });
          await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch, code, windowsVirtualKeyCode: vk });
        }
        console.log('typed', args[0]);
        break;
      }
      default:
        console.log('unknown command', cmd);
    }
  } finally {
    cdp.ws.close();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
