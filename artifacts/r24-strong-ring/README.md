# 续二十四 证据 · 数链「强链环」漏删修复 + 手机逻辑页同行极简命中策略

日期：2026-12-29 上午（用户 09:16 / 09:22 / 09:25 / 09:31 / 09:33 / 09:36 UTC 反馈）
PR：#52（合并后补充实际 commit / 部署 run 于本文件末尾「线上验证」与 PR comment）

## 1. 用户反馈与根因

| 时间 | 用户原话 | 结论 |
| --- | --- | --- |
| 09:16 | 「为什么我点r3的三个数对格子，数对工具失败了」 | **不是 bug**：r3c4、r3c8、r3c9 并集 {3,4,7} = 显性三数组（不是数对）；「数对」工具含三数对，按导出盘 `a8cd68aa` + 同选区实测命中并删 r3c3:4、r3c5:4、r3c6:3/4/7；未命中最可能是点工具时选区不全或混选了 {3,4,7} 之外的候选数字（候选选择不随导出保存）。 |
| 09:22 | 「r2c5n2和r5c5n6的强弱链识别到了，但是r5c5n2没有被正确删除」 | **代码 bug**：`detectStrongRing`（强链环）只检查「同数字的 A、B 两色都看见」的候选，漏了**同格另一数字互斥**：双色网里 r2c5:2=A 色、r5c5:6=B 色，r5c5:2 同列看见 A（r2c5:2）、同格看见 B（r5c5:6）→ 两色下都假 → 应删 r5c5:2。旧版只报「成立但无可排除」。 |
| 09:25 | 「r2c5的2和4的数链识别到了，但是没有正确删除r2c5的5」 | **同一 bug 的另一半**：r2c5 的 2/4 分属 A/B 两色 → 同格 r2c5:5 看见两色 → 应删；且该网另一色存在**同色互见**（r9c9:8 与 r7c7:8、r9c5:8 同色互见）→ 该色全假、另一色全真 → 该色全部候选 + 所有看见真色候选的候选全删（共 31 个，含 r2c5:5、r2c5:2）。旧版也没处理同色互见。 |
| 09:31 / 09:33 | 「刚才数链识别出来了，但是删数不对」「就是你说的这三个漏删的情况，是代码bug是吧」 | 确认：是代码 bug（不是盘面/操作问题）；漏删三处（r5c5:2、r2c5:5 + 同色互见那批）。 |
| 09:36 | 「“逻辑”工具里的“清空所选”在手机端窄一点，同一行右边就可以显示一个极简的命中的策略“X链”，“Y翼”。因为下面的详细命中卡刚好是另一屏幕，手机上要下滑才能看到。」 | **需求**：手机逻辑页「清空所选」收窄到约 1/3 行 + 同行右侧极简命中策略标签（`命中：X链、摩天楼` / `命中：Y翼` / `成立：强链环` / `未命中` / `先选候选/格`），点标签平滑滚到下方详细命中卡；桌面同布局（清空所选 2/3 行 + 标签 1/3 行）。 |

## 2. 改动

- `dsh/plugins/sudoku-board/lib/techniques.mjs` · `detectStrongRing`：
  - 冲突定义：`同格（任意两数字互斥）` 或 `同数字且同单元互见`。
  - 偶环、无同色互见：候选同时看见 A、B 两色（按完整冲突）→ 删。
  - 一色同色互见：该色全部不成立、另一色全部成立 → 删该色全部候选 + 所有看见真色候选的候选；两色都互见 → 只报自相矛盾、不自动删；奇环仍只报相冲。
  - 解释文案同步（「同数字 A、B 两色」→「同格互斥或同数字同单元」）。
- `dsh/plugins/sudoku-board/src/75-render-ui.js` + `87-board-card.js`：`toolResult` 传进 `toolbarInfo`；tools 选项区末尾新增 `[data-sb-logic-hit-mini]` 极简标签（`命中/成立/未命中/不在所选/先选候选/格/命中：—`；长名最多前 2 个 + `+N`；`role=button`，点击或 Enter/Space 平滑滚到同卡 `[data-sb-logic-result]`）；`client.js` 重建。
- `web/styles.css`：手机 ≤959 六列网格：6 个逻辑键各占 2 列（3 列 × 2 行）；第 3 行「清空所选」占 2 列（≈ 键宽、约 1/3 行）+ 极简标签占 4 列（≈ 2/3 行），同为 42px 高；桌面三列：清空所选占 2 列 + 标签占第 3 列。标签省略号、hit 绿色 / inert·elsewhere·need muted / miss·error 红。
- `web/test/logic-tools.test.mjs` + `fixtures/r24-nx56-net-both.json`（6ad76ad7）、`fixtures/r24-nx56-net-samecolor.json`（5110ff80）：强链环 1）6ad76ad7 选 r5c5 → hit 删 r5c5:2（恰好 1 个）；2）5110ff80 选 r2c5（或候选 r2c5:2+r2c5:4）→ hit 删 31 个含 r2c5:5、r2c5:2，并断言 r9c9:8/r7c7:8/r9c5:8/r4c1:8/r5c5:4/r1c4:1 等；3）同盘数对家族选 r2c4+r2c8 → 显性数对删 r2c5:5（更简单的漏看技巧）。
- `web/scripts/tool-loop-check.mjs`（v1tools 27 → 30 checks）：桌面 Y 翼命中标签「命中：Y翼」（结果卡仍 `XY-Wing`）；手机 390 布局（清空所选与逻辑键同宽 ≈1/3 行 + 标签 ≈2/3 行同行，标签「命中：—」占位）；手机 390 数链命中 → 标签「命中：X链、摩天楼」首屏可见、详细卡超出首屏底部（`res.b > 844`）；点标签 → 真实滚动（scrollY +>50）、详细卡完整进首屏、标签文字不变。
- 文档：`web/changelog.html` #r24（并回填 R23 线上验证）、`README.md`、`web/README.md`、`dsh/plugins/sudoku-board/README.md`、`.agents/skills/sudoku-board-dev/SKILL.md`、本目录。

## 3. Before / After 证据

**Before = 线上续二十三 `22cbe43f4400`（2026-12-29 09:36 CST 抓取，PR #51 已合并）**；**After = 本地续二十四 `c1a2c4f0da41-dirty`**（代码 commit `c1a2c4f`；构建时未提交改动仅文档/证据，`app.js` 与最终提交一致）。同一脚本 `probe-r24.mjs`，真实页面点击候选/标签与「数链」。

- 截图：`before/{A,B,M}-before.png`、`after/{A-after,B-after,M-after,M-after-click-after}.png`；读数：`before/results-before.json`、`after/results-after.json`；汇总图：`before-after.png`。
- A（6ad76ad7，选 r5c5:2 + r5c5:6 → 数链）：
  - Before：反馈「成立但无可排除：X环、强链环（盘面不变）」；r5c5 候选 `2 4 6`；r2c5 `2 4 5`。
  - After：反馈「命中：强链环，删 r5c5:2；已记入时间轴，可撤销」；r5c5 候选 `4 6`；r2c5 `2 4 5`。
- B（5110ff80，选 r2c5:2 + r2c5:4 → 数链）：
  - Before：反馈「成立但无可排除：强链环（盘面不变）」；r5c5 `4 6`；r2c5 `2 4 5`；r4c1 `6 8`。
  - After：反馈「命中：强链环，删 r2c3:4、r8c3:8、r4c1:8、r5c8:8、r5c5:4、r4c4:6、r3c5:6、r5c3:6、r3c3:2、r2c5:2、r9c9:8、…（共 31 个）」；r2c5 候选只剩 `4`；r4c1 只剩 `6`；r5c5 只剩 `6`。31 个删数经 Nx56 解校验全部为假（不在此列解）。
- M（390×844，Nx25 全标 → 选 r3c1:9 + r6c3:9 → 数链 = X链、摩天楼）：
  - Before：清空所选独占整行 `w=344`（l=23..r=367），无策略标签；详细命中卡 `t=848..1002`（首屏 844 之外/贴下沿）；点不到任何极简策略。
  - After：清空所选 `w=111`（l=23..r=134，与逻辑键同宽 ≈1/3 行）；同行右侧标签 `命中：X链、摩天楼`（l=140..r=367，w=227，高 42，`role=button`）；详细命中卡 `t=848..1002`（仍需下滑）；点标签后 `scrollY 0→503`、详细卡 `t=345..499` 完整进首屏、标签文字不变。
  - 另：桌面（1280）翼命中后同行标签显示「命中：Y翼」（XY-Wing 极简名），结果卡仍显示 `XY-Wing`。

## 4. 验证（本轮实际跑过）

- `web npm test`：PASS（含新增 R24 logic-tools 断言；`artifacts/tool-loop/r24-web-test.log`）。
- 插件 `npm test`：PASS（`r24-plugin-test.log`）。
- `v1tools`：**30 checks / 0 failed**（`r24-v1tools.log`）。
- `testdev`：**36 checks / 0 failed**（`r24-testdev.log`）。
- 全量 tool-loop（本地，`--url http://127.0.0.1:8802/`，构建 `c1a2c4f0da41-dirty` / 代码 `c1a2c4f`）：**34/34 loops，627 checks，0 failed**（`artifacts/tool-loop/r24-full.log`、`r24-full.json` 为从日志解析的摘要；R23 为 34 loops / 624 checks，本批 v1tools 27→30 共 +3）。CI deploy 的 `check:tools` 在构建产物上再跑同一套（见 §6）。
- `ui-check --classic`：**83/83 checks，0 failed，selfTest ok**（`artifacts/tool-loop/r24-uicheck-classic.json`；与 R23 同 83/83）。

## 5. 限制 / 后续

1. 强链环按**当前候选标记**判定：缺合法候选时，共轭对/双值格可能是“假强链”。两盘各缺几个合法候选（r3 的 4 是三数组正确排除的；另有 r1c5:6、r3c4:6、r8c9:4/8、r9c8:5 等未标）——关键推理前建议先「全标候选」（全标会把排除过的候选加回来，再由工具重新排）。
2. 同色互见会一次删较多候选（本次 31 个）：标准 coloring 推导（该色全假 + 看见真色者全删，均经解校验为假），但列表看起来长；如只想逐格确认，可先撤销再只保留某一步。
3. 两色都互见 / 奇环仍只报「自相矛盾」不自动删（候选标记可能过期/未全标，交用户判断）。
4. 极简标签最多显示前 2 个策略名（其余 `+N`），完整名单在详细卡/`title`；`need-selection` 仍先提示选格/候选。
5. 真机手机 / 主屏 PWA 未人工手测（headless Chrome 390×844 实测；布局与滚动行为已由 v1tools 断言）。

## 6. 线上验证

- PR #52 合并 commit：`c0e5dc48047ba9a3768f087f736d4b9e1a1ede9f`；deploy run [`52428971588`](https://github.com/penglingwei/sudoku-board-dsh/actions/runs/52428971588) **success（8m31s）**；workflow `check:tools` 在构建产物上跑全量 **34/34 loops / 627 checks / 0 failed**；线上 `version.json` = **`c0e5dc48047b`**（2026-12-29 10:04 CST 起）。
- Live Before/After 复测（`probe-r24.mjs`，同脚本；Before=线上续二十三 `22cbe43f4400`，live=上线后 `c0e5dc48047b`；`live-after/` + `compare-r24-live.log`）：**8/8 PASS（A1–A2、B1–B2、M1–M4）**。
  - A（6ad76ad7）：数链命中强链环，删 r5c5:2；r5c5 候选 `2 4 6` → `4 6`（与本地 After 一致）。
  - B（5110ff80）：数链命中强链环，删 31 个含 r2c5:5、r2c5:2；r2c5 `2 4 5` → 只剩 `4`、r4c1 `6 8` → `6`、r5c5 → `6`（与本地 After 一致）。
  - M（390×844）：清空所选 111px + 同行标签「命中：X链、摩天楼」（227px）；标签首屏内（y 584–626）、详细卡 y 848–1002 在首屏下沿外；点标签 scrollY 0→503、详细卡 y 345–499 完整进首屏；与本地 After 几何一致（±2px）。
- 线上 `changelog.html` 已复核：id="r24"×1 / id="c24"×1 / 续二十四×5 / id="r23" 在 / 22cbe43f4400×3 / live probe 12/12 + live timerpause 24/24×1（`live-changelog-r24.html`）。
- R23 live 信息：PR #51 合并 `22cbe43f44006e6d89d26063e844c30d9a2acb72` → deploy run `52422446432` success（8m16s；CI 34 loops / 624 checks）→ 线上 `22cbe43f4400`（09:16 CST 起）→ live probe 12/12 + live timerpause 24/24；回填文档在 main docs commit `0e99a1d2fcd3`（本 PR 内）与 PR #51 comment。
- 本轮 live 读数补记于 main docs commit（main 上续二十四 live 回填 commit（PR #52 之后；见 PR #52 comment 与 git log））；本目录 `live-after/` 已入 main。
