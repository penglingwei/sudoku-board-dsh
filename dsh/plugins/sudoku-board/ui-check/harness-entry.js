// Browser entry for the sudoku-board UI detector.
// run.mjs replaces the placeholder import below with the absolute path of the
// real plugin client, then esbuild-bundles this file with React 19.
import React from 'react'
import * as ReactDOM from 'react-dom'
import { createRoot } from 'react-dom/client'
import '__SUDOKU_CLIENT_MODULE__'

const def = window.__sudokuDef
if (!def || typeof def.factory !== 'function') throw new Error('sudoku-board client did not register via window.__ModuleLoader__')
const mod = def.factory((name) => {
  if (name === 'react') return React
  if (name === 'react-dom') return ReactDOM
  throw new Error('sudoku-board client requested unknown module "' + String(name) + '"')
})
const { BoardFence, SidebarBoard } = mod.__test

const state = { render: 0 }
window.__insertedTags = []
window.__tagMode = 'ok'
window.__snapshots = []
window.__snapshotMode = 'ok'
window.__cardReady = false

// Stub the Host snapshot endpoint (the UI harness has no /sudoku-board route).
// `__snapshotMode = 'fail'` simulates a storage error; `__snapshots` records
// every payload the card sent.
window.__sudokuBoardSaveSnapshot = async function saveSnapshot(payload) {
  if (window.__snapshotMode === 'fail') return { ok: false, error: 'disk full' }
  window.__snapshots.push(JSON.parse(JSON.stringify(payload)))
  const out = { ok: true }
  // 记录/分析/提示 = 存档 + 同步当前盘 (2026-12-23): the real Host rewrites current-card
  // on every tag-button snapshot; mimic the resulting updatedAt bump so the sidebar
  // self-sync guard (ignore own sync → keep timeline) is exercised by the UI checks.
  if (payload && (payload.purpose === 'record' || payload.purpose === 'analyze' || payload.purpose === 'hint')) {
    out.synced = true
    if (window.__sidebarState && window.__sidebarState.currentCard) {
      window.__sidebarState.bumpSeq = (window.__sidebarState.bumpSeq || 0) + 1
      window.__sidebarState.updatedAt = new Date(Date.UTC(2026, 11, 23, 5, 0, 0) + window.__sidebarState.bumpSeq * 1000).toISOString()
    }
  }
  return out
}

// Fetch stub for the right-sidebar board: GET /sudoku-board/current-card
// returns the test card; POST /sudoku-board/sidebar records live-sync payloads.
// Anything else falls through to the native fetch.
const nativeFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null
window.__sidebarState = { currentCard: null, gets: 0, posts: [], mode: 'ok', updatedAt: '', notModified304: 0, conditionalGets: 0, etag: '', puzzles: [], puzzleCards: {}, puzzleSwitches: [], progressClears: [], puzzleSwitch: false }
function fakeJson(body, ok = true, status = 200, headers = null) {
  const hdrs = headers || {}
  const res = { ok, status, json: async () => body }
  if (hdrs && Object.keys(hdrs).length) res.headers = { get: (name) => { const k = String(name || '').toLowerCase(); for (const h of Object.keys(hdrs)) if (h.toLowerCase() === k) return hdrs[h]; return null } }
  return Promise.resolve(res)
}
// ETag for the fake current-card: changes whenever updatedAt or the card body changes.
function sidebarCardEtag(updatedAt, card) {
  const text = String(updatedAt || '') + '\n' + JSON.stringify(card || null)
  let h = 2166136261
  for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0 }
  return '"' + h.toString(16) + '"'
}
window.fetch = function stubbedFetch(url, init) {
  const u = typeof url === 'string' ? url : (url && url.url) || ''
  if (u === '/sudoku-board/current-card' || u.indexOf('/sudoku-board/current-card?') === 0) {
    window.__sidebarState.gets += 1
    if (window.__sidebarState.mode === 'fail') return fakeJson({ ok: false, error: 'test load failure' }, false, 500)
    const updatedAt = window.__sidebarState.updatedAt || ''
    const etag = sidebarCardEtag(updatedAt, window.__sidebarState.currentCard)
    window.__sidebarState.etag = etag
    const reqHeaders = (init && init.headers) || {}
    let inm = ''
    try { inm = String(reqHeaders['if-none-match'] || reqHeaders['If-None-Match'] || '') } catch { inm = '' }
    if (inm) {
      window.__sidebarState.conditionalGets += 1
      if (inm === etag || inm === '*') {
        window.__sidebarState.notModified304 += 1
        return Promise.resolve({ ok: false, status: 304, headers: { get: (name) => (String(name || '').toLowerCase() === 'etag' ? etag : null) }, json: async () => { throw new Error('304 has no body') } })
      }
    }
    const since = /[?&]since=([^&]+)/.exec(u)
    if (since && decodeURIComponent(since[1]) === updatedAt && updatedAt) {
      window.__sidebarState.notModified304 += 1
      return fakeJson({ ok: true, unchanged: true, updatedAt }, true, 200, { etag })
    }
    return fakeJson({ ok: true, card: window.__sidebarState.currentCard, source: 'test', updatedAt, puzzleSwitch: Boolean(window.__sidebarState.puzzleSwitch) }, true, 200, { etag })
  }
  if (u === '/sudoku-board/puzzles' || u.indexOf('/sudoku-board/puzzles?') === 0) {
    const cards = Array.isArray(window.__sidebarState.puzzles) ? window.__sidebarState.puzzles : []
    const levels = Array.isArray(window.__sidebarState.levels) && window.__sidebarState.levels.length ? window.__sidebarState.levels.slice() : []
    if (!levels.length) for (const c of cards) if (c && c.level && levels.indexOf(c.level) === -1) levels.push(c.level)
    return fakeJson({
      ok: true, total: cards.length, levels, levelOrder: levels,
      currentId: window.__sidebarState.currentCard ? String(window.__sidebarState.currentCard.id || '') : '',
      puzzles: cards,
    }, true, 200)
  }
  if (u === '/sudoku-board/puzzle' && init && String(init.method || '').toUpperCase() === 'POST') {
    let payload = null
    try { payload = JSON.parse(init.body) } catch { payload = null }
    window.__sidebarState.puzzleSwitches.push(payload)
    const id = payload && payload.id
    const card = (window.__sidebarState.puzzleCards && window.__sidebarState.puzzleCards[id]) || { id, title: '题目 ' + id, subtitle: '', variant: 'classic', givens: {} }
    const restored = Boolean(window.__sidebarState.restoredIds && window.__sidebarState.restoredIds.indexOf(id) >= 0)
    window.__sidebarState.puzzleSwitch = true
    window.__sidebarState.currentCard = card
    window.__sidebarState.updatedAt = new Date(Date.UTC(2026, 11, 30, 4, 0, 0) + (window.__sidebarState.puzzleSwitches.length * 1000)).toISOString()
    return fakeJson({ ok: true, id, title: card.title || id, card, updatedAt: window.__sidebarState.updatedAt, puzzleSwitch: true, restored, stateId: id + '-state' }, true, 200)
  }
  if (u === '/sudoku-board/puzzle-progress' && init && String(init.method || '').toUpperCase() === 'POST') {
    let payload = null
    try { payload = JSON.parse(init.body) } catch { payload = null }
    window.__sidebarState.progressClears.push(payload)
    return fakeJson({ ok: true, id: payload && payload.id, cleared: true }, true, 200)
  }
  if (u === '/sudoku-board/sidebar' && init && String(init.method || '').toUpperCase() === 'POST') {
    let payload = null
    try { payload = JSON.parse(init.body) } catch { payload = null }
    window.__sidebarState.posts.push(payload)
    return fakeJson({ ok: true })
  }
  if (u === '/sudoku-board/reference' && init && String(init.method || '').toUpperCase() === 'POST') {
    let payload = null
    try { payload = JSON.parse(init.body) } catch { payload = null }
    if (window.__vibeRefMode === 'fail') return fakeJson({ ok: false, error: 'disk full' }, false, 500)
    window.__vibeRefs.push(payload)
    return fakeJson({ ok: true, stateId: payload && payload.stateId })
  }
  if (u === '/sudoku-board/live' && init && String(init.method || '').toUpperCase() === 'POST') {
    let payload = null
    try { payload = JSON.parse(init.body) } catch { payload = null }
    window.__livePosts.push(payload)
    return fakeJson({ ok: true })
  }
  if (nativeFetch) return nativeFetch(url, init)
  return Promise.reject(new Error('unexpected fetch ' + u))
}

// Stub insertBoardTag / inputActions, driven by window.__tagMode:
//   'ok'       -> insertBoardTag records the payload and returns {ok:true}
//   'fallback' -> insertBoardTag fails; inputActions.insertText records and returns true
//   'fail'     -> both fail
function insertBoardTag(payload) {
  const mode = window.__tagMode
  if (mode !== 'ok') return { ok: false, error: 'locked' }
  window.__insertedTags.push({ via: 'reference', ...payload })
  return { ok: true }
}
window.__quoteDraft = ''
window.__vibeRefs = []
window.__livePosts = []
window.__vibeRefMode = 'ok'
const inputActions = {
  captureInsertion: () => ({ span: 'stub' }),
  insertText: (text) => {
    if (window.__tagMode !== 'fallback') return false
    window.__insertedTags.push({ via: 'text', text })
    window.__quoteDraft = String(window.__quoteDraft || '') + text
    return true
  },
  insertQuote: (text, summary) => {
    if (window.__tagMode === 'fail') return false
    window.__quoteDraft = '> ' + text
    window.__insertedTags.push({ via: 'quote', text, summary })
    return true
  },
  setDraft: (text) => { window.__quoteDraft = String(text || '') },
  state: { getSnapshot: () => ({ draft: String(window.__quoteDraft || '') }) },
}

const root = createRoot(document.getElementById('root'))

async function settle() {
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  try {
    if (document.fonts && document.fonts.ready) await document.fonts.ready
  } catch {}
  await new Promise((resolve) => setTimeout(resolve, 0))
}

window.__renderCard = async function renderCard(spec, width, opts) {
  const text = typeof spec === 'string' ? spec : JSON.stringify(spec)
  const w = Number(width) > 0 ? Number(width) : 760
  const sessionId = opts && typeof opts.sessionId === 'string' && opts.sessionId ? opts.sessionId : undefined
  state.render += 1
  state.spec = text
  state.width = w
  window.__insertedTags = []
  window.__tagMode = 'ok'
  window.__snapshots = []
  window.__snapshotMode = 'ok'
  window.__quoteDraft = ''
  window.__vibeRefs = []
  window.__livePosts = []
  window.__vibeRefMode = 'ok'
  if (!(opts && opts.keepStorage)) {
    // Unmount the previous card BEFORE clearing storage: the editor flushes a pending
    // draft on unmount (P1.2) and that write must not survive a fresh render's clean slate.
    try { root.render(null) } catch { /* ignore */ }
    await new Promise((resolve) => setTimeout(resolve, 30))
    try { window.localStorage.clear() } catch {}
  }
  if (Array.isArray(window.__errors)) window.__errors.length = 0
  try { window.scrollTo(0, 0) } catch {}
  root.render(
    React.createElement(
      'div',
      { className: 'chat', style: { width: w + 'px' } },
      React.createElement(BoardFence, {
        key: 'card-' + String(state.render),
        code: text,
        streaming: false,
        insertBoardTag,
        inputActions,
        sessionId,
      }),
    ),
  )
  await settle()
  const chat = document.querySelector('.chat')
  const figure = chat ? chat.querySelector('figure') : null
  return {
    ok: Boolean(chat),
    render: state.render,
    width: w,
    chatWidth: chat ? chat.clientWidth : 0,
    hasFigure: Boolean(figure),
    textCount: figure ? figure.querySelectorAll('svg text').length : 0,
    alert: figure && figure.querySelector('[role="alert"]') ? figure.querySelector('[role="alert"]').textContent : null,
  }
}

// Right-sidebar harness: render SidebarBoard in a fixed-width shell. It fetches
// the test card, renders the same interactive BoardCard (pin disabled), and
// auto-syncs live marks to the stubbed /sudoku-board/sidebar endpoint.
window.__renderSidebar = async function renderSidebar(card, opts) {
  const width = opts && Number(opts.width) > 0 ? Number(opts.width) : 420
  const height = opts && Number(opts.height) > 0 ? Number(opts.height) : 760
  state.render += 1
  window.__insertedTags = []
  window.__tagMode = 'ok'
  window.__snapshots = []
  window.__snapshotMode = 'ok'
  if (!(opts && opts.keepStorage)) {
    // Same as __renderCard: let the previous board unmount/flush before the clean slate.
    try { root.render(null) } catch { /* ignore */ }
    await new Promise((resolve) => setTimeout(resolve, 30))
    try { window.localStorage.clear() } catch {}
  }
  if (Array.isArray(window.__errors)) window.__errors.length = 0
  window.__sidebarState.currentCard = card
  window.__sidebarState.updatedAt = opts && opts.updatedAt ? String(opts.updatedAt) : ''
  window.__sidebarState.gets = 0
  window.__sidebarState.posts = []
  window.__sidebarState.notModified304 = 0
  window.__sidebarState.conditionalGets = 0
  window.__sidebarState.bumpSeq = 0
  window.__sidebarState.mode = opts && opts.mode === 'fail' ? 'fail' : 'ok'
  window.__sidebarState.puzzles = opts && Array.isArray(opts.puzzles) ? opts.puzzles : []
  window.__sidebarState.levels = opts && Array.isArray(opts.levels) ? opts.levels.slice() : []
  window.__sidebarState.puzzleCards = opts && opts.puzzleCards && typeof opts.puzzleCards === 'object' ? opts.puzzleCards : {}
  window.__sidebarState.restoredIds = opts && Array.isArray(opts.restoredIds) ? opts.restoredIds : []
  window.__sidebarState.puzzleSwitches = []
  window.__sidebarState.puzzleSwitch = false
  window.__sidebarState.progressClears = []
  root.render(React.createElement('div', {
    id: 'sidebar-shell',
    style: {
      width: width + 'px', height: height + 'px', overflow: 'hidden', margin: '20px auto',
      border: '1px solid #ccd', borderRadius: '10px', background: '#f4f6fa',
    },
  }, React.createElement('div', { style: { height: '100%' } }, React.createElement(SidebarBoard, {
    key: 'sidebar-' + String(state.render),
    sessionId: 'sess-ui',
    insertBoardTag,
    inputActions,
  }))))
  await settle()
  await new Promise((resolve) => setTimeout(resolve, 340))
  await settle()
  const shell = document.getElementById('sidebar-shell')
  return { ok: Boolean(shell), width, height, gets: window.__sidebarState.gets, posts: window.__sidebarState.posts.length }
}

// P1.2 visibility helper: simulate the sidebar pane being hidden/background (the DSH
// keepMounted case) and restore it. Hidden = ancestor display:none (pane box 0x0) AND
// document.hidden/visibilityState overridden + visibilitychange dispatched, so a client
// gating on either signal sees hidden; visible = both restored + visibilitychange.
window.__setSidebarHidden = function setSidebarHidden(hidden) {
  const shell = document.getElementById('sidebar-shell')
  if (hidden) {
    if (shell) shell.style.display = 'none'
    try { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }) } catch { /* ignore */ }
    try { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }) } catch { /* ignore */ }
  } else {
    if (shell) shell.style.display = ''
    try { delete document.hidden } catch { /* ignore */ }
    try { delete document.visibilityState } catch { /* ignore */ }
  }
  try { document.dispatchEvent(new Event('visibilitychange')) } catch { /* ignore */ }
  return { hidden: Boolean(document.hidden), shellDisplay: shell ? shell.style.display : null }
}

// Sticky-board harness: two board cards inside a scrollable transcript with
// content above and below, so the latest card can pin its board when scrolled
// past the top while earlier cards must not pin. `opts.topbar` adds a fixed
// fake DSH topbar (z-index 100) so tests can prove the floating Sudoku layer
// paints above it and can be dragged/expanded over it.
window.__renderPinnedCard = async function renderPinnedCard(spec, width, opts) {
  const text = typeof spec === 'string' ? spec : JSON.stringify(spec)
  const w = Number(width) > 0 ? Number(width) : 760
  const cardCount = opts && Number(opts.cards) > 0 ? Number(opts.cards) : 2
  const topbar = Boolean(opts && opts.topbar === true)
  state.render += 1
  window.__insertedTags = []
  window.__tagMode = 'ok'
  window.__snapshots = []
  window.__snapshotMode = 'ok'
  try { window.localStorage.clear() } catch {}
  if (Array.isArray(window.__errors)) window.__errors.length = 0
  try { window.scrollTo(0, 0) } catch {}
  const cards = []
  for (let i = 0; i < cardCount; i += 1) {
    if (i > 0) {
      cards.push(React.createElement('div', {
        key: 'between-' + String(i),
        style: { height: '72px', display: 'flex', alignItems: 'center', padding: '0 12px', color: '#667', fontSize: '12px' },
      }, '（中间消息）'))
    }
    cards.push(React.createElement('div', {
      key: 'chat-' + String(i),
      className: 'chat',
      style: { width: w + 'px', margin: '0 auto' },
    }, React.createElement(BoardFence, {
      key: 'pin-card-' + String(i),
      code: text,
      streaming: false,
      insertBoardTag,
      inputActions,
    })))
  }
  const scroller = React.createElement('div', {
    key: 'pin-scroller-run-' + String(state.render),
    id: 'pin-scroller',
    style: {
      height: '620px', width: 'min(100%, 960px)', overflowY: 'auto', margin: '20px auto',
      border: '1px solid #bbc', borderRadius: '10px', background: '#f4f5f7',
    },
  },
  React.createElement('div', {
    style: { height: '260px', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', color: '#667', fontSize: '12px', paddingBottom: '8px' },
  }, '（更早的消息）'),
  cards,
  React.createElement('div', {
    style: { minHeight: '900px', padding: '16px 24px', color: '#334', fontSize: '14px', lineHeight: 1.7 },
  }, '下面是很长的提示/分析文字，用来验证盘面置顶后仍能与提示同时可见。'))
  const fakeTopbar = topbar
    ? React.createElement('div', {
      key: 'fake-topbar',
      'data-sb-test-topbar': '',
      style: {
        position: 'fixed', top: 0, left: 0, right: 0, height: '56px', zIndex: 2147482999,
        background: 'linear-gradient(180deg,#1f2c4d,#16213c)', color: '#ffffff',
        display: 'flex', alignItems: 'center', padding: '0 14px', fontSize: '12px',
        fontFamily: 'system-ui, sans-serif', boxSizing: 'border-box',
      },
    }, 'DSH topbar/whale layer (test, z-index 2147482999, 56px)')
    : null
  root.render(React.createElement(React.Fragment, null, fakeTopbar, scroller))
  await settle()
  return { ok: Boolean(document.getElementById('pin-scroller')), cards: cardCount, width: w, topbar }
}

// Unmount all boards (cleanup / leftover probes): renders an empty root and lets
// unmount cleanups + their async effects flush.
window.__unmountBoard = async function unmountBoard() {
  state.render += 1
  try { root.render(null) } catch { /* ignore */ }
  await new Promise((resolve) => setTimeout(resolve, 60))
  await settle()
  return { cards: document.querySelectorAll('[data-sb-card]').length, pins: document.querySelectorAll('[data-sb-pin]').length }
}

window.__cardReady = true
