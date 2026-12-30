# 续三十八证据：求解器下一步提示 → 九宫格标注图片（2026-12-30 中午）

来源：12:08 用户「求解器的提示请用图片表示，九宫格加上标注」。

## Before / After
- **Before（线上基线 `08c9ac89c60b`）**：`before/r38-solver-before-live.png` —— Nx25 求解器弹层只有文字（「下一步：唯一余数（Naked Single）」「r3c4 只剩候选 6，填 r3c4=6」+ chip）；`before/live-facts.json` 记录 `hasImage:false, hasSave:false`。
- **After（本地树，续三十八）**：`after/r38-solver-hint-nx25.png` —— 同 Nx25 弹层新增一张**九宫格标注图**（`<img data-web-solver-image>`，`data:image/svg+xml` 424×498 自然尺寸、显示 400×469）：标题「下一步：唯一余数」；绿框+绿字标出 r3c4=6（蓝框技巧涉及格）；9×9 网格与已填数字（给定加粗）；底部图例；下方保留文字理由/chip/「复制下一步提示」，并新增「保存提示图」（PNG，失败回退 SVG）。
- 并排对比：`r38-before-after-solver.png`（左=Before 线上纯文字；右=After 九宫格标注图）。
- 其它提示类型：单测覆盖 W-Wing 待删候选红框/红字删除线/红环 + 蓝框模式格；XY 链弱链虚线；回退单格绿框；试填错误红框红字；深色配色；`solver` E2E 实测 Nx25（绿框 r3c4=6）、Nx57 试填错误（红框 r1c3）、Nx73 7+ 回退（绿框）、手机 390（图宽≤366 不溢出）。

## 自动化验证
- `cd web && npm test`（新增 `test/hint-image.test.mjs` 7 组）EXIT 0。
- `node web/scripts/tool-loop-check.mjs --only solver` → **17 checks / 0 failed**（新增 4 项：提示图为 data:image/svg+xml 且已加载/naturalWidth>0、绿框 r3c4=6、回退也有图、移动端不溢出）。
- 全量 E2E：本地全量共 741 checks；首轮 40/41 loops，唯一失败是 `alswxyz` 里 grouped 链的旧断言（与求解器无关，已适配并 `--only alswxyz` 14/14）；CI deploy 运行全量 41 loops / 741 checks 作为最终门禁（结果见 PR 评论与 live-after）。

## 说明 / 边界
- 仅经典 9×9；混沌盘仍不支持求解器。
- 图片不替代文字：技巧名/理由/填删 chip、复制文字提示均保留；「保存提示图」优先 canvas→PNG，失败回退下载 SVG。
- 深色模式在打开求解器时取当前主题配色（打开期间切换主题需重开）。


## 5. 线上验证（2026-12-30 13:26 CST）
- 同批上线：PR #66（merge `98a99816`）+ PR #67（CI E2E timeout 12→18，merge `8d031bc0`）→ deploy run [`52684988663`](https://github.com/penglingwei/sudoku-board-dsh/actions/runs/52684988663) **success**：全量 41 loops / 741 checks / 0 failed（含 solver 17 checks）。
- 线上 `version.json` = **`8d031bc0c0b6`**；fetch 探针 8/8 PASS（`live-after/facts.json` 解码 app.js 含 `data-web-solver-image`/`data-web-solver-save-image`/九宫格标注/续三十八 update-notes）。
- Chrome 线上实测（`live-after/facts-browser.json`）：Nx25 求解器 `<img data-web-solver-image>` `complete:true`、naturalWidth 424×498、显示 400×469、`kind:hint`、`place:r3c4=6`、`pattern:r3c4`、`save:true`、文字「下一步：唯一余数（Naked Single）」；截图 `live-after/r38-live-solver-after.png`。
- 另：`/v2/` 同款求解器弹层实测加载提示图 424×498、`place:r3c4=6`、保存按钮存在；PNG 保存转换在浏览器 canvas 实测 `data:image/png` 81KB 成功（`r38-save-probe`）。
