# 「立即刷新」加载反馈：加载态 + 内联启动页 + 已更新确认 — Before / After（2026-12-27 晚（续七））

## 用户反馈

- 19:37 UTC：「我点了立即更新按钮呢，应该有个UI说“正在加载中”什么的，反正我点了半天才反应过来。我感觉应该是，其实已经生效了，但是要缓一缓。还是说我理解错了，是本来就是没点到」

## 排查结论（Before）

**点到了，而且第一次点击就触发了重载**；慢的是新版本资源 + 期间没有任何加载反馈：

- 点击「立即刷新」→ `window.location.replace(current + '&v=<新版本>')`；浏览器**立刻**把旧页面换成新文档（旧页 toast 一起消失），新文档要等 GitHub Pages 返回 **`app.js?v=<新版本>`**。
- 线上自然耗时探针（`probe-update.mjs`，CDP 真实点击 + 记录 `Page.frameNavigated` / `Network.responseReceived` / 棋盘挂载；`live-before/`）：
  - 桌面 1280×900：点击 → 导航 0.2s → `styles.css?v=` 0.9s → **`app.js?v=<新>` 5.5s 才返回** → 棋盘挂载 **5.2s**；其中 0.12s–5.0s 截图全是**纯白页**（`live-before/upd-desktop-1-at-*.png`）。
  - 手机 390×844 真触摸：导航 0.2s → **app.js 7.3s** → 棋盘 **7.0s**；0.15s–5.0s 全白。
- 新版本页面（尤其本次这类无视觉变化的更新）和旧版看起来一样 → 白屏 5–7 秒里用户以为没点到，反复点（导航已发生，重复点无效）；等页面出来时「才反应过来」。
- 结论：不是「没点到」；需要 **点击瞬间加载态 + 白屏期加载 UI（跨文档）+ 重载完成确认**。

## 改动（After）

- `src/update-notice.js`：`UPDATE_RELOADING_KEY`、`UPDATE_SLOW_MS = 6000`、`UPDATE_DONE_MS = 2800`、`updateNoticeText(phase)`（idle/loading/slow 文案）、`readReloading/writeReloading`。
- `src/app.js`
  - `UpdateNotice` 加载态：`更新中` 胶囊 + 标题「正在加载新版本…」+ 副文案「马上就好，做题进度会自动保留，页面会自动刷新。」；主按钮**禁用 + 旋转 + 文案「正在加载新版本…」**；底部**进度条**；「稍后」隐藏；`aria-busy=true`、`role=status`；6 秒仍未导航 → slow 文案「网络有点慢，仍在加载最新版本；做题进度已自动保留，请稍候…」（兜底）。
  - `refreshForUpdate`：写 `update-reloading` 标记 → 加载态先上屏并停留约 0.32–0.4s（rAF×2 + 320ms；80ms 兜底）再 `location.replace`；重复点击/稍后点击在加载中忽略。
  - `UpdateDone`：重载后弹「已更新 · 已更新到最新版本 · 新版本已生效；做题进度已自动保留。」，约 2.8s 自动消失，点一下可提前关闭；`pageshow persisted`（bfcache 返回）复位加载态。
- `index.html`：内联关键 CSS + `#boot-splash`（logo + 「正在加载新版本…」+ 「马上就好，做题进度会自动保留」+ 进度条；浅/深色主题；减少动效）+ 内联脚本读 `sessionStorage` 标记显示；App 挂载后移除启动页并清标记。→ 新文档一被解析就显示，不依赖 `app.js`。
- `styles.css`：`.sb-update-loading` / `.sb-update-spinner` / `.sb-update-btn-spin` / `.sb-update-progress`（indeterminate）/ 禁用主按钮 / 绿色 done 胶囊+✓ / 深色与 ≤959、≤640 适配。
- 测试：`update` 闭环 13→**18 checks**；`test/update-notice.test.mjs` 新增 `updateNoticeText`（idle/loading/slow）、`readReloading/writeReloading`、常量单测。

## Before / After 对比（同一场景、同一时间线）

**Before** = 旧构建（HEAD `d5c2232` 对应线上 `d5c22326748a`；`before/` = 旧 dist + slow-server 场景）；**After** = 本 PR 本地构建 `d5c22326748a-dirty`（`after/`）。slow-server 给 `?v=` 重载文档加 **0.6s**、给 `app.js?v=` 加 **3.5s**（模拟 GitHub Pages 冷取 app.js；线上自然耗时见 `live-before/` 与 live 节）；CDP mock `version.json` = 新版本；真实鼠标/真触摸点击「立即刷新」。

| 时刻 | Before | After |
| --- | --- | --- |
| 点击前 | 「新版本已就绪 · NEW · 立即刷新/稍后」 | 相同 |
| +0.18s（旧页） | **整页空白**（旧页立刻消失；无任何提示） | 旧页 toast → **「更新中 · 正在加载新版本…」** + 按钮禁用/旋转 + 进度条 + 稍后隐藏 |
| +0.7s | 空白（新 index 未到） | 短暂空白（新 `index.html` 自身还没到，0.6s；任何重载不可免） |
| +1.5s / +2.6s | **空白**（持续到 app.js 到达；线上 5.2s / 7.0s） | **内联启动页**：logo + 「正在加载新版本…」+ 「马上就好，做题进度会自动保留」+ 进度条 |
| App 挂载后 | 棋盘出现，**无任何确认** | 棋盘恢复 + **「已更新到最新版本」确认条**（约 2.8s 自动消失） |
| +3.4s 后 | 无 | 确认条消失；手动刷新同一 `?v=` URL 不再弹确认、不显示启动页 |

- 证据：`before/`、`after/`（桌面 6 张 + 手机 6 张 + `results.json`）；`live-before/` = 线上自然耗时探针（16 张时间线截图 + `results.json` + `probe-natural.log`）。
- 脚本：`slow-server.mjs`、`evidence-update2.mjs`、`probe-update.mjs`（真实 CDP 鼠标/触摸，非 mock 布局）。
- 说明：After 在 +0.7s 仍有约 0.6s 空白（新 `index.html` 网络时间；线上 index 约 0.3–0.9s 到，随后立即启动页）；旧页加载态停留约 0.32–0.4s 是为了让点击有可见反馈，之后由启动页接力。

## 验证

- 本地 `--only update`：**18/18 checks**（`artifacts/tool-loop/update-loop-report.json`）；含加载态/加标记/启动页/确认条/自动消失+手动刷新不重弹；`test/update-notice.test.mjs` 通过。
- 匹配场景 Before/After 如上；线上自然耗时 Before 探针如上；线上 After 实测见 live 节。


## 线上验证（2026-12-27 晚（续七），PR #36）

- 合并：PR #36（`879ba4598c3c0b5f32f0ff1aa807170149668996`）→ deploy run `52106838537` **success** → gh-pages `05b4f13c`；线上 `meta sb-version` / `version.json` = `879ba4598c3c`（旧 `d5c22326748a`）。
- 线上自然耗时探针（`probe-live-update.mjs`，真实鼠标/真触摸，无 slow-server 人为延迟；`live-after/` 桌面 8 张 + 手机 8 张 + `results.json` + `probe-natural.log`）：
  - 桌面：170ms toast loading（正在加载新版本…/禁用）；600ms 空白（新 index 未到）；1.2s 启动页（正在加载新版本…）；2.2s 启动页（正在加载新版本…）；3.6s 启动页（正在加载新版本…）；棋盘挂载 6.1s；挂载后 已更新确认条；+3.4s 棋盘。
  - 手机：170ms toast loading（正在加载新版本…/禁用）；600ms 空白（新 index 未到）；1.2s 启动页（正在加载新版本…）；2.2s 启动页（正在加载新版本…）；3.6s 启动页（正在加载新版本…）；棋盘挂载 5.3s；挂载后 已更新确认条；+3.4s 棋盘。
  - 对照 Before（`live-before/`）：点击后 0.12–5.0s 纯白屏，棋盘桌面 5.2s / 手机 7.0s，无确认条。
- 线上 `--only update`：**1/1 loop / 18 checks / 0 failed（29.0s）**（`artifacts/tool-loop/live-v36-update-report.json`）。
