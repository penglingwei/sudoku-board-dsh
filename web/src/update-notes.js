// 续五十二（2027-01-02 上午）· 更新说明面板内容。
// 来源：2027-01-02 11:07 用户「各种翼可能都有问题哦，你都排查一下」（无指定盘面）→ 翼组 4 类（Y/XYZ/WXYZ/W）全量审计：
// 检测公式完整（W 23/23、WXYZ 3014/3014 与暴力枚举一致）；问题在选区组合——WXYZ 4 格被更短翼顶替丢删数、多条/混合翼 miss、惰性 Y/XYZ miss。
// 随每次发布手工维护；updatedAt 用于面板/确认条显示（本地时区 CST 文案）。纯数据模块，方便单测/审阅。
// 注：上一版（续五十一，硬核第五弹 Nx86–Nx95 / 网页 70 题）已随 PR #78 上线，本批在其之上叠加；续五十的 Nx76 W 翼修复保持。
export const UPDATE_NOTES = {
  updatedAt: '{{NOTES_TIME}}',
  title: '续五十二 · 2027-01-02 上午',
  intro: '2027-01-02 11:07 用户「各种翼可能都有问题哦，你都排查一下」→ 对翼组 4 类（Y / XYZ / WXYZ / W）做全量审计（92 盘面 × 暴力枚举/单条/多选/混合/惰性）：**检测公式本身完整**（W 翼 23/23、WXYZ 3014/3014 与暴力枚举逐条一致）；真问题在**选区的组合/并集与惰性**：WXYZ 4 格被 XYZ/Y/W 顶替丢 WXYZ 删数、多条 WXYZ 与混合翼 miss/丢删数、惰性 Y/XYZ 不报。本批修复并补齐测试/E2E/证据（47 条工具闭环 / 809 断言）。',
  implemented: [
    '**WXYZ 4 格不再被更短翼顶替**：选 WXYZ 4 格时若其中 3 格同时构成 XYZ/Y 翼（甚至 W 翼），旧版只报更短翼、把 WXYZ 自己的删数整组丢掉；现全部命中实例保留并**并集**删数——Nx26 选 r4c6/r5c6/r6c6/r8c6 报「XYZ-Wing、WXYZ-Wing」，除 XYZ 的 r5c5:9/r6c4:9/r8c6:9 外，WXYZ 的 r3c6:4/r7c6:4/r7c6:6 也报出并删除。',
    '**多条/混合翼多选并集**：两条 WXYZ 8 格（Nx26 → 7 删数）、Y 翼 + XYZ 翼混合 6 格（Nx79 → 11 删数，报「XY-Wing、XYZ-Wing」）、W + WXYZ（r27 → r1c3:5 + r3c9:5）、XYZ 3 格 + 待删格恰构成 WXYZ（Nx36 → 两翼都报）——旧版 miss 或只报其一。',
    '**惰性 Y / XYZ 翼**：成立但无可排除（3 格全选、公共候选无处可删）时与 W/WXYZ 一致报 `inert`「成立但无可排除（不是矛盾）」，0 删数、不写盘；默认整盘 find / 下一步提示 / 求解器/SE 仍只报 active。例：Nx76 858a5812 的 r6c1/r7c1/r9c1（Y 翼）、R22 ring 的 r1c1/r1c2/r6c1（XYZ 翼）。',
    '**严格边界保持**：只选部分格 / 多选无关格仍 miss（R32 r9c9+r3c2+r5c3、R28 Sky 4 格）；惰性 W 选双值格对时若另有 active 翼靠显式选区成立仍报 active，靠双色网/注释兜底的 active 仍被严格校验挡住（R49 Nx73 惰性 W、R50 Nx76 六格 W/惰性 6 格/注释场景全保持）；R40 同格候选对、R46、solver/next-hint/SE 整盘口径不变。',
    '**审计与测试**：`/tmp` 审计脚本入库 `artifacts/r52-wings-audit/`——92 盘面 × 4 类翼：单条全选/全候选/每格一候选/模式+待删格 391/391；只选 2 格仅剩「WXYZ 需 4 格」等预期语义；同种多选 665/665、混合多选 175/175 全并集；惰性 Y/XYZ 135/135。代码：`techniques.mjs` detectYWing/detectXYZWing inert；`logic-tools.mjs` 翼家族 wingCovered/触发/并集/active 优先。插件 `techniques.test` + web `logic-tools.test` 7 组 + E2E `r52` 16 checks。',
    '**Before / After 与上线**：Before = 线上 main `8152ec18d737`（含续五十一硬核第五弹）→ After = 本批（合并 `{{MERGE}}`，deploy run `{{RUN}}` success，live `{{MERGE12}}`）；真实 Chrome 探针同 5 场景 Before/After（Nx26 WXYZ 4 格、Nx26 两条 WXYZ、Nx79 Y+XYZ、Nx76 惰性 Y、R22 惰性 XYZ + R32 边界）截图与 facts 在 `artifacts/r52-wings-audit/`（before/、after/、live-after/、并排图）。',
  ],
  pending: [
    '鱼组（X翼/剑鱼/水母/带鳍）单条/单技巧多选核对通过（441/441 + 441/441），但同技巧多选 20/404 与跨鱼种多选 880/1115 仍是「覆盖最多的一种」而不并集（如细鳍三剑鱼与带鳍 X翼同选只报覆盖更大的鱼）——本轮只修翼组，鱼组并集未改。',
    'M/S-Wing、VWXYZ 翼、AIC 整盘枚举、强制链/网等更广翼/链仍未做；WXYZ 只做四格 2+2 ALS 形态，更大 ALS 翼（5 格以上）仍不支持。',
    '本轮未做真机手测（headless 1280×900 真实鼠标 + 单测/E2E/CI 覆盖）；审计只覆盖 92 个盘面（fixtures + 60 内置题全标），不含混沌盘（翼工具仅经典 9×9）。',
    '续五十一（硬核第五弹）遗留待办不变：右边栏题库 Nx01–Nx65 与网页 70 题未统一、`reference/Nx86–Nx95.json` 未入库、全库 7+ 仍只有 Nx73–Nx75 三道等。',
    '续五十（Nx76）的同数字端点 XY链只在有显式选区时启用（整盘 find/求解器/SE 保持旧口径）；其余非翼工具（数对/数链/数环/鱼/ALS）选区组合仍以各自既有口径为准，本轮未改。',
    'Nx93/Nx95 的 SE 7.0 来自强链环（全 10 题 maxTechnique 均为 strong-ring）；第三弹 `hard3-bank.json` 的 Nx66–Nx69 旧 `se` 字段仍未回写（页面以 `se-ratings.js` 重算为准），第五弹已用重算值。',
  ],
}

export default UPDATE_NOTES
