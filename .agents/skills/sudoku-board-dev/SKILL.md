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
| 18 | **强关系双色着色 = 指定起始格 + 指定 A/B 两色；只涂起始格可达的强关系网** | “双色强关系网的功能，我需要指定起始格子，以及用哪两种颜色对吧” / “你先用 r1c2的4作为起点，颜色你选两个对比度好的，比较搭的冷暖两种颜色，画一下结果” / “有其它颜色的格子，双值格就不要再覆盖了” | 强关系=① 同格恰 2 候选 bivalue 边 ② 同数字在行/列/3×3 宫（混沌行/列/完整同色区）恰 2 格候选共轭边；**必须先选起始格**（点选/多选；无选中→反馈不改盘；起始格内强关系候选为根，只 BFS 含根的连通分量；排序节点、根=A、交替 A/B；孤立候选不涂；`r1c2` 里只有 4 是强关系候选时选 r1c2 等价于起点 r1c2:4）；**两色可指定**：默认冷蓝+暖橙（`DEFAULT_TWO_COLORS`），信息行/页签行 A/B 小色块（**不是 option**，K 仍 12 项；点 A/B 再点色块；同色互换；A/B 不可同色；white 不可选；存 `localStorage['sudoku-board:two-colors:v1']`）；A/B 实际写入 `candColors`；pressed=当前起始格可达网全是 A/B；再点只移除该网的 A/B；**不同起始网可并存**；`清除` 清全部；奇环如实提示；**双色网内覆盖（含白框/其它色），网外保留**；而 **双值不覆盖已有其它候选色**（`biLocalWhitePlan` skip；反馈「保留未覆盖」）；**双值自动跟随**：开启后盘面/候选变化自动重算白框（`syncBiLocalWhites` + `useEffect([editor, biLocalAuto, base])`；失双值移除、新双值未着色加白、其它色保留；无变化同引用不循环；偏好 `localStorage['sudoku-board:bilocal-auto:v1']`，已有 white 即视为开启；再点双值/B 关闭并清 white；`重做` 关闭自动）；与高亮独立 | `strongTwoColorPlan(model, startCells?, pair?)`（`roots`/`nodes`/`colors`/`conflicts`）、`isStrongTwoColorActive(candColors, model, startCells?, pair?)`；`normalizeTwoPair`/`loadTwoColors`/`saveTwoColors`；`handleStrongTwoColor`（startCells = selectedCells 或 [selected]；不再清全部强节点）；`handleCandBrush` 在 `twoSlot` 激活时改 pair 并清 slot；`handleTwoSlot`；BoardCard `twoColors/twoSlot/strongStartCells` 传 toolbar/pinned；`twoChips` 在 sidebar infoRow / card tabsRow；`biLocalWhitePlan` + `syncBiLocalWhites` + `loadBiLocalAuto`/`saveBiLocalAuto`（`BILOCAL_AUTO_KEY='sudoku-board:bilocal-auto:v1'`）+ `handleBiLocalColor`（开启=设 auto+立即 sync；关闭=清 auto+全部 white）+ `useEffect` 自动重算 + `handleReset` 关自动；`biLocalActive = biLocalAuto || white>0` 传给 toolbar/pinned（含 `biLocalAuto` prop 供 note）；`candColors` 中 white/blue/orange/green/purple 都画 `SOFT`/`SOFT_DARK` 背景框；测试 run（起始格/多选/空/自定义/奇环/`biLocalWhitePlan`/`syncBiLocalWhites` 加白/留其它色/失双值移除/候选变化/无变化同引用/无双值清白/A-B chips）、classic（Mefr 起始格重根、绿/紫、skip）、UI `classic 双值格不覆盖其它候选色` + `classic 强关系双色`（无起始格提示/r1c4 2 个/多选 4 个/绿紫/高亮独立）+ `classic-mefr-strongcolor-760.png`；当前经典 **65/65 + 23 图**（含统一历史/共享撤销 + 自动1 + 双值/双色跟随 + 数字键 + ALS 工具/清除 + 快捷键角标；2026-12-22 下午） |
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
   期望基线（2026-12-19 末，默认 MaEw）：`PASS: 6 runs, 60 checks, 6 screenshots, 3/3 pin checks, 3/3 sidebar checks`；self-test 18/18；lint 0/0。当前（2026-12-21 晚）：默认仍 6/60 + 3/3 + 3/3；经典 `--classic` **65/65 + 23 图**（含统一历史/共享撤销 + 自动1 + 双值/双色跟随 + 数字键 + ALS 工具/清除 + 快捷键角标）（候选数着色背景框/双值归 K 不覆盖其它色/强关系双色起始格+A/B 两色/侧栏减边距/高亮保持）；`npm test` **10 文件全过**（含 `test/fastthink.test.mjs`）。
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
- **commit/仓库**：`.browser/`（浏览器本地态）、`node_modules/`、`__pycache__`、`dsh/plugins/sudoku-live/public/`（已停用的第三方镜像资产）不入库；其余源码/测试/文档/截图可入库；仓库已于 2026-12-24 按用户明确要求从 Private 改为 Public（含题面/解答资产，公开前已做过 secrets 扫描）；网页版见 `web/` + `gh-pages` 分支（GitHub Pages），改动后需重新构建发布。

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
- **候选数着色是背景色小方框 + 双值归 K（不覆盖其它色）+ 强关系双色（起始格 + A/B 两色）+ 侧栏减边距（2026-12-21 晚用户连续反馈）**：用户先说双值格白框，再更正「应该是候选数着色…属于着色的逻辑」，再说「候选数着色，应该是一个带背景颜色的小方框」，再要求「双色强关系网…需要指定起始格子，以及用哪两种颜色」，又说「有其它颜色的格子，双值格就不要再覆盖了」，最后「右边栏插件，卡片边距再小一点…手机上能看得轻松一点」。坑：① 把 `双值` 放进高亮页签——错，它是候选色注解（`candColors` white），必须放 K，写快照/不改 stateId，与高亮独立；高亮保持 11 选项（1–9 + XY + 清除），B 只在 K 生效。② 候选色仍用字色——错，全部改**背景色小方框**（`rect[data-sb-cand-box]` + `data-sb-cand-box-color`；浅色 `SOFT` 底 + 深字、暗色 `SOFT_DARK` 底 + 浅字；白框恒白底深字保留 `data-sb-bilocal-box`/`data-sb-bilocal`；高亮压在框上字保可读色 + 框描边 accent）。③ **双值必须跳过已有其它候选色的候选**（`biLocalWhitePlan.target/skipped`；不要把 `skipped` 也涂白；反馈报「保留未覆盖」）；但 **双色网内要覆盖**（否则白框/旧色会让交替网断裂）；两者的区别要想清。**双值响应式**：别只做一次性静态写入——开启后必须用 `syncBiLocalWhites` 随候选/填数变化自动重算（失双值移 white、新双值未着色加白、其它色保留、无变化返回原引用避免 useEffect 死循环）；自动偏好存 localStorage，已有 white 视为开启；`重做` 要关自动；`双值` 再点/B 关闭自动并清 white；开启反馈/note 要含「自动」（`classic 双值格（候选色）` 依赖 `白色背景方框`，自动 note 要写「双值格自动白色背景方框已开」）；测试需真实切到候选模式关/开候选验证（`r3c2:7` 关→2 旧白框消失；`r2c1:7` 开→自动白；恢复→原白框回来）。④ 双色**没有起始格就不能涂**（无选中→反馈不改盘；只涂含起始格强关系候选的连通分量；多选=多个起点并集）；默认两色 **蓝+橙**（不是蓝+红）；A/B 色块必须放信息行/页签行，**不要加进 K options**（K 必须保持 12 项，否则手机 6×2 选项格/固定 4 行高度被挤破）；A/B 不可同色、不可 white、点 A/B 再点色块、同色互换、存 localStorage；`双色` pressed 要按**当前选中起始格 + 当前 pair** 计算（别忘把 pair 传进 `isStrongTwoColorActive`，否则自定义绿/紫后 pressed/note 错）；再点只删该网 A/B（旧实现会清全盘强节点，已改）；不同起始网可并存；奇环照上色但报 `conflicts`。⑤ 侧栏减边距只动 `sidebarMode` / `SidebarBoard`（卡片与浮层不动）；一起收 pane padding、卡片 padding/圆角、标题/meta/工具栏间距；改完必须重跑 `sidebar @760/420/360`（固定 4 行、无溢出、fillsWidth/fillsHeight）和经典 `sidebar 760/420/dark`，并目检 `classic-mefr-sidebar-420.png`（420×700 盘面 360×342.8→394×390.8）。
- **ALS XY-Wing 提示 + `als` 注解层 + `ALS` 工具页签（2026-12-21 晚 / 2026-12-22 晨，两轮）**：ALS XY-Wing 的 A/B/C 组、金 X/Y（RC）、红 Z、目标红框/幽灵不能塞进 links/candColors/twoNets，新增独立注解层 `als`（Host `apply op als`/`clearAls` 校验；不改 `stateId`；进 snapshot/current-card/live/reference/draft；目标幽灵即已删候选也要保留）。2026-12-22 晨用户先问「als 记号卡能隐藏吗？…加个隐藏标记的功能，应该 A B C 指定啥的吧」→ 第一版做成**图例 chip 开关**；用户立即纠偏「我的意思是做成和『填数』『双色』并行的工具不行吗」「名字就叫 ALS」→ **最终版：工具条新增 `ALS` 页签（与 填数/双色 并行，双色之后；只在有 `als` 记号的盘出现、普通盘 7/8 页签不变；快捷键 `A`），选项行 8 个：`隐藏/显示` + `A`/`B`/`C`/`X`/`Y`/`Z`/`目标`；图例回到只读（层关变半透明 `data-sb-als-legend-layer/on`；全隐收成只读提示行 `data-sb-als-hidden="true"` 指向 `「ALS」页签`）**。坑：① 用户说「并行工具」时不要用图例/弹窗替代工具条页签——直接加 tab（条件出现即可，普通盘别多空工具），名字按用户说的 `ALS`；选项键 `als:hide`/`als:A..target`，`隐藏` 全隐时变 `显示`。② **“全隐”要按实际能画出的记号判定**：X/Y/Z 只画在 A/B/C 组内，`A=B=C=target=off` 即全隐（即使 X/Y/Z 层开关还亮）→ `alsMarksVisible = A||B||C||target`；**切换导致全隐时把 7 层归一化为全 off**（否则 `显示` pressed 但 X/Y/Z 选项还 pressed，界面自相矛盾/测试失败）；`显示` 全置 on。③ 图例 effective 变暗：A/B/C 看本层，X 看 X 且 (A||C)，Y 看 Y 且 (B||C)，Z 看 Z 且 (A||B)，target 看 target；legend 全隐时无任何 chips/why/按钮。④ 显隐是**纯视图**：`alsLayers` 放 BoardCard 内存（不 localStorage、不进 draft/snapshot/current-card/live/stateId、不产生 `edited`；`重做`/`als` 清空重置；新卡/刷新默认全显）；`renderBoardSvg` 的 `opts.alsLayers` 缺省=全显；`renderAlsLegend` 兼容无 options（只读）。⑤ 页签条件出现：`alsCount = editor.als.length`；`toolDefs = base + [['als','ALS','A']]` 当 `alsCount>0`；`changeMode`/keyboard `a`/effect 都要守卫（无 `als` 时按 A 不切、`mode==='als'` 且 `als` 清空回默认）；侧栏 hint 有 ALS 时 `Q/W/E/H/L/K/T/A`，无 ALS 保持原样（旧测试正则仍匹配）。⑥ 侧栏 420：8 页签 `nowrap` 能挤下（~282px），8 选项（`options.length 8` → `optionCols=5`，5×2 固定 86px，切工具棋盘不跳）；卡片 420 选项一行、页签换行；全隐后只读提示行变矮，侧栏盘面变大。⑦ 置顶浮层沿用 `alsLayers`；编辑时工具条也传 ALS props（`alsCount/alsLayers/onAls*`）才有 ALS 页签/选项。测试：`test/classic.test.mjs` 覆盖层 helper/逐层过滤/只读图例 effective/全隐行/ALS 页签 7 vs 8/8 选项/隐藏↔显示/部分 note/归一化/侧栏 5 列/`/A` 提示；`ui-check --classic` 现 **65/65 + 23 图**（统一历史/共享撤销 + 自动1 + 双值/双色跟随 + 数字键 + ALS 工具/清除 + 快捷键角标）（`classic-mefr-als-hidden-760.png`(ALS 页签 `显示` + 干净盘 + 提示行)、`classic-mefr-als-hide-groups-760.png`(ALS 页签 + A off + 图例 A 暗)、`classic-mefr-als-hidden-420.png`），默认 MaEw 仍 6 runs/60 checks/6 图；文档见 `docs/solvers/als-notation.md` §3.1/§4/§6、`docs/solvers/als-tool-guide.md`（带图使用说明）、根/插件/ui-check README。**2026-12-22 追加**：`清除` 选项（`als:clear`，只清 `als` 层；页签消失回 7 + 默认 候选；`edited` true、`stateId` 不变；`重做` 还原；无单独撤销）；**快捷键角标**：每个工具页签右上角加 `span[data-sb-tool-key]`（Q/W/E[/R]/H/L/K/T/A），信息行 `假设`/`双值` 加 `span[data-sb-quick-key]`（S/B），绝对定位/不占点击区；按钮 `textContent` 含角标字母（`填数Q`/`假设S`），测试取标签用直接文本节点或 `data-sb-tool-key`/`data-sb-quick-key`，别整串相等比较。
- **假设/试数模式（`assumptions`，2026-12-22）**：用户「强制网本质就是假设法之后遇到矛盾…其实就是特殊的‘填数’工具，只是撤销也带记录，填充和撤销在记录里不是抵消」→ 按推荐默认（用户「听你的」）落地：**不是新页签**，信息行/页签行 `双值` 前加 `假设` 开关（`data-sb-assume-toggle`，`S`，页签数不变）；开启后 `填数` 选项变 `1–9 + 撤销 + 撤销假设`（11 项；关=10 项 `1–9 + 清除`），`Backspace/0` 清除计 `clear` 步。trial=`{id,status:'active'|'contradiction'|'undone',outcome?,start,steps,base?}`；`撤销` 追加 `undo{of}`，`撤销假设` 追加 `rollback{reason,detail?}`（`base` 还原 values/candidates/注释；关闭后删 base）；**填充与撤销事件都在 `steps` 里不抵消**；`base` 只在进行中保存，刷新后单步撤销靠 `base + steps` 重放（trial 内只含假设填/清时可靠；混入其它工具编辑用 `撤销假设`）。自动矛盾：`duplicate`（行/列/宫；混沌行/列/同色组）/`no-candidates`（trial 前有候选标记的格现在无候选；显式 `clear` 的格跳过）/`no-place`（单元剩余空格在 base 都有候选标记且某数字无处放）→ `data-sb-assume-contradiction` 红圈（no-place 虚线）；**未标候选的新盘不误报**（只统计 base 里有候选标记的格）。渲染 `data-sb-assume="assume"|"derive"` 紫字 + 假/推 徽标 + 淡紫底；tag/stateId 进行中随假设填数变，回退后回 base；**记录本身算 `edited`**（`annotationsSignature` 含 assumptions 摘要、不含 base）→ 回退后 `已改` 仍在、`重做` 可清；`assumptions` 注解层透传 snapshot/current-card/live/reference/draft/`apply`（`parseSpec`/`createEditorState`/`normalizeEditorState`/`makeSnapshot`/`snapshotToCard`/`buildLiveStateFromSnapshot`/`stateSignature`/`vibe-ops`/lint KNOWN_KEYS；`validateSnapshot` 忽略）。**陷阱**：① 新 trial 时 `activeThrough(currentTrials.concat([trial]))` 曾把新 trial 当旧 trial 关掉 → 矛盾/步骤全丢；新 trial 不要走 `activeThrough`。② 软矛盾只认 base 里有候选标记的格；`clear` 后无候选不是矛盾（`assumptionClearedCells` 跳过）。③ 信息行在**卡片布局**里是 `[data-sb-tabs]`（不是 `[data-sb-toolbar-info]`，后者仅侧栏）——ui-check 探针要兼容两者，动作按钮过滤掉 `[data-sb-tool]`。④ 布尔属性 `aria-pressed` 是字符串 `'false'`，别写 `!toggle.pressed`。⑤ `index.js` 的 GUIDE 是模板字符串：插入反引号必须 `\`` 转义，否则语法错误（`node --check index.js` 必跑）。测试：`test/assume.test.mjs` + `test/host.test.mjs` 透传 + `ui-check --classic` 65/65 + 23 图（`classic-mefr-history-760.png`、`-420.png`、`classic-mefr-als-cleared-760.png`；`classic-mefr-assume-*` 已随假设模式移除）；默认 MaEw 仍 6/60；`npm test` 现 10 文件。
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
- **测试**：`test/classic.test.mjs`（client SVG/锁定/工具条/自动消候选/链/候选色/双值不覆盖/强关系起始格+A/B 两色/ALS notation + 标记开关 + Host 校验/回溯/跨题/恢复）；`test/lint.test.mjs` 加 Mefr；`ui-check/run.mjs --classic` 真实 React/Chrome **60 项 + 20 图**（含暗色侧栏、自动高亮（选空格保持）、自动消候选、着色/候选色（背景色小方框）/多选、**多选/高亮失焦保持**、**双值格（候选色 K：DOM 重算双值集合 + 白框/white + B + 高亮 4 独立 + 再点取消）**、**双值不覆盖其它色 + 自动跟随盘面**、**强关系双色**、**高亮保持**、链的自动同格 2 候选强链/手动弱链/手动强链/错误拒绝、**ALS XY-Wing notation 4 项/5 图 + ALS 标记工具 2 项/3 图**）。改完 client 后 `node ui-check/run.mjs --classic` 与默认 `node ui-check/run.mjs` 都要跑；`npm test` 必须 9 文件全过（含 fastthink/vibe）。
- **坑**：侧栏故意隐藏 `[data-sb-tag-value]`（`readState` 的 tag 在侧栏为 null，断言别要求侧栏有 `@Mefr#`）；壳层度量要用 `shell.getBoundingClientRect()` 的 left/right，不要拿 `clientWidth` 与页面绝对 left/right 比；`getBoundingClientRect` 的 figure 在侧栏内不一定从 0 开始。


## 2026-12-22 下午追加（统一历史 / 共享撤销 / 自动1 / 数字键 / 双值·双色跟随 / 假设移除）

- **设计变更**：用户先说「填数默认就是假设，不用增加状态，加时间轴」，随后拍板「所有操作统一到一个历史记录中，所有工具只需共用 1 个撤销按钮，假设按钮不需要了，刚好给撤销按钮腾地方」。因此**删除** `假设` 按钮/S 键/`assumeOn|assumeMode`/`撤销假设`/`assume:*` 选项；`announcements`/`assumptions` 旧 reducer 与旧快照只保留读取；新填数不再写 `assumptions`，也不自动红圈/假推（旧 active trial 仍按旧 `assumeView` 渲染）。
- **统一历史**：BoardCard `historyRef = {entries:[{label,state}], current}`（`HISTORY_MAX=30`，**内存**；`historyStateOf` 存 compact editor：values/fresh/candidates/fills/borders/givens/variant/links/candColors/twoNets/als/assumptions）；`commitHistory(next,label)` 从 `current` 截断后 push；`amendHistory(next)` 只改当前节点（双值自动白框跟随用）；`restoreHistory(i)` 恢复节点、`skipAutoSingleRef` 防自动1 立刻覆盖、保留未来节点（`data-sb-history-future`）；`handleUndo` = current-1；`handleReset` 重置 `[开始]`；`edited` **不含** history（回到原盘 `已改` 灭，默认 UI 断言依赖；snapshot `history:{nodes,current}` 仅标签+指针，不存盘面；`makeSnapshot(...,history)` 5 参，live/tag 传 `historyRef.current`）。
- **所有编辑必须走 `commitHistory`**（否则不进时间轴/撤销）：runAction（填/清值/候选/清空/着色/无色/边界）、ALS 清除、链添加/清除、候选色涂/清除、双色起点/取消、双值白框开/关、自动1 批量；`链` 移除 `link:undo` 选项（现 5 个：强/弱/自动/隐藏/清除）；`双色` 点对的隐藏/显示是视图偏好不进历史；`高亮/选区/链隐藏/ALS 层显隐` 也不进。
- **共享撤销**：信息行 `[data-sb-undo]`（原假设位置，`双值` 前），`aria-keyshortcuts=Z`，`undoDisabled`；`keyBadge('Z','data-sb-quick-key')`；提示行 `B 双值 · N 自动1 · Z 撤销`；pinned 传 `undoDisabled/onUndo`（无时间轴条）；`applied` 后 `.col` 无影响。
- **自动1**：`autoSinglePlan(editor)`（`borders` 等字段缺省会崩——单测 fixture 必须给全或基于 `createEditorState`）；只填 `candidate.length===1` 且 `peerHas` 不冲突的格；`skipped` 记冲突；循环 81 次防死循环；`autoSingleMessage`；按钮 `[data-sb-autosingle-toggle]`（`data-sb-autosingle`、`aria-keyshortcuts=N`、`data-sb-quick-key=N`）在 双值 后 多选 前（改顺序时同步 `test/run.mjs`、`test/classic.test.mjs`、ui-check 相邻断言）；N 键；内存级；`重做` 关；批量记 1 节点；假设暂停逻辑随假设移除。
- **数字键**：`toolNumericCommand(mode,key)` 纯映射（导出 `__test`）；**修 bug**：key handler 在 BoardCard 里没有 `colorOptions` 变量（那是 toolbar props 里的），颜色/候选色数字键会 `ReferenceError` 被吞掉→改 `base.colorOptions`；`链` 映射 5=清除（无 6）；UI 回归涵盖高亮/着色/候选色/链/双色/ALS/边界 + Z 撤销；默认 `checks.mjs` 颜色数字键断言改为「按下 2 = 选中 color:m，再按 Z 撤销」。
- **双值跟随根因**：`loadBiLocalAuto` 原先 localStorage `'0'` 优先于已有白框 → 有白框的盘不自动跟随；改为「有 white 即 true」；`双值/双色 reactivity` UI 回归用 `test/fixtures/mefr-whites-twonets.json`（由用户 `dca55633` 记录状态构造，无 ALS）：r4c3=5 后 stale r1c3:9/r4c2:9 移除、蓝 36→35、绿 10→0；r5c4=4 后蓝 0；共享撤销恢复蓝 35。
- **UI 计数**：`ui-check --classic` **65/65 + 23 图**（假设 2 项→统一历史 2 项 `classic-mefr-history-760/420.png`；链撤销→共享撤销；新增数字键、自动1、双值/双色 reactivity；无 `classic-mefr-assume-*`）；默认 MaEw **6/60/6 + 3/3 + 3/3**（sidebar 必须在无历史时也渲染时间轴行，否则首次编辑后盘面缩小导致 `record` 尺寸断言失败）；`npm test` 10 文件全过；lint 0/0；self-test 18/18。
- **已知限制**：时间轴内存级（刷新/重开从当前盘面重新开始；快照只记 `history` 标签+指针，不能跨刷新回退）；重复填数不自动红圈（旧 active assumptions 仍显示）；自动1 不持久化；置顶浮层无时间轴条（有共享撤销按钮）。

## 2026-12-22 下午追加 2：ALS 构建器（经典盘常驻 `ALS` 页签；最小输入 = A/B/C 三组格子）

- **用户原话**：「我希望把ALS设计成我能使用的工具，你看看我需要指定什么信息，剩下的就能自动补全」。答：最小输入只有 **A/B/C 三组格子**（A/B 是翼，C 是枢纽；互不重叠）；digits/X/Y/Z/目标/删数/图例/矛盾句/历史节点全部由当前候选自动推导。目标格不是输入项——自动找 A/B 外、已有 Z 候选、看见 A/B 全部出现处的空格。
- **页签策略（重要）**：经典盘 `ALS` **常驻**（空盘=构建器 6 选项；有记号=9 项显隐/清除视图）；经典工具页签 7→8、`/A` hint、`A` 键始终生效、`renderPinnedBoard` 经典 8 tabs；**混沌盘保持条件出现**（`alsCount>0` 才 8→9 页签，只显隐/清除，无构建器）——这样默认 MaEw 回归 6/60/6 不变。`handleAlsClear`：经典盘保持 `mode='als'` + `setAlsBuild(null)` → 自动进入空构建器；混沌盘回默认工具/页签消失；`edited` 按实际注解差（构建后再清回初始= false）。
- **纯函数**：`buildAlsXyWing(editor, rawGroups)` → `{ok:true, notation, combos, xCandidates, yCandidates, eliminations}` / `{ok:false, message}`；`alsBuildGroupInfo(editor, cells)`；`alsBuildCommand(key)`（1/2/3 组、4 生成、5/0 清空、6 取消）；`__test` 导出。算法顺序：ALS 校验（N 格候选并集=N+1、空格、有候选、不重叠）→ 受限公共候选（A–C/X、B–C/Y；所有出现两两互见 row/col/box；X≠Y）→ 枚举 (X,Y) → `Z`=A∩B 去 X/Y 且**至少一个目标格** → 目标= A/B 外、空格、当前含该候选、看见 A/B 该数字全部出现处（C 可作目标）→ 多组合法按 `(删数 desc, X asc, Y asc)` 选一个并报告 `combos`。已知 HoDoKu 例（删除前 `r4c3:[5,7,8,9]`）精确复现 `alsModel.als[0]`（X=5/Y=9/Z=7,8/r4c3:7,8）。
- **BoardCard**：`alsBuild` state（草稿 `{active, groups}` 或 null）；`alsBuildActive = isClassic && mode==='als' && (alsBuild!==null || alsNotationCount===0)`；`alsBuildInfo`/`alsDraftRender`（`data-sb-als-draft-group/cell/valid` + `data-sb-als-draft-label`，只画草稿、不写 editor）；`selectCell` 在构建器里**拦截**为 `handleAlsBuildCell`（点空格 toggle 当前组；已填格报错；不动选区/高亮）；`handleCellPointerDown` 构建器直接 return（不拖选/长按）；`changeMode('als')` 无记号时 `clearSelection()` + `setAlsBuild(prev=>prev||empty)` + `setFocused(true); focusRoot()`（否则清选区后工具条会消失）；有 `als` 记号时 `useEffect` 清草稿；`restoreHistory` 到含 `als` 状态清草稿；`handleReset` 清草稿；Escape 取消构建；数字键在 ALS 分支先走 `alsBuildCommand`（视图映射保持 1 隐藏 2 A…9 清除）；视图 9 选项/键盘映射不变。生成：`commitHistory(next, '构建 ALS XY-Wing：X=… Y=… Z=…')`，只改 `als`（不改候选/values/stateId；`edited` 因注解差亮）；反馈说明组/RC/Z/删数/多组合。
- **UI 落点**：`renderEditorToolbar`：`toolDefs = (alsCount>0 || classic) ? base+ALS : base`；hint 经典始终 `/A`；`selectedText` 构建器显示 `ALS 构建 · 当前 X 组 · A n格·m候 ✓/✗ / …`；构建选项 6 个（`als:group:A/B/C` pressed=当前组、`als:generate` 三组都非空才 enabled、`als:clearDraft`、`als:cancelBuild`；5 列网格 2 行；数字键 1–6）；`renderPinnedBoard` 工具条条件 `selCells.length>0 || opts.alsBuild` + 透传 `alsBuild/onAlsBuild*` + board `alsDraft`；card boardSvg 传 `alsDraft` 并进 memo deps；`handleAlsClear` 经典盘/混沌盘分化（文案、`setAlsBuild(null)`、mode 保持）。
- **测试**：`classic.test.mjs`（8 tabs 无 ALS 也 8；构建器 6 选项/状态/回调/info/5 列；`buildAlsXyWing` 正反例+精确复现；draft 渲染 16 框/有效无效/字母/无 committed）；`run.mjs`/`assume.test.mjs` 8 tabs & `/A`；`ui-check --classic` 基线 **66/66 + 24 图**（新增 `classic ALS 构建器 (760)` + `classic-mefr-als-build-760.png`；同步 sidebar classic 8 tabs、pinned 8 tabs、ALS 760 清除→构建器、数字键 A+9→构建器、统一历史检查里经典 ALS 清除/前进 = 构建器）；默认 MaEw **6/60/6 + 3/3 + 3/3** 不变；`npm test` 10 文件全过。
- **坑**：① 无障碍/提示：`selectedText` 构建器用 `alsBuildGroupInfo(editor, cells)` 实时算；`option` 的标题带数字键（测试断言标题含 `数字键 4`）。② `tabs` 计数：默认 MaEw 8（7+边界）不变，经典 8（7+ALS）；历史 UI 断言多处 `7 tabs`/`页签消失` 需全部改为经典 8/构建器（sidebar 760、pinned、ALS 清除、数字键、统一历史）。③ 经典清除后 `edited=false`（若初始无 ALS）——旧断言按 `edited true` 会失败。④ `buildAlsXyWing` 的 A 组例：删 r4c4 后 3 格仍可能是合法 ALS（4 候选），别把“3 格”当无效；删到 2 格才无效。⑤ 目标自动找要求当前有 Z 候选：删后状态（`r4c3:[5,9]`）直接构建会报“没有可删的目标候选”，这是有意防幻觉；要构建请用删除前候选。⑥ 旧 guide `als-tool-guide.md` 的“无构建器/页签消失/7 页签”段落已改；`als-notation.md` 追加 §8；GUIDE 已写 builder 与经典常驻。

## 2026-12-22 傍晚追加 3：红格 / 时间轴 UX（记录撤销·聚合·近期块·折叠）/ 冲突回溯

- **用户连续 5 条**：①「基于 c011a802 增加功能，没有候选数（存在矛盾）的各自自动标红色」②「“无候选”三个字可以取消了，UI 能够 speak for itself」③「手动点时间轴=消去历史记录的撤销；点撤销按钮=在时间轴上增加“撤销”操作（有记录的撤销）；当前盘面是尝试 6 报错，是一次有效探索」④「时间轴记录从开始到现在的所有操作；相同操作聚合（撤销3）；只展现近期几个操作块，其他步骤缩进时间轴里」⑤「回退到上一个面板，还没有冲突的版本」。
- **红格**：`contradictionCellsForModel(model)`（classic only；rows/cols/boxes used from model.values；empty cell with zero legal digit → `{cell,kind:'no-candidates'|'stale-candidates',marked}`）；`renderBoardSvg` 在旧 assume contra 之后/outline 之前画 `path[data-sb-contradiction]{fill,stroke,strokeWidth:3.2}`；**无 text/badge**（`data-sb-contradiction-label`/`-badge` 已删；测试断言无 `无候选` 文字）；亮 `#dc2626`/`rgba(220,38,38,.16)`，暗 `#f87171`/`rgba(248,113,113,.22)`；派生视图不进快照/stateId/edited/history；`__test` 导出；fixture `test/fixtures/mefr-nocand-c011a802.json`（由 c011a802 生成；stateId 仍 c011a802）。
- **Host `validateSnapshot`**：classic 空死格 `无合法候选（矛盾）: rNcM（行/列/宫已排除 1–9 全部数字）`；`test/classic.test.mjs` `bad00006`（r9c9 死格）验证 backtrack 跳过；`apply`：post 新死格 hard 拒绝、已有 dead 为 preExisting warning；`:analyze`/检查会报。`backtrack` dryRun 现跳过 c011a802 → `@Mefr#dca55633:record`；真实 restore 已执行（live/current-card dca55633；c011a802 record 保留）。
- **历史语义（重大变更；点旧块截断语义已被 2026-12-23 晚取代 → 见文末：回看保留灰色 future、点灰块前进、新操作才截断）**：`historyRef.entries` 元素 `{label,state,kind:'start'|'edit'|'undo',of?}`；`commitHistory` push edit；**`handleUndo` 追加 `撤销：<undoneLabel>` undo 节点**（不删历史）；**旧 `restoreHistory(i)` 截断 `entries.slice(0,i+1)` 并 `setHistoryExpanded(false)`**（现改为只设 current、不截断、不折叠）；`historyEffectiveStack` 重放（edit push / undo pop）；`historyUndoTarget` 取栈顶前一个状态；`historyCanUndo` 栈长>1（`undoDisabled=!historyCanUndo(...)`）；`historyBlocks`：连续 undo 合并 `撤销 ×N`（target=最后 index），连续同 label edit 合并 `label ×N`；`HISTORY_RECENT_BLOCKS=3`；`HISTORY_MAX=500`。
- **时间轴 UI**：`historyBar` 外层 flex-wrap；`[data-sb-history]` attrs `count`(entries)/`steps`(entries-1)/`blocks`/`current`/`expanded`/`hidden`；title `时间轴 · 共 N 步`（`data-sb-history-title` span，**不在 bar 上**——probe 要查 span）；`[data-sb-history-older]` 文案 `更早 N 条 ▾` / `收起较早 ▴`（N=hidden entries 含开始；`aria-expanded`）；块 `[data-sb-history-node]`=target last entry index、`[data-sb-history-block]`=firstIndex、`[data-sb-history-label]`=block label、`[data-sb-history-kind]`、`[data-sb-history-block-count]`、`[data-sb-history-current]`；点块 `restoreHistory(target)`；当前块高亮、undo 块虚线、聚合块 tooltip 列明细；**移除 future 节点/dim**。默认仅近期 3 块；展开全部 inline（不设 maxHeight）。`开始` 在块数≤3 时可见（侧栏总显示时间轴；卡片 entries>1 才显示）；点 `开始` 截断 entries→1，卡片 bar 消失。
- **草稿持久化时间轴**：`loadDraft` 现返回 `{editor,history}`（v2 payload `{v:2,base,editor,history:{entries,current}}`；旧 v1 无 history → 以当前加载盘为 `开始`）；`saveDraft(...,history)`（>1 entries 才带 history）；保存条件 `edited || entries.length>1`；effect deps 加 `historyVersion`；`BoardCard` `loadedDraftRef`；`historyRef` 从草稿 history 恢复；`handleReset` 重置 `{kind:'start'}`+`setHistoryExpanded(false)`；刷新同一卡/session 保留时间轴（换新卡从新卡开始）。
- **测试坑**：① 历史 UI probes 需读 `[data-sb-history-title]` span（不是 bar attr）；② 红格 check 不要断言静息 `toolbar===false`（harness 鼠标 hover 可能已开）；③ 撤销后状态：`undoDisabled` 可能仍为 false（有效栈还有更早操作）或 true（如只做一步再撤销、或 undo×2 撤销到只剩开始）；④ builder 第二次撤销后两 undo 合并 `撤销 ×2`，`labels` 只列可见块（近期 3 块）→ 断言 `['构建…','清除 ALS 标注','撤销 ×2']`，count 5/current 4；点 `data-sb-history-node="1"` 截断到构建（count 2），`已消去后面 3 个历史节点`；⑤ 760 历史序列第 8 步后 `count 9/steps 8/blocks 9/current 8/hidden 6/nodeCount 3/older 更早 6 条 ▾`；Z 后 `count 10/current 9/hidden 7/older 更早 7 条`；展开 10 块；点 node3 → `count 4/current 3/hidden 1/older 更早 1 条`；新填→5；Z×2 → `count 7/blocks 6/labels [候选 −4 r1c2, 填 r1c2=6, 撤销 ×2]`；展开 6 块；点 `data-sb-history-node="0"` 清空 bar 消失/undo disabled；⑥ 420：fill→2 blocks; Z→3 blocks `[开始,填 r4c8=8,撤销：填 r4c8=8]`, undo disabled, 无溢出；⑦ link 共享撤销：feedback `已撤销：清除全部链`/`已撤销：链 强 r3c1:7…`；⑧ c011a802 红格 UI check 数值 69/候选 22，红格 `fill rgba(220,38,38,.16)`/`stroke #dc2626`/`stroke-width 3.2`；dynam 合成盘 r1c9：清 r2c9 → 红消失/历史 2（清除 r2c9）；Z → `撤销：清除 r2c9`，红回来、tag 复原、undo disabled。
- **计数**：`ui-check --classic` **67/67 + 26 图**（新 `classic-mefr-nocand-760.png`、`classic-mefr-history-blocks-760.png`；`history-760/420.png` 重拍）；默认 MaEw **6/60/6 + 3/3 + 3/3**；`npm test` 10 文件全过；lint 0/0；self-test 18/18。GUIDE/guide/READMEs/SKILL 已同步。

### 备注：回退后旧草稿不复活（实现要点）

- 草稿 `v:2` `{v:2, base, editor, savedAt, history}`；`loadDraft` 拒绝 `v!==2`（旧 v1 草稿忽略；`clearDraft` 会在干净渲染时清掉同 key 旧草稿）。`saveDraft` 写 `savedAt: Date.now()`。
- `SidebarBoard`：`setLoad({... updatedAt: String(body.updatedAt||'')})`；`draftScope: 'sidebar:' + (load.updatedAt || '0')` → 回退/apply 后新 scope，旧 sidebar 草稿不命中。harness `__renderSidebar` 每次清 localStorage，无草稿。
- `BoardCard`：仅当 `loadedDraftRef.current && loaded.savedAt` 时 effect fetch `/sudoku-board/current-card`；`Date.parse(body.updatedAt) > loaded.savedAt` → 重置 `historyRef={entries:[{开始,...}]}`、`setEditor(initial)`、清 ALS/link/resetArmed、`clearDraft`、feedback `已加载服务器最新盘面（旧的本地草稿已过期，已丢弃）`；离线/失败保留草稿。`__renderCard`/`__renderSidebar` 清 localStorage，所以 UI 测试不触发该 fetch（无 console error）。
- 用户旧草稿是 v1 → 刷新后直接忽略；backtrack 已写 current-card dca55633；旧打开页面仍会心跳 c011a802 到 sidebar，但刷新后 SidebarBoard 从 current-card 载入 dca55633，旧 sidebar draft 不命中。
- 测试基线保持：npm 10 文件、classic **67/67 + 26 图**、默认 **6/60/6 + 3/3 + 3/3**、lint 0/0、self-test 18/18。client 改后必须重跑 classic + default。

## 2026-12-22 夜追加：自动1 区块唯一位置（hidden single）

- 用户：「自动1，请把 单个区块只剩1个位置可填的数字也填上（同一宫，同一行，同一列）」+ 先发了 `@Mefr#63b8ea79:record`（30/81，候选 51 格/144 标记；核对：单候选 0、按标记/合法候选的隐藏单均 0 → 当前盘开启自动1确实无可填，回复需说明）。
- 实现：`autoSinglePlan` 在原有 naked single 扫描后加 `hiddenSingleAt`（仅 `classic`）：units = rows 1..9 → cols 1..9 → boxes 1..9；每 unit 每 digit 1..9 扫 `unit.cells`：空且 `candidates[cell]` 含 digit 且 `!peerHas` → count++；`count===1` → target `{cell,digit,kind:'hidden',unit}`；每轮先 naked（行优先）再 hidden；fill 后自动 cleanup 并继续，guard 81；stale 单候选仍 `skipped`，stale 标记不参与 hidden 计数；混沌 `units=[]` 只 naked。`filled` 的 naked 条目保持 `{cell,digit}`（旧 deepEqual 不变），hidden 条目多 `kind/unit`。
- `autoSingleMessage(filled, skipped)`：hidden 数>0 时插 `（含 N 个区块唯一位置：同一宫/行/列只剩 1 格可填）` 在 skip 之前；UI 测试正则 `/含 3 个区块唯一位置/`、`/同一宫\/行\/列只剩 1 格可填/`。tooltip/开启/关闭/无可用反馈已改（关闭文案含“单候选格与区块唯一位置”；无可用含“同宫/行/列只剩 1 个位置”）。
- 测试坑：
  - `noSingles` 原 fixture `{r1c2:[1,2]}` 会触发隐藏单（列/行/宫都只有一格），改成 2×2 四格全 `[1,2]`：`r1c2,r1c3,r2c2,r2c3`（每 digit 每 unit 恰 2 次）→ 无 naked 无 hidden。
  - 行隐藏 fixture `r1c1:[8,9],r1c2:[7,8],r1c3:[7,8]` → r1c1=9 (row1), 然后 r1c2=7 (col2), r1c3=8 naked；宫隐藏 `r1c1,r1c4,r4c1,r4c4` 全 `[1,2]` → r1c1=1 (box1)；列隐藏 8 格 pattern（r1c1/r1c4 [8,9], r4c1/r4c4 [7,8], r7c1/r7c4 [6,7], r9c1/r9c4 [6,8]）→ r1c1=9 (col1)；综合盘 = 行 fixture + r5c5,r5c8,r8c5,r8c8 全 `[1,2]` → 7 填，hidden 3（r1c1 row1=9, r1c2 col2=7, r5c5 box5=1）。
  - stale 用例：values `{r5c9:7}`，candidates `r1c2:[7,8], r1c9:[7,8]` → r1c9:7 与 col9 冲突不计入，row1 hidden 7 at r1c2；随后 r1c9=8 naked。
  - UI 新 check：合成盘 `candidates` 7 格（同上综合盘）；必须先 `clickCell('r1c1')` 打开工具条，否则 `[data-sb-autosingle-toggle]` probe 为 null（静息态 toolbar 不渲染）；N 开启 → 7 fills（r1c1=9,r1c2=7,r1c3=8,r5c5=1,r5c8=2,r8c5=2,r8c8=1），feedback/label `含 3 个区块唯一位置`；bar count 2/current 1；按 Z → count 3/current 2、labels 含 `撤销：自动1：填入 r1c1=9、r1c2=7、r1c3=8、r5c5=1 等共 7 格（含 3 个区块唯一位置：同一宫/行/列只剩 1 格可填）`、values 0/candidates 14、auto 仍 true、undoDisabled true；无溢出。合成卡 stateId `20d07718`（无关断言）。
- 计数：classic **68/68 + 26 图**（原 67 + 新 `classic 自动1 区块唯一位置`，无新截图）；默认 MaEw 6/60/6 + 3/3 + 3/3；`npm test` 10 文件；lint 0/0；self-test 18/18。GUIDE/guide/READMEs 已更新；插件 reload 后生效。当前用户快照 `63b8ea79` 无 auto 可填，回复需说明（避免用户以为功能没生效）。

## 2026-12-22 深夜追加：自动1 并入触发任务（auto1 merge）

- 用户：`@Mefr#e98c890f:record "自动1" 能不能算到前一个“填r4c1=2"的任务里？`（其 live history：`候选 −2 r4c1` → `候选 +2 r4c1` → `填 r4c1=2` → `自动1：填入 … 44 格（含 4 个区块唯一位置）` → 撤销×2 → `候选 −2 r4c1`；当前 live e98c890f=63b8 minus r4c1:2）。
- 实现：`autoSingleSummary(filled)` → `自动1 N 格[·含 K 个区块唯一位置]`；`autoSingleMergedLabel(label, filled)` → `label（自动1 N 格[·含 K…]）`，重合并替换旧后缀；进 `__test`。自动1 effect 有 fills 时：`cur=h.entries[h.current]`；`canMerge = h.current===entries.length-1 && cur.kind==='edit' && !/^自动1[：:]/.test(cur.label)`；可合并 → 直接改 `cur.state=historyStateOf(plan.editor)`、`cur.label=autoSingleMergedLabel(cur.label, plan.filled)`、`setEditor(plan.editor)`、`setHistoryVersion++`、`setResetArmed(false)`、`setLinkFrom(null)`、feedback `自动1：填入 <detail>；已并入「<curLabel>」任务（撤销一次整步回退）`，**不** `commitHistory`；否则原 `commitHistory(plan.editor, '自动1：填入 '+detail)`（显式 N 开启 / 无前置编辑节点）。`detail=autoSingleMessage(plan.filled, plan.skipped)` 仍用于 feedback。
- 语义：合并后一个节点 = 操作+自动1 结果；一次撤销目标 = 该合并节点之前（`historyUndoTarget` 返回 undoneLabel=合并 label）；撤销标签 `撤销：填 r4c1=2（自动1 44 格·含 4 个区块唯一位置）`；不再有独立 `自动1：填入…` 块。旧快照历史不改写。
- 测试坑/新增：单测 `autoSingleSummary`/`autoSingleMergedLabel`（空/纯 naked/含 hidden/重复替换/不变）与 merged 节点 replay/`historyBlocks`；UI 新 check `classic 自动1 并入触发任务`：合成盘 `candidates:{r1c1:[1,2],r1c2:[1,2],r2c1:[1,2],r2c2:[1,2]}`（初始 auto plan 0 填）；`clickCell('r1c1')` → `pressKey('n')`（feedback `自动1 已开启：当前没有可自动填入的格`，bar null，8 候选）→ `pressKey('q'); pressKey('1')` → fill r1c1=1 + auto r1c2=2；期望 values 2/candidates 0/red 0；fb `/自动1：填入 r1c2=2；已并入「填 r1c1=1」任务（撤销一次整步回退）/`；bar `count 2/steps 1/current 1/labels ['开始','填 r1c1=1（自动1 1 格）']`、currentLabel 同、undo false；Z 一次 → values 0/candidates 8/auto 仍 true/red 0、bar `count 3/current 2/labels ['开始','填 r1c1=1（自动1 1 格）','撤销：填 r1c1=1（自动1 1 格）']`、undoDisabled true、fb `/已撤销：填 r1c1=1（自动1 1 格）/`+`/已记入时间轴/`。现有 `classic 自动1 区块唯一位置` 仍走显式 N 开启 → 独立 `自动1：填入…` 节点（断言 count 2/currentLabel `^自动1：填入` 不变）；`classic 自动1` 的 reactive 场景现在会合并进 `候选 −5 r2c5` 节点（该用例只查 r2c5/values/fb `/自动1：填入/`+`/r2c5=9/`，仍过）。
- 计数：classic **69/69 + 26 图**（68 + 新 check，无新截图）；默认 MaEw 6/60/6 + 3/3 + 3/3；npm test 10；lint 0/0；self-test 18/18。GUIDE/guide/READMEs 已更新；client 改后需 reload 插件 + 刷新页面（用户当前 live e98c 的旧时间轴会在刷新后从当前盘面重新开始；旧快照历史保留）。
- 另：用户侧 `current-card.json` 已被同步为其 live e98c890f（card: id Mefr/classic/givens/values(non-given 7)/candidates/candColors/twoNets；parseSpec 回 e98c890f），避免刷新丢掉其当前盘面；`sidebar.json` 也 e98c890f（旧 tab 心跳写回）。`backtrack.json` 仍指 dca55633，不影响。

## 2026-12-22 深夜追加 2：右栏自动跟随 current-card + 双色未变解释

- 用户两问：①「右边栏插件为什么没对应更新？」②「双色格为什么没有根据盘面自动更新？」。核对：current-card/live 18:17:07=`79a6e52b`（r4c2 [2,5,9]）；sidebar.json 18:17:44/18:20:16=`e98c890f`（r4c2 [2,5,8,9]）→ 打开的右栏独立编辑器只挂载读一次 current-card，随后心跳 POST `/sidebar` 把旧盘写回；apply 的 mirror 被覆盖。侧栏整块（含双色/双值派生）停旧盘。聊天卡片新盘的双色解析：旧/新 `resolveTwoColorLayers` colors 71 个相同、owner 48 相同、0 diff；去 r4c2:8 非强关系；biLocal 68→69（+r4c1:8 被蓝网覆盖）→ 按规则双色无可见变化，不是没更新。
- 实现（client.js）：`const SIDEBAR_FOLLOW_POLL_MS = 1200`（`SIDEBAR_ACTIVE_KEY` 后）；`SidebarBoard`：`loadRef=useRef(load); loadRef.current=load`；ready 时 `useEffect` `setInterval(async check, 1200)` GET `/sudoku-board/current-card`；`nextUpdatedAt = String(body.updatedAt||'')`, `curUpdatedAt=...`；`if (!nextUpdatedAt || nextUpdatedAt===curUpdatedAt) return`；否则 `text=JSON.stringify(body.card); model=parseSpec(text); setLoad({status:'ready',model,text,updatedAt:nextUpdatedAt})`；catch 忽略；deps `[load.status]`。`BoardCard key = load.model.state.stateId + ':' + String(load.updatedAt || '')`。`draftScope='sidebar:'+updatedAt` 已有。
- 语义：自己的侧栏编辑只 POST `/sidebar`，不改 current-card.updatedAt → 轮询不重载、不覆盖本地编辑/时间轴；apply/backtrack/POST current-card 改 updatedAt → 1.2s 内采用新盘（重挂载；白框 sync、双色网用新候选重算；draftScope 新 key，旧草稿不命中；旧 timeline 重置）。旧标签需刷新一次载入带 poll 的新 client。
- harness：`window.__sidebarState.updatedAt`；stub GET `updatedAt`；`__renderSidebar` 重置 `updatedAt = opts.updatedAt ? String(opts.updatedAt) : ''`。既有测试不传 → ''，poll no-op（gets 仍增长但断言 ≥1）。
- UI 新 check `classic sidebar 自动跟随 current-card`（760；70/70 + 26 图）：baseCard 见 README；断言见上。测试坑：sidebar 的 clickCell 用 root `'[data-sb-sidebar="ready"]'`，不是 `.chat figure`；sidebar 根 `[data-sb-sidebar="ready"]`，卡片 `[data-sb-card]`；`text[data-sb-two-net]` 计网节点；`text[data-sb-bilocal]` 只计未被网覆盖的白框（初始 r1 被网覆盖 → 4）；adopt 后 stale white sync 需等 liveSync 180ms；2200ms 足够。
- 计数：classic **70/70 + 26 图**；默认 MaEw 6/60/6 + 3/3 + 3/3；npm test 10；lint 0/0；self-test 18/18。GUIDE 已改（apply mirror 说明、右侧栏 Auto-follow 段）；READMEs 已加。

## 2026-12-22 深夜追加 4：候选「全标」+ 多选持久化 state（非一次性）

- **用户原话**：①「“候选”功能增加一个把候选数全填上的功能（排除同区域的已填元素）」②「多选应该是持久化的state，而不是一次性的」。
- **需求模式**：①用户点名工具内的新动作要落到该工具选项行，并保持「少按钮/自解释」：候选行从 1–9+清空（10）扩为 1–9+**全标**+清空（11）；`全标` 不依赖选格、覆盖旧候选、按当前填数重算合法候选（经典同行/列/宫；混沌同行/列/同色区组）、失效候选色/链剪枝、双值白框/双色网跟随；一个时间轴节点 `全标候选`，可共享撤销；自动1 开启时并列触发合并进该节点。②「持久化 state」不是“点外不消失”这么简单：把多选/选区写进 **草稿 `ui:{selection,multi}` + 快照/current-card/live `selection`/`multi`（不进 stateId）+ apply 携带到新卡**，刷新/重开恢复，点外/失焦/tag 都不丢；`Escape`/再点多选才显式退出；普通单格（多选关）保持瞬态；`清除/0` 不清多选模式。
- **实现落点**：
  - `client.js`：`autoCandidatesEditor(editor)`（纯函数，导出 `__test`）；`renderEditorToolbar` 候选行插入 `option('全标','candidate:fillAll',...)`（`onFillAllCandidates` prop 透传 card/pin/sidebar；盘面填满禁用）；`BoardCard` `handleFillAllCandidates`（无变化反馈 `/无需改动/`；变化 `commitHistory(...,'全标候选')`）。
  - `normalizeSelectedCells` / `persistentSelectionState(cells, multi)`；`loadDraft/saveDraft` 增可选 `ui`（`{selection,multi}`；草稿保存条件含 ui；无编辑只选区也写草稿；Escape/清空后无编辑删草稿）；`makeSnapshot(base,editor,display,purpose,history,ui)` 写 `snapshot.multi`（显式布尔）+ `snapshot.selection`；`parseSpec` 解析 `selection`/`multi`（显式 `multi:false` 保留；缺省且 selection≥2 推断 true；非法报错）；`BoardCard` 初始化优先草稿 ui 否则 `base.selection/base.multi`；`selectedCellsRef`/`multiModeRef` 每渲染同步；`selectedCells`/`multiMode` 加入 draft/live effects 依赖；`onDocPointer`/`onRootBlur` 的 `keepEditorState()` 对侧栏也生效（普通单格仍点外清）；`handleHighlight(0)` 改 `clearSelection({keepMulti:true})`。
  - `index.js`：`snapshotToCard`/`buildLiveStateFromSnapshot` 透传 `selection`/`multi`；`applyAction` 用 `carrySelection`（优先 tag/ref selection，否则 base state.selection）+ `carryMulti`（baseState.multi 或 carrySelection>1）写进新 state/card；GUIDE 更新输入协议/多选持久化/全标/侧栏 sticky/apply 携带。
- **测试防坑**：
  - 侧栏/浮层/卡片候选选项计数全部 10→**11**（`ui-check/checks.mjs` 多处、`run.mjs` 的 given/kbW/keyCancel、`test/run.mjs`、`test/assume.test.mjs`）；侧栏 420/360 候选网格列数 `5→6`（`optionCols` 本就 >10 → 6；`checks.mjs` `wantCols` 改为 candidate `'6'`，仍 2 行 40px/≥44px）；760/大号保持 1 行。
  - 全标在「给定选中」时**仍启用**：旧 `classic given` 断言 `all options disabled` 改为「除 `candidate:fillAll` 外全 disabled，且全标 enabled」。
  - 多选持久化 UI check 的坑：`Escape` 后工具条收起 → `[data-sb-multi-toggle]` 不在 DOM，`multiPressed` 为 `null` 而非 `'false'`（断言 `null || 'false'`；figure 属性仍 `'false'`）；快照 `snapshot.tag` 是基 tag `@MfSel#<stateId>`（**不带** `:record`；带 purpose 的是 `ref`/tag payload）；`__renderCard(..., {keepStorage:true})` 复用 localStorage 模拟刷新；普通单格点击不会写 `ui`（draftKeys 为空或 ui null）。
  - 默认 MaEw 触摸多选后「点外部」原断言清空 → 改为保留 2 格 + `multi='true'`（侧栏 sticky 新语义）；鼠标 `afterOutside` 是普通单格选择仍清空（不动）。
  - 单测：`classic.test.mjs` 全标（Mefr 58 空格/224 候选 + 排除/覆盖/剪枝/混沌/无变化/满盘禁用/工具栏 11 项）与持久化多选（parseSpec/stateId 不变/显式 multi false/推断/snapshot 各形态/tag 仅 2+）；`vibe.test.mjs` apply 后新卡/current-card/sidebar/live 都带 selection+multi。
- **计数**：classic **73/73 + 26 图**（追加 5 规则后）；默认 MaEw 6/60/6 + 3/3 + 3/3；`npm test` 10 文件；lint 0/0；self-test 18/18。README/插件 README/ui-check README/GUIDE 已同步。

## 2026-12-22 深夜追加 5：Ctrl/Shift 纯选择 + 高亮切换取消多选框

- **用户原话**：「加一些规则细节：电脑端ctrl不要触发“多选”按钮state的切换（如果是关闭，那就保持关闭状态），也不要触发“高亮”数字切换； 然后高亮的数如果有切换（无论是什么方式切换的高亮数），多选的框都取消。」
- **不变量**：
  1. 修饰键（Ctrl/Cmd+click、Shift+click 矩形）是**纯选区手势**：只改 `selectedCells` / anchor，不改 `multiMode`（多选按钮 state：off 保持 off、on 保持 on；只有点多选按钮或触摸/鼠标长按进入多选）；不切高亮（`autoHlSigRef` 预置为新选区签名 + 跳过 `setHighlightDigit`）；普通点已填格仍切高亮。
  2. **任一高亮数实际切换**（H 1–9/XY 按钮、无选格数字键、普通点已填格、填数、自动高亮、清除/0、旧假设 fill）：若 `multiModeRef.current || selectedCellsRef.current.length > 1` → `clearSelection({keepMulti:true})`（多选框清空；`多选` 按钮 state 持久不变；多选关+单格选区保持）。
- **实现**：`client.js` `selectCell`：`pureModifier = ctrlKey||metaKey||shiftKey`；Shift 分支 `multi = wasMulti`；Ctrl/Cmd 分支 `multi = wasMulti`；进入 `setSelectionState` 前若 `pureModifier` 则按 `next` 末格写 `autoHlSigRef`，点击已填格仅 `!pureModifier` 才 `setHighlightDigit`。`clearSelection` 后新增 `lastHighlightValueRef` + `useEffect([highlightDigit])`：`prev !== highlightDigit` 且（多选开或 ≥2 格）→ `clearSelection({keepMulti:true})`。注意 autoHl effect（声明在前）可能在普通点已填格时先 set 同值高亮；effect 顺序无碍（值不变不触发取消；切换才触发）。
- **测试**：classic UI 新 `classic Ctrl 多选纯选择 + 高亮切换取消多选框`（73/73；见 root/plugin README 用例）；默认 MaEw `selInfo.multiPressed` + `checks.mjs` 断言 Ctrl/Shift 后 false、长按/切回 true、Escape false；默认 6/60/6 + 3/3 + 3/3 不变；`npm test` 10 文件仍过（classic/vibe 重跑）。
- **边界**：Ctrl+Shift 同按走 Shift 分支（纯选择）；长按（鼠标/触摸）仍显式进入多选并保留其原来的高亮切换行为（若高亮因此切换且多选开 → 会按规则取消多选框，属"任何方式"）；`0`/清除既有 `clearSelection({keepMulti:true})` 与 effect 双保险；`escape` 仍清选区+退出多选+删草稿；`多选` 按钮 state 仅按钮/长按/重做/Escape/ALS 构建等显式路径变化。
- **计数**：classic **73/73 + 26 图**；默认 MaEw **6/60/6 + 3/3 pin + 3/3 sidebar**；npm 10；lint 0/0；self-test 18/18。GUIDE/READMEs/SKILL 同步。


## 2026-12-22 深夜追加 6：`重做` = 回到题目最初 + 快照不覆盖 current-card（auto-follow 修复）

- **用户原话**：「给我加一个重做的按钮，可能哪里我不小心点错了」→「重做按钮是不是错了，我的意思是重做应该恢复到题目最初」。
- **纠偏**：不要望文生义把「重做」做成 undo/redo 的 redo（会加 redo 栈、Y/Shift+Z、`重做：…` 历史节点）——用户明确是**重新开始本题**；已撤掉 redo 实现。也没有把「恢复原盘」留着不管：按用户词汇把该 reset 按钮改名为 `重做`（`data-sb-reset` 保留），两步确认防误触（`重做` → `再点一次重做` + 提示）。
- **重做 = 题目最初**：经典盘只保留固定 `givens`；底座若是带用户填数/候选/候选色/ALS 的快照卡（sidebar 曾从 latest 快照载入），也必须清到只剩给定；非经典盘回到卡片初始题面。清空填数/候选/着色/边界/链/候选色/双色/ALS/时间轴/选区/多选/高亮/链接隐藏/双色隐藏/自动1/双值自动跟随/草稿；`edited`→false、已改消失、`canReset`→false。`canReset = !atPuzzleInitial`（`displayModel.stateId === puzzleInitialModel.stateId` 且 annotations 相等）：底座 ≠ 题目最初时即使 `edited=false` 也要允许重做；经典快照底卡重做后草稿保留「题目最初」清空态（`!baseAtPuzzleInitial && atPuzzleInitial`），刷新不会复活快照；之后历史 `开始` = 题目最初。
- **auto-follow 根因**：`loadCurrentCard` 旧逻辑在 `latest.json` 比 `current-card.json` 新时返回 `snapshotToCard(latest)`；点 记录/分析/提示 保存快照后，右栏 1.2s 轮询 GET `/current-card` 看到 updatedAt 变化 → 重挂载、清空时间轴、把带用户进度的快照当底座。修复：有 current-card 文件时始终返回它；latest 仅无 current-card 时回退。`apply`/`backtrack`/POST current-card 才变 updatedAt。
- **测试与坑**：`MfRestart` 快照底卡（底座 5 值/3 候选/1 绿框，`@MfRestart#1e89f7dc`）→ 重做后 `@MfRestart#3e69ce72`；`edited` 不能只按 base 比较（否则重做后仍已改/按钮不灭/草稿复活）；初始无选中→工具栏可能未挂载，测试先点一格再读 `[data-sb-reset]`。`host.test` 更新：新增快照后 GET current-card 仍 state；health.historyLines 3→4。计数（当时）：classic **74/74 + 26 图**；默认 6/60/6 + 3/3 + 3/3；npm 10；lint 0/0；self-test 18/18。GUIDE/READMEs 同步；reload 后刷新一次。


## 2026-12-22 深夜追加 7：链选项行加「撤销」第 6 项（数字键 6）

- **用户原话**：「强弱链增加撤销键」。
- **不变量（已被 2026-12-23 晚扩为 7 项，见文末）**：链 options = 6（现 7：+ `link:grouped`(7)）：`linkkind:strong`(1)、`linkkind:weak`(2)、`linkkind:auto`(3)、`link:hide`(4)、`link:clear`(5)、**`link:undo`**(6, `clearButton('撤销', …)`)。`toolNumericCommand('link','6') = {type:'link-undo'}`；7 = `link-grouped`（旧 null）；8–9 null；0/Backspace/Delete 仍清除全部链。
- **撤销语义（复用统一历史，不建私有栈/redo）**：`handleLinkUndo`：顶有效节点为 `链 …` 或 `清除全部链` → `handleUndo()`（追加 `撤销：链 …`/`撤销：清除全部链`，恢复链集合）；否则若 `linkFrom`（仅选了起点）→ 取消起点（`已取消链起点`，不记时间轴）；否则若有历史 → `handleUndo()`；否则提示 `没有可撤销的链操作`。`linkCanUndo = Boolean(linkFrom) || historyCanUndo(historyRef.current)`（旧 `linkHistoryRef/linkUndoCount/pushLinkHistory` 删掉）。数字键 6 仅在 `linkFrom || historyCanUndo` 时调用并 `kill(event)`。
- **测试/坑**：时间轴默认只显示近 3 块，bar 的 `labels` 长度不随 count；断言用 `count` + 最后 3 项（连续撤销聚合 `撤销 ×2`，原 `链` 块被折叠/被 `撤销 ×2` 替代）。`clearButton` 的 `onClick` 走 `onUndoLink`（默认回落 `onUndo` 便于直接 toolbar 测试）；实际 BoardCard `onUndoLink: handleLinkUndo`。合成 `MfLinkUndo` 用 `candidates:{r1c2:[1,2],r1c3:[1,2]}`（bivalue）自动强链。
- **计数**：classic **75/75 + 26 图**；默认 MaEw **6/60/6 + 3/3 pin + 3/3 sidebar**（checks.mjs 链选项 5→6）；npm 10 文件；lint 0/0；self-test 18/18；GUIDE/READMEs 同步；reload 后刷新一次。


## 2026-12-22 深夜追加 8：强弱链层移到数字下面（不遮候选数）

- **用户原话**：「强弱链请放到候选数下面，不要遮住候选数」。
- **根因**：`renderBoardSvg` 单一 `overlay` 数组；links 在 `model.candidates.forEach` 与 ALS 前景之后 push，SVG 后画 → 盖住候选数字。
- **改法（最终）**：候选渲染拆成 `candBoxLayer`（背景盒）与 `candGlyphLayer`（数字+命中层）；ALS 背景移到 `// placed digits` 前（只画空格，视觉等价）。装配：fills/grid/框 → ALS 背景 → `overlay.push(...candBoxLayer)` → 链 path/dot 收集 `linkLayer` → `overlay.push(...linkLayer)` → 填数/假设徽章 → `overlay.push(...candGlyphLayer)` → ALS 前景 → source ring → XY 环/选区/外框。→ 链线/端子在**候选盒之上、填数与候选数字之下**（不盖数字，也不会被白框/候选色盒完全遮住同格弧线）；ALS 背景在链下；`linksrc` 空心环在候选层上方（半径 8.6 只框住所选候选，不填充）。不改变 stateId/data/点击。
- **测试**：`test/classic.test.mjs` 用 `walk` 顺序验证 link path + dots 在首个 `[data-sb-candidate]`/`[data-sb-value]` 前、候选色盒在首个 link path 前（`coloredEd`），source ring 在候选后；`ui-check/run.mjs` `classic 链撤销`（加 `candColors:{r1c2:{1:'green'}}`）探针 `linkBelowDigits` / `linkAboveBoxes` / `sourceAboveDigits`（`compareDocumentPosition & 4`）。截图 `classic-mefr-links-760.png` 人工看。
- **计数**：classic 75/75 + 26 图；默认 6/60/6 + 3/3 + 3/3；npm 10；lint 0/0；self-test 18/18。


## 2026-12-22 深夜追加 9：候选数假背景框（fake mask）与链弧线绕行

- **用户两连问**：「候选数加一个假的背景方框，这样就不会被链挡住了」→「链能用弧线绕开不相关的候选数吗？」
- **假框**：候选循环产出 `candMaskLayer`：boxed 候选 → `path[data-sb-cand-mask][data-sb-cand-mask-kind=box]` 填 `boxFill`、几何内缩 1px（保留真框描边）；unboxed → 16px（窄格 13px）圆角方块填 `cellFills[...]`，`kind=cell`；cellTinted（hlXY 或含高亮数字）时叠 `path[data-sb-cand-mask-shade]` 填 `theme.highlightFill`。装配：`candBoxLayer` → 链 path/dot → `candMaskLayer` → values/badges → `candGlyphLayer` → ALS fg → source ring → XY/选区。**不要用 `<rect>`**：ui-check `checkGrid` 严格计数 81 fills + frames + 1 outline；假框用 `<path>`。假框不进 `candColors`/快照/stateId。
- **绕行**：`linkObstacles` 在链代码内构建（排除端点本身），半径 = 板/假框半宽 + 3.2（unboxed：fakeSize/2+3.2；boxed：真实框 boxSize/2+3.2；tight framed 用同公式）。`linkArcPoints` 二次弧采样（步长~6px，N 24..96）；`linkArcHits` 点到线段距离 < o.r；`linkArcInside` 棋盘内边距 3；`linkSideOrder` 选更空一侧；`linkFindArc` D=4..130 整数，control=`mid + n*side*2D`，选最小可行 D；直线用 `[a,b]` 当折线判碰；同格/短链原自动弧先判碰。命中 → Q 弧 + `data-sb-link-avoid="true"`、`shape=arc`；未命中保持原样（跨格 line、同格/短链 arc）；无干净弧 → 退回原路径（假框截断）。**坑**：对称二次弧对靠近端点的不相关候选需要较大 D（例 r1c2:3 距端点 20px，D 需 ~23 而非 13），别误以为只需中点距离；d 字符串是 `M20.33 20.33Q82.33 66.33 144.33 20.33`（Q 前无空格）。
- **测试**：`test/classic.test.mjs` mask 顺序/属性 + `MfAvoid` 弧线（端点、min distance > 9.8）；`ui-check/run.mjs` `classic 链撤销` 探针 masks + 截图 `classic-mefr-link-masks-760.png`；新 `classic 链弧线绕开不相关候选数` + 截图 `classic-mefr-link-avoid-760.png`。
- **计数**：classic **76/76 + 28 screenshots**；默认 6/60/6 + 3/3 + 3/3；npm 10；lint 0/0；self-test 18/18；GUIDE/READMEs 同步；reload 后刷新一次。


## 2026-12-22 深夜追加 10：默认工具改为「高亮」

- **用户**：「我决定，把默认工具改成“高亮”」。
- `client.js` `DEFAULT_TOOL = 'highlight'`：新卡片/新侧栏/取消 ALS 构建器/重做后工具条默认落在高亮（`1–9 + XY + 清除`，11 项）；点已填格=点该数字高亮，选空格/多选/框选/长按保持高亮，Escape 只清选区、0/清除清高亮+选区；候选/填数仍按 W/Q 或对应页签切换，未选格数字键在填数/候选下仍触发高亮。
- **测试改造要点**：`test/run.mjs` `DEFAULT_TOOL` 断言改 highlight；默认套件 `select`/`ready`/pinned/sidebar 默认断言改高亮（`ready` 便签允许高亮说明；pinned/sidebar 先切候选再点 `candidate:*`）；经典套件初始给定/ALS 打开/无 ALS 卡/取消构建器/420 断言改高亮，原本直接点候选按钮的流程（给定锁定、自动高亮共用状态、自动1、全标、侧栏 live 同步）先按 W；`showcase` 截图先点候选页签再点 `candidate:4`。注意 UI harness 脚本大量地点依赖「默认候选」，改默认工具后要逐项分清「先切候选」还是「改断言」。
- **计数**：classic **76/76 + 28 screenshots**；默认 MaEw **6/60/6 + 3/3 pin + 3/3 sidebar**；npm 10 文件；lint 0/0；self-test 18/18。新 Client 需刷新一次 DSH 页面加载；当前卡片 `Nx12` 的用户草稿不受工具默认值影响（草稿不保存 mode）。


## 2026-12-23 上午：候选「只删」开关（全标→只删流程）

- **用户**：「候选数内加个开关，只删除数。我现在这种策略只需要删除候选数」→ 在候选选项行（1–9 + 全标 + 清空 = 11）后加第 12 个 **`只删`** 开关（`candidate:deleteOnly`，`data-sb-candidate-delete-only`，`aria-pressed`），localStorage 持久化（默认关；重做不重置）。
- **语义**：开启后选格时 1–9 只删除已有候选、不新增；格内缺该候选 no-op（同引用，无历史）；已填格（给定/用户填数）不转换、不清值；只选已填格时 1–9/清空禁用；清空 `{type:'clearCandidates', candidatesOnly:true}` 只清候选；全标仍可补全；未选格数字仍高亮；多选按实际命中格记 `候选 −d rNcM` / `候选 −d 多格×N`（空操作不建节点）；关闭后恢复原 toggle（已填格可转候选）。`applyEditorAction` 增 `removeOnly` / `candidatesOnly`；`actionLabel` 用实际命中 cells 计算；toolbar 主卡/浮层/侧栏三处 props 透传 `candidateDeleteOnly` + `onCandidateDeleteOnlyToggle`。
- **UI 布局**：候选 12 项；侧栏手机 6 列×2 行正好排满（`optionCols = options.length > 10 ? 6 : 5` 不变），760 一行（12×52+11×5=679 在可用宽度内）；已填单选时数字/清空禁用但 全标/只删 可用。
- **测试**：`test/run.mjs` 新 reducer + toolbar 断言；`test/classic.test.mjs`/`test/assume.test.mjs` 候选选项 11→12；默认/侧栏/pinned 候选计数同步 12（`checks.mjs`、`ui-check/run.mjs`）；新 `classic 候选「只删」开关` + 截图 `classic-mefr-cand-deleteonly-760.png`。**计数**：classic **77/77 + 29 screenshots**；默认 **6/60/6 + 3/3 + 3/3**；npm 10 文件；lint 0/0；self-test 18/18。
- **题库补货**：新增 `build-hell.mjs`（地狱：22–24 给定、≥5 硬步骤、7–9 步、≥4 硬家族、≥1 链/染色；3 道）与 `build-inferno.mjs`（炼狱：21–23 给定、≥6 硬步骤或 ≥5+XY链+≥2 链、7–9 步；2 道）；连同第二批大师（5）与宗师（5）共 32 道（Nx01–Nx32）；`master-bank.batch1.json` 为第一批存档；补货阈值：未出硬题 ≤3 时再生成合并。


## 2026-12-23 下午：记录 / 分析 / 提示 = 存档 + 同步当前盘（跨设备统一）

- **用户**：先问「手机上的 record 之后，电脑打开的题目是另一个状态，不是统一的吗？」，然后「我希望 record 就是同步的意思」，再补「“记录”“分析”“提示”都应该有记录和同步的意思」。→ 三个 tag 按钮统一为 **存档 + 同步当前盘**。
- **Host**（`index.js` `/snapshot` POST）：保存快照/history 后，所有 purpose 都 `snapshotToCard(record)` + `writeCurrentStateMirror(record, card, body.sessionId, now)` → 重写 `current-card.json`、`sidebar.json`/`sidebar-<session>.json`、`live.json`/`live-<session>.json`；响应 `{synced:true}`（失败 `syncWarning`）。GET `/current-card` fallback 规则不变；2026-12-22 的「tag 不顶替 current-card」只约束 GET fallback 与非 tag 写入。record 也写 `current-card` 后，backtrack 测试里坏 record 也会短暂同步坏盘（被后续回溯覆盖；测试先断言 record 同步再清镜像）。
- **Client**：
  - `handleTag` 反馈统一追加 ` · 已同步当前盘（其他设备侧栏会自动跟随）`；payload 带 `sessionId`。
  - **侧栏 self-sync guard**：`SidebarBoard` 用 `followedAtRef` 跟踪已采用/已跳过的 `current-card.updatedAt`；`selfSyncRef` + `onTagSyncStart/Cancel`（BoardCard 在侧栏 tag 点击前 start、保存失败/`synced!==true` cancel；5s 超时）。轮询发现 updatedAt 变化且 `selfSyncRef` → 只推进 `followedAtRef` 不 remount，保住本地时间轴/草稿；非 self 更新（其他设备/聊天卡 tag/apply/backtrack）正常 `setLoad` 重挂 & 自动跟随。不变量：**同一侧栏里自己点 tag 不重挂；外部 current-card 更新必跟随**。
  - 时间轴不随 current-card 迁移；其他设备采用后从「开始」起算，快照/latest 保留 history 标签。
- **测试**：`test/host.test.mjs` 三种 tag 同步（分析/提示/记录分别验证 current-card+sidebar+live+updatedAt+stateId；history 6 行）；`test/backtrack.test.mjs` record 同步断言 + 清镜像；`ui-check/harness-entry.js` 对任意 tag 返回 `synced:true` 并 bump `__sidebarState.updatedAt`；`checks.mjs` 三种 tag 反馈都含 `已同步当前盘`；经典侧栏记录扩为 self-sync + 新 `classic sidebar 分析/提示 also 存档+同步当前盘`。计数：classic **78/78 + 29 screenshots**；默认 **6/60/6 + 3/3 + 3/3**；`npm test` 10 文件；lint 0/0；self-test 18/18。改动后需刷新 DSH 页面/重载插件。


## 2026-12-23 晚：时间轴回看保留灰色 future + 链「分组」状态按钮（Grouped X-Chain / 超X链）

- **用户**：①「我时间轴点回前面的步骤，后面的步骤先变灰可不可以，不要直接删掉这些操作。」② Nx30 完成后「其中 grouped 的 X 链在现有工具下无法完成标注，你想想怎么增加功能」→「应该加一个 grouped 的状态按钮就好了吧，然后 UI 设计一下。」
- **时间轴（非破坏性回看；覆盖 12-22 的截断语义）**：
  - `restoreHistory(i)`：不切 entries、不删；`h.current=i`；`applyHistoryState(entry.state)`；不 `setHistoryExpanded(false)`（展开保持）；`i===current` 提示当前节点；`i>current` 前进反馈 `已前进到：…`；`i<current` 回看反馈 `已回到：…（后面 N 个历史节点保留为灰色，可点灰色节点前进；新操作会丢弃后面的节点）`；`N = entries.length-1-i`。
  - `historyEffectiveStack` 只重放 `entries[0..current]`（忽略 future，包括 future 里的 undo 节点）；`historyCanUndo/historyUndoTarget` 基于 active stack；`historyFutureCount(history)`（导出）；`historySummary` 只输出 `entries.slice(0, current+1)`（快照 history 只带 active path；草稿仍存全量）。
  - `handleUndo`：`target=historyUndoTarget(h)`；若 `entries.length-1-current>0` 先 `entries=entries.slice(0,current+1)` 丢弃 future，再 push `撤销：…`；反馈 `已撤销：…（已记入时间轴；已丢弃后面的 N 个后续节点）`；`commitHistory` 本来 `slice(0,current+1)` → 新操作截断 future。
  - UI：`isFuture = block.firstIndex > current`；future 块 `data-sb-history-future="true"` 且不设 `data-sb-history-current`；style `opacity:0.42`、`filter:'grayscale(1)'`、背景透明、颜色 `var(--sb-muted)`、虚线边框，仍 `onClick restoreHistory(targetIndex)`；bar 增 `data-sb-history-future-count`；`hidden`/`nodeCount`/`labels` 仍是可见块统计（展开时含灰块）；`older` 文案不变。
  - **测试坑（760 时间轴）**：点 node3 后 `count 10` 不降、`current 3`、`expanded true`、`hidden 7`、`nodeCount 10`、`futureNodes 6`（块）、`futureCount 6`（entry）、`futureLabels` 6、`futureStyles` opacity≤.45+grayscale+pointer；点灰 node6 前进 → `current 6`、future 3；在 node6 填 r1c2=6 → `count 8`（future 截断），填后 r1c4:6 候选被清 → 链被剪 `links 0`，`candBoxes≥1`；Z → 9 条/8 灰?（`count 9`），Z 再 → 10 条、blocks **9**（两条 undo 合并 `撤销 ×2`）；点 `开始` → `count 10`、`current 0`、`blocks 9`（`撤销 ×2` 已合并）、`futureCount 9`、`futureNodes 8`、`futureLabels` 8（没有单独的「撤销：填」块）、`undo.disabled true`；新填 r4c8=8（先点选 r4c8，因选区仍在 r1c2）→ `count 2`、`expanded false`、`older null`；此时 `groups 15`（r4c8 在 ALS A 组，填入后该格组框只剩 15 个）。ALS builder 测试点旧「构建」→ `count 5` 保留/`current 1`、之后清除会截断 future。
- **链分组端点**：
  - 选项第 7 项 `分组`（`data-sb-option="link:grouped"`、`data-sb-link-grouped`、`data-sb-group-draft-count`、`aria-pressed`；label 草稿 n>0 时 `分组 N`）；`toolNumericCommand('link','7')={type:'link-grouped'}`；键盘调用 `handleLinkGroupedToggle`；`linkCanUndo` 含 `linkGrouped || groupDraft`。
  - State：`linkGrouped`（状态按钮）、`groupDraft`（`{digit,cells:[...]}`）；**必须把 `linkKind`、`linkGrouped` 加进 `boardSvg` useMemo deps**（否则 hit target 的 `onClick` 闭包还是旧 `linkGrouped=false`：点成员变成设 `linkFrom` 起点；本次踩坑）。`linkFrom` 可为单 `{cell,digit}` 或组 `{cells,digit}`。
  - 交互：分组 ON → 点候选：空→`{digit,cells:[cell]}`；不同数字拒绝；同格 toggle 加入/移出（空则 null）；再按分组：draft<2→退出清空；≥2 且无起点→设 `linkFrom=group`（源）；≥2 且有起点→`linkRelation`+`addEditorLink`（用 `linkKind`），成功 `commitHistory('链 强/弱 组3@… — …')`、`linkFrom=group`、退出分组；无效保留草稿+分组状态+不记历史；同端点抵消起点；Escape/clear/hide/undo/changeMode/applyHistoryState/reset 清分组状态。
  - 数据：endpoint 支持 `{cells:[...],digit}`（`normalizeLinkEndpoint`；2+ 同数字、行优先）；`isGroupLinkEndpoint/linkEndpointCells/linkEndpointCandidates/linkEndpointLabel(组3@r1c4+r1c5)/linkEndpointId(r1c4+r1c5:3)/linkEndpointAlive/cloneLinkEndpoint`；`normalizeEditorLinks`：分组必须同数字、两端不重叠（组-单：单格不在组内）；single-single 原逻辑；dedupe 按 endpoint pair。`cloneLinks` 深拷贝组 cells；`pruneEditorAnnotations` 分组任一成员候选失效→整条删；`linkRelation` 单-单路径保留原文案，分组路径：同数字/disjoint/候选存在→weak=all pairs peer（classic row/col/box；chaos row/col/same fill group）；strong=并集恰好等于某 unit 该数字全部候选（rows/cols/boxes；chaos rows/cols/颜色组）；strong⇒weak；错误含「分组弱链要求」「分组强链要求」；`addEditorLink` 显式强在弱-only 组上拒绝（`按当前候选不是强链：分组强链要求…`）。
  - Host `lib/vibe-ops.mjs`：`linkEndInfo/linkEndKey/linkEndNormalized`；`linkKindOf` 单-单原逻辑 + 分组路径（同规则）；`pruneWorkAnnotations` 分组成员缺候选→整条；`diffWork` linkKey 用 `linkEndKey`；`link` op 接受 `{cells,digit}`；`apply` 对组-组/组-单/单-组强/弱、无效、剪枝均有测试（`test/vibe.test.mjs` 独立 base stateId，避免 annotation-only apply 复用 stateId 覆盖 base 参考文件）。
  - 渲染：`linkGroupNodes`（draft + source + links 端点的组），`linkGroupVisuals` 计算 bbox/质心/role（source > draft > link）；链层先画 frame（`path[data-sb-link-group][data-sb-link-group-candidates][data-sb-link-group-role][data-sb-link-group-count][data-sb-link-group-draft]`，teal `#0f766e`/暗 `#5eead4`，draft 虚线 `5 4`，fill 淡）；link path 端点：组用质心；`fromId=linkEndpointId`（组为 `r1c4+r1c5:3`），组端点加 `data-sb-link-grouped`、`data-sb-link-from/to-group`、`-from/to-candidates`；obstacles 排除两端全部成员；组链 `useArc=false`（只有避障弧）。overlay 在候选层上方、`pointer-events:none`：成员 `circle[data-sb-link-group-member][data-sb-link-group-id][data-sb-link-group-role]` r9.2 + 组 bbox 右上 `组N` 徽标（`path[data-sb-link-group-badge]`+`text[data-sb-link-group-badge-text]`）；source 组额外 accent 圆角框 `path[data-sb-link-source="group:<id>"][data-sb-link-source-group]`。单源仍是 `circle[data-sb-link-source=cell:digit]`。
  - 快照/渲染测试：`classic.test.mjs` 组单测（行/宫/组-组强、弱-only、错数字、重叠、无效、显式强拒、auto/weak、label/id、duplicate、clone、normalize、整组剪枝、render attrs/帧/环/徽标/源框/draft、stateId、snapshot/parse 往返）；`ui-check` 新 `classic 链分组端点`（7 选项、7 开、草稿预览、提交源、组↔组强、组→单弱、无效保留草稿、修正、单→组强、3 links/3 frames/6 rings/3 组2、Escape 不动链、无溢出）+ `classic-mefr-links-grouped-760.png`。
- **计数**：`npm test` 10 文件全过；classic **79/79 + 31 图**；默认 6/60/6 + 3/3 + 3/3；lint 0/0；self-test 18/18；GUIDE/READMEs/ui-check README/SKILL 同步。


## 2026-12-25：奇趣 10 题（Nx36–Nx45）+ 网页内置 20 题 + reference 补齐

- **奇趣档**：`puzzles/build-jiqi.mjs`（`CURATED` 固定 10 条 givensKey；`--finalize` 重算入库/写 reference/合并 served+restock/重建 `web/src/puzzles.js`；`--verify` 独立唯一解 + 逐步 replay 规范路径 + reference/web 同步 + 无答案泄露，`--verify --all` 另核全题库 45 题路径不漂移；`--hunt` 探索候选池）；`puzzles/jiqi-bank.json` 为精选原稿。10 题主看家技巧各不相同：基础染色全明星 ① / 双色链三连 ② / X链＋鱼翼 ③ / 剑鱼八步全明星 ④ / 带鳍剑鱼 ⑤ / 唯一矩形 II ⑥ / BUG+1 ⑦ / 显性四数组 ⑧ / 22 给定·翼与鱼无XY ⑨ / 带鳍水母 Boss ⑩；规范路径 22–24 给定、6–14 步、5–10 硬招、4–8 类硬技巧、≤2 同类、≤1 XY 链（7 题 0 条）、区块排除 0–3、无强制链——**「有意思」= 技巧丰富不重复 + 每题一个看家技巧，不是更难**。来源：两轮约 10 万次随机扫描（初扫 40,000 + 二轮 ~6 万，含 22 给定探测）→ 约 2,700 条已评分 / 104 条独立验证 → 精选。`served` 加入 Nx36–Nx45（网页与 DSH 共用题库，避免重复发题）。
- **Web 20 题**：`web/scripts/gen-puzzles.mjs` IDS = 旧 10 + 新 10；`web/src/app.js` 增 `奇趣` 档（`LEVEL_ORDER/TONE.qiqi/DOTS 5`、`shortTitle` `奇趣练习→奇趣`、帮助/页脚 20 题、选关副标题奇趣说明）；`web/styles.css` `.level-tone-qiqi`（亮 `#0f766e` / 暗 `#5eead4`）；`web/test/puzzles.test.mjs` 守 20 题构成/无泄露/唯一解；getBBox 验证与截图见 `web/README.md`、`artifacts/web-redesign/picker-*-2026-12-25-*`。
- **reference 补齐**：`reference/Nx28.json`–`Nx31.json` 此前缺失，已由 `--finalize` 按题库给定补齐（只补缺）；`--verify` 核对全题库 reference 齐全。
- **修 UR1 检测器反转 bug**：`lib/techniques.mjs` `detectUniqueRectangle1` 旧实现删第四格「额外候选」（= 删真解数字，如 `r4c4=[1,2,4]`/pair `{2,4}`/真解 1 被误删）；改为删 `pair`、保留额外候选，explanation 同步。`test/techniques.test.mjs` 改正钉错结果的旧断言 + 加真实盘面形状回归（不删真解）；全插件 `npm test` 12 文件全过；`--verify --all` 45/45 旧路径不漂移。UR1 修正后可跑出 3 条 UR1 canonical 候选（hunter-rare 验证），本批未选用。
- **稀有钩子结论**：规范 simple-first 路径未发现纯水母 / 隐性四数组 / 隐性数组 / 通用 UR；起重机被 X 链优先级结构性抢占；`hidden-groups` 与通用 UR 被更高优先级检测器覆盖；23–24 给定未发现「开局自动1 填 0 格」；22 给定全池仅 1 条达标（= Nx44）。
- **命令**：`node puzzles/build-jiqi.mjs --verify --all`；`cd dsh/plugins/sudoku-board && npm test`；`cd web && npm test && npm run build`；部署由 `deploy-web.yml` 在 main 变更 `web/**` 或 `puzzles/classic-bank.json` 时自动构建并推 `gh-pages`。
