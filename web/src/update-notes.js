// 续三十六（2026-12-30 上午 · 右边栏对齐第一批）· 更新说明面板内容。
// 来源：12-29 17:24 用户「数独 dsh 右边栏插件跟 github pages 网页对齐，功能都对齐」顺延项；
// 12-30 11:47 用户「昨天网络断了导致没有开发完的需求还在开发吗？」→ 继续做并上线右边栏「选择题目 / 切题 / 每题目进度 / SE 参考分 / 做过 / 随机一题」。
// 随每次发布手工维护；updatedAt 用于面板/确认条显示（本地时区 CST 文案）。纯数据模块，方便单测/审阅。
export const UPDATE_NOTES = {
  updatedAt: '12:20 CST',
  title: '续三十六 · 2026-12-30 上午',
  intro: '这一批兑现 12-29 17:24「右边栏插件跟网页功能对齐」里的题库/选关/SE/做过/进度/切题：右边栏新增「选择题目」按钮 → 内置 Nx01–Nx65 目录（9 个等级筛选 + 做过 + 全部 + 随机一题 + SE 参考分 + 已填/候选/进度条）；切题写共享当前盘面并让右侧栏/其他设备跟随；每题目进度（marks + timeline）本地保留，重做回题目最初会清掉该题存档。',
  implemented: [
    '右边栏顶部新增「选择题目」触发按钮（data-sb-puzzle-trigger）+ 当前题标签（Nx55 · 硬核 · SE 6.7 / 已做 N 道）：点开内置 Nx01–Nx65 选题目录（data-sb-puzzle-picker）；再次点击当前题、Esc、×、点遮罩均可关闭；窄到 360px 仍完整可滚动。',
    '选题目录：65 题 = Nx01–Nx65（reference/Nx*.json 题面 + 标题/副标题/等级）；筛选胶囊按 硬核 → 奇趣 → 炼狱 → 地狱 → 宗师 → 大师 → 挑战 → 进阶 → 中等 顺序 + 做过 + 全部；每张卡显示 编号/关卡名/等级/SE 参考分（SE 6.7）/已填 n/81/候选 m/进度条/当前徽标；右上「随机一题」（从当前全部目录随机换一题，不含当前题）；做过 = Host 存档或当前题有 marks/进度（filter 实时过滤）。',
    'SE 参考分：新增 lib/puzzle-catalog.mjs（scripts/gen-puzzle-catalog.mjs 生成，65 题 + SE 现场按 web/src/se-rating.js seRate 算一次固化；不写答案/求解路径）；Nx01 2.0、Nx04 4.4、Nx25 6.5、Nx35 6.5、Nx55 6.7、Nx65 6.5。',
    'Host 新路由：GET /sudoku-board/puzzles（65 题目录 + levels + currentId + 每题 progress{filled,candidates,candidateCells,percent,hasProgress,edited,saved,atInitial}）；GET /sudoku-board/puzzle（当前题或 ?id=Nx55 预览：card/restored/source/stateId）；POST /sudoku-board/puzzle {id, sessionId} 切题（校验 Nx01–Nx65）；POST /sudoku-board/puzzle-progress {id, clear:true} 清该题存档；current-card GET 保持旧字段 card/ok/source/updatedAt 不变（puzzleSwitch 标记走 /puzzle 与文件）。',
    '切题写入：POST /puzzle 原子写 current-card.json（含 puzzleSwitch:true）+ 右侧栏/实时镜像（sidebar.json、sidebar-<session>.json、live.json、live-<session>.json）；返回 {ok,id,title,card,updatedAt,puzzleSwitch:true,restored,stateId}；其他设备/右侧栏轮询 current-card 自动跟随；切回同一题是 no-op（puzzleSwitch:false, unchanged:true）；MaEw/Mefr/导入题不保存 base。',
    '每题目进度：离开某题时若该题有 marks/进度（填数/候选/颜色/链/候选色/双色/ALS/假设等）→ 把当前 base card + 最近 live state 存到 puzzle-progress/<id>.json；返回该题时 restored:true 并还原 base card（草稿里 marks + timeline 一起恢复）；题目最初（只剩 givens）不存档；「重做」到题目最初会 POST 清掉该题存档（sidebar onEditorState 检测重启节点）→ 再离开不会存；puzzle-progress 目录自动创建，损坏/旧格式安全忽略。',
    '右边栏草稿按题目稳定 scope：sidebar:<puzzleId>（原来 sidebar:<updatedAt>）；旧版 sidebar:<updatedAt> 草稿在加载时自动迁移到新 scope；裁剪时保留所有 sidebar:* 草稿（不再只留 4 个）；切题 remount 跳过「旧草稿过期」守卫（skipStaleDraftGuard，puzzleSwitch 标记由 /puzzle 读；current-card GET 不在响应里加字段）→ 切回 Nx55 时旧 savedAt 草稿也能恢复 marks + timeline（实测 r1c1=1、25 值、stateId ca3fe8ca 恢复）；其他设备跟随 puzzleSwitch 时同样跳过。',
    'sudoku_board 工具新增 action "puzzle"（别名 "switch-puzzle"）：{"action":"puzzle","id":"Nx55"} 直接切共享当前盘面，不需要 tag、也不发新 card fence；返回 ok/id/title/card/updatedAt/puzzleSwitch/restored/stateId；之后 sidebar/current 反映新题；未知 id 返回 ok:false + 提示 Nx01–Nx65。',
    '测试/证据：新增 test/puzzle-switch.test.mjs（8 组：65 题目录/等级顺序/SE/进度 · /puzzle?id 与 Client parseSpec stateId 一致 · 切题写 current-card+sidebar/live 且旧 current-card 字段不变 · 编辑后离开存 puzzle-progress/<id>.json 并 restored:true · 同题 no-op · clear/重做/题目最初离开不存档 · MaEw 不存/非法 id/跨域拒 · action puzzle）；真实浏览器侧栏 harness 13 项（选择题目/65 卡/9+做过+全部 chips/硬核 20 中等 3 做过 1/切 Nx55→切 Nx56→带旧草稿切回恢复 25 值/重做清档回 24 值/随机/ Esc 关闭/360 宽不溢出/close），截图见 artifacts/r36-sidebar-picker/。',
  ],
  pending: [
    '右边栏与网页的其余对齐继续下一批：计时/暂停、完成卡、数独求解器（下一步提示）、导入/导出（记录/状态/题面）、说明/帮助、更新说明面板、部署 Prompt、以及右边栏的逻辑工具页签（当前仍只在网页端）；本批只上线题库/选关/SE/做过/进度/切题与 action=puzzle。',
    '题库范围差异：右边栏选题目录 = Nx01–Nx65（65 题，含 Nx01–Nx24 入门/进阶/挑战/大师与 Nx34/35 等）；网页选关仍是 50 题（Nx25–Nx34、Nx36–Nx75，Nx35 不在网页内置）——是否统一到同一题库留待下一批确认。',
    '切题进度恢复依赖本机 localStorage 草稿（marks + timeline）；Host 侧只存 base card + 最近 live state 用于进度/已填展示与跨端跟随；换浏览器/清 localStorage 后会回到 base card（Host 的 live state 仍保留供当前题显示）；坏草稿/配额满时保留 base card 不阻塞切题。',
    '今天 11:57 新需求（ALS 子菜单「执行」真实删数；数链先画链 + 标删数 + 「执行」按钮，并按染色/强弱链笔记做相关性加权；风筝线/摩天楼误报 X+1 与「命中策略却无删数」）作为续三十七单独立项处理，不在本批范围内。',
    '真机触摸手测仍待补；360px 窄侧栏与 420px 桌面侧栏已用真实 Chrome 鼠标验证；选题目录 65 卡一次性渲染、窄屏自动 2 列、无横向溢出。',
    '续三十五已列仍待处理沿用：我的技巧难度按时间轴可记录操作统计；题目 SE 为自算参考分（非官方）；分享为系统分享/复制文案未生成图片卡；续三十三待处理项沿用。',
  ],
}

export default UPDATE_NOTES
