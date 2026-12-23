# sudoku-board ui-check (real-browser detector)

Renders the **real** `BoardFence` from `../client.js` with real React 19 + ReactDOM
in headless Chrome, then checks the rendered DOM/SVG independently of the
renderer's own geometry. The Node-only `test/run.mjs` fakes React; this tool is
the visual/DOM verification the plugin README points at.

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
| `--classic` | Run classic-Sudoku checks on `seed/Mefr.json` instead of specs: 23 locked givens, 4 heavy 3×3 box lines, no clue glyphs/compact viewBox, 6-tab toolbar (`Q/W/E/H/L/K`; `R` ignored), given locking, candidate/fill, user-fill accent style, shared highlighter state (digits + XY; 11 options; sticky: empty / multi-select clicks keep it; filled-cell / fill / 0 switch it; Escape keeps it), candidate colouring as **background-colour boxes** (9 swatches + 双值 + 双色 + 清除 = 12 options; A/B colour chips live in the info row; blue/red/orange/green/purple boxes + dark ink; 双值 = white boxes for uncoloured bi-local candidates only, skipping candidates with other colours, independent from 高亮; 强关系双色 = start-cell-scoped BFS blue/orange (or chosen A/B pair) boxes over bivalue + conjugate strong relations, independent from 高亮; all persisted in candColors / saved by record snapshots / stateId unchanged), sidebar padding reduced (pane 5/4/7, figure 7/5/7, radius 12; classic 420 board 394×390.8, 760 board 734×476.8), focus-loss persistence (Safari-style `blur(null)` on 多选 + outside clicks; `H+4` / auto-highlight 5 / XY survive; plain single empty selection still clears), auto-clean on fill, record snapshot with `variant`/`givens`, reset, sidebar 760/420 (fixed 4 rows, live sync, record), dark sidebar 420 (outer edge/card/board follow DSH dark tokens, no white frame), pinned 420, 8 vibe auto-ref checks, **ALS XY-Wing notation** (4 checks / 5 screenshots: 16 A/B/C group cells + watermarks, 4 RC gold rings + solid X/Y badges, 10 red Z rings, target `r4c3` frame + ghost ×7 ×8 with strike, legend chips + contradiction line, independent geometry <1.5px, layer order, 420 wrap/no overflow, dark palette, sidebar 760/420 fit), and **ALS tool tab** (2 checks / 4 screenshots: `ALS` tab appears only on boards with `als` notation, parallel to 填数/双色, shortcut `A`; key badges top-right `Q/W/E/H/L/K/T/A`; 9 options `隐藏/显示 + A/B/C + X/Y/Z + 目标 + 清除`; `清除` → ALS-only: 0 ALS marks/legend, 7 tabs fallback candidate 10 options, candidates/values/cand-colour boxes/weak link/tag kept, edited true; 重做 restores ALS + edited false; `隐藏` → 0 marks + compact read-only legend line + `显示` pressed; `显示` restores; A/B/C group toggles hide that group's cells + its X/Y/Z marks; X/Y/Z/target independent; legend chips dim per layer; all-off via A/B/C/目标 normalizes to 显示; view-only (tag/`edited`/candidates/board size unchanged); 420 options/line fit, no overflow), and **unified history** (2 checks / 3 screenshots: NO `假设` button/mode; info-row shared 撤销 (Z) before 双值, disabled at timeline start; 填数/清除/候选/着色/链/候选色/双色/ALS 清除 all append one timeline node; Z undo crosses tools; **click node 3 = non-destructive look-back** (10 entries kept; current 3; 6 gray future blocks with opacity ≤.45 + grayscale, still clickable, `data-sb-history-future-count=6`); click gray node 6 = forward jump (3 future left); new fill r1c2=6 from node 6 truncates future → 8 entries; Z×2 → `撤销 ×2` block; click 开始 → 10 entries/current 0 + 9 gray future entries (8 blocks) + initial board + undo disabled; new fill r4c8=8 → 2 entries/future gone; 420 timeline + shared undo fit without overflow; plus **grouped chain endpoints** check (`classic 链分组端点`: 7 link options incl `link:grouped`; key 7 = 分组; draft preview 2 members → source group; group↔group strong; group→single weak; invalid group rejected with draft kept; single→group strong; 3 links/3 teal frames/6 member rings/三 组2 badges; grouped source accent frame; Escape cancels draft/source without touching links; timeline grouped labels); plus `自动1` check (N, after 双值 before 多选; fill/off/reactive/reset) and `双值/双色 reactivity` check (stored 0 still auto-follows whites; fill r4c3=5 → stale whites removed, blue 36→35, green 10→0; fill r5c4=4 → blue 0; shared undo → blue 35). 79 checks, 31 screenshots (`classic-mefr-*`, incl. `classic-mefr-nocand-760.png`, `classic-mefr-history-760.png`, `classic-mefr-history-future-760.png`, `classic-mefr-history-blocks-760.png`, `classic-mefr-history-420.png`, `classic-mefr-links-grouped-760.png`, `classic-mefr-als-build-760.png`, `classic-mefr-als-cleared-760.png`). |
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
- record: snapshot carries `variant:"classic"`, 23 `givens`, `values.r1c2=4`, `newCells:[]`, `clues:null`; inserts `@Mefr#<stateId>:record`; two-step reset returns to `@Mefr#f66219f4`;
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
- `classic 重做`（Mefr 空底座）强化：首击 arm 提示（`再点一次重做`）→ 二击只剩 23 给定、清掉链接/候选色/选区/时间轴、重做禁用；`classic 自动1` 与 `classic ALS tool tab` 的 reset 断言改为题目最初（自动1 off、23 给定/0 候选 `@Mefr#f66219f4`；ALS tab 保持构建器、无 ALS/候选色/链/候选、edited=false）。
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
- 默认套件：`select` 断言高亮页签 active、11 个 `highlight:*` 选项；`ready` 断言 rest toolbar 高亮 active（note 行接受默认高亮说明或快捷键提示）；pinned/sidebar 初始工具栏断言 `highlightActive`（随后按 Q/E/R/W 或点候选页签测试其它工具）；`interactive-toolbar` / `pinned-board-edit` / `sidebar-board` 截图先切候选再点 `candidate:4`；`edit`/键盘/MaEw 多选流程在按 W 后仍按候选切换测试。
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
