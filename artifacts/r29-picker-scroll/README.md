# 续二十九（2026-12-29 13:03）：选关打开自动停在当前题卡片（居中、下一题可见）

用户反馈（2026-12-29 13:03）：
> 选题卡片请展开的时候停在那个当前正在做的卡片这一块，现在我要往下滑很多。这个设计的动机是因为大部分人打开选题卡片是想做下一题，你能理解哈。

## 1. Before / After 身份

| | 构建 | 说明 |
| --- | --- | --- |
| Before | 线上续二十八 **`82a0914a4bc1`**（13:12:26 CST 起；deploy run `52453201327`） | 反馈时的线上版本 |
| After | 本地续二十九 **`82a0914a4bc1-dirty`** | 基于 R28 合并 `82a0914a4bc1` + 选关定位改动；与合并后 R29 同代码树 |

同一 Chrome headless（`hl-lib.mjs`，1280×900 与 390×844）、先选 Nx57（硬核 ⑫，列表靠下）再打开选关；Before 由 `https://penglingwei.github.io/sudoku-board-dsh/` 抓，After 由本地 `http://127.0.0.1:8805/` 抓；无 mock。

## 2. 改了什么

`web/src/app.js` 选关弹层：把原来的「打开时 focus 当前卡（`preventScroll`）」扩展为在**打开选关 / 切换筛选**时定位滚动区 `[data-web-picker-scroll]`：

- 当前选中的卡片（`[data-web-picker-card][aria-current="true"]`）在滚动区内 → 计算目标 `scrollTop = scrollTop + (cardTop - scrollTopRectTop) - (clientHeight - cardHeight)/2`，让当前卡**竖直居中**（上下都看得到邻近题，下一题紧接在下面）；再 `focus({preventScroll:true})`。
- 当前卡不在筛选结果（如切到「宗师」，或没做过的「做过」）→ `scrollTop = 0`（列表顶部）。
- 切回「全部」→ 重新定位当前卡；自定义题不在内置列表 → 视为无当前卡回顶部。
- 只在 open / filter 变化时执行一次（不跟踪滚动，不抢用户手动滚动）；每次打开仍先重置到「全部」。
- 不改卡片/筛选/做过/计时/当前 ✓ 标记/切题/刷新保持等原有行为。

## 3. Before / After 读数

| 场景 | Before 线上续二十八 `82a0914a4bc1` | After 本地续二十九 `82a0914a4bc1-dirty` |
| --- | --- | --- |
| 桌面 1280×900 打开选关（当前 Nx57） | `scrollTop=0/646`；当前卡中心偏离滚动区中心 **612px**、`selVisible=false`、`nextVisible=false`（Nx57 在视口下方，得往下滑很多） | `scrollTop=612/646`；中心差 **0px**、`selVisible=true`、`nextVisible=true`（Nx58 紧接可见）；无横向溢出 |
| 桌面：筛到「硬核」（含当前题） | `scrollTop=0/73`；当前卡可见但偏上（中心差 31px） | `scrollTop=31/73`；中心差 **0px**、Nx58 可见 |
| 桌面：筛到「宗师」（无当前题） | `scrollTop=0`、无选中卡 | `scrollTop=0`、无选中卡（回顶部） |
| 桌面：切回「全部」 | `scrollTop=0`、当前卡不可见 | `scrollTop=612/646`、居中、Nx58 可见 |
| 手机 390×844 打开选关（当前 Nx57） | `scrollTop=0/1634`；当前卡中心差 **1417px**、不可见 | `scrollTop=1417/1634`；中心差 **0px**、当前卡可见、Nx58 可见、`scrollW=390≤vw` |

截图：`r29-before-after-1.png`（①桌面 ②手机 ③筛选联动）；分项原图 `before/r29-picker-*.png`、`after/r29-picker-*.png`；原始读数 `before/results-before.json`、`after/results-after.json`。

## 4. 验证

- `picker` 闭环 8→**14** 项：Nx57 选关打开自动滚到当前卡（scrollTop>0、|中心差|≤30、Nx58 可见）；手动滚到顶后关闭再开仍回到当前卡；筛「硬核」仍居中；筛「宗师」回顶部无选中卡；切回「全部」重新居中；手机 390×844 同样居中/下一题可见/无横向溢出。
- `update` 闭环 21/21（更新说明面板续二十九 ≥6 实现 / ≥4 未实现；重开按钮；inert 等）。
- `web npm test` 全绿（含 solver/矩阵/logic-tools 等）；全量 tool-loop：CI `check:tools`（deploy run，构建产物上跑）**37/37 loops，694 checks，0 failed**；本地 `picker` 14/14、`update` 21/21（本地未再跑整轮；CI 跑整轮）。R29 只改选关滚动定位，不影响其它 loop。
- 证据：`scripts/probe-r29-picker.mjs` 可对同两地址重抓（见 §6/复现）。

## 5. 限制

- 只在打开选关 / 切换筛选时定位一次；不跟踪滚动（不抢手动滚动）。
- 每次打开先回「全部」再定位当前题（不记住上次筛选；想按难度筛再点胶囊）。
- 自定义题不在内置列表时按无当前卡处理（回顶部）。
- 真机触摸未手测（headless 1280×900 + 390×844 + 单测）；更新说明随发布手工维护。

## 6. 线上验证（13:38 CST）

- PR #57 合并：merge commit **`45512ce7ef7eb8668e6661080a1fbd38425ac8f2`** → deploy run [`52456481444`](https://github.com/penglingwei/sudoku-board-dsh/actions/runs/52456481444) **success** → 线上 `version.json` `82a0914a4bc1` → **`64756d50dae4`**（13:38 CST 起）。
- Live 复测（`probe-r29-live.mjs --base https://penglingwei.github.io/sudoku-board-dsh/ --out r29-live-after`；`r29-live-after/` + `live-compare.log`；**6/6 PASS**）：
  - L1 桌面 1280×900 打开选关（当前 Nx57）：scrollTop>0、|中心差|≤30、当前卡可见、Nx58 可见（Before 线上续二十八：scrollTop=0/646、中心差 612、不可见）。
  - L2 筛到「硬核」（含当前题）：仍停当前卡居中（Before 偏上中心差 31）。
  - L3 筛到「宗师」（无当前题）：回列表顶部、无选中卡。
  - L4 切回「全部」：重新停在当前卡居中、Nx58 可见（Before scrollTop=0、中心差 612）。
  - L5 手机 390×844：停在当前卡居中、Nx58 可见、无横向溢出（Before 中心差 1417、不可见）。
  - L6 与本地 After 逐项一致。
- 线上 `changelog.html` 复核：`#c29`/续二十九/选关 均在；无未填占位符。
- CI（deploy run `52456481444`）：`npm test` 通过；`check:tools` 在构建产物上全量 **37/37 loops，694 checks，0 failed**；`Publish to gh-pages` 成功；run **success**。
- 文档：本 artifact + root README / plugin README / SKILL 11ay / changelog #r29 线上信息回填（docs-live 提交）；`r29-live-after/`、`live-compare.log`、`logs/r29-deploy.log` 入库。

## 7. 复现

```bash
node artifacts/r29-picker-scroll/scripts/probe-r29-picker.mjs --base https://penglingwei.github.io/sudoku-board-dsh/ --tag before --out /tmp/r29e/before
node artifacts/r29-picker-scroll/scripts/probe-r29-picker.mjs --base http://127.0.0.1:8805/ --tag after --out /tmp/r29e/after
# 合成 Before/After 图（脚本内 ROOT=/tmp/sudoku-work2/r29-evidence；按需改）
python3 artifacts/r29-picker-scroll/scripts/make-r29-sheet.py && node artifacts/r29-picker-scroll/scripts/render-r29-sheet.mjs
```
