// 版本预览页（/v2/）地址链路解析（lib/test-chain.mjs）单测：2026-12-27 晚（续五）；续十八由 /test/ 改 /v2/（旧 /test/ 仍兼容解析）。
import assert from 'node:assert/strict'
import {
  DEFAULT_TEST_CHAIN, SITE_BASE, parseTestAddressTokens, parseTestChainFromUrl, buildTestChainUrl, buildTestPageReply, testDeepPathRedirect,
} from '../../dsh/plugins/sudoku-board/lib/test-chain.mjs'

// --- parseTestAddressTokens: slash / spaces / commas / leading slash / /v2/ prefix (/test/ legacy ok)
assert.deepEqual(parseTestAddressTokens('Nx36/Nx34/Nx25').addresses, ['Nx36', 'Nx34', 'Nx25'])
assert.deepEqual(parseTestAddressTokens('/Nx36/Nx34/Nx25').addresses, ['Nx36', 'Nx34', 'Nx25'])
assert.deepEqual(parseTestAddressTokens('/v2/Nx36/Nx34').addresses, ['Nx36', 'Nx34'])
assert.deepEqual(parseTestAddressTokens('/test/Nx36/Nx34').addresses, ['Nx36', 'Nx34'], 'legacy /test/ prefix still parses')
assert.deepEqual(parseTestAddressTokens('nx36, nx34 nx25').addresses, ['Nx36', 'Nx34', 'Nx25'])
assert.deepEqual(parseTestAddressTokens('Nx36/Nx36/Nx34').addresses, ['Nx36', 'Nx34'], 'duplicate addresses collapse (chain keeps order)')
assert.deepEqual(parseTestAddressTokens('').addresses, [])
assert.equal(parseTestAddressTokens('').explicit, false)

// --- full /v2/ preview URLs & puzzle links
assert.deepEqual(parseTestAddressTokens('https://penglingwei.github.io/sudoku-board-dsh/v2/Nx36/Nx34').addresses, ['Nx36', 'Nx34'])
assert.deepEqual(parseTestAddressTokens('https://penglingwei.github.io/sudoku-board-dsh/test/Nx36/Nx34').addresses, ['Nx36', 'Nx34'], 'legacy /test/ URL still parses')
assert.deepEqual(parseTestAddressTokens('https://penglingwei.github.io/sudoku-board-dsh/v2/?addresses=Nx36%2FNx34%2FNx25').addresses, ['Nx36', 'Nx34', 'Nx25'])
assert.deepEqual(parseTestAddressTokens('https://penglingwei.github.io/sudoku-board-dsh/?puzzle=Nx49').addresses, ['Nx49'])
assert.deepEqual(parseTestAddressTokens('https://example.com/?a=Nx36&a=Nx34').addresses, ['Nx36', 'Nx34'])
assert.deepEqual(parseTestAddressTokens('https://penglingwei.github.io/sudoku-board-dsh/v2/Nx36 和 Nx34').addresses, ['Nx36', 'Nx34'], 'URL + trailing address tokens both parsed')

// --- unknown tokens don't block valid addresses
{
  const r = parseTestAddressTokens('Nx36/foo/Nx99?/Nx34')
  assert.deepEqual(r.addresses, ['Nx36', 'Nx34'])
  assert.ok(r.unknown.includes('foo'), 'unknown token recorded: ' + JSON.stringify(r.unknown))
  assert.equal(r.explicit, true)
}

// --- URL resolution: query, path, hash
assert.deepEqual(parseTestChainFromUrl('https://penglingwei.github.io/sudoku-board-dsh/v2/?addresses=Nx36%2FNx34').addresses, ['Nx36', 'Nx34'])
assert.deepEqual(parseTestChainFromUrl('https://penglingwei.github.io/sudoku-board-dsh/v2/Nx36/Nx34/Nx25').addresses, ['Nx36', 'Nx34', 'Nx25'])
assert.deepEqual(parseTestChainFromUrl('https://penglingwei.github.io/sudoku-board-dsh/v2/#/Nx36/Nx34').addresses, ['Nx36', 'Nx34'])
assert.deepEqual(parseTestChainFromUrl('https://penglingwei.github.io/sudoku-board-dsh/test/Nx36/Nx34').addresses, ['Nx36', 'Nx34'], 'legacy /test/ URL still resolves')
assert.deepEqual(parseTestChainFromUrl('https://penglingwei.github.io/sudoku-board-dsh/v2/').addresses, [])
assert.equal(parseTestChainFromUrl('https://penglingwei.github.io/sudoku-board-dsh/v2/').explicit, false)

// --- buildTestChainUrl
assert.equal(buildTestChainUrl([]), SITE_BASE + 'v2/')
assert.equal(buildTestChainUrl(['Nx36', 'Nx34', 'Nx25']), SITE_BASE + 'v2/?addresses=Nx36%2FNx34%2FNx25')
assert.equal(buildTestChainUrl(['Nx36', 'Nx36']), SITE_BASE + 'v2/?addresses=Nx36', 'dedupes')
assert.equal(buildTestChainUrl(['Nx36'], 'https://example.com/app/'), 'https://example.com/app/v2/?addresses=Nx36')
assert.deepEqual(DEFAULT_TEST_CHAIN, ['Nx36', 'Nx34', 'Nx25'])
assert.equal(parseTestChainFromUrl(buildTestChainUrl(DEFAULT_TEST_CHAIN)).addresses.join('/'), DEFAULT_TEST_CHAIN.join('/'), 'round-trip')

// --- GitHub Pages 404 deep-path redirect
assert.equal(testDeepPathRedirect('/sudoku-board-dsh/v2/Nx36/Nx34'), '/sudoku-board-dsh/v2/?addresses=Nx36%2FNx34')
assert.equal(testDeepPathRedirect('/sudoku-board-dsh/v2/Nx36'), '/sudoku-board-dsh/v2/?addresses=Nx36')
assert.equal(testDeepPathRedirect('/v2/Nx36'), '/v2/?addresses=Nx36')
assert.equal(testDeepPathRedirect('/sudoku-board-dsh/test/Nx36/Nx34'), '/sudoku-board-dsh/v2/?addresses=Nx36%2FNx34', 'legacy /test/ deep link redirects to /v2/')
assert.equal(testDeepPathRedirect('/sudoku-board-dsh/v2/'), null)
assert.equal(testDeepPathRedirect('/sudoku-board-dsh/'), null)
assert.equal(testDeepPathRedirect('/sudoku-board-dsh/v2'), null)

// --- /sudoku-test chat command reply builder
{
  const empty = buildTestPageReply('')
  assert.deepEqual(empty.addresses, DEFAULT_TEST_CHAIN, 'no input → default Nx36/Nx34/Nx25 chain')
  assert.equal(empty.url, SITE_BASE + 'v2/?addresses=Nx36%2FNx34%2FNx25')
  assert.ok(empty.text.includes(empty.url) && empty.text.includes('候选数字多选') && empty.text.includes('三剑鱼') && empty.text.includes('/v2/'), 'reply names the /v2/ page + tool module')
  const one = buildTestPageReply(' /Nx49')
  assert.deepEqual(one.addresses, ['Nx49'])
  assert.equal(one.url, SITE_BASE + 'v2/?addresses=Nx49')
  const many = buildTestPageReply('Nx36/Nx34/Nx25')
  assert.deepEqual(many.addresses, ['Nx36', 'Nx34', 'Nx25'])
  assert.ok(many.text.includes('Nx36 / Nx34 / Nx25'))
  const withBad = buildTestPageReply('Nx36/foo')
  assert.deepEqual(withBad.addresses, ['Nx36'])
  assert.ok(withBad.unknown.includes('foo') && withBad.text.includes('忽略未识别'), 'unknown tokens reported without blocking')
}

console.log('web test-chain: address tokens / URLs / /v2/ deep paths (legacy /test/ redirect) / build URL / 404 redirect / slash reply OK')
