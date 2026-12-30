# 续四十七 · Nx66 数字 4 带鳍三剑鱼：只选鱼身（漏选两片鳍）也命中并删 r2c5:4

> 用户 12-30 18:40（Nx66 硬核 ㉑ · 状态 `e02ab181`）：
> 「这个数字4的鱼判断出来了，但是没有正确找到能删的数 r2c5n4: 请分析当前盘面并给下一步提示（优先简单技巧 / 我可能漏看的技巧）；不用直接给完整答案，也不用直接替我填数。」

## 复现（Before = 线上 R46 `458b932d3883`，2026-12-30 18:49–18:50 实测）

用户快照选区 8 格：`r2c6, r2c8, r3c7, r5c4, r5c8, r8c4, r8c6, r9c9`（r9c9 是已填 4；多选保留状态）。其中构成数字 4 带鳍三剑鱼鱼身的 6 格：`r2c6, r2c8, r5c4, r5c8, r8c4, r8c6`；两片鳍 `r1c6、r3c6` **没有选**。

- 只选鱼身 6 格点「鱼」→ **`成立：带鳍 X翼` / `成立但无可排除`**（inert，无删数，候选仍 143，时间轴记 `逻辑工具：鱼（带鳍X翼） · 成立但无可排除`）。
- 用户原选区 8 格点「鱼」→ 同样 inert `带鳍 X翼`（`成立但无可排除 ×2`），**没有删 `r2c5:4`**。
- 实际成立的鱼：**带鳍三剑鱼**（数字 4 在第 4、6、8 列，覆盖第 2、5、8 行；两片鳍 `r1c6、r3c6` 都在第 2 宫；排除鳍宫∩覆盖线上的 4 → `r2c5:4`）；此外同盘还有带鳍三剑鱼（列 2/5/8，鳍 r4c5/r6c5 → 删 r5c4:4）、带鳍水母（行 3/4/6/7，鳍 r3c6 → 删 r1c5:4、r2c5:4）等。

## 根因

`logic-tools.mjs` `strictInstanceOk` 的鱼分支：
```js
const isFinned = (inst.fins && inst.fins.length) || /^finned-fish-/.test(inst.kind)
if (isFinned) {
  const missing = pat.filter((c) => !selSet.has(c)).length   // pat = 鱼身 + 鱼鳍
  if (missing > 1) return false
}
```
`patternCells` 包含鱼鳍格，`missing ≤ 1` 把**鱼鳍**也当成必选格 → 用户选齐鱼身 6 格、没选两片鳍（`missing = 2`）时，带鳍三剑鱼被严格过滤掉；剩下能匹配选区的只有 inert 带鳍 X翼（4 格 `r2c8,r5c4,r5c8,r8c4`，成鱼但鳍宫覆盖线上没有可删的 4）→ 只报「成立但无可排除」。

## 修（`lib/logic-tools.mjs` 鱼分支；保留 R26「漏选 1 格也认」与半条鱼不凑数）

- **鱼身（非鳍格）全选** → 鳍格 `0..n` 个未选都认（鳍只是成鱼条件，用户不必点鳍格）；
- **鱼身漏 1 格** → 仅当鳍格全选时认（= 整条鱼只漏 1 格；R26 Nx57 语义：漏鳍格或漏 1 个鱼身格都仍命中）；
- **鱼身漏 ≥2 格** → 不认（只选 2 格不自动补全整条鱼；保留 `partial fish selection must not auto-complete`）。

修复后（同盘/同选区，1280×900）：
- 只选鱼身 6 格 → **命中「带鳍三剑鱼」删 `r2c5:4`**（候选 143→142；时间轴 `逻辑工具：鱼（带鳍三剑鱼） → 删 r2c5:4`；撤销回 143）。
- 用户原选区 8 格（含 r3c7 与已填 r9c9 冗余）→ 同样 **命中「带鳍三剑鱼」删 `r2c5:4`**。
- 只选 4 格（`r2c8,r5c4,r5c8,r8c4`）→ 仍 inert `带鳍 X翼`、不误删；只选 2 格 → miss。

## Before / After（Before = 线上 R46 `458b932d3883`；After = 本批；同 Nx66 `e02ab181`、同选区、1280×900）

**A. 只选鱼身 6 格：Before `成立：带鳍 X翼`（无可排除，候选 143）→ After `命中：带鳍三剑鱼 ✓` 删 r2c5:4（候选 143→142）**
![fish base](r47-before-after-fish-base.png)

**B. 用户原选区 8 格（6 鱼身 + r3c7 + 已填 r9c9）：Before inert `带鳍 X翼` → After `命中：带鳍三剑鱼 ✓` 删 r2c5:4**
![fish user](r47-before-after-fish-user.png)

原始 facts：`before/before-facts.json`（线上 R46）、`after/after-facts.json`（本批）；单图在 `before/`、`after/`。

## 这盘的下一步提示（随 18:50 回复发用户）

- **简单优先**：第 5 列**隐性数对 `{2,5}`** 只在 `r2c5、r9c5`（第 5 列显性四数组 `r1c5/r4c5/r5c5/r6c5 = {1,3,4,6}` 同删）→ 删 `r2c5:4、r2c5:6、r9c5:6`。
- 锁定/剩余：第 5 宫数字 1 只在 `r4c5、r6c5` → 删 `r1c5:1`；第 4 列数字 1 只在 `r7c4、r8c4` → 删 `r7c6:1、r8c6:1`；第 9 宫数字 5 只在 `r7c7、r9c7` → 删 `r6c7:5`。
- 用户指出的数字 4 鱼：带鳍三剑鱼（第 4/6/8 列盖第 2/5/8 行，鳍 `r1c6、r3c6` 在第 2 宫）→ 删 `r2c5:4`；同盘还有带鳍三剑鱼（列 2/5/8 → 删 `r5c4:4`）、带鳍水母（→ 删 `r1c5:4、r2c5:4`）。

## 验证

- `web npm test` EXIT 0（`logic-tools.test.mjs` 新增 Nx66 断言：用户 8 格/鱼身 6 格 → 带鳍三剑鱼删 r2c5:4；4 格 inert；2 格 miss；R26 Nx57 仍双删 r9c2:9、r5c3:9；matrix 79/79）。
- `dsh/plugins/sudoku-board`: `npm test` EXIT 0；`build-client --check` up to date。
- E2E 新增 `r47` loop **6 checks**（导入 Nx66 → 鱼身 6 格 hit 带鳍三剑鱼删 r2c5:4 → 撤销 → 用户 8 格 hit → 4 格 inert → 2 格 miss）；本地 `logicsel` 39、`testdev` 37、`v1tools` 32、`r46` 9、`r37` 14、`recordimport` 14、`alswxyz` 14、`update` 21 全过；全量 **43 loops / 768 checks**（原 42/762 + r47 6）由部署 CI 验证。

## 边界

- 只对**带鳍鱼**（finned X翼/三剑鱼/水母）放宽鳍格必选；普通鱼（X翼/三剑鱼/水母）仍要求整条鱼都在所选格内。
- 鱼身漏 1 格仍须鳍格全选（整条鱼只漏 1 格）；鱼身漏 ≥2 格不算（不自动补全半条鱼）。
- 带鳍鱼的可删数仍是「鳍宫 ∩ 覆盖线」上的该数字候选；无候选时保留 inert「成鱼但无可排除」。

## 线上真机复测（live `3fb53db978b3`，deploy `52735876091` success，2026-12-30 19:14 实测）

合并后线上版本 `3fb53db978b3`（PR #73 merge `3fb53db`；deploy `52735876091` success，CI `PASS: 43/43 loops, 768 checks, 0 failed`）真机复测（`probe-nx66.mjs`，新 Nx66 导入 `e02ab181`，1280×900，与 Before/After 同场景）：

- **只选鱼身 6 格**（`r2c6,r2c8,r5c4,r5c8,r8c4,r8c6`；漏两片鳍 r1c6/r3c6）：`命中：带鳍三剑鱼`，删 **`r2c5:4`**（候选 143→142）；时间轴 `逻辑工具：鱼（带鳍三剑鱼） → 删 r2c5:4`；撤销回 143（`撤销：逻辑工具：鱼（带鳍三剑鱼） → 删 r2c5:4`）。与本地 After 一致（Before 线上 R46 同选区为 inert `带鳍 X翼`）。
- **用户原选区 8 格**（`r9c9` 先选 + `r2c6,r2c8,r3c7,r5c4,r5c8,r8c4,r8c6`，共 8 格）：`命中：带鳍三剑鱼`，删 **`r2c5:4`**（候选 143→142）；多余 r3c7/已填 r9c9 不挡。
- 证据：`live-after/live-after-fish-base.png`、`live-after/live-after-fish-user.png`、`live-after/live-after-facts.json`。

> 上线回填：`0a8e80e`（本 README live 段 + `live-after/` 证据 + README/changelog 线上记录）→ 再部署；live 版本以 `version.json` 为准（功能代码同 `3fb53db`）。
