# 续五十三：选关卡片「做过」/✓ 被裁切 — 卡片重排 + UI 可见性闭环 `uivis`

用户原话（2027-01-02 13:05，thread `omt_184ba390a20e9c91`，无指定盘面）：
> 「“做完”这个按钮看不到了，可能是那个题目面板更新了嘛，就是UI没有UI的闭环检测没检测到。  
> 你看怎么重新设计一下UI，并且把闭环检测也给补全」

## 结论（先看这个）

不是按钮/功能被删了——**「做过」胶囊在选关卡片上被裁掉了**。选关卡片右上角同时挤「体验 x.x」「SE x.x」「做过」「✓」四颗徽标（约 172px），而 1280 宽下 177px 卡片的内容宽只有 150px；`.level-card { overflow: hidden }` 把「做过」裁到只剩一条紫边、`✓` 整个看不见（`做过` 中心 `elementFromPoint` 命中整张卡本身）。360 手机连**普通卡**的 `SE 6.5` 都被裁。旧 E2E 的 `picker` 只断言 `data-attempted`/文本在 DOM 里、`SE`/`体验` 文本存在，**没验元素位置、裁切与命中** → 没拦住。

本批：① 重新设计选关卡片（顶行只留 `编号 + ✓` / `做过` 胶囊；体验+SE 独立一行）；② 新增 E2E 第 48 条 **`uivis`**（19 checks，~30s，`npm run check:uivis`）——逐元素内容盒几何审计 + 命中测试 + 多视口；同一 `uivis` 对旧线上 **FAIL 5/19**、对新构建 **PASS 19/19**。

## Before / After

左 = Before（线上 `669c79e985e4` = 续五十二 `669c79e985e4`），右 = After（本批构建；部署后 `live-after/` 为线上 `9f6329cdec3a`）。同一操作：打开 Nx86 → 填 1 格（变成「做过」）→ 打开选关 → 滚到 Nx86 卡。

| 场景 | 文件 |
|---|---|
| Nx86 做过卡 · 1280×900 | `r53-before-after-nx86-1280.png` |
| Nx86 做过卡 · 390×844 手机 | `r53-before-after-nx86-390.png` |
| Nx25 普通卡 · 360×740 手机（Before 连 SE 都被裁） | `r53-before-after-nx25-360.png` |

整屏选关：`before/before-picker-1280.png`、`before/before-picker-390.png`；`after-local/after-picker-1280.png`、`after-local/after-picker-390.png`（部署后另见 `live-after/`）。完成态「完成卡」与完成卡弹层：`before/before-finish-1280.png`、`before/before-finish-390.png`、`after-local/after-finish-1280.png`、`after-local/after-finish-390.png`（After 与 Before 行为一致：都在计时胶囊内可见可点）。

## 根因数据（`probe-r53.mjs` 实测，单位 px；`card` = 卡片 border box，`content` = 去掉 padding 的内容盒）

**Before（线上 `669c79e985e4`）**

| 视口 | 卡 / 内容盒右缘 | `做过` rect | `✓` rect | 结论 |
|---|---|---|---|---|
| 1280×900 Nx86 | card r=448 / content r=436 | 426–469 | 474–494 | 两颗都在卡外 → 被裁；`elementFromPoint(做过)` = `BUTTON.level-card`（不是胶囊） |
| 1024×768 Nx86 | card r=320 / content r=308 | 298–341 | 346–366 | 同上 |
| 390×844 Nx86 | card r=191 / content r=181 | 181–224 | 229–249 | 同上（更严重） |
| 360×740 Nx86 | card r=176 / content r=166 | 181–224 | 229–249 | 同上；`SE 6.8` r=176 也超出内容盒 |
| 360×740 Nx25（普通卡） | card r=176 / content r=166 | — | — | `SE 6.5` r=173 > 166 → **普通卡评分也被裁** |

**After（本批构建）**

| 视口 | `做过` / `✓` / 体验 / SE | 全在内容盒内 | `elementFromPoint` 命中自己 |
|---|---|---|---|
| 1280×900 | 做过 389–435、✓ 319–339、体验 287–336、SE 341–386（card r=448 / content r=436） | 是 | 是（`做过`/✓/体验/SE/标题/难度点/元信息） |
| 1024×768 | 做过 261–307、✓ 191–211、体验 159–208、SE 213–258（card r=320 / content r=308） | 是 | 是 |
| 390×844 | 做过 134–180、✓ 74–94、体验 42–91、SE 96–141（card r=191 / content r=181） | 是 | 是 |
| 360×740 | 做过 119–165、✓ 74–94、体验 42–91、SE 96–141（card r=176 / content r=166） | 是 | 是 |
| 360×740 Nx25 | 体验 42–88、SE 93–138（content r=166） | 是 | 是 |

卡片高度：桌面 108 → 115；手机 102 → 112（评分独立一行）。选关滚动/居中/筛选/做过筛选、点整卡切题全部保持（`picker` 21 checks 通过）。

## 重新设计的选关卡片

```
Before（右上角四颗挤一行 → 超出被裁）          After（身份/状态一行，评分一行）
┌──────────────────────────────┐              ┌──────────────────────────────┐
│ Nx86 [体验 8.4][SE 6.8][做过][✓]│  ✗ 裁掉   │ Nx86 ✓               [做过]  │
│ 硬核 ㊶              ●●●●●● │              │ 硬核 ㊶              ●●●●●●  │
│ 已填 26/81 · 用时 00:02     │              │ [体验 8.4][SE 6.8]           │
└──────────────────────────────┘              │ 已填 26/81 · 用时 00:02      │
                                              └──────────────────────────────┘
```

- 顶行：`编号` + 选中 `✓`（都短；旧版 `✓` 和评分/做过挤在右侧）在左；`做过` 胶囊在右（难度色浅底 + 描边 + 圆点，更醒目，永不与其它徽标抢宽度）。
- 第二行：标题 + 难度点（不变）；第三行：`体验 x.x` / `SE x.x` 独立一行（`.level-card-ratings`，可换行）；最后：进度元信息 + 底部 2px 进度条（不变）。
- 底部说明同步：卡片上「体验 x.x」… 做过的题卡片右上显示「做过」，当前题左侧有 ✓。
- 改动：`web/src/app.js`（卡片 JSX；新增 `data-web-picker-flag` / `data-web-picker-check` 供断言）、`web/styles.css`（`.level-card-id-wrap` / `.level-card-ratings` / `.level-card-flag` 等）。

## 闭环检测补全：`uivis`（E2E 第 48 条，19 checks）

`web/scripts/tool-loop-check.mjs`；单跑 `cd web && npm run check:uivis`（或 `node scripts/tool-loop-check.mjs --only uivis`）。

1. **选关 70 卡逐元素几何审计 × 4 视口（1280×900 / 1024×768 / 390×844 / 360×740）**：`.level-card-id/.level-card-check/.level-card-flag/.level-card-title/.level-card-dots/.level-card-se/.level-card-meta` 必须全在卡片 padding 内容盒内；卡片 `scrollWidth/scrollHeight` 不得超 `clientWidth/clientHeight`；同时断言 `做过` 1 颗、`✓` 1 颗、`体验/SE` 140 颗（**防止「元素被删/没渲染所以不越界」的假绿**）。
2. **可见 + 命中**：把 Nx86 卡滚到选关滚动区中间 → `做过`/`✓`/体验/SE/标题/难度点/元信息在视口内且 `elementFromPoint` 命中的就是自己（不是被裁掉、不是被卡本身/别的元素盖住）；`已填 26/81` 文案；选关弹层不出视口、无横向溢出。
3. **整卡可点**：真实鼠标点 Nx86 卡中心 → 选关关闭、切到 Nx86。
4. **顶栏**：1280/390/360 下 `.app-header .btn`、关卡触发器、品牌区不越出视口；`scrollWidth <= innerWidth`。
5. **完成态**：导入 80 给定题填最后一格 → 1280/1024/820/390/360 下计时条「完成卡」按钮在计时胶囊内、视口内、命中自己、真实点击能重开完成卡弹层；`分享战绩`/`关闭` 在 1280/390 直接视口内可点，360/320 在弹层内滚到底后可见可点。

**反向验证（咬得住）**：
- 旧线上 `669c79e985e4`：`uivis-before-live.log` → **FAIL 5/19**（`选关卡片 1280`、`1280 可见/命中`、`1024`、`390`、`360` 失败；360 里 Nx25 的 SE 越界也被记出）。日志里可见 `做过` rect `426–469` vs `card.r=448`、`hitSelf:false`、`hit:"BUTTON.level-card…"`。
- 新构建：`uivis-after-local.log` → **PASS 19/19，0 failed（30.3s）**。

## 回归 / 验证

- 定向 E2E：`uivis` 19/19；`picker` 21/21；`finishcard` 11/11；`timerfinish` 16/16；`qa` 23/23（4/4 loops / 71 checks / 0 failed 一次跑完，见 `e2e-targeted-local.log`）。
- 全量 CI（部署前由 deploy workflow 跑）：**48 loops / 828 checks / 0 failed**（本批 48 loops / 828 checks；原 47 loops / 809 checks + `uivis` 19 checks）。
- `web npm test`（16 组）EXIT 0；插件 `npm test` EXIT 0。
- 本地构建：`SB_BUILD_VERSION=r53-picker npm run build`（`web/dist`，version `r53-picker`；Node 24.22 / Chrome headless）。

## 上线记录（回填）

- **首轮部署失败与修复**：PR #80 合并 `c7f3a54b7ab0d3b4e9b3640f445a62d5961af2bf` → deploy run `53255196495` **failure**（47/48 loops、828 checks、1 failed：`update` 闭环要求 update-notes 实现 ≥6 条/待办 ≥4 条，本批写了 5 条实现；publish 跳过，线上仍 `669c79e985e4`）。修复：PR #81（只改 `web/src/update-notes.js`，补 1 条「Before / After 证据」实现条目 → 6 条实现 / 4 条待办；本地 `--only update` 21/21）合并 `9f6329cdec3adc49b9b949d63c9da26be8d40ce0` → deploy run `53257119438` success。

- 部署前线上：`669c79e985e4`（续五十二 `669c79e985e4`）。
- PR #80 合并 `9f6329cdec3adc49b9b949d63c9da26be8d40ce0` → deploy run `53257119438` success（48 loops / 828 checks / 0 failed）→ `version.json` 实测 `9f6329cdec3a`（2027-01-02 14:14 CST）。
- live-before（= `before/`，部署前对线上抓取）与 live-after（`live-after/`，部署后用同一 `probe-r53.mjs` 对线上抓取）：`live-after/` 的 `version` 为 `9f6329cdec3a`，`nx86` 12 项 `inCard/inContent/hitSelf` 全 true、`finishBar`「完成卡」可见可点、完成卡弹层按钮可见。
- live-after 真机复测（`live-after/after-live-facts.json`，version `9f6329cdec3a`）：Nx86 1280/1024/390/360 与 Nx25 360 的 `inCard/inContent/hitSelf` 全 true；完成态「完成卡」1280/390 命中自己、完成卡弹层 390 按钮视口内可点。`uivis-after-live.log` = 对线上 `9f6329cdec3a` 跑 `--only uivis` 19/19 通过。
- 回填 commit（父 = main 当时 tip）：只改根 `README.md`、本 README、`live-before/`、`live-after/`（不含 `web/**`，不触发再次部署）；之后线上仍为 merge `9f6329cdec3adc49b9b949d63c9da26be8d40ce0`（`9f6329cdec3a`）。

## 文件清单

- `before/`：线上旧版（`669c79e985e4`）抓取——`before-picker-{1280,1024,390,360}.png`、`before-nx86-{1280,1024,390,360}-card.png`、`before-nx25-360-card.png`、`before-finish-{1280,390}.png`、`before-finish-390-modal.png`、`before-facts.json`。
- `after-local/`：本批本地构建抓取（同结构；version `r53-picker`）。
- `live-after/`：部署后线上抓取（同结构；version `9f6329cdec3a`）。
- `r53-before-after-{nx86-1280,nx86-390,nx25-360}.png`：并排对比（左 Before / 右 After）。
- `probe-r53.mjs`：证据探针（`BASE=… OUT=… TAG=… node probe-r53.mjs`；真实鼠标/键盘 + 几何/命中/截图；默认从 `../../puzzles/hard5-bank.json` 读 Nx86 解）。
- `uivis-before-live.log` / `uivis-after-local.log`：反向验证 & 新构建全过日志。
- `e2e-targeted-local.log`：`--only picker,finishcard,timerfinish,qa` 定向回归记录（4/4 loops / 71 checks / 0 failed）。

## 已知限制（诚实清单）

1. **窄屏完成卡弹层**：360/320 下内容仍高于视口，`分享战绩`/`关闭` 需在弹层内滚到底（`uivis` 已验滚到底可见可点；本轮未加吸底操作条）。
2. **`uivis` 覆盖范围**：选关卡片、顶栏、计时条、完成卡弹层；工具面板/时间轴/导出弹层等尚未逐个做内容盒+命中审计（后续同类反馈可继续加场景）。
3. **未覆盖**：320 极窄选关、200% 系统缩放/浏览器最小字号、真机手测（headless Chrome 真实鼠标 + 真实视口）。
4. **历史遗留**：续五十二鱼组跨鱼种多选仍取覆盖最多而不并集；M/S-Wing、VWXYZ 翼、更大 ALS 翼未做；续五十一右边栏题库与网页 70 题未统一、`reference/Nx86–Nx95.json` 未入库等。
