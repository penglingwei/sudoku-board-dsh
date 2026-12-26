# 产品实测 QA 归档

- `qa-report.md`：桌面 + 手机/触控/深色 两份真实探索测试报告合并版（2026-12-26 23:59 – 2026-12-27 00:25，headless Chrome 144 + CDP 真实鼠标/键盘/触摸事件，非脚本 happy-path）。
- `report-desktop.md` / `report-mobile.md`：分端原稿。
- 精选 Before/After 对比与修复后截图：`artifacts/qa-fixes/`。
- 修复后的回归闭环：`web/scripts/tool-loop-check.mjs` 的 `qa` loop（19 checks，进部署 CI；共 19 loops / 212 checks）。
