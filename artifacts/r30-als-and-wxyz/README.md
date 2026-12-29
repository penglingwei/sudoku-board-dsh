# 续三十（2026-12-29 13:33–13:47）：ALS 按选区自动推断 A/B/C + WXYZ-Wings（4Y翼）

用户反馈：
> 13:33「BUG反馈，这个 r2c4, r2c7, r3c5, r3c6 应该形成了 XYZ-wings 吧，但是没有识别出来：请分析当前盘面并给下一步提示…」
> 13:38「ALS 工具能重构一下，改得稍微智能一点吗？…就按照用户选的候选数或者候选格子来推断 A B C 分别是什么，不要再手动改了。」
> 13:47「好的，补充 WXYZ-Wings，另外这个 WXYZ-Wings 不是有 r3c9n5 这个候选数可以删吗？」

**更正**：13:33 的 4 格不是 XYZ-Wing（XYZ-Wing 要 3 格：1 个 3 候选枢轴 + 2 个双候选翼，两翼各含枢轴的公共数 Z；这里 r2c4 {1,9}、r2c7 {1,5}、r3c5 {2,5,9}、r3c6 {2,5,9} 配不成两翼）。它们是 **WXYZ-Wing（4Y翼）**：A={r2c4,r2c7} 数字 {1,5,9}、B={r3c5,r3c6} 数字 {2,5,9}；公共数字 {5,9}，受限公共数 X=9（A 的 9=r2c4 同时看见 B 的 r3c5、r3c6），Z=5；r3c9 {1,5,7} 同时看见 A 的 5=r2c7 与 B 的 5=r3c5/r3c6 → **删 r3c9:5**。之前回答里说「没有可删的 5」是漏看了 r3c9，已在飞书更正并致歉。

## 1. Before / After 身份

| | 构建 | 说明 |
| --- | --- | --- |
| Before | 线上续二十九 **`236fcdd41336`**（13:51 CST 起） | 反馈时的线上版本（翼 = XY/XYZ/W-Wing；ALS = 手动分组构建器） |
| After | 本地续三十 **`236fcdd41336-dirty`** | R29 代码 + R30 改动；与合并后 R30 同代码树 |

同一 `probe-r30.mjs`、同一 Chrome 1280×900；WXYZ 用 Nx57 3166aabc（`r26-nx57-finned.json`，44 候选格）；ALS 用 Mefr 预置盘（`r4c3` 补回 7,8、无 ALS 标注，`r30-als-pre-state.json`）。Before 由 `https://penglingwei.github.io/sudoku-board-dsh/` 抓，After 由本地 `http://127.0.0.1:8806/` 抓；无 mock。

## 2. 改了什么

### 2.1 WXYZ-Wings（4Y翼）检测器

- `lib/techniques.mjs` `detectWXYZ` + `DETECTORS['wxyz-wing']`：4 格 4 数字 = 两组互不重叠的 ALS：
  - **2+2**：两组各 2 格 3 数字（如 A={r2c4,r2c7}、B={r3c5,r3c6}）；
  - **1+3**：1 个双值格 + 3 格 4 数字的 ALS，双值格两数字都在大组里；
  - 组内格须在同一行/列/宫（单元内 ALS，避免把盘面上任意 4 格 4 数字的 ALS 组合都当成 WXYZ，否则一张盘能枚举上千个实例）。
  - 公共数字恰 2 个：X 为受限公共数（一组里 X 的每一处都与另一组每一处互见），Z 为另一公共数；A、B 中至少一边的 Z 为真 → 删同时看见 A、B 中全部 Z 的格（A∪B 之外）。无目标格时仍识别为「成立但无可排除」`inert`（不是矛盾）。
- `lib/techniques-catalog.mjs`：`wxyz-wing` 由「仅目录 supported:false」改为已实现；别名加 `WXYZ-Wings`；summary 更新为真实定义。
- `lib/logic-tools.mjs`：`wings` 家族加入 `wxyz-wing`（工具 `WXYZ-Wing` / sub `4Y翼`，`TECH_SHORT`），翼 = XY-Wing / XYZ-Wing / WXYZ-Wing / W-Wing；空/无选区不整盘扫；WXYZ 严格实例匹配：4 格模式须都被显式选中、额外格只能是该实例待删格、显式候选须落在模式格/待删格（不把无关实例带进来；双色网等注释格不补全模式）。
- 客户端 `logicShort` 加 `WXYZ-Wing → WXYZ翼`，历史/反馈/结果卡显示 WXYZ 翼与 A/B 组、X、Z、目标。

### 2.2 ALS 按选区自动推断 A/B/C

- `src/30-annotations.js` `inferAlsXyWing(editor, {selection, selectedCandidates})`：把选中的格 + 选中候选所在格当 A/B/C 候选池；枚举单元内 ALS 组（≤6 格；另加池内 ≤3 格的非单元小组）→ 尝试互不重叠 A/B/C 划分 → `buildAlsXyWing` 推 X/Y/Z/目标 → 选覆盖选区最好（删数优先）的划分。可带目标格/目标候选（冗余选区）；选区不完整/不匹配如实未识别，不猜没选的格。
- `src/87-board-card.js`：
  - 点 ALS（工具→ALS）时若已有显式选区（选中的格/候选）→ **直接按选区推断并落 notation**（时间轴节点 `ALS：按选区推断 ALS-XY-Wing：X=… Y=… Z=…`，可撤销）；未识别 → 保留选区进构建器并反馈「未识别到 ALS-XY-Wing…」。
  - 构建器「生成」（数字键 4）：三组都手动选好 → 按组生成（旧行为）；没手动分组但有选区 → 按选区推断；都没有 → 提示先选。构造器按钮在有选区且未手动分组时显示「推断」。
  - 手动 A/B/C 分组构建器保留作兜底（旧测试/旧用法不变）。
- 标注层不改候选/填数/stateId；`__test` 导出 `inferAlsXyWing`。

## 3. Before / After 读数

| 场景 | Before 线上续二十九 `236fcdd41336` | After 本地续三十 `236fcdd41336-dirty` |
| --- | --- | --- |
| Nx57 3166aabc 选 r2c4,r2c7,r3c5,r3c6 → 工具→翼 | 反馈「未命中：所选候选组合不构成『翼』」；r3c9:5 保留；候选 glyph 109；时间轴无节点 | 反馈「命中 WXYZ-Wing…删 r3c9:5（已应用）」；r3c9:5 删除（109→108；r3c9:1/7、r2c4:9 保留）；时间轴「逻辑工具：翼（WXYZ-Wing）→ 删 r3c9:5」；可撤销 |
| Mefr 预置盘选 16 格（A/B/C 三组）→ 工具→ALS | 进旧构建器（A 组/B 组/C 组/生成/清空/取消）；notation 0、无目标、无时间轴节点；选区被清空（sel 0） | 自动推断：A r4c1468 {1,2,5,7,8} / B r135689c3 {2,3,5,6,7,8,9} / C r2c124789 {2,3,4,5,6,7,9}；X=5、Y=9、Z=7,8 → 删 r4c3:7、r4c3:8；notation 53 个元素 + legend 2 行 + 目标 r4c3；时间轴「ALS：按选区推断 ALS-XY-Wing：X=5 Y=9 Z=7,8」；候选/stateId 不变 |

证据：`r30-before-after-1.png`（① WXYZ ② ALS）；原图/读数 `before/`、`after/`；`scripts/probe-r30.mjs` 可对同两地址重抓。

## 4. 验证

- `web npm test` 全绿（含 `logic-tools` 24 tools / 38 supported、`logic-selection-matrix` **79/79**（WXYZ 20 个实例逐实例验证）、solver、puzzles 等）。
- `dsh/plugins/sudoku-board npm test` 全绿（含 `classic.test.mjs` 新增 `inferAlsXyWing` 9 组断言 + 构建器「推断」按钮 UI 断言；`build.test.mjs` client.js 与 src 同步）。
- `web/scripts/tool-loop-check.mjs` 新增 `alswxyz` 闭环 **11/11**（ALS 选格自动推断 / 选候选自动推断 / 选区不完整进构建器且「推断」如实失败 / 撤销；WXYZ 选格命中删 r3c9:5 / 选候选命中 / 撤销）；`update` 断言跟随续三十。
- 全量 tool-loop：**38 loops / 705 checks**（本地全量 + CI deploy `check:tools` 在构建产物上跑；见 §6）。
- 证据：`artifacts/r30-als-and-wxyz/`（`r30-before-after-1.png`、`before/`、`after/`、`scripts/`、`logs/`）。

## 5. 限制

- WXYZ 只做单元内 ALS 的 2+2 / 1+3；**非单元的 1+3 大组 ALS-XZ**（如 Nx57 同 4 格还能推出的 r3c4:9）暂不自动报（逻辑上成立，可后续补）。
- 5Y/VWXYZ-Wing、M-Wing/S-Wing 未实现；主流 4 种翼（XY/XYZ/WXYZ/W）已齐。
- ALS 自动推断以选中的格/候选所在格为 A/B/C 池，不猜没选的格；选区不完整如实未识别。
- 难度评分未做：调研到没有官方统一标准；等你选 HoDoKu 风格 / SE 风格 / 两者都显示（见更新说明 pending）。
- 真机触摸未手测；更新说明随发布手工维护。

## 6. 线上验证（14:38 CST）

- PR #58 合并：merge commit **`feaa43dcaa03046bf8dca3b270c37c6d4c765957`** → deploy run [`52464340249`](https://github.com/penglingwei/sudoku-board-dsh/actions/runs/52464340249) **success** → 线上 `version.json` `236fcdd41336` → **`feaa43dcaa03`**（14:38 CST 起（deploy 构建 head = feaa43dcaa03））。
- Live 复测（`probe-r30.mjs --base https://penglingwei.github.io/sudoku-board-dsh/ --out r30-live-after`；`r30-live-after/` + `live-compare.log`；**5/5 PASS**）：
  - L1/L2 Nx57 3166aabc 选 r2c4,r2c7,r3c5,r3c6 → 翼命中 **WXYZ-Wing**，删 **r3c9:5**（候选 109→108；r3c9:1/7、r2c4:9 保留；Before 线上续二十九：未命中、109、r3c9:5 保留）。
  - L3/L4 Mefr 预置盘选 16 格 → ALS 自动推断：notation>0、legend≥2、目标 r4c3；时间轴「ALS：按选区推断 ALS-XY-Wing：X=5 Y=9 Z=7,8」；不再是旧构建器（A/B/C 组选项消失；Before：旧构建器、notation 0、选区清空）。
  - L5 与本地 After 逐项一致。
- 线上 `changelog.html` 复核：`#c30`/续三十/WXYZ 均在；`__R30` 占位符 0。
- CI（deploy run `52464340249`）：`npm test` 通过；`check:tools` 在构建产物上全量 **38/38 loops，705 checks，0 failed**；`Publish to gh-pages` 成功；run **success**。
- 文档：本 artifact + root README / web README / plugin README / SKILL 11az / changelog #r30 / docs 技巧表线上信息回填（docs-live 提交）；`r30-live-after/`、`live-compare.log`、`logs/r30-deploy.log` 入库。

- 备注：R30 文档回填提交 `0963cc616cada` 触发的 deploy run `52466195117` 被随后 R31 合并 push 取消（同一 concurrency 组）；R30 文档/artifact 随 R31 合并运行 `52466573104` 与 R31 文档回填提交上线；R30 行为已在 `feaa43dcaa03` 上复测 5/5 PASS（`r30-live-after/`、`live-compare.log`）。

## 7. 复现

```bash
# 本地 8806 服务（web/dist）
cd web && npm run build && (cd dist && python3 -m http.server 8806 --bind 127.0.0.1 &)
node artifacts/r30-als-and-wxyz/scripts/probe-r30.mjs --base http://127.0.0.1:8806/ --out /tmp/r30e/after
node artifacts/r30-als-and-wxyz/scripts/probe-r30.mjs --base https://penglingwei.github.io/sudoku-board-dsh/ --out /tmp/r30e/before
```
