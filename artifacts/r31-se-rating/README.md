# 续三十一（2026-12-29 14:21）：内置题显示 SE 风格参考分（1.0–11.9，自算非官方）

用户 14:21：
> 这个可以 SE 评分（Sudoku Explainer，1.0–11.9，按最难技巧）是解题圈最常引用的数值参照，但非官方标准

（此前 14:06 问「难度评分有公认系统吗 / 顶流网站与油管主用什么评分」；调研结论：没有官方统一标准，网站多用自家标签/分数，SE 1–11 是解题圈常用数值参照，HoDoKu 是技巧驱动难度；用户选定 SE 风格。）

## 1. Before / After 身份

| | 构建 | 说明 |
| --- | --- | --- |
| Before | 线上续三十 **`feaa43dcaa03`**（14:37 CST 起） | 选关卡片只有关卡标签/给定数/做过/时间，无 SE 分；底部说明无 SE 文案 |
| After | 本地续三十一 **`5c70ef6c1a17-dirty`** | R30 代码 + SE 参考分；与合并后 R31 同代码树 |

同一 `probe-r31.mjs`、同一 Chrome 1280×900 / 390×844，先选 Nx57（硬核 ⑫，列表靠下）再打开选关；Before 由 `https://penglingwei.github.io/sudoku-board-dsh/` 抓，After 由本地 `http://127.0.0.1:8807/` 抓；无 mock。

## 2. 做了什么

- **`web/src/se-rating.js`（纯 ESM）**：SE 风格参考分 1.0–11.9：
  - 用我们已实现的检测器做「由简到难」逻辑求解：每一步按 `SE_LADDER`（权重升序）试，命中就应用（填数 + 删候选）并重来；
  - 难度分 = 用过的最难技巧权重 + 0.1 ×（该最难技巧多用次数 − 1），夹在 1.0–11.9、保留 1 位小数；
  - 权重表（`SE_WEIGHTS`，社区 SE 档位近似、非官方逐字）：单数 1.0–1.5、区块 2.0、数组 3.0–4.2、X翼 4.0、XY/XYZ/W/WXYZ 4.2–4.6、带鳍鱼 5.0–5.6、染色 5.0、UR 4.6–5.0、BUG+1 5.6、X链 6.0、XY链/环 6.5–6.8、强制链 8.5、回溯 9.6–11.9；
  - 兜底：逻辑阶梯解不动 → 双值格试数（强制链 8.5）→ MRV 回溯（9.6 + 0.3×(guess−1)，≤11.9）；内置 40 题当前全部由逻辑阶梯解出（0 题用到强制/回溯）。
- **`web/scripts/gen-se-ratings.mjs` → `web/src/se-ratings.js`**：为内置 40 题（Nx25–Nx65）生成静态评分表（`score` / `maxTechnique` / `steps` / `forced`）；`--check` 可校验是否过期；构建不重算（确定性）。
- **选关卡片**（`web/src/app.js` + `web/styles.css`）：卡片右上角显示 `SE x.x`（`[data-web-picker-rating]`，`data-se-score`）；`title` / `aria-label` 写「SE 参考 x.x（自算非官方；最难技巧、步数）」；底部说明写明「SE 风格参考分（1.0–11.9，按最难技巧自算，非官方 Sudoku Explainer；与关卡标签不一一对应）」。卡片高度 108px 不变，续二十九的「停在当前卡居中」、筛选、切题、做过、计时均不变；手机 390 不横向溢出。
- **`web/test/se-rating.test.mjs`**（加入 `npm test`）：单空盘 → 1.0；权重阶梯单调；40 题范围/精度/确定性；抽查实时计算 == 生成表（Nx36 WXYZ 4.6、Nx57 x-chain 6.0、Nx25 xy-chain 6.5、Nx41 UR 4.8、Nx42 BUG+1 5.6、Nx65 6.5）；`seLabel`/未知题。
- `web/scripts/tool-loop-check.mjs` picker 闭环 14→15 项（40 卡都有 SE、Nx57=6.0、Nx36=4.6、Nx25=6.5、aria、说明文案）。

## 3. Before / After 读数

| 场景 | Before 线上续三十 `feaa43dcaa03` | After 本地续三十一 `5c70ef6c1a17-dirty` |
| --- | --- | --- |
| 桌面 1280×900 选关 40 张卡 | 无 `[data-web-picker-rating]`；底部无 SE 文案；Nx57 居中（scrollTop 612/646、中心差 0、卡高 108px） | 40 张卡都有 `SE x.x`：Nx57=SE 6.0、Nx36=SE 4.6、Nx25=SE 6.5、Nx41=SE 4.8、Nx42=SE 5.6、Nx65=SE 6.5；aria 带「SE 参考 6.0」；底部说明含 SE 风格参考分/自算/非官方；Nx57 仍居中（中心差 0、卡高 108px 不变；底部说明变长使滚动区 max 646→662，仍居中，scrollTop 612→620） |
| 手机 390×844 选关 | 无 SE 分；当前卡居中差 0、无横向溢出 | 40 卡都有 SE 分；当前卡居中差 0、scrollW=390≤vw；无横向溢出 |

证据：`r31-before-after-1.png`（桌面 + 手机 Before/After）；原图/读数 `before/`、`after/`；`scripts/probe-r31.mjs` 可对同两地址重抓。

## 4. 验证

- `web npm test` 全绿（新增 `se-rating.test.mjs`；`logic-tools`/矩阵/puzzles/solver 等照旧）。
- `dsh/plugins/sudoku-board npm test` 全绿（client.js 未改，纯 web 层）。
- `picker` 闭环 **15/15**（SE 卡片 + 续二十九定位/筛选/手机回归）。
- 全量 tool-loop：**38 loops / 706 checks**（本地全量与 CI deploy `check:tools` 在构建产物上跑；见 §6）。
- 证据：`artifacts/r31-se-rating/`（`r31-before-after-1.png`、`before/`、`after/`、`scripts/`、`logs/`）。

## 5. 限制

- 只内置 40 题（Nx25–Nx65）有 SE 参考分；自选题/导入题不显示（后续可按需给当前题实时算）。
- 权重表是社区常见 SE 档位的近似，不是 Sudoku Explainer 源码逐字移植；界面/文档称「SE 参考分（自算，非官方）」。
- 我们的 AIC/强制链检测器还没实现：逻辑阶梯解不动时用强制链（8.5）/回溯（9.6–11.9）兜底；内置 40 题当前 0 题用到。
- SE 分与站点关卡标签（宗师/地狱/炼狱/奇趣/硬核）不严格单调：标签是站点难度，SE 看最难技巧（如 宗师 Nx26=4.6 用到 WXYZ，硬核 Nx57=6.0 用到 X链）。
- 真机触摸未手测；更新说明随发布手工维护。

## 6. 线上验证（14:54 CST）

- PR #59 合并：merge commit **`a99d4d5d21af0e2b34e53ee71de0b920cbccd577`** → deploy run [`52466573104`](https://github.com/penglingwei/sudoku-board-dsh/actions/runs/52466573104) **success** → 线上 `version.json` `feaa43dcaa03` → **`a99d4d5d21af`**（14:54 CST 起；docs-live 回填后为文档提交同一份代码）。
- Live 复测（`probe-r31.mjs --base https://penglingwei.github.io/sudoku-board-dsh/ --out r31-live-after`；`r31-live-after/` + `live-compare.log`；**5/5 PASS**）：
  - 桌面 1280×900：选关 40 张卡右上均有 `SE x.x`（Nx57=6.0、Nx36=4.6、Nx25=6.5、Nx41=4.8、Nx42=5.6、Nx65=6.5）；Nx57 的 aria 带「SE 参考 6.0」；底部说明含 SE 风格参考分/自算/非官方；Nx57 仍居中（中心差 0、卡高 108px 不变；底部说明变长使滚动区 max 646→662，仍居中，scrollTop 612→620）。
  - 手机 390×844：40 卡都有 SE 分、当前卡居中差 0、无横向溢出。
  - 与本地 After 逐项一致（Before 线上续三十 feaa43dcaa03：卡片无 SE 分、说明无 SE 文案；截图对照见 `r31-before-after-1.png`）。
- 线上 `changelog.html` 复核：`#c31`/续三十一/SE 参考分 均在；`__R31` 占位符 0。
- CI（deploy run `52466573104`）：`npm test` 通过（含 `se-rating.test.mjs`）；`check:tools` 在构建产物上全量 **38/38 loops，706 checks，0 failed**；`Publish to gh-pages` 成功；run **success**。
- 文档：本 artifact + root README / web README / plugin README / SKILL 11ba / changelog #r31 线上信息回填（docs-live 提交）；`r31-live-after/`、`live-compare.log`、`logs/r31-deploy.log` 入库。

## 7. 复现

```bash
cd web && node scripts/gen-se-ratings.mjs          # 生成 web/src/se-ratings.js
node test/se-rating.test.mjs                        # 单测
cd web && npm run build && (cd dist && python3 -m http.server 8807 --bind 127.0.0.1 &)
node artifacts/r31-se-rating/scripts/probe-r31.mjs --base http://127.0.0.1:8807/ --out /tmp/r31e/after
node artifacts/r31-se-rating/scripts/probe-r31.mjs --base https://penglingwei.github.io/sudoku-board-dsh/ --out /tmp/r31e/before
```
