# 双值格「三种状态 → 两种状态」：候选格不再铺高亮浅蓝底 — Before / After（2026-12-27 晚（续八））

## 用户反馈

- 19:44 UTC：「你确定都修了吗？比如说双值这个格的那个三种状态应该就两种啊，现在还是三种状态」

## 根因（Before）

真机探针（Nx25 · 全标 + 双值 + 自动1 + 多选 ON；先选空双值格 r1c1/r2c1 → 点已填 7 r3c8 切高亮 → 再点 r1c1 选中 → 点已填 6 r3c4 切高亮）显示双值格 r1c1（候选 6 + 白框 7）有 **3 种底色**：

| 状态 | 旧构建（Before = 线上 `d5c22326748a`） | 说明 |
| --- | --- | --- |
| 未选 · 无高亮 | `255,255,255` 白 | 双值 7 白框（灰描边+深色 7）+ 候选 6 普通 |
| 未选 · 高亮 7 | **`221,230,246` 浅蓝** | `hlTintList` 给含高亮数字的**候选格**也铺了 `highlightFill .14` 浅蓝底；`buildBoardCandidateMaskCell` 的候选 fake 小方片也同步加浅蓝（连候选 6 的小方片都变浅蓝）→ 多出来的第 3 态 |
| 选中（蓝） | `197,213,239` 蓝 `.24` | 选中统一蓝（续六已改） |

## 改动（After）

- `src/70-render-board.js`
  - `hlTintList` 只收「已填同数字值格」：不再给候选格生成 `[data-sb-highlight="candidate"]` 浅蓝底色节点。
  - `buildBoardCandidateMaskCell`：候选 fake 小方片的 `cellTinted` 不再随数字高亮（只随 XY；且选中的 XY 格也不叠色）；否则候选 6 的小方片仍会显示浅蓝色（会看起来像第三态）。
  - 高亮候选仍保留：候选数字 accent 蓝 + 粗体；白框候选描边 accent 蓝。
  - 已填同数字格仍保留：浅蓝底 + 蓝环（高亮「同数字区块」不变）；选中统一蓝 `.24`、选中格不叠高亮底；XY 高亮不变。
- 测试：`test/run.mjs` 断言候选格不再有浅蓝 tint 节点（并断言高亮候选仍 accent+粗体）；`test/classic.test.mjs` 不变（已填 2 的高亮节点仍存在）；`hlsw` 114 / `hlclick` 65 / `peer` 6 / `ui-check` 83/83 无需改逻辑。

## Before / After 对比

**Before** = 线上旧构建 `d5c22326748a` 探针（`before/`：`probe3s-live` 原图 + `results.json` + `probe.log`）；**After** = 本 PR 本地构建 `d5c22326748a-dirty` 探针（`after/`）；同一套真实鼠标点击脚本、同一 Nx25 状态。像素取样用 ffmpeg rawvideo 读取原图 (105,100)/(76,158) 等点。

| 状态 | Before 底色 | After 底色 |
| --- | --- | --- |
| 未选 · 无高亮 | `255,255,255` | `255,255,255` |
| 未选 · 高亮 7（双值格） | `221,230,246`（浅蓝） | **`255,255,255`（白）**；7 变蓝加粗 + 白框描边变蓝 |
| 选中 · 高亮 7（r1c1） | `197,213,239` | `197,213,239`（同一种蓝） |
| 高亮 6 · 未选（普通候选格 r1c1） | `221,230,246`（浅蓝）+ 候选 6 小方片浅蓝 | **`255,255,255`（白）**；6 变蓝加粗；候选 6 小方片白 |
| 高亮 6 · 已填 6（r3c4 选中 / r6c6 未选） | r3c4 蓝+环；r6c6 浅蓝+环 | 不变（已填同数字仍浅蓝+环） |
| `hlC`（`[data-sb-highlight="candidate"]` 节点数） | 4（r1c1,r1c5,r2c1,r2c5） | **0** |

![bilocal two states before/after](bilocal-two-states-before-after.png)

- 原图：`before/`、`after/`；裁切放大图 `crops/`（`live-*.png` = Before，`local-*.png` = After）。
- 结论：**双值格（以及普通空候选格）只有两态：未选白底 / 选中蓝底**；高亮数字仅改数字颜色/粗细与白框描边，不再改变候选格底色；已填同数字格仍浅蓝+环。
- 说明：XY 高亮（双候选格模式）仍会给 XY 格铺浅蓝底 + 环（独立开关，用户未提；若也要去掉请说）。双值白框在选中态仍被选中蓝覆盖（盒边框可见）。

## 验证

- 真机探针 fills 如上；`hlC` 4→0。
- `test/run.mjs`、plugin `npm test` 12 套件；`hlsw` 114、`hlclick` 65、`two` 10、`peer` 6、`update` 18、`qa` 19；`ui-check --classic` 83/83；全量 `check:tools` 23/23 loops / 428 checks（`artifacts/tool-loop/local-report.json`）。


## 线上验证（2026-12-27 晚（续八），PR #36）

- 合并 PR #36 → deploy run `52106838537` 成功 → gh-pages `05b4f13c`；线上 `879ba4598c3c`。
- 线上 `probe-3state.mjs`（同一脚本跑线上新构建；`live-after/` 原图 + `results.json` + `probe.log`）：
  - r1c1 底色：未选 `255,255,255`；高亮 7 未选 **`255,255,255`**（Before 线上 `221,230,246`）；选中 `197,213,239`；选中 fill 只有 `.24` 一种。
  - `hlC`（`[data-sb-highlight="candidate"]` 节点数）：高亮 7 / 6 / 选中 r1c1 均 **0**（Before 线上 4）；高亮 6 候选格白底、已填 6 仍浅蓝+环。
  - 线上 `test/run.mjs` 已含候选格无 tint 断言；`--only hlsw` 等见 PR 评论/本地 114。
