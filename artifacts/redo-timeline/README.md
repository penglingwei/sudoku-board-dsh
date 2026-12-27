# 重做 = 时间轴末尾追加「重启」环节 — Before / After 证据

用户反馈（2026-12-27 晚（续），约 12:00 UTC）：
> 「重做应该是在当前的步骤线后面，最后加一个重启的环节。这下重做本身呢，就不需要说再点一次确认。再点一次确认，这个本身呢，也超出了按钮」

## 对比

**Before**：线上旧构建 `cd5d78ae`（`https://penglingwei.github.io/sudoku-board-dsh/`）
**After**：本 PR 本地构建 `7260121-dirty`（`http://127.0.0.1:8801/`，`web/dist`）

同一场景：Nx25 填 1 格 `填 r1c1=6` → 点「重做」→（After 额外）回看 / 刷新 / 撤销；真实 Chrome CDP 鼠标点击（390×844 手机 DPR2 全页截图 + 1280×900 桌面），截图与数据由 `evidence-capture.mjs` 采集（点击前 `scrollIntoView`，全页 `captureBeyondViewport` 以包含时间轴）。

![redo timeline before/after](redo-timeline-before-after.png)

## 结果

| 步骤 | Before（cd5d78ae） | After（本 PR） |
| --- | --- | --- |
| 点第 1 次「重做」 | 按钮变 `再点一次重做`；盘面 25 值不变；时间轴仍 `开始→填`；反馈「再点一次「重做」确认…」 | **点一次立即生效**：盘面 24 给定（题目最初）；时间轴 `开始 → 填 r1c1=6 → 重启`（2 步，`重启` 暗红块=当前）；旧步骤保留；反馈说明已追加「重启」/可回看/撤销；按钮仍叫 `重做`（不再有确认态） |
| 草稿 / 进度 | click2 后 `draftKeys=[]`、`progress=[]` | `draft` 保留（时间轴 + 题目最初，v3 草稿含 `重启`）；`progress` 因 `edited=false` 清除 |
| 点第 2 次 | 回到题目最初，但**时间轴清回「开始」·共 0 步** | （不需要第 2 次） |
| 回看「填 r1c1=6」 | — | 盘面回到填后（25 值）；`重启` 保留为灰色 future 块；反馈「已回到：填 r1c1=6（后面 1 个历史节点保留为灰色…）」；重置恢复可用 |
| 点灰色「重启」前进 | — | 回到题目最初（24 值）；`重启` 为当前块 |
| 刷新 | — | 仍是题目最初 + 时间轴 `开始→填→重启`（`重启` 当前）；draft 保留 |
| 撤销（Z） | — | 记入 `撤销：重启`；盘面退回重启前（25 值）；时间轴 `… → 重启 → 撤销：重启`（3 步）；重置恢复可用 |

数据见 `before/results.json`、`after/results.json`；原图在 `before/`、`after/`。

## 线上验证（2026-12-27 晚）

- 合并后的部署：PR #31 merge `7644cd53` → deploy run `52057946726` 成功 → gh-pages `152ad0da`；线上 `meta sb-version` / `version.json` / `.build-info.json` 均为 `7644cd53dcd3`；线上 `app.js` 含 `gestureTouchDragIntent`。
- `live31`（`evidence-capture.mjs --tag live31 --url https://penglingwei.github.io/sudoku-board-dsh/`，2026-12-27 12:44–12:47 CST）在线上重复同一重做场景：手机 390×844 点一次「重做」→ 24 给定、`steps=2`、blocks `开始 → 填 r1c1=6 → 重启(current)`、draft 保留、progress 清空；回看 → 25 值 + `重启` future；前进 → 24 值 + `重启` current；刷新 → 仍 `开始→填→重启`（重启 current）；撤销 → `撤销：重启`、25 值、3 步（blocks 末 3 块 `重启 / 填 r1c1=6 / 撤销：重启`）。桌面 1280×900 同结果。
- 线上截图与数据：`live-after/redo-mobile-after-{1-click1,2-lookback,4-reload}.png`、`live-after/redo-desktop-after-{1-click1,2-lookback}.png`、`live-after/results.json`（与本地 `after/` 完全一致）。

## 限制

- Before 是线上旧构建、After 是本地同源码构建；两次采集使用同一脚本/视口/场景，但采集时间不同（线上为发布版，本地为 PR 构建）。
- 未录制视频；静态截图 + DOM/导出状态数据为准。
