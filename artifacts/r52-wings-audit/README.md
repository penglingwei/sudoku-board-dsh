# 续五十二（2027-01-02 上午）· 翼家族全量排查证据

> 用户消息（2027-01-02 11:07 CST）：「**各种翼可能都有问题哦，你都排查一下**」（无指定盘面）。
> 本目录：真实 Chrome（1280×900）探针截图 / facts、Before-After 并排图、审计脚本与结果、可复现的 state 文件。

## 结论一句话

翼组 4 类（Y / XYZ / WXYZ / W）**检测公式本身完整正确**（WXYZ 暴力枚举 3014/3014、W 翼 23/23）；问题在**选区的组合/并集与惰性**：
① 选 WXYZ 4 格时被更短翼（XYZ/Y/W）顶替、WXYZ 自己的删数整组丢掉；② 多条 WXYZ 一起选 miss；③ Y+XYZ / W+WXYZ / Y+W 混合选 miss 或丢删数；④ 惰性 Y/XYZ 不报（与 W/WXYZ 不一致）。
修复后：整只触发的翼全部保留并**并集**删数；Y/XYZ 补惰性（`includeInert` 才报）；active 优先于 inert，R28/R32/R40/R46/R49/R50 边界与 find/求解器/SE 整盘口径不变。

## 版本 / 基线

| | 版本 | 说明 |
|---|---|---|
| **Before** | `8152ec18d737`（main，含续五十一硬核第五弹） | 本地按 main tree 构建；翼逻辑与 R50 相同（hard5 未改 `techniques.mjs`/`logic-tools.mjs`）；线上当时同为 `8152ec18d737` |
| **After（本地证据）** | `r52-wings` | 本批工作树构建（基于 `8152ec18d737` + 续五十二改动） |
| **After（线上）** | `669c79e985e4` | PR #79 合并 `669c79e985e472f4a6247a44933443915de179d8` → deploy run `53246334615` success（47 loops / 809 checks / 0 failed）；版本实测 `669c79e985e4`；live-after 探针见 `live-after/` |

## Before / After 五场景（真实鼠标点选 + 读 DOM）

同一 state 导入、同一选区、同一操作；facts：`before/before-facts.json` / `after/after-facts.json`；截图：`before/` `after/`；并排图 `r52-before-after-*.png`。

| 场景 | 选区（点格） | Before（main 8152ec18d737） | After（续五十二） |
|---|---|---|---|
| **A. Nx26 WXYZ 4 格** | r4c6,r5c6,r6c6,r8c6 | 预览只报 **XYZ-Wing**，删 r5c5:9、r6c4:9、r8c6:9（漏 WXYZ 自身 3 个删数） | 预览 **XYZ-Wing、WXYZ-Wing**，删 **6 数**：r5c5:9、r6c4:9、r8c6:9 + **r3c6:4、r7c6:4、r7c6:6**；执行 219→213，时间轴「翼（XYZ翼+1） → 删 …」 |
| **B. Nx26 两条 WXYZ** | r4c1,r4c2,r4c3,r4c6 + r1c7,r2c7,r8c7,r9c7（8 格） | **miss** | **WXYZ-Wing**，删 7 数：r4c9:5、r5c1:5、r5c2:5、r6c1:5、r6c2:5、r5c7:5、r5c7:4；执行 219→212，时间轴「翼（WXYZ翼） → 删 …」 |
| **C. Nx79 Y + XYZ 混合** | r4c8,r5c8,r6c8 + r2c7,r3c7,r7c7（6 格） | **miss** | **XY-Wing、XYZ-Wing**，删 11 数（r1c8:3、r6c9:3、r8c8:3、r9c8:3、r1c8:9、r4c7:9、r6c9:9、r7c8:9、r8c8:9、r9c8:9、r8c7:1）；时间轴「翼（Y翼+1） → 删 …」 |
| **D. Nx76 858a5812 惰性 Y 翼** | r6c1,r7c1,r9c1（3 格） | **miss** | **inert**，matched=XY-Wing，0 删数，候选仍 114，反馈「成立但无可排除」，时间轴「翼（Y翼） · 成立但无可排除」 |
| **E. R22 ring 惰性 XYZ 翼** | r1c1,r1c2,r6c1（3 格） | **miss** | **inert**，matched=XYZ-Wing，0 删数，时间轴「翼（XYZ翼） · 成立但无可排除」 |
| **F. R32 边界（保持）** | r9c9,r3c2,r5c3（3 格） | miss | **miss**（不构成翼；不删数、不写时间轴） |

并排图（左 Before / 右 After）：
- `r52-before-after-wxyz4.png`（A）
- `r52-before-after-wxyz-multi.png`（B）
- `r52-before-after-y-xyz-mixed.png`（C）
- `r52-before-after-inert-y.png`（D）
- `r52-before-after-inert-xyz.png`（E）

## 审计（`audit/`）

完整方法 / 表见 [`audit/audit-summary.md`](audit/audit-summary.md)。摘要：
- 92 个盘面 × 4 类翼；**WXYZ 暴力枚举 3014/3014、W 翼 23/23**，公式完整。
- 单实例：全选 / 全候选 / 每格一候选 / 模式+待删格 **391/391**（修复前 20/14/18/16 fail）；2 格仅余预期语义（WXYZ 需 4 格）。
- 同种多选 **665/665**；混合多选 **176/176**（Y+XYZ 2、Y+WXYZ 43、Y+W 1、XYZ+WXYZ 108、XYZ+W 1、WXYZ+W 21）→ 全部并集（修复前 miss/partial 大量）。
- 惰性 Y/XYZ：单只 **135/135**；两只并集 318/350 为 inert（另 32 组选区整只触发 active W 对，按 active 优先命中 W）。
- 鱼组顺带核对：单条 441/441、模式+待删格 441/441；跨鱼种多选仍取覆盖最多者（partial，未改并集）。

复现（脚本中 `SUDOKU_ROOT` 默认指向仓库工作树，导入 `dsh/plugins/sudoku-board/lib/...` 与 `web/src/puzzles*.js`；状态盘面由 `audit/detect-audit.mjs` 读取 `web/test/fixtures/` 与内置题生成）：
```bash
ROOT=<repo worktree> node audit/audit-single.mjs            # 需要把脚本里的 /tmp/sudoku-r35 换成 $ROOT
node audit/audit-multi2.mjs
node audit/brute-wxyz.mjs
node audit/audit-inert-yxyz.mjs
node audit/audit-fish.mjs
```

## 探针（`probe-r52.mjs` + `states/`）

```bash
# 起两个静态服务：Before = main 8152ec18d737 构建；After = R52 构建
(cd <before-dist> && python3 -m http.server 8812) &
(cd <after-dist>  && python3 -m http.server 8811) &
STATES=./states BASE=http://127.0.0.1:8811/ OUT=./after TAG=after node probe-r52.mjs
STATES=./states BASE=http://127.0.0.1:8812/ OUT=./before TAG=before node probe-r52.mjs
# 线上复测（合并部署后）：BASE=https://penglingwei.github.io/sudoku-board-dsh/ OUT=./live-after TAG=live-after node probe-r52.mjs
# 可选 ONLY=A,B,C,D,E,F 只跑部分场景；TAG 决定输出文件名前缀；每场景用真实鼠标点格/点翼/点执行并读 DOM + 截图
```
`states/`：`nx26-full.json`（Nx26 全标 219 候选）、`nx79-full.json`（Nx79 全标）、`nx76-r50.json`（Nx76 858a5812 用户盘）、`ring.json`（R22 ring）、`r32-wwing.json`（R32 边界）；均可导入页面。

## 测试 / 回归

- `dsh/plugins/sudoku-board/test/techniques.test.mjs`：惰性 Y / XYZ（合成盘：includeInert 才报、`inert:true`、0 elims；默认不报）。
- `web/test/logic-tools.test.mjs`：续五十二 7 组（Nx26 WXYZ 4 格选格/选候选、两条 WXYZ 8 格、Nx79 Y+XYZ、Nx76 惰性 Y、R22 惰性 XYZ、r27 W+WXYZ、Nx36 XYZ+待删格重叠）。
- `web/scripts/tool-loop-check.mjs`：新增 `r52` 16 checks（真实鼠标：A/B/C 预览→执行→撤销、惰性 Y/XYZ、R32 边界）；全量 CI 47 loops / 809 checks / 0 failed。
- `web npm test`（16 组 EXIT 0，含 70 题 / SE 70）· 插件 `npm test` EXIT 0。
- 既有 E2E 回归：`logicsel` 39、`alswxyz` 14、`r37` 14、`r49`、`r50`、`r50w`、`v1tools` 32、`picker` 21 全部 PASS（见 PR CI 记录）。

## 已知限制

- 鱼组跨鱼种/多条多选仍取覆盖最多的一种，未做并集（本轮只修翼组）。
- M/S-Wing、VWXYZ 翼、更大 ALS 翼未做；混沌盘不走翼工具（经典 9×9 only）。
- 审计盘面集 92 个（fixtures + 60 内置题全标），非穷举所有候选组合；2 格等歧义选区按 active/覆盖优先，详见 audit-summary。

## 线上 Before / After（live-before / live-after）

部署前（线上 `6f603a3d9c83` = 续五十一部署版本 `6f603a3d9c83`）与部署后（线上 `669c79e985e4` = merge `669c79e985e472f4a6247a44933443915de179d8`）用同一 `probe-r52.mjs`（`states/` 同 5 个 state）真机抓取：

| 场景 | live-before `6f603a3d9c83` | live-after `669c79e985e4` |
|---|---|---|
| A. Nx26 WXYZ 4 格 | matched=XYZ-Wing / elim=r5c5:9 r6c4:9 r8c6:9（旧：只报 XYZ-Wing） | matched=XYZ-Wing、WXYZ-Wing / elim=r5c5:9 r6c4:9 r8c6:9 r3c6:4 r7c6:4 r7c6:6 |
| B. Nx26 两条 WXYZ 8 格 | matched=（无） / elim=（无） | matched=WXYZ-Wing / elim=r4c9:5 r5c1:5 r5c2:5 r6c1:5 r6c2:5 r5c7:5 r5c7:4 |
| C. Nx79 Y+XYZ 6 格 | matched=（无） / elim=（无） | matched=XY-Wing、XYZ-Wing / elim=r1c8:3 r6c9:3 r8c8:3 r9c8:3 r1c8:9 r4c7:9 r6c9:9 r7c8:9 r8c8:9 r9c8:9 r8c7:1 |
| D. Nx76 惰性 Y 3 格 | matched=（无） / elim=（无） | matched=XY-Wing / elim=（无） |
| E. R22 惰性 XYZ 3 格 | matched=（无） / elim=（无） | matched=XYZ-Wing / elim=（无） |
| F. R32 边界 3 格 | matched=（无） / elim=（无） | matched=（无） / elim=（无） |

- 部署：PR #79 合并 `669c79e985e472f4a6247a44933443915de179d8` → deploy run `53246334615` success（47 loops / 809 checks / 0 failed，2027-01-02 12:25 CST）；`version.json` 实测 `669c79e985e4`。证据：`live-before/live-before-facts.json` + `live-before-*.png`、`live-after/live-after-facts.json` + `live-after-*.png`。
- 回填 commit（父 = main 当时 tip）：只改根 `README.md`、本 README、`live-before/*`、`live-after/*`（不含 `web/**`，不再触发部署）；之后线上仍为 merge `669c79e985e472f4a6247a44933443915de179d8`（`669c79e985e4`）。
- 线上细节同时记录在 PR #79 的上线 comment 与根 README 续五十二段；`web/changelog.html` c52 的「随后回填」即指本 artifacts/README 回填（未二次部署）。

## 备注：内部编号

- 本批工单内部称 R51，但 main 上「续五十一」已被并行的硬核第五弹 Nx86–Nx95 占用，故用户文档/README/changelog/update-notes/E2E 一律编号 **续五十二 / r52**；`dsh/plugins/sudoku-board/lib/{techniques,logic-tools}.mjs` 与测试里的**代码注释**仍沿用工单内部号「续五十一（2027-01-02 11:07 …）」，指本批，不是硬核第五弹。下次触及这些文件时可顺手改成续五十二。
