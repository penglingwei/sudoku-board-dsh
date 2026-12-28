# sudoku-board ui-check (real-browser detector)

Renders the **real** `BoardFence` from `../client.js` with real React 19 + ReactDOM
in headless Chrome, then checks the rendered DOM/SVG independently of the
renderer's own geometry. The Node-only `test/run.mjs` fakes React; this tool is
the visual/DOM verification the plugin README points at.


> **2026-12-28 下午（续十四）**：键盘矩阵改为 `Q/W/E/R/A/S/D/F`（填数/候选/着色(颜色)/高亮/链/候选色/双色/ALS），混沌 `边界` = `T`、经典 `T` 忽略；`checks.mjs` `wantKeys/modeKeys` 与 `run.mjs` 按键/提示/角标断言已同步（MaEw `Q/E/T/R/A/S/D/W`、overlay `Q/E/T/R/W`）。

## Run

```bash
# from the workspace root: examples/hint-H.json + ui-check/fixtures/*.json at 760px and 420px
node dsh/plugins/sudoku-board/ui-check/run.mjs

# one spec, one width, custom output dir
node dsh/plugins/sudoku-board/ui-check/run.mjs --spec dsh/plugins/sudoku-board/examples/hint-H.json --width 760 --out artifacts/ui-card

# classic Sudoku mode (Mefr initial seed): 76 checks + 28 screenshots
node dsh/plugins/sudoku-board/ui-check/run.mjs --classic

# pure border-checker self-tests (no browser, no deps)
node dsh/plugins/sudoku-board/ui-check/run.mjs --self-test

# machine-readable report (single JSON object on stdout; exit code still 0/1)
node dsh/plugins/sudoku-board/ui-check/run.mjs --json
```

Exit code is `0` when every self-test + every check on every spec × width passes,
`1` on any failure (each failure is printed as a `[FAIL] …` line with details),
`2` for bad CLI arguments.

### Flags

| Flag | Meaning |
|---|---|
| `--spec <file>` | Fence JSON (the file content is passed verbatim as the fence body). Repeatable. Default: `examples/hint-H.json` + `ui-check/fixtures/*.json` (sorted). |
| `--width <px>` | Chat column width(s) to test; repeatable or comma-separated. Default: `760,420`. Task requires at least 760 and 420 (narrow/wrap check). |
| `--out <dir>` | Screenshot output dir. Default: `<workspace>/artifacts/ui-card`. |
| `--json` | Print one JSON report (`runs[].checks[]`, `failures`, `selfTest`, `chrome`, …) to stdout instead of PASS/FAIL lines. |
| `--keep` | Keep the temporary harness dir + Chrome profile dir and print their paths (for debugging). Cleaned up by default. |
| `--self-test` | Run only the pure checker self-tests and exit (also runs automatically before every normal run). |
| `--classic` | Run classic-Sudoku checks on `seed/Mefr.json` instead of specs: 23 locked givens, 4 heavy 3×3 box lines, no clue glyphs/compact viewBox, 8-tab toolbar (`Q/W/E/R/A/S/D/F`; `T` ignored), given locking, candidate/fill, user-fill accent style, shared highlighter state (digits + XY; 11 options; sticky: empty / multi-select clicks keep it; filled-cell / fill / 0 switch it; Escape keeps it), candidate colouring as **background-colour boxes** (9 swatches + 双值 + 双色 + 清除 = 12 options; A/B colour chips live in the info row; blue/red/orange/green/purple boxes + dark ink; 双值 = white boxes for uncoloured bi-local candidates only, skipping candidates with other colours, independent from 高亮; 强关系双色 = start-cell-scoped BFS blue/orange (or chosen A/B pair) boxes over bivalue + conjugate strong relations, independent from 高亮; all persisted in candColors / saved by record snapshots / stateId unchanged), sidebar padding reduced (pane 5/4/7, figure 7/5/7, radius 12; classic 420 board 394×390.8, 760 board 734×476.8), focus-loss persistence (Safari-style `blur(null)` on 多选 + outside clicks; `H+4` / auto-highlight 5 / XY survive; plain single empty selection still clears), auto-clean on fill, record snapshot with `variant`/`givens`, reset, sidebar 760/420 (fixed 4 rows, live sync, record), dark sidebar 420 (outer edge/card/board follow DSH dark tokens, no white frame), pinned 420, 8 vibe auto-ref checks, **ALS XY-Wing notation** (4 checks / 5 screenshots: 16 A/B/C group cells + watermarks, 4 RC gold rings + solid X/Y badges, 10 red Z rings, target `r4c3` frame + ghost ×7 ×8 with strike, legend chips + contradiction line, independent geometry <1.5px, layer order, 420 wrap/no overflow, dark palette, sidebar 760/420 fit), and **ALS tool tab** (2 checks / 4 screenshots: `ALS` tab appears only on boards with `als` notation, parallel to 填数/双色, shortcut `A`; key badges top-right `Q/W/E/H/L/K/T/A`; 9 options `隐藏/显示 + A/B/C + X/Y/Z + 目标 + 清除`; `清除` → ALS-only: 0 ALS marks/legend, 7 tabs fallback candidate 10 options, candidates/values/cand-colour boxes/weak link/tag kept, edited true; 重做 restores ALS + edited false; `隐藏` → 0 marks + compact read-only legend line + `显示` pressed; `显示` restores; A/B/C group toggles hide that group's cells + its X/Y/Z marks; X/Y/Z/target independent; legend chips dim per layer; all-off via A/B/C/目标 normalizes to 显示; view-only (tag/`edited`/candidates/board size unchanged); 420 options/line fit, no overflow), and **unified history** (2 checks / 3 screenshots: NO `假设` button/mode; info-row shared 撤销 (Z) before 双值, disabled at timeline start; 填数/清除/候选/着色/链/候选色/双色/ALS 清除 all append one timeline node; Z undo crosses tools; **click node 3 = non-destructive look-back** (10 entries kept; current 3; 6 gray future blocks with opacity ≤.45 + grayscale, still clickable, `data-sb-history-future-count=6`); click gray node 6 = forward jump (3 future left); new fill r1c2=6 from node 6 truncates future → 8 entries; Z×2 → `撤销 ×2` block; click 开始 → 10 entries/current 0 + 9 gray future entries (8 blocks) + initial board + undo disabled; new fill r4c8=8 → 2 entries/future gone; 420 timeline + shared undo fit without overflow; plus **grouped chain endpoints** check (`classic 链分组端点`: 7 link options incl `link:grouped`; key 7 = 分组; draft preview 2 members → source group; group↔group strong; group→single weak; invalid group rejected with draft kept; single→group strong; 3 links/3 teal frames/6 member rings/三 组2 badges; grouped source accent frame; Escape cancels draft/source without touching links; timeline grouped labels); plus `自动1` check (N, after 双值 before 多选; fill/off/reactive/reset) and `双值/双色 reactivity` check (stored 0 still auto-follows whites; fill r4c3=5 → stale whites removed, blue 36→35, green 10→0; fill r5c4=4 → blue 0; shared undo → blue 35), and the two **P1.2** checks (`classic P1.2 草稿 v3 + 选区小 key + 刷新恢复 + 配额降级`: selection-only writes 0 main drafts + a <1KB `edit-ui:v1:` key; candidate edit debounced to one v3 delta-chain draft; keepStorage refresh restores marks/timeline/selection/多选; look-back/forward decodes; quota rejection degrades to editor-only and refresh still recovers the board; `classic P1.2 侧栏同步门控`: visible idle = poll keeps following but 0 POST/0 heartbeat writes; selection = 0 live POST/0 main draft; edit = 1 debounced live POST + 1 draft; hidden 2.7s = 0 GET/0 POST/0 heartbeat/0 draft + marker removed; becoming visible aligns with a changed current-card within 2s; plus the P3 conditional-GET assertions: first poll full 200 + ETag → later idle polls send If-None-Match → 304 empty body, hidden window 0 polls/0 304; and the **P2** check `classic P2 多卡监听/主题单例/键盘与置顶门控`: 4 cards on one page share 1 head `<style data-sb-theme-css data-sb-pin-style>` (no inline/portal styles) + 1 theme MutationObserver; idle cards attach 0 keydown/0 document pointerdown (20+20 events → 0/0 calls), pin scroll/resize/orientation listeners exist only on the latest card, cards-changed ≤2 / sidebar-open-changed ≤1 via shared registries; focusing a non-latest card attaches exactly 1 keydown + 1 document pointerdown (10+10 calls) and its digit key highlights ONLY that card; outside click detaches back to 0/0; toggling `body[data-ds-dark-theme]` re-renders all 4 cards dark through the single observer; scrolling pins only the newest card (1 overlay, scroll listener still 1); unmounting all cards releases the observer/intervals/listeners). 82 checks, 31 screenshots (`classic-mefr-*`, incl. `classic-mefr-nocand-760.png`, `classic-mefr-history-760.png`, `classic-mefr-history-future-760.png`, `classic-mefr-history-blocks-760.png`, `classic-mefr-history-420.png`, `classic-mefr-links-grouped-760.png`, `classic-mefr-als-build-760.png`, `classic-mefr-als-cleared-760.png`). |
| `--chrome <path>` | Chrome/Chromium binary override (also `CHROME_PATH`). |
| `--help` | Usage. |

### Dependencies / Chrome

- **Deps are auto-installed** on first run into `~/.cache/sudoku-board-ui`
  (`npm install --no-audit --no-fund --no-save react@19 react-dom@19 esbuild@0.28.2`).
  Override the root with `SUDOKU_UI_DEPS=<dir>` (the checkout is reusable and is
  never deleted).
- **Chrome** is located from `CHROME_PATH`, `--chrome`, the platform Chrome
  install (`/Applications/Google Chrome.app/…`), Playwright's cached
  `chromium_headless_shell-*` / `chromium-*`, or `google-chrome`/`chromium` on
  `PATH` — in that order. It is launched with `--headless=new` on a dynamically
  chosen free port (never 9350 or 9222) and a fresh temp `--user-data-dir`;
  only that process and profile are cleaned up afterwards.
- **Node 24+** (global `fetch` / `WebSocket`). No Playwright/Puppeteer needed.

## What it builds

`run.mjs` creates a temp harness dir with `index.html`, an esbuild IIFE bundle
(`entry.js` importing `react`, `react-dom/client` and the absolute path of
`../client.js`; `harness-entry.js` is the entry template) and exposes on the
page:

- `window.__ModuleLoader__` (set in an inline `<head>` script **before** the
  bundle runs), `window.__errors` (`error` + `unhandledrejection` listeners);
- `window.__renderCard(specString, width)` — renders a `.chat` container of
  that width (16px side padding, light page, realistic system font stack) with
  `BoardFence` fed stub `insertBoardTag` + `inputActions`;
- `window.__renderPinnedCard(spec, width, {cards, topbar})` — renders `cards` board cards inside a 620px-tall scrollable transcript (`#pin-scroller`) with 260px of content above and 900px below, for the sticky-pin flow; `{topbar:true}` also mounts a fixed 56px fake DSH topbar/whale layer (`[data-sb-test-topbar]`, z-index 2147482999 — the mobile `#dshRemoteWhale` level) so tests can prove the body-portal Sudoku layer (z-index 2147483000) paints above it and can be dragged/expanded over it. The scroller is keyed by render number so each run remounts the cards with a fresh in-memory anchor; `localStorage` is cleared on each render;
- `window.__renderSidebar(card, {width, height, mode})` — renders the real `SidebarBoard` in `#sidebar-shell` with a stubbed `fetch`: `GET /sudoku-board/current-card` returns the test card (`mode:'fail'` makes it fail), `POST /sudoku-board/sidebar` records `{sessionId, state}` live-sync payloads into `window.__sidebarState.posts`; other URLs fall through;
- The harness factory supplies both `react` and `react-dom` (`createPortal`) — matching the DSH shared module table — so the pinned layer renders through the plugin's real body portal;
- `window.__insertedTags` (stub recorder), `window.__tagMode`
  (`'ok'` → reference insert, `'fallback'` → `insertBoardTag` returns
  `{ok:false}` + `insertText` records text and returns true, `'fail'` → both
  fail), `window.__snapshots` + `window.__snapshotMode` (the Host snapshot
  endpoint is stubbed by `window.__sudokuBoardSaveSnapshot`; `'ok'` records the
  POST payload, `'fail'` returns `{ok:false,error:'disk full'}`); `localStorage`
  is cleared before every render so drafts do not leak between runs;
- `window.__cardReady` (true once the harness is booted; renders are awaited
  via `Runtime.evaluate({awaitPromise:true})`).

The card is rendered at each width, `probe.js` extracts DOM/SVG measurements
over CDP, the screenshot is captured full-page (`captureBeyondViewport`), and
`checks.mjs` does the analysis in Node from the **raw** fence JSON + those
measurements.

## Checks (per spec × width)

Every check line is `[PASS] <spec> @ <width>px / <id> — …`; failures are
`[FAIL] …` with per-problem detail lines.

| id | What it verifies |
|---|---|
| `layout` | `.chat` clientWidth = requested width; card width = `min(card.width, chat−32)` and centred inside the chat content box; no horizontal overflow (`chat.scrollWidth`, `figure.scrollWidth`, page `scrollWidth` vs viewport, every visible descendant stays inside the card); `<svg>` count/size/aspect ratio = expected viewBox (`740×730` with clues, `578×578` compact); every `<text>` `getBBox()` stays inside the viewBox; title/subtitle/legend/notes text is present; screenshot is a valid non-empty PNG. |
| `fills` | Exactly 81 fill `<rect>`s at `x0+c·62, y0+r·62`, 62×62, each with the expected palette colour (white for `.`); catches missing/extra/offset rects and wrong colours. |
| `grid` | 10 vertical + 10 horizontal fine grid lines (`#c5ccd6`, 1px) exactly at cell boundaries spanning the grid; outline rect at `(x0,y0)` 558×558 `#1f2836` 3px; total `<rect>` count = 81 fills + frames + 1 outline (no stray rects). |
| `borders` | Border-coloured (`model.borderColor`, default `#b23a30`) 4.6px `<line>`s: each must be axis-aligned, on the lattice, within the grid, span exactly one cell; each line's **edge is derived from the drawn geometry** (vertical → side-by-side pair at that column boundary, horizontal → stacked pair at that row boundary) and the derived edge set must equal the expected edge set exactly (from raw `borders` + `regions`), counts and orientation counts included. Catches 90°-rotated borders, offsets, missing/extra/duplicate lines. |
| `frames` | Rounded rect bounds from frame `cells` + `inset` (`x0+minC·62+inset`, `(maxC−minC+1)·62−2·inset`), stroke colour and 3.2px width; count matches; inside the grid; no stray stroke rects. |
| `glyphs` | Expected `<text>` set from the raw data: values at cell centres (existing `#1b2230`, 37/700; new `#1055c2`, 38/800 + white 4px stroke), candidate digits in the 3×3 slot grid (framed cells: inset 9 / box 44 / 13.5px; plain: inset 0 / box 62 / 16px), main clues at top/right/bottom/left centres (hot `#0f55c0`, 23/800; cold `#6b7686`, 20/600), second clues (`#6b7686`, 19/600, at the second-ring positions). Each expected glyph is matched to an actual `<text>` within 1px of its anchor, with exact text, font-size/weight, fill, text-anchor, dominant-baseline, value stroke, and glyph bbox centre near the anchor; extra/missing/shifted glyphs and text-count mismatches fail. |
| `metadata` | Resting state: exactly one `[data-sb-meta]` row with `[data-sb-id]` (includes `编号` + id), **no `[data-sb-state]`** (`stateCount === 0`; the status summary line is removed), `[data-sb-tag-value]` (exactly the expected `@id#stateId`), exactly 3 `<BUTTON type="button">` `[data-sb-tag-action]` in order `record/analyze/hint` labelled `记录/分析/提示` (each title names `@id#stateId:<purpose>` and mentions the snapshot), and one `role="status"` `aria-live="polite"` empty `[data-sb-tag-feedback]`; **no toolbar, no selection highlight, no 已改 badge, 81 clickable `[data-cell]` cells**; row/children visible, inside the card/viewport, no clipping/overflow. The row text must not contain a `进行中 ·` / `候选 …` / `边界 …` summary. |
| `tag-click` | Before click: zero recorded insertions and zero snapshot POSTs. `ok` click on `record` (hit-tested with `elementFromPoint`): exactly one reference payload `{ref, label, puzzle, stateId, purpose, summary, tag}` for `@id#stateId:record` + label `id#stateId · 记录`, exactly one snapshot POST `{purpose,stateId,snapshot}` whose `snapshot.ref/stateId/tag/purpose/edited/originalTag/values/candidates/borders` match the unedited card; feedback `已插入「记录」tag ✓`. The same is repeated for `analyze` and `hint` (all three purposes → refs + snapshots). `fallback` (record): snapshot still saved, `insertText` gets `@id#stateId:record ` and feedback contains `纯文本`. Insert `fail` (hint): snapshot saved, no insertion, feedback contains `插入失败`, `locked`, `快照已保存`. Snapshot `fail` (analyze, stub `disk full`): no snapshot, no insertion, feedback contains `快照保存失败`, `disk full`, `tag 未插入`. Feedback clears to empty after 3.3s (tested once per spec, first width). |
| `edit` | Focus/selection flow: baseline has no toolbar/selection; option keypad is always shown (no 点盘面选一格 / 该格已有数字 hint states); candidate mode on a filled cell keeps 12 buttons visible (1–9 + 全标 + 清空 + 只删), 清空 deletes the 填数 digit, clicking a candidate digit converts the fill to that candidate, Backspace clears candidates; clicking an SVG cell (`MouseEvent` dispatch) focuses the card, opens the toolbar **below** the board (not overlapping, inside card/viewport, no horizontal overflow). **Row order: `[data-sb-options]` (digits / directions) sits above `[data-sb-tabs]` (function tabs)**; **default tool is `highlight`** (8 tabs for the MaEw editor; highlight pressed, 11 options = 9 highlight digits + XY + 清除); the flow then presses W to switch to candidate (candidate pressed, 11 options = 9 candidate digits + 全标 + 清空) for the candidate-toggle checks; selected info names the cell; exactly 1 selection rect. Clicking `candidate:3` renders `[data-sb-candidate="<cell>:3"]`. Digit tab → clicking `digit:5` sets `[data-sb-value="<cell>"]` to `5`, removes the candidate, updates the tag, shows the 已改 badge; the status summary line stays absent. Color tab → **9 colour swatches + 无色** (swatches ≥ 9, options = swatches + 1); clicking a different swatch changes `[data-cell]` fill. Border tab → 4 directions; toggling `right` changes `[data-sb-border]` count by 1 (the snapshot still records the summary's 边界 count). Then clicking `record` saves an **edited** snapshot (`edited:true`, `values[cell]=5`, colors includes the cell, `borders.length` matches the edited count, `stateId` matches the displayed tag, `originalTag` = original), inserts `@id#<editedStateId>:record` with label `… · 记录`, feedback confirms. Tool shortcuts: `Q/W/E/R` switch 填数/候选/颜色/边界 exactly like clicking the tabs (tab buttons expose `aria-keyshortcuts` Q/W/E/R and titles); Q→digit, W→candidate, E→color, R→border; tag/selection unchanged; a focused text input receiving `E` does not switch tools. Keyboard parity (desktop): with a cell selected and the toolbar active, `keydown` `3` adds candidate 3 (same as clicking `candidate:3`) and `3` again removes it (tag restored, 已改 gone); in 填数 mode `4` fills 4 (same as `digit:4`, clears candidates); in 颜色 mode a digit key (`2`) does nothing (no digit option exists there). Multi-select: plain click r1c1 single; click r4c6 then Ctrl+click r4c7/r4c8 → 3 selected, `已选 3 格`, `data-sb-multi-selection=true`, 11 candidate buttons; pressing `4` toggles candidate 4 on all three and changes tag, pressing `4` again removes it and restores tag; Shift+click r4c6 from anchor r4c8 selects rectangle r4c6–r4c8; Escape clears (count 0, multi false); mouse long-press (hold 500ms) on r4c6 selects it in multi mode and suppresses the trailing click, subsequent plain clicks on r4c7 add/toggle; batch colour paints both selected cells; Escape clears again. Two-step reset: first click arms `再点一次重做`, second click restores the original tag, removes the digit and 已改 badge, clears selection, and clears the localStorage draft; the summary line stays absent. |
| `pin` | (Separate browser flows: at 760px and 420px with two cards in a 620px scrollable transcript under a fixed 56px fake topbar/whale layer z-index `2147482999`, plus an emulated desktop `1400×900` run of the same fixture; reported as `[PASS] pin @ …` / `report.pin`; a failure fails the run.) Baseline: 0 overlays, both boards visible, fake topbar present. Scroll so ~90% of the latest board is hidden above the scrollport top (the 80% coverage trigger; 70–74% hidden must NOT pin) → exactly **1** `[data-sb-pin]` editable overlay (latest card only; older card visible), portaled directly under `document.body`, z-index `2147483000` (> topbar layer), overlapping the topbar; latest in-flow board hidden, in-flow toolbar hidden, overlay outside any `[data-sb-card]`; board svg count 1; overlay text has no `置顶`/`取消固定` header; **no `[data-sb-unpin]`**; **3 direct `[data-sb-pin-action]` buttons** (记录/分析/提示, no second-level menu) + `− 100% +` zoom controls; top-right toggle is icon-only **34×34** (inside a 32px `[data-sb-pin-head]` title strip above the board so it overlaps **no** cell: `headCount===1`, `toggleOverlapsCells===false`, `toggle.bottom <= board.top`), 20×20 solid `currentColor` Sudoku cutout-tile icon, radius `10px`, background `rgb(255,255,255)` (module-platform), 1px border-l2, shadow `0 1px 6px rgba(0,0,0,.25)`, label-primary colour (exact mobile DSH whale-button style), **at the overlay's exact top-right corner** (`toggle.right == overlay.right`, `toggle.top == overlay.top`); default panel top = scrollport top+6, width 200..420, height ≤62% of scrollport. Click the toggle → exactly **1** `[data-sb-pin-mini]` in the body portal at the **same rect** as the previous toggle (no jump), 34×34 identical whale style labelled `展开盘面`, top hit target; click it → board expands with the collapse button at that overlay's top-right corner (for the left-edge drag in this test the panel clamps to the viewport and the button sits at the panel's top-right; default and post-drag cases assert exact-same-rect no-jump). **Drag** the mini with Pointer Events to (64, 8) over the topbar → lands at (64,8), overlaps the topbar, top hit target, z stays `2147483000`, anchor `{x:98,y:8}` persisted. **Drag** the expanded board surface (+120,+140) → moves by delta, top hit target, anchor = board top-right persisted. **Zoom**: `+` → 115% width (`round(base*1.15)`), `−` → 100%, wheel `-100` → 112%, wheel `+100` → 100%; overlay grows left/down from its top-right anchor, the top-right button does not move at all, zoom %/localStorage update, scrollTop unchanged. **Shared highlight ×2**: selecting filled r1c1=5 presses `highlight:5` in the 高亮 tab; in 高亮 mode clicking filled r1c2=4 / r1c1=5 works like clicking 高亮 4 / 5, empty r2c1 clears. **XY**: `highlight:xy` lights only the 2-candidate cell r1c4 (tint + ring + both candidate glyphs accent), keeps XY when selecting empty r2c1, switches to digit 5 when clicking filled r1c1, toggles back, `0` clears. **Edit inside the pinned overlay**: click `r5c1` → scrollTop unchanged, same overlay, toolbar inside `[data-sb-pin]` with 10 options, default candidate, options above tabs, 1 selection, 3 tag buttons; click `candidate:4` → candidate 4 shown, 已改 shown, tag updates, scrollTop unchanged; click `[data-sb-pin-action="record"]` directly → feedback `已插入「记录」tag ✓`, reference `{ref: editedTag+':record', purpose:'record'}`, snapshot `{edited:true, originalTag: seed tag, candidates.r5c1 includes 4, tag: editedTag}`, toolbar stays open, 3 tag buttons stay, scrollTop unchanged. Scroll back → overlay gone, card keeps candidate 4/已改/edited tag. Scroll past → re-pins at dragged anchor, edits kept, toolbar closed, 3 tag buttons. **Drag the expanded panel by its top-right button** (-90/+60 mobile test -60/+40) → moves by delta, `pinCount===1`; the click fired after the drag is suppressed (`pinCount===1`); after the window expires a real click collapses → floating button at the exact same rect as the button before collapse; clicking it expands → collapse button at the same rect again; edits kept. Scroll back → unpins; card keeps edits. **Right-sidebar active suppression**: with `localStorage['sudoku-board:sidebar-active']` set fresh and the event fired, scrolling past leaves pinCount=0/miniCount=0 and the in-flow board visible; removing the marker + event resumes pinning (1 overlay, in-flow hidden). **Desktop (1400×900 emulation)**: default overlay width 520..640 (fixture: 566), entirely inside the viewport, overlapping the topbar, 3 direct tag buttons; button drag (-90,+60) moves the panel with suppressed click; collapse/expand at the exact same spot; zoom 115%/100% with button fixed; click `r5c1` → toolbar; **overlay `Q/W/E/R` switch tools (10/10/11/4 options) like clicking tabs**, then **keyboard `4` toggles candidate 4** (same as clicking candidate:4), 已改/tag update; direct 记录 saves/inserts without scrolling; final scroll back keeps edits. |
| `sidebar` | (Separate browser flow after the 10 checks/run, at **760px, 420px and 360px** pane widths; each run uses the seed card `seed/current-board.json`; reported as `[PASS] sidebar @ …` / `report.sidebar`; a failure fails the run.) Renders `SidebarBoard` with the fetch stub. Ready: `[data-sb-sidebar="ready"]`, figure with title = card title, **no @tag in the topbar**, **no status summary line**, `data-sb-pin-eligible="false"`, **toolbar present at rest**; **topbar hides the @tag chip** (`tagVisible:false`, meta text has no `@MaEw#`; internal tag only in payloads), keeps a single row with `编号 MaEw`/`已改`/`记录/分析/提示` — **no blank second row** (`[data-sb-tag-feedback]` is not inside `[data-sb-meta]`); tag feedback appears in the fixed-height toolbar note row (`noteText` includes the message, otherwise it shows the shortcut hint so the row is never empty); the generic **UI layout audit `blankBlocks`** scans visible empty leaf blocks in the topbar and note row and must be 0; action buttons are 32px tall at 760 with large controls and 24px at 420/360; topbar height and board drawing size stay unchanged when selecting a cell, clicking 记录, or clicking outside; **mobile option grid**: at 420/360 the sidebar toolbar options are 40px tall and ≥44px wide, laid out in 2 rows inside a fixed 86px area — digits 5 columns (1–5 / 6–9+清除), candidates 6 columns (6×2), colours 5 columns (seed 9 colours + 无色), borders 2 columns (2×2); no option escapes the area; switching tools keeps the 86px area, toolbar height and board size unchanged; at 760 options stay on 1 row (36px tall). **Q/W/E/R switch tools before any cell is selected** (color→digit→candidate; buttons stay visible: 10/10/11 options, 0 selection, 2-row grid on mobile, same toolbar height) (`toolbarCount===1`; 11 option buttons at rest, no hint, 8 tabs, default 高亮 active; candidate active after W; no focus needed), fresh `sudoku-board:sidebar-active` marker written, ≥1 GET `/sudoku-board/current-card`. **Fill + adaptive fit**: figure fills the pane width (760 → >600px, 420/360 → pane minus padding) and the pane height; no horizontal or vertical overflow in the wrapper; board drawing (`preserveAspectRatio="xMidYMid meet"` in the 740×730 viewBox) fills the limiting dimension — at 760 it fills the remaining height (vertical), at 420/360 it fills width (horizontal), never exceeding its box; selecting a cell and switching tools keep the same fit. **Fixed toolbar rows / bigger desktop buttons**: toolbar height is identical with no selection, with a cell selected, and across digit/color/border/candidate (fixed 4 rows: options/hint, tabs, info+reset, note); **the drawn board width/height is identical before selection, after selection, and in every tool mode** (so tool switching never resizes the board); 760px pane → `data-sb-toolbar-size="large"` with option buttons 36px / tabs 32px / reset 32px tall; 420/360 → `small` with 28/26/26. First live-sync POST has `sessionId:'sess-ui'`, `purpose:'live'`, seed `stateId`, `edited:false`, `originalTag`, 81-char `valuesText`, `values.r7c1=1`, `candidates.r1c1=[5,7,9]`. Click `r5c1` → toolbar options 11, default 高亮, options above tabs, info names `r5c1`; press W → candidate options 11. Mode loop (digit/color/border/candidate) asserts options 10/10/4/11, active tab, same toolbar height and same board size. Toggle `candidate:4` → live POST `edited:true`, new stateId, `candidates.r5c1=[4]`, no value. Color tab → 9 swatches + 无色; paint purple → live POST `colors.r5c1='purple'`. `记录` → snapshot saved (`edited:true`, originalTag seed, purple, candidate 4, stateId/tag match), one reference inserted, feedback. Clicking outside (`pointerdown` on body) clears a plain single selection but the **toolbar stays present with the buttons still visible** (`selectedCount 0`, 10 colour options, no hint). Touch long-press multi-select: long touch 500ms on r4c6 selects it in multi mode (trailing tap suppressed), tapping r4c7 adds (已选 2 格), pressing 4 adds candidate 4 to both, Backspace clears both, touching outside **keeps** the 2-cell multi-selection + multi mode (persistent state; 2026-12-22 night). Scrolling the pane → 0 pinned overlays. Fail flow: remount `mode:'fail'` → error + retry → ready again. |
| `errors` | No `window.__errors` (`error`/`unhandledrejection`), no CDP `Runtime.exceptionThrown`, no `console.error`/`assert`, no `Log.entryAdded` error entries during render/click/edit. |

The expectations (fills palette, borders, frames, text positions/styles, state
summary, FNV-1a `stateId` tag) are computed in `checks.mjs` from the raw JSON,
**not** by calling the renderer's helpers — so a geometry bug cannot hide by
being "consistent" with a shared helper.

## Self-tests (`--self-test`, also run automatically)

`checks.mjs` contains pure cases feeding the border checker:

- correct compact border set passes (`3V + 3H`);
- 90°-rotated set (old bug: side-by-side edge drawn as horizontal, stacked edge
  drawn as vertical), axis-transposed set, a single rotated side-by-side edge,
  missing line, duplicate line, half-cell offset, two-cell span, wrong colour,
  wrong stroke width, and diagonal line are all rejected;
- `regions` derivation (3×3 boxes → 36 boundaries) + explicit edges passes and
  its rotated version is rejected;
- glyph/frame expectations (tight candidates 13.5px vs plain 16px, new-vs-old
  value styling, frame inset geometry);
- when `examples/hint-H.json` is loaded (normal run): H has 22 borders = 14
  vertical + 8 horizontal, 5 values (2 new), 8 candidate digits, 36 main + 4
  second clues, 1 frame, tag `@MaEw#acb42510`; rotated/midpoint-rotated H line
  sets are rejected.

## Fixtures

- `fixtures/compact.json` — `id: "Demo_1"`, **no clues** → compact `578×578`
  geometry, width 560; palette (`k` custom hex) + built-in short/region fills,
  existing + new values, unframed and framed (tight) candidates, explicit
  borders in both orientations across many boundaries including a 2×2 ring,
  non-default `borderColor: "blue"`, two frames (default + `inset: 8`), legend,
  notes.
- `fixtures/second-clues.json` — `id: "Demo_2"`, width 640, clues on all four
  sides with `null`/`0` entries, `second` clues on every side, `hot` names on
  every side, `regions` 3×3 boxes (36 derived borders) + explicit borders
  (`borderColor: "green"`), 8 values (2 new), 6 candidate cells, 2 frames (one
  with `inset: 6`), legend, notes.

Both are structurally valid for `parseSpec` and are lint-clean under
`../lint.mjs` (0 errors, 0 warnings: no unknown keys, no candidate/placed-digit
conflicts, no non-rectangular frames, no invalid refs; fills stay inside their
3×3 region for `second-clues`; `lint.mjs` reports the same `@id#state` tags the
detector expects). `examples/hint-H.json` is read only, never edited.

## Outputs

- Screenshots: `<out>/<spec>-<width>.png` (default
  `artifacts/ui-card/hint-H-760.png`, `hint-H-420.png`, `compact-760.png`,
  `compact-420.png`, `second-clues-760.png`, `second-clues-420.png`);
  1000px-wide full-page captures on a light `#f4f5f7` page.
- Showcase shots (only when `hint-H` is among the specs): after the checked
  runs, the H card is rendered at 760px and 420px, cell `r5c1` is clicked and
  the 候选 tab is selected and candidate `4` toggled (fresh cards now default to
  高亮), so the **options row above function tabs**, 候选 tab, selected cell,
  已改 badge and live tag are visible: `<out>/interactive-toolbar-760.png` and
  `interactive-toolbar-420.png`. Then two cards are rendered in the pin
  scroller and scrolled past so the fixed pinned board overlay is shown (body
  portal, whale-style 34px solid Sudoku tile at its top-right, 记录/分析/提示
  row at the bottom): `<out>/pinned-board-760.png` and
  `pinned-board-420.png`. The same fixture is then collapsed (click the
  top-right icon) for `<out>/pinned-board-mini-760.png` and
  `pinned-board-mini-420.png`, showing the identical 34×34 floating whale-style
  button. At 420px, the overlay is then edited in place (`r5c1` clicked,
  candidate `4` toggled) for `<out>/pinned-board-edit-420.png`, showing the
  in-overlay candidate toolbar (options above tabs; 候选 selected after clicking the tab), selection,
  selected info, 已改 badge, the 3 direct tag buttons and the − 100% + zoom
  controls — the editing flow itself is also driven and asserted in the `pin`
  browser check. Finally the right-sidebar editor is rendered at 760px and
  420px with `r5c1` clicked and candidate `4` toggled: `<out>/sidebar-board-760.png`
  (large buttons, vertical-fill board) and `<out>/sidebar-board-420.png`
  (compact buttons, horizontal-fill board), both with the always-present
  fixed-row toolbar. They are not part of the pass/fail count.
- Console: self-test lines, one line per check per run (10 checks: layout, fills,
  grid, borders, frames, glyphs, metadata, tag-click, edit, errors), `[PASS]
  pin @ …` lines (760/420), `[PASS] sidebar @ …` lines (420/360), screenshot
  path/size, `[shot]` showcase lines (`interactive-toolbar-*`,
  `pinned-board-*` and `sidebar-board-*`), summary. Failures print every problem (capped at 16 per
  check; `--json` has the full list).
- `--json`: `{ ok, generatedAt, outDir, widths, specs, selfTest, chrome, runs:
  [{ label, spec, width, screenshot, checks: [{id, ok, detail, errors}],
  stats, ok }], pin: [{width, result}], sidebar: [{width, result}], showcase,
  failures }`.

## Limitations / notes

- The harness renders `BoardFence` directly (no DSH page, composer, or
  streaming pipeline): `insertBoardTag`/`inputActions` and the Host snapshot
  endpoint are recorded stubs, and streaming/markdown-fence/invalid-JSON error
  cards are not covered here. (`react-dom` is provided by the harness and by
  the DSH shared module table; the plugin's pinned layer uses
  `ReactDOM.createPortal(..., document.body)`.) The `apply` registration path is `test/run.mjs`'s
  job; the real Host route + disk store + `sudoku_board` tool are
  `test/host.test.mjs`'s job. Real DSH composer chip rendering / send-to-model
  text still needs a manual click after a page refresh.
- The pin flow uses a 620px-tall `#pin-scroller` (overflow-y:auto) as the
  transcript scroll container; the real DSH `.scroll` is detected by the same
  nearest-scrolling-ancestor walk and the overlay uses `position: fixed`
  viewport coordinates (`top = scrollport top + 6`). Real DSH header/z-index,
  iOS Safari address-bar resize and multi-card sessions with a newly arriving
  card were not exercised against the live DSH page (mount/unmount of newer
  cards triggers a `sudoku-board:cards-changed` event that re-evaluates the
  latest-card rule).
- The sidebar flow stubs `fetch` (`current-card`/`sidebar`) and renders
  `SidebarBoard` in a fixed-size shell; the real DSH sidebar slot height,
  client-side service injection (`sidebarRightTabs` / `sidebar.right.pane.tab`),
  `sessionId` injection, and the real Host `/sudoku-board/current-card` /
  `/sudoku-board/sidebar` routes are covered by the registration tests in
  `test/run.mjs` and the route tests in `test/host.test.mjs`, not by the live
  DSH page. The sidebar board is `pinEnabled:false`; only chat cards with
  `data-sb-pin-eligible="true"` are candidates for the sticky overlay.
- The drag flow dispatches synthetic `PointerEvent`s (pointerdown on the
  button/board, pointermove/up on `window`) rather than real mouse/touch input;
  real touch inertia, iOS Safari quirks, dragging over native DSH controls, and
  DSH's actual topbar stacking context were not exercised live. The fake
  topbar/whale layer (z-index 2147482999, 56px) matches the remote-web-ui
  whale button level; the portaled Sudoku layer (z-index 2147483000) is proven
  to cover it and receive hits above it. Real DSH topbar height/stacking and
  any future layer above 2147483000 are outside this fixture. Two-finger pinch
  zoom and real wheel/trackpad gestures are not synthesised (the zoom buttons
  and synthetic Ctrl+wheel events are); the desktop run uses CDP
  `Emulation.setDeviceMetricsOverride` 1400×900 rather than a real desktop
  window, and the real right-sidebar width/height still depends on the host.
- UI layout audit (`blankBlocks`) currently covers the right-sidebar topbar and toolbar note row only; it is not a full CSS/HTML linter (no ESLint/Stylelint/Prettier in this repo). It catches blank rows/empty leaf blocks in those chrome rows; other regions rely on geometry/overflow assertions and screenshot review.
- In-overlay editing is driven through synthetic clicks on the pinned SVG
  cell/options/tag buttons, plus synthetic `KeyboardEvent`s (`4` toggles
  candidate 4 in the desktop overlay and in the card edit flow); it verifies
  the same `BoardCard` state, tag, snapshot and insertion payloads as card
  editing without real touch/keyboard composition input. The toolbar wraps
  inside the narrow pinned board (height grows); the 62% scrollport-height
  bound is asserted for the tool-less pinned view only. A 3px drag threshold
  (matching the whale button) path is not separately synthesised: the test
  drags 120/140px; short-tap-vs-drag is exercised via the post-drag
  suppression window. The right-sidebar active-suppression test writes the
  `sudoku-board:sidebar-active` marker directly; the real SidebarBoard also
  writes/clears it (asserted via `ready.sidebarActiveMarker`), but the test
  never renders both a live sidebar and a chat transcript in the same page.
- Desktop hover focus and touch focus are both driven through the same
  `focused || hovered` state; the edit check simulates a click (focus path).
  Touch-specific pointer quirks, real phone virtual keyboards and hover-leave
  are not simulated.
- Checks are in SVG user units for geometry/text and CSS pixels for layout, so
  they are zoom/DPR-independent; the harness viewport is fixed at 1000×1300.
- Font metrics differ across OSes; the glyph bbox-centre tolerance is
  `±1.6px` horizontally / `±4px` vertically while anchor attributes are matched
  within 1px. System Chrome on macOS is what was used here.
- Full-page screenshot height follows page content (≈1213px at both widths for
  the default cards).

## Classic mode (`--classic`, Mefr)

`node ui-check/run.mjs --classic` renders `seed/Mefr.json` in the same real React 19 + Chrome harness and asserts:

- chat card 760: viewBox `0 0 578 578`, 23 `data-sb-given`, 4 `data-sb-box` with exact geometry/stroke (`#7f93a8`, 2.2px), 0 clue glyphs, `编号 Mefr`, `@Mefr#…` tag;
- given selected: 8 tabs (incl ALS), 11 options, selected text `r1c1 · 给定 5`, selection-dependent options disabled (全标 still enabled — it needs no selection); option/key attempts cannot change/clear a given;
- empty cell: candidate 2 toggles, Q switches to 填数, digit 4 fills r1c2 (rendered with `data-sb-user`, no `data-sb-new`), candidate cleared; E switches to 着色 (9 swatches + 无色), R ignored; given still 5;
- record: snapshot carries `variant:"classic"`, 23 `givens`, `values.r1c2=4`, `newCells:[]`, `clues:null`; inserts `@Mefr#<stateId>:record`; single-click reset (2026-12-27 late: appends a `重启` node at the timeline end; no 再点一次 confirm) returns to `@Mefr#f66219f4` with timeline `开始 → … → 重启` and the draft kept;
- sidebar 760/420 (reduced padding: pane 5/4/7, figure 7/5/7, radius 12): givens/boxes/6 tabs, fixed 4 toolbar rows, hidden `@Mefr#`, no overflow, options enabled without selection (clear disabled), note `快捷键 Q/W/E/H/L/K 切工具`; candidate/fill edits live-POST with `variant`/`givens`; record feedback in the note row; compact 420 board grows to 394×390.8 (was 360×342.8), 760 board to 734×476.8 (was 700×428.8);
- sidebar 420 dark: with `body[data-ds-dark-theme]` and real DSH token `--dsw-alias-bg-base: #151517`, outer edge is `rgb(21,21,23)`, figure `rgb(25,33,44)`, board `rgb(15,21,29)`, no white/light frame, no overflow;
- pinned 420: classic latest card pins, shows 23 givens + 4 boxes + 3 tag buttons + header strip; clicking a cell opens the 6-tab toolbar (and clicking filled r1c1=5 auto-highlights 5).
- 假设/试数 mode (`classic 假设 mode (760)` / `@420`, after the ALS blocks): selects r1c2 → toolbar; `假设` toggle in the action row (before 双值; 8 tabs unchanged) switches 填数 to 11 options `assume:1…9 + assume:undo + assume:rollback`; `6` → r1c2=6 as `data-sb-assume="assume"` + 假 badge, candidates 144→132, tag changes/已改; `2` on r1c3 → `data-sb-assume="derive"` + 推 badge, candidates 122; `撤销` → r1c3 removed, candidates 132, tag back to a1; `撤销假设` → base board/tag `@Mefr#dca55633`, 已改 stays (record-only edit), note `假设记录已保留：a1 假设 r1c2=6 → 手动撤销`; `记录` → snapshot stateId `dca55633`, edited=true, assumptions a1 undone [assume, fill, undo, rollback] without base; second trial r1c2=5 → duplicate red rings on r1c1+r1c2, note `矛盾：第1行数字 5 重复：r1c1、r1c2`; `撤销假设` → note `a2 … → 矛盾撤销`; `记录` → assumptions a1 + a2 (outcome contradiction + contradiction/rollback events); toggle off → 10 normal digit options while the record keeps 已改. AT 420: info row buttons (假设/双值/多选/重做) and 11 options fit, no overflow, board size/tag unchanged.
- focus-loss persistence (`classic 多选失焦`, runs right after the multi-select check, before auto-clean): select r2c1 → `pointerdown` on 多选 + `figure.blur()` (Safari-style `relatedTarget=null` blur before the click lands) → selection r2c1 and toolbar are kept → click 多选 → `aria-pressed=true`, `data-sb-multi-selection=true`, r2c1 kept → outside `body` `pointerdown` → multi/selection/toolbar stay → click r2c2 adds it in multi → `Escape` clears selection and exits multi. Control: a plain single **empty** selection (r1c3, no highlight/multi) still clears on `figure.blur()` and collapses the toolbar.
- focus-loss persistence (`classic 高亮失焦`, same probe before auto-clean, restores focus at the end): `H`+`4` → 4 value highlights + 4 rings; `figure.blur()` and an outside `body` `pointerdown` keep `highlight:4` pressed, 4 values/4 rings and the toolbar; selecting filled r1c1=5 auto-highlights 3 fives (3 values/3 rings) and the selection + toolbar survive an outside click; `H`+`X` highlights bivalue r1c4 with an XY ring and survives outside; `0` clears highlight/XY + selection and lets the toolbar collapse.
- candidate colouring as boxes (`classic 候选色`, right after the links/0 block): `K` opens 12 options (9 swatches + 双值 + 双色 + 清除) with candidate hit targets; real hit-test at r2c1:4; blue brush → light-blue box `#86c2f6` + dark ink `#16202c` + 800 + `data-sb-cand-color="blue"`; red brush → red box `#f09088` + dark ink; same colour again removes the glyph colour and the box; repainted blue; `清除` removes all candidate colours **and boxes**.
- 双值格 in candidate colours (`classic 双值格（候选色）`, after 清除): recomputes the expected bi-local set from the live DOM (same digit in exactly two candidate cells of any row / column / 3×3 box) → clicks `candcolor:bilocal` → asserts one white (`#ffffff`) background box per bi-local candidate (`data-sb-cand-box` + `data-sb-bilocal-box`), white candidate colour (`data-sb-cand-color="white"`), dark ink `#16202c` + 800 + `data-sb-bilocal`, no tint nodes, note mentions 双值格 + 白色背景方框, `双色` not pressed; `B` toggles off (0 boxes/white) and on; switching to 高亮 + 4 (4 values/4 rings) keeps all white boxes, `0` clears highlight only, back in K boxes still there and 双值 pressed; clicking 双值 again removes the boxes. Screenshot `classic-mefr-bilocal-760.png` (2 white boxes; visually inspected).
- 双值 does not overwrite other colours + auto-follows the board (`classic 双值格不覆盖其它候选色 + 自动跟随盘面`, right after): paints the first expected bi-local candidate blue via the blue brush + candidate hit (e.g. r3c1:7), then clicks `candcolor:bilocal` → only the remaining uncoloured bi-local candidates turn white (1 white box here), the blue candidate keeps its blue box, feedback mentions 保留未覆盖 + 1 个; clicking 双值 again removes only the white box (blue stays); 清除 then clears the blue; 0 boxes / 清除 disabled. Then enables auto-follow (双值): note/feedback say 自动; switches to 候选 (W), selects r3c2 and toggles candidate 7 OFF → all 2 old whites removed instantly (now 0 bi-local); selects r2c1, checks candidate 7 unpressed, toggles it ON → new bi-local r2c1:7 gets a white box automatically (marks/boxes/whites = independently recomputed bi-local set); removes r2c1:7 and re-adds r3c2:7 → original 2 whites restore automatically; back in K (K) 双值 pressed + note says 自动; clicking 双值 again turns auto-follow off and removes all whites (清除 disabled).
- 强关系双色 (`classic 强关系双色`, right after 双值): recomputes the strong-relation graph from the live DOM (same-cell exactly-2-candidates pair + same-digit exactly-2-candidate-cells per row/column/3×3 box) and start-scoped BFS colours in-browser (`r1c4`, `r3c1`, `r1c4+r3c1`, green/purple) → no selection + `candcolor:two` → feedback asks for a start cell, 0 boxes; select r1c4 → click 双色 → ONLY r1c4's 2 strong candidates get blue `#86c2f6` / orange `#f7b96b` boxes (r3c1/r3c2 stay unboxed), dark ink + 800, 双色 pressed, 清除 enabled, note/feedback name start r1c4 + A=蓝/B=橙; 高亮 4 (4 values/4 rings) keeps the 2 boxes, `0` clears highlight only, back in K boxes + pressed still; 多选 add r3c1 → pressed false (r3c1 network uncoloured, boxes still 2), click 双色 → all 4 strong candidates boxed (both networks, blue 2 / orange 2), screenshot `classic-mefr-strongcolor-760.png` (A/B chips visible in info row; visually inspected); second click removes the 4 boxes; custom pair: chip A + green swatch → A=绿, chip B + purple swatch → B=紫, 双色 → green `#89d4ac` / purple `#b59bf0` boxes, note/feedback A=绿/B=紫, off; reset pair via chips + blue/orange swatches → A=蓝/B=橙; K stays 12 options (A/B chips are `[data-sb-two-slot]`, not options).
- sticky highlight (`classic 高亮保持`, after XY): `0`, then `4` → 高亮 4; plain click on empty r2c1 keeps 4 (4 values/4 rings; selection r2c1); `0`, `4`, 多选 on → add empty r2c1 → keeps 4; add empty r2c2 → keeps 4; click filled r1c1=5 → switches to 5 (3 fives/3 rings); toggle empty r2c1 off → keeps 5; `Escape` → selection cleared + multi off, **5 still active**; `0` → highlight + selection cleared.
- Existing shared-state checks updated for sticky behaviour: `classic 自动高亮共用状态` and `classic 高亮共用状态` now assert selecting empty r1c2/r2c1 **keeps** the shared state (pressed 5, 3 values/3 rings, 清除 enabled) instead of clearing it; `0`/清除 remains the explicit clear.

Screenshots (20): `classic-mefr-card-760.png`, `classic-mefr-edit-760.png`, `classic-mefr-colour-highlight-760.png`, `classic-mefr-links-760.png`, `classic-mefr-candcolor-760.png`, `classic-mefr-bilocal-760.png`, `classic-mefr-strongcolor-760.png`, `classic-mefr-als-notation-760.png`, `classic-mefr-als-notation-420.png`, `classic-mefr-als-dark-760.png`, `classic-mefr-als-sidebar-760.png`, `classic-mefr-als-sidebar-420.png`, `classic-mefr-als-hidden-760.png`, `classic-mefr-als-hide-groups-760.png`, `classic-mefr-als-hidden-420.png`, `classic-mefr-sidebar-760.png`, `classic-mefr-sidebar-420.png`, `classic-mefr-pinned-420.png`, `classic-mefr-dark-sidebar-420.png`, `classic-mefr-vibe-autoref-760.png`.

**ALS XY-Wing notation checks** (added 2026-12-21 晚, fixture `test/fixtures/als-xy-wing-mefr.json`, `@Mefr#dca55633`):
- `classic ALS XY-Wing notation`: 23 givens + 7 user values = 30 placed, 144 candidate glyphs (`r4c3` only 5/9); 16 group outlines + 16 A/B/C watermark letters (A4/B6/C6); 4 RC occurrences (`X@r4c4:5` A, `X@r2c4:5` C, `Y@r1c3:9` B, `Y@r2c2:9` C) each with a solid gold X/Y badge; 10 Z rings = every 7/8 candidate in A∪B; target frame `r4c3`, ghost ×7 ×8 (dashed rings + ghost digits + strikes), no present glyphs; legend 3 group chips (`r4c1468 {12578}`, `r135689c3 {2356789}`, `r2c124789 {2345679}`), 2 RC chips (`r4c4 ↔ r2c4`, `r1c3 ↔ r2c2`), `Z=7,8` red-box note, elimination chip, contradiction line; independent bbox-centre deviation <1.5px for group outlines (vs cells), RC rings (vs candidate glyphs), ghost rings (vs ghost digits), target frame (vs cell r4c3); layer order (group tints/letters before candidate glyphs, Z rings after); 0 horizontal overflow.
- `@420`: same marks + legend present, legend wraps inside the card, no horizontal overflow, tag unchanged.
- dark theme: A/B/C `#93c5fd/#86efac/#d8b4fe`, RC `#fbbf24`, Z `#fca5a5`, target/ghost/strike `#f87171`.
- sidebar 760/420: 16 groups + 4 RC + 10 Z + 2 ghosts + legend; legend fully inside the pane; no horizontal overflow; board keeps ≥180px.

**ALS tool tab checks** (2026-12-22 晨 final; same fixture, `@Mefr#dca55633`; controls started as legend chips, then moved to a first-class `ALS` tool tab at the user's request):
- `classic ALS tool tab (760)`: at rest, read-only legend (0 buttons; 3 group chips + 2 RC + 1 why; all layer chips on; `data-sb-als-legend-layer/on`). Select `r4c8` → toolbar opens with **8 tabs** `填数/候选/着色/高亮/链/候选色/双色/ALS` (default still 候选). Click `ALS` tab → exactly 9 options `隐藏 A B C X Y Z 目标 清除` (`als:hide`, `als:A`…`als:target`), `隐藏` unpressed + 7 layers pressed, key badges `Q/W/E/H/L/K/T/A`, note mentions `点 A/B/C` + `只影响显示`; board size/tag/edited unchanged. Click `清除` → 0 groups/labels/RC/Z/target/ghosts/strikes, legend removed, 7 tabs (ALS tab gone) fallback `candidate` with 10 options, candidates 144/values 30/givens 23/`r4c3:5,9`, candidate-colour boxes + weak link kept, tag unchanged, `已改` true, feedback `已清除 ALS 标注…`, board SVG size/overflow unchanged; two-step `重做` → 16/4/10/2 + legend + 8 tabs incl ALS + `已改` false. Keyboard `W` → candidate, `A` → ALS. Click `隐藏` → 0 `data-sb-als-*` marks; legend collapses to a compact read-only line (`data-sb-als-hidden="true"`, 0 buttons, 0 chips, shorter, text points to `「ALS」页签`); option label becomes `显示` pressed; all layer options unpressed; note `标记已隐藏`; tag/edited/candidates 144/values 30/givens 23/`r4c3:5,9`/board SVG width+height unchanged. Click `显示` → 16/4/10/2 restored + full legend. A off → 12 cells (B+C), 3 RC (A-side `r4c4:5` hidden), 6 Z (A's 4 rings hidden), target+ghosts stay; A option unpressed; legend A chip dim while X/Y/Z stay on. A off + X off → only Y's 2 occurrences (RC 2), X chip dim; X back → 3 RC. A off + 目标 off → target/ghosts/strikes 0, B/C + Z stay, target chip dim; 目标 back. A back on → full. B off → 10 cells (A+C), 3 RC (B-side Y hidden), A's 4 Z rings, legend B dim; B+C off → A only (4 cells), 1 RC, 4 Z, Y chip dim (no B/C), X/Z stay; A off too (target still on) → groups/RC/Z 0, only target+ghosts, X/Y/Z option flags stay pressed but legend X/Y/Z chips dim, `隐藏` still `隐藏`; 目标 off → effective all hidden normalizes to all-off → compact legend + `显示` pressed + all layer options unpressed; `显示` → full restore. Independent toggles: X off → only `r4c4:5,r2c4:5` hidden (RC 2); Y off → only `r1c3:9,r2c2:9` hidden; Z off → 10 Z rings hidden; 目标 off → target/ghosts/strikes hidden while groups/RC/Z remain; legend chip dims in each case. Every step keeps tag/`edited`/candidates unchanged, 8 tabs, 0 overflow. Screenshots: `classic-mefr-als-hidden-760.png` (ALS tab open, `显示` pressed, clean board, compact line), `classic-mefr-als-hide-groups-760.png` (ALS tab open, A off, legend A dim), `classic-mefr-als-cleared-760.png` (after 清除: clean board/legend gone, 7 tabs, green candidate box + weak link kept, 已改 + feedback).
- `classic ALS tool tab @420`: select `r4c8` → 8 tabs; click `ALS` → 9 options fit in the card (`optionsH ≤ 100`, no horizontal overflow, board width unchanged); click `隐藏` → 0 marks + compact read-only line + `显示` pressed; line width ≤ card width, no overflow, legend shorter, board width unchanged, tag/edited unchanged; Escape clears selection; click `显示` → 16/4/10/2 restored, `隐藏` back, options/legend/body no overflow, board/tag/edited unchanged. Screenshot `classic-mefr-als-hidden-420.png`.
- **Sidebar (inside the existing `classic ALS XY-Wing notation in sidebar` check, 760 + 420)**: 8 tabs incl. `ALS`; click `ALS` → 9 options (incl 清除) in a fixed `data-sb-options-cols="5"` grid (5×2), 0 overflow, board width/height unchanged while switching tools; click `隐藏` → 0 marks + compact readonly line inside the pane + `显示` pressed, board stays usable/grows; click `显示` → 16/4/10/2 restored, board size returns, `隐藏` label back, no overflow.
- Non-ALS regression: the rest of `classic` still asserts 7 tabs; default MaEw stays `PASS: 6 runs, 60 checks, 6 screenshots, 3/3 pin checks, 3/3 sidebar checks` (ALS tab is conditional and absent there).

Harness tokens mirror real DSH: `:root` has `--dsw-alias-bg-base:#ffffff`; dark theme has `--dsw-alias-bg-base:#151517` (the old harness-only `--dsw-alias-bg-primary` is gone — it masked the white sidebar edge in dark mode).

Expected (2026-12-22 late night 4, after **候选「全标」** (`classic 候选「全标」`) + **多选持久化 state** (`classic 多选持久化 state`: draft ui `{selection,multi}`, refresh `keepStorage` restore, outside click, record tag `[cells]` + snapshot selection/multi, Escape clears + removes draft; 72) + **Ctrl/Shift 纯选择 + 高亮切换取消多选框** (`classic Ctrl 多选纯选择 + 高亮切换取消多选框`; 73), plus `classic sidebar 自动跟随 current-card` 70): classic **73/73 + 26 screenshots**)`: `PASS: 73/73 classic checks, 26 screenshots` (includes `classic-mefr-als-notation-760.png`, `classic-mefr-als-notation-420.png`, `classic-mefr-als-dark-760.png`, `classic-mefr-als-sidebar-760.png`, `classic-mefr-als-sidebar-420.png`, `classic-mefr-als-hidden-760.png`, `classic-mefr-als-hide-groups-760.png`, `classic-mefr-als-hidden-420.png`, `classic-mefr-bilocal-760.png`, `classic-mefr-strongcolor-760.png` and `classic-mefr-vibe-autoref-760.png`). The default `node ui-check/run.mjs` MaEw suite stays at 6 runs / 60 checks / 3-3 pin / 3-3 sidebar (plus dark); its candidate options are now 11 (candidate mobile grid 6 columns × 2 rows), highlight option count is 11 and candidate-colour `K` count is `colorOptions + 2` (9 swatches + 双值 + 双色 + 清除 = 12; A/B chips are not options).

### 2026-12-22 late night 3 — 候选「全标」+ 多选持久化 state

- **候选「全标」**：`classic 候选「全标」` (760, no screenshot): synthetic `MfFill` = `{r1c1:5,r2c2:3,r5c5:7}`; 候选 options 11 (`1–9`, `全标` between 1–9 and `清空`, `candidate:fillAll`); click → 78 empty cells / 644 candidate glyphs; r1c2 `[1,2,4,6,7,8,9]` (excludes row 5 / col 3), r1c4 8 candidates, r5c4 excludes 7; given/filled cells no candidates; values 3; feedback `已全标候选：78 格 / 644 个候选（已排除同行/列/宫已填数字；覆盖原有候选）`; one history node `全标候选`, tag changed/edited; `Z` → 0 candidates, `撤销：全标候选`, original tag. (Unit tests also cover Mefr 58/224, stale candidate overwrite, candColors/links pruning, twoNets kept, chaos same-colour vs classic box, no-op, full-board disable, toolbar 11 options.)
- **多选持久化 state**：`classic 多选持久化 state` (760, no screenshot): `MfSel` = `{r1c1:5,r2c2:3}`; 多选 on + r1c2/r1c3/r1c4 → 3 cells + multi, no tag/edited change; draft localStorage `ui:{selection:['r1c2','r1c3','r1c4'], multi:true}`; re-render with `{keepStorage:true}` → restored 3 cells + 多选 + toolbar + `已选 3 格`; outside `pointerdown` keeps; click `记录` → tag `@MfSel#…:record[r1c2,r1c3,r1c4]`, snapshot `selection` + `multi:true` (tag/stateId base unchanged), selection survives; `Escape` → 0 cells, multi off, toolbar hides, transient draft removed; refresh `keepStorage` → nothing resurrected; plain single click (多选 off) stays transient (`draftUi null`). Harness `__renderCard`/`__renderSidebar` accept `{keepStorage:true}` (skip localStorage.clear) to simulate refresh.
- **Counts**: classic **73/73 + 26 screenshots** (+ Ctrl/Shift pure selection & highlight-switch cancel check below); default MaEw 6/60/6 + 3/3 pin + 3/3 sidebar (candidate options 11; touch multi outside keeps 2 cells + multi; 420/360 candidate grid 6 cols × 2 rows); `npm test` 10 files; lint 0/0; self-test 18/18.

### 2026-12-22 late night 4 — Ctrl/Shift pure selection + highlight-switch cancels multi boxes

- `classic Ctrl 多选纯选择 + 高亮切换取消多选框` (760, no screenshot): `MfRule` givens `{r1c1:5,r2c2:3,r5c5:7}`. Start r1c2 single (多选 off, highlight 0) → Ctrl+click filled r1c1/r5c5 + empty r1c3 → 4 selected boxes, `多选` button `aria-pressed=false` / figure `data-sb-multi-selection=false`, highlight stays 0 (no highlight nodes), selected span `data-sb-multi-selection=true` + `已选 4 格`; H+4 (0→4) → 0 boxes, highlight 4, 多选 still off. Turn 多选 on + 3 empty cells, normal click filled r1c1=5 → highlight 4→5, 0 boxes, `多选` still on; 2 boxes + H+4 → 0 boxes, mode on, highlight 4; Ctrl+click filled r2c2=3 while 多选 on → 2 boxes (r2c1+r2c2), highlight stays 4, mode on; fill `r2c1=9` → highlight 4→9, 0 boxes, mode on, highlight on r2c1. Default MaEw edit flow now also records `multiPressed` in `selInfo`: Ctrl+click and Shift rectangle keep the 多选 button false; long-press enters multi (true); Escape false.


### 2026-12-22 late night 5 — `重做` = 题目最初（快照底卡也清空）+ 快照不覆盖 current-card（auto-follow 修复）

- 新增 `classic 重做 = 题目最初（快照底卡）`（760，no screenshot）：卡 `MfRestart` = givens `{r1c1:5,r2c2:3,r5c5:7}` + values `{r1c2:2,r3c1:4}` + candidates `{r4c1:[1,6],r8c8:[7]}` + candColors `{r4c1:{'6':'green'}}`；底座 `@MfRestart#1e89f7dc`（5 值/3 候选/1 绿框，edited=false，重做仍可用，因为底座 ≠ 题目最初）；第一次点击只 arm（`再点一次重做` + 提示，盘面/tag 不变）；第二次 → 3 个给定、0 候选、0 候选色/绿框、`@MfRestart#3e69ce72`、edited=false、重做禁用、时间轴隐藏、反馈 `已重做：已恢复到题目最初盘面…`；`keepStorage` 刷新仍为题目最初（草稿保留清空态而非快照底座）；之后填 r1c2=2 → edited/重做可用/时间轴出现；`Z` → 回到 3 给定 `@MfRestart#3e69ce72`、edited=false、重做禁用。
- `classic 重做`（Mefr 空底座）强化（**2026-12-27 晚（续）已改为单次点击 + 时间轴 `重启` 节点**，见文末）：原「首击 arm 提示（`再点一次重做`）→ 二击只剩 23 给定、清掉…时间轴」已被取代；`classic 自动1` 与 `classic ALS tool tab` 的 reset 断言改为题目最初（自动1 off、23 给定/0 候选 `@Mefr#f66219f4`；ALS tab 保持构建器、无 ALS/候选色/链/候选、edited=false）。
- `test/host.test.mjs` 回归：保存更新的 tag 快照后 GET `/current-card` 仍返回 `state` 卡且 `updatedAt` 不变（不再被 latest 快照顶替、不触发侧栏重载）。`test/run.mjs` / `ui-check/checks.mjs` 断言 `重做`、`再点一次重做` 与 `已重做` 反馈。
- **计数（当时）**：classic **74/74 + 26 screenshots**；默认 MaEw **6 runs/60 checks/6 screenshots + 3/3 pin + 3/3 sidebar**；npm test 10 文件；lint 0/0；self-test 18/18。


### 2026-12-22 late night 6 — 链选项新增「撤销」第 6 项 + 数字键 6

- `ui-check/checks.mjs` 默认链选项数 5→6（`['l', modeKeyL, 'link', 6]`，因链选项行现在 强链/弱链/自动/隐藏/清除/撤销 6 个）。
- `ui-check/run.mjs`：现有 `classic 链` 选项数组加 `link:undo`、`autoLinkInfo.options === 6`；`classic 数字键工具响应` 链分支改为 5 清除 → 6 撤销恢复（`已撤销：清除全部链`）→ 5 再清 → `Z` 共享撤销恢复 → 5 再清。
- 新检查 `classic 链撤销`（760，no screenshot）：合成 `MfLinkUndo` givens `{r1c1:5,r2c2:3,r5c5:7}` + candidates `{r1c2:[1,2], r1c3:[1,2]}`；初始 6 选项、`link:undo` 标签 `撤销` 禁用、共享撤销禁用、无时间轴；点起点 `r1c2:1` → 链撤销启用（仅起点也可取消）；点链撤销 → 清起点 + 反馈 `已取消链起点`，不记节点；点 `r1c2:1`、`r1c2:2` → 1 条强链 + `链 强 r1c2:1 — r1c2:2`；点撤销 → 0 链 + `撤销：链 强 r1c2:1 — r1c2:2` + bar count 3/禁用；再加链按数字键 `6` → 同样撤销（bar count 5）；加链后点 `清除` → 0 链；链撤销 → 恢复 1 链 + `撤销：清除全部链`（count 8，撤销仍启用）；再点撤销 → 0 链 + 撤销节点（count 9，最近 3 块聚合 `撤销 ×2`）。位置：`ui-check/run.mjs` 紧接 `classic 重做 = 题目最初（快照底卡）` 之后。
- **计数**：classic **75/75 + 26 screenshots**；默认 MaEw **6/60/6 + 3/3 pin + 3/3 sidebar**；npm 10 文件；lint 0/0；self-test 18/18。


### 2026-12-22 late night 7 — 强弱链层在候选数/填数下面

- **用户**：「强弱链请放到候选数下面，不要遮住候选数」。
- `classic 链撤销` 探针新增 `linkBelowDigits` / `linkAboveBoxes` / `sourceAboveDigits`：合成卡加 `candColors:{r1c2:{1:'green'}}`；用 `compareDocumentPosition` 验证所有 `[data-sb-link]` 与 `[data-sb-link-dot]` 都在首个 `[data-sb-candidate]`、首个 `[data-sb-value]` 之后（文档顺序=绘制顺序，链线在数字下面），且都在首个 `[data-sb-cand-box]` 之后（候选色盒/双值白框在链线下面，白框不挡同格弧线），空心 `[data-sb-link-source]` 在候选之后（框住所选候选、不遮数字）；`classic 链` 截图重新生成并人工检查（`classic-mefr-links-760.png`）。
- 计数不变：classic **75/75 + 26 screenshots**；默认 6/60/6 + 3/3 + 3/3；npm 10 文件；lint 0/0；self-test 18/18。


### 2026-12-22 late night 8 — 候选数假背景框 + 链弧线绕开不相关候选

- **假背景框**：`classic 链撤销` 探针 `masks/linkBelowMasks/masksBelowDigits/boxedMask`；合成卡 `MfLinkUndo` 加 `candColors:{r1c2:{1:'green'}}`；4 个候选各 1 个 `path[data-sb-cand-mask]`（非 `<rect>`，不增 `data-sb-cand-box`），链线与点在 mask 之前、候选字在 mask 之后；boxed mask（r1c2:1）`kind=box`、fill=真框 fill、在真框后候选字前；unboxed（r1c2:2）`kind=cell`。新增截图 `classic-mefr-link-masks-760.png`（第 27 张）。
- **弧线绕行**：新检查 `classic 链弧线绕开不相关候选数`（760，合成 `MfAvoid`: givens `r5c5:9`、candidates `r1c1:[1], r1c2:[1,2,3], r1c3:[1]`）：点 r1c1 → L → 点 `r1c1:1`、`r1c3:1` → 1 条弱链；直线被 r1c2 的 1/2/3 挡住 → `shape=arc`、`avoid=true`、`d=M20.33 20.33Q82.33 66.33 144.33 20.33`（控制 y 66.33 远低于弦 y 20.33）；端点与候选坐标精确一致；弧线采样（240 段）到 r1c2:1/2/3 最小距离均 >9.8；截图 `classic-mefr-link-avoid-760.png`（第 28 张）。
- **计数**：classic **76/76 + 28 screenshots**；默认 6/60/6 + 3/3 + 3/3；npm 10；lint 0/0；self-test 18/18。


### 2026-12-22 late night 9 — 默认工具改为「高亮」（高亮 / 候选测试流程对调）

- `DEFAULT_TOOL` 改为 `'highlight'`：默认工具条为高亮 `1–9 + XY + 清除`（11 项），点已填格即高亮该数字，选空格保持高亮；候选改为 `W` / 候选页签（`1–9 + 全标 + 清空`）。
- 默认套件：`select` 断言高亮页签 active、11 个 `highlight:*` 选项；`ready` 断言 rest toolbar 高亮 active（note 行接受默认高亮说明或快捷键提示）；pinned/sidebar 初始工具栏断言 `highlightActive`（随后按 Q/E/T/R/W 或点候选页签测试其它工具）；`interactive-toolbar` / `pinned-board-edit` / `sidebar-board` 截图先切候选再点 `candidate:4`；`edit`/键盘/MaEw 多选流程在按 W 后仍按候选切换测试。
- 经典套件：初始 given 断言默认高亮（11 个 `highlight:*`），随后按 `W` 进入候选做给定锁定；自动高亮共用状态/自动锁/自动1/全标/侧栏 live 同步/ALS 取消构建器（数字键 6 → 默认高亮）流程相应先切候选或改断言；ALS 760/420 与无 ALS 卡打开时断言高亮 active。
- 计数：classic **76/76 + 28 screenshots**；默认 MaEw **6/60/6 + 3/3 pin + 3/3 sidebar**；npm 10 文件；lint 0/0；self-test 18/18。


### 2026-12-23 morning — 候选「只删」开关

- **候选选项 11 → 12**：`1–9 + 全标 + 清空 + 只删`（`candidate:deleteOnly`，`data-sb-candidate-delete-only`，`aria-pressed`；排在 `清空` 后，保持前 11 项的顺序/索引不变）。默认套件 `select`/`modeKeyW`/`candidate-on-filled`/`cand.options`/`multi.ctrlOptions`/`ready`/`sidebar`/pinned 的候选选项数同步为 12；侧栏手机网格仍 6 列×2 行（12 项正好填满），760 一行不溢出（`classic`/sidebar 测试覆盖布局）。
- **新检查 `classic 候选「只删」开关`**（760，合成 `MfDel`：givens 5/3/7 + 候选 r1c2[1,2,4,8]、r1c3[2,4,6]、r2c1[4,6,8]、r2c3[1,4,6]）：默认 off → 开启（pressed/attr/storage=1、反馈+note、tag 不变）；缺候选 9 点击+键盘 no-op；删 2 → `候选 −2 r1c2`；多选 3 格删 4 → `候选 −4 多格×3`；取消 r1c3 后删 1 仅命中 r1c2 → `候选 −1 r1c2`（标签按实际命中数）；Escape 清选区；填 r3c3=6 后回候选：已填单选禁用候选键/清空，全标仍可用，键 0 不清填数；无选格 5 高亮 r1c1；关闭 off（storage=0、note 消失）后 +9 → `候选 +9 r1c2`。截图 `classic-mefr-cand-deleteonly-760.png`。
- **计数**：classic **77/77 + 29 screenshots**；默认 MaEw **6/60/6 + 3/3 pin + 3/3 sidebar**；npm 10 文件；lint 0/0；self-test 18/18。新 Client 需刷新一次 DSH 页面。


### 2026-12-23 afternoon — 记录 / 分析 / 提示 = 存档 + 同步当前盘

- **Harness 模拟 Host 同步**（`ui-check/harness-entry.js` `__sudokuBoardSaveSnapshot`）：任意 tag（record / analyze / hint）快照保存返回 `{ok:true, synced:true}`；若侧栏测试环境有 `__sidebarState.currentCard`，同时 bump `__sidebarState.updatedAt`（模拟 Host 重写 current-card），从而真实触达侧栏 self-sync guard。
- **默认套件**：`checkClicks` 三个 tag 点击反馈都断言含 `已同步当前盘`（record/analyze/hint；fallback 纯文本也含）；记录/分析/提示仍分别断言 reference payload + snapshot + tag。默认计数保持 **6/60/6 + 3/3 pin + 3/3 sidebar**。
- **经典套件**：
  - `classic sidebar 记录 = 同步当前盘`（扩展原 sidebar record 检查）：记录 POST 带 `sessionId: sess-ui`、反馈 `已插入「记录」tag ✓ · 已同步当前盘`、`current-card.updatedAt` bump；立即与 1.75s 轮询后时间轴节点数/标签/current 不变、`r1c2=4` 保持（self-sync guard 不重挂）；随后 2b 外部 current-card 仍正常自动跟随。
  - 新 `classic sidebar 分析/提示 also 存档+同步当前盘`：侧栏点分析、提示 → 各存快照（purposes `['analyze','hint']`）+ 插 `:analyze`/`:hint` tag + `sessionId`、反馈含 `已插入` + `已同步当前盘`、updatedAt 各 bump；轮询后时间轴（相对 record 前）与 `r1c2=4` 保持、不重挂。
- **计数**：classic **78/78 + 29 screenshots**；默认 MaEw **6/60/6 + 3/3 pin + 3/3 sidebar**；`npm test` 10 文件；lint 0/0；self-test 18/18。


## 2026-12-23 晚更新：灰色 future 时间轴 + 链分组端点（Grouped X-Chain）

- **统一历史 760/420**：点旧块不再删除后续：entries 保持、current 回退、后面块灰色（`data-sb-history-future="true"`，opacity .42 + grayscale(1)，仍可点前进）；`data-sb-history-future-count` 给 future entry 数；新操作才截断 future；`更早 N 条` / `收起较早` 计数、展开态保持；测试探针新增 `futureCount/futureNodes/futureLabels/futureStyles`；新截图 `classic-mefr-history-future-760.png`（旧 `history-760/blocks-760/420` 重拍）。
- **链分组端点**：链选项 = `linkkind:strong/weak/auto`、`link:hide`、`link:clear`、`link:undo`、**`link:grouped`**（7 项；`data-sb-link-grouped`、`data-sb-group-draft-count`；数字键 7）；渲染探针覆盖 `data-sb-link-group`（frame id/role/draft/cands/count/stroke/dash）、`data-sb-link-group-member`（ring）、`data-sb-link-group-badge(-text)`、`data-sb-link-source="group:…"`、`data-sb-link-from/to`（`r1c4+r1c5:3`）、`-from/to-group`、`-from/to-candidates`；新截图 `classic-mefr-links-grouped-760.png`。
- **默认 MaEw**：`checks.mjs` 链选项数 6→7（`modeKeyL`）；默认 6/60/6 + 3/3 + 3/3 不变。
- **计数**：classic **79/79 + 31 screenshots**；默认 6/60/6 + 3/3 + 3/3；npm test 10 文件；lint 0/0；self-test 18/18。


## 交互性能基准与预算（`ui-check/perf.mjs`，P0）

> 目的（issue #2）：把 P0 的临时基准固化成可重复脚本，长期回答「这次改动让点击/草稿/侧栏变快还是变慢」。
> 给 **P1.1**（autoSinglePlan）、**P1.3**（盘面渲染拆分）、**P1.2**（草稿 + 侧栏同步）提供前后对比数字与验收预算。
> 脚本只读：不改业务代码/DOM/数据契约；**不访问 `~/.dsh/state`**；复用 `~/.cache/sudoku-board-ui` 里的
> react/react-dom/esbuild（与 `run.mjs` 相同，不安装新依赖）和系统 Chrome；每次使用临时 harness + Chrome profile，结束清理。
> 完整 P0 基线数字、全部 77 条预算及理由、两次重复采集的方差见 [`docs/perf-baseline.md`](../../../../docs/perf-baseline.md)。

### 运行

```bash
# 在插件目录（dsh/plugins/sudoku-board）下：
node ui-check/perf.mjs                # 基准当前工作树 client.js：人读摘要 + 超预算逐项 diff；超预算 exit 1
npm run perf                          # 等价（npm test 不跑 perf，保持现有测试速度）

# 机读报告（stdout 只有一个 JSON；同时落盘）：
node ui-check/perf.mjs --json --out /tmp/perf.json

# 只采集基线/对比，不因超预算非零退出：
node ui-check/perf.mjs --no-enforce

# P0 基线快照（不提交进仓库；sha256 86c8149f… 即 P0 采集时的 client.js）：
node ui-check/perf.mjs --client /tmp/sudoku-baseline-plugin/client.js --json \
  --out /tmp/sb-work/perf-baseline.json --no-enforce

# 调试：只跑某几节 / 指定 Chrome / 保留临时目录：
node ui-check/perf.mjs --only auto1,scale,rebuild --json
node ui-check/perf.mjs --chrome "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --keep
```

| Flag | 说明 |
|---|---|
| `--client <file>` | 要测的 `client.js`；默认 `../client.js`（本插件工作树）。报告记录 `client.path` + `client.sha256` + 是否等于 P0 基线哈希。 |
| `--json` | stdout 只输出一个 JSON 报告（人读摘要不输出）。 |
| `--out <file>` | 把 JSON 报告写到文件（可与人读摘要同时使用）。 |
| `--samples <n>` | 每个交互动作的样本数（6–50，默认 7）；重建证据 reps = `min(3, max(1, samples-4))`（默认 3）。 |
| `--no-enforce` | 超预算不改变退出码（仍会因 auto1 行为不符 / 页面异常 / 运行错误非零退出）。 |
| `--only <list>` | 调试用：`auto1,scale,interactions,rebuild,draft,sidebar` 的子集；只评估已运行节的预算。 |
| `--chrome <path>` | Chrome/Chromium 二进制（也支持 `CHROME_PATH`）。 |
| `--keep` | 保留临时 harness 与 Chrome profile 并打印路径。 |
| `--help` | 用法。 |

- **耗时**：完整一轮约 **90–120s**（`sidebar` 可见/隐藏各 8s ≈ 19s；`interactions` 18/500 步两轮 ≈ 35–60s；其余 ≈ 10s）。
- **退出码**：`0` 全部预算满足且无行为/页面错误；`1` 有超预算（`--no-enforce` 时仅错误）或运行错误；`2` CLI 用法错误。
- **预算位置**：`BUDGETS` 常量在 `perf.mjs` 顶部（每条含 `metric / max / unit / issue / note`）；`--json` 的 `budgets` 导出全部
  `{max, direction:"max", unit, target, issue, note}`，`violations` 列出 `{metric, current, budget, delta, unit, issue, note}`。
  P0 基线本身超预算（25/77）是预期：P1 落地后 `node ui-check/perf.mjs` 应转绿；**不要为了变绿而放宽预算**。

### 测量内容与构造（确定性）

全部 fixture 来自真实仓库数据（`seed/Mefr.json`、`reference/Nx*.json`），每次运行同一状态：

| 节 | 指标 | 构造/测法 |
|---|---|---|
| `autoSinglePlan` | 0 填充 57 候选格；全标后 Nx25 / Nx24 / Nx32 / Nx23 级联（Node vm 内 `__test.autoSinglePlan`，3 warmup + 15 次，中位/p90） | `zeroFill57` = `test/classic.test.mjs` 同一构造（24 个 3–9 给定 + 每空格候选 `[1,2]`）；`nx*Full` = `reference/Nx*.json` given → `createEditorState` → `autoCandidatesEditor` 全标。核对 expected（fills/hidden/skipped/candidateCells）+ 幂等（再跑一次同引用 0 填）；不符为硬错误。 |
| `boardScale` | 4 个盘面的 SVG 元素数（`svg *`）、figure 元素数、候选/命中层/候选盒/链/高亮节点数、`svg.outerHTML` 序列化字节 | 见下「盘面规模四个 fixture」。断言 `hitLayer` 的 hit targets = 候选数、`fullAnnotated` 的 links/candColors/twoNets 数（避免「空标注」假绿）。 |
| `interactions` | 6 个动作 × 2 种历史（18/500 步）× 7 样本：`netTickMs` / `tickMs` / `frameMs` / draft 写入（次数/字节/耗时/完成时刻）/ SVG mutation 计数 / `baseMutations` / longtask | 见下「交互测量」。 |
| `interactions.sideEffects` | 纯选区点击后 650ms 窗口内的草稿写入 + POST（含 360ms 聊天卡 live debounce 与 180–500ms 侧栏 debounce） | 点击空格 → 等 650ms → 统计 storage/fetch 记录：`draftWrites` / `fullDraftWrites`（`sudoku-board:edit:v1:*` 且 >1KB）/ `fullPosts`（POST body ≥1KB）/ `livePosts` / `sidebarPosts` / `gets`。小 payload 的选区同步（<1KB）不算 full。 |
| `rebuild` | 选择点击 / 高亮切换 / 切工具（基础 & 进出命中层）的 SVG mutation 记录、节点 identity 替换、静态层 mutation、`figMutations`（工具栏/时间轴） | 见下「重建证据」。 |
| `draft` | 18 / 24 / 500 步草稿：`payloadKB`、`JSON.stringify` ms、`localStorage.setItem` ms（页内 9 次，中位/p90）；另附真实保存路径观测（编辑样本里的 `saveDraft` 写入字节/setItem ms） | 见下「草稿测量」。 |
| `sidebar` | 可见 8s / 隐藏 8s：`GET /current-card`、POST 次数（full 数/字节）、`sidebar-active` 心跳写入、storage ops、long task；纯选区 vs 编辑的 POST/草稿 | 见下「侧栏测量与隐藏模拟」。 |

#### 盘面规模四个 fixture（`buildMidGame` / `buildScaleFixtures`）

- `midGame`：`seed/Mefr.json` + 19 个合法解填充（42/81；解由离线回溯 `reference/Mefr.json` 得到，仅用于构造）→
  `autoCandidatesEditor` 给 39 个空格全标（110 候选）→ 按行主序给前 33 个候选加 `candColors`（9 色循环）。默认高亮工具、工具栏未展开。
- `fullMarked`：`seed/Mefr.json` 全标候选（23 给定、58 空格、224 候选），默认工具。
- `hitLayer`：同一全标盘 → 点空格 `r1c2`（聚焦开工具栏）→ 点 `链` 页签 → 生成 224 个候选命中层（`[data-sb-candidate-hit]`）。
- `fullAnnotated`：同一全标盘 + 30 个 `candColors` + 12 条有效链（`addEditorLink`：双值格 / 共轭对强链，不足补弱链）+ 2 个 `twoNets`（`blue-orange` / `green-magenta`，起点取自强链）+ 点已填格 `r1c1`（高亮 5）+ 点空格 `r1c2` + `候选色` 工具（命中层）。
- 说明：issue #1 表格里的 537/597/828/998 来自当时的临时状态/计数口径；本脚本用**确定性** fixture 复现同一量级与同一趋势
  （当前基线 404 / 580 / 805 / 979），并给出每个盘面的构造，P1.3 前后对比直接用这 4 个数字即可。

#### 交互测量

- 草稿通过 `localStorage.setItem('sudoku-board:edit:v1:perf:<baseStateId>', raw)` 预置，再以 `__renderCard(card, 760, {sessionId:'perf', keepStorage:true})` 加载；
  断言 `[data-sb-history]` 的 `data-sb-history-count` 等于预置步数。`buildDraft()` 在客户端导出 `T.buildDraftPayload` 时用**客户端真实格式**
  （P1.2 的 v3 delta-chain）；P0 基线没有该导出，回退到 `historyStateOf` 复刻的 v2 形状（18 步 39.1KB / 24 步 51.4KB / 500 步 1030.3KB）。
- 动作（每次样本前 `P.settle()` 等 2 rAF + timer，重置计数器；样本窗口 = 点击 + rAF + timer + rAF + 25ms；样本间 30ms）：
  1. `clickFilledCell`：交替点两个不同的用户填数格 `r1c2=9` / `r1c4=6`（每次高亮切换）；
  2. `clickEmptyCell`：交替点两个空格 `r4c1` / `r4c2`（只改选区；高亮 sticky）；
  3. `candidateToggle`：选中 `r4c3` → 候选页签 → 交替点同一候选选项（−/+，共 7 次；`autoCells` 与填充格避开同行/列/宫）；
  4. `fillDigit`：填数页签；每样本前选一个新空格（第 7–9 行、第 4–9 列），测点 `digit:<该格第一候选>`；
  5. `autoCandidates`：候选页签；每样本前选新空格并先移除一个候选（测量外），再测点 `全标候选`（保证每次真的改盘）；
  6. `undo`：连续点共享 `撤销`（历史有效栈足够深：18 / 500 步）。
- 字段定义（每个样本）：
  - `netTickMs`：**点击 → React commit**，不含草稿序列化/写入。= `min(MutationObserver 回调时刻, 大 JSON.stringify 开始时刻) − 点击开始`；
    `MutationObserver` 回调在 React commit + passive effects 之后，因此用 `JSON.stringify`（≥4096 字符，即 saveDraft 的 payload）的
    开始时刻回推 commit 结束；无大 stringify（如 P1.2 去抖后或 rebuild 节）时 = `tickMs`。**P1.3 的 tick 目标（5 / 10ms）用这个指标**。
  - `tickMs`：**点击 → commit + 点击路径上的 effects 落定**（MutationObserver 回调时刻 − 点击开始）；在 P1.2 把草稿移出点击路径前，
    它包含草稿 `JSON.stringify` + `setItem`（所以 500 步基线 12–26ms）。设 12 / 35ms 的 headroom cap；P1.2 后应 ≈ `netTickMs`。
  - `frameMs`：点击 → 下一个 `requestAnimationFrame` 回调（含草稿/布局/帧调度；headless 受负载影响大，仅参考/paint 趋势）。
  - `draftWrites` / `fullDraftWrites`（>1KB）/ `draftBytes` / `draftDoneMs`（最后一次草稿 `setItem` 结束 − 点击开始）。
  - `svgMutations` / `svgAdded` / `svgRemoved` / `replacedSvg` / `baseMutations` / `candidateGlyphMutations` / `longTasks`。
  - `baseMutations`：静态底盘（`[data-cell]` 填色 rect、所有 `<line>` 网格/宫/边界线、`[data-sb-value]` 已填数字）上的 mutation 记录
    （属性/文本改动，或 childList 增删包含这些节点）。填数/全标等编辑会改盘（fillDigit 的 `baseMutations=1` 是新增的 `[data-sb-value]`），
    所以 `baseMutations=0` 只对选择/高亮/切工具这类「视图态」动作设预算。
  - `candidateGlyphMutations`：`[data-sb-candidate]` 候选字上的 mutation（高亮切换会改其 fill，属预期；选择/切工具应为 0）。
- 绝对 ms 噪声：headless 无 GPU + 同机并行任务会让 p90/frame 偏大；预算只用 7 样本中位（`--samples 9` 可更稳），p90 作参考。

#### 重建证据（`rebuild`）

- 独立渲染未编辑的 `midGame` 卡（无草稿、无 `sessionId` → 无网络/草稿噪声），先 warmup 点击；每动作 3 reps，取中位（mutation 计数是确定性的）。
- 前/后 `Set` 做节点 identity 对比：`replacedSvg`（运行前存在、运行后不在 SVG 内的节点数）、`replacedBase`、`replacedDigit`。
- 动作：`selectionClick`（空格→空格，只改选区）、`highlightSwitch`（点已填 9 → 点已填 6，高亮切换）、
  `toolSwitchBasic`（高亮→候选页签）、`toolSwitchToHit`（填数→候选色页签，命中层 110 个 rect 出现）、
  `toolSwitchBack`（候选色→高亮，命中层移除）。
- 静态层 = `[data-cell]` 填色 + 所有 `<line>`（网格/宫/边界）+ `[data-sb-value]` 已填数字；候选层 = `[data-sb-candidate]`。
  P1.3 预算：这些节点不被替换/重挂（`baseMutations`、`replacedBase`、`replacedDigit`、选择/切工具的 `candidateGlyphMutations` = 0），
  选择点击只改 overlay（`svgMutations ≤12`）；`highlightSwitch` 预期只改高亮 overlay/遮罩/候选字颜色（基线 90 条记录，39 个遮罩替换）。
  基线（P0）`selectionClick` 已是 2 条记录 / 1 个替换（React key 复用），所以 P1.3 的主要收益体现在 `netTick`/`frameMs` 与
  切工具/高亮时的整卡重渲染（`figMutations`、`tick`）；`rebuild` 数字用于防止拆分后把静态层重挂。

#### 草稿测量

- Node 侧用 `buildDraft()` 生成 18 / 24 / 500 步 payload（P0 基线 v2：`{v:2, base, editor, savedAt, history:{entries, current}}`；
  每步 `state = historyStateOf(editor)`，候选 −/+ 成对切换，真实题面 42 填 + 39 候选 + 33 候选色）。
- 页内对**同一 payload**：`JSON.parse` 一次 → 9 次 `JSON.stringify(payload)` 与 `localStorage.setItem('perf:draft:<steps>', raw)`，取中位/p90。
  `payloadKB = raw.length / 1024`；同时报告真实 `saveDraft()` 在编辑样本里的写入（`observedSavePath`）。
- 预算：500 步 ≤300KB（issue #4）；`stringify ≤3ms`、`setItem ≤4ms`（≤300KB 时的合理上限；基线 1MB 时 4–6ms / 1.7–2ms）。
  18 步 ≤55KB、24 步 ≤80KB 为基线非回归上限。

#### 侧栏测量与隐藏模拟

- 用 `__renderSidebar(midGame 卡, {width:420, height:760})`；等 900ms（初始 GET + 180ms 初始 live 推送 + 轮询稳定）后开始计数。
- **可见 8s**：重置计数器 → `sleep(8000)` + 120ms 观测 flush → `fetchGets` / `posts`（`fullPosts` ≥1KB）/ `heartbeatWrites`（`sidebar-active` setItem 次数）/ storage ops / long task（>50ms）。
- **隐藏 8s（同时满足两种可见性信号，P1.2 用任一都能感知）**：重置计数器 → 对 `#sidebar-shell` 设 `style.display='none'`
  （pane `getBoundingClientRect()` 变 0×0、`offsetParent` 为 null → `visibleNow()` 几何检查为 false）→
  `Object.defineProperty(document,'hidden',{configurable:true,get:()=>true})`、`Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'hidden'})` →
  `document.dispatchEvent(new Event('visibilitychange'))` → `sleep(8000)` + 120ms。报告记录 `hidden:true`、`visibilityState:'hidden'`、`paneRect:{width:0,height:0}` 作为模拟生效证据。
  恢复：`shell.style.display=''`、`delete document.hidden/visibilityState`、再派发 `visibilitychange`、等 900ms（任何恢复对齐都在探针窗口外）。
  等价探针代码（P1.2 测试可照抄）：
  ```js
  const shell = document.getElementById('sidebar-shell')
  shell.style.display = 'none'
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
  document.dispatchEvent(new Event('visibilitychange'))
  // …等待 8s…
  shell.style.display = ''
  delete document.hidden; delete document.visibilityState
  document.dispatchEvent(new Event('visibilitychange'))
  ```
- **纯选区探针**：恢复可见并等 900ms 后重置 → 点侧栏空格 `r4c1` → 等 650ms（覆盖 180ms debounce）→ 统计 POST 次数/字节、`fullPosts`、主草稿写入（`sudoku-board:edit:v1:*`）/`fullDraftWrites`、UI key 写入（`otherKeyWrites`，P1.2 的 `sudoku-board:edit-ui:v1:*` 或小 payload）与心跳写入。
- **编辑探针**：重置 → 点空格 `r4c2` → 候选页签 → 点 `candidate:<第一候选>`（真实编辑）→ 等 700ms → 同上统计；`edit.fullPosts` 期望 1（≤2），`fullDraftWrites` 期望 1（≤1），`otherKeyWrites` 允许小 UI key。
- 预算：隐藏 8s `GET=0 / POST=0 / heartbeatWrites=0 / longTasks=0`；可见 8s 无编辑 `posts=0`（状态未变不发）、`heartbeatWrites≤1`（心跳 ≥10s）、`GETs≤9`（轮询保持 ≤2s 跟随）；
  纯选区 `fullPosts=0`、`fullDraftWrites=0`。`fullPosts` = POST body ≥1KB；小选区同步 payload（<1KB）不计入，允许 P1.2 选择同步方案。

### 报告 schema（`--json`）

```jsonc
{
  "generatedAt": "ISO-8601",
  "tool": "sudoku-board perf benchmark (P0)",
  "client": { "path": ".../client.js", "sha256": "…", "bytes": 462671, "isBaseline": true, "baselineSha256": "86c8149f…" },
  "env": { "node": "v24…", "platform": "darwin arm64", "samples": 7, "auto1Iterations": 15, "draftIterations": 9, "rebuildReps": 3, "chrome": "… (Chrome/…)" },
  "durationMs": 88717,
  "metrics": {
    "autoSinglePlan": { "zeroFill57": { "expected": {...}, "actual": {...}, "correct": true, "stable": true, "medianMs": 1.24, "p90Ms": 1.76, "minMs": …, "maxMs": …, "meanMs": …, "iterations": 15, "samplesMs": [...] }, "nx25Full": {...}, "nx24Full": {...}, "nx32Full": {...}, "nx23Full": {...}, "iterations": 15 },
    "boardScale": { "midGame": { "construction": "…", "svgElements": 404, "figureElements": 419, "svgTexts": ..., "candidates": 110, "hitTargets": 0, "candBoxes": 33, "links": 0, "highlights": 0, "selection": 0, "serializedSvgBytes": …, "serializedFigureBytes": … }, "fullMarked": {...}, "hitLayer": {...}, "fullAnnotated": {...}, "fixtureCheck": { "links": 12, "strongLinks": 12, "candColors": 30, "twoNets": 2 }, "tags": {...} },
    "interactions": {
      "history18": { "draftEntries": 18, "draftBytes": 40039, "info": { "tag": "…", "historyCount": "18", "draftKeyPresent": true },
        "clickFilledCell": { "samples": 7, "netTickMs": { "median": 3.2, "p90": 5.8, "max": … }, "tickMs": {...}, "frameMs": {...}, "draftWrites": {"median":1,"p90":1,"max":1}, "fullDraftWrites": {...}, "draftBytes": {...}, "draftDoneMs": {...}, "draftSetMs": {...}, "svgMutations": {...}, "figMutations": {...}, "svgAdded": {...}, "svgRemoved": {...}, "replacedSvg": {...}, "replacedBase": {...}, "replacedDigit": {...}, "baseMutations": {...}, "candidateGlyphMutations": {...}, "mutatedSvgNodes": {...}, "longTasks": {...} },
        "clickEmptyCell": {...}, "candidateToggle": {...}, "fillDigit": {...}, "autoCandidates": {...}, "undo": {...} },
      "history500": {...},
      "sideEffects": { "history18": { "selectionClick": { "windowMs": 650, "draftWrites": 1, "fullDraftWrites": 1, "draftBytes": 107996, "otherWrites": 0, "posts": 1, "fullPosts": 1, "postBytes": 2872, "livePosts": 1, "sidebarPosts": 0, "gets": 0, "longTasks": 0, "postUrls": ["/sudoku-board/live"] } }, "history500": {...} }
    },
    "rebuild": { "reps": 3, "selectionClick": { "reps": 3, "tickMs": {...}, "svgMutations": {...}, "svgAdded": {...}, "svgRemoved": {...}, "replacedSvg": {...}, "replacedBase": {...}, "replacedDigit": {...}, "baseMutations": {...}, "candidateGlyphMutations": {...}, "mutatedSvgNodes": {...}, "figMutations": {...}, "samples": [...] }, "highlightSwitch": {...}, "toolSwitchBasic": {...}, "toolSwitchToHit": {...}, "toolSwitchBack": {...}, "note": "…" },
    "draft": { "steps18": { "payloadBytes": 40039, "payloadKB": 39.1, "entries": 18, "format": "v2", "note": "…", "stringifyMs": {"n":9,"median":0.2,"p90":0.3,...}, "setItemMs": {...}, "storedBytes": 40039, "readBackOk": true, "stringifySamples": [...], "setItemSamples": [...] }, "steps24": {...}, "steps500": {...}, "observedSavePath": { "steps18": { "source": "…", "writes": 28, "medianBytes": 70366, "setItemMs": {...} }, "steps500": {...} } },
    "sidebar": { "visible8s": { "stubGets": 6, "stubPosts": 2, "fetchGets": 6, "posts": 2, "fullPosts": 2, "postBytes": 4886, "livePosts": 0, "sidebarPosts": 2, "heartbeatWrites": 8, "totalStorageOps": 8, "storageSets": 8, "draftWrites": 0, "fullDraftWrites": 0, "draftBytes": 0, "longTasks": 0, "longTaskMs": 0 }, "hidden8s": { "hidden": true, "visibilityState": "hidden", "paneRect": {"width":0,"height":0,"left":0,"top":0}, "fetchGets": 7, "posts": 2, ... }, "selectionClick": { "posts": 1, "fullPosts": 1, "postBytes": 2443, "draftWrites": 0, "fullDraftWrites": 0, "otherKeyWrites": 0, "heartbeatWrites": 0, ... }, "edit": { "posts": 1, "fullPosts": 1, "draftWrites": 1, "fullDraftWrites": 1, "draftBytes": 6316, "otherKeyWrites": 0, ... }, "meta": {...} }
  },
  "baseline": { "autoSinglePlan.zeroFill57.medianMs": 1.24, "interactions.history18.clickFilledCell.netTickMs.median": 3.2, "…": "预算指标 + 表格用中位/p90 的扁平数值映射（约 180 项；完整细节在 metrics）" },
  "budgets": { "autoSinglePlan.zeroFill57.medianMs": { "max": 1, "direction": "max", "unit": "ms", "target": 1, "issue": "#3", "note": "…" }, "…": "全部 77 条" },
  "violations": [ { "metric": "draft.steps500.payloadKB", "current": 1030.3, "budget": 300, "delta": 730.3, "unit": "KB", "issue": "#4", "note": "…" } ],
  "budgetSummary": { "checked": 77, "total": 77, "violated": 25 },
  "errors": [],
  "ok": false, "enforced": false
}
```

- `baseline`：扁平 `metric → number`；包含全部被预算的指标 + 便于表格引用的中位/p90/节点数/字节数（`metrics` 保留所有明细与样本）。
- `violations`：`delta = current − budget`（>0）。`ok = violations.length === 0 && errors.length === 0`（`--no-enforce` 只影响退出码，不改 `ok` / `violations`）。
- 页面未捕获异常写入 `pageErrors` 并作为硬错误；`autoSinglePlan` 的 expected 不符或幂等失败作为 `errors` 硬错误。

### P0 基线 vs 预算（摘要）

完整表（77 条预算 × 基线值 × 结果 × 理由）、重建证据与方差见 [`docs/perf-baseline.md`](../../../../docs/perf-baseline.md)。

- **P0 基线**：`/tmp/sudoku-baseline-plugin/client.js`（sha256 `86c8149f…`，不提交）；`--no-enforce` 采集 → **77 条预算中 25 条超预算**。
- **P1 合入后**：最终 `client.js`（sha256 `96b6f08c…`，P1.1 + P1.3 + P1.2 + `loadDraft` 清理过期草稿 key 的 delta）实测 → **77/77 全过、`violations: []`、`ok: true`**，`node ui-check/perf.mjs`（默认 enforce）**exit 0**。
  多次独立采集（`perf-current-prev-329ddf65.json`、`perf-current-final.json`、`perf-final-human.log`）均 0 violations；18 步点击 `tick` 中位 0.7–5.5ms、500 步 1.7–5.3ms（`netTick` 同值；`frame`/p90 受同机负载噪声）。

| P1 | 基线超预算项 | 基线 → 预算 | 当前（P1 后） |
|---|---|---|---|
| P1.1 | `autoSinglePlan` 5 项 | 0 填充 1.17ms → ≤1；Nx25/24/32/23 6.4–11.8ms → ≤3 | 0.10 / 1.10 / 0.94 / 1.28 / 0.43ms ✓ |
| P1.2 | 选区点击整盘草稿/POST（聊天卡 18 & 500 步）：`fullDraftWrites=1`、`fullPosts=1`（`/live` 2.9–8.7KB） | → 0 / 0 | 0 / 0（`otherWrites=1`：普通单选仅 removeItem；2+ 格/多选 on 写 1 次 <1KB UI key）✓ |
| P1.2 | 500 步草稿 `payloadKB=1030.3` → ≤300；`stringifyMs=4.5` → ≤3 | 1030KB → 300KB | 131.1KB / 0.4ms（v3 delta-chain）✓ |
| P1.2 | 侧栏隐藏 8s：GET 7、POST 2 → 0/0；可见 8s 无编辑：POST 2 → 0、心跳写入 8 → ≤1；侧栏纯选区 `fullPosts=1` → 0 | 隐藏 0/0；心跳 ≥10s | GET 0 / POST 0 / 心跳 0；可见 GET 7 / POST 0 / 心跳 0；选区 POST 0 ✓ |
| P1.3 | 点击 `tick`：18 步 6.1–6.6ms → ≤6；500 步 12.0–17.8ms → ≤12（`tick` 含点击路径上的 1MB 草稿写入） | 6ms / 12ms（目标 5/10 + 1–2ms headroom） | 18 步 0.7–5.5ms；500 步 1.7–5.3ms ✓ |
| P1.3 | 静态层重挂/替换/候选字 mutation：基线已全 0（选择 2 条 SVG 记录、高亮 90 条、切到命中层 +110 / 切回 −110）；拆分后不得回退 | `baseMutations=0`、`replacedBase=0`、`replacedDigit=0` | 全部保持 0；`tick` 选择 2.2→0.5–0.9、高亮 4.1→0.9–1.2、切工具 1.9→0.5–1.7 / 2.0→1.8–2.7 / 1.6→0.9–1.1 ✓ |
| P0 护栏 | 盘面元素 404 / 580 / 805 / 979（cap 650 / 650 / 900 / 1150）；18/24 步草稿 39.1 / 51.4KB（cap 55 / 80）；可见轮询 GET ≤9；隐藏 longtask 0 | 非回归 | 404 / 580 / 805 / 979；8.5 / 10.0KB；GET 7；0 ✓ |

> 计时预算（ms）注意点：绝对 ms 受同机并行任务影响（本次 P0 采集时工作树正被 P1 并行修改）。用 7 样本中位 + p90 参考；`--samples 9` 更稳。
> 基线两次独立采集（`perf-baseline.json` / `perf-baseline-run2.json`）：auto1 方差 ≤0.1ms；18 步净 tick 3–6ms、500 步 `tick`（含 1MB 草稿写入）
> 10.5–22.9ms 随负载波动；结构计数（节点/GET/POST/KB/mutation）完全一致。`netTick`（剔除草稿序列化）是与 P1.3 验收口径（不含 draft/网络）
> 对齐的视图，`tick` 是用户体感（含点击路径 effects）。**没有需要放宽的预算**；P1.3 后两者均低于阈值（多次采集 0.7–5.5ms vs 6/12ms；最接近 cap 的一次为 18 步 `fillDigit` 5.5ms，人读复跑 2.1ms，属同机负载噪声）。


## P1.1–P1.3 落地（2026-12-24 凌晨，issue #3/#5/#4）

P0 基线见上；P1 三项全部落地并纳入本文件上面的 perf 预算（P0 基线 25 项超预算 → 当前 77/77 通过，`node ui-check/perf.mjs` exit 0）。

- **P1.1 `autoSinglePlan`（#3）**：位掩码 + 预计算 peers / 行·列·宫单元（`AUTO_*` 常量），裸单用位运算判剩余候选、classic 隐藏单按行→列→宫 / 数字 1–9 用候选计数数组（stale 不计入），逐次填数后只更新行/列/宫 bitset；返回结构/顺序/`skipped`/标签/合并节点语义不变。auto1 effect 增 `autoSinglePlanRef` 缓存（同一 editor 稳定引用不重复 plan；toggle-on 时 handler 已 plan → effect 跳过）。Node oracle（P0 前实现作 oracle）：33/33 真实题、27/27 幂等、3000 classic + 1000 chaos fuzz 0 mismatch。数字见 `docs/perf-baseline.md`。
- **P1.3 渲染拆分（#5）**：不拆 React 组件/DOM（`<svg data-sb-svg>` 内元素顺序/层级/属性 100% 不变；`rebuild-probe` 50/50 归一化 DOM 快照逐属性一致）。`renderBoardSvg(model, {cache})` 按 section 用 `cacheGet(key, deps, build)` 缓存 React 元素数组：依赖不变返回**同一 element 对象引用**，React 依据 `memoizedProps === pendingProps` 跳过整个静态子树；未传 cache（Node 测试/纯调用）时输出与旧实现一致。缓存层：静态底格/宫线/外框/候选底盒/链（layer+groupOverlay+sourceRing）/候选 glyph+假遮罩+hit（按 cell 缓存，保持 glyph→hit 交错 DOM 顺序）/落子/ALS/环/矛盾红格/clue/选区。`BoardCard` 的派生量（`visibleTwoNets`、`twoNetCount`、`candColorCounts`、`visibleLinks`、`effectiveSelection`、`twoResolved`、`historyBlocks/canUndo/futureCount`、`editorAnnotationsSig`、toolbar props、`alsBuildToolbar`、`historyExpanded` 等）全部 `useMemo`；新增 memo 子组件 `EditorToolbarView`（稳定 actions 包装 + shallow memo）、`MetaRowView`、`AlsLegendView`、`HistoryBarView`（`version` 触发）；pinned 浮层复用同一 `cache`；候选 hit 调度经 `candTapRef` 稳定。证据：`rebuild-probe` 的 element-factory 调用（`React.createElement` 总数，中位）选中空格 522→**69**、点已填格+高亮 568.5→**263**、切换高亮 508→**258**、切工具（候选色）665→**67**、链→高亮 557→**68**、链分组开关 605→**57**、候选色笔刷 608→**51**、Ctrl 多选 571→**71**；静态层 mutation 保持 0（选中 2 条 / 高亮 90 / 切命中层 ±110，均与基线一致）；`tick` 选择 2.2→0.5ms、高亮 4.1→0.9ms、切工具 1.9→0.5 / 2.0→1.8 / 1.6→0.9ms（perf，含 draft 的 `tick` 18 步 6.1–6.6→0.6–4.9ms、500 步 10.5–17.8→1.0–5.7ms）。
- **P1.2 草稿与同步（#4）**：
  - **草稿 v3 delta-chain**：主 key 仍 `sudoku-board:edit:v1:<scope>:<session>:<base>`；`{v:3, base, editor, savedAt, history:{current, entries:[{label,kind,of?,state}|{label,kind,of?,delta}]}}`——首条全量 state，其后每步只存与上一步的字段级 diff（对象按 key set/del、数组按前后缀 `{a,d,ins}`、标量/换型 `{raw}`）；`draftDeltaCache` WeakMap 按 `{prevEntry, prevState, state}` 身份复用 delta。18/24/500 步 = **8.5 / 10.0 / 131.1 KB**（v2 39.1 / 51.4 / 1030.3 KB）；stringify 0.1 / 0.1 / 0.4–0.5 ms；setItem 0.1 ms；全部 500 步解码往返一致。v2 全量 history + `ui` 仍兼容读取；v1 拒绝；损坏 delta 只丢时间轴、当前 editor 仍恢复。
  - **选区小 key**：`sudoku-board:edit-ui:v1:<scope>:<session>:<base>` 存 `{v:1, base, selection, multi, savedAt}`（仅 `multi || selection.length>1` 时写，<1KB；普通单选不落盘）。主草稿不含 `ui`、严格只依赖 editor/history；纯选区点击 0 次主草稿写、0 次整盘 POST：普通单选只 `removeItem`（不落盘），2+ 格或多选 on 仅写一次 <1KB UI key（聊天卡 650ms 窗口 `otherWrites=1` 即该次 remove/set，`fullDraftWrites=0`）。刷新恢复 editor/候选/时间轴 + 选区 + 多选 + 工具条。
  - **防抖/flush/降级/清理**：主草稿 360ms 防抖（选区/高亮/模式/反馈不触发/不重置），`pagehide`/`beforeunload`/`visibilitychange(hidden)`/卸载 flush；干净状态立即清主 key（保留 UI key）；配额失败先降级为“最近 80 步窗口”，再降级为 editor-only，仍失败静默 `{ok:false}`；加载时 `pruneDraftStorage` 清理旧 base/scope key（保留当前 + 最近 4 个其它 key）。`重做` 语义保持（snapshot-base 清到题目最初时保留干净草稿）。
  - **侧栏/live 同步门控**：`sidebarPaneVisible(el)` = 页面可见（`document.hidden/visibilityState`）+ 面板有真实几何/样式/祖先可见；`boardLiveVisible(root)` 供聊天卡（只判页面可见）。轮询 1.2s 仅在可见时 tick（隐藏 0 GET）；`visibilitychange`/`sidebar-open-changed` 恢复可见立即对齐一次（300ms 去重），`updatedAt` 变化才 adopt，self-sync guard 不变。可见空闲 8s：GET 7（≤9，跟随延迟 ≤2s）、POST 0、心跳写 0；隐藏 8s：GET 0 / POST 0 / 心跳 0；心跳标记 TTL 15s、心跳间隔 10s（状态未变不写/不发；状态变化才写 marker + 广播）。`/sidebar` 与 `/live` 推送：编辑防抖 200ms（聊天卡 260ms）、10s 心跳、隐藏/后台暂停、签名 = `stateId|annotationsSignature|history.current` 相同则跳过（失败清签名以便重试）；选区/多选不入签名、不入依赖，下一编辑从 refs 带上最新选区合并推送。`/sidebar` 侧栏纯选区 0 POST；编辑 1 次 POST（~2.5KB）+ 1 次主草稿写。Host `saveSidebarState` 对内容完全相同的重复 POST 跳过两次文件写；cleanup 仍 60s 节流并延后到响应之后（`setTimeout`）；`maybeCleanup` 语义未变。
  - **UI 检查**：`--classic` 新增 2 项（见上）→ 当时 **81/81 + 31 截图**（P2 检查加入后为 82/82，见下节）；默认 **6/60/6 + 3/3 pin + 3/3 sidebar**；harness `__renderCard`/`__renderSidebar` 在非 keepStorage 渲染时先卸载旧卡再清 localStorage（避免旧卡卸载 flush 的草稿残留到“干净”场景）；新增 `window.__setSidebarHidden(bool)` 统一模拟 `document.hidden` + 面板 `display:none` + `visibilitychange`。Node：`test/classic.test.mjs` 新增草稿 v3 单测块（v3 roundtrip/undo 栈、500 步 ≤300KB、fill-heavy、v2 兼容、损坏链、UI key 分离、配额 3 级降级、prune、load-time prune）。

## P2/P3 性能基准与预算（多卡/长会话 + Host 同步，`ui-check/perf.mjs`）

> P2 = 多卡/长会话（浏览器侧、**纯结构计数**）；P3 = Host 同步（Node 侧、字节/状态码/文件重写/清理/原子写）。
> 方法、基线/最终对比与逐条理由见 [`docs/perf-p2-p3.md`](../../../../docs/perf-p2-p3.md)；P0/P1 的 77 条见上一节与
> [`docs/perf-baseline.md`](../../../../docs/perf-baseline.md)（**P0/P1 预算与基线数字不变**）。
> 本节新增 **37 条预算**：P2 **24** 条 + P3 **13** 条 → 总预算 **114 条**（77 + 37）。
>
> **最终结果（2026-12-24 04:44/04:48 冻结；client `d4d7cadb…`，index `0c77a2bf…`）**：
> `node ui-check/perf.mjs --json --out /tmp/sb-work/perf-p23-final.json` → **exit 0、`violations: []`、`errors: []`、114/114 全过**
> （既有 77 + P2 24 + P3 13）；人读复跑 `node ui-check/perf.mjs --out …` 同样 exit 0、`ALL BUDGETS MET ✓`。
> P2 最终：theme/pin/style 节点 1/1/1、theme observer 1（2 次 observe）、interval 1、window 监听 8 / document 2、
> idle 0·0、focused 20·20（`addedOnFocus 2`）、pin non-latest 0、unmount 残留 0/0/0；
> P3 最终：full 1,619B、条件 GET 304/0B、错 validator 200/1,619B、`?since` 67B 无 card、旧 validator/since 回 1,625B 新卡、
> fresh-instance 相同 POST 重写 0、cleanup POST 后 51/151（deferred）→ flush 后 40/118、tmp 残留 0 / 坏 JSON 0。
> 逐项基线与最终数字见 [`docs/perf-p2-p3.md`](../../../../docs/perf-p2-p3.md) 的 P2/P3 预算表与「合入后对比」。

### 运行

```bash
# 在插件目录（dsh/plugins/sudoku-board）下：
node ui-check/perf.mjs --only p2,p3 --json --out /tmp/perf-p23.json   # 只跑 P2/P3（约 5s；P3 不启动 Chrome）
node ui-check/perf.mjs                                                # 全量（既有 6 节 + P2 + P3；约 100s）
npm run perf                                                          # 同全量

# P2/P3 基线（冻结快照 /tmp/sb-work/p23-baseline-plugin，不提交）：
node ui-check/perf.mjs --plugin /tmp/sb-work/p23-baseline-plugin --only p2,p3 \
  --json --out /tmp/sb-work/perf-p23-baseline.json --no-enforce       # exit 0；默认 enforce → exit 1
```

- `--plugin <dir>`：同时指定 P2 的 `client.js` 与 P3 的 Host 目录（`index.js` + `lib/` + `seed/` + `client.js`）；
  默认本插件（`..`）。`--host-dir <dir>` 只改 Host 侧；显式 `--client` 仍可单独覆盖（`--plugin` 不覆盖显式 `--client`）。
- `--only` 合法节名：`auto1,scale,interactions,rebuild,draft,sidebar,p2,p3`；`--only p3` 不启动 Chrome。
- 基线快照：client sha256 `96b6f08c…`（= P1 完成后的 main `cd32eac`），index sha256 `2db654f8…`。
  基线结果（`--only p2,p3`）：**37 checked，25 violated**（P2 20 + P3 5），`errors: []`；默认 enforce exit 1。
  全量基线 `--plugin … --json --out … --no-enforce`：114 checked；P2/P3 仍 25 violated（该次并行构建时既有 18 步 `tick` 偶发 6.4ms → 4 条噪声，安静机器上既有 77 条全过）。

### P2：多卡 / 长会话（8 张聊天卡；无绝对毫秒预算）

- **夹具**：`__perfRenderCards(card, 760, {cards: 8, sessionId: 'sess-p2'})`（`perf.mjs` 在生成的 harness entry 末尾追加的辅助函数，
  不改 `harness-entry.js`）：同一 transcript 渲染 8 张 `BoardFence`（mid-game Mefr 卡），每张卡都带 `sessionId`，所以
  草稿 / live-sync / 心跳 / pin 等 effect 与真实聊天卡一致；`settle` + 380ms 等 passive effects 完成。
- **插桩**（`P2_INSTALL`；仅在 p2 节开头安装，p2 排在 `sidebar` 之后，不给 P0/P1 的计时样本加包装开销）：
  - `EventTarget.prototype.addEventListener/removeEventListener`：只包裹 window/document 监听器（React 根代理在 `#root`，不计）；
    记录 target / type / capture 与 active/removed；wrapper 在 `counting` 开关下累加调用次数（`target|type`）。
  - `MutationObserver`：created / active（`disconnect()` 递减）/ observe 调用与目标（body/html/other）。
  - `setInterval/clearInterval`：active 数 + delay（10000ms = live heartbeat）。
  - 样式节点：`style[data-sb-theme-css]`、`style[data-sb-pin-style]`。
- **探针**（全部确定性计数）：
  1. **idle**（8 卡均无焦点/选择/toolbar）：采样式/observer/interval/listener；派发 20 次 `keydown`（window）+ 20 次
     `pointerdown`+`pointerup`（`document.body`，卡外）。
  2. **focused**：在**非最新**卡 #1 的 figure 上派发 `pointerdown`+`pointerup` 激活（`onRootPointerDown` → focused +
     `focusRoot()`；headless 下裸 `.focus()` 不触发 React onFocus），等 260ms 让 keydown/doc-pointerdown 监听挂上；
     20 次 `keydown` 派发到 focused 元素（冒泡到 window）+ 20 次卡内 `r1c1` 的 `pointerdown`+`pointerup`；核对焦点仍在卡 #1。
  3. **unmount**：`root.render(null)` + settle，统计未移除 listener / 未清 interval / 未断 observer（清理守卫）。
  4. **7 卡差分**：再渲染 7 卡采 listeners；`8 卡 − 7 卡 = 每张非最新卡贡献`，`非最新合计 = 7 × perCard`。用于判定
     "pin 相关监听只在最新卡/共享控制器"（无需运行时归因）。
- **pin 相关 window 监听**：`scroll / resize / orientationchange / wheel / pointerdown / pointermove / pointerup / pointercancel /
  cardsChanged / sidebarOpenChanged`（`sudoku-board:` 前缀规范化）；`keydown / pagehide / beforeunload` 与 document 的
  `visibilitychange / pointerdown` 单独报告、不计入 pin 合计。**pointerdown 探针成对派发 pointerup**（否则卡内 press 跟踪会
  留下 3 个 window 监听 = 探针伪影；成对后基线 unmount 残留 0）。
- **预算（24 条）**：
  - `p2.styles.styleNodes ≤1`、`themeStyleNodes ≤1`、`pinStyleNodes ≤1`；`p2.observers.themeObservers ≤1`；
    `p2.intervals.active ≤1`、`liveHeartbeat ≤1`。
  - window 监听 ≤：`scroll / resize / orientationchange / wheel / pointerdown / pointermove / pointerup / pointercancel /
    sidebarOpenChanged` 各 `1`；`cardsChanged ≤2`（最新卡 pin scheduler + live-sync；共享 dispatcher 更少也过）。
  - `p2.idle.keydown.total = 0`、`p2.idle.pointerdown.total = 0`：8 卡空闲时 20 次事件不得调用任何 keydown/pointerdown
    window/document 监听（基线 160 / 320）。
  - `p2.focused.keydown.total ≤ 20`、`p2.focused.pointerdown.total ≤ 20`：仅 focused 卡的一份 handler ×20
    （基线 160 / 320；同时挂 document+window 两套会到 40，按一套设计）。P2 后典型为 keydown 20（window）+
    pointerdown 20（document），`addedOnFocus = 2`。
  - `p2.pin.nonLatestListeners = 0`（8-vs-7 差分；基线 77 = 7×11）；`p2.unmount.leftoverListeners/Intervals/Observers = 0`
    （8 卡卸载；7 卡 `unmount7` 另报告）。
- 基线结构（96b6f08c）：theme style 8 / pin 0；theme observer 8（16 次 observe）；interval 8（均 10s）；
  window 监听 112 + document 24 = 136；idle 160/320；focused 160/320；pin non-latest 77；unmount 残留 0/0/0。
- 注意：`p2.listeners.*` 始终输出全部受追踪类型（0 也输出），否则某类型为 0 时预算会被静默跳过；
  基线 `window.keydown = 8`、`window.touchstart = 0`、document `visibilitychange = 16`（draft flush 8 + live-sync 8）。
- **注意**：`p2.*` 只有结构计数，**没有 ms 预算**；8 卡夹具内容只影响渲染量，不影响计数口径。

### P3：Host 同步（Node 侧；临时 `SUDOKU_BOARD_STATE_DIR`，不触碰 `~/.dsh/state`）

- `--host-dir`/`--plugin` 指向的 `index.js` 用带查询串的动态 `import` 载入全新实例；fake `ctx` 同 `test/host.test.mjs`；
  fake req/res 捕获 status/headers/body 字节；快照 POST body 用宿主目录自己的 `client.js`（vm `__test`）+ `seed/Mefr.json` 构造；
  current-card 用 `seed/current-board.json`（+ 改 `subtitle` 的第二张卡）。
- **预算（13 条）**：
  - **current-card**：`fullBytes ≤2048`（基线 1,619B；非回归）；`notModifiedFailures = 0`（条件 GET → 304 + 0 字节；
    带 `If-None-Match: <ETag>`（有则）+ `If-Modified-Since: <Last-Modified>`，无 Last-Modified 用 `updatedAt` 的 HTTP 日期）；
    `sinceBytes ≤256` + `sinceTinyFailures = 0`（`GET /current-card?since=<当前 updatedAt>` → 200、≤256B、不含 `card`）；
    `mismatchFailures = 0`（错 validator → full 200）；`staleCondFailures = 0`、`staleSinceFailures = 0`（POST 新卡后用旧
    validator / 旧 `since` → full 200 新卡，新 `updatedAt`）。基线条目：无 ETag/Last-Modified → 200/1,619B；`?since` 被忽略 → 200/1,619B。
  - **sidebar 相同 POST ×2**：`sameProcessRewrites = 0`（P1.2 内存去重，基线已 0；非回归）与
    `freshInstanceRewrites = 0`（**全新模块实例**共享 state dir：基线重写 `sidebar.json` + `sidebar-sess-p3.json` 2 个文件；
    P3 需按磁盘内容/哈希跳过写，忽略记录里的 `at`）。按 inode + mtimeMs 变化计数；`sameProcessUnchanged` 仅记录（路由未回显 `unchanged`）。
  - **cleanup**：`prunedOnRequest = 0`（seed 50 snapshots + 150 history → POST 真实 snapshot → **响应后立刻**仍超限；
    基线同步 prune 到 40/118 即违规）与 `flushFailures = 0`（`flushScheduledCleanup()` 后 ≤40/≤120）。
    延迟必须用 timer/setImmediate（`queueMicrotask` 会在我们的微任务读取前执行）。
  - **atomic**：`tmpLeftovers = 0`（扫 state dir：文件名含 `.tmp`、basename `tmp-`/`tmp.`、`.part/.partial/.swp`）；
    `invalidJsonFiles = 0`（所有 `.json` 与 `.jsonl` 行可解析）。
- `hostRuntimeStats()` / `resetHostRuntimeStats()` / `flushScheduledCleanup()` 全部 `typeof` 守卫（基线无这些导出也能跑）；
  存在时 `resetHostRuntimeStats()` 后把 `p3.runtimeStats.{main,fresh}` 的数值字段并入报告（**不设预算**，佐证用；
  可用性记于 `p3.host.exports` / `p3.cleanup.flushExportPresent`）。
- 基线（index 2db654f8）：full 1,619B；conditional 200/1,619；mismatch 200/1,619；`?since` 200/1,619；
  same-process rewrites 0、fresh-instance rewrites 2；cleanup 50/150 → 40/118（prunedOnRequest 1）；atomic 0/0；runtimeStats 无。

### 报告新增字段

- `report.host = { dir, indexSha256, indexBytes, clientSha256 }`；`report.env.hostDir`；`report.tool` 更新为 `(P0-P3)`。
- `metrics.p2 = { cards, styles, observers, intervals, listeners, listeners7, idle, focused, pin, unmount, unmount7 }`；
  `metrics.p3 = { host, hostClient, currentCard, sidebarSync, cleanup, atomic, runtimeStats }`。
- `baseline` 扁平表：P2/P3 的全部预算指标 + 以上明细里的数值叶子（如 `p2.listeners.window.*`、`p3.currentCard.*`、`p3.atomic.*`）。
- 预算与 `--no-enforce` / 退出码语义不变（P2/P3 超预算同样只在 enforce 下 exit 1；`errors` 仍为硬失败）。
- 全量验收建议在安静机器上跑（既有 18 步 `tick`/`netTick` ≤6ms 对并行构建/测试负载敏感；P2/P3 的 37 条完全确定，不受影响）。

## P2 + P3 落地（2026-12-24 凌晨，issue #7/#8）

P2（多卡/长会话结构开销）与 P3（client 模块化 + Host 同步/清理）在 P0–P1 之上完成；最终计数 **classic 82/82 + 31 截图**、默认 **6/60/6 + 3/3 pin + 3/3 sidebar**、`npm test` **12 文件**（新增 `test/build.test.mjs`、`test/host-sync.test.mjs`）、self-test 18/18、lint 0/0、`perf` **114 条预算全过**（77 P0/P1 + 24 P2 + 13 P3；基线 `p23-baseline-plugin` 为 P1 合入态：P0/P1 77 全过，新增 37 条中 25 条超）。

### P2（issue #7）— BoardCard 监听/主题/状态边界
- **主题单例**：`themeStore` 模块级共享（1 个 `MutationObserver`（body+html）+ 1 个 `matchMedia` listener；无订阅时断开；多卡/侧栏共享订阅，dark 切换实时同步）；`THEME_CSS + PIN_BUTTON_CSS` 由 `ensureGlobalStyles()` 在模块加载时注入**一个** `<style id="sudoku-board-theme-css" data-sb-theme-css="" data-sb-pin-style="">` 到 `<head>`，不再每卡渲染 `<style>` 或置顶 portal 内 `<style>`。
- **pin 仅最新卡**：`useIsLatestCard(rootRef, enabled)` 共享 registry（1 对 `cards-changed`/`sidebar-open-changed` 监听；最新卡变更时 registry 广播 `cards-changed`）；只有最新卡挂 `scroll`/`resize`/`orientationchange`、rAF 调度与置顶时的 `wheel`/触摸 pinch（`pointerdown/move/up/cancel` 仅在 `pin` 存在时挂）；不再是最新卡时清除 pinned/minimized/pinEditing 状态。
- **keydown / pointerdown 按需**：`keyActive = showToolbar || pinEditing || linkFrom/linkGrouped/groupDraft || ALS builder` 时挂 `window keydown`；`docPointerActive = focused || hovered || selection || multi || pinEditing || resetArmed || pin || alsBuild` 时挂 `document pointerdown`；空闲卡 0 监听。
- **单一 live 推送管道**：`useLivePush({enabled, sink:'live'|'sidebar', ...})` 统一 `/live`（仅最新卡，隐藏/侧栏编辑时停）与 `/sidebar`（仅面板可见）——200/260ms 防抖 + 10s 心跳 + 签名跳过 + 失败重试 + 可见性/信号门控；非最新卡无 `/live` interval。`/sidebar` 侧栏仍走同一 hook。
- **草稿 flush 注册表**：`registerDraftFlush` 共享 1 个 `pagehide`/`beforeunload`/`visibilitychange` 组合（基线每卡 3 个）。
- **派生/组件边界**：`HistoryBarView` 复用 `BoardCard` 的 `historyDerived.blocks/futureCount`（不再重复 `historyBlocks`）；根部 focus/hover 回调稳定化；draft/live 同步逻辑抽入 `src/80-draft.js`/`src/82-sync.js`，`BoardCard`（`src/87-board-card.js`）不再内嵌同步 effect 细节。
- **perf p2（8 卡）after**：`style 1`（head，theme+pin 同节点；基线 8）、`themeObservers 1`（基线 8）、`intervals 1`（基线 8）、window listeners `scroll/resize/orientationchange/wheel/pointerdown 1/1/1/0/0`（基线 8 each）、`cardsChanged 2`（基线 16）、`sidebarOpenChanged 1`（基线 8）、`keydown 0`（基线 8）、`pagehide/beforeunload 1/1`（基线 8/8）、document `pointerdown 0`（基线 8）、`visibilitychange 2`（基线 16）；空闲 20 keydown + 20 pointerdown → **0 + 0** 调用（基线 160 + 320）；聚焦非最新卡 → 10 keydown + 10 pointerdown 仅 10 + 10 调用；`pin.nonLatestListeners 0`；卸载后 listeners/intervals/observers 0；4 卡主题切换由单 observer 完成。实现细节/完整表见 `docs/perf-p2-p3.md`。
- **P2 UI 检查**：新增 `classic P2 多卡监听/主题单例/键盘与置顶门控`（4 卡，见上 `--classic` 行）；harness 新增 `window.__unmountBoard()`。
- **静息截图确定性**：`classicShot` 截图前把真实鼠标移出卡片（`Input.dispatchMouseEvent mouseMoved (1,1)` + 140ms）。长流程里 classic 链检查用真实 CDP 鼠标点击过候选格（鼠标停在原视口坐标）；后续新卡挂载在该点下方时，Chrome 会时序相关地派发 `mouseenter` → `hovered` → 工具栏展开，`classic-mefr-als-notation-760.png` 静息截图会偶发带工具栏（**基线 client 用同一脚本复跑同样出现**，非 P2/P3 回归）。归位后用同一 helper 复拍基线（`p23-before-shots-det`：基线 client `96b6f08c` 的 31 classic + 16 default 重拍，+ 4 张非 classic harness 辅助截图沿用旧集）= 51 张，与最终 `artifacts/ui-card` 逐字节一致 **51/51**；旧集→确定性基线仅 `classic-mefr-als-dark-760.png`、`classic-mefr-nocand-760.png` 两张变化（去掉偶发 hover 工具栏，`artifacts/ui-card/` 同步更新）。静息截图不再依赖真实鼠标 hover。

### P3（issue #8）— `src/` 模块化 + Host 同步/清理
- **client.js 模块化**：`src/` 16 个按依赖排序的 fragment（共享同一 module-factory closure，零运行时依赖；保持 DSH 单文件 `client.js` 契约）：`00-preamble`（loader/require）→ `10-theme`（调色/颜色数学/主题 store/全局样式/CSS）→ `20-parse`（spec 解析）→ `30-annotations`（links/candColors/ALS/assumptions/twoNets/biLocal）→ `40-auto-single` → `45-history` → `50-links`（关系/加链）→ `60-editor-model`（fingerprint/parseSpec/editor action/editorToModel/snapshot）→ `70-render-board`（SVG 渲染/分层缓存/几何）→ `75-render-ui`（legend/meta/toolbar）→ `80-draft`（v3 草稿/UI key/快照 POST）→ `82-sync`（latest-card registry / `useLivePush` / 草稿 flush registry）→ `85-card-parts`（pin 渲染/BoardFence/memo 视图）→ `87-board-card` → `90-sidebar` → `95-apply`（vibe quote/tag/apply）→ `99-exports`（`__test` + loader close）。**`scripts/build-client.mjs`**（零依赖）：`npm run build:client` 生成 `client.js`；`--check` 校验产物最新（首行 `// GENERATED FILE` banner + 每模块 `/* ===== src/… ===== */` banner）；`test/build.test.mjs` 校验 `--check`、确定性、模块顺序/逐字嵌入、无 ESM import/export、`node --check`、package 脚本。DSH client 入口只加载单文件 → 保留单 bundle（`dsh.client`/`exports["./client"]`）。行为/DOM/截图零变化（51 张截图逐字节一致；rebuild/sync probe 回归一致）。
- **Host 写入层**：`writeStateText/writeStateJson/writeStateFiles` —— 同目录 `${file}.tmp-${pid}-${seq}` + `renameSync` 原子写（失败清理 tmp）；**内容去重**（读目标文件逐字节比较，相同则跳过——跨重启/新模块实例也生效）；同请求多文件批量写（`writeCurrentStateMirror`、snapshot+latest、backtrack 等）；`saveSidebarState`/`saveLiveState` 共用 `persistLiveState(kind, session, state, now)` 单通道（per-session + global 镜像，逐文件按 session/state 去重，fresh-instance 相同 POST 0 写）。
- **条件 GET**：`sendConditionalJson` —— `ETag: "<16-hex sha1>"` + `Last-Modified`；`If-None-Match` 命中（含列表/`*`）→ **304 空 body**；`If-Modified-Since` 未更新 → 304；`?since=<version>` 命中 → **200 tiny `{ok:true,unchanged:true,updatedAt}`**（≤100B，无 card/state）；不命中/旧校验 → 200 原字段 + 新 ETag。`GET /current-card`（原字段 `ok/card/source/updatedAt`）、`GET /live`（原字段 `ok/source/sessionId/at/ageMs/state`）、**新增只读 `GET /sidebar?sessionId=`**（`ok/source:'sidebar'/sessionId/at/ageMs/state`，per-session → global fallback，404 当无任何 sidebar 状态）。客户端侧栏 1.2s 轮询带 `If-None-Match`，304/`unchanged` 不解析不 adopt；`updatedAt` 变化照常 adopt、self-sync guard 不变。
- **cleanup 空闲化**：`scheduleCleanup` 合并 tag/apply/backtrack/sidebar/live/reference 写入触发的清理为**一个 unref 的 idle timer**（`HOST_IDLE_CLEANUP_MS = 1500`，不在请求路径同步执行；force/keepStateIds/session 合并；保留 60s 非 force 节流）；`flushScheduledCleanup()` 立即执行（`cleanup` tool action 非 dryRun 会先 flush；插件加载仍立即执行；`scripts/cleanup.mjs` 不变）；`hostRuntimeStats()/resetHostRuntimeStats()` 暴露 `{writes, skippedWrites, atomicWrites, conditionalHits, unchangedHits, conditionalMisses, cleanupRuns, cleanupScheduled, cleanupFlushed, cleanupSkipped}`。
- **perf p3 after**：current-card 完整 200 1,619B；`If-None-Match` → **304 / 0B**；`?since` → **67B**（≤256）；旧校验/旧 since → 200 新卡 1,625B；fresh-instance 相同 `/sidebar` POST → **0 重写**（基线 2）；cleanup：POST 后仍 51 快照/151 历史（未在请求路径清理），`flushScheduledCleanup()` 后 40/118；原子写 0 tmp 残留、0 非法 JSON。完整表见 `docs/perf-p2-p3.md`。
- **Host 单测**：`test/host-sync.test.mjs`（ETag/304/tiny/旧校验、POST /current-card 字段、相同 POST 跳过（同进程 + fresh 子进程 0 写）、原子写无残留、JSON 全可解析、idle cleanup 延迟/合并/flush/动作 flush/节流、`GET /sidebar` 与 `/live` 条件 GET/回退）。


## 2026-12-27 晚（续）：`重做` = 时间轴末尾「重启」节点 + 手机胖手指触摸修复（ui-check 更新）

- **`重做` 单次点击 + `重启` 节点**：`classic 重做`（空底座）、`classic 重做 = 题目最初（快照底卡）`、`classic ALS tool tab (760)`、`classic 自动1` 四处 reset 流程由「两次点击 arm → 二击」改为**单次点击**：断言盘面回题目最初 + 时间轴末尾 `重启` 块（`data-sb-history-kind="restart"`、current、暗红实线；旧步骤保留、草稿保留时间轴；快照底卡为 `开始→重启`，刷新后仍在；之后填 `开始→重启→填`，Z 记 `撤销：填 …` 回到 `重启`）；反馈断言 `/已重做/` + `/重启/`；不再有 `再点一次重做` armed 文案。
- **真实触摸 / 胖手指**（`phase0 触控/笔手势` 重写为当前触屏模型）：
  - 按住已填格 250/490/550/640ms：不选中、不多选、不高亮（无 500ms 长按/一次性涂抹）；松手 = 慢轻点 → 选中 + 高亮 2。
  - 手指拖动（多选 OFF）：不再画一次性路径，滚动/放弃（不选中）；笔拖逐格加选 2 格（不切高亮）；笔点已填格切高亮；+9px 漂移仍算轻点。
  - **胖手指 80×80 接触（旧 56px palm 阈值会忽略）**：点给定 r4c4 → 选中 + 高亮 2；**真手掌 170×170** 仍忽略；双指按住不选中/不多选。
  - 多选 ON 拖动 r3c1→r3c2→r3c4：3 格（跳过 r3c3），多选保持 ON；笔拖 2 格选区填 9：高亮 0→9 且选区保留；Ctrl 纯选择跨 H+4 保留；Shift 点击矩形保留；填数页只选给定格时数字键回退高亮。
- **历史漂移断言**：弱链颜色 `#c7771b` → `#a85a0f`（annotation P0 5.08:1）；暗色双值白框/边框等已由 `classic.test` 更新。
- **顺带修真 bug**：`renderEditorToolbar` 聊天卡/置顶浮层（非 sidebar）布局 `highlightCue` 行引用未声明的 `hint` → 填数/候选选已填格+高亮激活时卡片 `ReferenceError` 卸载（`figure` 消失）；`hint` 提到两布局共用后恢复（此前 `--classic` 在 `autoHlCleared` 处直接 setup 崩）。
- **运行**：`node ui-check/run.mjs --classic` → **83/83 classic checks, 31 screenshots**（约 4–5 分钟）；`--classic` 之外的模式与 perf 未在本轮重跑。


## 2026-12-27 晚（续三）：高亮重复点同数字已填/预置格（锚点规则）

- 行为变化：点已填格 = 高亮按钮 toggle，但**同数字仅「再点同一锚点格」取消**；点同数字的**另一格**保持高亮并把锚点移到新格；不同数字切换；点空 sticky；填数锚点=所填格；数字/XY/清除/重做/字符工具空白清锚点；多选 ON / Ctrl·Shift 不变；ALS 构建器已填格同规则（不加组、不改选区）。
- `ui-check --classic` 既有用例未改（本套件没有「点另一同数字格应取消」的旧断言；点击已填格用例均为同格 toggle 或异数字切换）：**83/83 classic checks, 31 screenshots**（约 4 分钟）→ `artifacts/tool-loop/uicheck-classic-2026-12-27b.log`。
- 新规则的主要闭环由工具闭环第 21 条 `hlclick`（65 checks：真实鼠标 × 8 工具 + 填数锚点 + Pad/手机真触摸）覆盖；`hlsw`（112）同格取消/异数字切换/多选/空白取消全部继续通过。


## 2026-12-27 晚（续四）：选中格不再画同宫/同行/同列 peer 灰底

- 行为变化：选中格不再渲染 `[data-sb-peer]`（`theme.peerFill` 删除）；选中 rect、合并外轮廓、同数字高亮/XY/着色/候选色/链/双色/ALS/矛盾红保留。
- `ui-check --classic`：`phase0` 的 `lpFilledAfter`（选中 r4c4+高亮 2）/ `driftTap` / `penDown` 断言加 `peers === 0`；其余用例未改（本套件没有断言 peer 数量 > 0 的用例）；**83/83 classic checks, 31 screenshots** → `artifacts/tool-loop/uicheck-classic-2026-12-27c.log`。
- 新规则闭环：`test/run.mjs` peer 段（classic/chaos/相邻/不连续/带高亮全部 `[data-sb-peer]=0`，保留 outline/选区/同数字高亮断言）+ 工具闭环第 22 条 `peer`（6 checks：桌面鼠标 + 手机真触摸）。


## 2026-12-27 晚（续五）：首页 GitHub 图标 + 测试开发页 /test/

- 首页顶栏新增 GitHub octocat 图标（`[data-web-github-link]`）：`ui-check --classic` 重跑 **83/83 classic checks, 31 screenshots**，顶栏布局/棋盘/工具条无回归 → `artifacts/tool-loop/uicheck-classic-2026-12-27d.log`。
- 新增页面 `/test/`（测试开发页）不在 ui-check 范围：由工具闭环第 23 条 `testdev`（18 checks，真实鼠标+手机触摸）与 `web/test/test-chain.test.mjs` 覆盖；`ui-check` 的 `phase0` 仍断言 `peers===0`。


## 2026-12-27 晚（续六）：选中统一蓝 + 多选点已填格直接选中 + 双色点空保持高亮

- `stickyProbe`（高亮保持）：多选 ON 点已填 r1c1=5 → 高亮 4→5、旧框取消、**r1c1 直接选中**（`selectedCells=['r1c1']`、`selFills=['rgba(11,79,189,.24)']`、多选 ON）；再点空 r2c1 → `['r1c1','r2c1']` 两格都 `.24`。
- `classic Ctrl 多选纯选择 + 高亮切换规则`：`clickedFilled.cells=['r1c1']`（旧框取消、r1c1 选中）；`multi2.cells=['r1c1','r2c1','r2c3']`；H+4 仍取消多选旧框、多选 ON 保持。
- 结果：**83/83 classic checks, 31 screenshots** → `artifacts/tool-loop/uicheck-classic-2026-12-27f.log`；`hlsw` 114 / `hlclick` 65 / `two` 10 / `peer` 6。


## 2026-12-27 晚（续七/续八/续九）：update 加载反馈 & 高亮背景

- 续七（`web/src/app.js` update toast 加载态/启动页/确认条）不改变 `ui-check` 断言；`ui-check --classic` **83/83**（`artifacts/tool-loop/uicheck-classic-2026-12-27g.log`）。
- 续八曾把候选格浅灰高亮底色去掉（候选格不再有 `[data-sb-highlight="candidate"]` 节点）；**续九修正**：候选格/双值格的浅灰高亮背景恢复（`hlTintList` 收值格 + 候选含高亮数字的格；选中格不叠浅灰，选中时候选小方片不加 shade → 整格一种蓝）。`ui-check` 高亮断言恢复为「r2c1 候选格有 `[data-sb-highlight="candidate"]` 浅灰底 + 候选数字 accent」，并重跑 **83/83**（`artifacts/tool-loop/uicheck-classic-2026-12-27h.log`）。
