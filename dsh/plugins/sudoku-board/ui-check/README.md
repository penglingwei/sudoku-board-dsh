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

# classic Sudoku mode (Mefr initial seed): 58 checks + 17 screenshots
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
| `--classic` | Run classic-Sudoku checks on `seed/Mefr.json` instead of specs: 23 locked givens, 4 heavy 3×3 box lines, no clue glyphs/compact viewBox, 6-tab toolbar (`Q/W/E/H/L/K`; `R` ignored), given locking, candidate/fill, user-fill accent style, shared highlighter state (digits + XY; 11 options; sticky: empty / multi-select clicks keep it; filled-cell / fill / 0 switch it; Escape keeps it), candidate colouring as **background-colour boxes** (9 swatches + 双值 + 双色 + 清除 = 12 options; A/B colour chips live in the info row; blue/red/orange/green/purple boxes + dark ink; 双值 = white boxes for uncoloured bi-local candidates only, skipping candidates with other colours, independent from 高亮; 强关系双色 = start-cell-scoped BFS blue/orange (or chosen A/B pair) boxes over bivalue + conjugate strong relations, independent from 高亮; all persisted in candColors / saved by record snapshots / stateId unchanged), sidebar padding reduced (pane 5/4/7, figure 7/5/7, radius 12; classic 420 board 394×390.8, 760 board 734×476.8), focus-loss persistence (Safari-style `blur(null)` on 多选 + outside clicks; `H+4` / auto-highlight 5 / XY survive; plain single empty selection still clears), auto-clean on fill, record snapshot with `variant`/`givens`, reset, sidebar 760/420 (fixed 4 rows, live sync, record), dark sidebar 420 (outer edge/card/board follow DSH dark tokens, no white frame), pinned 420, 8 vibe auto-ref checks, and **ALS XY-Wing notation** (4 checks / 5 screenshots: 16 A/B/C group cells + watermarks, 4 RC gold rings + solid X/Y badges, 10 red Z rings, target `r4c3` frame + ghost ×7 ×8 with strike, legend chips + contradiction line, independent geometry <1.5px, layer order, 420 wrap/no overflow, dark palette, sidebar 760/420 fit). 58 checks, 17 screenshots (`classic-mefr-*`). |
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
| `edit` | Focus/selection flow: baseline has no toolbar/selection; option keypad is always shown (no 点盘面选一格 / 该格已有数字 hint states); candidate mode on a filled cell keeps 10 buttons visible, 清空 deletes the 填数 digit, clicking a candidate digit converts the fill to that candidate, Backspace clears candidates; clicking an SVG cell (`MouseEvent` dispatch) focuses the card, opens the toolbar **below** the board (not overlapping, inside card/viewport, no horizontal overflow). **Row order: `[data-sb-options]` (digits / directions) sits above `[data-sb-tabs]` (function tabs)**; **default tool is `candidate`** (4 tabs, candidate pressed, 10 options = 9 candidate digits + 清空); selected info names the cell; exactly 1 selection rect. Clicking `candidate:3` renders `[data-sb-candidate="<cell>:3"]`. Digit tab → clicking `digit:5` sets `[data-sb-value="<cell>"]` to `5`, removes the candidate, updates the tag, shows the 已改 badge; the status summary line stays absent. Color tab → **9 colour swatches + 无色** (swatches ≥ 9, options = swatches + 1); clicking a different swatch changes `[data-cell]` fill. Border tab → 4 directions; toggling `right` changes `[data-sb-border]` count by 1 (the snapshot still records the summary's 边界 count). Then clicking `record` saves an **edited** snapshot (`edited:true`, `values[cell]=5`, colors includes the cell, `borders.length` matches the edited count, `stateId` matches the displayed tag, `originalTag` = original), inserts `@id#<editedStateId>:record` with label `… · 记录`, feedback confirms. Tool shortcuts: `Q/W/E/R` switch 填数/候选/颜色/边界 exactly like clicking the tabs (tab buttons expose `aria-keyshortcuts` Q/W/E/R and titles); Q→digit, W→candidate, E→color, R→border; tag/selection unchanged; a focused text input receiving `E` does not switch tools. Keyboard parity (desktop): with a cell selected and the toolbar active, `keydown` `3` adds candidate 3 (same as clicking `candidate:3`) and `3` again removes it (tag restored, 已改 gone); in 填数 mode `4` fills 4 (same as `digit:4`, clears candidates); in 颜色 mode a digit key (`2`) does nothing (no digit option exists there). Multi-select: plain click r1c1 single; click r4c6 then Ctrl+click r4c7/r4c8 → 3 selected, `已选 3 格`, `data-sb-multi-selection=true`, 10 candidate buttons; pressing `4` toggles candidate 4 on all three and changes tag, pressing `4` again removes it and restores tag; Shift+click r4c6 from anchor r4c8 selects rectangle r4c6–r4c8; Escape clears (count 0, multi false); mouse long-press (hold 500ms) on r4c6 selects it in multi mode and suppresses the trailing click, subsequent plain clicks on r4c7 add/toggle; batch colour paints both selected cells; Escape clears again. Two-step reset: first click arms `再点一次恢复`, second click restores the original tag, removes the digit and 已改 badge, clears selection, and clears the localStorage draft; the summary line stays absent. |
| `pin` | (Separate browser flows: at 760px and 420px with two cards in a 620px scrollable transcript under a fixed 56px fake topbar/whale layer z-index `2147482999`, plus an emulated desktop `1400×900` run of the same fixture; reported as `[PASS] pin @ …` / `report.pin`; a failure fails the run.) Baseline: 0 overlays, both boards visible, fake topbar present. Scroll so ~90% of the latest board is hidden above the scrollport top (the 80% coverage trigger; 70–74% hidden must NOT pin) → exactly **1** `[data-sb-pin]` editable overlay (latest card only; older card visible), portaled directly under `document.body`, z-index `2147483000` (> topbar layer), overlapping the topbar; latest in-flow board hidden, in-flow toolbar hidden, overlay outside any `[data-sb-card]`; board svg count 1; overlay text has no `置顶`/`取消固定` header; **no `[data-sb-unpin]`**; **3 direct `[data-sb-pin-action]` buttons** (记录/分析/提示, no second-level menu) + `− 100% +` zoom controls; top-right toggle is icon-only **34×34** (inside a 32px `[data-sb-pin-head]` title strip above the board so it overlaps **no** cell: `headCount===1`, `toggleOverlapsCells===false`, `toggle.bottom <= board.top`), 20×20 solid `currentColor` Sudoku cutout-tile icon, radius `10px`, background `rgb(255,255,255)` (module-platform), 1px border-l2, shadow `0 1px 6px rgba(0,0,0,.25)`, label-primary colour (exact mobile DSH whale-button style), **at the overlay's exact top-right corner** (`toggle.right == overlay.right`, `toggle.top == overlay.top`); default panel top = scrollport top+6, width 200..420, height ≤62% of scrollport. Click the toggle → exactly **1** `[data-sb-pin-mini]` in the body portal at the **same rect** as the previous toggle (no jump), 34×34 identical whale style labelled `展开盘面`, top hit target; click it → board expands with the collapse button at that overlay's top-right corner (for the left-edge drag in this test the panel clamps to the viewport and the button sits at the panel's top-right; default and post-drag cases assert exact-same-rect no-jump). **Drag** the mini with Pointer Events to (64, 8) over the topbar → lands at (64,8), overlaps the topbar, top hit target, z stays `2147483000`, anchor `{x:98,y:8}` persisted. **Drag** the expanded board surface (+120,+140) → moves by delta, top hit target, anchor = board top-right persisted. **Zoom**: `+` → 115% width (`round(base*1.15)`), `−` → 100%, wheel `-100` → 112%, wheel `+100` → 100%; overlay grows left/down from its top-right anchor, the top-right button does not move at all, zoom %/localStorage update, scrollTop unchanged. **Shared highlight ×2**: selecting filled r1c1=5 presses `highlight:5` in the 高亮 tab; in 高亮 mode clicking filled r1c2=4 / r1c1=5 works like clicking 高亮 4 / 5, empty r2c1 clears. **XY**: `highlight:xy` lights only the 2-candidate cell r1c4 (tint + ring + both candidate glyphs accent), keeps XY when selecting empty r2c1, switches to digit 5 when clicking filled r1c1, toggles back, `0` clears. **Edit inside the pinned overlay**: click `r5c1` → scrollTop unchanged, same overlay, toolbar inside `[data-sb-pin]` with 10 options, default candidate, options above tabs, 1 selection, 3 tag buttons; click `candidate:4` → candidate 4 shown, 已改 shown, tag updates, scrollTop unchanged; click `[data-sb-pin-action="record"]` directly → feedback `已插入「记录」tag ✓`, reference `{ref: editedTag+':record', purpose:'record'}`, snapshot `{edited:true, originalTag: seed tag, candidates.r5c1 includes 4, tag: editedTag}`, toolbar stays open, 3 tag buttons stay, scrollTop unchanged. Scroll back → overlay gone, card keeps candidate 4/已改/edited tag. Scroll past → re-pins at dragged anchor, edits kept, toolbar closed, 3 tag buttons. **Drag the expanded panel by its top-right button** (-90/+60 mobile test -60/+40) → moves by delta, `pinCount===1`; the click fired after the drag is suppressed (`pinCount===1`); after the window expires a real click collapses → floating button at the exact same rect as the button before collapse; clicking it expands → collapse button at the same rect again; edits kept. Scroll back → unpins; card keeps edits. **Right-sidebar active suppression**: with `localStorage['sudoku-board:sidebar-active']` set fresh and the event fired, scrolling past leaves pinCount=0/miniCount=0 and the in-flow board visible; removing the marker + event resumes pinning (1 overlay, in-flow hidden). **Desktop (1400×900 emulation)**: default overlay width 520..640 (fixture: 566), entirely inside the viewport, overlapping the topbar, 3 direct tag buttons; button drag (-90,+60) moves the panel with suppressed click; collapse/expand at the exact same spot; zoom 115%/100% with button fixed; click `r5c1` → toolbar; **overlay `Q/W/E/R` switch tools (10/10/10/4 options) like clicking tabs**, then **keyboard `4` toggles candidate 4** (same as clicking candidate:4), 已改/tag update; direct 记录 saves/inserts without scrolling; final scroll back keeps edits. |
| `sidebar` | (Separate browser flow after the 10 checks/run, at **760px, 420px and 360px** pane widths; each run uses the seed card `seed/current-board.json`; reported as `[PASS] sidebar @ …` / `report.sidebar`; a failure fails the run.) Renders `SidebarBoard` with the fetch stub. Ready: `[data-sb-sidebar="ready"]`, figure with title = card title, **no @tag in the topbar**, **no status summary line**, `data-sb-pin-eligible="false"`, **toolbar present at rest**; **topbar hides the @tag chip** (`tagVisible:false`, meta text has no `@MaEw#`; internal tag only in payloads), keeps a single row with `编号 MaEw`/`已改`/`记录/分析/提示` — **no blank second row** (`[data-sb-tag-feedback]` is not inside `[data-sb-meta]`); tag feedback appears in the fixed-height toolbar note row (`noteText` includes the message, otherwise it shows the shortcut hint so the row is never empty); the generic **UI layout audit `blankBlocks`** scans visible empty leaf blocks in the topbar and note row and must be 0; action buttons are 32px tall at 760 with large controls and 24px at 420/360; topbar height and board drawing size stay unchanged when selecting a cell, clicking 记录, or clicking outside; **mobile option grid**: at 420/360 the sidebar toolbar options are 40px tall and ≥44px wide, laid out in 2 rows inside a fixed 86px area — digits/candidates 5 columns (1–5 / 6–9+清除), colours 5 columns (seed 9 colours + 无色), borders 2 columns (2×2); no option escapes the area; switching tools keeps the 86px area, toolbar height and board size unchanged; at 760 options stay on 1 row (36px tall). **Q/W/E/R switch tools before any cell is selected** (color→digit→candidate; buttons stay visible: 10/10/10 options, 0 selection, 2-row grid on mobile, same toolbar height) (`toolbarCount===1`; 10 option buttons at rest, no hint, 4 tabs, candidate active; no focus needed), fresh `sudoku-board:sidebar-active` marker written, ≥1 GET `/sudoku-board/current-card`. **Fill + adaptive fit**: figure fills the pane width (760 → >600px, 420/360 → pane minus padding) and the pane height; no horizontal or vertical overflow in the wrapper; board drawing (`preserveAspectRatio="xMidYMid meet"` in the 740×730 viewBox) fills the limiting dimension — at 760 it fills the remaining height (vertical), at 420/360 it fills width (horizontal), never exceeding its box; selecting a cell and switching tools keep the same fit. **Fixed toolbar rows / bigger desktop buttons**: toolbar height is identical with no selection, with a cell selected, and across digit/color/border/candidate (fixed 4 rows: options/hint, tabs, info+reset, note); **the drawn board width/height is identical before selection, after selection, and in every tool mode** (so tool switching never resizes the board); 760px pane → `data-sb-toolbar-size="large"` with option buttons 36px / tabs 32px / reset 32px tall; 420/360 → `small` with 28/26/26. First live-sync POST has `sessionId:'sess-ui'`, `purpose:'live'`, seed `stateId`, `edited:false`, `originalTag`, 81-char `valuesText`, `values.r7c1=1`, `candidates.r1c1=[5,7,9]`. Click `r5c1` → toolbar options 10, default candidate, options above tabs, info names `r5c1`. Mode loop (digit/color/border/candidate) asserts options 10/10/4/10, active tab, same toolbar height and same board size. Toggle `candidate:4` → live POST `edited:true`, new stateId, `candidates.r5c1=[4]`, no value. Color tab → 9 swatches + 无色; paint purple → live POST `colors.r5c1='purple'`. `记录` → snapshot saved (`edited:true`, originalTag seed, purple, candidate 4, stateId/tag match), one reference inserted, feedback. Clicking outside (`pointerdown` on body) clears selection but the **toolbar stays present with the buttons still visible** (`selectedCount 0`, 10 colour options, no hint). Touch long-press multi-select: long touch 500ms on r4c6 selects it in multi mode (trailing tap suppressed), tapping r4c7 adds (已选 2 格), pressing 4 adds candidate 4 to both, Backspace clears both, touching outside clears selection. Scrolling the pane → 0 pinned overlays. Fail flow: remount `mode:'fail'` → error + retry → ready again. |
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
  candidate `4` is toggled in the default candidate tool, so the **options row
  above function tabs**, default 候选 tab, selected cell, 已改 badge and live
  tag are visible: `<out>/interactive-toolbar-760.png` and
  `interactive-toolbar-420.png`. Then two cards are rendered in the pin
  scroller and scrolled past so the fixed pinned board overlay is shown (body
  portal, whale-style 34px solid Sudoku tile at its top-right, 记录/分析/提示
  row at the bottom): `<out>/pinned-board-760.png` and
  `pinned-board-420.png`. The same fixture is then collapsed (click the
  top-right icon) for `<out>/pinned-board-mini-760.png` and
  `pinned-board-mini-420.png`, showing the identical 34×34 floating whale-style
  button. At 420px, the overlay is then edited in place (`r5c1` clicked,
  candidate `4` toggled) for `<out>/pinned-board-edit-420.png`, showing the
  in-overlay candidate toolbar (options above tabs, default 候选), selection,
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
- given selected: 6 tabs (`digit`,`candidate`,`color`,`highlight`,`link`,`candcolor`; no `border`), 10 options, selected text `r1c1 · 给定 5`, all options disabled; option/key attempts cannot change/clear a given;
- empty cell: candidate 2 toggles, Q switches to 填数, digit 4 fills r1c2 (rendered with `data-sb-user`, no `data-sb-new`), candidate cleared; E switches to 着色 (9 swatches + 无色), R ignored; given still 5;
- record: snapshot carries `variant:"classic"`, 23 `givens`, `values.r1c2=4`, `newCells:[]`, `clues:null`; inserts `@Mefr#<stateId>:record`; two-step reset returns to `@Mefr#f66219f4`;
- sidebar 760/420 (reduced padding: pane 5/4/7, figure 7/5/7, radius 12): givens/boxes/6 tabs, fixed 4 toolbar rows, hidden `@Mefr#`, no overflow, options enabled without selection (clear disabled), note `快捷键 Q/W/E/H/L/K 切工具`; candidate/fill edits live-POST with `variant`/`givens`; record feedback in the note row; compact 420 board grows to 394×390.8 (was 360×342.8), 760 board to 734×476.8 (was 700×428.8);
- sidebar 420 dark: with `body[data-ds-dark-theme]` and real DSH token `--dsw-alias-bg-base: #151517`, outer edge is `rgb(21,21,23)`, figure `rgb(25,33,44)`, board `rgb(15,21,29)`, no white/light frame, no overflow;
- pinned 420: classic latest card pins, shows 23 givens + 4 boxes + 3 tag buttons + header strip; clicking a cell opens the 6-tab toolbar (and clicking filled r1c1=5 auto-highlights 5).
- focus-loss persistence (`classic 多选失焦`, runs right after the multi-select check, before auto-clean): select r2c1 → `pointerdown` on 多选 + `figure.blur()` (Safari-style `relatedTarget=null` blur before the click lands) → selection r2c1 and toolbar are kept → click 多选 → `aria-pressed=true`, `data-sb-multi-selection=true`, r2c1 kept → outside `body` `pointerdown` → multi/selection/toolbar stay → click r2c2 adds it in multi → `Escape` clears selection and exits multi. Control: a plain single **empty** selection (r1c3, no highlight/multi) still clears on `figure.blur()` and collapses the toolbar.
- focus-loss persistence (`classic 高亮失焦`, same probe before auto-clean, restores focus at the end): `H`+`4` → 4 value highlights + 4 rings; `figure.blur()` and an outside `body` `pointerdown` keep `highlight:4` pressed, 4 values/4 rings and the toolbar; selecting filled r1c1=5 auto-highlights 3 fives (3 values/3 rings) and the selection + toolbar survive an outside click; `H`+`X` highlights bivalue r1c4 with an XY ring and survives outside; `0` clears highlight/XY + selection and lets the toolbar collapse.
- candidate colouring as boxes (`classic 候选色`, right after the links/0 block): `K` opens 12 options (9 swatches + 双值 + 双色 + 清除) with candidate hit targets; real hit-test at r2c1:4; blue brush → light-blue box `#86c2f6` + dark ink `#16202c` + 800 + `data-sb-cand-color="blue"`; red brush → red box `#f09088` + dark ink; same colour again removes the glyph colour and the box; repainted blue; `清除` removes all candidate colours **and boxes**.
- 双值格 in candidate colours (`classic 双值格（候选色）`, after 清除): recomputes the expected bi-local set from the live DOM (same digit in exactly two candidate cells of any row / column / 3×3 box) → clicks `candcolor:bilocal` → asserts one white (`#ffffff`) background box per bi-local candidate (`data-sb-cand-box` + `data-sb-bilocal-box`), white candidate colour (`data-sb-cand-color="white"`), dark ink `#16202c` + 800 + `data-sb-bilocal`, no tint nodes, note mentions 双值格 + 白色背景方框, `双色` not pressed; `B` toggles off (0 boxes/white) and on; switching to 高亮 + 4 (4 values/4 rings) keeps all white boxes, `0` clears highlight only, back in K boxes still there and 双值 pressed; clicking 双值 again removes the boxes. Screenshot `classic-mefr-bilocal-760.png` (2 white boxes; visually inspected).
- 双值 does not overwrite other colours + auto-follows the board (`classic 双值格不覆盖其它候选色 + 自动跟随盘面`, right after): paints the first expected bi-local candidate blue via the blue brush + candidate hit (e.g. r3c1:7), then clicks `candcolor:bilocal` → only the remaining uncoloured bi-local candidates turn white (1 white box here), the blue candidate keeps its blue box, feedback mentions 保留未覆盖 + 1 个; clicking 双值 again removes only the white box (blue stays); 清除 then clears the blue; 0 boxes / 清除 disabled. Then enables auto-follow (双值): note/feedback say 自动; switches to 候选 (W), selects r3c2 and toggles candidate 7 OFF → all 2 old whites removed instantly (now 0 bi-local); selects r2c1, checks candidate 7 unpressed, toggles it ON → new bi-local r2c1:7 gets a white box automatically (marks/boxes/whites = independently recomputed bi-local set); removes r2c1:7 and re-adds r3c2:7 → original 2 whites restore automatically; back in K (K) 双值 pressed + note says 自动; clicking 双值 again turns auto-follow off and removes all whites (清除 disabled).
- 强关系双色 (`classic 强关系双色`, right after 双值): recomputes the strong-relation graph from the live DOM (same-cell exactly-2-candidates pair + same-digit exactly-2-candidate-cells per row/column/3×3 box) and start-scoped BFS colours in-browser (`r1c4`, `r3c1`, `r1c4+r3c1`, green/purple) → no selection + `candcolor:two` → feedback asks for a start cell, 0 boxes; select r1c4 → click 双色 → ONLY r1c4's 2 strong candidates get blue `#86c2f6` / orange `#f7b96b` boxes (r3c1/r3c2 stay unboxed), dark ink + 800, 双色 pressed, 清除 enabled, note/feedback name start r1c4 + A=蓝/B=橙; 高亮 4 (4 values/4 rings) keeps the 2 boxes, `0` clears highlight only, back in K boxes + pressed still; 多选 add r3c1 → pressed false (r3c1 network uncoloured, boxes still 2), click 双色 → all 4 strong candidates boxed (both networks, blue 2 / orange 2), screenshot `classic-mefr-strongcolor-760.png` (A/B chips visible in info row; visually inspected); second click removes the 4 boxes; custom pair: chip A + green swatch → A=绿, chip B + purple swatch → B=紫, 双色 → green `#89d4ac` / purple `#b59bf0` boxes, note/feedback A=绿/B=紫, off; reset pair via chips + blue/orange swatches → A=蓝/B=橙; K stays 12 options (A/B chips are `[data-sb-two-slot]`, not options).
- sticky highlight (`classic 高亮保持`, after XY): `0`, then `4` → 高亮 4; plain click on empty r2c1 keeps 4 (4 values/4 rings; selection r2c1); `0`, `4`, 多选 on → add empty r2c1 → keeps 4; add empty r2c2 → keeps 4; click filled r1c1=5 → switches to 5 (3 fives/3 rings); toggle empty r2c1 off → keeps 5; `Escape` → selection cleared + multi off, **5 still active**; `0` → highlight + selection cleared.
- Existing shared-state checks updated for sticky behaviour: `classic 自动高亮共用状态` and `classic 高亮共用状态` now assert selecting empty r1c2/r2c1 **keeps** the shared state (pressed 5, 3 values/3 rings, 清除 enabled) instead of clearing it; `0`/清除 remains the explicit clear.

Screenshots (17): `classic-mefr-card-760.png`, `classic-mefr-edit-760.png`, `classic-mefr-colour-highlight-760.png`, `classic-mefr-links-760.png`, `classic-mefr-candcolor-760.png`, `classic-mefr-bilocal-760.png`, `classic-mefr-strongcolor-760.png`, `classic-mefr-als-notation-760.png`, `classic-mefr-als-notation-420.png`, `classic-mefr-als-dark-760.png`, `classic-mefr-als-sidebar-760.png`, `classic-mefr-als-sidebar-420.png`, `classic-mefr-sidebar-760.png`, `classic-mefr-sidebar-420.png`, `classic-mefr-pinned-420.png`, `classic-mefr-dark-sidebar-420.png`, `classic-mefr-vibe-autoref-760.png`.

**ALS XY-Wing notation checks** (added 2026-12-21 晚, fixture `test/fixtures/als-xy-wing-mefr.json`, `@Mefr#dca55633`):
- `classic ALS XY-Wing notation`: 23 givens + 7 user values = 30 placed, 144 candidate glyphs (`r4c3` only 5/9); 16 group outlines + 16 A/B/C watermark letters (A4/B6/C6); 4 RC occurrences (`X@r4c4:5` A, `X@r2c4:5` C, `Y@r1c3:9` B, `Y@r2c2:9` C) each with a solid gold X/Y badge; 10 Z rings = every 7/8 candidate in A∪B; target frame `r4c3`, ghost ×7 ×8 (dashed rings + ghost digits + strikes), no present glyphs; legend 3 group chips (`r4c1468 {12578}`, `r135689c3 {2356789}`, `r2c124789 {2345679}`), 2 RC chips (`r4c4 ↔ r2c4`, `r1c3 ↔ r2c2`), `Z=7,8` red-box note, elimination chip, contradiction line; independent bbox-centre deviation <1.5px for group outlines (vs cells), RC rings (vs candidate glyphs), ghost rings (vs ghost digits), target frame (vs cell r4c3); layer order (group tints/letters before candidate glyphs, Z rings after); 0 horizontal overflow.
- `@420`: same marks + legend present, legend wraps inside the card, no horizontal overflow, tag unchanged.
- dark theme: A/B/C `#93c5fd/#86efac/#d8b4fe`, RC `#fbbf24`, Z `#fca5a5`, target/ghost/strike `#f87171`.
- sidebar 760/420: 16 groups + 4 RC + 10 Z + 2 ghosts + legend; legend fully inside the pane; no horizontal overflow; board keeps ≥180px.

Harness tokens mirror real DSH: `:root` has `--dsw-alias-bg-base:#ffffff`; dark theme has `--dsw-alias-bg-base:#151517` (the old harness-only `--dsw-alias-bg-primary` is gone — it masked the white sidebar edge in dark mode).

Expected (2026-12-21 晚 after ALS XY-Wing notation: + 4 ALS checks / 5 screenshots: 760, 420, dark, sidebar 760/420; on top of candidate colours as background boxes + 双值 in K (white, skips other colours) + 强关系双色 + sidebar padding + sticky highlight + focus-loss persistence + earlier 高亮共用状态/XY/浮层标题条/80% pin trigger/pinned 多选 focus fix): `PASS: 58/58 classic checks, 17 screenshots` (49 checks + 12 screenshots before the ALS notation block; includes `classic-mefr-als-notation-760.png`, `classic-mefr-als-notation-420.png`, `classic-mefr-als-dark-760.png`, `classic-mefr-als-sidebar-760.png`, `classic-mefr-als-sidebar-420.png`, `classic-mefr-bilocal-760.png`, `classic-mefr-strongcolor-760.png` and `classic-mefr-vibe-autoref-760.png`). The default `node ui-check/run.mjs` MaEw suite stays at 6 runs / 60 checks / 3-3 pin / 3-3 sidebar (plus dark); its highlight option count is 11 and candidate-colour `K` count is `colorOptions + 2` (9 swatches + 双值 + 双色 + 清除 = 12; A/B chips are not options).
