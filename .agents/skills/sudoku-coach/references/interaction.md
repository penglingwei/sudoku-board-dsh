# sudoku.coach 游玩页交互与命令实现参考

> 本文件说明 `scripts/sudoku.mjs` 为什么这样实现、页面哪些状态可读、哪些坑会踩。
> 完整静态逆向（源码级、含键盘表/边界情况）保存在 `analysis/ux/interaction-map.md`；本文件只保留实现相关要点。

## 1. 页面结构（当前版本）

- 盘面是单个 `<svg>`（类 `jX2lr`），外面包着 `.jX3r5`（`jX3.jXs.jX4.jXs5`）；不是 canvas。
- 应用全局状态：`window.jX3`。
  - `jX3.jXs`：play controller（`jXpw`）。
  - `jX3.jXs.jX4`：board/controller（`jX3v`）；`jX4p` 当前 boardState，`jXg` 历史栈，`jX2n` 选择/输入，`jXcn` 指针 handler，`jX8c` 网格矩形，`jXkh` 格边长，`jXs5` 坐标基准 div。
  - `jX3.jX17`：题目对象；`jX3.jXq`：用户设置（`multiPadLayout`、`numberFirstMode` 等）。
- 本题 `jX3.jXq.multiPadLayout` 初始为 `false`；必须通过菜单「切换到更多面板布局」置 `true`，才能同时看到出数/候选/颜色/快速绘画面板。`expandedControlGroups` 只影响面板内按钮行数，**不需要**打开。
- 关键面板 id：
  - `#jX14q` = 出数（`solution`），3×3 数字。
  - `#jX11o` = 单元格候选数（`cellCandidates`），3×3 数字。
  - `#jX1cz` = 颜色（`color`），4×3：0–9 色块 + 调色板 + 清色按钮（索引 11）。
  - `#jX2sb` = 快速绘画（`quickDraw`），3×3：0 smart、1 「在角落之间画线」（`lineCorners`）、2 中心连线、3 圆、4 叉、5 方、6 更多、7 调色板、8 空。
- 工具栏选项按钮：`[role=button].jX503`；点击后菜单项为 `.jX6vk a`，文本：
  - `切换到更多面板布局`（multiPadLayout=true）
  - `切换到更多控制面板`（expandedControlGroups=true；不是多面板）
  - `清空所有单元格`（清全部用户内容，含线/颜色/候选/出数）
  - `重新开始谜题`（有确认弹窗，重置历史/计时；脚本未封装）

## 2. 初始化（`I` / `init`）

1. 若无 CDP：按 `SUDOKU_CDP_PORT`（默认 9333）找/起 headless Chromium；profile 默认 `<cwd>/.browser/sudoku-profile`。
2. 若当前页不是 sudoku.coach 或给了显式 URL，导航到目标；等待应用就绪（`window.jX3` + body 有开始/出数等）。
3. 循环处理：
   - Cookie 弹窗 `#jX2ks`：点 `#jX2ks input[type=button]`（「保存」），等其隐藏。
   - 欢迎提示「好的！」/「Got it!」：点击叶子文本。
   - 题目弹窗「开始游戏/继续」：点可见 `[role=button]`，等弹窗消失、棋盘出现。
4. `ensureMultiPad()`：若 `#jX2sb/#jX1cz/#jX14q/#jX11o` 不全可见，按 Escape → 点 `.jX503` → 点菜单「切换到更多面板布局」；若失败再试「切换到更多控制面板」。等可见后 `window.scrollTo(0,0)`。
5. 幂等：已有进度/已多面板/无弹窗时直接通过；不会自动清盘。

## 3. 坐标与指针

- 坐标基准（源码公式）：`R = jX3.jXs.jX4.jXs5.getBoundingClientRect()`，`g = jX8c`，`cell = jXkh`：
  - 角点 `(gx,gy)`（0..9）→ `(R.x + g.x + gx*cell, R.y + g.y + gy*cell)`。
  - 格中心 `(r,c)`（0-based）→ `(R.x + g.x + (c+0.5)*cell, R.y + g.y + (r+0.5)*cell)`。
  - 每次命令重新读取，不缓存；布局改变/滚动后仍有效。
- 选格必须发**真实鼠标事件**（CDP `Input.dispatchMouseEvent` mouseMoved→mousePressed→mouseReleased）；`element.click()` 只适合面板按钮，不能选格。
- 单击：清旧选择并选该格；`Shift`+单击（CDP `modifiers:8`）：追加/切换多选。脚本 `selectCells` 用首格普通点击 + 其余 Shift 点击，并读 `jX3.jXs.jX4.jX2n.jXji` 校验选择集合（键是内部索引，用 `jX4.jX2gg(k)` 映射为 `{x,y}`）。
- 快速绘画拖拽：工具激活后，`mousedown` 在起点角 → `mousemove`（脚本 8 步插值单格边，实测合法）→ `mouseup` 在终点角；长线多段需一次 mousemove 直达或分段拖，避免中间角点被吸附成多余 key。画完按 Escape 退出绘制模式。
- 脚本结束拖拽后按 Escape；在 `F/C/K` 开头也按 Escape 退出可能的绘制/选择态并等 100ms。

## 4. 四类操作的实现

### F 填数（`fill`）

- UI：选格 → DOM click `#jX14q .jXae` 中文本等于目标数字的按钮（`jX11m` → `jXgm(d,'jXjq',...)`）。**不用键盘数字**：多面板下数字键路由依赖 `jXze`（初始出数、Ctrl+数字候选、点击面板不改键盘路由等），易出歧义；面板点击稳定。
- 状态：`cell.jX8k` = 用户出数（1..9 或 -1）；`jXjk` = 题目给定（本题全 -1；`R`/`fill` 只读写用户出数，若复用到有 given 的题需另加 `g` 字段并处理不可覆盖）；`jXx7` 预览；`jX4z` 候选。
- 语义：精确 set；只选**当前值≠目标**的格；按目标数字分组，组内先选格再点一次数字按钮。若选中格全已是目标数字，按钮会 toggle 删除——脚本预先排除，所以重跑幂等。
- 清零：脚本按当前值分组，选中后点同数字按钮 toggle 掉；`F cell=0` / `F cell=.` / `F cell=-`。
- 整盘/网格：`F 563.../891.../...` 或 81 字符；`.`/`0`/`-` 为空。整盘每个数字一组，约 9 组选格 + 9 次点击。
- 候选不会被自动清；出数覆盖后候选仍在 `jX4z`（被隐藏），符合站点默认行为。

### C 候选（`cand`）

- UI：选格 → DOM click `#jX11o .jXae` 中对应数字按钮（`jX11m` → `jXgm(d,'jXys',...)`）。同样避开键盘路由。
- 状态：`cell.jX4z[1..9]` 布尔；`C` 写这里。
- 只在格**没有出数**时生效；脚本先检查 `values`，有出数直接报错。
- UI 是 toggle：选中格全有 d → 再点删；全无 d → 加；混合时只加不删。脚本实现 **exact set**：读当前集合，`rem = cur - want` 逐 digit 对目标格点一次，`add = want - cur` 逐 digit 点一次；目标 `=` 空则删掉全部现有候选。
- 例如 `C r1c1=129` 后该格恰为 {1,2,9}；`C r1c1=` 清空。

### K 格子颜色（`color`）

- UI：`#jX1cz .jXae` 索引 0..9 = `blue,purple,magenta,green,grey,red,lime,yellow,orange,white`；索引 11 = 清色（`jX2ri(false)`，只清选中格的 user cell colours）。索引 10 是调色板弹窗，不用。
- 状态：`cell.jX63` = 颜色名数组（如 `["blue"]`；可多色，按字母序）。`jXoa` 是「涂色圆点」，`jXcb` 是题目预置色，均与 `K` 无关。
- 脚本 exact 单色：对每个目标格，若当前颜色 ≠ 目标（或目标 null 且当前非空）→ 选中该组格 → **仅当选中的格确有旧色时**点清色按钮（一次性清掉选中格所有 user colors）→ 若目标非空再点对应色块。清旧色 + 上色后验证 `jX63` 恰为 `[name]` 或 `[]`。清色按钮有 <300ms 双击→全盘清色陷阱，脚本维护 `lastClearClick`，两次清色至少间隔 360ms。
- 支持三种输入：
  - `K blue=r1c1,r1c2` 或 `K r1c1=blue`；
  - `K A=r1c1,r1c2`：`A..I` 作为区域色别名（A→blue…I→orange）；
  - 区域图 `K AAB.../...`：81 字符，A..I 映射到 9 色，`.`/`0`/`-` 清色，整盘 exact。
- 多色或自定义调色板不在命令范围；要清全部颜色用 `K none=...` 或逐组 map。

### B 边界（`border`）

- 站点游玩页**没有**真正的 thickBorder 用户入口（`jXsf` 仅 editor/hint 设置）。「画边界」用快速绘画 `lineCorners` 的装饰线，存 `boardState.jXu4`，默认色 `jX3.jXil = "blueHeavy"`。
- 激活：DOM click `#jX2sb .jXae` 索引 1；成功后 `jX3.jXs.jX4.jXcn.jX1i === 'jX5er'`，**不要按 Escape**（Escape 会复位回选格）。
- 状态键：角点 `x1/y1=>x2/y2`（端点按 x 再 y 排序；x/y 为 0..9 整数或半整数）。例：a1 下边 = `"0/1=>1/1"`；两格 a1|b1 的竖边 = `"1/0=>1/1"`。
- 拖拽：从 `(x1,y1)` 角到 `(x2,y2)` 角；脚本对单格边 8 步插值；拖拽过程中有预览，结束后写 `jXu4` 并重绘。
- 同色同 key 再画会删除；异色覆盖。脚本：
  - 显式 `B r1c1|r2c1 ...`：只画/覆盖当前不是蓝线的目标边，已是蓝线则跳过（幂等 add/update）；未列出的线保留。相邻校验：两格曼哈顿距离必须为 1。
  - 区域图 `B AAB.../...`：根据相邻字符不同自动算出所有内部边（MaEw = 55 条）；若当前线集与目标完全一致则 no-op；否则先点 `#jX2sb .jXae[6]`（更多）→ 点文本「清空所有线」→ 再画全部目标边（exact replace）。地图形式不画外框。
  - `B clear` / `B 清空`：清空所有线（同上菜单）。
- 画完所有边后按 Escape，恢复选择模式；验证 `jXu4` 中每个目标 key 的 colour 为 `blueHeavy`；map 形式还验证总数一致。

### 读盘状态 `readRaw()`（`R`）

```js
const b = jX3.jXs.jX4.jX4p;
values   = b.jXf.map(c => c.jX8k > 0 ? c.jX8k : 0)          // 81 位
cands    = { cell: [d...] } from c.jX4z[d]
colors   = { cell: [colourName...] } from c.jX63
lines    = Object.keys(b.jXu4)                              // 角点 key
lineColors = { key: b.jXu4[key].colour }
```

- 外圈提示不是 boardState 的一部分（是题目 `givenConstraints` 的 `cosmeticText`）；`R` 不输出提示。提示常量/核对见 `references/MaEw-rules.md`。
- `R` 输出：`D:`（有数字时 9 行；全空 `D: 0/81`）、`C:`（`r1c1=129`）、`K:`（≤18 格列分组；>18 格只给计数）、`B: n`；`--json` 给原始结构（含 `lineColors`），`--full` 强制列全部颜色分组。

## 5. 已踩过的坑（实测/源码）

1. **`multiPadLayout` 默认 false**；点「更多控制面板」只开 `expandedControlGroups`，不会让颜色/快速绘画面板出现；必须点「更多面板布局」。切换前已打开的选项菜单如果已关，需重新点 `.jX503`。
2. **面板按钮是 toggle**：F/C/K/B 都是；脚本基于状态差分，不能盲目重放。
3. **真实鼠标选格**：`element.click()` 对 SVG 选格无效；脚本统一用 CDP 鼠标事件；面板按钮才用 DOM `.click()`。
4. **快速绘画模式**：点工具后不能先按 Escape（会复位导致拖拽不画）；画完再 Escape。若从绘制态切回，Escape 后等 100ms 再选格。
5. **同格 300ms 双击**：同一格两次 mousedown <300ms 会触发“选同值/同色/同候选格”；连续操作不同格安全；脚本 `clickCell` 记录上次落点，对同格 <340ms 自动补等待；`selectCells` 在目标已选中时短路。颜色清色按钮连续双击会清全盘颜色；脚本只在选中格确有颜色时清色，且 `lastClearClick` 保证间隔 ≥360ms。
6. **初始化偶发竞态**：开始游戏弹窗/欢迎提示可能晚于文本出现；脚本循环等待 cookie→欢迎→开始按钮，直到三者消失且出数/界面就绪。
7. **清空所有单元格**会清出数、候选、颜色、圆点、符号和全部线；`X` 走这个菜单，所以也会清边界，且可撤销。`重新开始谜题` 会重置历史/计时并有确认框，脚本未用。
8. **网站不校验区域/提示**：不要拿“填完拉丁方阵/页面没报错”当规则通过；需用逻辑脚本/审计自查。
9. **已知解仅作 oracle**：规则机默认不读 API solution；逻辑推演不得以答案作前提；`MaEw-rules.md` 中的区域/提示核对是 known-solution 结论。

## 6. 静态分析里与实现不同的取舍

`analysis/ux/interaction-map.md` 的 command 建议包含 `a1:c3` 范围、`B a1:c3` 轮廓、`B -cells` 擦除、键盘流水线等；本实现为了**最小可靠**只落：
- `r1c1`/`a1` 两种格坐标；
- `F` 赋值 + 整盘 grid；`C` 逐格 exact；`K` 赋值/区域 map；`B` 显式边 + 区域 map + clear；
- 不使用键盘数字/候选（避开 `jXze` 路由与浏览器快捷键）；使用面板点击 + 真实鼠标。
- 区域 map 的 A-I 颜色别名与 `K A=...` 是给逻辑 `ui_ops` 的便利；完整 81 格颜色/边界/数字用 3 条 map/grid 命令即可。
