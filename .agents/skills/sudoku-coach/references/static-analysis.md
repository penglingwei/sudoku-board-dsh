# sudoku.coach 游玩页「交互线」静态分析（command 化）

> 范围：`/zh-cn/s/MaEw` 游玩页的填数 / 填候选 / 格子颜色 / 画边界四类操作，以及初始化、状态读取、清除/撤销/重置与 command 抽象。
> 方法：纯静态阅读 `.browser/js/jCfXtZf-*.js`（主 UI）、`jCfXtZs-*.js`（board / cell / history / solver）、`jCfXtZb-*.js`，对照 `.browser/zh-cn.json`、`.browser/puzzle-def.json`、`.browser/shots/*.png`、`.browser/puzzle.json`；**未操作浏览器**。文中 `jX…` 均为压缩后的真实符号名；行号来自格式化副本，仅用于定位。
> 标记：**[源码]** = 静态代码确认；**[实测]** = lead 已观测；**[待测]** = 需 lead 真机确认。

---

## 0. 先看：与已知观测不一致 / 需要纠偏的点

| # | 结论 | 依据 |
|---|---|---|
| 1 | **`multiPadLayout` 源码默认是 `false`**，不是 `true`；`expandedControlGroups` 默认也是 `false`。多面板布局靠菜单「切换到更多面板布局」置 `multiPadLayout=true`；「切换到更多控制面板」只置 `expandedControlGroups=true`，只影响部分面板的额外按钮（如 `#jX14q` 由 3×3 变 4×3），**不影响面板是否可见**。lead 读到 `true` 应是已切换/已持久化的状态。 | [源码] 默认值 52874–52900；`jX11m` 的 `jX1zi/jX1cy` 用 `expanded` 决定 `jX7e=3/4`；布局显隐 `jX2cj` 12097–12116 |
| 2 | **`jX3.jXs.jX4.jX4p.jXnk` 是越界格缓存，不是主盘面**。它初始为 `{}`，key 为 `"x,y"`，由 `jX1f9(x,y)`（0..8 之外）或读取既存 `"x,y"` 时懒创建；本题外围线索/求解过程中最多可覆盖 13×13 的越界坐标。几何上的 13×13 来自 `jX77 / jX1l5` 与偏移 `jX19r / jX19s`（外圈 2 列 + 2 行）。**81 格永远读 `jX4p.jXf`**，不要把 `jXnk` 当 13×13 盘面。 | [源码] solver `jX2o` 14999、`jX1f9` 15427；`jX5we` 40858–40861 |
| 3 | **键盘数字不是全局「按当前面板」路由**。默认 `numberFirstMode=false`：多面板布局下，只要 `jX3.jXs.jXze` 为空（初始/正常操作后），数字键 1–9 走「出数」；**Ctrl(⌘)+数字 才是候选**（`jX4ok` 的 `jX8f(e)` 分支）；点候选/颜色面板按钮本身不会改键盘路由（只有单面板布局才看 `jX9s.jX151`；`c/v/y/z` 键会设 `jXze` 改路由）。lead 观察的「切候选模式后按 2 出小候选」应是在单面板布局或按过 `c` 的情况下成立，**多面板 + 点击候选面板后按数字会变成出数**。 | [源码] `jX3ks` 26292–26401，`jX65j` 26249–26290，`jX11m` 6514–6593 |
| 4 | **`thickBorder`（`jXsf`）在游玩页没有用户入口**。它不在游玩控制栏（`jXe7` / `jX3bp` 面板表）里，只在编辑模式 `jX206` 的 `jX5bz`「加粗边框」面板、以及提示/回放副本里被设置。游玩页的「边界」只能用快速绘画的角落线（`jXu4`，装饰性），不是 `jXsf`。 | [源码] `jX5bz` 7516、`jX5c1` 7555、`jX206.jX3d` 9674、`jXe7.jX3d` 9921；`jXsf` 仅见 `jX3vh()`（solver 17881） |
| 5 | **quickDraw 工具是「一次性/易被复位」的**：点工具按钮会 `jX1ig` 注册 `window` 的一次性 `click`（trusted）+ `Escape` 监听；拖拽的 `mousedown` 调了 `preventDefault()`，所以拖拽后不会产生 click、模式保持；下一次**落在棋盘外的 trusted click** 或 **Escape** 会 `jX1zl` 复位到 `jX176`（落在棋盘 `jX1z` 内的 click 不会复位；脚本的合成 `.click()` 因 `isTrusted=false` 也不会复位）。因此 B 命令画完必须按 Escape 才能回到选格；B 的拖拽要**一次 mousemove 直达终点**（不要 steps 插值），否则状态 key 会被拆成多段。 | [源码] `jX42w` 11020–11092、`jX1ig` 41671–41763、`jX5zl/jX4iz/jX5zm` 44956–44997、`jX5z4/jX5z8` 44317+ |
| 6 | **F/C/K/B 在 UI 层全部是 toggle**：同值/同色/同候选再操作一次会删除；画同色同线段会删除。所以命令脚本不能直接重放，必须「先读状态 → 只对需要变化的格子/边做动作」；命令语义应为幂等的 set/clear。 | [源码] `jX3a3` 28888–28937（颜色）、`jXgm` 28631–28691（出数/候选）、`jX42w` 11035–11075（线） |
| 7 | **`$b2` 双击计时是 300ms、按 key 记录**：同一格连续 mousedown 间隔 <300ms 会触发 `doubleClickMode=0`（选同色/同候选/同数格）；`#jX1cz` 清色按钮（key `"jX1ij-11"`）300ms 内点两次会「选中全盘→清空所有格子颜色」。不同格连续点击安全（`jX4j5` 会校验是否同一格）。命令层需对同格重击、清色按钮加 ≥330ms 间隔。 | [源码] `$b2` 49726–49744；`jX4ir` 44123–44240；`jX1ij` 7201–7208 |
| 8 | lead 实测的拖拽坐标可被源码公式精确解释：1440×1200 截图中网格原点约 `(370,265)`、格宽≈43.67px；`(370.35,309.05)→(414.05,309.05)` 映射到网格角点 `(0,1)→(1,1)`，即 a1 的下边，状态 key 应为 `"0/1=>1/1"`，colour=`blueHeavy`；最终线宽 `jX2m(10)`≈4.4px（预览 20）。 | [源码] `jX2yc` 40209–40273、`jX23s`；[实测] qd_after.png 像素测量（线 bbox 372–415 × 307–310） |

---

## 1. 初始化最小步骤

### 1.1 幂等流程（建议实现为 `I`，可重复执行）

按顺序处理阻塞层，直到全部消失：

1. **等应用就绪**：`window.jX3?.jXs?.jX4?.jX4p` 存在，且有 `.jX3r5` / `.jX2lr`（棋盘 SVG）。
2. **Cookie 弹窗** `#jX2ks`：若 `getComputedStyle($('#jX2ks')).display !== 'none'` → 点 `#jX2ks input[type=button]`（value="保存"；对应 `jX518`，写 consent 并 `display:none`）。[实测] 选择器；[待测] JS `.click()` 触发 inline 绑定是否生效（失败则退回真实鼠标点击/直接 `jX518()`）。
3. **欢迎提示** `.jX658`（内含 `.jX4nw` 与按钮「好的！」）：`jX4nv` 在整个 `.jX658` 上监听 click，点 `.jX4nw .jX2v`（或 `.jX658` 任意非 `.jX4nw` 区域）即移除。必须清掉，因为它是全屏 fixed 遮罩，会吃掉第一次棋盘点击。[源码] 54121–54134；[实测] game.png。
4. **题目介绍弹窗** `.jXnr`：找 `.jXnr .jX2v` 中 `textContent.includes('开始游戏')` 的按钮点击（菜单/按钮可能带图标字形，用 includes 更稳）（`jX2a` / `jX11b` 结构；`Start puzzle`→开始游戏）。点击后等 `.jXnr` 消失。若页面已有进度、无此弹窗则跳过。[实测] initial.png；[待测] 二次进入是否仍弹。
5. **强制多面板布局**（核心）：
   - 若 `!jX3.jXq.multiPadLayout`：点 `#jX1b9 .jX503`（菜单）→ 在 `.jX6vk a` 里找文本「切换到更多面板布局」点击。等 `jX3.jXq.multiPadLayout === true`。
   - 菜单项文案（zh-cn）：`切换到更多面板布局`（multiPad）、`切换到更多控制面板`（expandedControlGroups，**不需要点**）、`自定义控制`（Customize Controls，multiPad true 才出现）、`重新开始谜题`、`清空所有单元格`。
   - 兜底（仅当面板仍不可见）：默认 `customization-play--*` 全为 `true`，正常不用动；若 `#jX2sb/#jX1cz` 隐藏，可用菜单「自定义控制」开启对应项，或内部兜底：`jX3.jXq['customization-play--quickDraw']=true; jX3.jXq['customization-play--color']=true; jX3.jXq['customization-play--solution']=true; jX3.jXq['customization-play--cellCandidates']=true; jX2ch(); jX3h();`（非 UI，仅兜底）。[源码] 9977–9966、10108–10116、12097–12116、默认值 52949–52968。
6. **就绪判定**：
   ```js
   const b=jX3.jXs.jX4, r=b.jXs5.getBoundingClientRect();
   const ready = !!(jX3.jXs.jX4.jX4p && jX3.jXq.multiPadLayout && b.jXkh>0 && r.width>0
     && document.querySelector('#jX2sb').getBoundingClientRect().width>0
     && document.querySelector('#jX1cz').getBoundingClientRect().width>0
     && !document.querySelector('.jXnr') && !document.querySelector('.jX658')
     && getComputedStyle(document.querySelector('#jX2ks')).display==='none');
   ```
   切换布局后 `jX3h()` 会重排，等 1–2 帧 / 100ms 再取坐标；`jX8c`、`jXkh`、`.jX3r5` rect 在布局稳定后读取。

### 1.2 布局与 quickDraw 可见性

- 游玩控制栏是 `jXe7`（`jX3.jXs.jX8i==='jX4n'` 时由 `jX4hn` 返回）；单面板/多面板由 `jX3.jXq.multiPadLayout` 决定，`jX9s.jX120()` = `!multiPadLayout && play`。
- 多面板下每个面板显隐 = `multiPadLayout && jX3.jXq['customization-play--'+key]`（默认全 true；`focusCells` 默认 false）。相关 id：`#jX14q` solution、`#jX11o` cellCandidatesMatrix、`#jX1cz` color、`#jX2sb` quickDraw、`#jX1ze` highlight、`#jX2bt` colourDots、`#jX1d1` candidateColours、`#jX1ik` drawLinks、`#jX3a0` helpers。
- **不要动 `expandedControlGroups`**（默认 false）：`#jX14q`/`#jX11o` 保持 3×3，`nth-of-type(1..9)` 就是数字 1..9；`#jX1cz` 永远 4 行×3 列（9 色 + 空位 + 调色板 + 清色）；`#jX2sb` 永远 3×3。
- **坐标稳定**：单面板→多面板、`扩大盘面`、`expandedControlGroups`、窗口 resize 都可能改变盘面位置/尺寸；init 切完布局后再取坐标，每条命令执行时重新读 `jX8c/jXkh/rect`，不要缓存。盘面必须在视口内（否则 `Input.dispatchMouseEvent` 坐标无效）。

### 1.3 盘面坐标公式（关键）

源码自身的映射（`jX2yd` / `jX2yc` / `jX3i8`）：

```js
const b = jX3.jXs.jX4;
const R = b.jXs5.getBoundingClientRect();   // div.jX3r5（坐标基准；不是 canvas）
// 网格坐标 gx,gy：0..9（格线/角点）；格中心 = (col+0.5, row+0.5)
const client = (gx, gy) => ({
  x: R.left + b.jX8c.x + gx * b.jXkh,
  y: R.top  + b.jX8c.y + gy * b.jXkh
});
// 格：a1=col0,row0；a1 中心 = client(0.5, 0.5)；i9 中心 = client(8.5, 8.5)
// 角点 (0,0)=client(0,0)；角点 (9,9)=client(9,9)
```

- `b.jXkh` = 单格边长（CSS px，随布局变化）；`b.jX8c` = 9×9 网格矩形（相对 `.jX3r5` 左上角，已含外围线索偏移）；`b.jX77/b.jX1l5` = 13×13 总格数，`b.jX19r/b.jX19s` = 左/上外围偏移。
- 选格：任何落在格内的点都行，**用格中心**最稳；`jX3ia(e)` 按 `floor((local-1)/jXkh)` 取格，中心必中。
- 画线吸附：`lineCorners` = `round((local - jX8c)/jXkh)` → 0..9 整数角点；`lineCenters` = 半整数中心。坐标离目标角点 <半格即可吸附，但请直接发到精确角点。
- [实测] 1440×1200 下网格原点约 (370,265)、`jXkh≈43.67`；lead 的拖拽点映射 (0,1)→(1,1) 与公式一致。

---

## 2. 四类操作的最小交互流程

### 2.0 前置：选格 / 多选（所有操作的第一步）

- 选格发生在 **SVG 的 `mousedown`**（`jX4ir`），不是 `click`；所以必须发真实指针事件（CDP `Input.dispatchMouseEvent` 的 `mousePressed`+`mouseReleased`，或 Playwright `mouse.click`），**`element.click()` 对选格无效**。
- 无修饰键点击：先 `jXe5()` 清空旧选择，再选中该格。
- **Shift+点击**（`e.shiftKey` 或 CDP `modifiers:8`）：不清空，追加/切换选中（已选则取消）。用 Shift 而不是 Ctrl/⌘ 最稳（Mac 上 Ctrl+点击可能触发右键菜单；源码 `jX8f` 在 Mac 也接受 metaKey，但 Shift 通用）。
- 拖动扫过多格也会连续加选，但路径不是矩形；批量请用 Shift+点击。
- 工具栏 `.jX6vy`「Toggle Multi-Cell-Selection」是粘性多选开关（`jX2n.jX2ci`）；效果等价于一直按 Shift，但多一次开关点击，**不推荐**。还有 `#jX1b9` 里的 Select All（`.jXee` 无独立类，用图标/标题定位）。
- 选择状态：`b.jX2n.jXji`（key 为 13×13 内部索引！不是 0..80 格号），`b.jX2n.jX1kx` 当前格，`b.jX2n.jXyv()` 是否有选格。用 `b.jX2gg(k)` 换算成 `{x,y}`（0..8 为格；越界为外围线索格）。**选中状态在 F/C/K 后保持**；按 Escape 或普通点击新格才清空。
- 推荐 `ensureSelection(cells)`：
  ```js
  const sel = () => new Set(Object.keys(b.jX2n.jXji).map(k => {
    const p = b.jX2gg(+k); return (p.x>=0&&p.x<9&&p.y>=0&&p.y<9) ? p.y*9+p.x : -1;
  }).filter(i => i>=0));
  // 若 sel() 已等于目标集合 → 直接返回（省事件，且避免同格双击计时）
  // 否则：按行序/列出的第一个目标普通点击（清旧选），其余 Shift+点击
  ```
  注意：若目标集合与当前选择不同，先普通点击第一个目标会清旧选；如果当前选择里恰有目标外的格，也会被清掉。
- **同格 300ms 双击保护**：连续两次 mousedown 落在同一格且间隔 <300ms，会触发 `doubleClickMode=0` 的“选同值/同色/同候选格”。实现里记录 `lastDown={cell,t}`；若本次要点的格与 `lastDown.cell` 相同且 `<330ms`，先 sleep 补齐。**不同格快速连点安全**。
- 点击前确保 `b.jXcn.jX1i === 'jX176'`（正常选择处理器）。若为 `jX5er`（quickDraw）或 `jX3zp`（number-first 点格落子；默认配置不会进入），先 `Escape` 复位；Escape 也会清选择，所以放在选格之前。

### 2.1 填数（F）

主路径（多面板默认，`jXze==''`）：**选格 → 按数字键 1–9**（`jX3ks` → `jXgm(d,'jXjq','jXqu')`）。备选：选格 → 点 `#jX14q .jXae:nth-of-type(d)`（直接 `jXgm(d,'jXjq','jX1zf')`）；两条路径都走真实 UI，且对 `jXze` 是否被改不敏感的是**面板点击**。

源码行为（必须知道的细节）：
- 目标格有 given（`jXjk!=-1`）时跳过（不可覆盖）；有给定不同值时 `F` 无法写入，需报错。[源码] `jXgm` 28663–28668。
- **若选中的格全都已经是 d（用户数）**，`jXd9=true` → 会变成**删除**；只要至少一格不同则是覆盖写。所以命令层只对“需要变化”的格执行点击/按键；已经等于 d 的格排除，否则重复 F 会擦掉。
- 覆盖已有用户数：允许（`preventOverridingOfSolutions` 默认 false）；写入选格后不自动清候选（候选仍在 `jX4z`，只是被出数遮住）。
- 多格同值：Shift 选所有需要变化的格 → 按一次 d（或点一次面板按钮）。
- 多格不同值：按 digit 分组；每组选“需要变化且给定不冲突”的格 → 按 d。单格逐次点击也可以；连续整行/整列可用键盘流水线（见 2.6）。
- 清出数 `F ...=-`：选“有用户数（`jX8k!=-1`）且无 `jXf4` 快符号、无预览 `jXx7`”的格 → `Delete`（多面板下 Delete 优先级最高命中 `jX8k`，清掉它；候选/颜色保留）。有快符号/预览时先跳过或另行清，避免误删。

### 2.2 候选（C）

主路径：**选格 → Ctrl+数字 1–9**（`jX3ks` 的 `jX4ok` → `jXgm(d,'jXys','jXqu')`）。源码上 Ctrl/Cmd+数字是独立于面板的候选键；**注意：在真实 Chrome 里 Ctrl+1..9 可能被浏览器当切标签快捷键，headless/CDP 下通常没问题，需 lead 实测**（[待测]）。若不可用，备选：选格 → 点 `#jX11o .jXae:nth-of-type(d)`（与 `jX11o` 同面板；`useCellBoxNotation=false` 默认）。

行为：
- 候选只在格**没有出数/给定/预览**时生效（`jXc5()` 为假）；有出数的格 C 被忽略（隐藏候选也不动）。要编辑候选先清出数。
- 选中的格**全都有 d** → 再次输入会删除 d；**全都没有 d** → 添加；**混合** → 默认 `numberInsertionDeletion=0` 只添加、不删除（所以不要指望混合集合能去掉 d）。命令层按“当前有/无 d”分组：要添加就只选没有 d 的格；要删除就只选有 d 的格。
- 同格多候选：`C a1=24` → 选 a1，对 2、4 各执行一次（添加或删除取决于状态；命令层做 exact-set：`rem=cur-desired` 逐个删，`add=desired-cur` 逐个加；每次重新选对应分组的格）。
- 清候选 `C ...=-`：目标 = 没有出数/快符号的格；选中有 cellCandidates 的格 → `Delete`（多面板下优先级：快符号 > 出数 > 预览 > 给定 > **cellCandidates** > boxCandidates，所以一次 Delete 只清 cellCandidates，颜色/其他保留）。

### 2.3 格子颜色（K）

主路径（颜色没有数字快捷键；Alt+数字是「高亮」不是颜色；实现按 exact-set）：
1. 选出所有 `colours(c) !== [target]` 的目标格（`target=None` 即清色）；
2. 若其中任一格有颜色（或有多色需替换）：点 `#jX1cz .jXae:nth-of-type(12)`（清色按钮，`jX2ri(false)`，只清选中格的 cell colours，不动候选/出数）；
3. `target` 非空时：点 `#jX1cz .jXae:nth-of-type(idx)`（idx 1..9 对应颜色）→ 选中的格全变为目标单色；
4. 清色 `K ...=-`：只做第 1、2 步；已无色的格无需清色。

颜色顺序（**格子颜色面板用默认 Cell Colours 调色板 `jX3.jX3c9`**：`jX1ij` 调 `jXtv(false)`；源码 52983、jX1ij 7200；状态名**不带 Heavy**；第 10 个按钮（空位，按钮 index 9）对应 white）：
| idx | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | (10) |
|---|---|---|---|---|---|---|---|---|---|---|
| 名称 | blue | purple | magenta | green | grey | red | lime | yellow | orange | white |
| 状态值 | `blue` | `purple` | `magenta` | `green` | `grey` | `red` | `lime` | `yellow` | `orange` | `white` |

- 状态存 `cell.jX63 = ["green"]`（可多色，按字母排序）；`jX3a3` 是 toggle：选中的格全都有该色→删；否则全加。因此命令层用 exact-set：目标 = 单色或空；先 `colours()!=[target]` 筛出需要变的格，选它们，需要时清色一次，再点目标色。
- 清色按钮的 `$b2` 双击陷阱见 §0-7：同一清色按钮两次点击 <300ms 会清空**全盘**颜色。连续 K 赋值时记录 `lastClearClick`，不足 330ms 先等；或者 K `=-` 也走单次清色按钮（一次命令最多一次）。
- `K` 与出数/候选互不影响（有出数的格也能染色）。

### 2.4 边界（B）— 快速绘画「在角落之间画线」

游玩页没有真正的 thickBorder UI（§0-4）；边界用 quickDraw → 线角模式，存 `boardState.jXu4`，渲染为 `.jX732 line`，默认色 `jX3.jXil='blueHeavy'`，线宽 `jX2m(10)`。

**激活**：[源码]
- 点 `#jX2sb .jXae:nth-of-type(2)`（上中，「在角落之间画线」）→ `jX42w('jX6w7', true)`：
  - `jX1ig('jX7vm', true, [quickDraw pad], 按钮)`：设 `jX3.jXs.jXze='jX7vm'`，注册 window 一次性 click/Escape 复位；
  - `jX2n.jXe5()`：**清空选择**；
  - `jXcn.jX3d('jX5er', ..., {jXk7:1, jXq7:false, jXq8:true, jXw6:false, jX1qp:false})`（角点吸附）。
- 画线：在起点角 `mousedown` → **一次 `mousemove` 到终点角** → 在终点 `mouseup`。
  - mousedown 先记起点；mousemove 到达终点记第二个点（`jX2yc` 按 `round((local-jX8c)/jXkh)` 吸附）；mouseup 用「最后记录的坐标」收尾、写 `jXu4`。**若没有 mousemove，终点还是起点，不会画线**；若分多步移动，中途每步都会吸附成点 → 状态被拆成多段 key。长直线请单步直达。
  - 拖拽中预览线会以 20 宽渲染；结束后由 `jX8s` 落历史并重绘为 10 宽。
- 状态 key：`"x1/y1=>x2/y2"`，端点按 x 再 y 排序（`jX20g`），值 `{colour:'blueHeavy'}`；如 a1 下边 = `"0/1=>1/1"`，整条顶边 = `"0/0=>9/0"`。同一 key 再画一次且当前颜色相同 → **删除**；否则覆盖成当前色。
- **结束必须按 Escape**：`jX1zl()` 复位 `jXze=''`、移除 `.jXed`、`jX1iu('jX176')` 恢复选格；同时全局 Escape 会清选择和 highlight。Escape 后盘面仍保留已画线。
- 擦除：
  - 单条/一组：在角线模式下，对**已存在且颜色==当前 `jX3.jXil`** 的 run 再拖一次（toggle 删）。若颜色不同，先改当前绘画色（`#jX2sb .jXae:nth-of-type(8)` 打开调色板，点 `.jX7vj .jXae:nth-of-type(idx+1)`，颜色映射同 K 表），或走全清。
  - 全部线：点 `#jX2sb .jXae:nth-of-type(7)`（更多）→ 弹层 `.jX7vi` 里点文本「清空所有线」的 `a`；对应 `jXu4={}`（仅清线，不动符号）。[源码] 10775–10797。
  - 撤销：Ctrl+Z / `.jX1im` 等，见 §4。

**B 命令的边界几何**（建议实现，[待测]）：
- 单元格 4 条边用角点坐标：格 (col=i, row=j)（a1: i=0,j=0）：上 `(i,j)-(i+1,j)`，下 `(i,j+1)-(i+1,j+1)`，左 `(i,j)-(i,j+1)`，右 `(i+1,j)-(i+1,j+1)`。
- `B <cells>`（无 side 后缀）= 这些格的**外轮廓**：每格 4 边，若相邻格也在集合中则去掉公共边；再按 y 合并水平连续段、按 x 合并垂直连续段成 runs（如 3×3 方块 = 4 条 long run → 4 次拖拽，状态 4 个 key）。
- `B <cells>:<sides>`（sides ∈ `tblr`，可多字母）= 对集合内每格取指定边，再合并连续段（`B a1:c1:t` = 第一行上边一条长线；`B a1:a3:l` = 第一列左边一条长线；`B a1:t` = a1 上边）。
- 擦除 `B -<cells>[:<sides>]` 按同一规则重算 runs，对已存在的 key 拖拽 toggle；`B -` = 清空所有线（菜单）。
- 同一命令内多次拖拽期间模式保持；全部拖完再 Escape。若某个 run 已存在（添加时）或不存在（擦除时）跳过。若擦除时颜色不是当前绘画色：优先用调色板切色再擦；否则提示并用 `B -` 全清后重画剩余（罕见）。

### 2.5 最省 token / 动作的批量路线

- **同值批量（最划算）**：Shift 选 K 个格 + 一次数字/按钮 = K+1 次盘面动作 + 1 次值动作；K 次逐格 click+key 要 2K 次。K 大时优势明显（如 9 格同色/同候选/同数）。
- **连续整行/整列**：点首格后，用键盘 `Shift+方向键` 扩选（`jX1l1` 的 `jXzh=true` 不清旧选），再按一次值；或整行逐格 `数字 → 右方向键`（右方向键会移到下一格并清旧选，`jX1l1` 自动换行到下一行首）。整列用下方向键。仅对「行序/列序连续」的区间成立；矩形任意范围仍用 Shift+点击。
- **多值批量**：一条命令内多个赋值（`C a1=12 b1=34 c1=-`），实现里按 digit 分组，选择集合相同的连续操作复用当前选择（`ensureSelection` 已相等就不点盘面）。
- **整盘/整行填数**：`F a1:i9=<81位>` 或 `F a1:i1=<9位>`；实现可对「行/全盘行序」走键盘流水线（click a1 → 逐格数字+Right），比 81 次坐标点击稳。**但仅当多面板布局且 `jXze` 已归零**（否则数字键会变成候选/颜色）。
- 多格同值/同色时，选中集合在动作后**保持**；下一条命令若操作同一批格，`ensureSelection` 直接跳过点击。
- 快捷键/面板点击优先级：能键盘（F 数字、C Ctrl+数字）就不点面板；K 只能点色块；B 必须拖拽。若 Ctrl+数字被浏览器吞，C 退回 `#jX11o .jXae:nth-of-type(d)`。

### 2.6 键盘速查（`jX3ks` / `jX65j` / `jX4ob` / 全局 keydown）

| 键 | 行为（默认 `numberFirstMode=false`、`multiPadLayout=true`、`jXfp=false`） | 源码 |
|---|---|---|
| 1–9 / 小键盘 | 默认（`jXze=''` 或 `jX1q5`）→ 出数；`jXze='jX2bq'` → 候选；`jXze='jX3kt'` → 颜色；单面板时按 `jX9s.jX151` 面板 | 26292–26401 |
| Ctrl(⌘)+1–9 | 候选到选中格（模式无关；`jX8f` 分支） | 26311, 26341–26344 |
| Alt+1–9 | 高亮数字（点 `#jX1ze` 对应按钮）；Alt+0 命中 `nth-of-type(10)`（`#jX1ze` 第 10 个按钮，非清除） | 26317–26322 |
| Shift+1–9 | 无操作（除非 `useCellBoxNotation`，走宫候选） | 26310 |
| Delete / Backspace | 多面板：按优先级清一格（见 §4）；单面板：优先清当前面板 | 26200–26248 |
| Ctrl+Delete | 清 cellCandidates | `jX11n` 28390–28462 |
| Shift+Delete | 清 boxCandidates | 同上 |
| Escape | 清选择 + highlight；退出 quickDraw/links/candidateColour 模式（有 `jX1ig` 时）；关闭顶层弹窗 | 25971–25974, 41705–41738 |
| 方向键 / WASD（非 letters） | 移动选择；Shift+方向 = 扩选；`jX1l1` | 26188–26191, 37986–38050 |
| Ctrl+Z | 撤销：点 `.jX14s` | 25947–25953 |
| Ctrl+Y / Ctrl+Shift+Z | 重做：点 `.jX1im` | 25954–25959 |
| Ctrl+A | 全选格（`jX2n.jX1cw()`） | 25961–25970 |
| Ctrl+C / Ctrl+V / Ctrl+X | 复制棋局（`jX3j0`）/ 粘贴（`jX2z1`，读剪贴板，未验证）/ 复制 81 位（`jX18b`） | 25975–25988 |
| y / z | 激活出数键盘模式（`jXze='jX1q5'`；`jX11m(...,jX3ze=true)`） | 26260–26265 |
| c | 激活候选键盘模式（`jXze='jX2bq'`；`useCellBoxNotation` 时 `'jX18i'`） | 26278–26283 |
| v | 激活颜色键盘模式（`jXze='jX3kt'`） | 26284–26289 |
| x | 仅 `useCellBoxNotation=true`：宫候选键盘模式 | 26266–26271 |
| Space | 循环激活 pad：设 `jXze` 为下一个 pad（solution/candidates/color）并高亮对应按钮；默认 `numberFirstMode=false` 时**不**进入点格落子（`jX3zp` 只在 number-first 时 arm）；点棋盘外/按 Escape 复位 | 26116–26173, 6514–6593 |
| Ctrl+Enter / Shift+Enter | boxCandidates→cellCandidates / 反向（`jX3a7/jX3a8`） | 26014–26019 |
| n / p | `n`=自动填唯一候选裸单（会改盘面）；`p`=暂停/计时相关——脚本勿按 | 26102–26109 |
| Enter 单独 | 无全局动作（仅弹窗/焦点按钮） | — |

> 重要：输入框/文本域聚焦时全局 keydown 直接 return；`input[type=button]` 在无 Alt 时也会 return（`document.activeElement instanceof HTMLInputElement && (type==='text' || !e.altKey)`）。初始化后/发键前把 `document.activeElement.blur()`。`jX8f(e)=e.ctrlKey || (Meta 且 Mac)`（54294）；CDP 用 `modifiers: 2`(Ctrl) 即可跨平台，别用 Cmd+数字（Chrome 切标签）。

---

## 3. 状态读取 / 验证

### 3.1 字段表

**BoardState** `bs = jX3.jXs.jX4.jX4p`（当前态；历史栈 `jX3.jXs.jX4.jXg`，`jXg.jX2t()` 同当前态；`jXg.jX9y` 当前索引，`jX4hc()/jX4hd()` 可撤销/可重做）：

| 字段 | 含义 |
|---|---|
| `jXf` | 81 个 cell，row-major（index=y*9+x；a1=0…i9=80） |
| `jXnk` | 越界格稀疏缓存 `{ "x,y": cell }`（不是 13×13 网格；见 §0-2） |
| `jXu4` | 快速绘画线段：`{"x1/y1=>x2/y2": {colour:"blueHeavy"}}`，端点按 x 再 y 排序；x/y 为角点 0..9 或中心 0.5..8.5 |
| `jX11x` | 边中点符号：`{"x/y": {shape:"cross", colour}}`（smart 模式点边中点产生） |
| `jX4u` | 区域编号（81 个，默认标准 3×3 宫；变体题可不同） |
| `jX2c` / `jXuj` | 给定约束 / 附加约束集合，各自 `.jX5u` 为约束层数组；**外圈提示**是 `jX1h==='jX30k'`（Cosmetic Text）层里的 `jX1r` segments |
| `jXzn` / `jXd3` | 给定 / 用户装饰层（`jXli`，`.jXie`），与约束层不同 |
| `jXx` | 题目元信息（答案数量、错误状态等） |

**Cell** `c = bs.jXf[i]`：

| 字段 | 含义 | 备注 |
|---|---|---|
| `jXjk` | 提示数/预填数（given）1..9 或 -1；字母在 `jXjd` | 玩家不可覆盖 |
| `jX8k` | **玩家填入的出数** 1..9 或 -1；字母在 `jX29` | `F` 写入这里；`jXru()` 取它 |
| `jXx7` | 预览数/预览字母 `jXsy` | 正常游玩不产生；hint 预览 |
| `jX4z` | 单元格候选 `bool[10]`（1..9 有效） | `C` 写入这里 |
| `jXid` | 宫候选 `bool[10]`（`useCellBoxNotation` 时用） | 本题不显示 |
| `jX63` | **格子颜色** 数组，如 `["green"]`（非 heavy 名，可多色，按字母序） | `K` 读写；`jX4rt(false)` 判断非空；与线的 `blueHeavy` 命名不同 |
| `jXcb` | 预定义颜色（given） | 玩家不可改 |
| `jX9i` / `jXss` | 候选数颜色 `string[10]` / 候选数边框 `bool[10]` | 高级功能，本题用不到 |
| `jXoa` | 涂色圆点 `bool[9]`（「涂色圆点」面板） | 与 `jX63` 不同 |
| `jXf4` | quickSymbol `{shape:'circle'|'cross'|'square', colour}` | smart 模式点格中心 / 符号按钮 |
| `jXsf` | **thickBorder** 布尔（真粗边） | 游玩页无用户入口；hint/编辑模式设置 |
| `jXuk` | focused 布尔 | 提示聚焦 |
| `jXwz` | region 数字（变体「区域数字」面板），默认 -1 | 本题不用 |

**History / Input / UI**：

| 对象 | 字段 |
|---|---|
| `b = jX3.jXs.jX4`（board，`jX3v`） | `jX4p` 当前 state；`jXg` history（`jX2t/jX1q9/jX2bw/jX8s/jXdh`）；`jX2n` 输入选择（`jXji` 选中 map、`jX1kx` 当前内部格、`jXyv()` 有选中、`jX2ci` 粘性多选、`jX1cw()` 全选、`jXe5()` 清选）；`jXcn` 指针处理器（`jX1i` 当前 handler 名）；`jX6k` 是 svg；`jXs5` 是 `.jX3r5` div；`jXkh/jX8c/jX77/jX1l5/jX19r/jX19s` 几何 |
| 指针 handler `b.jXcn.jX1i` | `'jX176'` 正常选格；`'jX5er'` quickDraw；`'jX3zp'` number-first 点格落子；`'jX6v3'` 画链/箭头；其余为约束编辑/分析模式 |
| `jX3.jXs`（play controller，`jXpw`） | `jX8i` 应用模式（本题 `'jX4n'`）；`jXze` 键盘激活 pad（`''` / `'jX1q5'` 出数 / `'jX2bq'` 候选矩阵 / `'jX3kt'` 颜色 / `'jX7vn'` 等 quickDraw 工具）；`jXfp` 字母模式（123/ABC，默认 false）；`jX8i`/`jX4d` |
| `jX9s`（单面板 pad 切换器） | `jX151` 当前单面板 pad（`'solution'`/`'cellCandidatesMatrix'`/`'cellColours'`…）；`jX120()` 是否单面板模式；`jX434()` 当前 pad |
| `jX3.jXq` 设置 | `multiPadLayout`(false)、`expandedControlGroups`(false)、`numberFirstMode`(false)、`useCellBoxNotation`(false)、`singlePadDeleteKeyPrefersCurrentPad`(true)、`numberInsertionDeletion`(0)、`flipNumPads`(false)、`doubleClickMode`(0)、`customization-play--*`、`controlPadSwitcher`、`activePaletteCandidates`(-2)、`palettes` |
| 其他 | `jX3.jXil` 当前绘画色（默认 `'blueHeavy'`）；`jX3.jX17` 题目对象；`jX3.jX1ce/jXrx` 视口宽高；`jX3.jXyx` 是否横向布局。判定游玩页以 `jX3.jXs.jX8i === 'jX4n'` 为准（`jX3.jX1j` 是路由 token，源码中多处与 `jX4n` 比较，但不要拿它当唯一判据） |

### 3.2 只读 JS 片段（可直接在页面上下文执行）

**(a) 81 格 + 候选 + 颜色 + 线 + 当前模式（建议作为 `R` 的内核）**

```js
(() => {
  const b = jX3.jXs.jX4, bs = b.jX4p, f = bs.jXf, N = 'abcdefghi';
  const rc = i => N[i % 9] + ((i / 9 | 0) + 1);
  const out = { sel: Object.keys(b.jX2n.jXji).map(k => {
      const p = b.jX2gg(+k); return (p.x >= 0 && p.x < 9 && p.y >= 0 && p.y < 9) ? N[p.x] + (p.y + 1) : null;
    }).filter(Boolean).join(' ') };
  const g = [], s = [], pv = [], cand = [], col = [], sym = [], thick = [];
  for (let i = 0; i < 81; i++) {
    const c = f[i], k = rc(i);
    g.push(c.jXjk === -1 ? '0' : c.jXjk);
    s.push(c.jX8k === -1 ? '0' : c.jX8k);
    if (c.jXx7 !== -1) pv.push(k + '=' + c.jXx7);
    let cs = ''; for (let d = 1; d <= 9; d++) if (c.jX4z[d]) cs += d;
    if (cs) cand.push(k + '=' + cs);
    if (c.jX63.length) col.push(k + '=' + c.jX63.join('+'));
    if (c.jXf4) sym.push(k + '=' + c.jXf4.shape + '/' + c.jXf4.colour);
    if (c.jXsf) thick.push(k);
  }
  out.g = g.join(''); out.s = s.join('');          // 81 位，0=空；本题 g 应为全 0
  if (cand.length) out.cand = cand.join(' ');
  if (col.length) out.col = col.join(' ');
  if (pv.length) out.pv = pv.join(' ');
  if (sym.length) out.sym = sym.join(' ');
  if (thick.length) out.thick = thick.join(' ');
  const ln = Object.keys(bs.jXu4); if (ln.length) out.lines = ln.join(' ');
  const ex = Object.keys(bs.jX11x); if (ex.length) out.edgeX = ex.join(' ');
  out.layout = jX3.jXq.multiPadLayout ? 'multi' : 'single';
  out.handler = b.jXcn.jX1i;
  out.kbPad = jX3.jXs.jXze || '-';
  out.singlePad = (typeof jX9s !== 'undefined' ? jX9s.jX151 : '?');
  out.drawColour = jX3.jXil;
  out.nf = jX3.jXq.numberFirstMode;
  return out;
})()
```

**(b) 外圈提示**（`givenConstraints` 里的 Cosmetic Text；本题应有 40 段；[待测] 实际数量/坐标）

```js
(() => {
  const bs = jX3.jXs.jX4.jX4p, out = [];
  for (const layer of [...(bs.jX2c?.jX5u || []), ...(bs.jXuj?.jX5u || [])]) {
    if (layer.jX1h !== 'jX30k') continue;
    for (const seg of (layer.jX1r || [])) {
      const cells = (seg.cells || []).map(p => Array.isArray(p) ? p : [p.x, p.y]);
      out.push((seg.parameters?.text ?? '') + '@' + cells.map(p => p.join(',')).join('+'));
    }
  }
  return out; // ["20@0.5,-0.5", "19@1.5,-0.5", ..., "28@5.5,-1.5", ...]
})()
```
坐标语义：格单位（格中心 0.5,0.5）；`y=-0.5` 顶部第一行、`y=-1.5` 第二行；`x=-0.5` 左侧第一列、`x=-1.5` 第二列；`y=9.5` 底部；`x=9.5` 右侧。`.browser/puzzle-def.json` 的 `givenConstraints[0].segments` 就是这 40 段（静态对照）。

**(c) 选择/模式检查**：`b.jX2n.jXyv()`；`b.jX2gg(+key)`；`jX3.jXs.jXze`；`b.jXcn.jX1i`；`jX3.jXq.multiPadLayout`。

### 3.3 DOM/SVG 校验点（二次确认渲染层）

> DOM 层没有稳定的逐格数据映射：数字/候选按图层分 `<g class="jX7z*">` 批量渲染，颜色是 `<rect>` 叠层，外围线索文本和格内文本混在同一 SVG；所以 **81 格/候选/颜色/线一律以 `jX4p` 状态为准**，DOM 只用于「是否可见/是否渲染」的 sanity check。

| 内容 | 选择器 | 说明 |
|---|---|---|
| 棋盘 SVG / 坐标基准 | `.jX2lr` / `.jX3r5` | 坐标以 `.jX3r5` 的 `getBoundingClientRect()` 为基准（不是 svg rect，二者通常重合） |
| 快速绘画线 | `.jX2lr .jX732 line` | 数量应 = `Object.keys(bs.jXu4).length`；属性 x1/y1/x2/y2 为 SVG 坐标（= 基准 + `jX8c + grid*jXkh`） |
| 格内符号 / 边中点 X | `.jX2lr .jX733`（`jX23n`，格内 circle/cross/square）；`.jX2lr .jX6kx`（`jX3hr`，`jX11x` 的边中点 X） | 仅 sanity check |
| 出数 / 给定 / 预览 / 候选文本 | `.jX7zr text`（用户出数）、`.jX7zq text`（给定）、`.jX7zp text`（预览）、`.jX7zs text`（候选） | 仅作 sanity check；以状态为准 |
| 面板 | `#jX14q` `#jX11o` `#jX1cz` `#jX2sb` | `getBoundingClientRect().width>0` 判可见 |
| 弹窗/遮罩/菜单 | `.jXnr`（jX2a 弹窗）、`.jX658`（欢迎遮罩）、`#jX2ks`（cookie）、`.jX6vk`（菜单）、`.jX7vi`（quickDraw 更多菜单）、`.jX7vj`（绘画调色板） | 按键 handler 在 `.jXnr`/`.jX34h` 存在时直接 return |

### 3.4 当前模式速读

- 布局：`jX3.jXq.multiPadLayout`、`expandedControlGroups`、`numberFirstMode`、`useCellBoxNotation`。
- 指针模式：`jX3.jXs.jX4.jXcn.jX1i`（正常 `jX176`；quickDraw `jX5er`；点格落子 `jX3zp`）。
- 键盘 pad：`jX3.jXs.jXze`（空/`jX1q5` 出数/`jX2bq` 候选/`jX3kt` 颜色）；单面板另看 `jX9s.jX151`。
- 绘图：当前色 `jX3.jXil`；当前工具可看 `#jX2sb .jXed`（`jX1ig` 给激活按钮加 `.jXed`）或 `jX3.jXs.jX3bi()`（最后 `jX2bl` 值，可能被数字/键污染，优先看 DOM `.jXed`）。
- 模式归一化（脚本前置）：`if (b.jXcn.jX1i !== 'jX176' || (jX3.jXs.jXze && jX3.jXs.jXze !== 'jX1q5')) { press Escape; wait; }`；并 `document.activeElement?.blur?.()`。

---

## 4. 清除 / 撤销 / 重置语义

### 4.1 Delete / Backspace

- **多面板布局（我们强制）**：`jX4ob` → `jX11n()`，每次只清**第一个存在**的层，优先级（源码 28376–28462）：
  1. `jXf4` quickSymbol（格内圆/叉/方）
  2. `jX8k` 用户出数（`jXnb`）
  3. `jXx7` 预览（`jX1a1`）
  4. `jXjk` 给定（仅编辑/测试模式可清；本题不可）
  5. `jX4z` 单元格候选（`jXtd`）
  6. `jXid` 宫候选（`jX2yy`）
  7. `jXoa` 涂色圆点（`jX69y`）
  8. `jX63` 格子颜色（`jX4rt(false)`）
  9. `jXcb` 预定义颜色（`jX4rt(true)`）
  - 即：同一格有出数+候选+颜色时，按 Delete 依次清出数→候选→颜色；**不能**一次只清颜色（用颜色面板清色按钮或 `K=-`）。
  - Ctrl+Delete = 直接清 cellCandidates；Shift+Delete = 直接清 boxCandidates（`jX11n` 的 ctrl/shift 参数）。
  - **不**清 `jXu4` 线（线用 quickDraw 菜单/重画/撤销）。
- **单面板布局**（`multiPadLayout=false` 且 `singlePadDeleteKeyPrefersCurrentPad=true` 默认）：按当前激活 pad 定向清（`jX9s.jX434()`）：solution→清出数；cellCandidates→清候选；cellColours→清颜色；cellColourOptions→清圆点；quickDraw→只清 `jXf4`（**不清线**）。所以脚本若切回单面板，Delete 语义会变；init 固定多面板即可。
- 清除线：`清空所有线` 只清 `jXu4`；`清空所有符号` 清 `jXf4` + `jX11x`（源码 10780–10797）。
- 清除颜色：`#jX1cz .jXae:nth-of-type(12)` 只清选中格的 `jX63`；双击（300ms 内两次）→ 全盘清色并清选择。
- 候选清单个：重复点同候选（仅当选中格全有该候选且无出数）；或 `C ...=-d` 分组实现。

### 4.2 撤销 / 重做

- 所有盘面变更（出数、候选、颜色、圆点、quickSymbol、`jXu4` 线、`jX11x` 边符号、清空/清色、重置）都经 `jX8s(newState)` 入历史栈；`jX8s` 先 `jXkw` 比较，无变化不入栈。
- 撤销：Ctrl+Z / Cmd+Z / `.jX14s`；重做：Ctrl+Y / Cmd+Shift+Z / `.jX1im`。**按钮 `.click()` 比键盘稳**（不受 activeElement/弹窗 guard 影响）。
- 历史只存 board state，**不存选择**；撤销后选择集合保持原样（但盘面变）；选择/高亮需自行重选。
- 栈上限：`jX3n2 = 600`（`jX85` 200、`jX6c` 100）；本题 `jX4n` 一般 600（源码 28073–28097）。撤销到 `jX9y===0` 为止；新操作会截断 redo 分支。
- 撤销/重做对 quickDraw 线同样有效（`jX42w` 结束 `jX8s(jXsa)`）；`jXdh` 重置历史栈后不可撤销。

### 4.3 重置 / 清空（菜单）

菜单按钮：`#jX1b9 .jX503`（`jX503` 是 `.jXee` 按钮）；点击后 `body` 下出现 `.jX271.jX75g.jX6vk`，菜单项是 `.jX6vk a`（文本在 `a` 的 `textContent`）。[源码] 9941–10054、jX3p 33767+。

| 菜单项（zh） | 内部动作 | 影响 | 可撤销 |
|---|---|---|---|
| 清空所有单元格 | `jX2b0()` = 复制“仅给定”状态进当前格 + `jX8s` | **清全部用户内容**：出数、候选、颜色、圆点、符号、`jXu4` 线、`jX11x` 边符号、userConstraints/userCosmetics（`jXk8()` 仅给定序列化）；计时/给定保留 | 是（一次 undo） |
| 重新开始谜题 | 先 `jXfm.jX2s8()` 重置计时，`jXg.jXdh()` 重置历史到初始状态 | 盘面回到初始，**历史/计时重置**（不可撤销）；会弹确认框 | 否 |
| 新谜题 | 新题流程 | 不用于重置 | — |

「重新开始谜题」确认弹窗：`.jXnr` 内按钮文本「重置谜题和时间」（`jX18p`），取消「取消」；即 `clickText('.jXnr', '重置谜题和时间')`。若只需清盘可优先「清空所有单元格」（无确认、可撤销）；要彻底重来用「重新开始谜题」。[待测] 两个菜单项的实际弹窗/坐标。

`I reset` 建议映射「重新开始谜题 + 确认 + 再 ensure」；`I clear` 映射「清空所有单元格」。不要用刷新页面当 reset：进度会自动保存/恢复（`jX1fc` 本地+服务器存档）。

---

## 5. Command 抽象建议

### 5.1 坐标表示评价

| 方案 | 单格 | 9 格行 | 9 格散列 | 评价 |
|---|---|---|---|---|
| `a1`（列字母 a–i + 行号 1–9） | 2 字符 | `a1:i1` 5 | `a1,c1,e1` 8 | **推荐**：最短、可读、和 `a1:c3` 矩形/`a1,c1,e1` 列表自然衔接；a=左列、1=顶行（Excel 式） |
| `r1c1`（行 r 列 c） | 4 | `r1c1:r1c9` 9 | `r1c1,r1c3,r1c5` 14 | 无歧义、Sudoku 圈常见，但长度约 2×，token 也约 1.4–1.8× |
| `R1C1` | 4 | `R1C1:R1C9` 9 | `R1C1,R1C3,R1C5` 14 | 无优势；大写 R 与命令 `R`/`R1C1` 视觉冲突；不推荐 |

- `a1=5` 4 字符 vs `r1c1=5` 6 字符；`F a1=5` 6 vs `F r1c1=5` 8；`F a1:i1=563874291` 17 vs `F r1c1:r1c9=563874291` 21。
- 唯一风险是「a1 是行在前还是列在前」：在命令规范里写明 **“a=列、1=行，a1=左上格”** 即可；一列字母 a–i、行数字 1–9 不会混淆；`a1:c3` 即 rows1–3 × cols a–c。
- 不用 `A1` 或 `1,1`：前者与颜色/大小写约定混，后者 `,` 已用于列表；`a1,c1` 会与坐标 `1,1` 歧义。
- 建议：**坐标一律小写 `a1`，命令大写单字母**；命令与坐标空格分隔，`=` 赋值，`-` 清除。

### 5.2 命令表（4 核心 + 2 辅助）

> 一行一条命令；多条赋值可空格分隔写在同一行（从左到右执行）。`<cells>` = `a1` | `a1:c3`（闭区间矩形，行优先） | `a1,c1,e1`（列表，按列出顺序；矩形按行优先）。`-` = 清空/移除。

| 命令 | 语法 | 语义（幂等、set 语义） | UI 映射 |
|---|---|---|---|
| **I** | `I` / `I reset` / `I clear` | 确保已就绪（cookie/欢迎/开始/多面板/可见/焦点）；`reset` 重新开始；`clear` 清空所有单元格 | §1.1 + §4.3 |
| **F** | `F <cells>=<d>`；`F <cells>=<digits>`；`F <cells>=-`；多赋值 `F a1=5 b2=3` | 出数。RHS 单数字=广播到所有目标格；长度=目标格数=按目标顺序一一对应；`-` 清用户出数。只改需要变的格；给定冲突报错 | 选格 + 数字键（或 `#jX14q .jXae:nth-of-type(d)`）；清零用 Delete |
| **C** | `C <cells>=<digits>`（集合）；`C <cells>=-<digits>`（只删这些）；`C <cells>=-`（清空候选）；多赋值 | 单元格候选 **exact set**（`=24` 后恰好 {2,4}；已有其他候选会被删）；`-2` 只移除 2、保留其他；有出数的格忽略并报告 | 选格 + Ctrl+数字（或 `#jX11o .jXae:nth-of-type(d)`）；清空用 Delete |
| **K** | `K <cells>=<colour>`；`K <cells>=-`；多赋值；`colour` 可用名称或 1–9 | 格子颜色 exact set：`=green` 后恰好 `["green"]`；`=-` 清色；可多格同色 | 选格 →（必要时）`#jX1cz .jXae:nth-of-type(12)` → `nth-of-type(idx)` |
| **B** | `B <cells>`（外轮廓）；`B <cells>:<tblr>`（指定边）；`B -<cells>[:<sides>]`（擦除）；`B -`（清空所有线） | 角点边界线。`B a1:c3` = 3×3 方块外框；`B a1:c1:t` = 首行上边横线；`B a1:a3:l` = 首列左边竖线；`B -a1:c3` 擦外框；`B -` 清全部线 | 点 `#jX2sb .jXae:nth-of-type(2)` → 每个 run 拖一次（单步 mousemove）→ Escape；`B -` 走更多菜单「清空所有线」 |
| **R** | `R`；`R <cells>`（可选过滤） | 读/校验：81 位 given/用户解、非空候选、颜色、线、圆点/符号/粗边、选择、layout/handler/kbPad/drawColour；`R <cells>` 只返回范围内项（可选） | 只读（§3.2 内核） |

**颜色名**（`K`、`B` 可选 `@colour` 扩展时）：`blue,purple,magenta,green,grey,red,lime,yellow,orange`（可用 1–9 数字别名）。**注意两套命名**：格子颜色 `jX63` 用 `jX3.jX3c9` 的 `blue…orange/white`（非 Heavy）；快速绘画线 `jXu4`/`jX3.jXil` 用 `jX3.jX3ca` 的 `*Heavy`（默认 `blueHeavy`），但索引顺序相同。实现可按 `jX3.jXq.activePalette`（格子）与 `activePaletteCandidates`（线）动态解析，别硬编码。

**清除语法速查**：`F a1=-` 清出数；`C a1=-` 清候选；`C a1=-2` 删候选 2；`K a1=-` 清颜色；`B -a1:c3` 擦边界；`B -` 清全部线；`I clear` 清全盘用户内容；`I reset` 重开。

**B 的可选扩展**（非核心，按需）：`B a1:c3 @red` 先切绘画色再画；代价是打开调色板弹窗、多 2 次点击；若只默认蓝色边界可不实现。

### 5.3 示例（脚本形态）

```text
I
F a1=5
F a1:i1=563874291
C b1=2
C c1=123
K a1:c1=green
B a1:c3
B a2:b2:t
R
```

解释：
- `I`：初始化/幂等。
- `F a1=5`：a1 出数 5（即 lead 实测的那格）。
- `F a1:i1=563874291`：整行 9 格按行序填（可用键盘流水线；执行前 `jXze` 归零）。
- `C b1=2`：b1 候选恰好 {2}（lead 实测的那格）。
- `C c1=123`：c1 候选恰好 {1,2,3}。
- `K a1:c1=green`：a1–c1 三格染绿（清旧色→点第 4 个色块）。
- `B a1:c3`：3×3 方块外框（合并成 4 条 run：上/下/左/右）。
- `B a2:b2:t`：a2–b2 两格的上边（一条横线）。
- `R`：读回校验。

其它例子：
```text
F a1,c1,e1=5            # 三个散格同填 5（一次选格 + 一次数字）
F a1=5 b2=3 c3=1        # 一行内多个赋值
C a1:i1=123             # 整行每格候选 {1,2,3}
C a1=-2                 # 只删 a1 的候选 2
K a1=-                  # 清 a1 颜色
K a1=red a2=blue        # 多赋值
B a1,c1,b2              # 任意 L 形区域的轮廓
B -a1:c3                # 擦掉 3×3 外框
B -                     # 清空所有线
```

### 5.4 token 估算

> 说明：未安装与线上一致的 tokenizer；下表给**字符数**（客观）与**保守 token 区间**（大致按每字符 0.7–1 token、9 位数字串约 3–5 token 估）。实际使用 DeepSeek/Claude tokenizer 时通常不超过区间上限。对比：把同样操作写成选择器/pixel 坐标/JSON 通常是每条 30–80+ token。

| 命令示例 | 字符数 | 估算 tokens |
|---|---|---|
| `I` / `I reset` | 1 / 7 | 1 / 3–4 |
| `R` / `R a1:c3` | 1 / 7 | 1 / 5–6 |
| `F a1=5` | 6 | 4–6 |
| `F a1,c1,e1=5` | 12 | 8–11 |
| `F a1:i1=563874291` | 17 | 10–14 |
| `F a1=-` | 6 | 5–6 |
| `C a1=24` | 7 | 5–6 |
| `C a1=-2` | 7 | 5–6 |
| `K a1=red` | 8 | 6–7 |
| `K a1:c3=green` | 13 | 9–11 |
| `B a1:c3` | 7 | 5–7 |
| `B a1:c1:t` | 9 | 6–8 |
| `B -` | 3 | 2–3 |
| 对比 `F r1c1=5` | 8 | 6–8 |
| 对比 `F r1c1:r1c9=563874291` | 21 | 14–18 |

一个完整示例脚本（7 条命令）约 45–60 tokens；换成像素坐标/选择器脚本通常 500+ tokens。

### 5.5 为什么这样最省 token 且不易错

1. **动词 1 字母 + 坐标 2 字符**：命令名固定 4 个高频字母；没有长单词、选择器、pixel。
2. **范围/列表/多赋值**把「N 次动作」压成「1 行」；`F a1:i1=...` 一个 token 级表达式完成 9 格；同值批量一条命令。
3. **幂等 set 语义**屏蔽了 UI toggle：重复执行同一条命令不会反删；失败重试安全；LLM 不需要记“上次是否点过”。（代价是命令实现层先读一次状态；读取只需 `R` 内核的只读 JS，成本远小于 LLM token。）
4. **`R` 是校验回路**：每次批量后用 `R` 读回，LLM 只比较简短字符串，避免「以为成功」的累积错误；也方便自动重试。
5. **动作层只走真实 UI**：F/C 走键盘或面板按钮（同一 handler `jXgm`），K 走颜色块，B 走 quickDraw 拖拽——不改内部状态、不依赖隐藏 API；同时把“坐标计算/模式归一/防双击/清色按钮 300ms/拖拽单步”全部封装在命令实现里，LLM 输出里永不出现这些易错细节。
6. **显式清除**：每条命令自带 `=` / `-`，不需要单独的“重置”命令处理局部错误；`I reset` 只在整题重来时用。
7. **B 的合并 run** 降低动作数：3×3 框 4 次拖拽（vs 12 边）；token 不变但执行更快、状态更干净（4 个 key）。

### 5.6 命令实现要点（伪代码）

```text
ensure_normal():
  blur activeElement
  if !jX3.jXq.multiPadLayout: re-run I（或报错）
  if b.jXcn.jX1i != 'jX176' or (jX3.jXs.jXze and jX3.jXs.jXze != 'jX1q5'):
     press Escape; wait 50ms   # 会清选择/高亮，所以必须在 ensureSelection 之前

ensureSelection(cells):                 # cells: Set(0..80)
  if sel() == cells: return
  order = sort(cells)
  first = order[0]
  if lastDown.cell == first and now-lastDown.t < 330: sleep(330-(now-lastDown.t))
  mouseDown/Up(center(first), no modifier)  # 清旧选并选 first
  lastDown = {first, now}
  for c in order[1:]:
     if lastDown.cell == c and now-lastDown.t < 330: sleep(...)
     mouseDown/Up(center(c), Shift)          # 追加
     lastDown = {c, now}
  wait until sel() == cells (超时则重试/报错)

F:
  for (cells, rhs) in assignments:
    if rhs == '-':
       targets = cells where jX8k!=-1 and !jXf4 and jXx7==-1
       if targets: ensureSelection(targets); press Delete; wait
       report skipped (given/符号/预览/无出数)
    else:
       if len(rhs) not in (1, len(cells)): error
       mapping = broadcast(rhs) if len(rhs)==1 else zip(cells, rhs)
       group by d: targets_d = [c for (c,d) if given(c)==-1 and user(c)!=d]
       for d, targets in groups:
          if targets: ensureSelection(targets); press(str(d)); wait jX8k==d
       # given==d 跳过；given 为其他值 → 记 warning，不点击

C:
  parse target digits desired (exact) or remove-only
  for each cell: if given/solution/preview → skip warning
  group by current candidate state
  for d in current \ desired:
     g = cells having d; ensureSelection(g); press Ctrl+d (或点 #jX11o .jXae:nth-of-type(d)); wait
  for d in desired \ current:
     g = cells lacking d; ensureSelection(g); press Ctrl+d / 点按钮; wait

K:
  target = colorName or None
  need = cells where colours(c) != ([target] if target else [])
  if !need: return
  ensureSelection(need)
  if any colours != []:
     if now-lastClear < 330: sleep(...)
     click('#jX1cz .jXae:nth-of-type(12)'); lastClear = now; wait all colours empty
  if target:
     click('#jX1cz .jXae:nth-of-type(idx[target])'); wait colours == [target] for all

B:
  if spec == '-': open more menu -> click '清空所有线'; wait jXu4 empty; return
  runs = compute_runs(cells, sides, outline=(sides==''))   # 合并共线相邻边
  existing = {k: v for k in runs if k in bs.jXu4}
  if add and len(existing)==len(runs): return
  if erase and len(existing)==0: return
  ensure_normal()
  click('#jX2sb .jXae:nth-of-type(2)'); wait b.jXcn.jX1i=='jX5er'
  for run in runs:
     key = normalize_key(run); ex = bs.jXu4[key]
     if add:
        if ex: continue
     else:
        if !ex: continue
        if ex.colour !== jX3.jXil: set_draw_colour(ex.colour)   # 调色板弹窗；不可用则跳过并报告
     mouseDown(corner(run.a)); mouseMove(corner(run.b), steps=1); mouseUp(corner(run.b))
     wait state updated
  press Escape; wait b.jXcn.jX1i=='jX176' and jX3.jXs.jXze==''
```

实现注意：
- `select` 的 mousedown 坐标是 `center(cell)`（§1.3）；B 的拖拽坐标是角点 `client(x,y)`；两者不要混。
- `ensureSelection` 的 `sel()` 必须忽略外围线索格（`jX2gg` 后 x/y 越界的 key），否则对比永远不等。
- 每次 `click` 面板/按键后给 1 帧或 40–80ms 再读状态；用目标条件轮询而不是固定长 sleep。
- 若 F/C 的键盘路径不可用/被拦截，实现可一键切到面板点击（选择器见 §2）；**不要混用 `y/z/c/v`**，否则 `jXze` 会接管数字键。
- `B` 的 erase 若存在不同色线且无法切色：退回 `B -` 清空 + 重画当前状态中其他线的 key（从 `bs.jXu4` 读），或让用户 Undo。

---

## 6. 风险与待实测清单

### 6.1 源码确认（可信，但仍依赖页面运行时字段存在）

- 状态字段、布局默认值、toggle 逻辑、Delete 优先级、历史/撤销/重置实现路径、键盘路由、`jX4ir` 选格/Shift 多选/`$b2` 双击、quickDraw 角线吸附/单步拖拽/状态 key/Escape 复位、颜色面板 12 按钮布局、quickDraw 9 按钮布局、菜单项文案与结构、外圈提示在 `givenConstraints` 的 `jX30k` 层、`thickBorder` 无游玩入口。
- 坐标公式与 `jXkh/jX8c` 的几何推导；与 qd_after 实测点吻合。

### 6.2 需 lead 实测（按优先级）

1. **初始化实际顺序**：`#jX2ks`（cookie）→ `.jX658/.jX4nw` 欢迎 → `.jXnr` 开始游戏，三者谁先谁后/是否总能 `.click()` 触发；`.jX658` 欢迎层是否在 start 后才出现；`#jX2ks` 的 `input[type=button]` JS `.click()` 是否触发 inline `jX518`。
2. **多面板切换**：菜单 `#jX1b9 .jX503` → `.jX6vk a`「切换到更多面板布局」是否一次成功、`#jX2sb/#jX1cz` 可见；切完盘面 rect 与 `jX8c/jXkh` 数值；切布局后需要等多久。
3. **选格坐标**：用 §1.3 公式点击 a1 中心，检查 `jX2n.jXji` 里 key 是否映射为 a1；Shift 点击 b1、c1 后选择集合；CDP `modifiers:8` 是否被 `e.shiftKey` 识别。
4. **Ctrl+数字候选**（CDP `modifiers:2`）：多面板下是否真的填候选而非出数/被 Chrome 吞；`jXze` 是否保持 `''`；若失败，改用 `#jX11o .jXae:nth-of-type(d)` 点击。
5. **纯数字出数**：多面板下选格按 5 是否稳定出数；若此前按过 Space/c/v，`jXze` 是否被污染（应 Escape 归一）。
6. **重复执行幂等**：`F a1=5` 执行两次（实现过滤后第二次应 no-op；若直接按 5 会删除）；`C b1=2` 两次；`K a1=green` 两次；`B a1:c3` 两次——验证命令层过滤逻辑。
7. **清色按钮 300ms 双击**：连续两条 K 命令（含清色）是否会误触发全盘清色；`lastClearClick` guard 是否有效。
8. **B 的长 run 拖拽**：`B a1:c3` 单步 mousemove 是否产生 4 个 key（`0/0=>3/0`、`0/0=>0/3`、`0/3=>3/3`、`3/0=>3/3`）而不是被拆成单位边；`mouseup` 是否命中终点；拖拽时是否误触发重绘/失焦；`B -a1:c3` 能否 toggle 删除；`B -` 菜单项「清空所有线」选择器 `.jX7vi a` 是否有效。
9. **外圈提示读取**：`jX2c.jX5u` 里 `jX30k` 层数与 40 段；`cells` 是 `{x,y}` 还是数组；`parameters.text` 是否为 "20" 等；与 puzzle-def 对照。
10. **重置/清空**：菜单项「清空所有单元格」是否无确认直接生效并清空 `jXu4`（源码推断是）；「重新开始谜题」确认按钮文本/选择器；执行后 `jX4p`/`jXg.jX9y` 状态。
11. **模式归一**：B 后 Escape 是否恢复 `jX176` 且 `jXze==''`；`b.jXcn.jX1i` 在 B 期间是否为 `jX5er`；`jX9s` 是否可作为全局访问（否则用 DOM 判单面板）。
12. **页面 resize/滚动**：若 lead 改变 viewport 或滚动，坐标公式依赖 `getBoundingClientRect()`；建议每次取实时值，并在视口外先滚动。

### 6.3 推测/低置信（不要当已证实）

- 外圈提示实际位于 `jX2c`（由 puzzle-def 的 givenConstraints 序列化来源推断，但 live 结构未打印确认）。
- `B` 的 erase 不同颜色走调色板对话框（源码有 `jX5ep` 弹窗与 `.jX7vj .jXae`，但未实测点击）；默认全蓝场景无需此路径。
- 「清空所有单元格」清空 `jXu4` 线（由 `jXk8()` 仅给定序列化推断；建议实测一次）。
- `F a1:i9=...` 用键盘右箭头流水线（Right 会换行）在真实页面连续按键的焦点/速度（逻辑上成立，未实测 81 格）。
- 浏览器是否拦截 Ctrl+数字（见 §6.2-4）。

---

## 附：最小可用命令实现清单（交付给 lead）

1. `init.js`：`ensure()`：等 `jX3` → 关 cookie/欢迎/开始 → 切多面板 → 验证面板/棋盘 rect → 返回 `{ox,oy,cell}`；可重复调用。
2. `mouse.clickCell(cell, shift)` + `ensureSelection(cells)`：坐标实时计算、Shift 追加、同格 330ms 双击 guard、`sel()` 校验。
3. `pressDigit(d)`、`pressDelete()`、`pressEscape()`、`click(selector)`、`clickText(root, txt)`、`wait(cond)`。
4. 四个执行器 `doF / doC / doK / doB`（按 §5.6，全部先读 `R` 所需字段→只做差异→回读校验；失败可重试）。
5. `R`：§3.2 的只读函数；`B` 的 runs 计算与 key 归一化。
6. 安全网：任何异常先 `Escape` + 重读 `R`；不要在未知状态下盲点。

---

## 7. 与 lead 实测 / 实现对齐（终稿）

### 7.1 lead 已实测确认（§6.2 大部分已关闭）

- `multiPadLayout` 默认 false、须菜单「切换到更多面板布局」；「更多控制面板」只改 `expandedControlGroups` — 已确认（§0-1）。
- 坐标 `.jX3r5` rect + `jX8c` + `jXkh`；`jXnk` 不是 13×13 主盘面 — 已确认（§0-2、§1.3）。
- 键盘数字路由 / 双击 300ms / toggle / quickDraw 需 Escape 复位 / 单步 mousemove 等已吸收；实现走 **面板 `.click()` + DOM click 激活 tool + 真实鼠标选格/拖拽**，规避了键盘路由与合成 click 复位 — 与本文推荐一致。
- 已跑通：init（cookie/欢迎/开始/多面板）、fill 81（整盘 grid）、color 81（区域 map）、border 55 edges（`a|b` 单元边 map）、read、clear、alias、候选 exact-set、幂等/set 语义。
- 因此 §6.2 的 1–12 项可按 lead 实测视为已验证；不再需要 lead 逐项复测。

### 7.2 审阅 `.agents/skills/sudoku-coach/scripts/sudoku.mjs` 后发现的残余关键坑（只列必须关注的）

> 以下不改动 lead 文件；仅基于静态阅读指出。按严重度排序。

1. **[高] `cmdColor` 的清色按钮可能触发 300ms 双击 → 清空全盘颜色**（`sudoku.mjs:766–804`，`clickColor` 349–360）
   - 每个颜色分组都无条件执行 `await clickColor(cdp, 11)`（即使选中格原本没有颜色），然后才点目标色。
   - 当**两个相邻分组都是 1 格**时（例：`K red=a1 blue=a2`，或 map 中某两个颜色各只出现 1 次；即使空盘也会发生），两次 `clickColor(11)` 的间隔 ≈ `55 + 55 + 45 + selectCells(1格≈140) + 若干 eval` ≈ **295–315ms**，正好压在 `$b2` 的 300ms 阈值上。
   - 命中后 `$b2("jX1ij-11")` 的 double 回调执行：`jX2n.jX1cw()` 全选 → `jX2ri(false)` **清空全盘颜色** → `jX2n.jXe5()` 清选择；随后 `clickColor(idx)` 因无选择而空点，最终 verify 抛错，且盘面颜色已被误清。
   - 建议修复（二选一或都做）：
     - 只有该组选中格里**确有颜色**时才点清色（`need.some(c => (raw0.colors[c] || []).length > 0)`）；空盘/首次上色组直接跳过清色；
     - 增加全局 `lastClearClick`：每次 `clickColor(11)` 前保证距上一次 ≥340ms（`await sleep(Math.max(0, 340 - (Date.now() - lastClearClick)))`），点完记录时间。
   - 该风险与 §0-7 / §2.3 同源；lead 的 9 色 map（每组 9 格）因选格耗时 >300ms 而幸运避开，**小分组会踩到**。

2. **[中] `cmdBorder` 把预期线色写死为 `blueHeavy`**（`sudoku.mjs:823–828, 839, 873`）
   - 绘制用的是当前 `jX3.jXil`（默认 `blueHeavy`）；若用户/其它操作改过 quickDraw 调色板（`#jX2sb` 调色板按钮），map 形式会先 `clearAllLines` 再用非蓝重画，然后 verify 与 `BLUE` 比较 → 连续两次失败抛错，且盘面已被改成非蓝/被清过。
   - 建议：`expected = await evalPage('jX3.jXil')`（或断言必须为 `blueHeavy`，否则先报错不落盘）；map 的 `same` 判断与 verify 都用 `expected`。当前流程不动调色板时无影响。

3. **[低-中] `selectCells` 不跳过“选择已等于目标”，也不防同格 300ms 重击**（`sudoku.mjs:306–334`）
   - 同一条命令内每格只选一次，安全；但跨命令**同进程连续调用**（如 `F a1=5` 后立刻 `K red=a1`）或在 300ms 内重选同一格时，第二次 mousedown 会命中 `doubleClickMode=0`（选同值/同色格），可能多选；选择校验失败后重试会放大。CLI 每次独立进程 + sleep 目前大概率 >300ms，故风险低。
   - 建议：`selectCells` 开头比较当前选择，已相等直接 return；记录 `lastCellDown={cell,t}`，同格不足 340ms 先等；重试循环里 Escape 后也按此处理（当前 attempt 重试约 415ms，实际安全）。

4. **[低] `readRaw` 只读用户出数 `jX8k`，不读 given `jXjk` / 预览 `jXx7`**（`sudoku.mjs:267–283`）
   - 本题 MaEw 无给定数，完全正确；若复用到有 givens 的题：`R` 会把给定格显示成 0，`F` 对这些格会“看起来改了但 verify 失败”，`X` 校验仍会通过。建议至少把 `jXjk` 标为 `g` 或明确该 CLI 仅针对 MaEw；本题无需改。

5. **[低] 新 profile 上欢迎层 `.jX658` 的时序**：`cmdInit` 在 `game=true` 时即 break（`sudoku.mjs:618–620`），若欢迎层晚于该判定出现，之后第一次 `selectCells` 的鼠标点击会被 `.jX658` 吃掉（该层 click 任意处即移除）；`selectCells` 的 4 次重试能自愈，但首条命令会慢/切一次 Escape。可在 `cmdInit` 末尾显式检查 `.jX658` 并点击移除，或在 `selectCells` 第一击前 `document.querySelector('.jX658')?.click()`。

### 7.3 未实现功能是否必须补

- **不需要**为 MaEw 补 `a1:c3` 范围、`B` outline/单边擦除：现有 `F/C/K` 赋值 + `K`/`B` 的 map 形式已能覆盖 81 格与 55 边区域图；`B` 的 `a|b` 显式形式满足“加/更新”单边，`B clear` 满足清空。
- 如果未来要支持“快速局部画框/擦单边”，再按 §2.4 的 outline/runs 扩展即可；当前最简实现足够。
- 候选 exact-set 已由 lead 实测；`F` 的“重复同值 → 先过滤再点”与 `K` 的“清色+目标色”在 `sudoku.mjs` 中均按先读 `raw0` 过滤实现（`cmdFill` 只对变化格分组、`cmdColor` 只对 `need` 操作），与 §5.6 一致。
