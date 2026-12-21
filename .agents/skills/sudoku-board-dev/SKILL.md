---
name: sudoku-board-dev
description: 开发、评审与闭环测试 sudoku-board DSH 插件（聊天卡片、右侧栏、置顶浮层、快照/tag、ui-check 检测器）。内含从 2026-12-19 多轮用户反馈沉淀的需求模式库、需求泛化自查表与测试落地流程；当需要修改/测试本项目的编辑器、悬浮窗、右侧栏、样式或 UI 检测器时使用。
---

# sudoku-board 开发与闭环测试

**核心原则**：用户反馈的是「现象」，要还原成「不变量」，然后同时写进 **实现 + ui-check 断言 + 泛化自查表**。不要等用户第二次指出同一类问题；每次只修字面问题、不泛化，是这份 skill 要消灭的主要浪费。

## 1. 用户提交需求的特点（需求模式库）

| # | 模式 | 典型原话 | 背后的不变量 | 本次落点 |
|---|------|----------|--------------|----------|
| 1 | **参照真实宿主，而非想象中的宿主** | “按钮风格和 dsh 手机端侧边栏开关一模一样” | 找到用户**实际运行**的参考控件，逐项抄 computed 样式/尺寸/z，再写断言 | 第一次参考了 DSH 自带 `HeaderLeadingControls`（28/8/透明）；实际是 `@linxin666/dsh-remote-web-ui` 的 `#dshRemoteWhale`（34/10/白底/1px/阴影/实心图标），返工一轮。最终在 `node_modules/@linxin666/dsh-remote-web-ui/src/client/mobile-adapt.ts` 找到源码，并让两枚按钮共用 class、测试逐项比对 |
| 2 | **同一枚控件跨状态连续（不跳）** | “展开和缩小面板，按钮会跳一下，直觉上应该是同一个按钮” | 状态切换前后，同一个按钮的屏幕 rect 必须相同；锚点/边距/父容器从同一坐标系推导 | 收起按钮放进浮层 wrapper 的 `top:0; right:0`，与 mini 共享右上角锚点；测试断言 `collapsed.rect == toggleRectBefore`、`expanded.toggleRect == mini.rect` |
| 3 | **操作不制造布局位移** | “不选功能工具、工具选的不一样，都会导致棋盘大小变化” | 工具栏/元信息行高度不随模式/选中变化；棋盘尺寸由容器决定，不因控件内容变化 | 右侧栏工具条改为固定 4 行 + 固定行高 + 选项不换行（flex 1 1 0）；测试断言选格前后、4 种工具切换后 toolbarHeight 与棋盘 drawn 尺寸不变 |
| 4 | **空间自适应（铺满但不出屏）** | “右边栏横向铺满/竖向铺满，保证另一个不要超出屏幕”“电脑端看起来有点小” | 铺满**先到极限的维度**，另一个维度等比缩小；同时夹在容器/视口内；响应式断点给出不同默认密度 | 右侧栏 figure 撑满 flex 高、棋盘 SVG `preserveAspectRatio="xMidYMid meet"` + 固定行高工具条；760 宽竖向铺满、420/360 横向铺满；浮层桌面默认 520–640px，移动端紧凑 |
| 5 | **同一功能多入口要互斥/协同** | “右边栏如果开启了，悬浮窗就可以默认关闭了，因为是一个功能” | 入口可见性状态机：侧栏可见 → 浮层关闭；侧栏隐藏/关闭 → 浮层恢复；用带 TTL 的心跳避免陈旧标记 | `sudoku-board:sidebar-active` localStorage 心跳（TTL 3.5s）+ `sidebar-open-changed` 事件；测试“有标记→滚过不放浮层、清标记→恢复置顶” |
| 6 | **直接按钮 > 二级菜单（且可回退）** | “Tag 简化成一个按钮” → 下一轮“Tag 不需要，回到三个按钮展开，不要二级菜单” | 用户要的是“减少视觉噪音/操作简单”，不是“增加一次点击”；**不要自作主张把并列动作折进菜单** | 曾实现单 Tag 按钮 + 菜单（记录/分析/提示），用户明确否决；已回退为三个直排按钮，测试断言 `actions === 3`、没有 `[data-sb-pin-tag]`/菜单 |
| 7 | **多模态等价（键鼠/触摸同效）** | “电脑端功能面板要监听键盘，输入数字键和鼠标点击数字一样” | 键盘与指针走同一 action 映射；守卫输入框/可编辑区/修饰键/重复键/未激活态；断言结果字段一致 | 卡片+浮层+侧栏共用 keydown：`1–9` = 点击当前工具的数字选项；`Backspace/Delete/0` = 当前可用清除；颜色/边界模式数字不生效；测试键盘切候选/填数/颜色忽略 |
| 8 | **拖动/点击共存的物理直觉** | “展开情况下点击按钮无法拖动，需要点击面板才能拖动，不符合常识” | 用户认为可抓的表面都能拖；拖动必须与点击共存：阈值、post-drag click 抑制、`pointercancel`、边界 clamp、位置持久化 | 收起按钮加 `onPointerDown` 面板拖动；3px 阈值 + 320ms 抑制 + `pointercancel` 不吞点击；测试拖动按钮 (-60,+40) 后模拟 click 被抑制、浮层仍展开 |
| 9 | **原地编辑，不跳转** | “悬浮窗也要支持编辑功能，而不是跳转” | 浮层与卡片共用同一份 editor 状态；工具条/标签动作在浮层内完成；不 `scrollIntoView`；滚动位置不变 | 浮层内嵌同一 `renderEditorToolbar`；反馈独立 `pinFeedback` 不挤动卡片元信息行（避免 scroll anchoring 位移）；记录 tag 直接存快照/插入；测试全程 `scrollStayed` |
| 10d | **不要用提示态替换按键；删除语义要跨模式** | “两个提示态没必要，直接显示按键”“候选的删除也要能删填数的数” | 固定工具条/网格优先保持控件常驻（无选中时点击 no-op），不要为解释状态把键盘换成 hint；删除/清除动作在相关模式间要能清掉同一格的数字（候选清空→删填数；候选数字→转候选） | 选项区始终显示按钮（去掉两处 hint）；候选模式清空/退格可删填数数字、点候选数字把填数转候选；测试覆盖两个旧 hint 不再出现与三条路径 |
| 10c | **空行/空白块也是 bug** | “topbar 除了一排按钮，还有一个空行” | 为防布局抖动而预留的反馈/提示行不能以空块形式留在视觉上；要么复用已有固定行（工具条 note）填上提示/反馈，要么绝对定位覆盖；并加通用空块审计 | 顶栏固定反馈行造成空行 → 反馈移到工具条固定 note 行，空时显示快捷键提示；新增 `blankBlocks` 排版审计扫描顶栏/note 行的可见空叶子块并断言为 0 |
| 10b | **不要向用户暴露内部标识** | “@MaEw#bb1f99ec 没必要让用户感知到” | 指纹/tag 是给 agent/快照用的内部标识，纯编辑界面只展示人类可读信息（编号/已改/动作）；但插入 payload/快照/插入文本必须保留 | 右侧栏 topbar 隐藏 `[data-sb-tag-value]`、title/aria 不带 ref；聊天卡片保留 tag 显示；测试断言 DOM/文本无 `@MaEw#` 而 payload 里 ref/stateId 完整 |
| 10 | **不同上下文的显示策略不同** | “侧边栏工具按钮一直存在，不需要 focus 再出现，和聊天界面逻辑不一样” | 聊天卡片：极简静息 + focus/hover 弹工具条；右侧栏：专用编辑器工具条常驻；浮层：点格才弹（查看态/编辑态分离） | `BoardCard` 增加 `sidebarMode`/`alwaysShowToolbar`；侧栏 `showToolbar` 恒 true；浮层 `pinEditing` 控制 |
| 11b | **触控目标要够大，必要时换行** | “手机端的数字按钮也大一点，我经常点错，可以换行” | 窄屏不要为了单行把 10 个数字压到 ~30px；给 ≥40px 高 / ≥44px 宽的可点区域并换行，但换行行高要固定（2 行网格），否则切工具棋盘又跳 | 右侧栏小号：数字/候选 10 键 40px 高、5 列×2 行；颜色 5/6 列×2 行；边界 2×2；选项区固定 86px；Q/W/E/R/选格/切工具棋盘尺寸不变 |
| 11c | **批量编辑：多选要支持所有输入通道** | “同时选多个框；电脑端 ctrl/shift、鼠标长按；手机端长触摸” | 多选是独立交互状态机：Ctrl 切换、Shift 矩形、长按进入多选并**只吞掉尾随 click**、之后点击切换；手机长触摸同源；Escape/点外清空；动作层对选中集合 reduce 应用；测试要覆盖各通道 + 批量动作 + 清理 | 右侧栏/卡片/浮层共用 `selectCell` + `handleCellPointerDown`；`selectedCells` 集合；长按 500ms；`suppressCellClickRef` 一次性标志（不是时间窗，否则吞掉下一格）；批量 candidate/fill/color/border/清空；测试 Ctrl/Shift/mouse long-press/触摸长按/批量候选/批量颜色/Escape |
| 11d | **record 回合走快通道** | “record 等能走快思考的尽快走快思考” | record 是历史记录：只读快照+确认 summary/变化；不要在 record 回合夹杂开发/分析；工具快路径是否命中要如实说明 | skill 加“record 快回”；`sokonanoda_fast_think explain` 实测不命中 record（只覆盖 quiz）→ 保持人工快回 |
| 11 | **视觉没变≠体验没问题** | “电脑端也要支持拖动，同时支持放大缩小，电脑端看起来有点小” | 功能可用之外还要检查：默认尺寸、密度、缩放手段、手柄可发现性、断点 | 浮层加 `− 100% +`、滚轮/Ctrl+滚轮、双指捏合；桌面默认更大；按钮本身可拖；按钮位置与收起态对齐 |
| 12 | **用户会纠偏，实现要可逆** | “我错了” / 连续微调 | 改动要能快速回退；保留旧断言/新需求的边界；不要把用户上一轮临时方案固化成死结构 | Tag 菜单回退只改 `renderPinnedBoard`+测试，不动缩放/对齐/拖拽；用户对“右边栏铺满”的纠偏只改侧栏 flex/fit，不影响聊天卡和浮层 |
| 13 | **功能过载也是 bug：专业用户只要少数直接动作** | “功能过于复杂，没看懂，不像是数独专业用户能接受的，太复杂，尽量简化一下” | 每加一个工具先问：是否已有直达入口、是否必须进工具条、默认是否可见；宁可 5 个一眼懂的按钮，不要多 tab/二级面板/自动魔法/长篇说明；辅助不得挡盘面，`×`/收起必须可用；发现方向错了先整体回退到干净基线，再按用户点名逐项加 | 复杂辅助面板（自动候选/单数/撤销/分支/链工作台/笔记/日志）8/16 后整体 `git checkout` 回退；只保留用户明确点名的 5 项：高亮 H、着色 E（经典）、候选色 K、强弱链 L、多选；全部沿用原工具栏位置，不新增浮层；单测 + `--classic` 33/33 覆盖（当时；现 45/45） |
| 14 | **自动行为要显式可控 + 全路径一致** | “链的功能不好用，也没区分强链弱链” / “有时候会自动消，有时候不行” / “选择已填入的数字也能自动高亮” | 自动判定可以作默认，但必须给显式选项（强/弱/自动）+ 即时反馈 + 拒绝原因；同一动作在所有入口走同一纯函数，不能“有时消有时不消”；高亮只保留一个状态：点已填数字 = 点对应「高亮」按钮（按钮 pressed 同步）；**选空格（单选/多选）不清高亮（sticky）**；XY/双值 为模式保留；不要再保留第二套隐式 fallback | 链从“选数字点格子”改为直接点候选；显式 强链/弱链/自动/清除；支持同格 2 候选强链（不同数字）；非共轭强链拒绝并解释；填数在 `applyEditorAction('fill')` 统一清同行/列/宫（混沌行/列/同色区）候选；高亮共用单一状态 `highlightDigit`（0/1-9/'xy'/'bilocal'）：点已填格=点对应高亮按钮（切到高亮页签 pressed 同步）；选空格保持当前高亮；点已填格切数字；**填数→高亮该数字**；清除/0 同时清选择；Escape 只清选区/退出多选、保留高亮；编辑所选格值变化时状态跟随 |
| 15 | **技巧名要中英文/别名可识别 + 快思考可本地执行** | “我 vibe sudoku 就会用这些技巧，中英文名字也很重要，你要做成脚本工具给快思考用” / 用户说“三剑鱼、三数对”“摩天楼”“XY” | 技巧名是用户词汇：官方 EN + 简体中文名 + 常见别名/用户术语都要收；解析用最长匹配（三数对≠数对、排除其它候选≠排除法）；快思考脚本只做确定性验证，返回 ops/eliminations + 依据，不成立 ops=[] 并说明；选区为准（别的实例不算；惰性闭环数组 → matched:true+inert:true+ops:[]，说明成立但无可排除项、不 apply）；调用前不改盘；仅目录技巧明确回落主模型 | `lib/techniques-catalog.mjs`（47 条，transClient/zh-cn.json 官方译名 + 别名）+ `lib/techniques.mjs`（30 detector；`matchTechniques` 选区优先/不成立空 ops/多技巧分别报告）+ `scripts/techniques.mjs`（`match --text '<含 quote 的消息>' --json` 自动读 references + 选区）+ `test/techniques.test.mjs` + `docs/sudoku-coach-techniques.md`；真实 Mefr“三剑鱼、三数对”例：三数对命中、三剑鱼不成立 |
| 16 | **焦点丢失不能清掉高亮/多选** | 点「多选」后选区/工具条消失；blur/点卡片外高亮、多选失效 | 用户主动进入的编辑态（多选 / 多格 / 高亮）是持久的，不因失焦或点外部被静默清除；高亮仅由 `0`/清除或下一个高亮/填数/选已填切换（Escape 只清选区/多选、保留高亮；普通空格单选与右侧栏的失焦清选区除外）；Safari/WebKit 点按钮可能先以 `relatedTarget=null` 触发 blur，卡片内 pointerdown 后的 blur 视为内部焦点移动；工具条在编辑态激活时 sticky；旧行为保留（普通单选点外清、侧栏点外清、浮层点外只收工具条） | `rootPointerRef`（600ms 窗口）+ `keepEditorState = multiMode / selectedCells.length>1 / highlightDigit!==0`（任一为真）；`showToolbar` sticky；`onDocPointer` blur 实际 activeElement；`onRootBlur` 侧栏仍清、其余 `keepEditorState()` 保留；`classic 多选失焦` / `classic 高亮失焦` → 经典当时 45/45 + 10 图（现 47/47 + 11 图）；真机 Safari 未验证 |
| 17 | **候选数着色 = 带背景色的小方框；双值格归候选色（K → 双值 white），不是高亮；高亮在多选/选空格保持** | “我说错了，应该是候选数着色。现在这个ui是对的，但是应该属于着色的逻辑” / “双值格只是在同一个数字里，行列区块只能有两格的情况” / “多选的时候高亮不要被消除掉，只有下一个高亮、填数、选择已填数等明确切换关注数字的行为才消除高亮” | 先分清**着色=注解**（写 `candColors`，落快照/current-card/live，候选删除剪枝，不改 `stateId`，`清除` 清）与**高亮=视图**（不落盘）；候选色统一画成**候选数字后的背景色小方框**（不是改字色），浅色柔和底+深色字、暗色暗柔和底+浅色字；**双值格（bi-local/双位/共轭对）**=同一数字在行/列/3×3 宫（混沌行/列/同色区）恰 2 格候选，**不是**候选数=2 的格（那是 XY/双候选格）；双值按钮放候选色 K（`candcolor:bilocal`，B 键），写 `white` 候选色 → 白色背景方框；高亮页签回到 11 选项（无 bilocal）；高亮 sticky：选空格/多选加选/取消/拖框不清，只有下一高亮、填数（→该数字）、选已填数（→该数字）、清除/0 改/清（Escape 只退选区/多选）； | `biLocalKeysForModel`（行/列/box；混沌同色组）；`withCandColor(..., 'white')`；`normalizeCandColors` 始终允许 `white`；K 的 `双值` 按钮（`biLocalActive = countCandColorName(candColors,'white')>0`；再点删全部 white、保留其它色）；`renderBoardSvg`：候选色→`rect[data-sb-cand-box]`（`data-sb-cand-box-color`）+ 字 `data-sb-cand-color`；白框额外 `data-sb-bilocal-box`/`data-sb-bilocal`（#fff + #16202c/800），暗色 `SOFT_DARK` + `#f8fafc`；高亮压在带框候选 → 字保可读色 + 框描边 accent；`highlightDigit` 仅 `0/1–9/'xy'`，`highlight` 11 选项；`autoHl`/`selectCell`/`runAction`/Escape sticky 不变；K 12 选项（9 色 + 双值 + 双色 + 清除）；B 仅在 K；测试 `classic 双值格（候选色）`/`classic 候选色`（背景框）→ 经典 48/48 + 12 图；`test/run.mjs`/`classic.test.mjs`/`vibe.test.mjs`（白候选色往返） |
| 18 | **强关系双色着色 = 指定起始格 + 指定 A/B 两色；只涂起始格可达的强关系网** | “双色强关系网的功能，我需要指定起始格子，以及用哪两种颜色对吧” / “你先用 r1c2的4作为起点，颜色你选两个对比度好的，比较搭的冷暖两种颜色，画一下结果” / “有其它颜色的格子，双值格就不要再覆盖了” | 强关系=① 同格恰 2 候选 bivalue 边 ② 同数字在行/列/3×3 宫（混沌行/列/完整同色区）恰 2 格候选共轭边；**必须先选起始格**（点选/多选；无选中→反馈不改盘；起始格内强关系候选为根，只 BFS 含根的连通分量；排序节点、根=A、交替 A/B；孤立候选不涂；`r1c2` 里只有 4 是强关系候选时选 r1c2 等价于起点 r1c2:4）；**两色可指定**：默认冷蓝+暖橙（`DEFAULT_TWO_COLORS`），信息行/页签行 A/B 小色块（**不是 option**，K 仍 12 项；点 A/B 再点色块；同色互换；A/B 不可同色；white 不可选；存 `localStorage['sudoku-board:two-colors:v1']`）；A/B 实际写入 `candColors`；pressed=当前起始格可达网全是 A/B；再点只移除该网的 A/B；**不同起始网可并存**；`清除` 清全部；奇环如实提示；**双色网内覆盖（含白框/其它色），网外保留**；而 **双值不覆盖已有其它候选色**（`biLocalWhitePlan` skip；反馈「保留未覆盖」）；**双值自动跟随**：开启后盘面/候选变化自动重算白框（`syncBiLocalWhites` + `useEffect([editor, biLocalAuto, base])`；失双值移除、新双值未着色加白、其它色保留；无变化同引用不循环；偏好 `localStorage['sudoku-board:bilocal-auto:v1']`，已有 white 即视为开启；再点双值/B 关闭并清 white；`恢复原盘` 关闭自动）；与高亮独立 | `strongTwoColorPlan(model, startCells?, pair?)`（`roots`/`nodes`/`colors`/`conflicts`）、`isStrongTwoColorActive(candColors, model, startCells?, pair?)`；`normalizeTwoPair`/`loadTwoColors`/`saveTwoColors`；`handleStrongTwoColor`（startCells = selectedCells 或 [selected]；不再清全部强节点）；`handleCandBrush` 在 `twoSlot` 激活时改 pair 并清 slot；`handleTwoSlot`；BoardCard `twoColors/twoSlot/strongStartCells` 传 toolbar/pinned；`twoChips` 在 sidebar infoRow / card tabsRow；`biLocalWhitePlan` + `syncBiLocalWhites` + `loadBiLocalAuto`/`saveBiLocalAuto`（`BILOCAL_AUTO_KEY='sudoku-board:bilocal-auto:v1'`）+ `handleBiLocalColor`（开启=设 auto+立即 sync；关闭=清 auto+全部 white）+ `useEffect` 自动重算 + `handleReset` 关自动；`biLocalActive = biLocalAuto || white>0` 传给 toolbar/pinned（含 `biLocalAuto` prop 供 note）；`candColors` 中 white/blue/orange/green/purple 都画 `SOFT`/`SOFT_DARK` 背景框；测试 run（起始格/多选/空/自定义/奇环/`biLocalWhitePlan`/`syncBiLocalWhites` 加白/留其它色/失双值移除/候选变化/无变化同引用/无双值清白/A-B chips）、classic（Mefr 起始格重根、绿/紫、skip）、UI `classic 双值格不覆盖其它候选色` + `classic 强关系双色`（无起始格提示/r1c4 2 个/多选 4 个/绿紫/高亮独立）+ `classic-mefr-strongcolor-760.png`；当前经典 **49/49 + 12 图** |
| 19 | **右侧栏卡片边距收紧，盘面再大一圈（手机更易看）** | “右边栏插件，卡片边距再小一点，这样盘面能再大一圈，手机上能看得轻松一点” | 右侧栏与聊天卡片共用 `BoardCard`：只在 `sidebarMode` 收紧（卡片/浮层不动）；外层 pane padding、卡片 padding/圆角、标题/meta/工具栏间距一起收，盘面自适应填宽/填高自然变大；固定 4 行工具条/选项格/不溢出不能破；改后必须看 420×700 与 760×760 侧栏截图与 `svg` 尺寸 | `SidebarBoard` pane `padding:'5px 4px 7px'`；figure `sidebarMode ? '7px 5px 7px' : '14px 16px 12px'`、`borderRadius sidebarMode?'12px':'16px'`；header `marginBottom sidebarMode?'5px':'9px'`；`renderMetaRow` hideTag 时 margin 5/padding 2–3；`toolbarBox.marginTop sidebar?'6px':'8px'`；实测 420×700 `360×342.8→394×390.8`、760×760 `700×428.8→734×476.8`；默认 `sidebar @760/420/360` 与经典 `classic sidebar 760/420/dark` 全过（截图 `classic-mefr-sidebar-420.png`/`760`、`sidebar-board-*`） |
| 17 | **快思考：确定性短回合本地直答，其余回落；不谎称、不静默忽略未支持项** | “产品分析和开发放后台，sudokuagent 放前台，快思考加快响应时间” / 用户选格 + 技巧名（三剑鱼、三数对）希望立刻出结果 | 前台 = 本地快路径 + 主模型慢路径；只有高置信度短回合（quote+已实现技巧短句；内置精确命令）才拦截；问句/长文/仅目录/未命中/选区不匹配/缺引用一律回落；inert 只文字无卡；混名句只应用命中项并明确“未命中：…”；只要有仅目录/unsupported 就整句回落；写命令硬校验失败本地报错不回落；技巧 apply 失败回落；撤销只在 live 恰为最近 apply 结果时自动，手工改过→本地说明；不读解、不剧透；日志 `fast-think-log.jsonl` 可查（mode/rule/ms/stateIds/why） | `lib/fast-think.mjs`（`classifyFastText`/`planFastTurn`/`findCurrentUserText`）+ `index.js`（`inject` 含 `commands`/`llm`；`ctx.on('llm/stream')`；`/sudoku-fast-think on|off|status`；`sudoku_fast_think` 工具）；会话：显式 on/off 优先，有数独状态自动开，无状态（含子代理）不拦；`findCurrentUserText` 要求末尾第一条非注入消息是 user（tool continuation/assistant-after-user/结构化 tool-result 不拦）；abort 直返；无 quote 写命令用 live/sidebar `stateId` 精确 base；`test/fastthink.test.mjs`；`npm test` 8 文件；`docs/product-fast-think-architecture.md` |

### 1.1 一句话需求 → 至少过一遍的 8 个泛化维度

看到需求先别写代码，先问：

1. **参考源**：这个“一样/像 X”的 X 到底是什么？实际运行版本在哪（node_modules 源码 / DOM / 截图 / 主题 token）？
2. **几何稳定**：同一控件换状态、换模式、换选中、缩放、窗口 resize 时，位置/大小/锚点会跳吗？
3. **布局稳定**：切换工具/选项/按钮/提示/反馈/加载态时，相邻区域（盘面、文字、滚动位置）会动吗？
4. **尺寸与断点**：手机紧凑 / 桌面宽松；最窄 320–360、420、760、1024+；横向和纵向都不溢出吗？谁先到极限谁铺满？
5. **模态与输入**：鼠标、触摸、键盘、滚轮/触控板、双指；键 = 点同一动作吗？输入框/IME/修饰键/长按/取消路径都处理了吗？
6. **入口与状态机**：同一功能有几个入口？同时出现合理吗？隐藏/关闭/刷新/陈旧标记/离开页面会清理吗？TTL 够吗？
7. **直接性**：有没有为了“简化”增加点击层级/二级菜单/弹窗？用户要的是更少视觉噪音还是更少直达操作？
8. **可逆与回归**：上一轮/下一轮需求是否冲突？能不能局部回退？有没有把旧测试/旧布局写死？

### 1.2 “凡是……就顺手检查……”速查

- 凡是**两个状态共用一枚按钮** → 断言切换前后 rect 逐像素一致；检查边缘 clamp 时是否被迫位移，并说明/测试例外。
- 凡是**工具栏/列表内容会变** → 固定行高/预留空间，断言切换前后高度、棋盘尺寸、相邻区域不变。
- 凡是**铺满/自适应** → 测“宽先到极限”和“高先到极限”两种情况 + 最窄/最宽断点 + 无横纵滚动。
- 凡是**悬浮/置顶/portal** → 检查体(z-index)必须高于宿主 mock 层（本项目用 `2147482999` 的假顶栏/whale 层）；检查 hit-test(`elementFromPoint`)、视口 clamp、滚动不跟随。
- 凡是**拖动控件** → 阈值(3px)、post-drag click 抑制(320ms)、`pointercancel`、越界 clamp、位置持久化、拖动中不误触发点击/选中。
- 凡是**支持键盘** → 先列“切工具键”（本项目 `Q/W/E/R` = 页签）再列“每 mode 的数字/清除键”；测输入框内不触发、修饰键/repeat 不触发、无选中时切工具是否合理、与鼠标结果字段（active/options/tag/selection）一致。
- 凡是**同一数据有多个入口** → 共享 source of truth 或显式互斥；测可见/隐藏切换、陈旧标记、恢复默认。
- 凡是**用户说“简单/一个按钮”** → 优先保持直排直达；若真想折叠进菜单，先说明层级成本或做可切换方案，不要默认做二级菜单。
- 凡是**桌面/手机不同** → 用断点/容器宽度测试两套密度（桌面大按钮 36/32/32；手机选项 40px 高、5/6 列两行网格、边界 2×2，页签/恢复 26）；`window.innerWidth>=1024` 也常作为桌面信号。
- 凡是**为了不换行而压缩按钮** → 触控目标不得小于 ~40px；允许换行时用**固定行数的网格**（保证选项区高度恒定），并断言行数、列数、按钮宽高、所有按钮落在选项区内。
- 凡是**反馈/保存/异步** → 检查是否会挤动布局（scroll anchoring）、失败/超时/重试、计时器清理、重复点击 busy 守卫；预留的反馈行必须有内容或改用已有固定行，不能留空行/空块。
- 凡是**“固定高度防抖动”** → 顺手检查该行空态是否可见；优先复用已有行/绝对定位；在 ui-check 里加空块审计（当前 `blankBlocks` 覆盖右侧栏 topbar+note 行）与“反馈不在 topbar”断言。
- 凡是**改文档/测试数量** → 一并更新 README、ui-check README、root README、skill、截图清单、pin/sidebar 计数；不做“代码已改、文档还说没有/不支持”。

## 1.3 快思考（sudokuagent）实现与测试落点（2026-12-21 晚补）

- **前台/后台分工**：前台 = 插件内 `llm/stream` 快路径 + 主模型；后台 = Agent Teams 独立会话（产品分析 `docs/product-fast-think-architecture.md`、文档、QA），不进 `llm/stream`、不改线上盘面、不阻塞用户回合。
- **命中矩阵**：quote+已实现技巧（活跃→apply+卡；inert→文字无卡；混名句部分命中+未命中提示；仅目录/选区不匹配/问句/长文→回落）；内置 `清理失效候选`、`全标候选`、`重标候选`、`填 rNcM=d`、`删除所选候选 d`(quote)、`撤销`、`下一步`（仅单数提示，不代填）、`检查`；写命令硬校验失败本地报错不回落；技巧 apply 失败/无单数→回落。
- **不变量**：`isLoopRequestShape`（frozen/purpose/sessionId/messages）→ 无状态 session（子代理）不拦；`findCurrentUserText` 末尾第一条非注入消息必须是 user（tool continuation 不拦）；透明注入（`<system-reminder>` 时间/技能目录/runtime）跳过，**终止型注入**（`background job`/`Background subagent … finished`/`Agent … sent a message:`/checkpoint）→ 返回空，不重跑旧快命令；abort 不回落无 chunk；quote 命令 base=quote.stateId，无 quote 写命令 base=读到 live/sidebar stateId（不用 `current` 选旧 reference）；撤销须 live === 最近非 restore apply 结果；`applyAction` 硬校验/新卡 fence/日志与工具路径一致；不读解、不剧透；日志只记 rule/stateId/ms/前 80 字。
- **测试**：`test/fastthink.test.mjs`（planner + fake Host `llm/stream`）；`host/backtrack/classic/vibe` fake ctx 已同步 tools=2、commands/on；`npm test` 8 文件；新增/改 GUIDE 断言在 `vibe.test.mjs`；真实 `sudoku_fast_think status/explain` 可用。改向导 `GUIDE` 时同步更新 `vibe.test.mjs` 的 needle（已含 `sudokuagent fast-think path`、`/sudoku-fast-think`、`fast-think-log.jsonl`、`inert:true`、`falls back to you`）。
- **坑**：`ctx.tools.register` 的 `output.schema` 不支持 `type: ['boolean','null']`（会激活失败：JsonSchemaError）；只写单类型或省略 nullable 字段、用 `additionalProperties:true`；`sudoku_fast_think` 返回值不能带 `undefined`（lossless JSON 校验）；`inject` 加服务后旧 fake ctx 测试会因缺 `commands`/`on` 崩——同步 fake ctx 与 tools 计数；`runFastTurn` 里 `findCurrentUserText` 若不过滤注入/续步会把后台通知或 tool continuation 当用户原话；**终止型通知不能当透明注入跳过**——否则 `background job`/子代理完成通知/`Agent … sent a message:` 触发的新请求会回退到更早的 user 文本，把已快思考过的命令再执行一遍（真实会话里这些通知是 user-role 消息：`Background subagent … finished`、`Agent … sent a message:`）；`explain` 用真实 reference 可 dry-run，不要为了测快路径去改线上盘面。

## 2. 闭环开发测试流程（本项目管理方式）

1. **还原现场/参考**：读真实源码（如 `mobile-adapt.ts` 的 `#dshRemoteWhale`）、现有 fixture、DOM 结构；不要凭记忆猜。
2. **列出不变量**：用数值写出来（rect 相等容差 ≤0.75；阈值 3px；抑制 320ms；TTL 3500ms；z 2147483000/2147482999；宽度 520–640；行高 36/32/32/18 vs 28/26/26/16；选项数 10/10/10/4；键盘 1–9/Backspace/Delete/0；失焦保持 `rootPointerRef` 600ms + `keepEditorState` 多选/多格/高亮非 0）。
3. **实现最小改动**，保持聊天卡/浮层/侧栏互不污染；新增开关用显式 `sidebarMode`/`largeControls`/`pinEditing`，不要全局改行为。
4. **写进 ui-check**（真实 React 19 + react-dom portal + esbuild + headless Chrome）：
   - `ui-check/run.mjs`：eval 采集几何/样式/滚动/快照/插入数据；跨状态流程写成 `runPinTest`/`runPinDesktopTest`/`runSidebarTest`/`runEditFlow`；桌面用 CDP `Emulation.setDeviceMetricsOverride` 1400×900。
   - `ui-check/checks.mjs`：每条都断言具体数值/字段，错误信息要能定位（给 before/after JSON、容差）；同时保留反例（拖动后 click 被抑制、输入框键盘不劫持、颜色模式数字忽略、侧栏激活不放浮层）。
   - `ui-check/harness-entry.js`：放真实组件需要的 stub（`insertBoardTag`/`inputActions`/`fetch`/topbar/React portal），`:root` 补 tokens；fixture 宽度用 `__renderPinnedCard`/`__renderSidebar` 参数。
   - 截图：静息 + 交互 + 置顶/收起/编辑 + 侧栏 760/420；用 `read_image` 看真实视觉（重叠、裁切、按钮大小、文字溢出），不要只看断言。
5. **跑全套**：
   ```bash
   cd dsh/plugins/sudoku-board
   npm test
   node ui-check/run.mjs
   node ui-check/run.mjs --self-test
   node lint.mjs examples/hint-H.json ../../../.browser/current-board-card.json --verbose
   ```
   期望基线（2026-12-19 末，默认 MaEw）：`PASS: 6 runs, 60 checks, 6 screenshots, 3/3 pin checks, 3/3 sidebar checks`；self-test 18/18；lint 0/0。当前（2026-12-21 晚）：默认仍 6/60 + 3/3 + 3/3；经典 `--classic` **49/49 + 12 图**（候选数着色背景框/双值归 K 不覆盖其它色/强关系双色起始格+A/B 两色/侧栏减边距/高亮保持）；`npm test` **8 文件全过**（含 `test/fastthink.test.mjs`）。
6. **泛化审计（关键防返工步）**：对照 §1.1/§1.2，把“同类未提需求”列成清单：
   - 同一控件其它状态/位置/断点/入口也测了吗？
   - 只改了移动端吗？桌面/宽容器呢？
   - 只修点击吗？键盘/触摸/滚轮/双指/取消路径呢？
   - 只测“有操作”吗？“无选中/空/隐藏/关闭/失败/重试/陈旧数据”呢？
   - 布局变化/反馈出现/按钮显隐会让相邻区域跳动吗？
   - 用户刚否掉的方案是否还残留（如 Tag 菜单）？文档/截图是否同步？
   能低成本补的检查当场补进 `ui-check`；补不了的写进文档“未验证/边界”并明确告知用户。
7. **部署与交付**：`plugin_manager set_plugin include:sudoku-board enabled:true`（确认 `applied`）；要求刷新页面；报告改了哪些、怎么验证、哪些未真机验证（触摸手感、真实宿主 topbar/侧栏 slot 等）；附截图/命令结果；更新本文档/README。

## 3. 代码地图与测试落点

| 文件 | 作用 | 本轮新增/重点 |
|------|------|----------------|
| `dsh/plugins/sudoku-board/client.js` | 全部 UI/逻辑（纯 CJS factory，可 `require('react-dom')`） | `BoardCard` 编辑/置顶/键盘/侧栏模式/抗失焦（`rootPointerRef`、`keepEditorState`、sticky `showToolbar`）；`renderPinnedBoard/Mini`；`renderEditorToolbar`（card 紧凑 vs sidebar 固定 4 行）；`SidebarBoard`（自适应/常驻工具条/大按钮/活跃标记）；`renderBoardSvg` 的 `fit` 可选；**classic 变体**：`variant:"classic"` + `givens`（锁定/加粗/`data-sb-given`）、3×3 宫粗线（`data-sb-box`）、用户填数强调色（`data-sb-user`）、六页签 填数/候选/着色/高亮/链/候选色（`R` 忽略）、给定格 action 全 no-op |
| `dsh/plugins/sudoku-board/reference/Mefr.json` · `seed/Mefr.json` | 经典数独 Mefr 参考/初始卡 | 仅 3×3 宫 + 23 给定（无解）；`seed` 初始卡 `@Mefr#f66219f4`；初始终局 0 候选、无 clues、紧凑 578×578 |
| `dsh/plugins/sudoku-board/index.js` | Host 路由/工具/guide + 快思考 hook | `inject` 含 `commands`/`llm`；`llm/stream` 快思考（`runFastTurn`/`executeFastDecision`/`synthesizeTextChunks`）、`/sudoku-fast-think`、`sudoku_fast_think`、`fast-think-sessions.json`/`fast-think-log.jsonl`；guide 说明侧栏/浮层互斥、浮层内编辑、快路径边界与回落 |
| `dsh/plugins/sudoku-board/lib/fast-think.mjs` | sudokuagent 快思考纯 planner | 命令/技巧分类、问句/混名/inert 判定、`findCurrentUserText` 注入/续步守卫；无 fs/网络；`test/fastthink.test.mjs` 覆盖 |
| `dsh/plugins/sudoku-board/ui-check/run.mjs` | 浏览器流程与截图 | `runEditFlow`（键盘等价）、`runPinTest`（760/420：按钮对齐/拖拽/缩放/浮层编辑/侧栏抑制）、`runPinDesktopTest`（1400×900）、`runSidebarTest`（760/420/360：自适应/固定行高/大按钮/常驻工具条）、`Emulation` 桌面段 |
| `ui-check/checks.mjs` | 断言 | `checkEdit` 键盘段；`checkPin` 新增 zoom/tag 直排/按钮拖动/no-jump/侧栏抑制；`checkPinDesktop`；`checkSidebar` 自适应/固定尺寸/按钮尺寸/常驻工具条/标记/隐藏 @tag/单行顶栏/`blankBlocks` 空块审计/反馈在 note 行 |
| `ui-check/harness-entry.js` | 真实 React harness | fake topbar z=2147482999；pin fixture 带 keyed scroller；`__renderSidebar` width；`sidebar-active` 标记由真实 `SidebarBoard` 写入 |
| `README.md` / `ui-check/README.md` / root `README.md` | 使用/测试/设计文档 | 同步按钮样式、浮层拖/缩/编辑、侧栏自适应/常驻/互斥、抗失焦、候选色背景框/双值归 K 不覆盖其它色/强关系双色起始格+A/B 两色/高亮保持/侧栏减边距、49/49 + 12 图、3/3 计数、截图 |
| `.agents/skills/sudoku-coach/SKILL.md` | 运行期 agent 指南 | 浮层/侧栏/键盘/互斥说明 |
| `.agents/skills/sudoku-board-dev/SKILL.md` | 本文件 | 需求模式库 + 泛化闭环 |

### 3.1 常用命令与检查

```bash
# 纯逻辑/宿主/几何单测（client + host + backtrack + classic + lint）
cd dsh/plugins/sudoku-board && npm test
# 真实浏览器 UI 检测（约 2–3 分钟）
node ui-check/run.mjs              # MaEw 回归：6 runs / 60 checks / 3-3 pin / 3-3 sidebar / dark
node ui-check/run.mjs --classic    # 经典 Mefr：49 checks + 12 截图（card/edit/colour-highlight/links/candcolour/bilocal/strongcolor/sidebar/pinned/dark/vibe-autoref + 2 项失焦 + 双值格（候选色）/双值不覆盖其它色/强关系双色（起始格+A/B 两色）/高亮保持）
node ui-check/run.mjs --json
node ui-check/run.mjs --spec ../../../.browser/current-board-card.json --width 760
node ui-check/run.mjs --self-test
# 盘面 lint
node lint.mjs examples/hint-H.json ../../../.browser/current-board-card.json --verbose
# 重载插件（让新 client.js 生效；用户需刷新页面）
# plugin_manager set_plugin { target: 'include:sudoku-board', enabled: true }
```

### 3.2 UI 检测器读图与数据

- 截图输出 `artifacts/ui-card/`：静息 6 张 + `interactive-toolbar-760/420.png` + `pinned-board-760/420.png` + `pinned-board-mini-760/420.png` + `pinned-board-edit-420.png` + `sidebar-board-760/420.png`。
- 每轮必看至少：`pinned-board-420.png`（按钮/标签/缩放/对齐）、`pinned-board-mini-420.png`（鲸鱼按钮样式）、`pinned-board-edit-420.png`（浮层内编辑）、`sidebar-board-760.png`（大按钮/竖向铺满）、`sidebar-board-420.png`（紧凑/横向铺满）。
- 断言数据全在 `--json` 的 `report.pin` / `report.sidebar`；失败时先看具体字段的 before/after。

## 3.3 重构与性能（本轮实战）

用户反馈“今天都是补丁的方式增加代码，重构砍 1000+ 行、保持功能不变、性能提升”时的可复用方法：

1. **先确认安全网**：`npm test` + `node ui-check/run.mjs` 全绿再动手；别在红灯时重构。
2. **按功能块重写，不逐行微调**：先工具条/顶栏/浮层/侧栏/BoardCard 这类补丁堆叠最多的大函数；每块替换后立刻 `node --check` + `npm test`（秒级），整块完成跑一次全量 UI（约 2.5 分钟，放后台别空等）。保留所有 `data-sb-*` 属性、文本、可选字段语义与边界文案，测试基本无需改。
3. **抽公共件**：`PILL` 基础按钮样式、`tagButton()`（meta 顶栏与置顶标签栏共用）、选项/清除按钮工厂、缩放按钮/标签栏/行容器；同一组样式只写一次。
4. **压掉重复逻辑**：`BoardCard` 的反馈/拖拽/长按/键盘/渲染分散在多个 effect/闭包里 → 合并成少量 `useCallback`/ref 驱动的辅助；`SidebarBoard` 的 ResizeObserver/心跳/加载错误态压缩；解析器保留校验但合并重复分支。
5. **性能点（有实际收益再写）**：
   - 大子树 `useMemo`：`renderBoardSvg` 纯函数 + 稳定 cell 回调（ref 转发），使 hover/focus/切工具/反馈/置顶状态变化不再重建盘面 SVG；
   - 全局监听只挂一次：keydown 用 `keyHandlerRef` 存最新 handler，effect 依赖 `[]`，不随每次编辑重订阅；
   - 共享样式对象/工厂减少每渲染分配；
   - 同文件重复 UI（聊天卡、侧栏、置顶浮层）走同一 helper，别三份复制。
6. **度量**：`wc -l` + `wc -c`（本轮 3343→2335 行，−1008；154,783→131,852 bytes）；`git diff --stat` 核对；重构期间只改 `client.js` 时，测试不用改是最强保证。
7. **收尾**：全量测试通过 → 更新 README/skill 实现说明 → `plugin_manager set_plugin` 确认 applied → 提交推送 → 告知刷新。

**坑**：重写 `renderClues` 的坐标分支时左右边位置用错（右侧 clue 用成 leftMain）→ glyphs 检查 43/53 失败；任何 `x/y` 公式重写后逐边核对，别只跑单测（单测不覆盖 UI 特效/坐标）。保持 `data-sb-tool-hint` 等属性**不出现**（`undefined` 属性也算出现，Node 树测试用 hasOwnProperty 会抓到）。

## 4. 踩坑与经验（避免重复）

- **harness 视口固定 1000×1300**：测 1024+ 桌面必须 `Emulation.setDeviceMetricsOverride`（1400×900），完事 `clearDeviceMetricsOverride`；`window.innerWidth` 在 1000 时不会走桌面分支。桌面断言用实测宽度（fixture 得 566px）不要写死 568。
- **localStorage 每次 render 清空**：`__renderPinnedCard`/`__renderSidebar` 会清；测 `sidebar-active` 需在 render 后手动 set + 发事件；测 SidebarBoard 真实写入直接读 marker。
- **portal 点击在 root 外**：`onDocPointer` 必须忽略 `[data-sb-pin]` 内部，否则浮层工具条/菜单一点就失焦关闭；`elementFromPoint` 用来验证 z/命中。
- **拖拽与点击**：合成 PointerEvent 不会自动触发 click；测试要显式 `btn.click()` 验证 post-drag 抑制；真实浏览器先 pointerdown 后 click 的时序已由 suppress window 模型覆盖。`pointermove` 阈值 3px、`pointercancel` 不设 suppress。
- **点击/选中/浮层**：收起/展开/选中要清理 `selected/focused/pinEditing/pinFeedback/resetArmed`；`clearPin` 与 `sidebar-open-changed` 要同步清面板状态；tag 反馈在浮层用独立 `pinFeedback`，避免卡片 meta 行高度变化触发 scroll anchoring 把 `scrollTop` 挤动（曾让“记录不滚动”断言失败）。
- **固定行高/自适应**：flex 子项要显式 `flex:'1 1 auto'; minHeight:0`，其它行 `flex:'0 0 auto'`；选项按钮 `flex:'1 1 0'; minWidth:0; maxWidth` 才不换行；SVG `height:100%; width:100%; preserveAspectRatio="xMidYMid meet"` + `viewBox` 才能两个方向都不溢出；figure/board wrapper 的 border/padding 计算 content box 要用 rect-6（1px border + 2px padding 各边）。
- **按钮精确对齐**：展开按钮放 wrapper（position:fixed）绝对定位 `top:0;right:0`，而不是放进带 border/padding 的 frame 里再靠 4px 估算；mini 定位 `left=anchor.x-34, top=anchor.y`，二者都从同一 anchor 推导。
- **文本/高度变化**：反馈行、tool tip、note 行若在流内出现会改高度；右侧栏固定 note 行；浮层反馈单独一行但在固定定位层里，只影响浮层自身高度（不影响聊天 scrollTop）。
- **尺寸单位**：`getBoundingClientRect` 用保留 2 位；tolerance 0.75（同像素对齐）/1.5（clamp 后）合理；不要对字体宽度做刚性像素断言。
- **不要写死旧约束**：如“置顶宽 ≤420”仅移动端；桌面 520–640。更新断言时同步文档的“限制/未验证”。
- **用户否定过的方案**：Tag 菜单已删除；不要从历史提交里再带回来。键盘是“加功能”，不是替代点击；三个 tag 按钮保留。
- **commit/仓库**：`.browser/`（浏览器本地态）、`node_modules/`、`__pycache__`、`dsh/plugins/sudoku-live/public/`（已停用的第三方镜像资产）不入库；其余源码/测试/文档/截图可入库；仓库默认 Private（含题面/解答资产），用户明确要求再公开。

## 5. 交付前最后 30 秒自查

- [ ] 用户原话里的每个词都有落点？参考对象已从真实源码确认？
- [ ] 所有状态切换：按钮不跳、盘面不变、滚动不跳、不回原卡？
- [ ] 移动/桌面/窄/宽/无选/各工具/键盘/鼠标/触摸/取消/失败/重试都覆盖或明确说明未验证？
- [ ] 同一功能的多个入口（侧栏/浮层/卡片）关系明确且测试（互斥/共享/恢复）？
- [ ] 用户否掉的方案已删除、文档未残留？
- [ ] `npm test` + `ui-check` + `--self-test` 通过；截图看过了；计数/文档/README/skill 更新？
- [ ] `plugin_manager` `applied`，告知用户刷新页面，并如实说明真机触摸/宿主 UI 未验证点。

- **移动端右侧栏抽屉用 transform 滑出屏幕**（不是 display:none）：只判断 rect 宽高 + display/visibility 会把已关闭的抽屉误判为可见，sidebar-active 心跳一直有效 → 聊天悬浮按钮被永久抑制。`visibleNow()` 必须再判视口相交（`rect.right <= 0 || rect.bottom <= 0 || rect.left >= innerWidth || rect.top >= innerHeight` 为不可见）并排除 `[aria-hidden="true"]` 祖先；隐藏后 1s 内清 marker/广播，悬浮按钮恢复。
- **悬浮盘触发太敏感 + 边界闪烁（pin 判定，2026-12-21 用户反馈）**：旧逻辑 `br.top` 只在 `vp.top + 8` 单阈值切换 → 盘面刚被遮住一点就弹浮层，用户要求“遮住 80% 再弹出”；且聚焦/悬停时 pin 会把卡内工具条隐藏（卡片高度变化），在滚动到底/scroll anchoring 时会把 board top 推回阈值另一侧，形成来回闪烁。修复：**按遮住比例 + 滞回**——`hiddenRatio = (vp.top - br.top) / br.height`；未 pinned 时 `hiddenRatio >= PIN_TRIGGER_RATIO(0.8)` 才进入，已 pinned 时只有 `hiddenRatio < PIN_RELEASE_RATIO(0.6)` 才释放（20% ≈ 80–120px 滞回，覆盖工具条显隐位移）。`ui-check` 的 pin 流程改为按 covered ratio 采样：74% 不 pin、88% pin、60–80% 带内连续保持 1（不闪）、52% 释放、释放后在 70% 不再 pin（无 flicker）、90% 重新 pin、回顶 0。
- **portal 浮层内按钮点击 → 卡片失焦清选区/工具条消失（2026-12-21 用户反馈）**：浮层在 `document.body` portal，工具按钮不在 `figure` root 内；真实点击把焦点从卡片移到 portal 按钮，触发 figure `onBlur(relatedTarget=button)`，旧 `onRootBlur` 用 `root.contains(relatedTarget)` 判 false → `setFocused(false); clearSelection()`；`renderPinnedBoard` 只在 `opts.editing && selCells.length > 0` 时渲染工具条 → 点“多选”后选区被清空、工具条整条消失（而 harness 用程序化 `.click()` 不迁移焦点，之前测不出来）。修复：`onRootBlur` 额外认 `relatedTarget.closest('[data-sb-pin]')` 及 600ms 内浮层内 pointerdown；`renderPinnedBoard` 的 frame pointerdown 通知 `onPinPointerDown`；`handleMultiToggle` 反馈走 `Boolean(pin)`/浮层内文案。测试必须在点按钮前 `button.focus()` 模拟真实焦点迁移，再断言 `aria-pressed`、多选态、选区数、工具条仍在、第二格加选、Escape 后浮层仍在但工具条关闭；另把“程序化 click 不迁移焦点”写进测试注意事项。
- **候选数着色是背景色小方框 + 双值归 K（不覆盖其它色）+ 强关系双色（起始格 + A/B 两色）+ 侧栏减边距（2026-12-21 晚用户连续反馈）**：用户先说双值格白框，再更正「应该是候选数着色…属于着色的逻辑」，再说「候选数着色，应该是一个带背景颜色的小方框」，再要求「双色强关系网…需要指定起始格子，以及用哪两种颜色」，又说「有其它颜色的格子，双值格就不要再覆盖了」，最后「右边栏插件，卡片边距再小一点…手机上能看得轻松一点」。坑：① 把 `双值` 放进高亮页签——错，它是候选色注解（`candColors` white），必须放 K，写快照/不改 stateId，与高亮独立；高亮保持 11 选项（1–9 + XY + 清除），B 只在 K 生效。② 候选色仍用字色——错，全部改**背景色小方框**（`rect[data-sb-cand-box]` + `data-sb-cand-box-color`；浅色 `SOFT` 底 + 深字、暗色 `SOFT_DARK` 底 + 浅字；白框恒白底深字保留 `data-sb-bilocal-box`/`data-sb-bilocal`；高亮压在框上字保可读色 + 框描边 accent）。③ **双值必须跳过已有其它候选色的候选**（`biLocalWhitePlan.target/skipped`；不要把 `skipped` 也涂白；反馈报「保留未覆盖」）；但 **双色网内要覆盖**（否则白框/旧色会让交替网断裂）；两者的区别要想清。**双值响应式**：别只做一次性静态写入——开启后必须用 `syncBiLocalWhites` 随候选/填数变化自动重算（失双值移 white、新双值未着色加白、其它色保留、无变化返回原引用避免 useEffect 死循环）；自动偏好存 localStorage，已有 white 视为开启；`恢复原盘` 要关自动；`双值` 再点/B 关闭自动并清 white；开启反馈/note 要含「自动」（`classic 双值格（候选色）` 依赖 `白色背景方框`，自动 note 要写「双值格自动白色背景方框已开」）；测试需真实切到候选模式关/开候选验证（`r3c2:7` 关→2 旧白框消失；`r2c1:7` 开→自动白；恢复→原白框回来）。④ 双色**没有起始格就不能涂**（无选中→反馈不改盘；只涂含起始格强关系候选的连通分量；多选=多个起点并集）；默认两色 **蓝+橙**（不是蓝+红）；A/B 色块必须放信息行/页签行，**不要加进 K options**（K 必须保持 12 项，否则手机 6×2 选项格/固定 4 行高度被挤破）；A/B 不可同色、不可 white、点 A/B 再点色块、同色互换、存 localStorage；`双色` pressed 要按**当前选中起始格 + 当前 pair** 计算（别忘把 pair 传进 `isStrongTwoColorActive`，否则自定义绿/紫后 pressed/note 错）；再点只删该网 A/B（旧实现会清全盘强节点，已改）；不同起始网可并存；奇环照上色但报 `conflicts`。⑤ 侧栏减边距只动 `sidebarMode` / `SidebarBoard`（卡片与浮层不动）；一起收 pane padding、卡片 padding/圆角、标题/meta/工具栏间距；改完必须重跑 `sidebar @760/420/360`（固定 4 行、无溢出、fillsWidth/fillsHeight）和经典 `sidebar 760/420/dark`，并目检 `classic-mefr-sidebar-420.png`（420×700 盘面 360×342.8→394×390.8）。
- **高亮被选空格/多选清掉（2026-12-21 晚用户反馈）**：「多选的时候高亮不要被消除掉，只有下一个高亮、填数、选择已填数等明确切换关注数字的行为才消除高亮」。修法：删掉 `highlightForCells`/分派清高亮；`autoHl` 只对已填/填数/清值响应；`selectCell` 只对已填格显式切；Escape 不再清高亮（只清选区/多选）；`0`/清除清；`handleHighlight` 认 `'bilocal'`。测试要把旧的「选空格清除」断言改成「选空格保持」，并补多选加空/取消/点已填/Escape/0 用例；否则会按旧文档误判回归。
- **blur / 点外部清掉高亮/多选（2026-12-21 下午用户反馈）**：聊天卡片/置顶浮层里点工具条（尤其「多选」）或在输入框打字/点卡片外，`figure` 失焦会走 `onRootBlur`/`onDocPointer` 的 `clearSelection()`；Safari/WebKit 点按钮时还会先以 `relatedTarget=null` 触发 blur（click 尚未落地，选区已被清）。修复：① `rootPointerRef` + 600ms——卡片内任意 pointerdown（格、工具选项、「多选」、tag）后的 blur 直接 return（内部焦点移动）；② `keepEditorState = multiMode || selectedCells.length>1 || highlightDigit!==0`（显式 H+数字、点已填格自动高亮、XY 都算）——`onRootBlur`/`onDocPointer` 在非侧栏且为真时保留选区/多选/高亮；`showToolbar = alwaysShowToolbar || (!pin && (focused || hovered || multiMode || selectedCells.length>0 || highlightDigit!==0))` 使工具条 sticky；③ `onDocPointer` 改为 blur `document.activeElement`（工具条按钮）而不是只 blur root；④ 置顶浮层点外仍 `setPinEditing(false)` 收工具条但保存状态，下次点浮层格重开工具条继续多选；⑤ 侧栏 `sidebarMode` 仍点外 `clearSelection()`；普通空格单选仍按旧行为清（回归对照）。测试：`classic 多选失焦`（选 r2c1 → 多选 pointerdown + `figure.blur()`（Safari 式 `relatedTarget=null`）→ 选区/工具条保留 → 点 多选 → 点外部保持 多选/r2c1/工具条 → 加选 r2c2 → Escape 清；对照普通空格单选 r1c3 + blur 清）、`classic 高亮失焦`（H+4、选已填 r1c1 自动高亮 5、H+X 的 XY 在 blur/点外部后保持，0 清；探针跑在自动消候选前并恢复焦点）。注意：程序化 `.blur()` 不带 `relatedTarget`，正好模拟 Safari 的 `blur(null)`；真实 Safari 未真机验证。

- **DSH token 不要臆造**：右侧栏外层背景必须用真实 DSH token `--dsw-alias-bg-base`（light `#ffffff` / dark `rgb(21,21,23)`；app frame/右栏实际使用它）。`--dsw-alias-bg-primary` 在 DSH 中不存在；旧 harness 自造了它，导致暗色下侧栏外边缘一直是 `#f4f6fa` 白框却全绿。修复：`SidebarBoard` 用 `useDarkTheme()` + `var(--dsw-alias-bg-base, …)`；harness 同步真实 token 并删除伪造项；`--classic` 加「sidebar 420 dark」断言 outer edge `rgb(21,21,23)` / figure `rgb(25,33,44)` / board `rgb(15,21,29)`、无白/浅色、无溢出，截图 `classic-mefr-dark-sidebar-420.png`。凡新增表面/依赖宿主的颜色，先在 DSH 真实 theme 源（`dsh-client-ui-theme/src/styles/design-platform.css`）核对 token 是否存在，再决定 fallback。
- **主题换肤（棋盘/面板深浅色）**：DSH 用 `body[data-ds-dark-theme]`（host `html.style.colorScheme`）表达解析后的暗色；客户端用 `useDarkTheme()`（body/html MutationObserver + `matchMedia` 回退）驱动 **SVG** 重绘（`renderBoardSvg(..., {dark, theme})` 用具体 hex，检查器/单测都读属性），**chrome** 用 `THEME_CSS` 的 `--sb-*` CSS 变量（`body[data-ds-dark-theme]` 覆盖）即时换肤，避免把主题参数穿进每个 inline style。填充色存储仍是浅色 hex（`SOFT`/`REGION_SOFT`），渲染时 `fillForTheme(hex, dark)` 映射深色变体、自定义浅色 `mixHex(...,'#0f151d',0.66)`、白→空盘底色，偏亮填充用 `inkForFill` 自动切深色墨；边框/框架 `strongForTheme` 提亮。注意：色值参与 `stateId` 哈希，换色后同一盘面 stateId 会变（旧快照仍能按旧 ID 读取）。深色验证在 harness 里给 `body` 加 `data-ds-dark-theme` 并镜像 DSH 暗色 token，检查 81 格填充/文字/提示/网格/边界/外框/背景与对比度并存 `dark-mode-760.png`。

## 6. 经典数独（`variant:"classic"`，Mefr）适配要点（2026-12-20）

> 复杂数独辅助工具（自动候选/单数、撤销、假设分支/强制链工作台、候选条、移动端 bottom sheet、标注进快照）的竞品调研与设计见根目录 [`docs/complex-sudoku-assist-design.md`](../../../docs/complex-sudoku-assist-design.md)；完整面板实现后被用户嫌复杂已回退，**最终只保留 5 个精简工具**（高亮/着色/候选色/强弱链/多选）并已实施；设计文档其余项不要继续按原样堆。

- **数据**：Mefr = 标准 9×9 Sudoku（3×3 宫 + 23 给定，无外围提示/额外约束，唯一解）；`reference/Mefr.json` 只给 3×3 区域 + givens（**不含解**）；`seed/Mefr.json` 初始卡 `@Mefr#f66219f4`；`lint.mjs` 已支持经典。
- **卡片/哈希**：`variant:"classic"`、`givens` 仅在非空时参与 `computeState` 哈希 → 旧 MaEw stateId 全不变；快照/live state/current-card 携带 `variant`/`givens`；`snapshotToCard` 把 givens 放回 `givens`、`values`/`new` 只留非给定；`newCells` 不含给定。
- **UI 不变量**：给定锁定必须同时在 `applyEditorAction`（含 `givens` 跨 action 传递）、键盘/`runAction` 过滤、toolbar 禁用、`normalizeEditorState` 草稿还原四处实现；**普通键入不是 `fresh`**（沿用 MaEw：`fresh` 只来自 base/草稿的 `new` 预标记），经典用户填数靠 `model.variant==='classic' && !isGiven` 走蓝色 `data-sb-user` 样式；`newCells` 仍只取 `fresh`。
- **工具条**：经典生成 `digit`/`candidate`/`color`(着色)/`highlight`/`link`/`candcolor` 六页签（仅 `border` 隐藏），`changeMode`/keyboard 对 `R` 短路；`Q/W/E/H/L/K` 正常；经典给定选中时数字/候选/清除 disabled（`lockedSelection`），**无选中时数字选项必须保持 enabled（点击 no-op）**、只有清空 disabled——曾把 `!editableCount` 直接当 disabled 导致 MaEw 静息态选项也变灰，已修。侧栏 note 经典用 `快捷键 Q/W/E/H/L/K 切工具`。
- **辅助标注（高亮/着色/候选色/链条/多选，2026-12-20 晚）**：
  - `高亮 H`：`highlightDigit` 仅视图、**唯一状态**：`0` / `1–9` / `'xy'`；`renderBoardSvg` 画 `path[data-sb-highlight]`（value/candidate/xy）与 `path[data-sb-highlight-ring]`，候选数字用 accent + 800；XY 对未填且候选数恰为 2 的格画 tint+环、该格两个候选 accent；用 `<path>` 不用 `<rect>`，保持 81 fill / frame / outline 的 rect 计数断言不变。高亮页签 **11 选项**（1–9 + XY + 清除；`highlight:bilocal` 已删）。**双值格**不再属于高亮：见 `候选色 K` 的 `candcolor:bilocal`（white 候选色）。**高亮保持（2026-12-21 晚起）**：`selectCell`/拖选/长按不再用 `highlightForCells` 清高亮；`selectCell` 仅对已填格显式 `setHighlightDigit(digit)`；`autoHl` effect 只在 `selectedValueDigit` 非 0（选已填/填数）或所选格值从有→无（清值/撤销，回 `patternOrZero`）时改状态；选空格/多选/取消/Escape 均保持。`runAction` 的 `fill` 显式 `setHighlightDigit(action.digit)`；`handleHighlight(0)` 清高亮+选择；`handleHighlight('xy')` 切换；`X` 键切 XY；`B` 键在 K 模式切双值；`0`/清除是唯一清高亮入口（Escape 只清选区/多选）；浮层/卡片共用。**抗失焦（2026-12-21 下午）**：高亮激活（`highlightDigit !== 0`，含自动高亮/XY）时 `onRootBlur`/`onDocPointer` 不清选区、`showToolbar` sticky；`keepEditorState()` 同时认 `multiMode` 与 `selectedCells.length>1`。
  - **置顶浮层标题条**：`renderPinnedBoard` 在 frame 内、board 前放 32px `[data-sb-pin-head]`（`编号 …`），按钮仍 `position:absolute; top:0; right:0` 于浮层 wrapper；盘面从 `frame padding 4 + head 32` 下方开始 → 按钮不盖任何格（测试断言 `toggleOverlapsCells===false`、`toggleRect.bottom <= boardRect.top`）；收起 mini 与展开按钮仍共享右上角锚点、no-jump 不变。默认高度增加 32px，MaEw pin 初始 overlay 仍 ≤ 62% scrollport。**点外失焦**：`onDocPointer` 对浮层外点击仍 `setPinEditing(false)` 收工具条，但 `keepEditorState()` 为真时不清选区/多选/高亮；下次点浮层格重开工具条并继续多选。
  - `着色 E`：经典放开 `color` 页签与 `applyEditorAction({type:'color'})`（给定也可涂）；Host classic 校验忽略其规则含义；`fills` 属于盘面状态、参与 computeState，所以格子着色会改 stateId（与既有 MaEw 一致）；候选色/链才是另一个层级（不改 stateId，见下）。
  - `候选色 K`：`editor.candColors`（`{cell:{digit:name}}`，标准色名 + `white`）；每个候选 `text[data-sb-cand-color]` + 命中层 `rect[data-sb-candidate-hit]`。**渲染为背景色小方框**：任何候选色（含 white）→ `rect[data-sb-cand-box]` + `data-sb-cand-box-color`，浅 `SOFT[name]` + 字 `#16202c`、暗 `SOFT_DARK[name]` + 字 `#f8fafc`、白 `#ffffff` + `#16202c`；白框另带 `data-sb-bilocal-box`/`data-sb-bilocal`；高亮压在带框候选上：字保可读色（白+高亮仍 accent）+ 框描边 accent（浅 `#0b4fbd`/深 `#93c5fd`）；未知色名 fallback `CAND_COLOR_INKS`。`withCandColor` 同色取消；`pruneEditorAnnotations` 剪枝；不改 stateId。**`双值`**（`candcolor:bilocal`，K 内 B 键）：`biLocalWhitePlan(model, candColors)` → `target`（未着色+已 white）/`skipped`（已有其它色，**不覆盖**）/`whites`；只给 target 设 white；`biLocalActive=countCandColorName(candColors,'white')>0`；再点删全部 white；反馈报「N 个已有其它候选色，保留未覆盖」；全部已有其它色→不改盘。**`双色`**（`candcolor:two`，默认 pair `DEFAULT_TWO_COLORS={a:'blue',b:'orange'}`）：`strongUnitsForModel`（行/列/box 或同色组）→ `strongRelationGraph`（同格恰 2 候选 bivalue 边 + 同数字共轭边）→ `strongTwoColorPlan(model, startCells, pair)`：只保留含 `startCells` 强关系候选的连通分量（`roots`），排序 BFS 交替 `pair.a/pair.b`，`conflicts` 同色强边 key；`isStrongTwoColorActive(candColors, model, startCells, pair)` = 该网所有节点都是 pair 两色；`handleStrongTwoColor`：startCells=selectedCells 或 [selected]；无起点/无强关系→反馈不改盘；active→只移除该网 pair 两色；否则把该网节点写 pair 两色（网内覆盖，含白框/其它色；网外与其它起始网保留）；反馈带起始格 + A/B 中文名 + 计数 + 奇环；`handleCandBrush` 在 `twoSlot` 激活时改 pair（同色互换、saveTwoColors、清 slot），`handleTwoSlot` 切 A/B；`normalizeTwoPair`/`loadTwoColors`/`saveTwoColors`（`localStorage['sudoku-board:two-colors:v1']`）；`twoChips` 渲染 `[data-sb-two-slot]` 在 sidebar infoRow / card tabsRow（**不是 options**，K 仍 12 项）；`normalizeCandColors` 始终允许 `white`；`lib/vibe-ops.mjs` 仅 `candColor` op 放行 `white`。
  - `链 L`：候选端点，**直接点候选数字**（`onSelectCandidate` 在 `mode==='candcolor'||mode==='link'` 时挂载；`handleCandidateTap` 分派给 `handleLinkCandidate`；点格子空白只提示不建链）。`editor.links` `{from:{cell,digit},to:{cell,digit},kind}`，端点可同格不同数字或不同格同数字（`linkEndpointId`/`linkPairKey` 按候选 id 去重；`normalizeEditorLinks` 同规则校验）。工具栏 4 按钮 `linkkind:strong|weak|auto` + `link:clear`（`linkKind` 状态默认 `'auto'`）；`linkRelation` 返回 `{strong, weak, kind, sameCell, positions/candidateCount}`：同格=任意两候选 weak、恰 2 候选 strong（同格 2 候选）；不同格=同数字 peer，共享行/列/宫（混沌完整同色组）恰 2 位置 strong。`addEditorLink(editor,model,from,to,requestedKind)`：`auto` 取 relation.kind；`strong` 不满足即返回错误说明（不画）；`weak` 恒允许；重复 pair 拒绝。交互：起点 `linkFrom` 蓝环；点第二候选加链并前移；点起点取消；与起点无关的候选把起点移过去（方便另起链）；`0`/清除清空。渲染：强 `#0b4fbd` 实线 3.2，弱 `#c7771b` 虚线 `6 5` 2.3，端点圆点；`data-sb-link-from/to` 为候选 id（`r1c4:3`）。候选被删/被填自动剪；不改 stateId。UI 测试要同时覆盖：自动同格 2 候选强链（同格不同数字）、手动弱链、手动强链、非共轭强链被拒并解释、0 清除。
  - `多选`：信息行 `[data-sb-multi-toggle]` 开关；`multiModeRef` 控制拖框（`handleCellPointerDown` 里 `multiModeRef.current && !pin` 分支，`cellFromPoint` 经 `elementFromPoint` 命中 `[data-cell]`/`[data-sb-candidate-hit]`，移动后 `rangeCells(anchor,target)`，松手抑制尾随 click；SVG `touchAction:'none'`）；`selectCell` 在 multi 下点已选格且是最后一格时保持 multi 空选区（不退出模式）；Escape 清选择并退出（保留高亮）；原有 Ctrl/Shift/长按通道保留。浮层内禁用拖框（与拖动面板冲突），但点选多选仍可用。**失焦保持（2026-12-21 下午）**：多选开启 / 多选多格 / 高亮激活时，点卡片外或 blur 不清选区、不退出多选（`keepEditorState`）；Escape 仍清选区并退出（高亮保留）；普通空格单选点外/失焦仍清。选空格/多选加选/取消不清高亮（2026-12-21 晚，见行 17）。
  - **快照/恢复**：`makeSnapshot` 在有内容时写 `links`/`candColors`；`edited` 在只改标注时也为 true，但 `stateId` 不变；`snapshotToCard`/`buildLiveStateFromSnapshot`/draft `normalizeEditorState`/`parseSpec` 四处都要透传；`lint.mjs` KNOWN_KEYS 加 `links`/`candColors`；`stateId` 哈希**不含**两者（board 颜色 `fills` 仍含，经典着色改 stateId 是预期）。
  - **填数自动消候选**：放在 `applyEditorAction` 的 `fill` 分支（不是 `runAction`），所有填数入口（点击/键盘/多选 `reduce`）天然一致；`editor.variant`（`createEditorState`/`normalizeEditorState` 写入、`applyEditorAction` 保留）区分经典（行/列/宫）与混沌（行/列 + 同色区组，**不加 3×3 宫**）；同格候选先删；`runAction` 外层再 `pruneEditorAnnotations` 清候选色/链。测试要覆盖：混沌行/列清、同色组清、不按宫清；经典行/宫清、无关保留；旧 state 不被 mutate；UI 填 r3c3=7 清 r3c1/r3c2 的 7 与 r3c3 的 4。
- **渲染**：`renderBoardSvg` 在 9×9 网格后加 4 条 `data-sb-box` 线（v3/v6/h3/h6，坐标 x0+3*62 等，2.2px，`theme.box`）；经典盘 `clues:null` → viewBox `0 0 578 578`；给定 `data-sb-given` 深色 800；用户填数 `data-sb-user` accent+stroke；`data-sb-new` 仍只给 `entry.isNew`。
- **Host**：`validateSnapshot` 的 `classic` 由 reference.variant 或 snapshot.variant 判定；无 reference 时回退 `STANDARD_BOXES` 3×3 宫；给定缺失/被改报错；**跳过颜色/边界/和值**（颜色/边界是自由标注）；`backtrack` 自动选最近无错 tag 时用 `currentPuzzleForBacktrack()` 按题隔离（刚写的 current-card → 最新快照 → sidebar seed），显式 id 跨题；guide/工具描述同步。
- **技巧脚本/快思考（2026-12-21）**：`lib/techniques-catalog.mjs`（目录：id/en/zh/aliases/tier/tutorial/summary/detector）、`lib/techniques.mjs`（`buildBoard`/`resolveTechniques`/`detectTechnique`/`matchTechniques`/`findAllTechniques`/`parseVibeQuote`/`makeOps`；30 detectors）、`scripts/techniques.mjs`（CLI：`list/show/resolve/detect/match/find`；`match` 自动从 `--text` 的 `[cells@Puzzle#stateId]` 读 `references/<stateId>.json` + 选区；返回 `ops` 可给 `apply`）；`test/techniques.test.mjs` 入 `npm test`（现 8 文件，含 fastthink）；**快路径** `lib/fast-think.mjs` + `index.js`（见 §1.3）；`docs/sudoku-coach-techniques.md` 是目录/译名/契约/覆盖/限制的权威文档。**惰性数组**：naked/hidden 2/3/4 数组与 hidden-groups 的零排除模式标 `inert:true`，无选区/find 过滤，match 带选区保留相交项；同覆盖活跃优先；选区覆盖高于别处活跃实例（`87853f95` 封闭三数对 → matched:true, inert:true, ops:[]，不能把别处三数对排除套上去）。改 detector 必跑 `node test/techniques.test.mjs`；新增技巧按“catalog 条目（官方 EN/zh + 别名 + 说明）→ detector 合成盘正反例 → CLI/真实 reference 冒烟 → 文档”闭环。仅目录技巧放 `supported:false`，`match` 归 `unsupportedTechniques`（回落主模型）；不要把 `--do`/模型猜测当检测器。混沌盘（clues）在 `buildBoard` 直接报错。`parseVibeQuote` 只解析坐标，reference 文件仍是状态源。
- **测试**：`test/classic.test.mjs`（client SVG/锁定/工具条/自动消候选/链/候选色/双值不覆盖/强关系起始格+A/B 两色 + Host 校验/回溯/跨题/恢复）；`test/lint.test.mjs` 加 Mefr；`ui-check/run.mjs --classic` 真实 React/Chrome **49 项 + 12 图**（含暗色侧栏、自动高亮（选空格保持）、自动消候选、着色/候选色（背景色小方框）/多选、**多选/高亮失焦保持**、**双值格（候选色 K：DOM 重算双值集合 + 白框/white + B + 高亮 4 独立 + 再点取消）**、**双值不覆盖其它色 + 自动跟随盘面**（开启自动后关 r3c2:7 → 2 旧白框消失；r2c1 加 7 → 新双值 r2c1:7 自动白；恢复候选 → 原白框自动回来；再点双值关闭自动并清 white）、**强关系双色（无起始格提示 + r1c4 只涂 2 个 + 多选 r1c4+r3c1 涂 4 个 + A/B 改绿/紫 + 高亮 4 独立 + 再点取消；DOM 独立重算强图/颜色）**、**高亮保持**、链的自动同格 2 候选强链/手动弱链/手动强链/错误拒绝）。改完 client 后 `node ui-check/run.mjs --classic` 与默认 `node ui-check/run.mjs` 都要跑；`npm test` 必须 8 文件全过（含 fastthink）。
- **坑**：侧栏故意隐藏 `[data-sb-tag-value]`（`readState` 的 tag 在侧栏为 null，断言别要求侧栏有 `@Mefr#`）；壳层度量要用 `shell.getBoundingClientRect()` 的 left/right，不要拿 `clientWidth` 与页面绝对 left/right 比；`getBoundingClientRect` 的 figure 在侧栏内不一定从 0 开始。
