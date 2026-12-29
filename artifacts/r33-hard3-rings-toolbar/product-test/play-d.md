# play-d 产品测试报告 — R32 live build · Nx55–Nx65（硬核第二批）+ Nx57 用户导出状态

- 时间：2026-12-29 16:58–17:45 CST
- 被测：`http://127.0.0.1:8808/`（R32 dist，16:17 构建；**未改动任何 repo / server / 状态文件**）
- 方式：真实 Chrome（headless shell）+ CDP `Input.dispatchMouseEvent` 真实鼠标点击；DOM 读取盘面/候选/选区/结果卡/时间轴；事件日志 + 定时采样（`/tmp/sudoku-test-agents/play-isolated.mjs` = `play.mjs` 副本 + 固定端口 19104 + 记录每次 click 的 target/落点 + 采样）。
- 干净参考跑：`/tmp/sudoku-test-agents/out-isolated/`（tag `iso`，port **19104**，全程单个 Chrome、无其它 agent 干扰；215 次逻辑工具点击；事件日志 `out-isolated/dbg/events.log`）；同目录 `results.json` 为机读结果。
- 证据副本：`/tmp/sudoku-test-agents/play-d/evidence/`（isolated / jump / s16 / fixtures / states / scripts）。
- 离线对照：`/tmp/sudoku-test-agents/sim.mjs`（逐字复刻 driver 逻辑 + 直接调 `runLogicTool`/`findAllTechniques`，步号 0-indexed；与浏览器逐题对照：10 题步数完全一致，Nx55 多 1 步系 bug-1 造成）。

> 读法：文中 `sN` = driver 的 0-indexed 步号（即第 N+1 次工具操作）；"期望"= 本地检测器为该选区给出的 X-Chain/翼/鱼 match；"实际"= 真实鼠标点击后产品结果卡/历史/盘面。

## 0. 结论摘要

| # | 级别 | 标题 | 状态 |
|---|------|------|------|
| BUG-1 | **P1** | 工具反馈 3 秒自动消失时，右侧工具面板高度跳 66px（整列上跳 33px）→ 真实鼠标点击**丢点**或**点到另一个工具**（翼→唯一解、鱼→ALS） | 已定位根因 + 确定性最小复现；干净跑 215 次点击中 4 次中招（≈1.9%）；Nx57 因此未跑完 |
| BUG-2 | **P2** | 「数链」严格选区评分把**整条被选中的 X链**丢掉：Nx55 s16 选 X链全部 6 格 → 只报 XY链、**漏删 r4c1:4**，并带出只重叠 2 格的 XY 实例删数 | 最小复现；R32 live build 复现；R33（lead 17:30 修复中）已改为 X链 r4c1:4,r4c9:4,r6c9:4（均合法） |

其余：
- 干净跑 10/11 题由真实鼠标点「逻辑」工具现场解出且终盘 = 真解（Nx55/56/58/59/60/61/62/63/64/65）；Nx57 第 21 次操作被 BUG-1 的「点翼→唯一解」拦下（driver 报 not-solved），用 `nx57-s20-state.json` 走真实 UI「导入」后单独验证：选 4 格 → 翼 → **命中 WXYZ-Wing 删 r5c5:5,r5c6:5,r6c1:5 + 自动1 41 格 → 81/81 且全部 = 真解** → Nx57 实际可解，失败纯属 BUG-1。
- 干净跑所有 mismatch 的 `actualE` 全部是**合法删数**（无一个删到真解数字、无错填）；全部是 BUG-1（4 次）或 BUG-2（1 次）。
- 用户导出 Nx57 状态：W-Wing（r1c5+r3c2+r5c3 → 命中 W-Wing 删 r1c3:5）与数链（r4c2:9+r9c5:9 → 命中 X链、异数链 删 r9c2:9）在 R32 均正常；分组链 3 链上限为已知/预期（R33 解锁后可能多删 r5c3:9）。
- 示例 `out-test` Nx25 s10 的 anomaly 也是 **BUG-1**（丢点：结果卡停在上一步「带鳍三剑鱼 r4c8:3」，并非鱼识别错；sim 中 s9=带鳍三剑鱼 r4c8:3、s10=X翼 r9c7:3）。

---

## 1. 每题目结果（干净跑 `out-isolated/results.json`）

| 题 | 解出 | 步数 | 耗时 | 工具使用（subsets/fish/wings/chains） | 异常 |
|----|------|------|------|--------------------------------------|------|
| Nx55 | ✓ | 27 | 91.7s | 9 / 8 / 7 / 3 | s13 BUG-1 丢点（结果卡停在 s12 WXYZ r6c4:1,r7c5:1）；s16 BUG-2 |
| Nx56 | ✓ | 10 | 46.5s | 1 / 6 / 2 / 1 | 无 |
| Nx57（用户题） | ✗ driver / ✓ 终盘已验证 | 21 | 71.0s | 11 / 5 / 4 / 1 | s20 BUG-1 错按钮（翼→唯一解，盘面未变）；import 状态验证末步 WXYZ+自动1 41 格 → 81/81 全对（见 §3） |
| Nx58 | ✓ | 17 | 62.7s | 5 / 5 / 4 / 3 | 无 |
| Nx59 | ✓ | 25 | 88.6s | 9 / 7 / 8 / 1 | s20 BUG-1 丢点（结果卡停在 s19 WXYZ r4c3:8） |
| Nx60 | ✓ | 24 | 82.4s | 8 / 7 / 6 / 3 | 无 |
| Nx61 | ✓ | 13 | 52.9s | 2 / 4 / 6 / 1 | 无 |
| Nx62 | ✓ | 14 | 56.7s | 2 / 6 / 4 / 2 | 无 |
| Nx63 | ✓ | 16 | 62.9s | 3 / 9 / 4 / 0 | s10 BUG-1 丢点（结果卡停在 s9 带鳍水母 r1c3:1） |
| Nx64 | ✓ | 26 | 90.9s | 6 / 11 / 7 / 2 | 无 |
| Nx65 | ✓ | 22 | 83.3s | 3 / 12 / 6 / 1 | 无 |

合计 215 次逻辑工具点击、11 题、10 题现场解出（终盘 = 真解）、1 题（Nx57）被 BUG-1 拦下但末步已验证可解。**全程无错删真解数字 / 无错填**（`wrongE`/`wrongP` 均为空；解出题终盘与 `solveFull(givens)` 完全一致）。

> 说明：driver 的 `--puzzles` 只依赖 tools 家族（数对/数链/翼/鱼/剩余/唯一解）；本次实际触发 subsets/fish/wings/chains，剩余/唯一解未触发；ALS/着色/双色/链/候选色手工交互不在本次驱动范围（仅用户状态导入带出的双色/链/候选色作为注释参与判定，见 §3）。

---

## 2. BUG 清单

### BUG-1（P1）工具面板在反馈自动消失时高度跳 66px → 鼠标点击丢点 / 点到另一个工具

**一句话**：点完一次逻辑工具后，工具反馈行（短，1 行）在 **3 秒**后自动消失、换回 4–5 行的模式提示长文本；`[data-sb-web-right]` 工具卡因此变高 66px，而整列垂直居中（`align-self:center`）→ 工具卡顶部上移 33px、**所有工具按钮在屏幕上瞬间上移 33px**。若此刻鼠标正按在按钮上（mousedown→mouseup 约 25–40ms），抬起时已经落到别的按钮或空隙：轻则 **click 落到容器 DIV、任何工具都不触发**（结果卡/历史停在上一操作，用户以为"点了没反应/结果慢半拍"），重则 **直接跑成另一个工具**（点「翼」→ 实际「唯一解」；点「鱼」→ 实际「ALS」）。

**真实鼠标复现（确定性最小复现，1 条命令）**

```bash
cd /tmp/sudoku-test-agents && node jump-repro.mjs 19133
# 脚本：真实 UI 导入 nx55-s6-state.json（Nx55 第 7 步前盘面，values 30 格）
#   → 真实鼠标点 4 格 r3c1,r3c2,r7c1,r7c2 → 真实鼠标点「鱼」= 命中 X翼 删 r1c1:9,r1c2:9
#   → 反馈出现；Phase A 等 3.4s 采样；Phase B 在 hit+3000+off(ms) 的真实鼠标点击「翼」原位
```
证据：`evidence/jump/`（`phaseA-samples.json`、`phaseB-results.json`、`phaseB2.log`、截图 `A-before-hit.png` / `A-after-expiry.png` / `B-off-22-LOST.png` / `B-off2-WRON.png`）。

**Phase A — 面板跳动的精确读数**（`phaseA-samples.json`；命中时刻 `hitAt.p=11195`）：
- 命中后（反馈存在、结果卡在）：`cardH=580 cardTop=206`；按钮顶 y：鱼 **362**、翼 **310**、唯一解 **362**、ALS **414**。
- `ts=14210`（= hit+3015ms，反馈 `fb` 消失的同一次采样）：`cardH=646`（**+66**）、`cardTop=173`（**−33**）；按钮顶 y：鱼 **329**、翼 **277**、唯一解 **329**、ALS **381**（全部 **−33**）。
- 即：`翼` 原位中心 (1173,333) 在跳动后落在「唯一解」按钮内（唯一解 329–375）；`鱼` 原位中心 (955,385) 在跳动后落在「ALS」按钮内（ALS 381–427；另一次 debug 跑实测 `mouseup` 落点 `under=family:als`、`click` 落点为容器 DIV）。

**Phase B — 真实鼠标在 hit+3000+off 点「翼」原位 (1173,333) 的三态**（`phaseB-results.json` + `phaseB2.log`）：

| off (ms) | 真实结果 | 说明 |
|---------|---------|------|
| −70,−55,−45,−35,−28 | `clicked=["…","family:wings"]`，结果卡变为「未命中 翼」 → OK | 按下/抬起都在跳动前 |
| **−22, −16** | `clicked=["…",""]`（click target = 容器 DIV，无任何 family 被点）；结果卡**仍是上一步「命中 X翼 删 r1c1:9,r1c2:9」** → **丢点** | mousedown 在翼，mouseup 时翼已上移、落点为容器/ALS → click 落在公共祖先 DIV，onClick 不触发 |
| **+2, +6, +10, +14, +18, +24, +30** | `clicked=["…","family:unique"]`；结果卡「未命中 唯一解」 → **点错工具** | 按下时跳动已发生：坐标 (1173,333) 已落在唯一解上 |

> 窗口宽度取决于点击时长：mousedown 在跳动前、mouseup 在跳动后 → 丢点；mousedown 已在跳动后 → 错按钮。真实用户"看到按钮在 A 位置、按下时刚跳走"即错按钮；"按下后跳走"即丢点。

**真实解题 run 中的 4 次命中（干净跑，事件日志 `evidence/isolated/isolated-anomalies.json`）**

| 题/步 | 期望（本地检测器） | 被点/实际 | 证据 |
|-------|-------------------|-----------|------|
| **Nx57 s20（用户题）** | 选 4 格 `r5c3,r6c5,r9c3,r9c5` 点「翼」→ WXYZ 删 `r5c5:5,r5c6:5,r6c1:5` + 自动1 41 格 | 鼠标按在「翼」原位但布局已跳（+2ms 起即点中唯一解，见 Phase B）：**focusin/click 均为 `BUTTON family:unique`**；结果卡「未命中：所选候选组合不构成「唯一解」」；历史无新节点、盘面/选区不变；driver 因 miss 中止，Nx57 not-solved | `evidence/isolated/Nx57-s20-mismatch.png`、`isolated-anomalies.json`（Nx57 s20：`clickSeen:false, foreignClicks:["family:unique"]`） |
| **Nx55 s13** | 选 4 格 `r5c2,r5c6,r5c7,r6c1` 点「翼」→ WXYZ 删 `r6c7:1` | click target=`""`（容器 DIV，工具未触发）；结果卡停在 s12 的 WXYZ `r6c4:1,r7c5:1` | `evidence/isolated/Nx55-s13-mismatch.png`、`isolated-anomalies.json` |
| **Nx59 s20** | 选 4 格 `r4c5,r6c3,r6c4,r6c5` 点「翼」→ WXYZ 删 `r6c6:8` | click target=`""`；结果卡停在 s19 的 WXYZ `r4c3:8`（driver 把它当成新结果，之后多走一步） | `evidence/isolated/Nx59-s20-mismatch.png`、`isolated-anomalies.json` |
| **Nx63 s10** | 选 4 格 `r2c4,r2c5,r3c4,r3c8` 点「翼」→ WXYZ 删 `r3c6:4` | click target=`""`；结果卡停在 s9 的「带鳍水母 删 r1c3:1」（匹配到 带鳍水母 是上一步旧卡） | `evidence/isolated/Nx63-s10-mismatch.png`、`isolated-anomalies.json` |

另：**示例 `out-test` Nx25 s10 同型**：选 4 格 `r3c5,r3c7,r4c5,r4c7` 点「鱼」，结果卡仍是 s9 的「带鳍三剑鱼 删 r4c8:3」；sim 对拍：s9=`带鳍三剑鱼 删 r4c8:3`、s10=`X翼 删 r9c7:3` → 即丢点后旧卡残留，不是带鳍鱼识别错。

**根因（代码级）**：`dsh/plugins/sudoku-board/src/87-board-card.js` 的 toolbar 在 `sidebar` 布局（Web 页 `app.js` 以 `sidebarMode:true` 渲染）把反馈/提示放在同一行：`const fb = tagFeedback && tagFeedback.text ? tagFeedback : null; const noteText = fb ? '' : (note || hint);`（`75-render-ui.js` 735–738 行）。`showFeedback`（87-board-card.js 864–870）3 秒后 `setFeedback({text:'',ok:true})` → `fb` 变空 → note 行从 1 行反馈切回 4–5 行长提示 → 工具卡变高 66px；`web/styles.css` 中桌面 `[data-sb-web-right-col] { align-self:center }`，卡高变化直接让整列上移一半（33px）。注意 `[data-sb-web-right]` 的 `max-height`（~776）未触发内部滚动，是"居中 + 内容变高"造成按钮物理位移。

**用户可见性**：高。每次命中/撤销/全标/自动1/双色/候选色操作都会 `showFeedback` 3s；用户很自然的节奏是"看一眼结果 → 重新选 4 格（约 1.2–1.6s）→ 点下一个工具"，正好落在 ~3s 窗口。干净跑 215 次点击 4 次（1.9%），demo/Nx57 因此直接未完成；错按钮时还会把无关工具（唯一解/ALS）的报错糊到用户脸上（"我点翼怎么提示唯一解/ALS 失败"）。

**最小化**：已最小化。`node jump-repro.mjs` 一轮（~100s）即展示"跳动读数 + 丢点 + 错工具"三态；无需解题。
**建议修法**：反馈与提示共用固定高度（或给 note 行 `min-height` 预留长提示高度、或反馈用覆盖层/固定高度容器），保证 `[data-sb-toolbar]` 高度不随 `feedback` 有无变化；或工具列不要 `align-self:center` 改为顶部对齐（内容变高只向下长）。回归断言：一次命中后等 3.2s，`[data-sb-toolbar]` 的 height 与各 `family:*` 按钮的 `getBoundingClientRect().top` 不变。

---

### BUG-2（P2）「数链」严格选区评分：整条选中的 X链被 XY链顶替并漏删 `r4c1:4`

**复现（真实鼠标，R32 live build）**：`node /tmp/sudoku-test-agents/s16-repro.mjs`（port 19144）。脚本：真实 UI「导入」`evidence/states/nx55-s16-state.json`（Nx55 第 16 步前盘面：values 32 格 / 49 格候选）→ 逻辑页签/多选 → 真实鼠标选格 → 真实鼠标点「数链」。

- **state**：`evidence/states/nx55-s16-state.json`（= sim `Nx55` s15 `stateBefore`，与浏览器 DOM 读数逐格核对一致）。关键候选：`r1c8:[4,9] r2c5:[4,5] r2c9:[4,5] r4c8:[4,9] r5c2:[3,4] r5c5:[1,4]`；`r4c1:[1,3,4,6] r4c9:[4,5,8] r6c9:[2,4,8] r5c7:[1,9]`。
- **selection**（6 格，row-major）：`r1c8, r2c5, r2c9, r4c8, r5c2, r5c5` = 本地 `findAllTechniques` 的 `x-chain` match 的 `patternCells`（整条 X链 6/6 格；用户按检测器结果逐格点选）。点击 **数链**（`family:chains`）。
- **期望**：整条 X链被覆盖 → 至少报「X链」并删 `r4c1:4`（本地 match：`x-chain` patternCells=这 6 格，eliminations=[`r4c1:4`]；离线 R32 `runLogicTool` 与浏览器一致——所以这是产品内部选区评分问题，不是驱动期望错）。
- **实际（R32 live，`evidence/s16/s16-6cells-with-r4c8.json/.png`）**：
  - status `hit`，matched **`XY链`**（无 X链）；elim = `r1c7:9, r4c8:9, r7c2:5, r9c4:6`；**`r4c1:4` 未删**（漏删）。
  - 历史：`逻辑工具：数链（XY链） → 删 r7c2:5、r1c7:9、r4c8:9、r9c4:6`，随后自动1 并入 6 格（`r4c8=4、r1c8=9、r9c4=1、r9c9=3…`）。
  - 3 条 XY 实例中，被应用的 `pat r1c2,r5c2,r5c6,r5c7,r5c5,r7c5,r7c8 → r7c2:5` 与 `pat r2c4,r4c4,r5c6,r5c7,r5c5,r5c2,r9c2 → r9c4:6` 与选区只重叠 2 格（`r5c2,r5c5`）；只有 `pat r1c8,r2c9,r2c5,r5c5,r5c7 → r1c7:9,r4c8:9` 重叠 4 格。
- **对照（同状态，只少选 `r4c8`，5 格 → 点「数链」）**：`hit`，matched **`X链`**，elim = `r4c1:4, r6c9:4`（`evidence/s16/s16-5cells-drop-r4c8.json/.png`，真实鼠标）。→ 用户"少选一个 X链自己的格子"反而才命中 X链，反直觉。
- **离线最小复现（纯函数）**：
  ```js
  // R32 live lib / R33 17:30 前同一实现
  runLogicTool(state,'chains',{selection:['r1c8','r2c5','r2c9','r4c8','r5c2','r5c5'],selectedCandidates:[],annotationCandidates:[],annotationCells:[],strictSelection:true,includeInert:true})
  // R32 => hit XY链  r7c2:5,r1c7:9,r4c8:9,r9c4:6   （X链丢失）
  // R33 (lead 17:30 时点的修复版) => hit X链  r4c1:4,r4c9:4,r6c9:4
  ```
  选候选（6 格上的数字 4：`r1c8:4,r2c5:4,r2c9:4,r4c8:4,r5c2:4,r5c5:4`）同样丢 X链（离线与 R32 一致）。

**根因（`lib/logic-tools.mjs` 严格选区评分，`allInsts` rank 公式）**：
```
chains: rank = techRel*1e6 + techAggElim*5000 + selElim*200 + elimExp*1000 + covExp*100 - patMiss*500 - patSize*5
```
- X链实例（整条选中）：`techRel=6`（6 个选中格都在其 pattern∪elim 格内）、`covExp=6`、`patMiss=0`、`elimExp=0`、`patSize=6` → **6,000,570**。
- XY实例#2（pat `r1c8,r2c9,r2c5,r5c5,r5c7`，删 `r1c7:9,r4c8:9`）：`techRel=6`（**`r4c8` 是它的待删格**，被计入 `cells` 集合）、`covExp=4`、**`elimExp=1`**（选中格 `r4c8` 不是它 pattern 但是它的待删格 → +1000）、`patMiss=1`、`patSize=5` → **6,000,875** > X链。
- `keptTechs = 所有技巧中 score 最大者` → 只保留 `xy-chain`，X链整条被**丢弃**（`!kept.length` 分支不会触发；`keptTechs` 只含 xy-chain）。即 `elimExp`（"用户把待删格也选进来"）被 X链自己的模式格 `r4c8` 触发，误杀了全覆盖的 X链。

**删数合法性**：actualE 4 个删数均**不是**真解数字（真解：`r1c7=2, r4c8=4, r7c2=3, r9c4=1`；被删 `9/9/5/6`；自动1 后 `r4c8=4` 正确填入）；`r4c1:4` 也合法（真解 `r4c1=3`）；R33 新结果 `r4c9:4,r6c9:4` 也合法（真解 `r4c9=8,r6c9=2`）。→ **不是错删，是漏删 + 带出弱相关实例的删数**（弱相关删数本身有效，但把"整条被选中的 X链"整条丢掉是主要问题）。
**用户可见性**：中。用户按自己看到/检测器给的整条 X链选格 → 得到另一套删数、漏掉 `r4c1:4`；多选了一个 X链格 `r4c8` 反而使 X链消失。
**最小化**：已最小化（`s16-repro.mjs` 两轮 import；离线 1 次 `runLogicTool` 调用）。
**修复建议**：整条选区覆盖（`covExp`/`patMiss`）优先于 `elimExp`（如 `elimExp*100` 或 `techRel` 之外再加 `covExp*1000`、或对同一技巧族"全覆盖选中实例"单独保留）；回归用例：`nx55-s16-state.json` + selection 6 格 → 结果含 X链 且含 `r4c1:4`（R33 当前输出 X链 `r4c1:4,r4c9:4,r6c9:4` 可作为期望基线之一）。

---

## 3. 用户 Nx57 导出状态（真实鼠标）

**W-Wing**（`r32-wwing-state.json`，真实 UI 导入 → 逻辑页签/多选 → 真实鼠标选格 → 点「翼」）：
- `r1c5,r3c2,r5c3`（r1c5 已填 3）→ **命中 W-Wing，删 `r1c3:5`**；解释：`两个双值格 r3c2、r5c3 都是 [3,5]；数字 3 的强链 r9c2–r9c3（第 9 行）…`；历史 `逻辑工具：翼（W翼） → 删 r1c3:5`。截图 `evidence/fixtures/wwing-before-click.png` / `wwing-after-click.png`。
- 只选两翼 `r3c2,r5c3`（不选已填的 r1c5）→ 同样**命中 W-Wing 删 `r1c3:5`**（已填格不参与否决，符合续三十二修复）。
- 只选 `r1c5,r3c2`（缺一翼）→ miss（预期）；`r1c5,r3c2,r5c3` + 无关空格 `r9c9` → **miss**（R32 续二十八/三十二的严格性设计："无关的未填格 r9c9 仍 miss"，防 W翼顶替摩天楼；changelog 明确保留）。已核对不是 bug；若产品想放宽"多选无关空格容忍"，这是已知取舍。
- 导出状态里的 `twoNets`（navy-yellow r4c2:9 / pine-pink r3c5:2）、白框 `candColors` 均正常导入并参与注释候选计算，不影响上述命中。

**数链**（`r32-chain-state.json`，真实 UI 导入 → 逻辑页签 → 真实鼠标点候选 `r4c2:9`、`r9c5:9` → 点「数链」）：
- 工具候选多选读数 `toolCands=["r4c2:9","r9c5:9"]` → 点「数链」→ **命中 `X链、异数链`，删 `r9c2:9`**；结果卡：`X链：分组单数链（Grouped X-Chain）：数字 9 的链 r4c2 = r4c6 - {r7c6,r8c6} = r9c5 …`；历史 `逻辑工具：数链（X链+1） → 删 r9c2:9`。截图 `evidence/fixtures/chain-before-cand.png` / `chain-after-cand.png` / `chain-after-click.png`。
- 选格 `r4c2,r9c5`（不点候选）→ 同样命中 `X链、异数链` 删 `r9c2:9`。
- R32 分组链只做 3 链（`r4c2 = r4c6 - {r7c6,r8c6} = r9c5` → 只删 `r9c2:9`；不扩展 5 链另删 `r5c3:9`）→ **已知/预期**，R33 解锁后输出变化不算回归；除该点外该状态无其它问题（AIC 同数字端点 `r4c2:9 ↔ r9c5:9` 也正常并入异数链；双色/链/候选色注释未干扰）。

**Nx57 末步（第 21 次操作）单独验证**（`nx57-s20-state.json` = clean run 第 20 步后状态，values 40 格；真实 UI 导入 → 开自动1 → 真实鼠标选 4 格 `r5c3,r6c5,r9c3,r9c5` → 点「翼」）：
- 结果：**命中 `WXYZ-Wing`，删 `r5c5:5,r5c6:5,r6c1:5`**；反馈 `自动1：填入 r5c5=2、r5c6=3、r5c3=5、r6c1=3 等共 41 格；已并入「逻辑工具：翼（WXYZ翼） → 删 …」任务`；历史 `逻辑工具：翼（WXYZ翼） → 删 r5c5:5、r5c6:5、r6c1:5（自动1 41 格）`；读回 `valuesN=81`，81 格与真解逐格一致（wrong=[]）。截图 `evidence/fixtures/nx57-s20-final.png`。
- 结论：Nx57 可完整解出；clean run 的 not-solved 仅因 s20 的 BUG-1（翼→唯一解）。

---

## 4. 已核对不是 bug / 预期行为

1. **旧 `out-play-d` 后段（Nx59 s19 起）的异常 = 跨 agent CDP 端口碰撞**（非产品）：`harness.mjs` 旧版随机取 18800–18999，新 Chrome 起不来时 `fetch(port/json/list)` 连到了别的 agent 的 Chrome → 两个 driver 共用一页。证据：我的 instrumented 跑（`out-inst/dbg/events.log`）同一步每格被点两次、`family:subsets` 与 `family:fish` 在 41ms 内先后被点；play-d 的 Nx60 `missing family:chains` / Nx61「点数对却提示鱼」/ Nx62 no-result / Nx63 空，时间与我的 `play-inst` 跑重合。干净跑（port 19104）下 Nx59/Nx60/Nx61/Nx62/Nx63 **全部 0 anomaly 解出**；旧跑 Nx59 s19「点翼却报唯一解」与 BUG-1 的错按钮同型、无法再区分碰撞与否（干净跑同型已由 Nx57 s20 事件日志确证为 BUG-1）。lead 已把 harness 默认端口改为 20000+pid%20000。
2. **`Nx55 s16` XY链的 4 个删数全部合法**（无错删）；问题是漏 X链 `r4c1:4`（BUG-2）。
3. **`Nx57 s19` X链多删 `r9c3:5`**（本地 match 只期望 `r3c1:5`）：同一条 X链在选区（6 格）下覆盖到第二个实例；`r9c3:5` 合法（真解 `r9c3=8`），且 `wrongE=[]` → 接受，不报。
4. **带鳍鱼识别**：driver 以 `patternCells`（含鳍格）真实鼠标选格时，带鳍 X翼 / 带鳍三剑鱼 / 带鳍水母 全部命中且删数 = 检测器（Nx57 s10 带鳍X翼、s11 带鳍三剑鱼、s14 带鳍X翼、s18 带鳍X翼；Nx55 s7/s8 带鳍X翼；Nx59 s16/s17；Nx63 s9 带鳍水母…）。未发现"识别了但不删/错删/误报"；示例 Nx25 s10 的带鳍三剑鱼 = BUG-1 旧卡残留，与鱼无关。
5. **自动1**：所有题 auto1 触发的填入与 sim 逐步一致，终盘 = 真解；并入标签正确（如 `…（自动1 41 格）`、`…（自动1 7 格·含 5 个区块唯一位置）`、`自动1：填入 …；已并入「…」任务`），反馈/历史与盘面一致；未发现自动1 错填/漏填。
6. **`数链` 用户状态的分组 3 链上限**：R32 已知限制（R33 解锁后预期变化）；本次 R32 行为与 changelog 一致（只删 `r9c2:9`）。
7. **`W-Wing` 选区严格性**：`r1c5+r3c2+r5c3` 与 `r3c2+r5c3` 命中；`r1c5+r3c2` miss；`+无关空格 r9c9` miss（R32 设计；已核对不是 bug，属可用性取舍）。
8. **结果卡/历史文案**：命中/未命中/成立但无可排除/自动1 并入 的 text/feedback/history 在干净跑中均与盘面一致；`data-sb-tool-elim` 的 `appliedE` 与实际删数一致（唯一一次"旧卡"是 BUG-1 丢点，不算文案问题）。

## 5. 未复现 / 存疑（不计入 bug）

- `fixtures-browser.mjs` 的 W-Wing 第 3 变体（先命中一次 → 撤销 → 选 `r1c5,r3c2` → 点翼）曾出现一次命中 `W-Wing 删 r8c1:5`（实例 pat `r6c1,r9c2,r3c1,r3c2`）；按完全相同的步骤用 `wwing-probe2.mjs` / `wwing-probe3.mjs` 重放 2 次均为 **miss**（与离线一致），且单独从 fresh 选 `r1c5,r3c2` 也为 miss（`wwing-probe.mjs`）。未复现，可能是我该脚本 undo/选区时序的一次异常态，暂不报；真实用户场景（三格/两翼）稳定命中 `r1c3:5`。

## 6. 覆盖与限制

- 仅经典 9×9 内置题 Nx55–Nx65；chaos 未测；仅 1280×900 桌面视口（`sidebarMode:true` 的 Web 布局）。
- 驱动只用「逻辑」页签 + 全标候选/自动1/多选/撤销（`play-isolated.mjs`）；未系统测试 链/双色/候选色/着色/ALS 手工交互、自动1 区块唯一位置逐项计数（仅终盘与 sim 对拍一致）、带鳍鱼"漏选 1 格"规则、移动端布局（BUG-1 的按钮位移在移动端可能不同）。
- R33 源码在 17:30 被 lead 修改（修复 BUG-2 的评分等）；本报告的"实际"一律以 **R32 live build（8808 端口 dist）** 为准；离线对照同时标注 R32 与 17:30 的 R33 输出。

## 7. 最终总结

干净隔离跑（固定端口 19104、真实鼠标、215 次逻辑工具点击）下，R32 的逻辑工具核心检测/删数/自动1/历史/反馈**总体正确**：11 题中 10 题现场解出且终盘与真解一致、全程无错删真解数字/无错填，Nx57 末步单独验证也全对。但存在两个真实产品问题：**BUG-1（P1）** 是 UI 层的"3 秒反馈消失 → 工具面板高度跳 66px/按钮上跳 33px"，让真实点击在 ~1.9% 的情况下丢点（结果卡停在上一操作）或点到别的工具（翼→唯一解、鱼→ALS），是本次 Nx57 未解出的直接原因，也是示例 Nx25 s10 异常的真相；已给出确定性最小复现（`jump-repro.mjs`）与根因/修法。**BUG-2（P2）** 是"数链"严格选区评分让整条被选中的 X链被 XY链的 `elimExp` 加分误杀，漏删 `r4c1:4` 并带出弱相关 XY 实例；已最小化（`s16-repro.mjs` + 离线 `runLogicTool`），R33 修复版已能报出 X链及合法的 `r4c1:4,r4c9:4,r6c9:4`。用户导出 Nx57 状态（W-Wing / 数链）在 R32 下行为与修复说明一致，无新问题；此前的 `out-play-d` 后段异常已归因为跨 agent CDP 端口碰撞（非产品）。建议 lead 合入 BUG-1 修复后用 `jump-repro.mjs` 复验（按钮 rect 在 3.2s 内不变、off∈[−25,+35] 全部落在目标工具），并用 `nx55-s16-state.json` + 6 格选区做 BUG-2 的回归用例。
