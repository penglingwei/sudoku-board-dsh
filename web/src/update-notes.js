// 续三十（2026-12-29 13:33–13:47 用户反馈）· 更新说明面板内容。
// 随每次发布手工维护；updatedAt 用于面板/确认条显示（本地时区 CST 文案）。纯数据模块，方便单测/审阅。
export const UPDATE_NOTES = {
  updatedAt: '2026-12-29 14:25 CST',
  title: '续三十 · 2026-12-29 下午',
  intro: '这一批对应 13:33–13:47 的反馈：Nx57 的 WXYZ-Wing（r3c9:5）、ALS 工具按选区自动推断 A/B/C、补 WXYZ-Wings。',
  implemented: [
    'WXYZ-Wings（4Y翼）加入「翼」：4 格 4 数字的两组 ALS（2+2 或 1+3，组内格在同一行/列/宫）由受限公共数 X 相连、Z 为另一公共数 → 删同时看见两组全部 Z 的格；无目标格时报「成立但无可排除」inert。',
    'Nx57 3166aabc 你选的 r2c4/r2c7/r3c5/r3c6：翼现在命中 WXYZ-Wing，删 r3c9:5（r3c9 的 1、7 保留；r2c4:9 保留）；也可以选候选（每格点 1 个候选）命中。',
    'ALS 工具改造：不再手动分组——选好 A/B/C 组格（或选候选）后点 ALS，自动推断 A/B/C 与 digits、X/Y、Z、目标格并画 notation/legend；时间轴记「ALS：按选区推断 ALS-XY-Wing…」，可撤销。',
    'ALS 选区不完整/不匹配时如实报「未识别到 ALS-XY-Wing」并保留选区，可调整后再点「推断」(4) 或手动分组；手动 A/B/C 分组仍保留作兜底。',
    '测试：新增 alswxyz 闭环 11 项（ALS 选格/选候选/不足如实失败/撤销 + WXYZ 选格/选候选/撤销）；classic 单测 + WXYZ 翼单测/矩阵 79/79；全量 38 loops / 705 checks。',
    '说明/更新日志/README/SKILL 同步：翼 = XY-Wing / XYZ-Wing / WXYZ-Wing / W-Wing；求解器/逻辑不是求解器不变。',
  ],
  pending: [
    'WXYZ 只识别单元内 ALS（2+2 / 1+3）；非单元的 1+3 大组 ALS-XZ（如 Nx57 同 4 格还能推出的 r3c4:9）暂不自动报。',
    '5Y/VWXYZ-Wing（5 格 5 数字）、M-Wing/S-Wing 等更少见的翼未实现；主流 4 种（XY/XYZ/WXYZ/W）已齐。',
    '难度评分尚未做：调研到没有官方统一标准（网站多用自家标签/分数；SE 评分 1–11 是解题圈常用数值参照；HoDoKu 是技巧驱动难度）；等你选 HoDoKu 风格 / SE 风格 / 两者都显示。',
    'ALS 自动推断只从「你选的格 + 选中候选所在格」里找 A/B/C（可带目标格/候选），不会猜没选的格；真机触摸未手测；更新说明随发布手工维护。',
  ],
}

export default UPDATE_NOTES
