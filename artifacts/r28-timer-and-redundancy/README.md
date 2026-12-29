# 续二十八（2026-12-29 中午）：计时按钮外置居中 + 逻辑工具相关程度（摩天楼优先 / 翼不越界 / 冗余选区 / 无关链过滤）+ 逻辑≠求解器（独立求解器入口）

用户反馈（同一 thread，2026-12-29）：
- 11:43「计时按钮贴在工具卡片上面中间，而不是在工具卡片内右上角，白白占一行」；11:44 更正「不是呀，计时按钮应该贴在右侧『工具卡片』外上面」。
- 12:02「他有可能把可以删除的那个候选数也选进来，对不对？就是我们的工具要有这种冗余性」；12:05「不要把和选中的候选数无关的链搞进来删数」。
- 12:17「r3c2n5 r9c2n5 r9c9n5 r1c9n5 的摩天楼，被判定成 X链，简单的技巧被判定成复杂的技巧；翼技巧…直接用和被选中候选数无关的 W 翼替代，逻辑工具太越界了」+ Nx57 状态 `ad310558` 求下一步提示。
- 12:26「设定相关程度的单元测试，没识别到就是没识别到，还能手动删除候选数。诚实一点。…它不是数独求解器…或者你在右上角二级菜单等地方加上数独求解器吧，然后再次强调这个逻辑工具不是数独求解器」。

## 1. Before / After 身份

| | 构建 | 说明 |
| --- | --- | --- |
| Before | 线上续二十七 **`10bdc9cb375b`**（12:19 CST 起；deploy run `52446483649`） | 用户反馈时的线上版本 |
| After | 本地续二十八 **`c400ffba5d4a-dirty`** | 变基前工作树构建（计时 `c400ffb` + 逻辑/求解器/测试改动；变基后等价提交 `9882998` + `34364f0` + 随后收紧链上错数字规则 `d6ae1cd`）；本页截图场景（4 个 5 摩天楼、翼、隐藏数对、计时、求解器）行为在最终构建由矩阵/targeted/全量/live 复核 |

同一 Chrome headless（`hl-lib.mjs`，1280×900，设备像素比 1）、同一状态 JSON 导入、同一操作；无 mock。Before 由 `https://penglingwei.github.io/sudoku-board-dsh/` 抓，After 由本地 `http://127.0.0.1:8804/` 抓（`web/dist` 为当前工作树构建）。

## 2. 改了什么

1. **计时按钮（11:43/11:44）**：桌面端右侧计时 pill 从工具卡片内右上角移到**卡片外上方居中**——`[data-web-timer-row]` 留在 `[data-sb-web-right-col]` 内、不再在 `[data-sb-web-right]` 卡片内；居中于卡片；与卡片间隙 8px；卡片不再被垫高一行（549→497px）；棋盘位置/尺寸不变；手机端不变（顶栏品牌旁）。
2. **数链 · 简单链优先（12:17）**：`lib/logic-tools.mjs` 在 `chains` 显式选区里，若更简单链型（摩天楼/双线风筝/起重机）的 pattern 全在显式选区里、且选区格都能被它的 pattern∪待删格解释（候选也都在它的 pattern 格/待删里），则排除 `x-chain` 实例——`r3c2:5 r9c2:5 r9c9:5 r1c9:5` 只报「摩天楼」、只删 `r1c3:5`；选 X链 整条链时仍报 X链；Nx25 只选两端点仍报「X链+摩天楼」。
3. **翼 · 不越界（12:17）**：`wings` 分支要求显式所选 2+ 格都在该翼（聚合）模式格/待删格内、所选候选都在翼模式格内或为该翼待删候选——同一摩天楼选区点「翼」→ **miss**；真 W 翼 6 格、XY-Wing 两端仍命中；只点 1 个已填格 + 双色网仍允许按注释兜底（续二十七语义）。
4. **冗余选区 & 无关链过滤（12:02/12:05）**：待删候选/格可作为多余项；隐藏数对 4/9 选 `r3c1:6+r3c2:2` → hit「隐性数对」删 4；AIC 两端+待删 `r3c6:5` → 只删 `r3c6:5`；AIC+无关 `r9c2:3` → 只删 `r3c6:5`（不带强链环 `r1c3:5/r8c1:5`）；X链 8 节点+待删 3 候选 → 只删 3（不带强链环 `r8c1:5`）；强链环 8 格+待删 2 候选 → 只删 2；带鳍 X翼 / 起重机 + 待删格/候选 → 仍报原技巧；无注释 `r3c2:5+r3c6:5` → miss；AIC 端点须不同格（R24 同格双候选不抢答）；鱼保留错数字判定。
5. **逻辑 ≠ 求解器 + 独立求解器（12:26）**：
   - 文案：逻辑面板提示（`src/75-render-ui.js`）、说明弹层两段（逻辑不是求解器 / 独立求解器）、求解器弹层标题与正文、`update-notes.js`、changelog 均写明：逻辑工具只按选区识别技巧、没识别到如实报未命中（可手动删候选）、不替你求解/找下一步。
   - 入口：右上角「说明」里「打开数独求解器（独立）」；手机「更多 → 数独求解器」（320 更多面板 7→8 项）。
   - 实现：`web/src/solver.js` 独立经典 9×9 求解器（MRV + 位掩码回溯；优先按题目 `givens`、给定不足/无给定退回当前 values；冲突给定/无解诚实失败）；弹层 `[data-web-solver-modal]` 只读展示 81 格、可复制 81 位、不改盘面；仅经典 9×9（混沌盘提示不支持）。求解器不掺进逻辑工具。
6. **测试**：`web/test/solver.test.mjs`（新）；`logic-selection-matrix` 续二十八段；`logic-tools.test.mjs`；`tool-loop-check.mjs` 新闭环 `solver`（7 checks）、`logicsel` 补 8（26→34）、`testdev` 320 更多面板 8 项；`web/package.json` 测试链；Before/After 探针与合成脚本在 `scripts/`。

## 3. Before / After 读数（关键）

| 场景 | Before 线上续二十七 `10bdc9cb375b` | After 本地续二十八 `c400ffba5d4a-dirty` |
| --- | --- | --- |
| 计时 pill 位置（1280×900） | 卡片内右上角：`inRight=true`、`inCol=false`、中心偏右 87.56px、卡片高 549.22 | 卡片外上方居中：`inRight=false`、`inCol=true`、中心=卡片中心（偏差 0）、行底 239.39 ≤ 卡片顶 247.39（间隙 8）、卡片高 497.22（−52）、棋盘 [52,70,808,808] 不变 |
| 数链 选 4 个 5（ad310558 摩天楼） | hit「X链、摩天楼」删 `r1c3:5 r3c1:5 r9c3:5`（3 个；103→100） | hit「**摩天楼**」只删 `r1c3:5`（103→102；`r3c1:5`/`r9c3:5` 保留） |
| 翼 同一摩天楼选区 | hit「W-Wing」删 `r1c3:5 r8c1:5`（用了未选的 r5c3/r9c3/r3c1/r6c1） | **miss**（候选仍 103；不写时间轴） |
| 数对 Nx25 选待删候选 `r3c1:6+r3c2:2` | miss（不认待删候选） | hit「隐性数对」删 `r3c1:6 r3c2:2 r3c2:3 r3c2:6`（231→227） |
| 说明弹层 / 求解器 | 无「不是数独求解器」澄清、无求解器入口 | 两段澄清 + 打开按钮；弹层标题「数独求解器（独立入口，不是逻辑工具）」、Nx25 完整解 81 格、只读不改盘、可复制；手机更多可达 |


截图：`r28-before-after-1.png`（①计时 ②摩天楼 ③翼）、`r28-before-after-2.png`（④冗余隐藏数对 ⑤逻辑≠求解器/独立求解器）；分项原图 `before/r28-*.png`、`after/r28-*.png`；原始读数 `before/results-before.json`、`after/results-after.json`、`before/solver-before.json`、`after/solver-after.json`。

## 4. 验证

- `web npm test`：**全绿**（含新 `solver.test.mjs`：Nx57/Nx25 解合法且满足给定、`r1c3=7/r3c6=2/r8c1=6`、给定优先于试填错值、冲突给定诚实失败、无给定退回当前盘面）；`logic-tools` 10 组/23 工具/37 技巧；矩阵 59/59 active + 续二十八段；record-import/update 等。
- `dsh/plugins/sudoku-board npm test`：**全绿**（client.js 已重建并 `build-client --check` 通过）。
- 真实页面闭环（8804，`tool-loop-check.mjs`，R28 构建）：`solver` **7/7**、`testdev` **37/37**、`qa` **23/23**、`logicsel` **34/34**、`v1tools` **32/32**、`timerpause` **24/24**；全量 **37/37 loops，688 checks，0 failed**（`logs/r28-full.log`）。
- 审计（`audit-r28.mjs`，A/B1/B3 冗余/无关链矩阵）：0 fails；B2「模式格候选全选」不要求（见限制）。

## 5. 限制 / 已知未做

- 逻辑工具**仍不是求解器**、不整盘扫描、不自动找下一步：选不够/选错/无关错数字就 miss，可手动删候选；B2「把模式格里所有候选都选进来」不保证（错数字/无关候选不驱动链）。
- 翼采用严格口径：选中的 2+ 格/候选须落在该翼（聚合）模式格/待删里（选摩天楼 4 格不再被 W 翼顶替；翼模式 + 无关格不再认）。
- AIC 只按所选端点找最短强弱链；强制链/3D 美杜莎/WXYZ/UR 3–6 未实现；异数链只认所选端点。
- 求解器仅经典 9×9、按给定求解、只读显示/复制、不自动填盘；无给定/自定义盘按当前盘面；混沌盘不支持；没有分步讲解。
- 真机触摸/手机求解器弹层未手测（headless 1280×900 + 390/320 几何与单测）。

## 6. 线上验证（13:12 CST）

- PR 合并：merge commit **`82a0914a4bc137e04801e42d7e98cf74d52fe6c7`** → deploy run [`52453201327`](https://github.com/penglingwei/sudoku-board-dsh/actions/runs/52453201327) **success** → 线上 `version.json` `10bdc9cb375b` → **`82a0914a4bc1`**（13:12 CST 起）。
- Live 复测（`probe-r28-live.mjs --base https://penglingwei.github.io/sudoku-board-dsh/ --out r28-live-after`；`r28-live-after/` + `live-compare.log`；**7/7 PASS**）：
  - L1 计时按钮：`inCol=true`、`inRight=false`；药丸中心=卡片中心（偏差 0）；行底≤卡片顶（间隙 8）；卡片高 497.22（Before 线上续二十七 549.22）；棋盘尺寸不变。
  - L2 数链 4 个 5（ad310558 摩天楼）：hit「摩天楼」只删 `r1c3:5`（r3c1:5/r9c3:5 保留）；Before 线上续二十七：hit「X链、摩天楼」删 3。
  - L3 翼 同一选区：miss（候选不变）；Before：hit「W-Wing」删 r1c3:5、r8c1:5。
  - L4 冗余选区（Nx25 隐藏数对选待删候选 r3c1:6+r3c2:2）：hit「隐性数对」删 4（r3c1:6、r3c2:2、r3c2:3、r3c2:6）；Before：miss。
  - L5 说明弹层：逻辑不是求解器 + 独立求解器两段 + 打开按钮（Before 无）；L6 Nx57 求解器：标题「数独求解器（独立入口，不是逻辑工具）」；81 格每行 1–9；r1c3=7、r3c6=2、r8c1=6；只读不改盘（24 给定）。
  - L7 与本地 After 逐项一致。
- 线上 `changelog.html` 复核：`#c28`/续二十八/摩天楼/独立入口 均在；无未填占位符。
- 文档：本 artifact + root README / web README / plugin README / SKILL 11ax / changelog #r28 线上信息回填（docs-live 提交，见 PR live comment）；`r28-live-after/`、`live-compare.log` 入库。
- CI（deploy run `52453201327`）：`npm test`（web 单测含 solver/矩阵 59/59）通过；`check:tools` 在构建产物上全量 **37/37 loops，688 checks，0 failed**；`Publish to gh-pages` 成功（`3cf314a`）；run **success**（13:12:11 CST）。
- 本地全量（最终构建，clean 重跑）：**37/37 loops，688 checks，0 failed**（`logs/r28-full.log` / `r28-full.json`；本地第一轮 36/37 仅因 update 闭环仍断言旧 R27 说明条目，改断言后 update 21/21 + clean 重跑 37/37）。

## 7. 复现脚本

```bash
# Before（线上续二十七）与 After（本地 8804）各跑一次
node artifacts/r28-timer-and-redundancy/scripts/probe-r28-evidence.mjs --base https://penglingwei.github.io/sudoku-board-dsh/ --tag before --out /tmp/r28e/before
node artifacts/r28-timer-and-redundancy/scripts/probe-r28-evidence.mjs --base http://127.0.0.1:8804/ --tag after --out /tmp/r28e/after
node artifacts/r28-timer-and-redundancy/scripts/probe-r28-solver.mjs --base https://penglingwei.github.io/sudoku-board-dsh/ --tag before --out /tmp/r28e/before
node artifacts/r28-timer-and-redundancy/scripts/probe-r28-solver.mjs --base http://127.0.0.1:8804/ --tag after --out /tmp/r28e/after
# 合成 Before/After 图（脚本内路径为 /tmp/sudoku-work2/r28-evidence2；按需改 ROOT）
python3 artifacts/r28-timer-and-redundancy/scripts/make-r28-sheet.py && node artifacts/r28-timer-and-redundancy/scripts/render-r28-sheet.mjs
```
