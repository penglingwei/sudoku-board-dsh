/**
 * 版本检测 / 刷新通知（纯逻辑 + 小工具；DOM 由 app.js 里的 UpdateNotice 组件渲染）。
 *
 * 背景（2026-12-26 晚）：用户「加上版本检测，如果 github pages 有更新，页面弹出刷新通知（设计好看点）」。
 * 做法：构建时把版本号写进两处 —— index.html 的 <meta name="sb-version">（本页加载的版本）与
 * version.json（部署在 GitHub Pages 上的最新版本）；页面打开后定时/切回前台/联网时拉取
 * `./version.json?ts=…`（no-store），版本号不同 → 弹「新版本已就绪」通知，点「立即刷新」带
 * `?v=<新版本>` 重新加载（刷新后草稿/进度在 localStorage，自动保留）；「稍后」只在本标签页
 * 记住已忽略的版本（sessionStorage），有更新版本时仍会再提醒。
 *
 * 这里只放可单测的纯函数；网络用注入的 fetchImpl，存储用注入的 storage。
 */
export const UPDATE_ENDPOINT = './version.json'
export const UPDATE_DISMISS_KEY = 'sudoku-board-web:update-dismissed:v1'
export const UPDATE_POLL_MS = 45000
export const UPDATE_INITIAL_DELAY_MS = 2500

/** 版本号只保留安全字符（构建版本 = git sha 或 SB_BUILD_VERSION；测试里可能带 -next 等后缀）。 */
export function normalizeVersion(value) {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, 80).replace(/[^A-Za-z0-9._-]/g, '')
}

/** 是否该弹「新版本已就绪」：远端版本非空、与本页版本不同、且不是用户已点过「稍后」的那个版本。 */
export function shouldNotifyUpdate(input) {
  const remote = normalizeVersion(input && input.remote)
  const local = normalizeVersion(input && input.local)
  const dismissed = normalizeVersion(input && input.dismissed)
  if (!remote || remote === 'dev') return false
  if (!local || local === 'dev') return false
  if (remote === local) return false
  if (dismissed && remote === dismissed) return false
  return true
}

/** 给 version.json 加 cache-bust 时间戳（GitHub Pages / 浏览器都不缓存最新版本文件）。 */
export function buildVersionUrl(baseHref, now) {
  const ts = String(now === undefined || now === null ? Date.now() : now)
  try {
    const u = new URL(UPDATE_ENDPOINT, baseHref || 'http://localhost/')
    u.searchParams.set('ts', ts)
    return u.toString()
  } catch {
    return UPDATE_ENDPOINT + '?ts=' + encodeURIComponent(ts)
  }
}

/** 「立即刷新」用的地址：保留当前页所有参数，只把 v 换成新版本（新 index 引用 app.js?v=<版本> → 必定拿新资源）。 */
export function reloadUrlForVersion(href, version) {
  const v = normalizeVersion(version)
  try {
    const u = new URL(href)
    if (v) u.searchParams.set('v', v)
    else u.searchParams.delete('v')
    return u.toString()
  } catch {
    return href || './'
  }
}

export function readDismissed(storage) {
  try {
    return normalizeVersion(storage ? storage.getItem(UPDATE_DISMISS_KEY) : '')
  } catch {
    return ''
  }
}

export function writeDismissed(storage, version) {
  const v = normalizeVersion(version)
  try {
    if (!storage) return false
    if (v) storage.setItem(UPDATE_DISMISS_KEY, v)
    else storage.removeItem(UPDATE_DISMISS_KEY)
    return true
  } catch {
    return false
  }
}

/**
 * 拉取远端最新版本号（失败/超时/非 2xx/坏 JSON 一律返回 ''，调用方静默忽略）。
 * fetchImpl / timeoutMs / now 可注入，便于单测。
 */
export async function fetchRemoteVersion(input) {
  const opts = input || {}
  const fetchImpl = opts.fetchImpl || (typeof fetch === 'function' ? fetch : null)
  if (!fetchImpl) return ''
  const timeoutMs = Number.isFinite(opts.timeoutMs) ? opts.timeoutMs : 6000
  const now = opts.now === undefined ? Date.now() : opts.now
  const url = buildVersionUrl(opts.url, now)
  let ctrl = null
  try { if (typeof AbortController === 'function') ctrl = new AbortController() } catch { ctrl = null }
  let timer = null
  if (ctrl) timer = setTimeout(() => { try { ctrl.abort() } catch { /* ignore */ } }, Math.max(1, timeoutMs))
  try {
    const res = await fetchImpl(url, { cache: 'no-store', headers: { 'cache-control': 'no-cache' }, signal: ctrl ? ctrl.signal : undefined })
    if (!res || !res.ok) return ''
    const data = await res.json()
    return normalizeVersion(data && data.version)
  } catch {
    return ''
  } finally {
    if (timer) clearTimeout(timer)
  }
}
