# 标注视觉调研证据（2026-12-27）

来源：subagent 对本地构建（`09:47` 构建，`web/dist`，Chromium headless）的现状审计 + 真实尺寸/对比度/遮挡探针。
- 完整报告：`docs/annotation-visual-research.md`；规范：`docs/annotation-visual-spec.md`；静态 lint：`web/test/annotation-spec.test.mjs`（29 checks）。
- `metrics.json` / `probe3.json` / `contrast.json`：候选盒尺寸/覆盖率、链可见比例/端点、对比度/色弱 ΔE 等原始读数（旧构建基线；其中 CON-01/02/03/04、OCC-01、CVD-01 已在 PR 修复并由 lint 钉住；OCC-02/03 等见 spec §14 未落地清单）。
- `*.png`：现状截图（密格浅/深、手机、白框浅/深、Before/After 模拟 30–35）。
