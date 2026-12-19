#!/usr/bin/env node
// Dev-only CDP probe: navigate a page and report exceptions, console errors, failed requests, HTTP >= 400, and an eval.
const port = process.env.CDP_PORT || 9334
const target = process.env.TARGET || 'http://127.0.0.1:8877/sudoku-live/play/'
const waitMs = Number(process.env.WAIT_MS || 9000)
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
const page = list.find(t => t.type === 'page')
if (!page) throw new Error('no page target on ' + port)
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }) })
let id = 0
const pending = new Map()
const events = []
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data)
  if (msg.id && pending.has(msg.id)) { const { resolve, reject } = pending.get(msg.id); pending.delete(msg.id); msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result) }
  else if (msg.method) events.push(msg)
})
function send(method, params = {}) { return new Promise((resolve, reject) => { const n = ++id; pending.set(n, { resolve, reject }); ws.send(JSON.stringify({ id: n, method, params })) }) }
await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable'); await send('Page.enable')
await send('Network.setCacheDisabled', { cacheDisabled: true })
await send('Network.clearBrowserCache').catch(() => {})
await send('Page.navigate', { url: target })
await new Promise(r => setTimeout(r, waitMs))
const evalRes = await send('Runtime.evaluate', { expression: `(() => { const b = window.jX3?.jXs?.jX4?.jX4p; return { href: location.href, title: document.title, ready: !!b, jXs: typeof window.jX3?.jXs, jX4p: !!b, body: (document.body.innerText||'').slice(0,240), scripts: [...document.scripts].map(s => s.src || ('inline:' + ((s.textContent||'').length))) } })()`, returnByValue: true })
const out = { target, exceptions: [], console: [], httpErrors: [], failed: [], eval: evalRes.result?.value }
const reqUrl = new Map()
for (const ev of events) {
  if (ev.method === 'Network.requestWillBeSent') reqUrl.set(ev.params.requestId, ev.params.request.url)
  if (ev.method === 'Runtime.exceptionThrown') {
    const d = ev.params.exceptionDetails
    out.exceptions.push({ text: d.text, url: d.url, line: d.lineNumber, exception: d.exception?.description?.slice(0, 500) })
  } else if (ev.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(ev.params.type)) {
    out.console.push({ type: ev.params.type, text: ev.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 300) })
  } else if (ev.method === 'Log.entryAdded') {
    const e = ev.params.entry
    if (e.level === 'error' || e.level === 'warning') out.console.push({ type: 'log:' + e.level, text: e.text.slice(0, 300), url: e.url })
  } else if (ev.method === 'Network.responseReceived' && ev.params.response.status >= 400) {
    out.httpErrors.push({ status: ev.params.response.status, url: ev.params.response.url })
  } else if (ev.method === 'Network.loadingFailed') {
    out.failed.push({ url: reqUrl.get(ev.params.requestId), error: ev.params.errorText, blocked: ev.params.blockedReason })
  }
}
// optional: click candidate dialogs / report visible buttons
const probe = await send('Runtime.evaluate', { expression: `(() => { const vis=(el)=>{if(!el)return false; const r=el.getBoundingClientRect(); const s=getComputedStyle(el); return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden'}; return [...document.querySelectorAll('button,input[type=button],input[type=submit],a')].filter(vis).map(e=>({id:e.id, text:(e.innerText||e.value||'').trim().slice(0,30)})).filter(x=>x.text).slice(0,20) })()`, returnByValue: true })
out.visibleButtons = probe.result?.value
console.log(JSON.stringify(out, null, 2))
ws.close()
