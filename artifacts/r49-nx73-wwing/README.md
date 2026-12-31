# 续四十九 · Nx73 当前盘面 9fe11230 的惰性 W 翼（r1c6+r7c8）+ r1c7/r7c8 核查

> 12-31 17:07 用户（Nx73 硬核 ㉘ · 状态 `9fe11230`）：「BUG反馈，r1c7和r7c8的w-wings没识别出来：请分析当前盘面并给下一步提示（优先简单技巧 / 我可能漏看的技巧）；不用直接给完整答案，也不用直接替我填数。」

## 核查结论（先回答「W-Wing 在哪」）

- 用户点名的 **r1c7 {4,7} 与 r7c8 {4,7} 不构成 W 翼**：全盘 4/7 的强链只有
  - 4·第 1 行 `r1c6–r1c7`；7·第 1 行 `r1c6–r1c7`；7·第 4 列 `r2c4–r7c4`。
  - `r1c7` 能看到的强链端只有 `r1c6`（同行）；`r7c8` 能看到的只有 `r7c4`（同行）。没有一条强链的一端被 `r1c7` 看见、另一端被 `r7c8` 看见 → 不能按 W 翼删 `r7c7:7` 等。
  - 旁证：`r7c8` 与 `r1c7` 既不同行/列也不同宫；`r1c7` 不看见 `r2c4/r7c4`（r1c7 在第 3 宫，r2c4 在第 2 宫，r7c4 在第 8 宫）。
- 当前盘面**真正的 W 翼形态**是 **`r1c6` + `r7c8`**（两者都是 {4,7}）：
  - 强链：7·第 4 列 `r2c4–r7c4`；`r1c6` 看见 `r2c4`（同在第 2 宫），`r7c8` 看见 `r7c4`（同行 7）。
  - 另一数字 = 4；同时看见 `r1c6`、`r7c8` 的格只有 `r1c8`（已填 1）与 `r7c6`（已填 5）→ **没有可删的 4**，属于**惰性 W 翼（成立但无可删）**。
  - 所以它既不是下一步（下一步是隐性数对），也不该被 `find` / 下一步提示当成 active；旧版逻辑工具在选 `r1c6+r7c8` 时只报「未命中」，让用户以为「W-Wing 没识别出来」。
- 另外用户候选标记与合法候选比对：`r7c7` 少 `1、7`，`r8c7/r9c7` 少 `1`；`r7c7:7` 不是当前 W 翼能删的（1 可由第 6 宫 1 只在第 7 列 pointing 删；7 会在后续第 7 列隐性三数组 `r7c7/r8c7/r9c7={2,6,9}` 时与 r8c7:7、r9c7:7 一起删）；不挡下一步。

## 修复（续四十九）

- `dsh/plugins/sudoku-board/lib/techniques.mjs` `detectWWing`：不再 `if (!elims.length) continue`；无删数时也产出 `inert:true` 匹配（说明含「同时看见两格的格（r1c8、r7c6）都不能放 4 → 结构成立但无可排除」），并带 `pair:[A,B]`（两个双值格）。默认（无 includeInert / 无选区）与 `findAllTechniques` / `nextStepHint` 仍只取 active —— 下一步提示不变。
- `dsh/plugins/sudoku-board/lib/logic-tools.mjs`：
  - `strictInstanceOk` 翼分支：**惰性 W 翼要求两个双值格都被选中**（或整只 4 格模式全选），额外未填显式格须在 4 格模式内；选中 `r1c6+r7c8` → inert W 翼；`r1c7+r7c8` / `r1c6+r1c7` / 单格 → 仍 miss。
  - 构建「聚合相关格」时跳过惰性 W 翼：否则一张盘十几只惰性 W 翼会把无关格算进翼聚合范围，使 active W 翼在「摩天楼 4 格」等选区上被误判命中（保留 R28/R32 的「翼不顶替摩天楼」「WXYZ 须 4 格全选」边界）。
- `preferMatches`（fast-think / match）：惰性 W 翼覆盖按「两个双值格都选中」计——选 `r1c7+r7c8` 不误报成立（`unmatched` + `foundElsewhere` 指向 `r1c6+r7c8+r2c4+r7c4`）；选 `r1c6+r7c8` 或 4 格 → inert 命中；无选区仍只取 active。
- 结果：选 `r1c6+r7c8`（或整只 4 格）点「翼」→ `status=inert`、`matched=W-Wing`、0 删数、候选 202 不变、反馈「成立但无可排除：W-Wing（盘面不变；已记入时间轴）」、时间轴 `逻辑工具：翼（W翼） · 成立但无可排除`；选 `r1c7+r7c8` 仍 miss、不写时间轴。

## Before / After

- **Before** = 线上 R48 `727bc3743aba`（2026-12-31 17:38 CST）：导入 `9fe11230`（28 格 / 202 候选）后
  - 选 `r1c6+r7c8` → 翼 **miss**（`未命中：所选候选组合不构成「翼」`；时间轴无新增节点）
  - 选 `r1c7+r7c8` → 翼 **miss**
  - 选整只 4 格 `r1c6/r7c8/r2c4/r7c4` → 翼 **miss**
  - 数独求解器下一步：**隐性数对**（第 7 列/第 3 宫 `r2c7、r3c7=[3,8]` → 删 `r2c7:4,5,7,9`、`r3c7:4,5,7,9`）
- **After** = 本批本地构建 `b66a37a53376-dirty`（2026-12-31 17:41 CST；同一状态、同一选区、同一操作）：
  - 选 `r1c6+r7c8` → 翼 **inert「W-Wing」**（`status=inert`、`matched=W-Wing`、0 删数、候选 202、时间轴 `逻辑工具：翼（W翼） · 成立但无可排除`）
  - 选 `r1c7+r7c8` → 仍 **miss**（不是 W 翼；不写时间轴）
  - 选整只 4 格 → 仍 **inert W-Wing**（时间轴连续相同合并 `×2`）
  - 求解器下一步：仍 **隐性数对**（不把惰性 W 翼当下一步）
- 证据：`before/before-facts.json`、`after/after-facts.json`、`before/*.png`、`after/*.png`、`r49-before-after-wing.png`（左 Before 选 `r1c6+r7c8` miss / 右 After 同选区 inert W-Wing）；`probe-r49.mjs` 为真机复测脚本（真实 Chrome 鼠标点击 + 读取 DOM，Before/After 同脚本）。注：facts 里 `imported.candKeys=0` 是因为导入后仍停在高亮页、候选未渲染；点选格进工具页后 `candKeys=202`（wing_* 各条已记录）。

## 给用户的下一步提示（不剧透完整答案）

1. **隐性数对（最简单）**：第 7 列（同时第 3 宫）里数字 `[3,8]` 只出现在 **r2c7、r3c7** → 这两格只能是 3/8，删 `r2c7:4、r2c7:5、r2c7:7、r2c7:9、r3c7:4、r3c7:5、r3c7:7、r3c7:9`（8 个）。
2. 之后（可选路线，按当前盘面阶梯）：**区块排除法**——第 3 宫 9 只在第 9 列 `r2c9/r3c9`（或第 7 列 9 只在第 9 宫 `r7c7/r9c7`）→ 删 `r7c9:9、r9c9:9`；**第 7 列隐性三数组** `[2,6,9]` 在 `r7c7/r8c7/r9c7` → 删 `r8c7:4,5,7、r9c7:4,5,7、r7c7:4`；**第 9 宫 5 只在第 9 列** → 删 `r2c9:5、r3c9:5`、**第 7 列 5 只在第 6 宫** → 删 `r6c8:5`；**第 3 宫排除法** `r3c8=5`；随后带鳍 X翼（`r6c6:4`）→ X链（`r4c7:7、r6c7:7`）→ 排除法 `r6c8=7` → 最后数 `r7c8=4` → 排除法 `r1c7=7` → `r1c6=4`……
   - 其中 `r7c8=4`、`r1c7=7`、`r1c6=4` 都不是 W 翼推出来的，而是上面简单步骤一路推到的。
3. 候选标记提醒：`r7c7` 少了 `7`（还有 `1`）、`r8c7/r9c7` 少了 `1`；`r7c7:7` 目前不是 W 翼能删的——如果方便可先把 `r7c7:7` 补回，后面第 7 列隐性三数组会连同 `r8c7:7、r9c7:7` 一起合法删掉。

## 测试与证据

- `dsh/plugins/sudoku-board/test/techniques.test.mjs`：惰性 W 翼（默认 active-only 不报 / includeInert 报 inert + 模式格 + 无可排除说明 / 选区命中惰性 / Nx73 同形 `r1c6,r7c8,r2c4,r7c4` 列出 `r1c8、r7c6`）；`match`（fast-think）：选 `r1c6+r7c8` → inert 命中；选 `r1c7+r7c8` → 不命中、`foundElsewhere` 指向 `r1c6+r7c8+r2c4+r7c4`；无选区仍只取 active。
- `web/test/logic-tools.test.mjs`：`r49-nx73-wwing.json` fixture——`r1c6+r7c8` / 4 格 → inert W-Wing、0 删数；`r1c7+r7c8` / `r1c7+r7c8+r2c4+r7c4` / `r1c6+r1c7` → miss；下一步提示仍 `hidden-pair`；保留 WXYZ 3 格 miss / 摩天楼选中翼 miss 回归。
- E2E 新增 `r49` loop **7 checks**（导入 9fe11230 → r1c6+r7c8 inert W-Wing + 时间轴 → 撤销 inert → r1c7+r7c8 miss 不写时间轴 → 4 格 inert → 单格 miss → r1c6+r1c7 miss）；全量 E2E 结果见根 README / 上线记录（本地 44 loops / 776 checks）。
- 真机 Before/After：见上；`before/before-facts.json` 记录线上 `version=727bc3743aba`、`after/after-facts.json` 记录本地构建。

## 线上真机复测（live-after，18:27 CST）

- 部署：PR #75 合并 `870c924e543934ab6db376ca33693b78d95273dc` → `Deploy web to GitHub Pages` run `52945735796` success（44 loops / 776 checks）；线上 `version.json` = `870c924e5439`（与 merge 一致）。
- 同 `probe-r49.mjs`（`BASE=https://penglingwei.github.io/sudoku-board-dsh/ OUT=<输出目录> TAG=live-after node artifacts/r49-nx73-wwing/probe-r49.mjs`，fixture 相对脚本路径 `../../web/test/fixtures/r49-nx73-wwing.json`）、同 Nx73 `9fe11230` fixture 在线上复测（1280×900 真实 Chrome 鼠标点击 + DOM 读取，`live-after/live-after-facts.json` + 截图）：
  - 选 `r1c6+r7c8` 点翼 → **inert W-Wing**（`matched=W-Wing`、0 删数、候选 202 不变、反馈「成立但无可排除：W-Wing（盘面不变；已记入时间轴）」、时间轴 `逻辑工具：翼（W翼） · 成立但无可排除`）
  - 选 `r1c7+r7c8` 点翼 → **仍 miss**（不构成 W 翼；不写时间轴）
  - 选整只 4 格 `r1c6/r7c8/r2c4/r7c4` → **仍 inert W-Wing**
  - 数独求解器下一步提示 → **仍隐性数对**（第 7 列/第 3 宫 `r2c7、r3c7=[3,8]` → 删 `r2c7:4,5,7,9、r3c7:4,5,7,9`）
- 回填：本 commit（父 = merge）改根 `README.md`、`artifacts/r49-nx73-wwing/live-after/`、`probe-r49.mjs`、`web/changelog.html`（c49 `latest` 高亮 + 上线/回填记录）、`web/src/update-notes.js`（时间）；功能代码与 merge 完全相同 → 再次部署；线上最终版本为回填 commit（`version.json` 实测；行为与 live-after 实测一致）。
