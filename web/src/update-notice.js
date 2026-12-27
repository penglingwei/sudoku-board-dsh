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
// 续七 (2026-12-27 晚): 「立即刷新」点击后的加载反馈。
//  - UPDATE_RELOADING_KEY: 点击刷新时写入 sessionStorage；新文档的 index.html 内联脚本在
//    app.js 到达前就据此显示「正在加载新版本…」启动页（GitHub Pages 现取 app.js?v=<新版本>
//    要 5–7 秒，旧版重载时是一片空白）；App 挂载后清除并弹「已更新到最新版本」确认。
//  - UPDATE_SLOW_MS: 旧页面上加载态超过 6 秒仍未导航成功 → 文案变「网络有点慢…」。
//  - UPDATE_DONE_MS: 重载完成后「已更新到最新版本」确认条的自动消失时间。
export const UPDATE_RELOADING_KEY = 'sudoku-board-web:update-reloading:v1'
export const UPDATE_POLL_MS = 45000
export const UPDATE_INITIAL_DELAY_MS = 2500
export const UPDATE_SLOW_MS = 6000
export const UPDATE_DONE_MS = 2800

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

/**
 * 「立即刷新」通知的三种状态文案（idle → loading → slow）；纯函数便于单测。
 * loading: 点击后立刻显示（按钮禁用 + 旋转 + 进度条）；slow: 6 秒后仍未完成导航。
 */
export function updateNoticeText(phase) {
  if (phase === 'loading') {
    return {
      phase: 'loading', pill: '更新中', heading: '正在加载新版本…',
      sub: '马上就好，做题进度会自动保留，页面会自动刷新。',
      button: '正在加载新版本…', busy: true, showDismiss: false, progress: true,
    }
  }
  if (phase === 'slow') {
    return {
      phase: 'slow', pill: '更新中', heading: '正在加载新版本…',
      sub: '网络有点慢，仍在加载最新版本；做题进度已自动保留，请稍候…',
      button: '正在加载新版本…', busy: true, showDismiss: false, progress: true,
    }
  }
  return {
    phase: 'idle', pill: 'NEW', heading: '新版本已就绪',
    sub: '刷新即可用上最新版本；做题进度会自动保留。',
    button: '立即刷新', busy: false, showDismiss: true, progress: false,
  }
}

/** 读取/写入「正在刷新到新版本」标记（跨文档：旧页写入 → 新文档内联启动页/App 读取并清除）。 */
export function readReloading(storage) {
  try {
    return normalizeVersion(storage ? storage.getItem(UPDATE_RELOADING_KEY) : '')
  } catch {
    return ''
  }
}

export function writeReloading(storage, version) {
  const v = normalizeVersion(version)
  try {
    if (!storage) return false
    if (v) storage.setItem(UPDATE_RELOADING_KEY, v)
    else storage.removeItem(UPDATE_RELOADING_KEY)
    return true
  } catch {
    return false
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
