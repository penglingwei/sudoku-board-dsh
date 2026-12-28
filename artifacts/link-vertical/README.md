# 竖着的链不再穿过数字：链遮挡绕弧补完（续十五 · 2026-12-28 下午）

用户 13:53 UTC：「竖着的链没有弧度，会穿过数字，有歧义」；13:57：「你把整个对话上下文都扫一遍，我感觉你是前面后面没连起来，需求都漏这漏那的」。

- **重扫结论**：这是 12-27 09:42「链等图案工具视觉可读、不遮数字 + 规范/lint」要求里链遮挡绕弧的尾巴——当时明确「能绕就绕，绕不开退回直线」。竖链（同列跨格）穿过中间候选时，旧 `linkFindArc` 只在垂直弦方向试对称二次弧（D=4..130）；垂直方向全是同列/邻列候选 → 全部撞障碍 → 返回 null → 退回直线穿过候选数字（假底板只把线截在数字处，看起来像连到/穿过该数字）。
- **统计**（Nx25 全标；同列同数字 450 对）：403 对直线撞候选；其中 **221 对旧路由无干净弧 → 穿数字**。
- **Before（线上 `81c52fac61f1`）**（`before-results.json`）：`r1c2:2→r3c2:2` = `line` `M103.00 20.33L103.00 144.33`，到 `r2c2:2` 中心距离 **0**；`r1c2:6→r4c2:6` = `line` `M123.67 41.00L123.67 227.00`，到 `r1c2:9 / r2c2:3 / r2c2:6 / r3c2:3 / r3c2:6 / r3c2:9` 距离全 **0**；仅 `r2c2:4→r4c2:4` 旧版为弧（偏左大弧）。
- **After（本次构建）**（`after-results.json`）：三条全部 `data-sb-link-shape="arc"` + `data-sb-link-avoid="true"`：`r1c2:2→r3c2:2` → `Q123 82.33`（小弧从 r2c2「2」与「3」间过，最近候选中心 10；方框半宽 8 → 框外 2px）；`r1c2:6→r4c2:6` → `Q191.67 14`（右侧大弧绕开，最近 ≥12）；`r2c2:4→r4c2:4` → `Q102.33 165`（小弧，最近 10）。到任意不相关候选中心距离 ≥8（不进入候选方框/数字）。
- **改**（`70-render-board.js`）：`linkFindArc` 加 ① 斜向弧 `ctrl = mid + normal·(2D·side) + tangent·(2·T)`，`T=±24..168`；② 4 档安全距离 `LINK_TIER_CLEAR`（`half+3.2` → `half+1.4` → `half+0.45` → `max(8.2, half)`，均不进入候选数字/方框）；③ 评分 `bulge + 22*tier + 2*(T?1:0)`（浅弧优先）；逐档先对称弧再斜向弧，全无解才退回原路径；`linkArcHits(pts, obstacles, tier)` + `linkObstacles.half`。
- **闭环**：新增 web `linkarc` 4 checks（3 条竖链全 arc/avoid/Q；路径到全部非端点候选中心 ≥8；`r1c2:2→r3c2:2` 到 `r2c2:2` ≥9.5；3 链/节点/stateId）；**旧版线上 3/4 红**（`old-live-linkarc-red.log`：前两条 line、hits 穿心 0）→ 新版本地 4/4 绿（`new-local-linkarc-green.log`）；`classic.test.mjs` 增 `MfVert`（`Q`、到 r2c1:2 > 9.8）。全量 `check:tools` **29/29 loops，509 checks，0 failed**。
- **证据**：`link-vertical-before-after.png`（A 放大 2×：`lb-zoom.png`/`la-zoom.png`；B 全盘 `before.png`/`after.png` + 状态表 + 根因/修复/闭环/审计）；`live-after/`（部署后线上复拍）；`probe-linkvert2.mjs`（真实鼠标；Nx25 → 候选 → 全标 → 链工具点 3 对同列候选 → 截图 + 路径/候选距离审计）。
- **审计（13:57 全线程重扫）**：默认 `ui-check` 套件 14 条旧断言（续四取消长按多选 → `edit`/`sidebar` 仍测长按拖选；续九着色底候选字主字色 → `glyphs`/`dark` 仍期望旧灰/旧深色；续十二重做保留草稿 → `edit` 仍期望 `draftKept=false`）→ 本轮未新增失败（键盘/提示/角标断言全过），另案对齐；`ui-check --classic` 83/83。双色 18:21 + 13:29 要求合并为「空格=选中+高亮保持；已填格=切高亮+选中；边距保持」。

## 线上复拍
- `live-after/`：R15 线上（`8396a0a6`）`probe-linkvert2.mjs` 复拍：`r1c2:2→r3c2:2` 小弧、`r1c2:6→r4c2:6` 大弧（R15 版）、`r2c2:4→r4c2:4` 小弧，全部 arc+avoid、不穿数字（同 `probe-linkvert3.mjs` 的 3 条竖链结果）。
- R16 把大弧再压小（`r1c2:6→r4c2:6` 34→18、`r1c1:9→r4c1:9` 32→18）见 `artifacts/r16-arcs/`；R16 线上复拍 `artifacts/r16-arcs/live-after/`。
