/**
 * 版本检测 / 刷新通知 纯函数单测：node test/update-notice.test.mjs
 * 覆盖：normalizeVersion / shouldNotifyUpdate（同版、新版、已忽略、更新版本、dev/空）/ URL 构造 /
 * reload 地址 / dismissed 读写 / fetchRemoteVersion（成功、非 2xx、网络异常、坏 JSON、超时、无 fetch）/
 * 续七：updateNoticeText(idle/loading/slow) 文案 + readReloading/writeReloading 跨文档标记。
 */
import assert from 'node:assert/strict'
import {
  UPDATE_DISMISS_KEY, UPDATE_RELOADING_KEY, UPDATE_SLOW_MS, UPDATE_DONE_MS, normalizeVersion, shouldNotifyUpdate, buildVersionUrl, reloadUrlForVersion,
  readDismissed, writeDismissed, fetchRemoteVersion, updateNoticeText, readReloading, writeReloading,
} from '../src/update-notice.js'

assert.equal(normalizeVersion('  abc123  '), 'abc123')
assert.equal(normalizeVersion('abc-next_2.0'), 'abc-next_2.0')
assert.equal(normalizeVersion('bad version<script>'), 'badversionscript')
assert.equal(normalizeVersion('x'.repeat(200)).length, 80)
assert.equal(normalizeVersion(null), '')
assert.equal(normalizeVersion(123), '')

const L = 'abc123def456'
assert.equal(shouldNotifyUpdate({ remote: L, local: L, dismissed: '' }), false, 'same version → no notice')
assert.equal(shouldNotifyUpdate({ remote: 'newsha999', local: L, dismissed: '' }), true, 'different remote → notice')
assert.equal(shouldNotifyUpdate({ remote: 'newsha999', local: L, dismissed: 'newsha999' }), false, 'dismissed same → hidden')
assert.equal(shouldNotifyUpdate({ remote: 'evennewer1', local: L, dismissed: 'newsha999' }), true, 'newer than dismissed → notice again')
assert.equal(shouldNotifyUpdate({ remote: '', local: L, dismissed: '' }), false, 'empty remote → no notice')
assert.equal(shouldNotifyUpdate({ remote: 'dev', local: L, dismissed: '' }), false, 'dev remote → no notice')
assert.equal(shouldNotifyUpdate({ remote: 'newsha999', local: '', dismissed: '' }), false, 'no local version → no notice')
assert.equal(shouldNotifyUpdate({ remote: 'newsha999', local: 'dev', dismissed: '' }), false, 'dev local → no notice')

assert.equal(buildVersionUrl('https://example.test/sudoku-board-dsh/', 1700000000000), 'https://example.test/sudoku-board-dsh/version.json?ts=1700000000000')
assert.equal(buildVersionUrl('https://example.test/sudoku-board-dsh/?v=old', 42), 'https://example.test/sudoku-board-dsh/version.json?ts=42')
assert.equal(buildVersionUrl('not a url', 7), './version.json?ts=7')

assert.equal(reloadUrlForVersion('https://example.test/sudoku-board-dsh/?foo=1', 'newsha999'), 'https://example.test/sudoku-board-dsh/?foo=1&v=newsha999')
assert.equal(reloadUrlForVersion('https://example.test/sudoku-board-dsh/?v=old', 'newsha999'), 'https://example.test/sudoku-board-dsh/?v=newsha999')
assert.equal(reloadUrlForVersion('https://example.test/sudoku-board-dsh/', ''), 'https://example.test/sudoku-board-dsh/')
assert.equal(reloadUrlForVersion('', 'x'), './')

function memStorage() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m } }
const store = memStorage()
assert.equal(readDismissed(store), '')
assert.equal(writeDismissed(store, 'newsha999'), true)
assert.equal(store.getItem(UPDATE_DISMISS_KEY), 'newsha999')
assert.equal(readDismissed(store), 'newsha999')
assert.equal(writeDismissed(store, ''), true)
assert.equal(readDismissed(store), '')
assert.equal(readDismissed(null), '')
assert.equal(writeDismissed(null, 'x'), false)
assert.equal(readDismissed({ getItem() { throw new Error('denied') } }), '')

const okFetch = (body, calls = []) => async (url, init) => { calls.push({ url, init }); return { ok: true, json: async () => body } }
{
  const calls = []
  const v = await fetchRemoteVersion({ url: 'https://example.test/sudoku-board-dsh/', fetchImpl: okFetch({ version: 'newsha999', builtAt: 'x' }, calls), now: 100 })
  assert.equal(v, 'newsha999')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://example.test/sudoku-board-dsh/version.json?ts=100')
  assert.equal(calls[0].init.cache, 'no-store')
}
assert.equal(await fetchRemoteVersion({ url: 'https://x.test/', fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({ version: 'nope' }) }) }), '', 'non-2xx → empty')
assert.equal(await fetchRemoteVersion({ url: 'https://x.test/', fetchImpl: async () => { throw new Error('offline') } }), '', 'network error → empty')
assert.equal(await fetchRemoteVersion({ url: 'https://x.test/', fetchImpl: async () => ({ ok: true, json: async () => { throw new Error('bad json') } }) }), '', 'bad json → empty')
assert.equal(await fetchRemoteVersion({ url: 'https://x.test/', fetchImpl: async () => ({ ok: true, json: async () => ({}) }) }), '', 'missing version → empty')
{
  let aborted = false
  const hangFetch = (url, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener('abort', () => { aborted = true; reject(new Error('aborted')) })
  })
  const t0 = Date.now()
  const v = await fetchRemoteVersion({ url: 'https://x.test/', fetchImpl: hangFetch, timeoutMs: 40 })
  assert.equal(v, '')
  assert.equal(aborted, true, 'abort signal fired on timeout')
  assert.ok(Date.now() - t0 < 2000, 'timeout returns promptly')
}
{
  const prev = globalThis.fetch
  try { globalThis.fetch = undefined; assert.equal(await fetchRemoteVersion({ url: 'https://x.test/' }), '') } finally { globalThis.fetch = prev }
}


// ---- 续七 (2026-12-27 晚): 「立即刷新」加载态文案 + reloading 跨文档标记 ----
assert.equal(UPDATE_SLOW_MS, 6000, 'slow hint after 6s')
assert.equal(UPDATE_DONE_MS, 2800, 'done confirmation auto-hide')
{
  const idle = updateNoticeText('')
  assert.equal(idle.phase, 'idle'); assert.equal(idle.pill, 'NEW'); assert.equal(idle.heading, '新版本已就绪')
  assert.equal(idle.button, '立即刷新'); assert.equal(idle.busy, false); assert.equal(idle.showDismiss, true); assert.equal(idle.progress, false)
  assert.equal(updateNoticeText(undefined).phase, 'idle')
  const loading = updateNoticeText('loading')
  assert.equal(loading.phase, 'loading'); assert.equal(loading.pill, '更新中'); assert.equal(loading.heading, '正在加载新版本…')
  assert.equal(loading.button, '正在加载新版本…'); assert.equal(loading.busy, true); assert.equal(loading.showDismiss, false); assert.equal(loading.progress, true)
  assert.ok(/马上就好/.test(loading.sub) && /做题进度会自动保留/.test(loading.sub))
  const slow = updateNoticeText('slow')
  assert.equal(slow.phase, 'slow'); assert.equal(slow.busy, true); assert.equal(slow.progress, true); assert.equal(slow.showDismiss, false)
  assert.ok(/网络有点慢/.test(slow.sub) && /仍在加载最新版本/.test(slow.sub))
  assert.ok(/正在加载新版本/.test(slow.button))
}
{
  const rs = memStorage()
  assert.equal(UPDATE_RELOADING_KEY, 'sudoku-board-web:update-reloading:v1')
  assert.equal(readReloading(rs), '')
  assert.equal(writeReloading(rs, 'newsha999'), true)
  assert.equal(rs.getItem(UPDATE_RELOADING_KEY), 'newsha999')
  assert.equal(readReloading(rs), 'newsha999')
  assert.equal(writeReloading(rs, ''), true)
  assert.equal(readReloading(rs), '')
  assert.equal(readReloading(null), '')
  assert.equal(writeReloading(null, 'x'), false)
  assert.equal(readReloading({ getItem() { throw new Error('denied') } }), '')
  assert.equal(writeReloading({ setItem() { throw new Error('denied') } }, 'x'), false)
}

console.log('PASS: update-notice.test — normalize/shouldNotify/urls/dismissed/fetch (ok/non-2xx/error/bad-json/empty/timeout/no-fetch) + 续七 updateNoticeText/readReloading/writeReloading')
