# 续四十四 · 电脑端「数独求解器」提到一级菜单 + 「说明」分章节

> 用户 12-30 14:05：「电脑端怎么没有看到数独求解器的按钮，放到一级菜单里。『说明』太冗长了，结构化一点，分章节。」

## 1. 改动

**① 顶栏一级菜单「数独求解器」（`web/src/app.js` / `web/styles.css`）**
- 桌面顶栏 `.controls` 新增一级按钮 `数独求解器`（`data-web-solver-top`，在「说明」右侧；≥1040px 且高度≥560px 显示，和部署按钮同一断点；更窄屏/手机仍在「更多 → 数独求解器」）。
- 点击直接用 `openSolver()` 打开求解器弹层（不先进说明、不经过「打开数独求解器（下一步提示）」二级按钮）；标题/提示：`数独求解器：按当前盘面给下一步提示（技巧/理由/填删；只读；与逻辑工具分开）`。
- 说明弹层里的「打开数独求解器」按钮、手机「更多 → 数独求解器」保留；1440/1280 顶栏实测不溢出（`scrollW=vw=1280`）。

**② 「说明」重排成章节（`web/src/app.js` `helpParagraphs()` + `styles.css`）**
- 原 17 段平铺（约 2195px 滚动高）→ **7 个可折叠章节 + 顶部章节目录（TOC）**：
  1. 快速上手 · 选题目 / 导入 / 进度（默认展开）
  2. 数独求解器（下一步提示）（默认展开；内含「打开数独求解器」按钮）
  3. 逻辑工具（数对 / 数链 / 数环 / 翼 / 鱼 / 剩余 / 唯一解 / ALS）与评分（默认展开；新增评分段：SE 技巧共识 + 体验参考，含 arXiv 来源）
  4. 工具与快捷键 / 时间轴 / 触控（折叠）
  5. 计时、更新与主屏（折叠）
  6. 导入 / 导出（折叠）
  7. 部署你自己的页面（复制 Prompt 给 AI Agent）（默认展开；部署说明/复制按钮保持原位）
- 顶部目录 chips：`快速上手 / 求解器 / 逻辑与评分 / 快捷键 / 计时 / 导入导出 / 部署`——点 chip 自动展开对应 `<details>` 并滚到章节；折叠章节标题带 ▸/▾；弹层标题改为「使用说明 · 分章节」。
- 保留全部既有锚点/数据属性（`data-web-help-logic-note`、`data-web-help-solver-note`、`data-web-solver-open`、`data-web-deploy-help`、`data-web-deploy-prompt-copy/text`），页脚 `details.help` 复用同一套分章节结构；原有导入/导出/快捷键/触控/计时/主屏文案未删（只是归章/默认折叠，点开即读）。
- 新增说明段「评分（续四十三）」（`data-web-help-rating-note`）：双轴定义 + 调研来源（arXiv:1403.7373 / arXiv:2507.21137）+ 简单题不加成规则。

## 2. Before / After（真实页面 1280×900；Before = live 续三十九 `ecc41249f4b0`，After = 本批本地树同场景）

**顶栏：没有求解器入口 → 一级菜单「数独求解器」**
![header](r44-before-after-header.png)

左：Before 顶栏只有 更新日志/说明/导出记录/导出状态/导入/复制部署 Prompt/GitHub；求解器只能进「说明」里找（手机在更多里）。右：After「说明」右侧直接有「数独求解器」一级按钮（x=763、宽 89、高约 34；顶栏无横向溢出）；点击直接弹出求解器（`solverFromTop.open=true, helpOpen=false, places=['填 r3c4=6']`）。facts：`before/before-facts.json`（controls 无 数独求解器；solverTop=null）、`after/after-facts.json`（controls 含 数独求解器；solverTop vis=true x=763 w=89；solverFromTop）。

**说明弹层：17 段平铺长文 → 7 章 + 目录（可折叠）**
![help](r44-before-after-help.png)

左：Before 标题「使用说明 · 快捷键」，17 段平铺无标题/无目录，正文滚动高 2195px（`h2s=[]`）。右：After 标题「使用说明 · 分章节」，顶部 7 项目录（单行）；7 个章节（快速上手/求解器/逻辑与评分/快捷键/计时/导入导出/部署），其中前 3 个与部署默认展开、其余折叠；正文滚动高 1833px（减少 362px，结构可跳转）；新增评分说明段。facts：before `paras=17, chapters=0, bodySH=2195` → after `paras=18, chapters=7, bodySH=1833, toc=[快速上手,求解器,逻辑与评分,快捷键,计时,导入导出,部署]`。

**求解器入口：Before 必须先开说明再点按钮 → After 顶栏一级按钮直接打开**
![solver](r44-before-after-solver.png)

左：Before 从「说明」里点「打开数独求解器（下一步提示）」进入（`solverFromHelp.helpOpen=false`、标题「数独求解器 · 下一步提示」、Nx25 下一步 `填 r3c4=6`）。右：After 点顶栏「数独求解器」一步直达同一弹层（`solverFromTop.open=true`、`helpOpen=false`、`places=['填 r3c4=6']`、弹层 580×872 在 900 高视口内）；说明里的旧按钮仍可用（`after-solver-from-help.png`）。

## 3. 验证

- E2E 本地（全部 PASS）：`solver` **20/20**（新增：顶栏求解器按钮可见/在 `.controls`；点它直接开求解器且说明不打开；说明分章节/TOC 7 项/7 章/求解器+部署默认展开/评分段含 arXiv 引用）；`deployprompt` 17/17（部署区在分章节后仍可见、复制 Prompt 文本长度 1855 一致、768 折叠 `details.help` 可展开）；`picker` 18/18；`finishcard` 11/11；`als` 8/8（R40 修改后的新 ALS 语义，旧用例修正）；`r37` 14/14、`alswxyz` 14/14、`logicsel` 36/36、`recordimport` 14/14、`v1tools` 32/32、`testdev` 37/37、`update` 21/21（R40 批）。
- 全量 41 loops 由部署 CI 验证（见上线记录）。
- 移动端：≤959 隐藏桌面按钮（`solver-top` 同 `help-open` 仅在 ≥1040 显示），手机仍走「更多 → 数独求解器」；`solver`/`v1tools`/`ui` 等既有手机布局断言不受影响（见 CI）。

## 4. 局限

- 分章节把部分长参考内容（快捷键、计时、导入导出）默认折叠，首次找细节需点开或点目录（快速上手/求解器/逻辑与评分/部署默认展开，主路径不受影响）。
- 顶栏在 1040–1180px 宽度下会同时出现「说明 / 数独求解器 / 复制部署 Prompt」等按钮；1280 实测不溢出，1024 及以下沿用原隐藏规则（求解器在说明/更多里）；未对 1040–1200 每一档做像素断言。
- 说明正文仍保留原有长文案（只是分组折叠 + 新增评分段），没有逐句改写精简；若还想更短，可下一批把各章正文再压缩成要点列表。

## 5. 上线验证（deploy 52694916980）

- 功能修订：PR #70 head `8bc30b0f` → merge `dd9e8439ad04`；deploy `52694916980` **success**（41 loops / **750 checks** / 0 failed）；`version.json` = `dd9e8439ad04`；`app.js` 含 `data-web-solver-top`/`数独求解器`/`data-web-help-chapter`/`评分（续四十三）`。
- live 探针（`live-after/live-after-facts.json` + `live-after-*.png`，真实线上页 1280×900）：
  - 顶栏：`controls` 含「数独求解器」（x=763、w=89、可见）；点它直接开求解器：`solverFromTop = {open:true, helpOpen:false, tech:'Nx25 · 当前盘面 24/81 格…'}`、`places=['填 r3c4=6']`；说明内旧按钮仍可用（`solverFromHelp.open=true`）。
  - 说明：标题「使用说明 · 分章节」；7 章 `[start(open), solver(open), logic(open), tools, timer, io, deploy(open)]`；目录 7 项 `[快速上手, 求解器, 逻辑与评分, 快捷键, 计时, 导入导出, 部署]`；正文段数 18、滚动高 1833px（Before：17 段/0 章/2195px）。
  - 求解器弹层 580×872、视口 900 内（`solverFromHelp.rect={t:14,b:886}`）。
- 回填：`web/changelog.html` 占位/计数修正随 artifact/docs 回填提交上线；最终 live 版本 = 回填提交 sha（见 PR #70 评论）。
