# 续二十六 证据 · 带鳍鱼漏选 1 格（漏点鳍格 / 鱼身）也认 —— Nx57 带鳍三剑鱼「识别了却不删数」修复

日期：2026-12-29 上午（用户 10:46 UTC 反馈，Nx57 · 状态 `3166aabc`）
PR：#54（合并/部署/live 后回填 §5）

## 1. 用户反馈与复现

用户原话（10:46）：「bug反馈，带鳍剑鱼识别出来了，但是没有正确删数：请分析当前盘面并给下一步提示（优先简单技巧 / 我可能漏看的技巧）；不用直接给完整答案，也不用直接替我填数。」并贴了 Nx57 状态导出（`3166aabc`，37 已填 / 44 候选；带鳍三剑鱼/带鳍水母 + 双值白框 74 + 双色网 2 组）。

复现（`probe-r26-finned.mjs`，注入用户导出的同一盘面/同一选区 8 格/同一「鱼」键）：

- 盘面：`nx57-bug-state.json`（= 用户导出状态 JSON）；选区 8 格 = `r4c6, r6c9, r7c3, r7c6, r7c7, r8c3, r8c6, r8c7`。
- **Before（线上续二十五 `f419c74db849`）**：点「鱼」→ 结果卡显示 **带鳍三剑鱼**，但 `status=inert`：「成立但无可排除：带鳍三剑鱼（盘面不变）」；r9c2 候选 `3 5 9`、r5c3 候选 `3 5 9` 未变；时间轴只有「开始」。**这正是用户说的「识别出来了，但是没有正确删数」。**

## 2. 根因

盘面上存在一条 8 格带鳍三剑鱼（数字 9）：`r4c2, r4c6, r7c3, r7c6, r7c7, r8c3, r8c6, r8c7`。它有**两条有效实例**（同一组 8 格、不同鳍/覆盖线）：

| 实例 | 基准行 | 覆盖列 | 鳍（同宫） | 正确删数 |
| --- | --- | --- | --- | --- |
| ① | 行 4,7,8 | 列 2,6,7 | `r7c3,r8c3`（宫 7） | **r9c2:9**（宫 7 ∩ 列 2） |
| ② | 行 4,7,8 | 列 3,6,7 | `r4c2`（宫 4） | **r5c3:9**（宫 4 ∩ 列 3） |

用户选的 8 格 = 7 个鱼格（`r4c6,r7c3,r7c6,r7c7,r8c3,r8c6,r8c7`，**漏了 r4c2**）+ `r6c9`（无关格）。

- 旧版 `strictInstanceOk` 对 `fish` 家族要求 `patternCells` **全部**在所选格内（鱼家族提示也叫「把整条鱼 / 带鳍的候选都点上」）→ 两条有效实例都因缺 `r4c2` 被滤掉。
- 但该盘有 2 组双色网（`navy-yellow: r2c1:8`、`pine-pink: r3c1:7`）；`handleToolRun` 把双色网节点/染色等 **annotation 的 20 格并入选区**（续二十二「染色/链也考虑」）→ 并集 24 格凑全了另外一批**「成鱼但无可排除」**的带鳍三剑鱼实例（inert）→ 结果卡显示「带鳍三剑鱼」但删数为空（inert）。
- 结果：用户看到「带鳍三剑鱼」被识别，却没有任何删数；真正有删数的两条有效鱼因漏点鳍格没被选中。

## 3. 修复

`dsh/plugins/sudoku-board/lib/logic-tools.mjs` → `strictInstanceOk`：

```js
if (family === 'fish') {
  const isFinned = (Array.isArray(inst.fins) && inst.fins.length > 0) || /^finned-fish-/.test(String(inst.kind || ''))
  if (isFinned) {
    const missing = pat.filter((c) => !selSet.has(c)).length
    if (missing > 1) return false          // 带鳍鱼允许漏选 ≤1 格（漏点鳍格 / 鱼身 1 格也认）
  } else if (!covers) return false          // 普通鱼仍要求整条鱼都在所选格内
  if (single && digits.length && !digits.every((d) => Number(d) === Number(inst.digit))) return false
  return true
}
```

- 带鳍鱼（finned-fish-2/3/4：带鳍 X翼 / 带鳍三剑鱼 / 带鳍水母）统一允许 patternCells 漏选 ≤1 格；普通鱼（X翼/三剑鱼/水母）不变。
- 每个命中实例本身是盘面上合法成立的鱼（引擎 `detectFinnedFish` 验证），宽松只影响「用户选区能否触发该实例」；删数仍严格是该实例的合法删数——不会凭空造模式或误删。漏 2 格以上仍不命中。
- 同一 8 格鱼的两条实例都允许缺 1 格 → 用户选区同时命中 ① ② → 合并删数 **r9c2:9、r5c3:9**。
- 提示文案（鱼家族 hint）补：「带鳍鱼漏选 1 格、如漏点鳍格也认」。

**临时绕过（线上旧版）**：把鳍格 `r4c2` 也选上（凑齐 8 个鱼格 `r4c2,r4c6,r7c3,r7c6,r7c7,r8c3,r8c6,r8c7`）再点「鱼」，旧版也命中并删 `r9c2:9、r5c3:9`（同 fixture 已验证）。

## 4. Before / After

**Before = 线上续二十五 `f419c74db849`（10:55 CST 抓）**；**After = 本地续二十六 `c7bf6250f3fe`（代码 commit `c7bf625`）**；同一 `probe-r26-finned.mjs`、同一盘面/选区/「鱼」键/1280×900。截图 `before/finned-before.png`、`after/finned-after.png`、读数 `results-*.json`、汇总图 `before-after.png`。

| | Before（线上 R25 `f419c74db849`） | After（本地 R26 `c7bf6250f3fe`） |
| --- | --- | --- |
| 选区 | 已选 8 格 `r4c6 r6c9 r7c3 r7c6 r7c7 r8c3 r8c6 r8c7` | 同左 |
| 结果 | `inert`「成立但无可排除：带鳍三剑鱼（盘面不变）」 | **`hit`「命中：带鳍三剑鱼，删 r9c2:9、r5c3:9；已记入时间轴，可撤销」** |
| r9c2 候选 | `3 5 9` | **`3 5`**（9 已删） |
| r5c3 候选 | `3 5 9` | **`3 5`**（9 已删） |
| 时间轴 | `["开始"]` | `["开始", "逻辑工具：鱼（带鳍三剑鱼） → 删 r9c2:9、r5c3:9"]` |

## 5. 验证（本轮实际跑过）

- `web/test/logic-tools.test.mjs`：新增 fixture `r26-nx57-finned.json` + 单测：用户 8 格 → hit 带鳍三剑鱼 删 `r5c3:9,r9c2:9`；全选 8 鱼格同样；只选 2 格 → miss 无删数；漏 2 格以上 → 不 hit 无删数。`web npm test` 全绿。
- 全量 tool-loop 本地：**34/34 loops，629 checks，0 failed**（`artifacts/tool-loop/r26-full.log`、`r26-full.json`；构建 `c7bf6250f3fe` / 代码 `c7bf625`；CI deploy job 重跑同样 34/629 通过）。
- `v1tools` / `testdev`（鱼选区、Nx36 三剑鱼、带鳍鱼等回归）见全量；CI deploy 再跑全量。
- Live 复测：见 §6。

## 6. 线上验证（2026-12-29 11:12–11:16 CST）

- PR #54 合并：merge commit **`ffa15627598ff0eae97e069392afc3eef7a9a508`**（11:03:51 CST）；deploy run [`52437976619`](https://github.com/penglingwei/sudoku-board-dsh/actions/runs/52437976619) **success**（8m33s；workflow `check:tools` 34/629 通过）。
- 线上 `version.json`：`f419c74db849` → **`ffa15627598f`**（11:12:42 CST 起）。
- Live 复测（`probe-r26-finned.mjs` 对 `https://penglingwei.github.io/sudoku-board-dsh/`，注入 Nx57 盘面 `3166aabc`、同选区 8 格 `r4c6 r6c9 r7c3 r7c6 r7c7 r8c3 r8c6 r8c7`、点「鱼」；`live-after/` + `live-compare.log`；**5/5 PASS**）：
  - live：`hit`「命中：带鳍三剑鱼，删 r9c2:9、r5c3:9；已记入时间轴，可撤销」；r9c2 候选 `3 5`、r5c3 候选 `3 5`（r4c2 保持 `7 9`）；时间轴 `["开始","逻辑工具：鱼（带鳍三剑鱼） → 删 r9c2:9、r5c3:9"]`。
  - 与本地 After（`c7bf6250f3fe`）反馈/状态/候选/时间轴逐项一致。
  - Before（线上续二十五 `f419c74db849`，10:55 CST 抓）：`inert`「成立但无可排除：带鳍三剑鱼（盘面不变）」、r9c2/r5c3 仍 `3 5 9`、时间轴仅「开始」。
- 线上 `changelog.html` 复核：`r26=1 c26=1 续二十六=5 r25live_f419=4 r25_live6=1`。
- 文档：live 读数补记于 main docs commit `8a2e6a1`（main）（本 README / 根 README / plugin README / SKILL 11av）。
