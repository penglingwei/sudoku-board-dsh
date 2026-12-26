/**
 * 版本检测 / 刷新通知 纯函数单测：node test/update-notice.test.mjs
 * 覆盖：normalizeVersion / shouldNotifyUpdate（同版、新版、已忽略、更新版本、dev/空）/ URL 构造 /
 * reload 地址 / dismissed 读写 / fetchRemoteVersion（成功、非 2xx、网络异常、坏 JSON、超时、无 fetch）。
 */
import assert from 'node:assert/strict'
import {
  UPDATE_DISMISS_KEY, normalizeVersion, shouldNotifyUpdate, buildVersionUrl, reloadUrlForVersion,
  readDismissed, writeDismissed, fetchRemoteVersion,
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

console.log('PASS: update-notice.test — normalize/shouldNotify/urls/dismissed/fetch (ok/non-2xx/error/bad-json/empty/timeout/no-fetch)')
