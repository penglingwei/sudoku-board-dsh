# 续四十五 · 预览命中标签改造 + 数环/翼先笔记后执行 + 逻辑键按难度排序 + 数链预览只画相关链

> 用户 12-30 15:07：「『执行』按钮没有放到『清空所选』旁边的『命中：异数链』这个地方吗？我看还没实现」
> 15:24：「哦，UI样式重新设计一下，让人知道『可以点击』，以及『点过』了。另外取消跳转到下面的完整版本的『异数链』介绍卡片，手机上不需要跳转到下面，妨碍用户继续做题了」
> 15:34：「做成按钮的样子，和前面按钮风格一样」
> 15:37：「『数环』和『翼』也实现成类似『数链』和『ALS』一样的模式，先显示笔记和执行按钮」
> 15:39：「『逻辑』按钮也根据难度排序，现在的顺序是开发顺序。」
> 15:49：「『数链』会画出和当前删数无关的链，你查查。比如『起重机』只需要三条链，但是现在的代码会把其他链画进来」

## 1. 问题（Before = 线上 `38196b07` = 续四十三–续四十四）

- **可点击/点过了**：R41 已让预览态极简标签可点执行，但样式只是 11.5px 琥珀色文字（透明底、无边框、无「执行」字样）——看起来像状态文字；执行后只是绿色 `命中：异数链`（pointer、点击跳详情卡），看不出「点过了」；手机再点/点它会把页面滚到下方完整介绍卡（实测 390×844：`scrollY` 48 → **489**，盘面滚出视口）。
- **数环/翼**：命中即删（候选马上 -2、时间轴立刻记节点），没有「先看笔记/执行按钮」的确认步骤；用户要像数链/ALS 一样先预览再执行。
- **逻辑键顺序**：`数对/数链/数环/翼/鱼/剩余/唯一解/ALS` 是开发顺序，不是难度顺序。
- **数链画出无关链（15:49）**：`buildChainPreview` 把已命中技巧的**所有实例**的链/模式格全并起来。实测 Nx34 在起重机选区（7 格）全选候选时：`x-chain` 命中 2 个实例（含 5 链分组版）+ `crane` 1 个实例 → 预览画 **6 条链 / 9 个模式格**（`起重机` 本身只需 3 条链 / 4 格）；并且预览链还会叠上用户自己画的 `links`。

## 2. 改动

### ① 可点击：预览态 = 和前面工具键同款的执行按钮（15:07/15:24/15:34）
- `75-render-ui.js`：预览态渲染真 `<button type="button" class="logic-hit-mini logic-hit-exec" role="button" data-sb-tool-execute="mini">`；**不覆写底色/边框**，直接继承通用 tile 规则（白底 `--surface` / 细边 / 10px 圆角 / 46px（手机 42px）/ hover 浅底+边框加深 / 按压 translateY），与前面的数对/数链/鱼等按钮完全同款；内部 = 墨色「命中：异数链」+ 蓝色胶囊「执行 ▶」（`.logic-hit-exec-go`，`aria-hidden`）；`aria-label="执行：异数链（点一下直接执行删数）"`。点整块（或 Enter/Space）直接删数。
- 初版做过琥珀底白字，被通用「白底 tile」`!important` 规则压成白底白字（实测），且 15:34 用户要求同款按钮 → 改为继承 tile、只加布局与蓝色徽标。
- 结果卡 `76-logic-tools.js`：`执行/取消` 保留；pill 在 `hit && executed` 时显示「已执行」；预览提示按家族区分（链 / 环 / 翼）。

### ② 点过了：执行后 = 绿色「已执行：X ✓」状态 + 取消跳转
- `87-board-card.js` `handleLogicExecute` 结果打 `fromPreview: true`；`75` 渲染绿色软底 `已执行：异数链 ✓`（`#dcfce7/#166534/#86efac`，dark `#123a29/#a7f3d0`）、`role="status"`、`aria-live="polite"`、`cursor:default`、无 `data-sb-tool-execute`；自动应用工具（鱼/数对/剩余/唯一解）保留 `命中：X` 原文案 + CSS `::after ✓`。
- 移除 `showMiniResult`：除预览执行按钮外，**所有状态**（已执行/命中/成立/未命中/不在所选/先选候选/出错）都是纯状态标签（无 `role=button`、无 `tabIndex`、无 onClick/onKeyDown），点击/Enter 不再滚动到下方完整介绍卡；想细看可自行下滑。手机点「已执行」不滚：实测 `scrollY` 48→48（Before 48→489），结果卡留在下方（`resRect.t`=809，视口 844）。

### ③ 数环 / 翼 也先笔记 + 执行按钮（15:37）
- `lib/logic-tools.mjs`：`chainPreview` 从 chains 扩到 `rings`（X环/强链环/异数环）与 `wings`（Y翼/XYZ翼/W翼/WXYZ翼）。
- `87-board-card.js`：预览分支 `isPreviewTool` 覆盖 chains/rings/wings；数环画环/链线（强链蓝实线/弱链橙虚线）+ 模式格框 + 待删红框/删除线；翼框出模式格 + 待删红框/删除线（无链线）；结果卡「待执行」+ 执行/取消，极简标签 `命中：强链环 执行 ▶` / `命中：W翼 执行 ▶`；点执行才删数并入时间轴（`逻辑工具：数环（强链环） → 删 …` / `逻辑工具：翼（W翼） → 删 …`）；取消/未执行按撤销只取消识别、不改盘；已执行后变「已执行：X ✓」并清标注。取消/撤销预览文案通用化（`已取消预览` / `已取消当前预览`）。
- 鱼 / 数对 / 剩余 / 唯一解 仍命中即应用（无预览）。

### ④ 逻辑键按难度排序（15:39）
- `75-render-ui.js`：`TOOL_FAMILY_RANK = ['remainders','subsets','fish','wings','unique','chains','rings']`（排序只在 UI 渲染层；`LOGIC_FAMILY_TOOLS` 数据顺序不动）；ALS 与「清空所选」固定最后。
- 依据 `web/src/se-rating.js` SE 技巧共识权重均值/区间（由易到难）：**剩余**（宫/行列/group剩余 ≈ 锁定候选 2.0）→ **数对**（3.0–4.2，均 3.5）→ **鱼**（4.0–5.6，均 4.8）→ **翼**（4.2–6.4，均 4.9）→ **唯一解**（4.6–5.6，均 5.0）→ **数链**（4.4–7.0，均 5.5）→ **数环**（6.5–7.0，均 6.8）→ **ALS**（>7.0，最难）。
- 排布：行1 剩余/数对/鱼；行2 翼/唯一解/数链；行3 数环/ALS/清空所选；第 4 行极简命中/执行按钮。

### ⑤ 数链预览只画与当前删数相关的链（15:49）
- 根因：`buildChainPreview(techniqueMatches)` 对每个命中技巧的**每个实例**都并 links + patternCells。
- 修：`buildChainPreview(techniqueMatches, previewKept)` 用 `kept` 实例按「**非分组优先 → 链更短优先 → 原顺序**」排序，贪心只保留能覆盖**尚未覆盖**的删数/填数的实例（同一组删数的等价/更复杂路线不再并入）；`preview.patternCells` 只取选中实例；`87` 预览 payload 用 `chainPreview.patternCells`（不再用 `res.patternCells` 全并集）；预览有匹配链时 `boardLinksSvg` 只画匹配链、临时隐藏用户旧链（取消/执行后恢复；翼无链仍显示用户链）。
- 实测：Nx34 起重机选区全选候选：Before 6 链/9 模式格 → After **3 链/4 模式格**；纯起重机/摩天楼/异数链仍 3 链；环全选 11→9（全部对应当前删数）；Nx36 全选 9→9（5 个删数各由最少更短链解释）。

## 3. Before / After 证据（Before = 线上 `38196b07`；After = 本批本地构建；同场景/视口/主题）

**A. 异数链（AIC）· 桌面预览：琥珀纯文字 `命中：异数链` → 白底描边按钮 `命中：异数链 [执行 ▶]`（与前面工具键同款）**
![aic preview](r45-before-after-preview.png)
**B. 异数链 · 桌面执行后：绿色 `命中：异数链`（pointer/点击跳转）→ 绿色 `已执行：异数链 ✓`（role=status、不跳转）**
![aic executed](r45-before-after-executed.png)
**C. 异数链 · 手机 390×844 预览 / 执行后 / 再点不滚动**
![mobile preview](r45-before-after-mobile-preview.png)
![mobile executed](r45-before-after-mobile-executed.png)
![mobile scroll](r45-before-after-mobile-scroll.png)
- 手机再点标签：Before `scrollY` 48→**489**、结果卡被滚进视口 `t=368`、盘面滚走；After 48→**48**、结果卡仍在 `t=809`（视口外下方）。

**D. 数环 / 翼：Before 命中即删（无笔记/无执行按钮）→ After 先笔记+执行按钮**
![rings](r45-before-after-rings-preview.png)
![wings](r45-before-after-wings-preview.png)
- 数环（Nx57 bug2，选 r4c8 + 3 组双色网 → 强链环）：Before 点击后立即删 r1c3:5/r8c1:5（候选 105→103、时间轴立刻记节点、无 exec/cancel/pattern/elims/链线）；After 预览：候选仍 105、8 模式格 + 15 条环/链线 + 2 个待删红框、`命中：强链环 执行 ▶` 按钮 + 结果卡「执行/取消」；点执行后删 2、候选 103、时间轴记 `逻辑工具：数环（强链环） → 删 r1c3:5、r8c1:5`、标签 `已执行：强链环 ✓`；取消 → 候选仍 105、无时间轴节点。
- 翼（W-Wing 6 格 + 双色网）：Before 立即删 2（候选 103）；After 预览：6 模式格 + 2 待删红框（无链线）、候选 105、`命中：W翼 执行 ▶`；执行后 103、`已执行：W翼 ✓`、时间轴 `逻辑工具：翼（W翼） → 删 r1c3:5、r8c1:5`。

**E. 逻辑键顺序：Before 开发顺序 `数对/数链/数环 | 翼/鱼/剩余 | 唯一解/ALS/清空` → After 难度顺序 `剩余/数对/鱼 | 翼/唯一解/数链 | 数环/ALS/清空`**
![order](r45-before-after-tools-order.png)

**F. 起重机链（15:49）：Before 6 链/9 模式格 → After 3 链/4 模式格**
![crane](r45-before-after-crane-links.png)
- 场景：Nx34 全标候选，选中起重机 4 格 + 3 个待删格（r4c6/r5c6/r6c6）里的全部候选（32 个），点「数链」。Before：命中 `X链、起重机`，盘面画 6 条链、9 个模式格（多出分组 X链 的 5 链路线）；After：同命中、同 3 个删数，盘面只画 3 条链、4 个模式格（起重机那 3 条）。

**原始 facts**：`before/before-rings-wings-facts.json`、`after/after-rings-wings-facts.json`、`before/before-crane-facts.json`、`after/after-crane-facts.json`、`before/before-aic-facts.json`、`after/after-aic-facts.json`；单图在 `before/`、`after/`。

## 4. 验证

- 单测：`cd dsh/plugins/sudoku-board && npm test` → EXIT 0；`web npm test` → EXIT 0；`build-client --check` up to date。
- E2E 本地（headless Chrome，全量前逐个）：`logicsel` **39/39**（异数链/数环/翼预览三步 + 不滚动）、`r37` **14/14**（摩天楼预览真按钮/已执行/不滚动 + 取消/撤销）、`v1tools` **32/32**（翼预览执行后已执行：Y翼 ✓；手机已执行/点它不滚动）、`testdev` **37/37**（/v2/ 顺序）、`recordimport` 14/14、`alswxyz` 14/14、`update` 21/21；全量 41 loops / **753 checks** 由部署 CI 验证（原 750 + logicsel 3 处预览新增）。
- 15:49 链修复：Node 复现脚本（Nx34 全选候选 6→3 链/9→4 模式格；环全选 11→9；纯起重机/摩天楼/异数链仍 3）+ 真机 probe（Before `links:6, pat:9` → After `links:3, pat:4`）。

## 5. 线上验证（R45 合并 #71 后，deploy `52708759939` success，live 版本 `fc3bda80e1e7`，2026-12-30 16:21–16:23 实测）

合并 commit `fc3bda80e1e7d994e2d641393fd20ede5cd2820d` → deploy run `52708759939` **success**（`Tool closed-loop checks` 41 loops / 753 checks + `Publish to gh-pages` 全绿）→ `version.json` = `fc3bda80e1e7`，`app.js` 含 `logic-hit-exec-go`，`changelog.html` 含续四十五。线上真机复测（`live-after/`）：

- **异数链（AIC）**：预览按钮 `命中：异数链 执行 ▶` = 真 `<button>`、白底 `rgb(255,255,255)`、46px、aria「执行：异数链（点一下直接执行删数）」；点执行 → `已执行：异数链 ✓`（`SPAN`/role=status、绿底 `rgb(220,252,231)`），候选 105→104，时间轴 `逻辑工具：数链（异数链） → 删 r3c6:5`；手机 390×844：预览 `scrollY` 96 → 执行后再点仍 `96`（不滚动；Before 48→489）。
- **数环**：预览 `命中：强链环 执行 ▶`（8 模式格、15 条环/链线），候选仍 105；执行 → `已执行：强链环 ✓`、候选 103；撤销 → 105。取消 → 盘面/时间轴不变。
- **翼**：预览 `命中：W翼 执行 ▶`（6 模式格、2 待删），候选仍 105；执行 → `已执行：W翼 ✓`、候选 103；撤销 → 105。
- **逻辑键顺序**：`剩余/数对/鱼 | 翼/唯一解/数链 | 数环/ALS/清空所选`（`[remainders, subsets, fish, wings, unique, chains, rings, als, clear]`）。
- **起重机链（15:49）**：Nx34 全选候选 → `命中：X链+1 执行 ▶`，`links:3`、`pat:4`、删 r4c6:4/r5c6:4/r6c6:4（Before 线上 6 链/9 模式格）。

live-after 文件：`live-after/live-after-aic-*.png`、`live-after-mobile-*.png`、`live-after-facts.json`+`live-after-aic-facts.json`（异数链）、`live-after-rings-*.png`/`live-after-wings-*.png`/`live-after-tools-order.png`/`live-after-rings-wings-facts.json`、`live-after-crane-*.png`/`live-after-crane-facts.json`。

## 6. 边界 / 已知

- 数链/数环/翼 走预览→执行；鱼/数对/剩余/唯一解 仍命中即应用（无预览按钮）。
- 翼的预览笔记 = 模式格框 + 待删红框/删除线 + 结果卡说明（不画链线；W翼强链对/枢轴关系只在文字里）；数环预览会画环/链线。
- 链预览目标是「每条画出的链都对应当前删数」；多删数/冗余选区会按贪心覆盖保留最少且更简单的链；同一组删数的分组等价路线不重复画。
- 结果卡与完整介绍仍在下方，只是不再由点命中标签触发滚动；桌面端命中标签也不再可点跳转。
- 深色模式已配（预览按钮=同 tile / 已执行=#123a29 绿 / 徽标 #3b6fe0），未单独截图对比。
