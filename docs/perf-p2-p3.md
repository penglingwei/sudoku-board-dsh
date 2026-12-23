# sudoku-board P2/P3 性能基线（多卡/长会话 + Host 同步）

> 脚本：`dsh/plugins/sudoku-board/ui-check/perf.mjs` 的 `p2` / `p3` 两节（`npm run perf` / `node ui-check/perf.mjs`）。
> 方法、指标口径、报告 schema 见 [`ui-check/README.md`](../dsh/plugins/sudoku-board/ui-check/README.md) 的「P2/P3」一节；
> P0/P1 基线（auto1 / boardScale / interactions / rebuild / draft / sidebar）见 [`perf-baseline.md`](perf-baseline.md)。
> 预算常量 = `perf.mjs` 的 `BUDGETS` 里 `issue: 'P2' | 'P3'` 的 37 条（24 + 13）；P2/P3 合计后总预算 **114 条**（原 77 条 P0/P1 不变）。
> **P2 不使用绝对毫秒**：全部是确定性结构计数（节点 / 监听器 / 调用次数 / observer / interval / 残留）；
> P3 用字节数、HTTP 状态码、文件 inode+mtime、目录计数。**P2/P3 新增预算里没有计时项。**

- **采集日期**：2026-12-24 凌晨
- **P2/P3 基线快照**：`/tmp/sb-work/p23-baseline-plugin`（**不提交**）——client.js sha256 `96b6f08c203e1ff72a064dd99fe8a2ec12a52e47da179864e757fae8a1927a39`（= P1 完成后的 main `cd32eac`），index.js sha256 `2db654f8064c71e81e276b9fca6718b8915b295d0fc7ffb1dde85704db8b784f`；`lib/`、`seed/`、`reference/` 同目录冻结。
- **采集环境**：macOS arm64 · Node v24.22.3 · Google Chrome 159.0.8154.113（`--headless=new --disable-gpu`）· 8 张聊天卡 · 每个 P2 探针 20 次事件 · P3 在 `fs.mkdtempSync` 的临时 `SUDOKU_BOARD_STATE_DIR` 里跑（不触碰 `~/.dsh/state`）。
- **基线命令**：
  ```bash
  cd dsh/plugins/sudoku-board
  node ui-check/perf.mjs --plugin /tmp/sb-work/p23-baseline-plugin --only p2,p3 \
    --json --out /tmp/sb-work/perf-p23-baseline.json --no-enforce     # 4.9s；37 checked，25 violated，errors []
  # 默认 enforce（不写 --no-enforce）→ exit 1；--no-enforce → exit 0
  ```
  `--plugin <dir>` 同时把 `--client` 指到该目录的 `client.js`、`--host-dir` 指到该目录的 `index.js`
  （显式 `--client` 可覆盖；`--host-dir` 是只改 Host 侧的别名）。
  全量基线（既有 6 节 + p2/p3，114 条）：`node ui-check/perf.mjs --plugin /tmp/sb-work/p23-baseline-plugin --json --out /tmp/sb-work/perf-p23-baseline-full.json --no-enforce`
  → 该次机器并行构建中既有 18 步 `fillDigit`/`autoCandidates` 各出现 6.4ms 噪声（4 条既有 tick 超线，29 violated），**P2/P3 仍为 25 violated**。
- **P2/P3 基线结果**：`checked 37 / total 114 / violated 25`（**P2 20 条 + P3 5 条**），`errors: []`，`pageErrors` 无；
  基线快照上原有 77 条 P0/P1 预算在安静机器上全过（全量基线复跑时并行构建导致 18 步 `fillDigit`/`autoCandidates` 各出现一次 6.4ms 噪声，见 §注意点）。

---

## P2：多卡 / 长会话（8 张聊天卡）

### 方法

- 用 `--client` 的 `client.js` 打进真实浏览器 harness（与 `ui-check` 同源构建），在页面里 **append** 一个多卡辅助
  `__perfRenderCards(spec, width, {cards: 8, sessionId: 'sess-p2'})`：同一 transcript 里渲染 8 个 `BoardFence`
  （每张卡包在 `.chat` 容器里、`sessionId='sess-p2'`，因此草稿 / live-sync / 心跳 / pin 等 effect 都按真实聊天卡运行），
  `settle` 后再等 380ms 让 passive effects 注册完成。fixture = 既有 mid-game Mefr（42 填 / 39 候选格 / 33 候选色），
  与 P0 `boardScale.midGame` 同一题面；8 张同款卡。
- **P2 专用插桩**（`P2_INSTALL`，只在 p2 节开始前安装；p2 排在所有计时之后，不给 P0/P1 的点击/规模数字加包装开销）：
  - `EventTarget.prototype.addEventListener/removeEventListener`：只包裹 **window/document** 上的监听器
    （React 18 的根代理监听挂在 `#root` 容器上，不计入）；记录 target / 规范化 type / capture / 注册序号 /
    是否已 remove。wrapper 在 `counting` 开关下按 `target|type` 累加调用次数。
  - `MutationObserver`：统计构造数、active 数（`disconnect()` 递减）、`observe()` 调用数与目标（body / html / other）。
  - `setInterval/clearInterval`：统计 active interval 数及 delay（10000ms = live heartbeat）。
  - 样式节点：`style[data-sb-theme-css]`、`style[data-sb-pin-style]` 计数。
- **探针序列**（全部为确定性计数，无时间阈值）：
  1. **idle（8 卡均无焦点/选择/toolbar）**：采样式、observer、interval、listener 清单；派发 20 次 `keydown`
     （`window.dispatchEvent`，key 1–9 循环）与 20 次 `pointerdown`+`pointerup`（目标 `document.body`，卡外）。
  2. **focused**：在**非最新**卡 #1 的 figure 上派发真实的 `pointerdown`+`pointerup` 激活它
     （`onRootPointerDown` → `setFocused(true)` + `focusRoot()`；headless Chrome 页面未获得窗口焦点时裸 `.focus()`
     不触发 focus 事件，故不用裸 `.focus()`）；等 260ms 让 `keyActive` / `docPointerActive` 等 effect 挂上监听，
     记录 activeElement 是否在卡内、以及激活新增了哪些监听；再把 20 次 `keydown` 派发到 focused 元素（冒泡到 window）、
     20 次卡内 cell（`r1c1`）的 `pointerdown`+`pointerup`；结束后确认焦点仍在卡 #1。
  3. **unmount**：`root.render(null)` + settle 180ms，统计仍 active 的 listener / interval / observer（清理守卫）。
  4. **7 卡差分**：重新渲染 7 张卡并采 listener 清单；`8 卡计数 − 7 卡计数 = 每张非最新卡贡献`，
     `非最新卡合计 = 7 × perCard`。这样不需要把监听器运行时归因到具体卡片，就能判定 "pin 相关监听只在最新卡"。
- **pin 相关 window 监听**：`scroll / resize / orientationchange / wheel / pointerdown / pointermove / pointerup /
  pointercancel / cardsChanged / sidebarOpenChanged`（`sudoku-board:` 前缀规范化）。`pagehide / beforeunload /
  keydown`（window）与 `visibilitychange / pointerdown`（document）单独报告、不计入 pin 合计。
- **pointerdown 成对派发 pointerup**：卡内 pointerdown 会开启 press/drag 跟踪并挂 3 个 window 监听
  （`pointermove/up/cancel`），若无 pointerup 会残留——那是探针伪影而不是产品泄漏。成对派发后基线 unmount 残留 = 0。

### 基线结构计数（P2，client 96b6f08c）

| 指标 | 基线（96b6f08c） | 最终 |
|---|---|---|---|---|
| 聊天卡数量 | 8 | 8 |
| theme observers created / observe calls | 8 / 16 | 1 / 2 |
| window 监听总数（8 卡 idle） | 112 | 8 |
| document 监听总数（8 卡 idle） | 24 | 2 |
| window+document 监听总数 | 136 | 10 |
| window keydown 监听（idle） | 8 | 0 |
| window pagehide / beforeunload 监听 | 8 / 8 | 1 / 1 |
| document visibilitychange 监听 | 16 | 2 |
| document pointerdown 监听（idle） | 8 | 0 |
| 激活卡 #1 新增的 window/document 监听 | 0 | 2 |
| focusOk / stillFocused | 1 / 1 | 1 / 1 |
| unmount 残留（8 卡）：listeners / intervals / observers | 0 / 0 / 0 | 0 / 0 / 0 |
| unmount 残留（7 卡差分跑） | 0 / 0 / 0 | 0 / 0 / 0 |
| pin non-latest（每张非最新卡贡献 = nonLatest/7） | 11 | 0 |

### P2 预算表（24 条：基线值 → 预算 → 最终值）

| 指标 | 基线（96b6f08c） | 预算 | 最终 | 说明 |
|---|---|---|---|---|
| `p2.styles.styleNodes` | 8 | ≤ 1 nodes | 1 | 8 chat cards: ONE shared <style data-sb-theme-css> (+ at most 1 pin style) instead of per-card <style> (baseline 8) |
| `p2.styles.themeStyleNodes` | 8 | ≤ 1 nodes | 1 | 8 chat cards: theme CSS injected once (baseline 8) |
| `p2.styles.pinStyleNodes` | 0 | ≤ 1 nodes | 1 | pin button CSS is not duplicated per card (idle 0; pinned overlay at most 1) |
| `p2.observers.themeObservers` | 8 | ≤ 1 observers | 1 | 8 chat cards: ONE shared theme MutationObserver (baseline 8; body+html each) |
| `p2.intervals.active` | 8 | ≤ 1 intervals | 1 | 8 chat cards with sessionId: ONE live heartbeat setInterval total (baseline 8 = one 10s heartbeat per card) |
| `p2.intervals.liveHeartbeat` | 8 | ≤ 1 intervals | 1 | active 10s live-sync heartbeat intervals ≤1 for 8 cards (baseline 8) |
| `p2.listeners.window.scroll` | 8 | ≤ 1 listeners | 1 | scroll (pin scheduler): latest card / shared controller only (baseline 8 = every card) |
| `p2.listeners.window.resize` | 8 | ≤ 1 listeners | 1 | resize (pin scheduler): ≤ latest card set (baseline 8) |
| `p2.listeners.window.orientationchange` | 8 | ≤ 1 listeners | 1 | orientationchange (pin scheduler): ≤ latest card set (baseline 8) |
| `p2.listeners.window.wheel` | 8 | ≤ 1 listeners | 0 | wheel zoom (pin): ≤ latest card / pinned overlay only (baseline 8) |
| `p2.listeners.window.pointerdown` | 8 | ≤ 1 listeners | 0 | window pointerdown (pin pinch gesture): ≤ latest card / pinned only (baseline 8) |
| `p2.listeners.window.pointermove` | 8 | ≤ 1 listeners | 0 | window pointermove (pin pinch gesture): ≤1 (baseline 8) |
| `p2.listeners.window.pointerup` | 8 | ≤ 1 listeners | 0 | window pointerup (pin pinch gesture): ≤1 (baseline 8) |
| `p2.listeners.window.pointercancel` | 8 | ≤ 1 listeners | 0 | window pointercancel (pin pinch gesture): ≤1 (baseline 8) |
| `p2.listeners.window.cardsChanged` | 16 | ≤ 2 listeners | 2 | sudoku-board:cards-changed: pin scheduler + latest-card live sync (baseline 9 = 8 + latest) |
| `p2.listeners.window.sidebarOpenChanged` | 8 | ≤ 1 listeners | 1 | sudoku-board:sidebar-open-changed: pin scheduler on latest / shared only (baseline 8) |
| `p2.idle.keydown.total` | 160 | ≤ 0 invocations | 0 | all 8 cards idle: 20 keydown events must invoke 0 card/window listeners (baseline 8×20=160) |
| `p2.idle.pointerdown.total` | 320 | ≤ 0 invocations | 0 | all 8 cards idle: 20 pointerdown events on non-card area must invoke 0 listeners (baseline 8 doc + 8 window = 16×20=320) |
| `p2.focused.keydown.total` | 160 | ≤ 20 invocations | 20 | one focused card (index 1, non-latest): 20 keydown events invoke exactly the focused card handler 1×20 (baseline 8×20=160) |
| `p2.focused.pointerdown.total` | 320 | ≤ 20 invocations | 20 | one focused card: 20 pointerdown events inside it invoke exactly its handler 1×20 (baseline 16×20=320) |
| `p2.pin.nonLatestListeners` | 77 | ≤ 0 listeners | 0 | pin-related window listeners (scroll/resize/orientationchange/wheel/pointer*/cards-changed/sidebar-open-changed) on non-latest cards = 0 (baseline 70 = 7×10; 8-vs-7 card differential) |
| `p2.unmount.leftoverListeners` | 0 | ≤ 0 listeners | 0 | unmounting all 8 cards removes every wrapped window/document listener (cleanup guard) |
| `p2.unmount.leftoverIntervals` | 0 | ≤ 0 intervals | 0 | unmounting all 8 cards clears every setInterval (cleanup guard) |
| `p2.unmount.leftoverObservers` | 0 | ≤ 0 observers | 0 | unmounting all 8 cards disconnects every MutationObserver (cleanup guard) |

### 读表要点（基线）

- **每卡各一份**：`<style data-sb-theme-css>` 8 个（主题 CSS 每张卡内联一份）；主题 `MutationObserver` 8 个
  （每个 `observe(body)` + `observe(documentElement)` → 16 次 observe）；live heartbeat `setInterval(10000)` 8 个。
- **全局监听随卡数线性增长**：window 112 个、document 24 个，合计 136。
  - 每卡 window 14 个 = 10 个 pin 相关（scroll / resize / orientationchange / wheel / pointerdown / pointermove /
    pointerup / pointercancel / sidebarOpenChanged 各 1 + pin scheduler 的 `cardsChanged` 1）
    + live-sync 的 `cardsChanged` 1 + 草稿 `pagehide` 1 + `beforeunload` 1 + 全局 `keydown` 1 → 8×14 = 112
    （其中 `cardsChanged` 8×2 = **16**）。
  - 每卡 document 3 个 = `visibilitychange` 2（draft flush 1 + live-sync 1）+ `pointerdown` 1（onDocPointer）→ 8×3 = 24
    （其中 `visibilitychange` 8×2 = **16**）。
  - 注意：live-sync 的 `cards-changed` / `visibilitychange` / 10s 心跳虽然只有最新卡真正发送，基线仍**每卡一套**。
- **idle**：20 次 keydown 调用 8 个 keydown → **160** 次；20 次卡外 pointerdown 调用 8 个 document `pointerdown`
  （`onDocPointer`）+ 8 个 window `pointerdown`（pin pinch `onDown`）→ **320** 次（window 160 / document 160）。
- **focused**（卡 #1，非最新，经 figure 的 pointerdown 激活）：仍 160 / 320——其余 7 张卡的全局监听照样被调用，
  只是在 handler 里提前 return；基线 `addedOnFocus = 0`（所有监听本来就在）。
  P2 后应只有 focused 卡的一份 keydown（window）与一份 pointerdown（document）→ 20 / 20，`addedOnFocus = 2`。
- **pin non-latest = 77**：每张非最新卡 11 个（10 个 pin/心跳类里 `cardsChanged` 每卡 2 个 = pin scheduler + live-sync；
  其余 8 个各 1 + `sidebarOpenChanged` 1）；最新卡另有 live-sync 的 `cardsChanged` → 8 卡 `cardsChanged` 16。
- **unmount 本身干净**：listeners/intervals/observers 残留均 0（8 卡与 7 卡两次）。问题在挂载期间的数量与空闲调用。

---

## P3：Host 同步（Node 侧，临时 state dir）

### 方法

- `--host-dir`（或 `--plugin`）指定插件目录（默认本插件；基线 = 冻结快照）；在 `fs.mkdtempSync` 的
  `SUDOKU_BOARD_STATE_DIR` 里 `import(<hostDir>/index.js)`（带 `?perf-p3=<ts>` 查询串得到全新模块实例），
  fake `ctx` 与 `test/host.test.mjs` 同形（`webServer.register` 捕获 handler；`effect` 立即执行；tools/commands/inject/on 为 no-op）。
  请求/响应用 `Readable` + 自建 res：捕获 status、headers（`writeHead(status, headers)`、`setHeader`、`statusCode`）与
  body 字节数；兼容 `res.writeHead(...).end(...)`。
- 快照 POST body 用宿主目录自己的 `client.js`（vm `__test`）+ `seed/Mefr.json` 构造真实 snapshot（fill r2c1=4 + 候选 r2c2:2）；
  current-card 用 `seed/current-board.json`（1,415B 的完整卡）+ 改 `subtitle` 的第二张卡。
- **场景**：
  1. **current-card**：POST 卡 → GET full（记 status / bytes / `ETag` / `Last-Modified`）→ 条件 GET
     （带 `If-None-Match: <ETag>`（有则带）+ `If-Modified-Since: <Last-Modified>`，无 Last-Modified 时用
     `new Date(updatedAt).toUTCString()`）→ 错 validator（`"perf-not-matching-etag"` + 旧日期）→ `?since=<updatedAt>`；
     sleep 12ms → POST 第二张卡 → 用旧 validator / 旧 `?since` 再请求（必须回 full 新卡）。
  2. **sidebar 相同 payload POST 两次**：同进程（P1.2 已有内存去重）与**全新模块实例**（模拟重启 / 旧客户端重试；
     同一 state dir）——对比 `sidebar.json` 与 `sidebar-sess-p3.json` 的 inode + mtimeMs 是否变化（每文件 1 次 rewrite）。
  3. **cleanup**：在全新实例 `apply()` 的 load cleanup 之后，往 state dir 塞 50 个 `snapshots/<8hex>.json`（`receivedAt` 递增）
     + 150 行 `history.jsonl`（引用这些 id；超过 40/120 上限）；POST 一个真实 snapshot；**紧接 handler resolve 的微任务**读目录
     （不 await 定时器）→ 是否已在请求路径 prune；再调用 `host.flushScheduledCleanup()`（存在时；`await Promise.resolve` + 80ms）后读目录。
  4. **atomic**：遍历 state dir 找临时文件残留（文件名含 `.tmp`、basename `tmp-`/`tmp.`、`.part/.partial/.swp`）；
     解析所有 `.json` 文件与 `.jsonl` 每一行；另验证 `current-card.json`、`sidebar.json` 可解析且结构完整。
- P3 新导出（`hostRuntimeStats()` / `resetHostRuntimeStats()` / `flushScheduledCleanup()`）全部 `typeof` 守卫：
  基线没有这些导出也能跑；存在时 `resetHostRuntimeStats()` 后采 `p3.runtimeStats.{main,fresh}` 数值字段（并入报告，
  **不设预算**，作为佐证；可用性记在 `p3.host.exports` 和 `p3.cleanup.flushExportPresent`）。

### 基线结构计数（P3，index 2db654f8）

| 指标 | 基线（2db654f8） | 最终 |
|---|---|---|---|---|
| GET /current-card full：status / bytes / source | 200 / 1619 / — | 200 / 1619 / — |
| ETag / Last-Modified 存在 | 0 / 0 | 1 / 1 |
| 条件 GET（If-None-Match / If-Modified-Since）：status / bytes | 200 / 1619 | 304 / 0 |
| 错 validator：status / bytes | 200 / 1619 | 200 / 1619 |
| `?since=<current>`：status / bytes / hasCard | 200 / 1619 / 1 | 200 / 67 / 0 |
| POST 新卡后：旧 validator / 旧 ?since 的 bytes | 1625 / 1625 | 1625 / 1625 |
| sidebar 相同 POST：同进程 rewrites（/ changed?） | 0 | 0 |
| sidebar 相同 POST：fresh 实例 rewrites（共 2 文件） | 2 | 0 |
| cleanup 紧接 POST 后：snapshots / history | 40 / 118 | 51 / 151 |
| cleanup flush 后：snapshots / history | 40 / 118 | 40 / 118 |
| flush 导出存在 / POST 后仍 deferred | 0 / 0 | 1 / 1 |
| tmp 残留 / 坏 JSON / state 文件数 | 0 / 0 / 48 | 0 / 0 / 48 |
| current-card / sidebar 解析 OK | 1 / 1 | 1 / 1 |
| runtimeStats 可用 | 0 | 1 |

### P3 预算表（13 条：基线值 → 预算 → 最终值）

| 指标 | 基线（2db654f8） | 预算 | 最终 | 说明 |
|---|---|---|---|---|
| `p3.currentCard.fullBytes` | 1619 | ≤ 2048 bytes | 1619 | GET /current-card full 200 body non-regression cap for the seed current-board card (baseline ≈ 1.5 KB; measured + reported) |
| `p3.currentCard.notModifiedFailures` | 1 | ≤ 0 0/1 | 0 | conditional GET (If-None-Match / If-Modified-Since) must return 304 with a 0-byte body (baseline: 200 full) |
| `p3.currentCard.sinceBytes` | 1619 | ≤ 256 bytes | 67 | GET /current-card?since=<current updatedAt> returns a tiny unchanged body (baseline ignores since → full body) |
| `p3.currentCard.sinceTinyFailures` | 1 | ≤ 0 0/1 | 0 | ?since=<current> must be 200, ≤256 B and carry no full card (baseline fails) |
| `p3.currentCard.mismatchFailures` | 0 | ≤ 0 0/1 | 0 | non-matching validator → full 200 (guards against an always-304 shortcut; baseline passes) |
| `p3.currentCard.staleCondFailures` | 0 | ≤ 0 0/1 | 0 | after POST /current-card changes a card, old validators → full 200 with the new updatedAt (baseline passes) |
| `p3.currentCard.staleSinceFailures` | 0 | ≤ 0 0/1 | 0 | after POST /current-card changes a card, old ?since → full 200 with the new card (baseline passes) |
| `p3.sidebarSync.sameProcessRewrites` | 0 | ≤ 0 files | 0 | identical POST /sidebar twice in one process: 0 file rewrites (P1.2 in-memory dedupe; same inode+mtime) |
| `p3.sidebarSync.freshInstanceRewrites` | 2 | ≤ 0 files | 0 | identical POST /sidebar after a fresh module instance (host restart) on the same state dir: 0 rewrites of sidebar.json + sidebar-<sess>.json (baseline rewrites both = 2) |
| `p3.cleanup.prunedOnRequest` | 1 | ≤ 0 0/1 | 0 | over-limit store (50 snapshots / 150 history) + snapshot POST: cleanup must NOT run on the request path (right after response the store is still over limits; baseline prunes to 40/118 immediately) |
| `p3.cleanup.flushFailures` | 0 | ≤ 0 0/1 | 0 | after flushScheduledCleanup() the deferred cleanup prunes to the 40/120 limits (baseline has no export but already pruned → passes) |
| `p3.atomic.tmpLeftovers` | 0 | ≤ 0 files | 0 | no *.tmp* / *.part leftovers in the state dir after atomic writes |
| `p3.atomic.invalidJsonFiles` | 0 | ≤ 0 files | 0 | every *.json and *.jsonl line in the state dir still parses after atomic writes/cleanup |

### 读表要点（基线）

- **full GET = 1,619 B**（`seed/current-board.json` 卡，`source:'state'`；预算 ≤2048 为非回归上限，基线已通过）。
  无 `ETag`/`Last-Modified`；条件 GET 回 200 + 全文 1,619B；`?since` 被忽略 → 200 + 全文；错 validator 与"旧 validator / 旧 since"
  都正确回 full（基线本来全量回；P3 必须保持——不能被优化成错误的 304/小响应）。
  两次 `updatedAt` 不同（sleep 12ms）→ 新卡响应 1,625B。
- **重要发现——"identical POST twice" 的口径**：同进程内相同 POST 在 **P1.2 之后已经 0 重写**（`lastSidebarSig` 内存去重；
  `sp2.json` 不回显 `unchanged` 字段），所以基线同进程不会重写 2 个文件；**全新模块实例**会重置该内存态 →
  基线重写 **2/2 个文件**（inode+mtime 均变）。因此 P3 的验收点 = **fresh-instance 相同 payload 不再重写**（必须做磁盘侧比较/
  内容哈希，忽略记录里的 `at` 时间戳）；同进程 0 重写作为非回归守卫。`sameProcessUnchanged` 仅记录（路由未回显）。
- **cleanup**：基线在 POST `/snapshot` 请求路径同步 prune（种子 50/150 → 响应后立刻 40/118，`prunedOnRequest=1`）；
  P3 要求请求后仍超限（`deferredAfterPost=1`、`prunedOnRequest=0`），`flushScheduledCleanup()` 后回到 ≤40/≤120。
- **atomic**：基线直接 `writeFileSync`，无 tmp 残留、所有 JSON/JSONL 可解析（守卫项；P3 原子写 = tmp+rename 后必须保持 0 残留、0 坏文件）。
- **runtimeStats**：基线不存在（`available 0`）；P3 提供 `hostRuntimeStats()` / `resetHostRuntimeStats()` / `flushScheduledCleanup()` 后，
  报告 `p3.runtimeStats` 会带 `main`（cleanup 场景前 `resetHostRuntimeStats()` 后：快照 POST + 同步写 + 延迟 cleanup）与
  `fresh`（新模块实例生命周期：load cleanup + 相同 POST 跳过）两组计数；字段与实测值见 §P2/P3 合入后对比（不设预算，仅佐证）。

---

## P2/P3 合入后对比（最终构建）

- **最终构建**：`client.js` sha256 `d4d7cadb2aa82ea3a07190953fc6bfc45caecd778bc01cb8570ab8d69295b8a6`（P2 多卡/长会话 + P3 Host 同步）；`index.js` sha256 `0c77a2bf2c1561b4efcc56681c79c556e84708a8d584423cd4094635fd87717f`（`--host-dir` = 本插件目录 `dsh/plugins/sudoku-board`）；采集脚本 `ui-check/perf.mjs` sha256 `b17dc07aaf1560838ebee8cdefe6128cb5cc8272e5c57044cd53c1d29ca26cd5`。
- **最终采集（默认 enforce）**：`node ui-check/perf.mjs --json --out /tmp/sb-work/perf-p23-final.json` → **exit 0、`ok: true`、`violations: []`、`errors: []`**；`budgetSummary` = `{checked: 114, total: 114, violated: 0}`，`durationMs 93755`。即 **114/114 全过**（既有 77 + P2 24 + P3 13 = 114）。
- **人读复跑（默认 enforce）**：`node ui-check/perf.mjs` → **exit 0、`ALL BUDGETS MET ✓`**（`durationMs 93702`）；日志 `/tmp/sb-work/perf-p23-final-human.log`、`/tmp/sb-work/perf-p23-final-human.json`。

**P2 最终 vs 基线**：theme/pin/style 节点 8/0/8 → **1/1/1**；theme observers 8 → **1**（observe calls 16 → 2）；live interval 8 → **1**；window 监听 112 → **8**、document 24 → **2**（合计 136 → 10）；idle 20 keydown 160 → **0**、20 pointerdown 320 → **0**；focused 160/320 → **20/20**（仅 focused 卡的 1 份 handler；激活新增监听 2 个）；pin non-latest 77 → **0**；unmount 残留 0/0/0（8 卡 & 7 卡）；**P2 24/24 通过**。

**P3 最终 vs 基线**：full 200 仍 **1619 B**（status 200）；ETag/Last-Modified 1/1；条件 GET **200/1,619 B → 304/0 B**；错 validator 仍 200/1619 B；`?since=<current>` **1,619 B 全文 → 67 B（无 card）**；POST 新卡后旧 validator/旧 since → 1625/1625 B 新卡（200/200，failures 0/0）；sidebar 相同 POST 同进程 0 → **0**、fresh 实例 2 → **0**；cleanup 种子 50/150 → POST 后 **51/151**（deferred，未在请求路径 prune；基线 40/118）→ flush 后 **40/118**；atomic tmp 残留 0、坏 JSON 0（state 文件 48）；runtimeStats 可用 1；**P3 13/13 通过**。

**runtimeStats（最终，佐证、不设预算）**：`main` `{"writes":7,"skippedWrites":0,"atomicWrites":7,"conditionalHits":0,"unchangedHits":0,"conditionalMisses":0,"cleanupRuns":1,"cleanupScheduled":1,"cleanupFlushed":1,"cleanupSkipped":0}`；`fresh` `{"writes":0,"skippedWrites":2,"atomicWrites":0,"conditionalHits":0,"unchangedHits":0,"conditionalMisses":0,"cleanupRuns":1,"cleanupScheduled":1,"cleanupFlushed":0,"cleanupSkipped":0}`。`main` 是在 cleanup 场景开始前调用 `resetHostRuntimeStats()` 后采的（快照 POST + 同步镜像写 + 延迟 cleanup 阶段；conditional/unchanged 计数因此为 0，其行为由上面的状态码/字节数验证）；`fresh` 是全新模块实例的生命周期（load cleanup + 相同 sidebar POST 被磁盘侧跳过 2 个文件）。

**说明**：P2/P3 的 37 条全部是确定性结构/字节/状态/文件计数，不受机器负载影响；最终全量 run 里既有 77 条也全部通过（`violations: []`）。`--only p2,p3`（约 5s，不启动 Chrome）与全量 run 的 P2/P3 数字一致。

---

## 预算设计与注意点

- **P2 零计时**：8 卡加载/切换/滚动的绝对毫秒受机器负载影响太大；P2 的目标（每卡一个 observer/style/interval/全局监听）
  本身就是确定性结构，直接用「节点/监听器/调用次数/observer/interval/残留」计数验收。
- **`cardsChanged ≤2`**：最新卡需要 pin scheduler 的 `cards-changed`（1）+ live-sync 的 `cards-changed`（1）；
  若实现改为共享 dispatcher/单例（1 或 0）也通过。`sidebarOpenChanged ≤1`、其余 pin 类 window 监听 ≤1。
- **idle 必须 0、focused 恰好 1×20**：8 卡都空闲时（无焦点/无选择/无 toolbar/未 pin）不应有任何 `keydown`/`pointerdown`
  window/document 监听被调用；一张卡 focused 时只应有它的那一份 handler（20 次事件 → ≤20 次调用）。
  若实现同时保留 document 与 window 两套 active handler（20+20=40）会超预算——按此口径设计成一套。
  注意 focused 场景用 figure 的 `pointerdown` 激活（不是裸 `.focus()`）；keydown 派发到 focused 元素（冒泡到 window），
  idle 的 keydown 派发到 `document.body`——两者都走真实事件路径，卡级或 window 级监听都能被调用到。
- **`pin.nonLatestListeners` 用 8-vs-7 差分**（而不是运行时归因）：任何"每卡都挂"的实现 perCard ≥1 → 7×perCard ≥7；
  只在最新卡/共享控制器上挂 → perCard 0 → 0。同法 `unmount7` 残留作为二次守卫（报告，不单独设预算）。
- **P3 延迟 cleanup 必须用 timer/setImmediate**（不能用 `queueMicrotask`，否则在我们的微任务读取前就执行 →
  `prunedOnRequest` 失败）；快照 POST 不要同步 prune，也不要把 cleanup 放进响应前的 await。
- **P3 条件 GET 需要至少一个 validator 响应头**（`ETag`/`X-ETag` 或 `Last-Modified`）；`?since=<当前 updatedAt>`
  要 200 + ≤256B 且不带完整 `card`；旧 validators / 旧 `since` 必须回 full 新卡；错 validator 必须回 full 200。
- **sidebar fresh-instance 跳过写**要按 state 内容（或 state 的规范化哈希）判断；记录里 `at` 每次写入都会变，
  不能拿整个文件字节比。同进程 `sameProcessRewrites=0` 是 P1.2 既有行为，不能回退。
- **原有 77 条 P0/P1 预算不变**（`docs/perf-baseline.md` 的 P0/P1 数字与阈值保持原样）；P2/P3 的插桩只在 `p2` 节安装、
  p2 排在其他浏览器计时节之后（`sidebar` 之后），因此不污染点击/重建/草稿/侧栏的计时样本。
- **计时噪声提醒**：全量基线复跑时若机器同时在跑构建/测试，既有的 18 步 `tick`/`netTick` 预算（≤6ms）可能偶发超线
  （本次并行构建时 `fillDigit`/`autoCandidates` 各出现 6.4ms 一次）。P2/P3 新增预算不受影响；全量验收请尽量在安静机器上跑，
  或先跑 `--only p2,p3`（约 5s，纯结构计数，完全确定）。
- **不放进 `npm test`**：`perf` 全量约 100s 且依赖系统 Chrome；`npm run perf` 单独跑。
  `node ui-check/perf.mjs --only p2,p3` 只需 ~5s（P3 不启动 Chrome）。
