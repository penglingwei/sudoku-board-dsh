/**
 * sudoku-board — Host half.
 *
 * The card is rendered and edited on the Client from the JSON inside the
 * `sudoku-board` Markdown fence. The Host half receives the edited board
 * snapshots posted when the user clicks one of the card's tag buttons
 * (记录 / 分析 / 提示) and stores them for the agent under
 * `~/.dsh/state/sudoku-board/`:
 *
 *   snapshots/<stateId>.json   canonical key boards (one full state per stateId,
 *                              content hash shown in the tag); bounded by lib/store.mjs
 *   latest.json                the most recent key snapshot
 *   history.jsonl              compact tag-click index (no board bodies; `cells` for
 *                              tags created with 2+ selected cells); bounded
 *   references/<stateId>.json  selection pointers into snapshots/** (full `state` only
 *                              for vibe base/undo/live selections not in the key store)
 *   live*.json / sidebar*.json working caches (per-session files bounded)
 *
 * It also registers the `sudoku_board` tool (read snapshots/live references and
 * apply vibe ops) and a system-prompt guide so a tag like `@MaEw#1a2b3c4d:analyze` or
 * `@Mefr#1a2b3c4d:analyze[r2c1,r2c8]` resolves to the right board (+ selection), and a
 * legacy selection quote `[cells@Mefr#stateId]` still resolves via reference/snapshot.
 * `lib/store.mjs` + `scripts/cleanup.mjs` prune/compact the directory (see action cleanup).
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyOpsToState, stateIdOfState } from './lib/vibe-ops.mjs'
import { PUZZLE_CATALOG, PUZZLE_BY_ID, PUZZLE_LEVEL_ORDER, PUZZLE_LEVELS } from './lib/puzzle-catalog.mjs'
import { cleanupStateStore, STORE_LIMITS } from './lib/store.mjs'
import { planFastTurn, classifyFastText, findCurrentUserText, FAST_AGENT, FAST_THINK_VERSION } from './lib/fast-think.mjs'
import { buildTestPageReply } from './lib/test-chain.mjs'

export const inject = ['tools', 'webServer', 'commands', 'llm']

const PREFIX = '/sudoku-board'
const PLUGIN_DIR = dirname(fileURLToPath(import.meta.url))
const STATE_DIR = process.env.SUDOKU_BOARD_STATE_DIR || join(homedir(), '.dsh', 'state', 'sudoku-board')
const SNAPSHOT_DIR = join(STATE_DIR, 'snapshots')
const LATEST_FILE = join(STATE_DIR, 'latest.json')
const HISTORY_FILE = join(STATE_DIR, 'history.jsonl')
const CURRENT_CARD_FILE = join(STATE_DIR, 'current-card.json')
const PUZZLE_PROGRESS_DIR = join(STATE_DIR, 'puzzle-progress')
const SIDEBAR_FILE = join(STATE_DIR, 'sidebar.json')
const SEED_CARD_FILE = join(PLUGIN_DIR, 'seed', 'current-board.json')
const REFERENCE_DIR = join(PLUGIN_DIR, 'reference')
const BACKTRACK_FILE = join(STATE_DIR, 'backtrack.json')
const VIBE_REF_DIR = join(STATE_DIR, 'references')
const LIVE_FILE = join(STATE_DIR, 'live.json')
const FAST_SESSIONS_FILE = join(STATE_DIR, 'fast-think-sessions.json')
const FAST_LOG_FILE = join(STATE_DIR, 'fast-think-log.jsonl')
const VIBE_LOG_FILE = join(STATE_DIR, 'vibe-log.jsonl')
const CLEANUP_INTERVAL_MS = 60_000
let lastCleanupAt = 0
const BACKTRACK_PURPOSES = ['record', 'analyze', 'hint']
const PURPOSES = ['record', 'analyze', 'hint']
const PURPOSE_LABEL = { record: '记录', analyze: '分析', hint: '提示' }
const MAX_BODY = 1_000_000

const GUIDE = `## Sudoku board card editor (sudoku-board)

\`sudoku-board\` cards in chat are editable. The user can focus/hover a card to reveal a compact toolbar (options row above function tabs; default tool is 高亮 — highlight: 1–9 + XY + 清除; clicking a filled cell picks that digit, selecting empty cells keeps the highlight sticky; switch to 填数 (Q) to fill digits or 候选 (W) to toggle candidates; candidate options are 1–9 + 全标 + 清空 + 只删 (12; 只删 is a persisted delete-only toggle: when ON, selected-cell 1–9 only remove existing candidates — never add and never convert/clear fills; 清空 clears candidate marks only and keeps fills; 全标 still fills; no-selection digits still toggle highlight; click it again to return to normal add/remove toggle; 重做 keeps the preference) — 全标 fills every empty cell with all legal candidates, classic excluding row/column/3×3-box placed digits and chaos excluding row/column/same-colour group placed digits, overwrites existing candidate marks, prunes stale candidate colours/links and is one history node \`全标候选\`; no selection is needed; both families offer tool tabs 填数 Q / 候选 W / 着色·颜色 E / 高亮 R / 链 A / 候选色 S / 双色 D / ALS F (chaos: 边界 T) and a 自动1 C quick toggle (auto-fill cells whose remaining candidates are exactly 1; on classic also fill hidden singles — a digit with only ONE legal marked candidate position left in a row/column/3×3 box — cascade) and ONE shared 撤销 Z button (unified history for every tool; 填数 is 假设 by default; NO 假设 button/mode); chaos boards also offer 9 colours + 边界; classic boards offer 填数/候选/着色/高亮/链/候选色/双色/ALS, no 边界), then click one of three tag buttons: 记录 / 分析 / 提示. Clicking saves the **edited** board as a snapshot on the Host and inserts a tag \`@<id>#<stateId>:<purpose>\` into the composer (\`purpose\` = \`record\` | \`analyze\` | \`hint\`); **记录/分析/提示 = 存档 + 同步当前盘** (2026-12-23, user: “记录”“分析”“提示”都应该有记录和同步的意思): EVERY tag-button snapshot ALSO rewrites \`current-card.json\` + sidebar/live mirrors on the Host so other devices' right sidebars auto-follow that state (chat cards themselves stay static; the saved board is the tag/snapshot + current-card; the recording sidebar keeps its own local timeline via a self-sync guard); when 2+ cells are selected at click time the tag also carries them, e.g. \`@Mefr#<stateId>:analyze[r2c1,r2c8]\` (cells sorted row-major; single/no selection keeps the plain tag). The \`stateId\` is a hash of the edited marks and the displayed tag updates as the user edits. **多选/selection is persistent state, not one-shot**: selecting 2+ cells (or turning 多选 on) never inserts a composer quote/reference and never steals focus; the marked cells + 多选 mode are saved in the card draft (survive refresh), in snapshots/live/current-card as optional \`selection\` / \`multi\` fields (never in \`stateId\`), and survive outside clicks and tag clicks; \`apply\` carries them into the new card so the marks survive agent turns; explicit Escape or the 多选 toggle clears (Escape also drops the persisted state). **Modifier multi-select is pure selection**: desktop Ctrl/Cmd+click (toggle membership) and Shift+click (rectangle) add/select cells but NEVER toggle the 多选 button state (if off it stays off; only the 多选 toggle or touch long-press enters mode) and NEVER switch the highlighted digit — clicking a filled cell with Ctrl/Cmd/Shift only adds/keeps it; the normal click on a filled cell still switches highlight to that digit. Tags still carry the marked cells (2+); a single selected cell while 多选 is on keeps a plain tag but \`snapshot.selection\` persists it; a plain single-cell click with 多选 off is transient. Tool shortcuts: Q 填数 / W 候选 / E 颜色(经典: 着色) / R 边界 (chaos only) / H 高亮 / L 链 / K 候选色 / T 双色 / A ALS (classic always: builder when no marks, view/clear when marks exist; chaos only with marks); **Z** = shared 撤销 (unified history; one timeline for all tools; the 链 tool also exposes a 撤销 option, numeric key 6, using the same history); **X** globally toggles 双值 auto-follow; **C** toggles 自动1; **V** toggles 多选; **B** = 重做 (restart: appends 重启 and returns to 题目最初); **Y** toggles XY highlight (in the 高亮 tab). **No-selection digits**: when NO cell is selected, in 填数 and 候选 modes the 1–9 keys (and clicking the 1–9 option buttons) trigger/toggle that digit's 高亮 — same shared highlight as the 高亮 tab (the digit button shows pressed; pressing the same digit again clears it; no cell gets selected, no board edit). With a selected cell the same keys/buttons still fill or toggle candidates instead. A 多选 toggle (key **V**; button in the toolbar info row, immediately after 双值 and 自动1) turns on tap-to-toggle multi-selection and drag-rectangle selection; Ctrl/Cmd+click and Shift+click rectangle also multi-select as pure selection gestures (they do not change the 多选 button state or the highlighted digit), and long-press enters 多选 on touch. Filling a digit **always auto-cleans** that digit from peer candidates (classic: row/column/3×3 box; chaos: row/column/same-colour region group) in the same action. Highlight has ONE shared state (0 / 1–9 / 'xy'): clicking a filled cell sets it to that digit exactly like clicking the matching 高亮 digit button (the 高亮 tab button shows pressed; re-clicking filled cells switches); filling a digit sets the highlight to that digit; selecting an EMPTY cell — single, multi-select add/toggle, drag, long-press — or pressing Escape **keeps** the current highlight (sticky: only the next highlight button, filling a digit, selecting a filled cell, or 清除/0 changes/clears it; Escape only clears selection/multi). 清除/0 clears highlight + selection. **Highlight switch cancels multi boxes**: whenever the highlighted digit actually changes by ANY means (H 1–9, XY, no-selection digit key, normal click on a filled cell, filling a digit, auto-highlight, 清除/0) multi-select boxes are canceled — if 多选 is on or 2+ cells are selected, the selection is cleared (多选 button state itself is persistent and is not changed by a highlight switch; a single plain single-cell selection with 多选 off stays). **XY** (key Y; 候选数恰 2 的格 / 双候选格 — do NOT call this 双值格) tints unfilled cells with exactly 2 candidates + accent ring + both candidate glyphs accent. 高亮 has 11 options (1–9 + XY + 清除); 双值 is NOT a highlight mode. **Candidate colouring (候选色 K)** has **10 options** (9 palette colours + 清除; 双值/双色 live outside K) and renders every coloured candidate as a **small box with a background colour** behind the digit (palette colours blue..lime: light/dark soft fill + readable ink; \`data-sb-cand-box\` / \`data-sb-cand-box-color\` on the box, \`data-sb-cand-color\` on glyph); stored per candidate in \`candColors\` (annotation, saved in snapshots/current-card/live, pruned when the candidate is removed, never changes \`stateId\`); 清除 clears **only candidate-number colours** (non-white \`candColors\`): it does NOT clear 双值 white boxes (nor turn 双值 auto-follow off) and does NOT clear 双色 nets/starts (\`twoNets\`/hidden flags); it is enabled only when at least one non-white candidate colour exists (so with only white 双值 boxes and/or 双色 nets it is disabled — remove 双色 via the colour pair / start candidate and 双值 via the 双值 toggle). **双值** (quick button in the info/tabs row immediately after the shared 撤销 button and before 自动1/多选, always visible; key **X**; bi-local / 双位 / 共轭对; user's "双值格") = the SAME digit has candidates in EXACTLY two cells of a row / column / 3×3 box (chaos: row / column / same-colour group) → colours **uncoloured** candidate placements \`white\` (candidates that already have another candidate colour are skipped/preserved; 双值 never overwrites other colours), rendering **white background boxes** behind those candidate digits only (\`data-sb-bilocal-box\` white rect + \`data-sb-bilocal\` dark bold glyph); candidate-level, no whole-cell tint; **auto-follow**: once 双值 is enabled (preference in localStorage; a board with white boxes counts as enabled), any board/candidate change re-syncs the white layer (whites on candidates that are no longer bi-local are removed; uncoloured new bi-local candidates get white; candidates with another colour stay preserved; no loop when unchanged); clicking 双值 / pressing X again turns auto-follow off and removes all whites (other colours kept); 重做 also turns it off; K 清除 does NOT remove whites/auto-follow (it only clears non-white candidate colours); independent from 高亮. **双色** is its own function tab (key **T**, classic and chaos) = **强关系双色着色**: strong relations = same-cell exactly-2-candidates pair (bivalue) OR same-digit exactly-2-candidate-cells in a unit (conjugate pair). It is **multi-network**: the tab offers **4 colour-vision-friendly preset colour pairs** — 夜航蓝/亮黄 \`navy-yellow\` (default), 深松绿/亮粉 \`pine-pink\`, 梅紫/嫩绿 \`plum-green\`, 中国红/晴空蓝 \`red-sky\` — and each pair holds ONE candidate start, stored as \`twoNets: {"navy-yellow":"r1c2:4", ...}\` (annotation layer, saved in snapshots/current-card/live, never changes \`stateId\`). **Uniform accessibility rule: A is always a deep fill with white ink; B is always a light fill with dark ink** (A #123F9E / #0A5544 / #6B1D5E / #B91C1C; B #FFE066 / #FFC7DE / #A8F0B8 / #C7E8FF), so A/B stay distinguishable by lightness + ink colour even when hue is hard to tell; pair contrast is 5.1–8.1:1 (and unchanged in grayscale). Legacy \`twoNets\` ids (old blue-orange / green-magenta / purple-yellow, plus older green-purple / magenta-lime) normalize onto the new presets. **Each pair button toggles that net's display**: shown → hidden (\`aria-pressed=false\`, start retained in \`twoNets\`, hidden preference in localStorage; clicking the pair again shows the same network and selects it); hidden/unset pair clicked → shown + selected for candidate taps; hiding the currently selected pair clears the active selection (candidate taps then prompt to pick a pair). There is **NO 清除 button in 双色**: hide a net via its pair, or click its start candidate again to cancel that net (removes its start). In 双色 mode click a candidate (with a pair active): same start for that preset → cancel that net; a candidate not on a strong relation to its partner → feedback, no change; the component already used by another preset → move it to this preset (remove the other start); otherwise set/replace this preset's start. A net is the strong-relation component reachable from its start candidate (sorted BFS alternating A/B; isolated candidate → empty net; odd-cycle same-colour edges reported as 奇环); **no cell selection is needed**. Nets are a **derived overlay recomputed from the current candidates on every change** (board/candidate edits make them follow automatically; a hidden pair keeps its start but paints nothing); multiple nets coexist, a net overwrites existing candidate colours (incl. white boxes) inside the network and keeps outside colours; if nets overlap, the later preset in the order navy-yellow → pine-pink → plum-green → red-sky wins; K 清除 does NOT clear nets/starts/hidden flags or 双值 whites/auto-follow (it only clears non-white candidate colours); hide a net via its pair, cancel via its start candidate, and disable 双值 via the 双值 toggle/X. Legacy A/B candColors networks in old boards are migrated to \`twoNets\` on load (old blue/orange → navy-yellow, green/magenta → pine-pink, purple/yellow → plum-green). Background boxes are candidate-level: no cell fill and no highlight tint nodes. **ALS XY-Wing notation (\`als\`)** is a separate hint annotation layer for HoDoKu-style ALS XY-Wings (not in \`stateId\`; saved in snapshots/current-card/live; never a rule claim): \`als: [{type:"als-xy-wing", groups:{A:{cells,digits}, B:{cells,digits}, C:{cells,digits}}, rc:[{id:"X",digit,between:["A","C"]}, {id:"Y",digit,between:["B","C"]}], z:[...], targets:[{cell,digits:[...]}]}]\`. A/B/C are the three ALS (wing A/C, wing B/C, hub C; pairwise disjoint; N cells, N+1 digits matching the current candidates); X/Y are the restricted commons (X A–C, Y B–C; every occurrence of the RC digit in one group sees every occurrence in the other); Z are the elimination digits common to A & B (not X/Y; present in both); each target is a cell outside A/B (C allowed) that sees EVERY occurrence of its target digit in A and B. Visual notation: A/B/C cells get a colored rounded outline + faint tint + big translucent letter watermark (A blue, B green, C purple); each X/Y occurrence candidate gets a gold ring + solid gold X/Y badge at its top-right; each Z candidate in A/B gets a red ring; the target cell gets a red frame and its eliminated candidates are red + struck through (if already removed, ghost digits with a dashed ring + strike remain so the hint stays readable); a legend under the board lists A/B/C cells+digits, X/Y values with occurrence cells, Z, the elimination, and the ALS contradiction. The layer is annotation only and is NOT pruned when target candidates disappear (so applying the hint keeps its marks); replace/clear it with apply op \`{op:"als", notation}\` or \`{op:"clearAls"}\`; clean old layers for a hint card with \`clearLinks\` / \`clearCandColors\` / \`clearTwoNets\` / \`clearFills\` (then \`removeCandidates\` + \`als\`). **ALS builder (classic, always available)**: on classic the ALS tab never disappears — without \`als\` marks it is the builder; the user only specifies the three ALS cell groups (click A 组/B 组/C 组 or keys 1/2/3, then click board cells to add/remove; selection is not used). 生成 (key 4) auto-completes everything else from the current candidates: each group's digits = union (must be N+1 = an ALS), X (A–C) / Y (B–C) = restricted commons (all occurrences in the two groups see each other), Z = A∩B digits minus X/Y that have target cells, targets = empty cells outside A/B that hold the Z candidate and see every A/B occurrence; it draws the notation/legend and adds one unified-history node (annotation only; no candidate/value/stateId change; invalid groups/draft show ✗/dashed and explain why without writing; multiple valid X/Y pairs: auto-picks the one with most eliminations and reports the count). 清除 on classic switches back to the builder (chaos hides the tab); draft preview uses data-sb-als-draft-* attrs and is never persisted. Chaos keeps the conditional ALS tab (view/clear only).

**Unified history / timeline (填数 = 假设; 2026-12-22 evening semantics)** — there is NO 假设 button/mode and no per-tool undo stacks: the info row carries ONE shared 撤销 button (key Z) right before 双值 (and the 链 tool also offers a 撤销 option, numeric key 6, backed by the SAME unified history), and every operation from every tool appends one node (label + in-memory snapshot) to ONE timeline: 填数 fill/clear, candidate toggle/clear, 着色/无色, border, link add/clear, 候选色 paint/clear, 双色 start/cancel, ALS 清除/构建, 双值 white toggle and 自动1 batch fills. 填数 is 假设 by default: fills are provisional against the timeline; contradictory fills are NOT blocked (the user may deliberately test a hypothesis; validation reports the dead/contradiction cells). **Two different undos** (user's design; look-back updated 2026-12-23): (a) **clicking an older timeline block** is a NON-destructive jump — it restores that node's state and **keeps every later entry in the timeline as a dimmed/gray future block** (nothing is deleted); clicking a gray future block moves forward again and restores that step (entries after it stay gray); a **new operation** (edit or recorded 撤销) made while future blocks exist discards the future branch and appends after current; (b) **the shared 撤销 button (Z)** is a RECORDED undo — it appends a node \`撤销：<operation>\` (kind undo) and moves the board back one effective operation, so the attempted operation (including a failed/contradictory trial such as 填 r1c2=6 → 撤销：填 r1c2=6) stays in the solving record; replay semantics: ordinary edits push, undo nodes pop; repeated 撤销 walks further back (a new edit after an undo pushes onto the remaining stack), and the button disables when the active path's effective stack is back at the first state (future entries after current are ignored by the active stack). **Timeline display**: all operations from the start of the card are kept (safety cap 500; drafts persist the timeline for the same card/session, so refresh keeps it; snapshots stay lightweight: history: {nodes:[label...], current} labels + last pointer only and carry only the ACTIVE path up to current — future labels stay in the editor/draft timeline). Consecutive identical operations are aggregated into blocks (all consecutive undo records merge into \`撤销 ×N\`; consecutive edits with the same label merge as \`label ×N\`). Only the most recent 3 blocks are shown by default; older records fold behind \`更早 N 条 ▾\` and expand/collapse inline (\`收起较早 ▴\`); expanding stays expanded across timeline clicks. Clicking a block targets its last entry. Blocks with firstIndex > current render dimmed/gray (opacity .42 + grayscale; \`data-sb-history-future="true"\`, clickable forward); bar carries \`data-sb-history-future-count\`; clicking back keeps later entries, clicking a gray block moves forward; feedback says \`已回到：…（后面 N 个历史节点保留为灰色，可点灰色节点前进；新操作会丢弃后面的节点）\` / \`已前进到：…（恢复保留的后续步骤…）\`; a new op from an older node truncates the future branch. **重做 (restart, NOT undo/redo; key B; single click, no confirm: appends 重启 and returns to 题目最初)**: restarts the puzzle at **题目最初** — clears ALL fills/candidates/fill-colours/borders/links/candColors/twoNets/ALS/assumptions, the timeline (back to 开始), selection/多选, highlight, link hiding, 自动1 and 双值 auto-follow, and the draft. On **classic** it leaves ONLY the fixed givens (a snapshot base that already carries user fills/candidates/candColors is stripped to bare givens; tag returns to the bare-givens stateId; edited/已改 clear and 重做 disables); on non-classic cards it resets to the card's initial prompt state. 重做 is enabled whenever the board is not at 题目最初 (even when edited=false because a snapshot base differs from the givens-only puzzle); after 重做 on such a snapshot base, a draft is kept so refresh stays at 题目最初 instead of resurrecting the snapshot. 自动1 (key C; right after 双值): while on, any empty cell whose remaining candidates are exactly ONE digit is filled automatically (naked single), and on classic ALSO any digit with only ONE legal marked candidate position left in a row / column / 3×3 box (hidden single / 区块唯一位置: e.g. digit 9 appears as a candidate in exactly one cell of row 1 → fill that cell with 9); naked singles are filled first (row-major), then hidden singles (rows → columns → boxes, digit 1–9), cascading until stable (same auto-clean as 填数; a lone candidate conflicting with an already-placed peer digit is stale and skipped, and stale marked occurrences never count as a hidden-single position; hidden singles are classic-only because chaos regions may be incomplete); computed from the CURRENT candidate marks (run 全标候选 first for best results — a fully marked board has all true hidden singles); toggle is in-memory per card, 重做 turns it off, each auto batch is one history node; feedback/label notes “含 N 个区块唯一位置” when hidden singles were filled. **自动1 并入触发任务**: when auto1 fills as a CONSEQUENCE of a user operation (e.g. 填数/候选 change while 自动1 is on), the auto batch is merged into that operation's SINGLE timeline node — the node's state becomes operation+auto1 and its label gains a concise suffix, e.g. 填 r4c1=2 → 填 r4c1=2（自动1 44 格·含 4 个区块唯一位置）; one 撤销 undoes the whole task (recorded as 撤销：填 r4c1=2（自动1 44 格·含 4 个区块唯一位置）); feedback says 自动1：填入 …；已并入「填 r4c1=2」任务（撤销一次整步回退）. An explicit C-toggle batch (开启自动1 with fills) or an auto batch with no preceding edit node stays its own 自动1：填入 … node. 双值 auto-follow: a board that already carries white boxes always counts as enabled (even if localStorage says 0); fills/candidate edits re-sync whites and the derived 双色 nets immediately. Legacy assumptions records from older snapshots may still appear — read them as before but new edits no longer create trials.

**Contradiction auto-red (classic; 2026-12-22 evening)** — an EMPTY cell with zero legal digits left after excluding its row / column / 3×3-box values is a dead "no-candidate" contradiction cell. The board automatically paints it with a red rounded frame + soft red fill (light #dc2626 / rgba(220,38,38,.16); dark #f87171 / rgba(248,113,113,.22)); NO text label and no badge — user: UI 能 speak for itself. Derived view only: computed from current values every render, reacts automatically to fills/clears/undo/auto1, never stored in snapshots/stateId/edited/history; legal empty cells that merely lack candidate marks are NOT red (fresh/unmarked boards stay clean); chaos boards skip this check. \`validateSnapshot\` adds \`无合法候选（矛盾）: rNcM（行/列/宫已排除 1–9 全部数字）\` for these cells: so :analyze / 检查 report them, apply cannot introduce new dead cells (pre-existing ones are warnings), and \`sudoku_board backtrack\` skips snapshots containing them and restores the newest error-free classic tag for the current puzzle. A failed trial is still valid exploration: it is allowed in the editor and recorded in the timeline (use 撤销 to record the undo, or click an older block to look back to a clean state — look-back keeps later entries grayed as future steps; a new operation from there discards that future branch).

### Two card families — inspect \`variant\` / \`givens\` / \`clues\` first

- **Chaos construction** (e.g. \`MaEw\`): irregular regions are unknown and must be discovered; 9-colour fills + canonical region borders are rule annotations; outer clue sums live in \`clues\` (including \`second\` layer); tools 填数/候选/颜色/边界/高亮/链/候选色; \`reference/MaEw.json\` (regions + clue sums, no solution) drives validation.
- **Classic Sudoku** (\`"variant":"classic"\`, e.g. \`Mefr\`): fixed 3×3 boxes are drawn automatically; \`givens\` are **locked/read-only** (bold, \`data-sb-given\`; a given's digit also appears in snapshot \`values\`, is never in \`newCells\`, and cannot be filled/cleared/candidate-toggled); tools 填数/候选/着色/高亮/链/候选色/ALS (no 边界; shortcuts Q/W/E/H/L/K/A; R is ignored; ALS tab is always present: builder when no marks, view/clear when marks exist), and **classic 着色 colours are free annotations, ignored as rule claims**; outer clues may be absent (\`clues:null\` → compact no-clue board); \`reference/Mefr.json\` provides 3×3 regions + givens (no solution).
- A classic card can be authored as \`{"id":"Mefr","variant":"classic","title":"…","givens":{"r1c1":5,…}}\` plus optional \`values\` (user fills) / \`candidates\` / \`links\` / \`candColors\`. Snapshots, current-card and sidebar live state carry \`variant\` and \`givens\` when present.

### Annotation layers (not part of \`stateId\`)

- **高亮** (highlight): view-only, not saved in snapshots; ONE shared state (\`highlightDigit\`: 0 off / 1–9 digit / 'xy' candidate-count-2 cells). Clicking a filled cell = clicking that digit's 高亮 button (same state; pressed sync; re-clicking filled cells switches); filling a digit selects that digit; selecting empty cells (single / multi add-or-toggle / drag / long-press) never clears or switches the highlight — it is sticky; only the next highlight button, filling a digit, selecting a filled cell, or 清除/0 changes it; \`Escape\` clears selection/multi only and keeps the highlight; 清除/0 clears highlight + selection. \`XY\` (key X): unfilled cells with exactly 2 candidates → tint + accent ring + both candidate glyphs accent (this is 候选数只剩两个的格 / 双候选格; do NOT call it 双值格). **No selection**: in 填数/候选 modes, pressing 1–9 (or clicking the 1–9 option button) when no cell is selected toggles the shared 高亮 for that digit (the digit button shows pressed; same digit again clears; selection stays empty, board unchanged). 高亮 has 11 options (1–9 + XY + 清除); 双值 is not a highlight option.
- **链 \`links\`**: candidate-to-candidate links drawn with 链 (L) by clicking **candidate glyphs** (the same hit targets as 候选色; no need to pre-select a digit). Endpoints are candidate cells, e.g. \`r1c4:3\`: either two different candidates in the **same cell** or the **same digit** in two peer cells. The toolbar offers explicit **强链 / 弱链 / 自动 / 隐藏 / 清除 / 撤销 / 分组** buttons (7 options; numeric keys 1–6 as before; **7 = 分组** \`link:grouped\`; 撤销 is unified-history undo): strong = bivalue cell (that cell has exactly 2 candidates) OR same-digit conjugate pair in a shared row/column/3×3 box (complete colour group in chaos); weak = any two candidates in the same cell OR same-digit peers. 自动 (default) picks strong if the pair is strong, else weak; explicit 强链 is rejected with an explanation when the pair is not logically strong (weak on a strong pair is allowed). **分组 / Grouped X-Chain (超X链, 2026-12-23)**: \`分组\` is a state toggle (pressed = group-building mode; key 7). Turn it on → click candidate glyphs of the same digit to toggle them in a **draft group** (dashed teal frame around the candidate plates + teal ring on each member + \`组N\` badge; a single member previews as \`组1\`; another digit is rejected with feedback) → press 分组 again with 2+ members to **commit** the draft as one chain endpoint: with no pending source it becomes the pending **grouped source** (accent frame, \`data-sb-link-source="group:<id>"\`); with a source pending it adds a link source→group using the current 强/弱/自动 mode and the source moves to the group. Pressing 分组 with 0/1 members exits grouped mode and discards the draft. Escape cancels the draft/source (links untouched); hide/clear/undo/mode-switch also clear draft state; an invalid grouped link keeps the draft and explains why. Endpoints may be single \`{cell,digit}\` or grouped \`{cells:[...],digit}\` (2+ same-digit cells, sorted; endpoints disjoint; different digits allowed only for single-single same-cell). **Grouped relation**: strong = the two ends are disjoint and together cover ALL candidates of that digit in some shared unit (row/col/box; chaos row/col/same-colour region group) — this enables group↔single / group↔group strong links, e.g. \`组3@r1c4+r1c5\` with \`r1c2:3\` (row 1) or \`r3c5:3\` (box 2); weak = every candidate of one end sees every candidate of the other end (all same-digit peer pairs); strong implies weak, auto picks strong when possible; explicit 强链 is rejected on a weak-only grouped pair; pairs with neither relation are rejected. Link lines attach to the group centroid; group frames sit under the chain lines while member rings + badges + the grouped-source frame sit above candidate digits (pointer-events none, so candidate taps still work). Group frames are teal; group links keep the normal strong-blue / weak-dashed-orange lines. History labels use \`组3@r1c4+r1c5\` (e.g. \`链 强 组3@r1c4+r1c5 — r3c5:3\`). Visuals: strong = solid blue thick, weak = dashed orange; the chain lines + endpoint dots are drawn ABOVE candidate background boxes (colour / 双值 white boxes) but UNDER placed digits and candidate digits. Every candidate also gets a non-persisted FAKE background plate above the chain layer (boxed candidates: a copy of the real box fill minus 1px so the border stays; unboxed candidates: a ~16px square filled with the cell background, plus the highlight tint when the cell is tinted), then the candidate glyphs + hit targets sit on top — so chain lines are cut around every candidate number and never touch/cover it; lines remain visible over cell fills/grid/box lines/frames and in the gaps between candidate plates. **Arc routing around unrelated candidates**: a straight cross-cell chord (or the outward auto-arc for same-cell/short links) that comes within an unrelated candidate's plate clearance is redrawn as a quadratic ARC (Q path, data-sb-link-shape="arc", data-sb-link-avoid="true") bowing around the candidate(s) — the router tries both sides, prefers the roomier side, picks the shallowest clean bow that stays inside the board, and only falls back to the base path (with the fake masks still cutting it) when no clean arc fits. The first endpoint gets a hollow blue source ring drawn AROUND the chosen candidate above the candidate digits (it never covers the digit); clicking the source again cancels; 0/清除 clears all links; an unrelated second candidate simply moves the source there for starting a new chain. **Shape (auto)**: same-cell links (two candidates in one 3×3 mini-grid, often only ~20–41px apart so a straight line is hard to read) are drawn as an **arc** — a quadratic Bézier \`M…Q…\` bowing away from the cell centre; cross-cell links stay straight (\`M…L…\`); any link shorter than 48px would also arc. Each link path carries \`data-sb-link-shape="arc"|"line"\`. **隐藏/显示** (\`link:hide\`, label flips 隐藏 ↔ 显示, \`aria-pressed\` = hidden): view-only — all link lines/dots/source ring are omitted from the board but \`links\` stays in the editor/snapshot (stateId unchanged); hidden is a localStorage view preference (\`sudoku-board:links-hidden:v1\`). Hiding clears the pending source; clicking a candidate in 链 mode auto-shows the links and continues the chain; 清除 / 重做 / a board with 0 links resets to visible. **撤销**: link add/clear are nodes in the unified history — both the chain-tool 撤销 option (numeric key 6) and the shared info-row 撤销 (Z) step back one effective operation (recorded 撤销：… node; restores the previous link set). In the chain tool, a bare pending source with no chain edit on top is cancelled by 撤销 (no history node); otherwise it undoes the last effective node (a chain edit, 清除全部链, or the shared top). There is no separate non-recorded link undo stack. Stored in snapshots/current-card/live/draft as \`links: [{from:{cell,digit}|{cells:[...],digit}, to:{cell,digit}|{cells:[...],digit}, kind:"strong"|"weak"}]\` (grouped endpoints: sorted same-digit cells, 2+; different digits only when both are single and share a cell). Links are annotations, **not** rule claims, and do not change \`stateId\`; stale links whose endpoint candidate is removed/filled are pruned automatically (a grouped link is dropped as a whole if ANY member candidate disappears). The apply op \`link\` (and \`lib/vibe-ops.mjs\` strong/weak validation + diff labels) accepts \`{cell,digit}\` or \`{cells:[...],digit}\` endpoints; grouped strong/weak rules match the client.
- **候选色 \`candColors\`** (候选色 K): per-candidate annotations \`candColors: {r1c2: {"4": "red"}}\` using the standard colour names (blue, magenta, green, orange, yellow, red, purple, grey, lime) plus \`white\` (双值格 white box). Every coloured candidate renders as a **small background-colour box behind the digit** (\`rect[data-sb-cand-box]\` with \`data-sb-cand-box-color\`; glyph \`data-sb-cand-color\`; light theme soft fill + dark ink #16202c; dark theme dark soft fill + light ink #f8fafc; if 高亮 also covers that candidate the glyph keeps ink and the box gets an accent border). \`candColors\` is stored in snapshots/current-card/live, pruned when the candidate is removed, ignored for rule validity, and never changes \`stateId\`. \`双值\` (quick button before 多选, key B; NOT in K): colours **uncoloured** bi-local candidates white — bi-local = the SAME digit has candidates in EXACTLY two cells of a row / column / 3×3 box (chaos: row / column / same-colour group) = conjugate pair, NOT "cell with 2 candidates" (that is XY); candidates that already have another candidate colour are skipped/preserved (never overwritten; feedback reports 保留未覆盖); renders white background boxes (\`data-sb-bilocal-box\` + \`data-sb-bilocal\` dark bold glyph), candidate-level, no whole-cell tint; **auto-follow**: once enabled, board/candidate changes automatically re-sync white boxes (stale whites removed, uncoloured new bi-local candidates get white, candidates with another colour skipped/preserved; preference in localStorage, existing whites count as enabled); second click / B turns auto off and removes all whites, 重做 turns auto off, 清除 clears all candidate colours; independent from 高亮. In user wording, 双值格 means this bi-local rule. \`双色\` (separate tab, key T; NOT in K): **强关系双色着色**, multi-network with 4 colour-vision-friendly preset pairs (夜航蓝/亮黄、深松绿/亮粉、梅紫/嫩绿、中国红/晴空蓝; A deep fill + white ink, B light fill + dark ink; 5.1–8.1:1 pair contrast) and one candidate start per pair (\`twoNets\`); the pair button toggles that net's display (hidden keeps its start; pressed = shown); there is no 清除 button in 双色 — click a pair to hide/show or click its start candidate again to cancel that net; click a candidate to set/cancel/move the active preset's start; the reachable strong-relation component is coloured A/B by sorted BFS; nets are derived from the current candidates on every change (responsive); multiple nets coexist, overlap → later preset wins; isolated/empty → nothing; odd-cycle → 奇环 feedback; K 清除 clears only non-white candidate colours (双色 nets and 双值 whites/auto-follow are preserved); legacy A/B candColors are migrated to \`twoNets\` on load (old blue-orange/green-magenta/purple-yellow ids normalize to the new presets). See the first paragraph for the full interaction.
- On \`:analyze\`, do not report link/candidate-colour annotations as errors; you may validate claimed links (strong = bivalue cell or conjugate pair, weak = same-cell pair or same-digit peers) and candidate colours only as annotations. Remember fill auto-clean removes only the filled digit from peers, so stale candidates can still come from a pasted card/old snapshot or manually added candidates — keep checking stale/impossible candidates. On \`:hint\`, links and candidate colours can be used to understand the user's chain work; do not reveal the solution. Also read snapshot history (unified timeline: nodes labels + current pointer) when present. If the snapshot carries legacy \`assumptions\` (old 假设/试数 record): read it first — a \`contradiction\` entry records the contradiction the user hit (validate/confirm it from the current candidates if asked); an undone trial's board is back at its base and fills/undo/rollback all stay in \`steps\` (they do not cancel); never present an active trial's trial fills as final claims or reveal the solution beyond the asked step.

## Vibe sudoku (Mefr demo): tag/quote with cells → read → verify → apply → new board card

**Input protocol.** Multi-select is **persistent state, not a one-shot marking**: the card does NOT auto-insert any composer quote, does NOT POST a reference and does NOT steal focus; the selected cells + 多选 mode stay selected/highlighted and are saved in the card draft (restored after refresh), in snapshots/current-card/live as optional \`selection\` (cells, row-major) + \`multi\` (boolean), and survive outside clicks and clicking tag buttons; \`apply\` carries them into the new card (never part of \`stateId\`). Explicit Escape or the 多选 toggle clears; Escape also drops the persisted draft ui. Ctrl/Cmd+click and Shift+click are pure selection gestures: they never toggle the 多选 button state (off stays off) and never switch the highlighted digit; long-press enters 多选 on touch. Any actual highlight-digit switch by any means cancels the multi-select boxes (2+ cells or 多选 on → selection clears; the 多选 button state itself is not changed; plain single selection with 多选 off stays). When the user then clicks 记录 / 分析 / 提示, the inserted tag carries the marked cells only for a real 2+ selection: \`@Mefr#<stateId>:analyze[r2c1,r2c8]\` (cells sorted row-major; no/single selection → plain \`@Mefr#<stateId>:analyze\`). A single selected cell while 多选 is on keeps the plain tag, but \`snapshot.selection\` still records it (as does \`multi:true\`); a plain single-cell click with 多选 off is transient. The Host snapshot for that stateId is the key board; the tag cells are the user's selection. A legacy selection quote \`[cells@<puzzle>#<stateId>]\` (possibly \`> [...]\` Markdown blockquote) is still accepted when present as a **vibe reference** — its cells are the selection and the stateId pins the board — and reference files under \`references/<stateId>.json\` or the key snapshot \`snapshots/<stateId>.json\` are both accepted sources (lightweight reference files only point at snapshots/**; full \`state\` is kept only for vibe base/undo/live selections not in the key store). Existing plain \`@<puzzle>#<stateId>:record|analyze|hint\` snapshots keep their meaning.

**Reading.** With a tag-with-cells (or a selection quote), call \`sudoku_board({action:"reference", id:"<stateId or whole tag/quote>"})\` to get \`selection\` + \`state\`; **do not** substitute the right-sidebar live state or an older snapshot. **Precedence**: for a tag-with-cells, a plain tag or a bare stateId, the **key snapshot** \`snapshots/<stateId>.json\` is the current board (a same-stateId selection reference can carry older annotations, e.g. a pre-migration A/B net instead of the current \`twoNets\`); only a legacy \`[cells@Puzzle#stateId]\` quote prefers its selection reference (the board as it was when the cells were selected). \`selection\` = cells written in the tag/quote (authoritative); for a tag without cells / bare stateId: snapshot.selection if present, else reference selection (a legacy quote uses reference selection first). Snapshots/live/current states also carry the persistent \`selection\` + \`multi\` state (2+ cells, or 多选 on with 0/1 cell; plain single-cell clicks with 多选 off are not persisted); a plain tag may therefore still have \`snapshot.selection\` (e.g. 多选 on with one marked cell), while the tag itself only carries cells for 2+. Apply the same precedence when passing \`base\` (pass the whole tag, or \`args.selection\`): never apply onto a stale selection reference just because it shares the stateId. If there is no tag/quote, call \`sudoku_board({action:"current"})\` for the latest card/sidebar state (the latest card syncs one-way to \`/sudoku-board/live\`; sidebar keeps using \`sidebar\`). If neither snapshot nor reference exists for the stateId (e.g. pruned by retention), tell the user to click a tag button on the card again instead of guessing the board.

**Vibe vs. proof.** \`vibe proof\` has a kernel that decides a formal step; here the user's **instruction** and a **derived deduction** are different:
- A direct instruction ("填 r5c9=5", "把所选格的候选 3 删掉", "把选出这 3 格染绿", "画一条强链…") → apply it with \`apply\`; hard validation (givens locked, values 1–9, duplicate values in row/column/3×3 box, valid cells/colours/links) still applies; stale candidates are warnings, not blockers.
- A **technique/derivation** (e.g. "使用三剑鱼、组成了三数对（排除其它格子候选数）") → first verify it against the **current** candidates (technique names are user vocabulary; never trust the name alone; e.g. check the fish/triple cells actually restrict the digit as claimed). The foreground fast path handles matched quote+technique turns before you (see below); if the turn reaches you, it fell back (e.g. unmatched/unsupported/question/selection mismatch), so verify against the current candidates. For named sudoku.coach techniques run the local deterministic script first: \`node dsh/plugins/sudoku-board/scripts/techniques.mjs match --text "<full user message including the quote>" --json\` — it loads the quoted reference, resolves 中文/English names (三剑鱼→Swordfish, 三数对→Naked Triple, X-Wing/X翼（二阶鱼）, 剑鱼（三阶鱼）, 摩天楼结构, Y翼/XY-Wing, W翼, BUG+1 …), verifies them on the current candidates and returns \`{matched, matchedTechniques, unmatchedTechniques, unsupportedTechniques, eliminations, placements, patternCells, ops, explanation, warnings}\`. The script accepts both tag-with-cells and legacy quotes in \`--text\`; it loads \`references/<stateId>.json\` (pointer or full state) or falls back to \`snapshots/<stateId>.json\`, and uses the cells in the tag/quote (else the saved selection) as the authoritative selection. If it does not hold, explain which cell/unit/candidate breaks it and make **no** board change. If it holds and returns non-empty \`ops\`, call \`apply\` with the returned ops / eliminations (and optionally \`candColor\` to mark the pattern cells) and cite the reason briefly. **If \`matched:true\` but \`inert:true\` (or \`ops\` is empty), the selected cells do form a valid pattern but there is nothing to eliminate/place (e.g. a closed naked triple whose units have no other candidates): reply that the technique holds, state which units/other cells have no candidates to remove, and make NO board change — do not call apply and do not invent eliminations.** This is different from \`matched:false\` (the named pattern does not hold). For catalog-only names (AIC, 3D Medusa, WXYZ-Wing, Empty Rectangle, UR type 3–5, forcing chains) the script returns \`unsupportedTechniques\` → verify manually or fall back to the model. Selection is authoritative: a pattern that exists elsewhere but not on the selected cells is reported as \`matched:false\` with \`foundElsewhere\`.
- Do not silently change the board for a question ("为什么/怎么推/下一步/能不能"); hints/explanations are text only unless the user asks you to act. A hypothesis ("假设这格是 3") is P0 read-only reasoning — do not write it into the board; offer to test it if the user wants.
- Never reveal the complete solution or unfilled digits beyond the specific step/technique/eliminations asked for. Keep "下一步/提示" to one logical step.

**Applying.** Call \`sudoku_board({action:"apply", base:"<stateId from the quote or current>", ops:[...], meta:{intent, technique, selection, label}})\`. The persistent multi-selection state (\`selection\`/\`multi\` from the base tag/reference/state) is carried into the new card, current-card and live state; it never changes \`stateId\` or validation.
- \`ops\` (non-empty array; every op is validated before anything is written):
  - \`{op:"fill", cell:"r5c9", digit:5}\` — fills; auto-removes that digit from peer candidates (classic row/column/3×3 box; chaos row/column/same-colour region group).
  - \`{op:"candidate", cell, digit, on:true|false}\` — add/remove one candidate (cannot add to a filled cell; clear it first).
  - \`{op:"addCandidates"|"removeCandidates", cells:[...], digits:[...]}\` — bulk; \`removeCandidates\` is what technique eliminations use.
  - \`{op:"clearCell", cells:[...]}\` — clears values + candidates of non-given cells.
  - \`{op:"autoCandidates", mode:"fill"|"replace"}\` — deterministic legal candidates from placed digits; \`replace\` overwrites manual candidates (mention it if used).
  - \`{op:"cleanCandidates"}\` — drop candidates that conflict with placed digits / sit on filled cells.
  - \`{op:"color", cells, color:"green"|""}\` — cell fill colour (classic: free annotation; chaos: rule annotation), names: blue/magenta/green/orange/yellow/red/purple/grey/lime, \`""\` clears.
  - \`{op:"candColor", cell, digit, color:"red"|"blue"|...|"white"|""}\` — per-candidate colour (rendered as a background-colour box; \`white\` = 双值格 white box; candidate must exist; "" clears).
  - \`{op:"link", from, to, kind:"auto"|"strong"|"weak"}\` — candidate link; each endpoint is single \`{cell,digit}\` or grouped \`{cells:[...],digit}\` (2+ same-digit cells, Grouped X-Chain 超X链; endpoints disjoint; same digit for any grouped/different-cell link). Single↔single: same cell two digits (bivalue strong / weak) or same digit in peer cells (conjugate strong / peer weak). Grouped: strong iff the two ends together cover ALL candidates of that digit in some shared unit (row/col/box; chaos row/col/same-colour region group); weak iff every candidate of one end sees every candidate of the other end; strong implies weak. \`auto\` picks strong if possible else weak; explicit \`strong\` is rejected with a reason when not strong (grouped error says 分组强链要求…); \`clearLinks\` / \`clearCandColors\` clear.
  - \`{op:"restore"}\` — with \`base\` = the previous state's stateId, restores that board (undo); see \`undoStateId\` in the result.
- \`meta\` is for provenance (e.g. \`{intent:"eliminate", technique:"swordfish", selection:["r3c1","r3c2","r3c3"], label:"三剑鱼/三数对"}\`); it does not affect validation.
- Result: \`{ok, changed, stateId, tag, undoStateId, diff, changes, warnings, errors, card, cardFence}\`. If \`ok:false\` → nothing was written; explain the errors (e.g. duplicate digit / locked given / invalid op) and do not retry with a hand-made card. If \`warnings\` mention stale candidates or pre-existing board issues, mention them briefly. If \`changed:false\`, no card is returned; answer in text.
- **Output form** when \`changed:true\`: short reason + **\`cardFence\` verbatim** (a \`sudoku-board\` fence for the new state; it becomes the latest card; old cards stay in history; never hand-write the 81-cell JSON). The new card's stateId/tag is computed by the Client from the card, matching \`stateId\` in the result. User continues editing/selecting on the new card. The Host also mirrors the new state into \`current-card.json\`, sidebar live and \`/live\`, so the right sidebar AUTO-FOLLOWS the new board (it polls current-card every ~1.2s and adopts the new updatedAt; see the sidebar section; old pre-follow tabs need one refresh).
- **Undo**: to undo the last vibe change, call \`apply\` with \`base\` = \`undoStateId\` from the previous result and \`ops:[{"op":"restore"}]\` (or \`base\` = the old stateId from the quote); it returns the restored card. A plain "撤销/回到上一步" from the user right after an apply should use this. Existing \`backtrack\` still scans only record/analyze/hint tag snapshots (vibe states are not tag snapshots) — if the user asks to go back to a saved tag, use backtrack as before.
- **Foreground sudokuagent fast-think path (live)**: the Host intercepts high-confidence Sudoku turns in \`llm/stream\` and answers them locally **without calling the model**. The current session auto-enables once it has Sudoku state (live/sidebar/reference); other sessions (including subagent sessions without Sudoku state) are not intercepted. Toggle per session with \`/sudoku-fast-think on|off|status\`, or the \`sudoku_fast_think\` tool (\`status\` / \`explain\` / \`log\` / \`enable\` / \`disable\`); decisions are logged to \`~/.dsh/state/sudoku-board/fast-think-log.jsonl\` (mode fast / fallback / error, why, ms, stateIds). Fast-handled turns: (a) selection quote or tag-with-cells + recognised technique name where the script returns \`matched:true\` → local apply + short reason + new card fence; \`inert:true\` → text-only "成立，但无可排除项，盘面不变"; if some named techniques match and others don't (e.g. 三剑鱼+三数对 where only 三数对 holds), the matched ops are applied and the unmatched name is reported as 未命中; if a named technique is catalog-only/unsupported, or nothing matched, or the pattern is on other cells than the selected cells, the turn **falls back to you**; (b) short built-in commands: 清理失效候选 / 全标候选 / 重标候选 / 填 rNcM=d / 删除所选候选 d (quote required) / 撤销 / 下一步 (strict single only, hint only, no fill) / 检查 (no apply). Write-command validation failures are explained locally (no fallback). If you receive a turn, the fast path did not handle it (question/long prose, unmatched/unsupported technique, selection mismatch, missing snapshot/reference, no simple single, apply failed on technique, ambiguous undo, or fast-think off) — verify with the script and act normally. **Do not claim a fast path answered a turn unless \`sudoku_fast_think log\` / fast-think-log shows it**; if a user asks to "remember/fix this phrase as fast thinking", say built-in fast commands + techniques are live, while learned recipes/self-evolution (P2) are still on the roadmap.
- Worked example: user multi-selects r3c1,r3c2,r3c3, clicks 分析 (tag \`@Mefr#<id>:analyze[r3c1,r3c2,r3c3]\`) and types "使用三剑鱼、组成了三数对（排除其它格子候选数）" → normally the **fast path** verifies and applies the matched technique locally (and reports an unmatched name) before you; if you receive the turn, it fell back → \`reference\` with that tag/stateId → verify candidates → if valid \`apply\` with \`removeCandidates\` for the true eliminations + optional \`candColor\` on pattern cells → reply "三剑鱼成立：…；排除 r2c4:5、r5c5:5" + \`cardFence\`. If not valid → "不成立：…（例如列/宫还多一个候选位置）" and no card. A legacy message with \`> [r3c1,r3c2,r3c3@Mefr#<id>]\` works the same way.

## Technique script for fast-think (sudoku.coach catalog)

\`lib/techniques.mjs\` (pure ESM, no deps) + CLI \`scripts/techniques.mjs\` implement the sudoku.coach tutorial techniques with official English + 简体中文 names and aliases (catalog: \`lib/techniques-catalog.mjs\`; docs: \`docs/sudoku-coach-techniques.md\`). Commands:

- \`node scripts/techniques.mjs list [--text <query>] [--json]\` / \`show <name>\` — browse 47 techniques with EN/中文 names, aliases, tier, tutorial URL, detector status.
- \`node scripts/techniques.mjs resolve "<sentence>" [--json]\` — which technique names/aliases occur in a vibe sentence (longest match; generic "排除" is not 排除法).
- \`node scripts/techniques.mjs match --text "<message>" [--ref <stateId> | --state <file|-> | --current] [--selection ...] --json\` — fast-think entry point. A tag-with-cells \`@Puzzle#stateId:analyze[cells]\` or a legacy quote \`[cells@Puzzle#stateId]\` in --text auto-loads \`references/<stateId>.json\` or \`snapshots/<stateId>.json\` and its selection; it returns matched/unmatched/unsupported techniques, eliminations, placements, patternCells, \`ops\` (ready for \`apply\`), explanation and warnings. Selection is authoritative (best-covering patterns only; an instance elsewhere → \`matched:false\` + \`foundElsewhere\`). \`inert:true\` means the selected cells form a valid pattern with nothing to eliminate/place → \`matched:true\`, \`ops:[]\`; explain it holds but is closed and make no board change. Without a selection / in \`find\`, inert patterns are not reported (only active patterns); \`ops\` is empty when nothing matched.
- \`node scripts/techniques.mjs detect <name> --ref <stateId> --json\` — run one technique (all matches or selection-filtered).
- \`node scripts/techniques.mjs find --ref <stateId> --json\` — run every implemented detector (hints/overview; not a full solver).

Implemented detectors: last-digit, hidden/naked single (+ hidden-single box/line), hidden/naked pair/triple/quad, hidden-groups, locked candidates (pointing/claiming), X-Wing / Swordfish / Jellyfish, Finned/Sashimi X-Wing/Swordfish/Jellyfish, Skyscraper, Two-String-Kite, Crane, Simple Coloring, X-Chain, XY-Chain, Y-Wing (XY-Wing), XYZ-Wing, W-Wing, Unique Rectangle Type 1/2 (+ generic), BUG+1. Catalog-only (resolved by name, no deterministic detector yet → \`unsupportedTechniques\`, fall back to model/manual): Empty Rectangle, WXYZ-Wing, UR type 3–5, 3D Medusa, AIC, Forcing Chains/Nets, Nishio, Disjoint Groups. This script is the verification engine behind the live sudokuagent fast path: matched quote+technique turns are applied locally and you won't receive them; unmatched/unsupported/selection-mismatch/question turns fall back to you. Classic 9×9 only; chaos boards are rejected with a clear reason. Candidate marks are preserved as-is; stale candidates are reported as warnings (\`--clean\` removes them). \`--auto missing|all|none\` controls filling missing candidate marks (default: fill missing cells with legal candidates).

Example (real card): \`match --text "> [r4c8,r5c8@Mefr#369e2254] 使用三剑鱼、组成了三数对（排除其它格子候选数）" --json\` → matched Naked Triple (\`显性三数组\`: r4c8,r5c8,r6c8 = [1,8,9]) → eliminates r1c8:8, r1c8:9, r2c8:9, r8c8:9; Swordfish (\`剑鱼（三阶鱼）\`) is reported unmatched. Only apply the matched technique's ops and say which named technique did not hold.

## Right sidebar "数独" (same interactive editor)

The right-sidebar tab (title **数独**, formerly "数独 · MaEw") is the **same interactive \`sudoku-board\` editor** — NOT the old sudoku.coach website mirror and no \`sudoku_live\` tool. It starts from the Host's current card (\`GET /sudoku-board/current-card\`: \`~/.dsh/state/sudoku-board/current-card.json\`, else newest snapshot converted, else plugin seed; conditional GET: \`ETag\`/\`If-None-Match\` → 304, \`?since=<updatedAt>\` → tiny \`{ok:true,unchanged:true,updatedAt}\`, 200 keeps \`ok/card/source/updatedAt\`) and auto-syncs its live marks to \`~/.dsh/state/sudoku-board/sidebar.json\` (per-session \`sidebar-<sessionId>.json\`; heartbeat while open; read back via \`GET /sudoku-board/sidebar?sessionId=\` or \`GET /sudoku-board/live?sessionId=\`, both with the same ETag/304/\`?since\` support and the legacy \`ok/source/sessionId/at/ageMs/state\` fields). Its 记录/分析/提示 buttons save snapshots and insert the same tags into the composer. **Current-card precedence (2026-12-22 night fix; 2026-12-23 all tag buttons sync)**: GET /current-card returns the existing \`current-card.json\` card (source \`state\`) and only falls back to the newest tag snapshot converted to a card when no current-card file exists (a newer \`latest.json\` alone never overrides an existing current-card). **All three tag buttons — 记录/分析/提示 — are 存档 + 同步当前盘: POST /snapshot explicitly rewrites current-card + sidebar/live mirrors from the saved snapshot, so other devices' sidebars auto-follow within ~1.2s; chat-card tag clicks and other sidebars adopt, while the recording sidebar ignores its own self-caused updatedAt change once to keep its local timeline.** The old rule (tag snapshots never override current-card) now applies only to GET fallback and non-tag writes. This is essential because the sidebar polls GET /current-card and auto-follows updatedAt changes: if tag snapshots won, clicking 记录/分析/提示 would remount the sidebar, discard its timeline/history, and turn the saved snapshot (with user progress) into the new base card. **Auto-follow (2026-12-22 night)**: while open, the sidebar polls GET /sudoku-board/current-card every ~1.2s; when current-card.updatedAt changes (chat-side apply / backtrack / fast-think apply / POST current-card), it adopts that card — BoardCard remounts via the updatedAt key and all derived overlays (双值 white boxes, 双色 nets) recompute from the adopted candidates. The sidebar's own edits only POST /sudoku-board/sidebar and never touch current-card, so polling does NOT clobber local edits or draft/timeline; a local edit is replaced only when a server-side current-card update actually arrives (server authoritative). Old tabs loaded before this change need one refresh to get auto-follow. 多选/selection is persistent in the sidebar too: outside clicks/blur keep an active 多选 mode, multi-selection or highlight (plain single-cell selection still clears on outside click, like the card); the draft saves \`ui: {selection, multi}\` under the sidebar draft scope, so refresh/current-card adoption restores it when the base stateId matches; new cards from apply carry \`selection\`/\`multi\` in the card spec.

- **No card tag in the user's message, but they ask about their current board / where they are stuck / what to do next**: call \`sudoku_board({"action":"sidebar"})\` first (files fallback: \`sidebar.json\`, \`sidebar-<sessionId>.json\`). It returns the live \`state\` (\`values\`, \`valuesText\`, \`candidates\`, \`colors\`, \`fills\`, \`borders\`, \`links\`, \`candColors\`, \`summary\`, \`edited\`, \`originalTag\`, \`stateId\`; classic states also carry \`variant\`/\`givens\`). If no sidebar state exists yet, tell the user to open the right-sidebar tab "数独" (or edit a chat card). Say which state you reasoned from (sidebar live stateId). Do not ask the user to copy the board.
- The sidebar state is live/unconfirmed marks, not a tag snapshot; treat it as the user's current work. \`edited\` / \`originalTag\` show whether it differs from the base card.
- The sticky pinned board in chat is an **in-place editor view** of the **latest** chat card: tapping a cell opens the same toolbar inside the overlay, edits update that card's marks/tag (same state and snapshots), and the overlay's 记录/分析/提示 buttons save/insert tags without scrolling back; it is not a separate state. Only the latest card pins.

## When a user message contains a card tag

- A tag may carry the cells the user multi-selected when clicking the button: \`@Mefr#<stateId>:analyze[r2c1,r2c8]\`. Parse those cells as the user's selection (and pass the whole tag as \`reference\` / \`base\` or \`--text\` to the script). The board is still resolved by \`stateId\` from the snapshot/reference; the cells are not rule data.
- The snapshot is the source of truth — **not** the original card fence and **not** the right-sidebar live state. Read it with \`sudoku_board({"action":"latest"})\` or \`sudoku_board({"action":"snapshot","id":"<stateId>"})\`, or \`reference\` with the tag so the cells come along; the same JSON is on disk at \`~/.dsh/state/sudoku-board/snapshots/<stateId>.json\`, latest at \`~/.dsh/state/sudoku-board/latest.json\`, history at \`~/.dsh/state/sudoku-board/history.jsonl\` (compact index; entries include \`cells\` when the tag had multi-selected cells). For tags/bare stateIds the key snapshot at \`snapshots/<stateId>.json\` is the current board (references with the same stateId may hold older annotations/selection); the snapshot also keeps \`selection\` when the tag was clicked with 2+ cells. Snapshots contain \`values\`, \`valuesText\`, \`candidates\`, \`colors\`, \`borders\`, \`clues\`, optional annotation layers \`links\` / \`candColors\` / \`twoNets\` / \`als\` / \`history\` (unified timeline record {nodes:[label,...], current}; in-memory snapshots are not stored) / legacy \`assumptions\` (old 假设/试数 trial record: \`status\`, \`start\`, append-only \`steps\` incl. fill + undo/rollback + contradiction events, \`base\` while active; active trial fills are in \`values\`), \`summary\`, \`edited\`, \`originalTag\`, optional \`selection\` (when tagged with 2+ cells), and for classic cards \`variant\` / \`givens\`, etc. If the snapshot for the tag's \`stateId\` is missing, tell the user the snapshot wasn't received (or aged out of retention) and ask them to click a tag button again; do not quietly reason from the unedited card.
- **Bounded key-state store** (\`~/.dsh/state/sudoku-board\`): \`snapshots/\` holds canonical key boards (one full state per stateId, max **40**, only states referenced by retained history + latest/backtrack anchors); \`history.jsonl\` is a compact tag-click index (max **120** lines, no board bodies); \`references/\` holds selection pointers (max **8**; \`state\` body only for vibe base/undo/live selections not in the key store, otherwise \`stateRef\` points at \`snapshots/<stateId>.json\`); live/sidebar working caches are unchanged, per-session \`live-<session>.json\` / \`sidebar-<session>.json\` keep newest **8**; \`vibe-log.jsonl\` / \`fast-think-log.jsonl\` keep last **100** lines. Cleanup runs at plugin load, after snapshot/apply writes and on a throttled live/sidebar write; call \`sudoku_board({"action":"cleanup"})\` (or \`node dsh/plugins/sudoku-board/scripts/cleanup.mjs [--dry-run] [--json]\`) for an explicit prune/compaction report. Old tags beyond retention are no longer resolvable — that is expected.
- \`:record\` (记录): a history record **and the shared-current-board sync**. The Host has already saved the snapshot, appended \`history.jsonl\`, and rewritten \`current-card.json\` + sidebar/live mirrors from the recorded state (source of the sync; other devices' right sidebars auto-follow within ~1.2s; the recording sidebar itself keeps its local timeline via a self-sync guard). The editor timeline is not carried into current-card (snapshot/latest keep the history labels). Acknowledge the id, stateId/summary, what changed, and that it is synced as the current board; do not start analyzing or hinting unless asked. (分析/提示 work the same way: every tag-button click saves + syncs current-card before the tag reaches you.)
- \`:analyze\` (分析): check the user's marks for logical validity / invalid deductions. If the user states a deduction, check each step against the snapshot. Report what is valid and what is not; **do not reveal the puzzle's solution or unfilled digits**.
  - **Classic**: every given still matches \`givens\` (and none was erased); filled digits 1–9 never repeat in a row, column or 3×3 box; candidates never sit on a filled cell and never contain a digit already placed in the same row/column/3×3 box (stale/impossible); candidate sets aren't narrowed past what the current marks/box sums allow. Colour groups / borders are annotations only — do not treat them as region claims or report them as errors.
  - **Chaos (MaEw)**: check digit duplicates in rows, columns and regions; digits contradicting the 40 outer clue sums (including second-layer clues when fully determined); candidates that include an already-placed peer digit (row/column/region/same colour group) or other impossible candidates; borders that are not canonical region boundaries; colour groups crossing regions or exceeding 9 cells. Use \`reference/MaEw.json\` for canonical regions + clue sums.
- \`:hint\` (提示): derive the next logical step from the snapshot's current marks, using the workspace rules/solver (the \`sudoku-coach\` skill and solver files). Classic → standard Sudoku rules (rows/columns/3×3 boxes/givens); chaos → rules + clues + discovered regions. Give a short hint or one next deduction; do not read out the stored solution. Say which tag/stateId you reasoned from. (Like \`:record\`, a 提示 click already saved the snapshot AND synced current-card/sidebar/live; same for \`:analyze\`.)

## 回溯 — return to the most recent error-free board

When the user says something like **"回到之前没错误的盘面" / "回溯" / "回到上一个正确的盘面" / "退回到没出错的时候"** (go back to a previous error-free board): call \`sudoku_board({"action":"backtrack"})\` directly. The Host picks the **current puzzle** (newly written current-card → else newest tag snapshot's puzzle → else sidebar seed) and scans only that puzzle's tag snapshots of types \`record\` / \`analyze\` / \`hint\` (from \`history.jsonl\` / \`snapshots/\`, newest first), validates each board for errors, picks the **most recent error-free** snapshot, and restores it as the live board: it rewrites \`current-card.json\` + the right-sidebar live state (\`sidebar.json\` / \`sidebar-<sessionId>.json\`) so the sidebar loads that board after a page refresh. Newer broken tags are skipped and reported with their errors; the restore does not use the API solution. Classic validation checks givens unchanged + row/column/3×3 box duplicates + stale candidates (ignores colour/border annotations); chaos validation adds clue sums, canonical region borders and colour groups. Snapshots of other puzzles are never auto-selected.

- If the user message contains a **specific tag** (plain or with cells, e.g. \`@MaEw#<stateId>:record\` / \`@Mefr#<stateId>:analyze[r2c1,r2c8]\`) and asks to return to that board, call \`sudoku_board({"action":"backtrack","id":"<tag>"})\`; it validates that snapshot (of that tag's puzzle) and refuses to restore it if it has errors. The restored board keeps its marks; the tag cells are not a saved selection after restore. Only snapshots still retained (max 40 key states) can be restored.
- Use \`"dryRun":"true"\` to only inspect which tag would be chosen and why others are skipped, without restoring.
- Report: the chosen tag/ref, stateId, summary (e.g. 12/81 · 28 candidates · 24 borders), which newer tags were skipped and why (short), and that the right sidebar auto-follows the restored \`current-card\` within ~1.2s on the new client (old pre-follow tabs need one refresh; an old tab can keep heartbeating its previous state to /sidebar for a moment, but current-card is authoritative and the following sidebar re-syncs it). Do not use the current sidebar state as the source for a backtrack if it is broken; the Host already picks the latest error-free saved tag.
- Only do this when the user asks to go back / backtrack; do not silently roll back on ordinary analysis or hint turns.`

function sendJson(res, status, value, extraHeaders) {
  const headers = Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, extraHeaders || {})
  res.writeHead(status, headers)
  res.end(JSON.stringify(value))
}

/* ---- P3: conditional GET helpers (ETag / If-None-Match → 304; ?since= → tiny body) --- */
function etagOfText(text) {
  return '"' + createHash('sha1').update(String(text)).digest('hex').slice(0, 16) + '"'
}

/**
 * JSON response with conditional-GET support:
 *   - `ETag` is derived from `opts.etagSource` (default: the serialized body); a matching
 *     `If-None-Match` returns **304** with an empty body (no JSON serialization work for
 *     the client to do).
 *   - `?since=<version>` equal to `opts.version` returns the tiny `{ok:true, unchanged:true,
 *     updatedAt}` instead of the full card/state.
 *   - Otherwise the exact legacy response fields are returned unchanged (plus `ETag`).
 */
function sendConditionalJson(req, res, value, opts) {
  const options = opts || {}
  const etag = etagOfText(options.etagSource !== undefined ? options.etagSource : JSON.stringify(value))
  const headers = req.headers || {}
  const inm = String(headers['if-none-match'] || '')
  const ims = String(headers['if-modified-since'] || '')
  const since = String(options.since || '')
  const version = String(options.version || '')
  const versionMs = Date.parse(version || '')
  const metaHeaders = { etag }
  if (Number.isFinite(versionMs) && versionMs > 0) metaHeaders['last-modified'] = new Date(versionMs).toUTCString()
  if (inm) {
    const tags = inm.split(',').map((part) => part.trim()).filter(Boolean)
    if (inm.trim() === '*' || tags.indexOf(etag) >= 0) {
      hostStats.conditionalHits += 1
      res.writeHead(304, Object.assign({ 'cache-control': 'no-store' }, metaHeaders))
      res.end()
      return
    }
  } else if (ims && Number.isFinite(versionMs) && versionMs > 0) {
    // If-Modified-Since fallback (HTTP-date, second precision): unchanged when the
    // resource version is not newer than the client's timestamp.
    const imsMs = Date.parse(ims)
    if (Number.isFinite(imsMs) && Math.floor(versionMs / 1000) <= Math.floor(imsMs / 1000)) {
      hostStats.conditionalHits += 1
      res.writeHead(304, Object.assign({ 'cache-control': 'no-store' }, metaHeaders))
      res.end()
      return
    }
  }
  if (since && version && since === version) {
    hostStats.unchangedHits += 1
    sendJson(res, 200, { ok: true, unchanged: true, updatedAt: version }, metaHeaders)
    return
  }
  if (inm || ims || since) hostStats.conditionalMisses += 1
  sendJson(res, 200, value, metaHeaders)
}

function sameOrigin(req) {
  const headers = req.headers || {}
  const origin = headers.origin
  if (origin) {
    try { return new URL(origin).host === headers.host } catch { return false }
  }
  const site = headers['sec-fetch-site']
  if (site) return site === 'same-origin' || site === 'same-site'
  return true
}

function readBody(req) {
  return new Promise((resolveBody, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) { reject(new Error('body too large')); req.destroy(); return }
      chunks.push(chunk)
    })
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function ensureDir(dir) {
  try { mkdirSync(dir, { recursive: true }); return true } catch { return false }
}

function normalizeStateId(raw) {
  const text = String(raw || '').trim()
  // Accept plain 8-hex, legacy @id#hex:record tags, tag-with-cells
  // (@Mefr#hex:record[r2c1,r2c8]) and selection quotes ([r2c1@Mefr#hex]).
  const m = /#([0-9a-f]{8})(?::(?:record|analyze|hint))?(?:\[[^\]]*\])?$/.exec(text)
  if (m) return m[1]
  if (/^[0-9a-f]{8}$/.test(text)) return text
  const anywhere = /#([0-9a-f]{8})(?![0-9a-f])/.exec(text)
  return anywhere ? anywhere[1] : ''
}

function readJson(file) {
  try {
    const value = JSON.parse(readFileSync(file, 'utf8'))
    return value && typeof value === 'object' ? value : null
  } catch {
    return null
  }
}

/* ---- P3: state write layer + runtime stats ----------------------------------------- */
export const HOST_IDLE_CLEANUP_MS = 1500
const hostStats = {
  writes: 0,
  skippedWrites: 0,
  atomicWrites: 0,
  conditionalHits: 0,
  unchangedHits: 0,
  conditionalMisses: 0,
  cleanupRuns: 0,
  cleanupScheduled: 0,
  cleanupFlushed: 0,
  cleanupSkipped: 0,
}
/** Copy of the Host runtime counters (writes / dedupe / conditional GET / cleanup). */
export function hostRuntimeStats() { return Object.assign({}, hostStats) }
export function resetHostRuntimeStats() { for (const key of Object.keys(hostStats)) hostStats[key] = 0 }
let writeSeq = 0

/**
 * Atomic + content-deduped state write: skip when the target already holds exactly this
 * text; otherwise write `${file}.tmp-${pid}-${seq}` in the same directory and rename it
 * over the target (readers never observe a partially written JSON file). Throws on error
 * (temp file cleaned up) — callers keep their existing try/catch error responses.
 */
function writeStateText(file, text) {
  const body = String(text)
  try {
    if (existsSync(file)) {
      let current = null
      try { current = readFileSync(file, 'utf8') } catch { current = null }
      if (current === body) { hostStats.skippedWrites += 1; return false }
    }
  } catch { /* fall through to write */ }
  if (!ensureDir(dirname(file))) throw new Error('cannot create state directory')
  const tmp = file + '.tmp-' + String(process.pid) + '-' + String(++writeSeq)
  try {
    writeFileSync(tmp, body)
    renameSync(tmp, file)
  } catch (error) {
    try { unlinkSync(tmp) } catch { /* ignore */ }
    throw error
  }
  hostStats.atomicWrites += 1
  hostStats.writes += 1
  return true
}

/** JSON variant: pretty 2-space + trailing newline (same bytes as the legacy writers). */
function writeStateJson(file, value) {
  return writeStateText(file, JSON.stringify(value, null, 2) + '\n')
}

/** Batch write: dedupe by path (last wins), then atomic-write each changed file. */
function writeStateFiles(entries) {
  const byPath = new Map()
  for (const entry of entries || []) {
    if (entry && entry.file) byPath.set(entry.file, entry.text)
  }
  let written = 0
  for (const [file, text] of byPath) {
    if (writeStateText(file, text)) written += 1
  }
  return written
}

/**
 * Single live-state write channel (P3): POST /sidebar and POST /live both land here.
 * One record shape per kind, one atomic batch of [per-session file, global mirror].
 * (Kept per-session + global because readers fall back across sessions.)
 */
let liveStateSigCache = new Map()
function sameLiveStateOnDisk(existing, sessionId, state, isSidebar) {
  if (!existing || !existing.state || existing.sessionId !== sessionId) return false
  if (isSidebar) { if (existing.source) return false } else if (existing.source !== 'card') return false
  try { return JSON.stringify(existing.state) === JSON.stringify(state) } catch { return false }
}

function persistLiveState(kind, rawSession, state, now) {
  const isSidebar = kind === 'sidebar'
  const fallback = isSidebar ? 'sidebar' : 'card'
  const sessionId = typeof rawSession === 'string' && rawSession !== '' ? rawSession.slice(0, 120) : fallback
  const record = isSidebar
    ? { sessionId, at: now, state }
    : { sessionId, at: now, source: 'card', state }
  const text = JSON.stringify(record, null, 2) + '\n'
  const perSession = isSidebar ? sidebarFileFor(sessionId) : liveFileFor(sessionId)
  const globalFile = isSidebar ? SIDEBAR_FILE : LIVE_FILE
  // P3 disk dedupe (works across restarts / fresh module instances): if the target
  // already holds the same state for the same session, do not rewrite it (keep its
  // original `at`, so a fresh tab's identical first POST is a no-op). If only one of
  // [per-session, global] matches, only the other one is written.
  const existingPer = perSession ? readJson(perSession) : null
  const existingGlobal = readJson(globalFile)
  const skipPer = Boolean(perSession && sameLiveStateOnDisk(existingPer, sessionId, state, isSidebar))
  const skipGlobal = sameLiveStateOnDisk(existingGlobal, sessionId, state, isSidebar)
  if (skipPer) hostStats.skippedWrites += 1
  if (skipGlobal) hostStats.skippedWrites += 1
  const entries = []
  if (perSession && !skipPer) entries.push({ file: perSession, text })
  if (!skipGlobal) entries.push({ file: globalFile, text })
  writeStateFiles(entries)
  // Response/record: keep the existing persisted record when this POST was a no-op.
  if (skipPer && skipGlobal) return existingPer || existingGlobal || record
  return record
}

function listSnapshots() {
  try {
    return readdirSync(SNAPSHOT_DIR)
      .filter((name) => /^[0-9a-f]{8}\.json$/.test(name))
      .map((name) => name.slice(0, 8))
  } catch {
    return []
  }
}

function loadSnapshot(stateId) {
  return readJson(join(SNAPSHOT_DIR, stateId + '.json'))
}

function loadLatest() {
  const latest = readJson(LATEST_FILE)
  if (latest) return latest
  // latest.json missing: pick the most recently modified snapshot file.
  let best = null
  let bestTime = -1
  for (const id of listSnapshots()) {
    const record = loadSnapshot(id)
    if (!record) continue
    const time = Date.parse(record.receivedAt || record.savedAt || '') || 0
    if (time > bestTime) { best = record; bestTime = time }
  }
  return best
}

function loadHistory(limit) {
  let lines = []
  try { lines = readFileSync(HISTORY_FILE, 'utf8').split('\n').filter(Boolean) } catch { return [] }
  const out = []
  for (let i = lines.length - 1; i >= 0 && out.length < limit; i -= 1) {
    try { out.push(JSON.parse(lines[i])) } catch { /* skip broken line */ }
  }
  return out
}

function countMarks(snapshot) {
  const count = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? Object.keys(value).length : 0)
  return {
    filled: count(snapshot.values),
    candidateCells: count(snapshot.candidates),
    colorCells: count(snapshot.colors),
    borders: Array.isArray(snapshot.borders) ? snapshot.borders.length : 0,
  }
}

function safeSession(raw) {
  const text = String(raw || '').trim()
  if (text === '') return ''
  return text.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80)
}

function sidebarFileFor(session) {
  const safe = safeSession(session)
  return safe ? join(STATE_DIR, 'sidebar-' + safe + '.json') : ''
}

function cellKeyOfIndex(index) {
  return 'r' + String(Math.floor(index / 9) + 1) + 'c' + String((index % 9) + 1)
}

/** Convert a saved tag snapshot back into a card spec for the sidebar seed/fallback. */
function snapshotToCard(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return null
  const puzzle = typeof snapshot.puzzle === 'string' && snapshot.puzzle !== '' ? snapshot.puzzle : 'MaEw'
  const card = {
    id: puzzle,
    title: typeof snapshot.title === 'string' && snapshot.title !== '' ? snapshot.title : puzzle + ' · 当前盘面',
    subtitle: typeof snapshot.subtitle === 'string' ? snapshot.subtitle : '',
  }
  if (typeof snapshot.variant === 'string' && snapshot.variant !== '') card.variant = snapshot.variant
  const givenObj = isPlainObject(snapshot.givens) ? snapshot.givens : null
  if (givenObj && Object.keys(givenObj).length > 0) card.givens = givenObj
  if (isPlainObject(snapshot.values)) {
    if (givenObj) {
      const userValues = {}
      for (const [cell, digit] of Object.entries(snapshot.values)) if (!(cell in givenObj)) userValues[cell] = digit
      if (Object.keys(userValues).length > 0) card.values = userValues
    } else {
      card.values = snapshot.values
    }
  }
  if (Array.isArray(snapshot.newCells) && snapshot.newCells.length > 0) {
    const sourceValues = isPlainObject(snapshot.values) ? snapshot.values : {}
    const fresh = {}
    for (const cell of snapshot.newCells) {
      if (cell && !(givenObj && cell in givenObj) && sourceValues[cell] !== undefined) fresh[cell] = sourceValues[cell]
    }
    if (Object.keys(fresh).length > 0) {
      if (!card.values) card.values = {}
      for (const [cell, digit] of Object.entries(fresh)) if (!(cell in card.values)) card.values[cell] = digit
      card.new = fresh
    }
  }
  if (isPlainObject(snapshot.candidates)) card.candidates = snapshot.candidates
  if (typeof snapshot.fills === 'string' && snapshot.fills !== '') {
    const labels = snapshot.fills.replace(/[\/\n]/g, '')
    const colors = snapshot.colors && typeof snapshot.colors === 'object' ? snapshot.colors : {}
    const palette = {}
    for (let index = 0; index < Math.min(81, labels.length); index += 1) {
      const label = labels[index]
      if (!label || label === '.') continue
      const name = colors[cellKeyOfIndex(index)]
      if (!palette[label] && typeof name === 'string' && name !== '') palette[label] = name
    }
    if (labels.replace(/\./g, '') !== '') {
      card.fills = snapshot.fills
      if (Object.keys(palette).length > 0) card.palette = palette
    }
  }
  if (Array.isArray(snapshot.borders) && snapshot.borders.length > 0) card.borders = snapshot.borders.join(' ')
  if (Array.isArray(snapshot.links) && snapshot.links.length > 0) card.links = snapshot.links
  if (snapshot.candColors && typeof snapshot.candColors === 'object' && Object.keys(snapshot.candColors).length > 0) card.candColors = snapshot.candColors
  if (snapshot.twoNets && typeof snapshot.twoNets === 'object' && !Array.isArray(snapshot.twoNets) && Object.keys(snapshot.twoNets).length > 0) card.twoNets = snapshot.twoNets
  if (Array.isArray(snapshot.als) && snapshot.als.length > 0) card.als = snapshot.als
  if (Array.isArray(snapshot.assumptions) && snapshot.assumptions.length > 0) card.assumptions = snapshot.assumptions
  // Persistent multi-selection state (annotation-like UI state; not in stateId).
  {
    const selection = normalizeSelection(snapshot.selection)
    const multi = typeof snapshot.multi === 'boolean' ? snapshot.multi : selection.length > 1
    if (multi || selection.length > 0) {
      card.multi = multi
      if (selection.length > 0) card.selection = selection
    }
  }
  if (Array.isArray(snapshot.frames) && snapshot.frames.length > 0) {
    // Snapshot frames only keep their bounding box; restore the rectangle.
    const frames = []
    for (const frame of snapshot.frames) {
      if (!frame || !Array.isArray(frame.rows) || !Array.isArray(frame.cols)) continue
      const cells = []
      for (let r = Number(frame.rows[0]); r <= Number(frame.rows[1]); r += 1) {
        for (let c = Number(frame.cols[0]); c <= Number(frame.cols[1]); c += 1) cells.push('r' + String(r) + 'c' + String(c))
      }
      if (cells.length === 0) continue
      const entry = { cells: cells.join(','), color: frame.color || '#1055c2' }
      if (frame.inset !== undefined) entry.inset = frame.inset
      frames.push(entry)
    }
    if (frames.length > 0) card.frames = frames
  }
  if (snapshot.clues && typeof snapshot.clues === 'object') card.clues = snapshot.clues
  return card
}

/** Current base card for the right-sidebar editor: state file → newest snapshot → seed. */
function loadCurrentCard() {
  const stored = readJson(CURRENT_CARD_FILE)
  if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
    let card = null
    let updatedAt = ''
    if (stored.card && typeof stored.card === 'object') {
      card = stored.card
      updatedAt = typeof stored.updatedAt === 'string' ? stored.updatedAt : ''
    } else {
      card = stored
    }
    if (card) return { card, source: 'state', updatedAt, puzzleSwitch: stored.puzzleSwitch === true }
  }
  // Only when no current-card file exists: newest tag snapshot (converted) is the
  // fallback board. A tag snapshot saved by 记录/分析/提示 must NOT override an existing
  // current-card: the sidebar polls GET /current-card and auto-follows updatedAt changes,
  // so letting latest.json win here would remount the sidebar on its own tag click,
  // discard its timeline/history and turn the snapshot (with user progress) into the
  // new base card. current-card changes only via POST /current-card (apply/backtrack).
  const latest = loadLatest()
  if (latest) {
    const converted = snapshotToCard(latest)
    if (converted) return { card: converted, source: 'snapshot', updatedAt: latest.receivedAt || latest.savedAt || '', puzzleSwitch: false }
  }
  const seed = readJson(SEED_CARD_FILE)
  if (seed && typeof seed === 'object' && !Array.isArray(seed)) return { card: seed, source: 'seed', updatedAt: '', puzzleSwitch: false }
  return { card: { id: 'MaEw', title: 'MaEw · 当前盘面' }, source: 'empty', updatedAt: '', puzzleSwitch: false }
}

function validLiveState(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return 'missing state'
  if (!/^[0-9a-f]{8}$/.test(String(state.stateId || ''))) return 'state.stateId must be 8 hex chars'
  if (state.purpose !== 'live') return 'state.purpose must be "live"'
  if (!state.values || typeof state.values !== 'object' || Array.isArray(state.values)) return 'state.values missing'
  if (typeof state.valuesText !== 'string' || state.valuesText.length !== 81) return 'state.valuesText must be 81 chars'
  return ''
}

function loadSidebar(session) {
  const perSession = sidebarFileFor(session)
  if (perSession) {
    const found = readJson(perSession)
    if (found && found.state) return found
  }
  const latest = readJson(SIDEBAR_FILE)
  return latest && latest.state ? latest : null
}

function sidebarStatus() {
  const latest = readJson(SIDEBAR_FILE)
  if (!latest || !latest.state) return { present: false }
  const atMs = Date.parse(latest.at || '') || 0
  return {
    present: true,
    sessionId: typeof latest.sessionId === 'string' ? latest.sessionId : '',
    at: typeof latest.at === 'string' ? latest.at : '',
    ageMs: atMs ? Math.max(0, Date.now() - atMs) : null,
    stateId: String(latest.state.stateId || ''),
    summary: String(latest.state.summary || ''),
    edited: latest.state.edited === true,
  }
}

// P1.2: remember the last persisted live state so identical -> /sidebar POSTs (old
// clients / retries / duplicate heartbeats) do not rewrite both files again; cleanup is
// throttled to CLEANUP_INTERVAL_MS and deferred off the POST response path.
let lastSidebarSig = ''
let lastSidebarRecord = null
function saveSidebarState(body) {
  const rawSession = typeof (body && body.sessionId) === 'string' && body.sessionId !== '' ? body.sessionId.slice(0, 120) : 'sidebar'
  const state = body && body.state
  const invalid = validLiveState(state)
  if (invalid) return { status: 400, error: invalid }
  const sig = rawSession + '\n' + JSON.stringify(state)
  if (sig === lastSidebarSig && lastSidebarRecord && lastSidebarRecord.sessionId === rawSession) {
    hostStats.skippedWrites += 1
    return { status: 200, record: lastSidebarRecord, unchanged: true }
  }
  if (!ensureDir(STATE_DIR)) return { status: 500, error: 'cannot create state directory' }
  const now = new Date().toISOString()
  let record
  try {
    record = persistLiveState('sidebar', rawSession, state, now)
  } catch (error) {
    return { status: 500, error: 'cannot write sidebar state: ' + String(error && error.message ? error.message : error) }
  }
  lastSidebarSig = sig
  lastSidebarRecord = record
  scheduleCleanup(rawSession)
  return { status: 200, record }
}


/* ------------------------------------------------------------------ vibe sudoku: selection references, current live, apply */

function vibeRefFile(stateId) {
  return join(VIBE_REF_DIR, String(stateId) + '.json')
}

function normalizeSelection(raw) {
  const list = Array.isArray(raw) ? raw : []
  const cells = []
  for (const cell of list) {
    if (typeof cell === 'string' && /^r[1-9]c[1-9]$/.test(cell) && cells.indexOf(cell) === -1) cells.push(cell)
  }
  return cells.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
}

/** Accept 8 hex, a tag @id#hex:record, tag-with-cells @id#hex:analyze[r2c1,r2c8], or a quote [cells@id#hex]. */
function extractStateId(raw) {
  const text = String(raw === undefined || raw === null ? '' : raw).trim()
  if (text === '') return ''
  const exact = /^[0-9a-f]{8}$/.exec(text)
  if (exact) return exact[0]
  const legacy = /#([0-9a-f]{8})(?![0-9a-f])/.exec(text)
  return legacy ? legacy[1] : ''
}

/** Selected cells carried by a tag (@id#hex:purpose[cells]) or a selection quote ([cells@id#hex]). */
function extractSelectionFromRaw(raw) {
  const text = String(raw === undefined || raw === null ? '' : raw)
  let m = /#[0-9a-f]{8}:(?:record|analyze|hint)\s*\[([^\]]*)\]/.exec(text)
  if (!m) m = /\[\s*([^\]@]*?)\s*@[A-Za-z0-9_]+#[0-9a-f]{8}\s*\]/.exec(text)
  if (!m) return []
  return normalizeSelection(String(m[1] || '').split(','))
}

/** Legacy selection quote `[cells@Puzzle#stateId]` (may be prefixed by `> `). */
function isQuoteRef(raw) {
  return /^\s*>?\s*\[[^\]]*@[A-Za-z0-9_]+#\s*[0-9a-f]{8}\s*\]/.test(String(raw || ''))
}

/** Card tag `@Puzzle#stateId:purpose` or `@Puzzle#stateId:purpose[cells]`. */
function isTagRef(raw) {
  return /@\s*[A-Za-z0-9_]+\s*#\s*[0-9a-f]{8}\s*:\s*(?:record|analyze|hint)/.test(String(raw || ''))
}

/**
 * Selection to use with a tag/quote/stateId. Cells written in the tag/quote always win.
 * A tag snapshot's `selection` (current tag click) beats an older selection reference;
 * a legacy quote prefers its reference's selection; a bare stateId prefers the reference
 * selection (explicit reference semantics) and falls back to snapshot.selection.
 */
function pickSelectionForRef(rawId, rawCells, ref, snap) {
  if (Array.isArray(rawCells) && rawCells.length) return rawCells
  const refSel = ref && ref.state ? normalizeSelection(ref.selection) : []
  const snapSel = snap ? normalizeSelection(snap.selection) : []
  if (isTagRef(rawId)) return snapSel.length ? snapSel : refSel
  if (isQuoteRef(rawId)) return refSel.length ? refSel : snapSel
  return refSel.length ? refSel : snapSel
}

/** Stable signature of the rule-relevant board fields (annotations included) for dedupe. */
function stateSignature(state) {
  if (!isPlainObject(state)) return ''
  const keys = ['id', 'puzzle', 'variant', 'givens', 'values', 'candidates', 'fills', 'colors', 'borders', 'borderColor', 'frames', 'clues', 'links', 'candColors', 'twoNets', 'als', 'assumptions']
  const canonical = (value) => {
    if (Array.isArray(value)) return value.map(canonical)
    if (isPlainObject(value)) {
      const out = {}
      for (const key of Object.keys(value).sort()) out[key] = canonical(value[key])
      return out
    }
    return value
  }
  const picked = {}
  for (const key of keys) if (state[key] !== undefined) picked[key] = canonical(state[key])
  return JSON.stringify(picked)
}

function saveReference(body) {
  const stateId = extractStateId(body && body.stateId)
  if (!stateId) return { status: 400, error: 'reference.stateId must be 8 lowercase hex chars' }
  const state = body && body.state
  if (!isPlainObject(state)) return { status: 400, error: 'reference.state missing' }
  if (String(state.stateId || '') !== stateId) return { status: 400, error: 'reference.state.stateId does not match' }
  const puzzle = String(body && body.puzzle || state.puzzle || '').trim()
  if (!puzzle) return { status: 400, error: 'reference.puzzle missing' }
  if (!isPlainObject(state.values)) return { status: 400, error: 'reference.state.values missing' }
  if (!ensureDir(VIBE_REF_DIR)) return { status: 500, error: 'cannot create reference directory' }
  const now = typeof (body && body.at) === 'string' && body.at ? body.at : new Date().toISOString()
  // Reference records are selection pointers whenever an identical key board already
  // exists in snapshots/**; only a board that is NOT in the key-state store (vibe base /
  // undo / live selection) carries a full `state`. This avoids duplicating 5KB boards.
  const existing = loadSnapshot(stateId)
  const dedupe = Boolean(existing && stateSignature(existing) === stateSignature(state))
  const record = {
    stateId,
    puzzle,
    selection: normalizeSelection(body && body.selection),
    sessionId: safeSession(body && body.sessionId),
    ...(dedupe ? { stateRef: 'snapshots/' + stateId + '.json' } : { state }),
    at: now,
    source: typeof (body && body.source) === 'string' && body.source ? body.source : 'selection',
  }
  try {
    writeStateJson(vibeRefFile(stateId), record)
  } catch (error) {
    return { status: 500, error: 'cannot write reference: ' + String(error && error.message ? error.message : error) }
  }
  scheduleCleanup(body && body.sessionId, { force: true })
  return { status: 200, record }
}

function loadReference(stateId) {
  const id = extractStateId(stateId)
  if (!id) return null
  const record = readJson(vibeRefFile(id))
  if (!record) return null
  // Newer reference files are lightweight pointers into snapshots/**.
  if (!isPlainObject(record.state)) {
    const snap = loadSnapshot(id)
    if (!snap) return null
    record.state = snap
    if (!Array.isArray(record.selection) || record.selection.length === 0) record.selection = normalizeSelection(snap.selection)
    record.stateSource = 'snapshot'
  }
  return record
}

/** Run the bounded-store cleanup; logs never block writes. */
function runStoreCleanup(opts) {
  try {
    lastCleanupAt = Date.now()
    return cleanupStateStore(Object.assign({ stateDir: STATE_DIR }, opts || {}))
  } catch {
    return null
  }
}

/**
 * Run one cleanup now (immediate paths: plugin load, `cleanup` action, explicit flush).
 * Non-force runs stay throttled to CLEANUP_INTERVAL_MS (60s); force runs always execute.
 */
function runCleanupNow(session, opts) {
  const options = opts || {}
  if (!options.force && Date.now() - lastCleanupAt < CLEANUP_INTERVAL_MS) {
    hostStats.cleanupSkipped += 1
    return null
  }
  const keepSessions = []
  const safe = safeSession(session)
  if (safe && safe !== 'sidebar' && safe !== 'card') keepSessions.push(safe)
  const keepStateIds = Array.isArray(options.keepStateIds) ? options.keepStateIds.filter(Boolean) : []
  const report = runStoreCleanup({ keepSessions, keepStateIds })
  if (report) hostStats.cleanupRuns += 1
  return report
}

/* P3 idle cleanup: automatic cleanups (tag/apply/backtrack/sidebar/live/reference writes)
 * are coalesced into ONE unref'd timer HOST_IDLE_CLEANUP_MS after the request, so no
 * request handler ever blocks on directory scans / pruning. A force request marks the
 * pending batch force; keepStateIds/sessions are merged. `flushScheduledCleanup()` runs
 * the pending batch immediately (used by the cleanup action, tests/probes and shutdown). */
const cleanupQueue = { timer: null, pending: null }

function scheduleCleanup(session, opts) {
  const options = opts || {}
  const pending = cleanupQueue.pending || { session: '', force: false, keepStateIds: [] }
  const safe = safeSession(session)
  if (safe) pending.session = safe
  if (options.force) pending.force = true
  if (Array.isArray(options.keepStateIds)) {
    for (const id of options.keepStateIds) {
      if (id && pending.keepStateIds.indexOf(id) === -1) pending.keepStateIds.push(id)
    }
  }
  cleanupQueue.pending = pending
  hostStats.cleanupScheduled += 1
  if (cleanupQueue.timer) return
  cleanupQueue.timer = setTimeout(() => {
    cleanupQueue.timer = null
    try { flushScheduledCleanup() } catch { /* best-effort background maintenance */ }
  }, HOST_IDLE_CLEANUP_MS)
  if (cleanupQueue.timer && typeof cleanupQueue.timer.unref === 'function') cleanupQueue.timer.unref()
}

/** Run the pending idle cleanup now; returns its report (or null when nothing is pending). */
export function flushScheduledCleanup() {
  if (cleanupQueue.timer) { clearTimeout(cleanupQueue.timer); cleanupQueue.timer = null }
  const pending = cleanupQueue.pending
  cleanupQueue.pending = null
  if (!pending) return null
  hostStats.cleanupFlushed += 1
  return runCleanupNow(pending.session, { force: pending.force, keepStateIds: pending.keepStateIds })
}

function latestReferenceForSession(session) {
  try {
    const names = readdirSync(VIBE_REF_DIR).filter((name) => /^[0-9a-f]{8}\.json$/.test(name))
    const want = safeSession(session)
    let best = null
    let bestAt = -1
    for (const name of names) {
      const record = readJson(join(VIBE_REF_DIR, name))
      if (!record) continue
      if (!isPlainObject(record.state)) {
        const snap = loadSnapshot(extractStateId(record.stateId))
        if (!snap) continue
        record.state = snap
        if (!Array.isArray(record.selection) || record.selection.length === 0) record.selection = normalizeSelection(snap.selection)
      }
      if (want && record.sessionId && record.sessionId !== want) continue
      const at = Date.parse(record.at || '') || 0
      if (at > bestAt) { best = record; bestAt = at }
    }
    return best
  } catch {
    return null
  }
}

function liveFileFor(session) {
  const safe = safeSession(session)
  return safe ? join(STATE_DIR, 'live-' + safe + '.json') : ''
}

function loadLiveState(session) {
  const per = liveFileFor(session)
  if (per) {
    const found = readJson(per)
    if (found && found.state) return found
  }
  const latest = readJson(LIVE_FILE)
  return latest && latest.state ? latest : null
}

let lastLiveSig = ''
let lastLiveRecord = null
function saveLiveState(body) {
  const rawSession = typeof (body && body.sessionId) === 'string' && body.sessionId !== '' ? body.sessionId.slice(0, 120) : 'card'
  const state = body && body.state
  const invalid = validLiveState(state)
  if (invalid) return { status: 400, error: invalid }
  const sig = rawSession + '\n' + JSON.stringify(state)
  if (sig === lastLiveSig && lastLiveRecord && lastLiveRecord.sessionId === rawSession) {
    hostStats.skippedWrites += 1
    return { status: 200, record: lastLiveRecord, unchanged: true }
  }
  if (!ensureDir(STATE_DIR)) return { status: 500, error: 'cannot create state directory' }
  const now = new Date().toISOString()
  let record
  try {
    record = persistLiveState('card', rawSession, state, now)
  } catch (error) {
    return { status: 500, error: 'cannot write live state: ' + String(error && error.message ? error.message : error) }
  }
  lastLiveSig = sig
  lastLiveRecord = record
  scheduleCleanup(rawSession)
  return { status: 200, record }
}

/** Newest current state among: latest card live, newest selection reference, sidebar live. */
function resolveApplyBase(args, session) {
  const rawBase = args && args.base !== undefined && args.base !== null ? String(args.base).trim() : ''
  const explicit = rawBase !== '' && rawBase !== 'latest' && rawBase !== 'live' && rawBase !== 'current' ? extractStateId(rawBase) : ''
  if (explicit) {
    const tagSelection = extractSelectionFromRaw(rawBase)
    const quoteLike = isQuoteRef(rawBase)
    const ref = loadReference(explicit)
    const snap = loadSnapshot(explicit)
    const refOk = Boolean(ref && ref.state)
    const selection = pickSelectionForRef(rawBase, tagSelection, ref, snap)
    // Tag-with-cells / plain tags / bare stateIds resolve to the key snapshot first: a
    // selection reference with the same stateId can carry older annotations (e.g. a
    // pre-migration A/B candColors net instead of the current twoNets). Only a legacy
    // selection quote `[cells@Puzzle#stateId]` prefers its saved selection reference.
    if (quoteLike) {
      if (refOk) return { state: ref.state, stateId: explicit, source: ref.stateSource === 'snapshot' ? 'snapshot' : 'reference', selection, at: ref.at || '' }
      if (snap) return { state: snap, stateId: explicit, source: 'snapshot', selection, at: snap.receivedAt || snap.savedAt || '' }
    } else {
      if (snap) return { state: snap, stateId: explicit, source: 'snapshot', selection, at: snap.receivedAt || snap.savedAt || '' }
      if (refOk) return { state: ref.state, stateId: explicit, source: ref.stateSource === 'snapshot' ? 'snapshot' : 'reference', selection, at: ref.at || '' }
    }
    const live = loadLiveState(session)
    if (live && live.state && String(live.state.stateId || '') === explicit) return { state: live.state, stateId: explicit, source: 'live', selection: tagSelection, at: live.at || '' }
    const sb = loadSidebar(session)
    if (sb && sb.state && String(sb.state.stateId || '') === explicit) return { state: sb.state, stateId: explicit, source: 'sidebar', selection: tagSelection, at: sb.at || '' }
    return { error: 'no reference or snapshot for stateId ' + explicit + '; ask the user to select the cells again (or use base="current" / omit base)' }
  }
  const rows = []
  const live = loadLiveState(session)
  if (live && live.state) rows.push({ state: live.state, stateId: String(live.state.stateId || ''), source: 'live', selection: [], at: live.at || '' })
  const ref = latestReferenceForSession(session)
  if (ref && ref.state) rows.push({ state: ref.state, stateId: String(ref.stateId || ref.state.stateId || ''), source: 'reference', selection: ref.selection || [], at: ref.at || '' })
  const sb = loadSidebar(session)
  if (sb && sb.state) rows.push({ state: sb.state, stateId: String(sb.state.stateId || ''), source: 'sidebar', selection: [], at: sb.at || '' })
  if (!rows.length) return { error: 'no current board state; select cells on the latest card first (or click a tag), or pass base=<stateId>' }
  rows.sort((a, b) => (Date.parse(b.at || '') || 0) - (Date.parse(a.at || '') || 0))
  return rows[0]
}

function splitApplyErrors(baseErrors, postErrors) {
  const baseSet = new Set(Array.isArray(baseErrors) ? baseErrors : [])
  const hard = []
  const soft = []
  const preExisting = []
  for (const message of Array.isArray(postErrors) ? postErrors : []) {
    if (baseSet.has(message)) { preExisting.push(message); continue }
    if (/^(失效候选 |已填格上仍有候选 )/.test(message)) soft.push(message)
    else hard.push(message)
  }
  return { hard, soft, preExisting }
}

function writeCurrentStateMirror(state, card, session, now) {
  const liveState = buildLiveStateFromSnapshot(state, card, now)
  const safe = safeSession(session) || 'sidebar'
  const text = JSON.stringify({ sessionId: safe, at: now, state: liveState }, null, 2) + '\n'
  const liveText = JSON.stringify({ sessionId: safe, at: now, source: 'vibe', state: liveState }, null, 2) + '\n'
  const sidebarPerSession = sidebarFileFor(safe)
  const livePerSession = liveFileFor(safe)
  // P3: one atomic batch for the whole mirror set (current-card + sidebar/live mirrors).
  const entries = []
  if (sidebarPerSession) entries.push({ file: sidebarPerSession, text })
  entries.push({ file: SIDEBAR_FILE, text })
  if (livePerSession) entries.push({ file: livePerSession, text: liveText })
  entries.push({ file: LIVE_FILE, text: liveText })
  entries.push({ file: CURRENT_CARD_FILE, text: JSON.stringify({ updatedAt: now, card }, null, 2) + '\n' })
  writeStateFiles(entries)
}

/* ===== 续三十六：右边栏选题目录 / 切题 / 每题目进度（Nx01–Nx65） ===== */

/** Normalize user/agent puzzle id: Nx55 / nx5 / Nx05 → Nx05 / Nx55; only catalog ids (Nx01–Nx65) pass. */
function normalizePuzzleId(raw) {
  const text = String(raw === undefined || raw === null ? '' : raw).trim()
  const m = /^nx\s*0*(\d{1,2})$/i.exec(text)
  if (m) {
    const n = Number(m[1])
    if (n >= 1 && n <= 65) return 'Nx' + String(n).padStart(2, '0')
  }
  return PUZZLE_BY_ID.has(text) ? text : ''
}

function puzzleProgressFile(id) {
  return join(PUZZLE_PROGRESS_DIR, String(id) + '.json')
}

/** Read puzzle-progress/<id>.json; accept {id,card,state,...} or a bare card spec. */
function readPuzzleProgress(id) {
  const rec = readJson(puzzleProgressFile(id))
  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return null
  if (rec.card && typeof rec.card === 'object' && !Array.isArray(rec.card)) {
    const card = rec.card
    if (card.id !== id) return null
    return {
      id, card,
      state: rec.state && typeof rec.state === 'object' && !Array.isArray(rec.state) ? rec.state : null,
      stateId: typeof rec.stateId === 'string' ? rec.stateId : '',
      savedAt: typeof rec.savedAt === 'string' ? rec.savedAt : '',
      updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : '',
    }
  }
  if (rec.id === id && rec.givens && typeof rec.givens === 'object') {
    const card = { id: rec.id, title: rec.title || id, subtitle: rec.subtitle || '' }
    if (rec.variant) card.variant = rec.variant
    card.givens = rec.givens
    return { id, card, state: null, stateId: '', savedAt: typeof rec.savedAt === 'string' ? rec.savedAt : '', updatedAt: '' }
  }
  return null
}

function writePuzzleProgress(id, rec) {
  if (!ensureDir(PUZZLE_PROGRESS_DIR)) return false
  try { writeStateJson(puzzleProgressFile(id), rec); return true } catch { return false }
}

function removePuzzleProgress(id) {
  try { unlinkSync(puzzleProgressFile(id)); return true } catch { return false }
}

function puzzleGivensOf(card) {
  const raw = card && card.givens && typeof card.givens === 'object' && !Array.isArray(card.givens) ? card.givens : {}
  const out = {}
  for (const cell of Object.keys(raw).sort()) {
    const digit = Number(raw[cell])
    if (/^r[1-9]c[1-9]$/.test(cell) && Number.isInteger(digit) && digit >= 1 && digit <= 9) out[cell] = digit
  }
  return out
}

/** Card spec → {givens, values, candidates} (values include givens; candidates only on empty cells). */
function puzzleMarksOfCard(card) {
  const givens = puzzleGivensOf(card)
  const values = Object.assign({}, givens)
  if (card && card.values && typeof card.values === 'object' && !Array.isArray(card.values)) {
    for (const cell of Object.keys(card.values)) {
      const digit = Number(card.values[cell])
      if (/^r[1-9]c[1-9]$/.test(cell) && Number.isInteger(digit) && digit >= 1 && digit <= 9) values[cell] = digit
    }
  }
  const candidates = {}
  if (card && card.candidates && typeof card.candidates === 'object' && !Array.isArray(card.candidates)) {
    for (const cell of Object.keys(card.candidates)) {
      if (values[cell] !== undefined) continue
      const raw = card.candidates[cell]
      if (!Array.isArray(raw)) continue
      const list = [...new Set(raw.map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 9))].sort((a, b) => a - b)
      if (list.length) candidates[cell] = list
    }
  }
  return { givens, values, candidates }
}

/** Catalog entry or restored base card → initial live state record (stateId matches the Client's computeState for a pristine card). */
function puzzleStateForCard(card, now) {
  const { givens, values, candidates } = puzzleMarksOfCard(card)
  const id = String(card && card.id || '')
  const filled = Object.keys(values).length
  const candidateCells = Object.keys(candidates).length
  const hashSeed = {
    puzzle: id,
    ...(card && card.variant ? { variant: card.variant } : {}),
    givens, values, candidates,
    newCells: [], fills: '', borders: [], frames: [], clues: null, borderColor: '#b23a30',
  }
  const stateId = stateIdOfState(hashSeed)
  let valuesText = ''
  for (let i = 0; i < 81; i += 1) {
    const cell = 'r' + String(Math.floor(i / 9) + 1) + 'c' + String((i % 9) + 1)
    valuesText += values[cell] !== undefined ? String(values[cell]) : '0'
  }
  const statusText = filled === 81 ? '已完成' : filled === 0 ? '空盘' : '进行中'
  const summary = statusText + ' · ' + String(filled) + '/81 格 · 候选 ' + String(candidateCells) + ' 格 · 边界 0 条'
  const state = {
    schema: 'sudoku-board/snapshot@1',
    puzzle: id,
    stateId,
    tag: '@' + id + '#' + stateId,
    ref: '@' + id + '#' + stateId + ':live',
    purpose: 'live',
    summary,
    originalTag: '@' + id + '#' + stateId,
    edited: false,
    newCells: [],
    values,
    valuesText,
    candidates,
    colors: {},
    colorGroups: {},
    fills: '',
    borders: [],
    frames: [],
    clues: card && card.clues ? card.clues : null,
    borderColor: card && card.borderColor ? card.borderColor : '#b23a30',
    title: card && card.title ? card.title : id,
    subtitle: card && card.subtitle ? card.subtitle : '',
    savedAt: now,
  }
  if (card && card.variant) state.variant = card.variant
  if (Object.keys(givens).length) state.givens = givens
  if (card && Array.isArray(card.links) && card.links.length) state.links = card.links
  if (card && card.candColors && typeof card.candColors === 'object' && Object.keys(card.candColors).length) state.candColors = card.candColors
  if (card && card.twoNets && typeof card.twoNets === 'object' && Object.keys(card.twoNets).length) state.twoNets = card.twoNets
  if (card && Array.isArray(card.als) && card.als.length) state.als = card.als
  return { state, stateId, summary, filled, candidateCells }
}

function puzzleCatalogCard(entry) {
  return { id: entry.id, title: entry.title, subtitle: entry.subtitle, variant: 'classic', givens: Object.assign({}, entry.givens) }
}

/** Progress counts for a live/snapshot state relative to the puzzle's fixed givens (题目最初 = givens only, no marks). */
function puzzleProgressOfState(state, fallbackCard) {
  const values = state && isPlainObject(state.values) ? state.values : {}
  const candidates = state && isPlainObject(state.candidates) ? state.candidates : {}
  const givens = state && isPlainObject(state.givens) && Object.keys(state.givens).length ? state.givens : puzzleGivensOf(fallbackCard)
  let candidateCells = 0
  let candidateMarks = 0
  for (const cell of Object.keys(candidates)) {
    const list = Array.isArray(candidates[cell]) ? candidates[cell] : []
    if (list.length) { candidateCells += 1; candidateMarks += list.length }
  }
  const filled = Object.keys(values).length
  const givenKeys = Object.keys(givens)
  const sameAsGivens = filled === givenKeys.length && givenKeys.every((cell) => Number(values[cell]) === Number(givens[cell]))
  const hasAnnotations = Boolean(
    (typeof state?.fills === 'string' && state.fills.replace(/[./\s]/g, '') !== '') ||
    (Array.isArray(state?.borders) && state.borders.length > 0) ||
    (Array.isArray(state?.links) && state.links.length > 0) ||
    (isPlainObject(state?.candColors) && Object.keys(state.candColors).length > 0) ||
    (isPlainObject(state?.twoNets) && Object.keys(state.twoNets).length > 0) ||
    (Array.isArray(state?.als) && state.als.length > 0) ||
    (Array.isArray(state?.frames) && state.frames.length > 0),
  )
  const atInitial = sameAsGivens && candidateCells === 0 && !hasAnnotations
  const hasProgress = !atInitial
  return {
    filled, candidates: candidateMarks, candidateCells,
    hasProgress, atInitial, edited: state?.edited === true && hasProgress,
    percent: Math.round((filled / 81) * 100),
    stateId: typeof state?.stateId === 'string' ? state.stateId : '',
  }
}

function puzzleProgressOfCard(card) {
  const { givens, values, candidates } = puzzleMarksOfCard(card)
  return puzzleProgressOfState({ values, candidates, givens, edited: false }, card)
}

/** Latest sidebar/live state for one puzzle (for progress capture on leave and /puzzles). */
function latestStateForPuzzle(id, session) {
  const rows = []
  const sessions = []
  if (session && safeSession(session)) sessions.push(safeSession(session))
  sessions.push('')
  for (const sess of sessions) {
    const sb = loadSidebar(sess)
    if (sb && sb.state && String(sb.state.puzzle || '') === id) rows.push({ at: Date.parse(sb.at || '') || 0, state: sb.state })
    const lv = loadLiveState(sess)
    if (lv && lv.state && String(lv.state.puzzle || '') === id) rows.push({ at: Date.parse(lv.at || '') || 0, state: lv.state })
  }
  rows.sort((a, b) => b.at - a.at)
  return rows.length ? rows[0].state : null
}

function writePuzzleSwitchMirrors(targetState, card, session, now, restoredState) {
  const safe = safeSession(session) || 'sidebar'
  const state = restoredState && typeof restoredState === 'object' && String(restoredState.puzzle || '') === String(card.id)
    ? Object.assign({}, restoredState, { purpose: 'live', ref: '@' + card.id + '#' + String(restoredState.stateId || '') + ':live' })
    : targetState
  const text = JSON.stringify({ sessionId: safe, at: now, state }, null, 2) + '\n'
  const liveText = JSON.stringify({ sessionId: safe, at: now, source: 'puzzle', state }, null, 2) + '\n'
  const sidebarPerSession = sidebarFileFor(safe)
  const livePerSession = liveFileFor(safe)
  const entries = []
  if (sidebarPerSession) entries.push({ file: sidebarPerSession, text })
  entries.push({ file: SIDEBAR_FILE, text })
  if (livePerSession) entries.push({ file: livePerSession, text: liveText })
  entries.push({ file: LIVE_FILE, text: liveText })
  entries.push({ file: CURRENT_CARD_FILE, text: JSON.stringify({ updatedAt: now, card, puzzleSwitch: true }, null, 2) + '\n' })
  writeStateFiles(entries)
  return state
}

/** Save the puzzle being left (base card + latest live state/progress) under puzzle-progress/<id>.json; delete when at 题目最初. */
function saveProgressOnLeave(currentCard, session, now, nextId) {
  const curId = currentCard && currentCard.id ? String(currentCard.id) : ''
  if (!curId || !PUZZLE_BY_ID.has(curId) || curId === nextId) return { saved: false }
  const entry = PUZZLE_BY_ID.get(curId)
  const live = latestStateForPuzzle(curId, session)
  const fromLive = live ? puzzleProgressOfState(live, currentCard) : null
  const fromCard = puzzleProgressOfCard(currentCard)
  const progress = fromLive || fromCard
  if (!progress.hasProgress) { removePuzzleProgress(curId); return { saved: false, cleared: true } }
  const card = currentCard && typeof currentCard === 'object' ? currentCard : puzzleCatalogCard(entry)
  const rec = {
    id: curId,
    card,
    state: live || null,
    stateId: progress.stateId || (live && live.stateId) || '',
    savedAt: now,
    updatedAt: now,
    progress: { filled: progress.filled, candidates: progress.candidates, candidateCells: progress.candidateCells, percent: progress.percent, hasProgress: true },
  }
  return { saved: writePuzzleProgress(curId, rec), progress }
}

/** Switch the shared current board to a built-in catalog puzzle (Nx01–Nx65); writes current-card + sidebar/live mirrors with puzzleSwitch:true. */
function switchPuzzle(rawId, session, nowOverride) {
  const id = normalizePuzzleId(rawId)
  if (!id) return { ok: false, error: 'unknown puzzle id; available: Nx01–Nx65 (e.g. "Nx55")' }
  const entry = PUZZLE_BY_ID.get(id)
  const now = nowOverride || new Date().toISOString()
  const current = loadCurrentCard()
  const curId = current && current.card && current.card.id ? String(current.card.id) : ''
  if (curId === id) {
    const live = latestStateForPuzzle(id, session)
    const initial = puzzleStateForCard(current.card, now)
    return {
      ok: true, id, title: (current.card && current.card.title) || entry.title, card: current.card,
      updatedAt: current.updatedAt || '', puzzleSwitch: false, unchanged: true, restored: Boolean(readPuzzleProgress(id)),
      stateId: (live && live.stateId) || initial.stateId, level: entry.level, seScore: entry.seScore, seLevel: entry.seLevel,
    }
  }
  // 1) leaving the current puzzle: save its base card/progress (catalog puzzles only; MaEw/Mefr/imported are not saved).
  const leave = saveProgressOnLeave(current.card, session, now, id)
  // 2) target: restore saved base card when present, otherwise build a pristine card from the catalog.
  const saved = readPuzzleProgress(id)
  const restored = Boolean(saved && saved.card)
  const card = restored ? saved.card : puzzleCatalogCard(entry)
  const initial = puzzleStateForCard(card, now)
  const restoredState = restored && saved.state && String(saved.state.puzzle || '') === id ? saved.state : null
  const state = writePuzzleSwitchMirrors(initial.state, card, session, now, restoredState)
  return {
    ok: true, id, title: card.title || entry.title, card,
    updatedAt: now, puzzleSwitch: true, restored,
    stateId: String(state.stateId || initial.stateId),
    level: entry.level, seScore: entry.seScore, seLevel: entry.seLevel,
    leftPuzzle: leave.saved ? curId : (leave.cleared ? curId : ''),
  }
}

/** GET /sudoku-board/puzzles payload: catalog + SE + progress (已填/候选/做过) for the picker. */
function puzzlesPayload(session) {
  const current = loadCurrentCard()
  const currentId = current && current.card ? String(current.card.id || '') : ''
  const currentLive = currentId ? latestStateForPuzzle(currentId, session) : null
  const currentState = currentLive || null
  const list = PUZZLE_CATALOG.map((entry) => {
    const saved = readPuzzleProgress(entry.id)
    const isCurrent = entry.id === currentId
    const state = isCurrent ? (currentState || null) : (saved && saved.state ? saved.state : null)
    const card = isCurrent ? current.card : (saved && saved.card ? saved.card : null)
    let progress
    if (state) progress = puzzleProgressOfState(state, card || puzzleCatalogCard(entry))
    else if (card) progress = puzzleProgressOfCard(card)
    else progress = puzzleProgressOfState({ values: entry.givens, candidates: {}, givens: entry.givens, edited: false }, null)
    if (saved && !isCurrent && !progress.hasProgress) progress = Object.assign({}, progress, { hasProgress: true, edited: true })
    return {
      id: entry.id, n: entry.n, title: entry.title, subtitle: entry.subtitle, level: entry.level,
      givensCount: entry.givensCount,
      se: entry.se, seScore: entry.seScore, seLevel: entry.seLevel,
      current: isCurrent,
      progress: Object.assign({}, progress, {
        hasProgress: Boolean(progress.hasProgress || (saved && progress.hasProgress)),
        saved: Boolean(saved),
        savedAt: saved ? (saved.savedAt || '') : '',
        atInitial: Boolean(progress.atInitial && !saved),
      }),
    }
  })
  const currentEntry = PUZZLE_BY_ID.get(currentId) || null
  return {
    ok: true,
    total: list.length,
    levels: PUZZLE_LEVELS.slice(),
    levelOrder: PUZZLE_LEVEL_ORDER.slice(),
    currentId,
    puzzleSwitch: current.puzzleSwitch === true,
    current: {
      id: currentId,
      title: current.card && current.card.title ? current.card.title : currentId,
      inCatalog: Boolean(currentEntry),
      level: currentEntry ? currentEntry.level : '',
      seScore: currentEntry ? currentEntry.seScore : null,
      seLevel: currentEntry ? currentEntry.seLevel : '',
      updatedAt: current.updatedAt || '',
    },
    puzzles: list,
    generatedAt: new Date().toISOString(),
  }
}

function applyAction(args, session) {
  const baseInfo = resolveApplyBase(args, session)
  if (!baseInfo || baseInfo.error) return { ok: false, errors: [baseInfo && baseInfo.error ? baseInfo.error : 'no base state'], warnings: [] }
  const ops = args && args.ops
  if (!Array.isArray(ops) || ops.length === 0) return { ok: false, errors: ['ops must be a non-empty array; to undo pass base=<previous stateId> and ops:[{"op":"restore"}]'], warnings: [] }
  const now = new Date().toISOString()
  const baseState = baseInfo.state
  const baseStateId = String(baseState.stateId || baseInfo.stateId || '')
  const restore = ops.some((op) => op && typeof op === 'object' && op.op === 'restore')
  const meta = isPlainObject(args.meta) ? args.meta : {}
  const baseSelection = extractSelectionFromRaw(args && args.base)
  const selection = normalizeSelection(Array.isArray(args.selection) ? args.selection : (Array.isArray(meta.selection) ? meta.selection : (baseSelection.length ? baseSelection : baseInfo.selection)))
  const applied = applyOpsToState(baseState, ops, { now })
  if (!applied.ok) return { ok: false, errors: applied.errors || ['ops rejected'], warnings: applied.warnings || [], baseStateId, baseSource: baseInfo.source }
  const state = applied.state
  // Persistent multi-selection state follows the board across apply (new card / current
  // card / sidebar): the marked cells stay marked; tag cells or the base state's selection
  // are carried. It never affects stateId or rule validation.
  const carrySelection = normalizeSelection(
    baseInfo.selection && baseInfo.selection.length ? baseInfo.selection : baseState.selection,
  )
  // Preserve an explicit multi flag (e.g. Ctrl-selected cells with 多选 off stay off
  // across apply); only infer true for legacy states without the flag.
  const carryMulti = typeof baseState.multi === 'boolean' ? baseState.multi : carrySelection.length > 1
  if (carryMulti || carrySelection.length > 0) {
    state.multi = carryMulti
    if (carrySelection.length > 0) state.selection = carrySelection
  }
  let baseValidation
  let postValidation
  try { baseValidation = validateSnapshot(baseState) } catch (error) { baseValidation = { ok: false, errors: [String(error && error.message ? error.message : error)] } }
  try { postValidation = validateSnapshot(state) } catch (error) { postValidation = { ok: false, errors: [String(error && error.message ? error.message : error)] } }
  const split = splitApplyErrors(baseValidation.errors, postValidation.errors)
  if (split.hard.length) {
    return {
      ok: false, errors: split.hard, warnings: split.soft.concat(split.preExisting.map((e) => '盘面原有问题（未由本次操作引入）: ' + e)),
      baseStateId, baseSource: baseInfo.source, changes: [],
    }
  }
  const warnings = split.soft.concat(split.preExisting.map((e) => '盘面原有问题（未由本次操作引入）: ' + e))
  const card = snapshotToCard(state)
  if (!card) return { ok: false, errors: ['cannot convert the new state to a card (title/id missing?)'], warnings }
  const wantCard = Boolean(applied.changed) || restore
  let previousStateId = baseStateId
  let previousSource = baseInfo.source
  let written = false
  if (wantCard) {
    // Keep the pre-change state addressable so an undo can restore it.
    if (!loadReference(baseStateId)) {
      saveReference({ stateId: baseStateId || state.stateId, puzzle: baseState.puzzle || state.puzzle, selection, state: baseState, sessionId: session || '', at: now, source: 'pre-vibe' })
    }
    const beforeLive = loadLiveState(session)
    if (restore && beforeLive && beforeLive.state && beforeLive.state.stateId) {
      previousStateId = String(beforeLive.state.stateId)
      previousSource = 'live'
    }
    try {
      saveReference({ stateId: state.stateId, puzzle: state.puzzle, selection, state, sessionId: session || '', at: now, source: 'vibe' })
      writeCurrentStateMirror(state, card, session, now)
      written = true
    } catch (error) {
      return { ok: false, errors: ['cannot persist new state: ' + String(error && error.message ? error.message : error)], warnings, baseStateId }
    }
  }
  try {
    appendFileSync(VIBE_LOG_FILE, JSON.stringify({
      at: now, sessionId: session || '', baseStateId, baseSource: baseInfo.source,
      stateId: state.stateId, restore, ops, meta, selection, changes: applied.changes || [], warnings,
    }) + '\n')
  } catch { /* best effort */ }
  if (wantCard) scheduleCleanup(session, { force: true, keepStateIds: [state.stateId, baseStateId] })
  const fence = wantCard ? '```sudoku-board\n' + JSON.stringify(card) + '\n```' : null
  return {
    ok: true,
    changed: wantCard,
    restored: restore,
    baseStateId,
    baseSource: baseInfo.source,
    stateId: state.stateId,
    tag: state.tag,
    puzzle: state.puzzle,
    summary: state.summary,
    undoStateId: previousStateId,
    undoSource: previousSource,
    card: wantCard ? card : null,
    cardFence: fence,
    diff: applied.diff,
    changes: applied.changes || [],
    warnings,
    errors: [],
    persisted: written,
    note: wantCard
      ? 'A new board card is in cardFence. Reply with a short explanation + cardFence VERBATIM (do not hand-edit it); it becomes the latest card. The old card stays in history. To undo, call apply with base=undoStateId and ops:[{"op":"restore"}].'
      : 'No board change; reply with text only. To undo a previous apply, pass base=<its baseStateId or undoStateId> and ops:[{"op":"restore"}].',
  }
}

/* ------------------------------------------------------------------ backtrack / validation */

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function validCell(cell) {
  return typeof cell === 'string' && /^r[1-9]c[1-9]$/.test(cell)
}
function cellRowCol(cell) {
  return [Number(cell[1]), Number(cell[3])]
}
function adjacentCells(a, b) {
  const [ar, ac] = cellRowCol(a)
  const [br, bc] = cellRowCol(b)
  return Math.abs(ar - br) + Math.abs(ac - bc) === 1
}

/** Puzzle reference (regions + clues) for validation; absent/unknown -> generic checks only. */
const REFERENCE_CACHE = new Map()
function referenceFor(puzzle) {
  const key = typeof puzzle === 'string' ? puzzle.trim() : ''
  if (!key || !/^[A-Za-z0-9_-]+$/.test(key)) return null
  if (REFERENCE_CACHE.has(key)) return REFERENCE_CACHE.get(key)
  let ref = null
  try {
    const raw = JSON.parse(readFileSync(join(REFERENCE_DIR, key + '.json'), 'utf8'))
    if (raw && raw.id === key && isPlainObject(raw.regions)) {
      const regionOf = new Map()
      for (const [letter, cells] of Object.entries(raw.regions)) {
        if (!Array.isArray(cells)) continue
        for (const cell of cells) if (validCell(cell)) regionOf.set(cell, letter)
      }
      ref = {
        id: key,
        variant: typeof raw.variant === 'string' ? raw.variant : '',
        clues: isPlainObject(raw.clues) ? raw.clues : null,
        givens: isPlainObject(raw.givens) ? raw.givens : null,
        regionOf,
      }
    }
  } catch { /* generic validation only */ }
  REFERENCE_CACHE.set(key, ref)
  return ref
}

function clueLine(side, index) {
  const cells = []
  if (side === 'top') for (let r = 1; r <= 9; r += 1) cells.push('r' + r + 'c' + index)
  else if (side === 'bottom') for (let r = 9; r >= 1; r -= 1) cells.push('r' + r + 'c' + index)
  else if (side === 'left') for (let c = 1; c <= 9; c += 1) cells.push('r' + index + 'c' + c)
  else for (let c = 9; c >= 1; c -= 1) cells.push('r' + index + 'c' + c)
  return cells
}

/** Split a side line into region segments following the reference region map. */
function clueSegments(ref, side, index) {
  const cells = clueLine(side, index)
  const segments = []
  let current = []
  for (let k = 0; k < cells.length; k += 1) {
    current.push(cells[k])
    const next = cells[k + 1]
    if (!next || ref.regionOf.get(cells[k]) !== ref.regionOf.get(next)) {
      segments.push(current)
      current = []
    }
  }
  return segments
}

function addDuplicate(map, key, digit, cell) {
  if (!map.has(key)) map.set(key, new Map())
  const digits = map.get(key)
  if (!digits.has(digit)) digits.set(digit, [])
  digits.get(digit).push(cell)
}

function pushDuplicateErrors(add, label, groups) {
  for (const [key, digits] of groups) {
    for (const [digit, cells] of digits) {
      if (cells.length > 1) add(label + ' ' + key + ' 重复数字 ' + digit + ': ' + cells.join(', '))
    }
  }
}

/** Canonical 3×3 box map (A–I), used for classic cards even without a reference file. */
const STANDARD_BOXES = (() => {
  const map = new Map()
  const letters = 'ABCDEFGHI'
  for (let r = 1; r <= 9; r += 1) {
    for (let c = 1; c <= 9; c += 1) {
      map.set('r' + r + 'c' + c, letters[(Math.floor((r - 1) / 3) * 3) + Math.floor((c - 1) / 3)])
    }
  }
  return map
})()

/**
 * Validate one saved board snapshot for logical/structural errors.
 * Checks are necessary conditions only (never uses the stored solution):
 *  - filled digits 1-9, no duplicate in row / column / reference region;
 *  - colour groups: <= 9 cells, inside one reference region, no duplicate filled digit;
 *  - borders: adjacent cells, canonical region boundaries, not inside one colour group;
 *  - candidates: only on empty cells, valid unique digits, not conflicting with a placed
 *    peer in row / column / region / same colour group (stale candidates);
 *  - clue sums: fully filled segments must match; partial segments must still be able
 *    to reach the clue with the digits available on that line.
 */
function validateSnapshot(snapshot) {
  const errors = []
  const add = (message) => { if (errors.length < 80) errors.push(message) }
  if (!isPlainObject(snapshot)) return { ok: false, errors: ['snapshot missing'] }
  const ref = referenceFor(snapshot.puzzle)
  const values = isPlainObject(snapshot.values) ? snapshot.values : {}
  const candidates = isPlainObject(snapshot.candidates) ? snapshot.candidates : {}
  const colors = isPlainObject(snapshot.colors) ? snapshot.colors : {}
  const borders = Array.isArray(snapshot.borders) ? snapshot.borders : []
  // Classic variant: fixed 3×3 boxes + locked givens; region colours/borders are
  // free-form annotations there and are ignored. Unknown puzzle -> generic checks.
  const classic = Boolean((ref && ref.variant === 'classic') || snapshot.variant === 'classic')
  const regionOf = ref ? ref.regionOf : (classic ? STANDARD_BOXES : null)
  const givenMap = ref && isPlainObject(ref.givens)
    ? ref.givens
    : (isPlainObject(snapshot.givens) ? snapshot.givens : null)

  const valueCells = []
  for (const [cell, digit] of Object.entries(values)) {
    if (!validCell(cell)) { add('填入值坐标无效: ' + String(cell)); continue }
    if (!Number.isInteger(digit) || digit < 1 || digit > 9) { add('填入值不是 1–9: ' + cell + '=' + String(digit)); continue }
    valueCells.push([cell, digit])
  }
  if (givenMap) {
    for (const [cell, digit] of Object.entries(givenMap)) {
      if (!validCell(cell) || !Number.isInteger(digit) || digit < 1 || digit > 9) continue
      if (values[cell] === undefined) add('缺少给定数字: ' + cell + '=' + String(digit))
      else if (values[cell] !== digit) add('给定数字被改动: ' + cell + ' 应为 ' + String(digit) + '，当前 ' + String(values[cell]))
    }
  }
  const rowGroups = new Map()
  const colGroups = new Map()
  const regionGroups = new Map()
  const colorValueGroups = new Map()
  for (const [cell, digit] of valueCells) {
    const [r, c] = cellRowCol(cell)
    addDuplicate(rowGroups, r, digit, cell)
    addDuplicate(colGroups, c, digit, cell)
    const region = regionOf ? regionOf.get(cell) : ''
    if (region) addDuplicate(regionGroups, region, digit, cell)
    const color = !classic && typeof colors[cell] === 'string' && colors[cell] !== '' ? colors[cell] : ''
    if (color) addDuplicate(colorValueGroups, color, digit, cell)
  }
  pushDuplicateErrors(add, '行', rowGroups)
  pushDuplicateErrors(add, '列', colGroups)
  pushDuplicateErrors(add, '区域', regionGroups)
  if (!classic) pushDuplicateErrors(add, '颜色组', colorValueGroups)

  // Classic contradiction cells (2026-12-22 evening): an EMPTY cell with no legal digit
  // left after excluding row/column/3×3-box values is a dead cell — the board already
  // contains a contradiction (e.g. c011a802 r8c8/r9c3). Flag it so :analyze / 检查 /
  // backtrack skip broken snapshots (the client also paints these cells red). A cell
  // that merely has no candidate marks yet but still has legal digits is NOT an error.
  if (classic) {
    const rowUsed = Array.from({ length: 9 }, () => new Set())
    const colUsed = Array.from({ length: 9 }, () => new Set())
    const boxUsed = Array.from({ length: 9 }, () => new Set())
    for (const [cell, digit] of valueCells) {
      const [r, c] = cellRowCol(cell)
      rowUsed[r - 1].add(digit)
      colUsed[c - 1].add(digit)
      boxUsed[Math.floor((r - 1) / 3) * 3 + Math.floor((c - 1) / 3)].add(digit)
    }
    for (let r = 1; r <= 9; r += 1) {
      for (let c = 1; c <= 9; c += 1) {
        const cell = 'r' + String(r) + 'c' + String(c)
        if (values[cell] !== undefined) continue
        const bx = Math.floor((r - 1) / 3) * 3 + Math.floor((c - 1) / 3)
        let legal = false
        for (let d = 1; d <= 9; d += 1) {
          if (!rowUsed[r - 1].has(d) && !colUsed[c - 1].has(d) && !boxUsed[bx].has(d)) { legal = true; break }
        }
        if (!legal) add('无合法候选（矛盾）: ' + cell + '（行/列/宫已排除 1–9 全部数字）')
      }
    }
  }

  if (!classic) {
  const colorGroups = new Map()
  for (const [cell, color] of Object.entries(colors)) {
    if (!validCell(cell)) { add('颜色坐标无效: ' + String(cell)); continue }
    if (typeof color !== 'string' || color.trim() === '') { add('颜色名无效: ' + String(cell)); continue }
    if (!colorGroups.has(color)) colorGroups.set(color, [])
    colorGroups.get(color).push(cell)
  }
  for (const [color, cells] of colorGroups) {
    if (cells.length > 9) add('颜色组 ' + color + ' 超过 9 格（' + cells.length + ' 格）')
    if (ref) {
      const regions = new Map()
      for (const cell of cells) {
        const region = ref.regionOf.get(cell) || '?'
        if (!regions.has(region)) regions.set(region, [])
        regions.get(region).push(cell)
      }
      if (regions.size > 1) {
        add('颜色组 ' + color + ' 跨区域（' + [...regions.keys()].join('、') + '）: ' + cells.slice(0, 9).join(', ') + (cells.length > 9 ? ' …' : ''))
      }
    }
  }
  }

  if (!classic) {
  const seenEdges = new Set()
  for (const edge of borders) {
    if (typeof edge !== 'string') { add('边界格式无效: ' + String(edge)); continue }
    const parts = edge.split('|')
    if (parts.length !== 2 || !validCell(parts[0]) || !validCell(parts[1]) || !adjacentCells(parts[0], parts[1])) {
      add('边界不是相邻格: ' + edge)
      continue
    }
    const [a, b] = parts
    const normalized = a < b ? a + '|' + b : b + '|' + a
    if (seenEdges.has(normalized)) continue
    seenEdges.add(normalized)
    if (ref) {
      const ra = ref.regionOf.get(a)
      const rb = ref.regionOf.get(b)
      if (ra && ra === rb) add('非规范边界 ' + edge + '：两格同属区域 ' + ra)
    } else if (typeof colors[a] === 'string' && colors[a] !== '' && colors[a] === colors[b]) {
      add('边界位于同一颜色组 ' + colors[a] + ' 内: ' + edge)
    }
  }
  }

  for (const [cell, rawList] of Object.entries(candidates)) {
    if (!validCell(cell)) { add('候选坐标无效: ' + String(cell)); continue }
    if (values[cell] !== undefined) add('已填格上仍有候选: ' + cell)
    if (!Array.isArray(rawList) || rawList.length === 0) { add('候选列表为空或格式无效: ' + cell); continue }
    const list = []
    for (const digit of rawList) {
      if (!Number.isInteger(digit) || digit < 1 || digit > 9) add('候选数字不是 1–9: ' + cell + '=' + String(digit))
      else list.push(digit)
    }
    if (new Set(list).size !== list.length) add('候选数字重复: ' + cell)
    const [r, c] = cellRowCol(cell)
    const peerDigits = new Map()
    for (const [other, digit] of valueCells) {
      if (other === cell) continue
      const [or, oc] = cellRowCol(other)
      const sameColor = !classic && typeof colors[other] === 'string' && colors[other] !== '' && colors[other] === colors[cell]
      const sameRegion = regionOf ? regionOf.get(other) === regionOf.get(cell) : false
      if (or === r || oc === c || sameColor || sameRegion) {
        if (!peerDigits.has(digit)) peerDigits.set(digit, other)
      }
    }
    for (const digit of new Set(list)) {
      if (peerDigits.has(digit)) add('失效候选 ' + cell + ': ' + digit + ' 与已填 ' + peerDigits.get(digit) + '=' + digit + ' 冲突')
    }
  }

  if (ref && isPlainObject(ref.clues)) {
    const sides = ['top', 'right', 'bottom', 'left']
    for (const side of sides) {
      const mainClues = Array.isArray(ref.clues[side]) ? ref.clues[side] : []
      for (let idx = 1; idx <= 9; idx += 1) {
        const segments = clueSegments(ref, side, idx)
        if (segments.length === 0) continue
        const line = clueLine(side, idx)
        const used = new Set()
        for (const [cell, digit] of valueCells) if (line.indexOf(cell) >= 0) used.add(digit)
        const available = []
        for (let digit = 1; digit <= 9; digit += 1) if (!used.has(digit)) available.push(digit)
        const checkClue = (label, cells, target) => {
          if (typeof target !== 'number' || !Number.isFinite(target)) return
          let filled = 0
          const missing = []
          for (const cell of cells) {
            const value = values[cell]
            if (value === undefined) missing.push(cell)
            else if (Number.isInteger(value)) filled += value
          }
          if (missing.length === 0) {
            if (filled !== target) add(label + '不符: ' + side + ' ' + idx + ' 提示 ' + target + '，已填段和 ' + filled)
            return
          }
          if (available.length < missing.length) {
            add(label + '无法满足: ' + side + ' ' + idx + ' 提示 ' + target + '，可用数字不足')
            return
          }
          const m = missing.length
          let min = 0
          let max = 0
          for (let k = 0; k < m; k += 1) {
            min += available[k]
            max += available[available.length - 1 - k]
          }
          if (filled + min > target || filled + max < target) {
            add(label + '范围矛盾: ' + side + ' ' + idx + ' 提示 ' + target + '，当前 ' + filled + ' + 未填 ' + m + ' 格只能 ' + (filled + min) + '–' + (filled + max))
          }
        }
        checkClue('主提示', segments[0], mainClues[idx - 1])
        const second = isPlainObject(ref.clues.second) && ref.clues.second[side] ? ref.clues.second[side][idx] : undefined
        if (second !== undefined) {
          const cumulative = segments.length >= 2 ? segments[0].concat(segments[1]) : segments[0]
          checkClue('第二提示', cumulative, second)
        }
      }
    }
  }
  return { ok: errors.length === 0, errors }
}

/** All record/analyze/hint tag snapshots, newest first (history clicks first, then unlogged snapshots). */
function backtrackEntries() {
  const entries = []
  const seen = new Set()
  for (const item of loadHistory(1000)) {
    const stateId = normalizeStateId(item && (item.ref || item.stateId || item.tag))
    if (!stateId || seen.has(stateId)) continue
    const purpose = String((item && item.purpose) || '')
    if (BACKTRACK_PURPOSES.indexOf(purpose) === -1) continue
    const snapshot = loadSnapshot(stateId)
    if (!snapshot) continue
    const at = (item && item.at) || snapshot.receivedAt || snapshot.savedAt || ''
    const parsed = Date.parse(at) || 0
    seen.add(stateId)
    entries.push({
      stateId,
      purpose,
      ref: (item && item.ref) || snapshot.ref || ('@' + (snapshot.puzzle || 'MaEw') + '#' + stateId + ':' + purpose),
      at,
      time: parsed,
      snapshot,
      source: 'history',
    })
  }
  for (const stateId of listSnapshots()) {
    if (seen.has(stateId)) continue
    const snapshot = loadSnapshot(stateId)
    if (!snapshot) continue
    const purposes = Array.isArray(snapshot.purposes)
      ? snapshot.purposes.filter((purpose) => BACKTRACK_PURPOSES.indexOf(purpose) >= 0)
      : (BACKTRACK_PURPOSES.indexOf(snapshot.purpose) >= 0 ? [snapshot.purpose] : [])
    if (purposes.length === 0) continue
    const purpose = BACKTRACK_PURPOSES.indexOf(snapshot.purpose) >= 0 ? snapshot.purpose : purposes[purposes.length - 1]
    const at = snapshot.receivedAt || snapshot.savedAt || ''
    entries.push({
      stateId,
      purpose,
      ref: snapshot.ref || ('@' + (snapshot.puzzle || 'MaEw') + '#' + stateId + ':' + purpose),
      at,
      time: Date.parse(at) || 0,
      snapshot,
      source: 'snapshot',
    })
  }
  entries.sort((a, b) => b.time - a.time)
  return entries
}

function backtrackSummary(entry) {
  const snapshot = entry.snapshot
  const counts = countMarks(snapshot)
  const candidates = isPlainObject(snapshot.candidates) ? snapshot.candidates : {}
  let candidateDigits = 0
  for (const list of Object.values(candidates)) if (Array.isArray(list)) candidateDigits += list.length
  return {
    stateId: entry.stateId,
    ref: entry.ref,
    tag: snapshot.tag || ('@' + (snapshot.puzzle || 'MaEw') + '#' + entry.stateId),
    purpose: entry.purpose,
    at: entry.at,
    summary: snapshot.summary || '',
    filled: counts.filled,
    candidateCells: counts.candidateCells,
    candidateDigits,
    colorCells: counts.colorCells,
    borders: counts.borders,
  }
}

function valuesTextOf(values) {
  let text = ''
  for (let r = 1; r <= 9; r += 1) {
    for (let c = 1; c <= 9; c += 1) {
      const value = values && values['r' + r + 'c' + c]
      text += Number.isInteger(value) && value >= 1 && value <= 9 ? String(value) : '0'
    }
  }
  return text
}

function colorGroupsOf(colors) {
  const groups = {}
  for (const [cell, color] of Object.entries(colors || {})) {
    if (typeof color !== 'string' || color === '') continue
    if (!groups[color]) groups[color] = []
    groups[color].push(cell)
  }
  return groups
}

function buildLiveStateFromSnapshot(snapshot, card, now) {
  const values = isPlainObject(snapshot.values) ? snapshot.values : {}
  const candidates = isPlainObject(snapshot.candidates) ? snapshot.candidates : {}
  const colors = isPlainObject(snapshot.colors) ? snapshot.colors : {}
  const tag = typeof snapshot.tag === 'string' && snapshot.tag !== ''
    ? snapshot.tag
    : '@' + (snapshot.puzzle || card.id || 'MaEw') + '#' + snapshot.stateId
  const valuesText = typeof snapshot.valuesText === 'string' && snapshot.valuesText.length === 81
    ? snapshot.valuesText
    : valuesTextOf(values)
  const colorGroups = isPlainObject(snapshot.colorGroups) ? snapshot.colorGroups : colorGroupsOf(colors)
  const live = {
    schema: 'sudoku-board/snapshot@1',
    puzzle: snapshot.puzzle || card.id || 'MaEw',
    stateId: snapshot.stateId,
    tag,
    ref: tag + ':live',
    purpose: 'live',
    summary: snapshot.summary || '',
    originalTag: tag,
    edited: false,
    newCells: Array.isArray(snapshot.newCells) ? snapshot.newCells : [],
    values,
    valuesText,
    candidates,
    colors,
    colorGroups,
    fills: typeof snapshot.fills === 'string' ? snapshot.fills : '',
    borders: Array.isArray(snapshot.borders) ? snapshot.borders : [],
    frames: Array.isArray(snapshot.frames) ? snapshot.frames : [],
    clues: snapshot.clues || card.clues || null,
    borderColor: snapshot.borderColor || card.borderColor || '',
    title: card.title || snapshot.title || 'MaEw · 当前盘面',
    subtitle: card.subtitle || snapshot.subtitle || '',
    savedAt: now,
  }
  if (typeof snapshot.variant === 'string' && snapshot.variant !== '') live.variant = snapshot.variant
  if (isPlainObject(snapshot.givens) && Object.keys(snapshot.givens).length > 0) live.givens = snapshot.givens
  if (Array.isArray(snapshot.links) && snapshot.links.length > 0) live.links = snapshot.links
  if (isPlainObject(snapshot.candColors) && Object.keys(snapshot.candColors).length > 0) live.candColors = snapshot.candColors
  if (isPlainObject(snapshot.twoNets) && Object.keys(snapshot.twoNets).length > 0) live.twoNets = snapshot.twoNets
  if (Array.isArray(snapshot.als) && snapshot.als.length > 0) live.als = snapshot.als
  if (Array.isArray(snapshot.assumptions) && snapshot.assumptions.length > 0) live.assumptions = snapshot.assumptions
  {
    const selection = normalizeSelection(snapshot.selection)
    const multi = typeof snapshot.multi === 'boolean' ? snapshot.multi : selection.length > 1
    if (multi || selection.length > 0) {
      live.multi = multi
      if (selection.length > 0) live.selection = selection
    }
  }
  return live
}

function restoreBacktrackEntry(entry, opts) {
  const snapshot = entry.snapshot
  const card = snapshotToCard(snapshot)
  if (!card) return { error: 'cannot convert snapshot to a card' }
  if (!ensureDir(STATE_DIR)) return { error: 'cannot create state directory' }
  const now = new Date().toISOString()
  const previousSidebar = readJson(SIDEBAR_FILE)
  const previous = previousSidebar && previousSidebar.state
    ? {
        stateId: String(previousSidebar.state.stateId || ''),
        at: typeof previousSidebar.at === 'string' ? previousSidebar.at : '',
        summary: String(previousSidebar.state.summary || ''),
      }
    : null
  const liveState = buildLiveStateFromSnapshot(snapshot, card, now)
  const sessionIds = []
  if (opts && opts.session) sessionIds.push(String(opts.session))
  if (previousSidebar && typeof previousSidebar.sessionId === 'string' && previousSidebar.sessionId !== '') sessionIds.push(previousSidebar.sessionId)
  const uniqueSessions = [...new Set(sessionIds.filter(Boolean))]
  const primarySession = uniqueSessions[0] || 'sidebar'
  try {
    const entries = []
    for (const sessionId of uniqueSessions) {
      const file = sidebarFileFor(sessionId)
      if (file) entries.push({ file, text: JSON.stringify({ sessionId, at: now, state: liveState }, null, 2) + '\n' })
    }
    entries.push({ file: SIDEBAR_FILE, text: JSON.stringify({ sessionId: primarySession, at: now, state: liveState }, null, 2) + '\n' })
    entries.push({ file: CURRENT_CARD_FILE, text: JSON.stringify({ updatedAt: now, card }, null, 2) + '\n' })
    entries.push({
      file: BACKTRACK_FILE,
      text: JSON.stringify({
        at: now,
        ref: entry.ref,
        stateId: entry.stateId,
        purpose: entry.purpose,
        previous,
        summary: snapshot.summary || '',
      }, null, 2) + '\n',
    })
    writeStateFiles(entries)
  } catch (error) {
    return { error: 'cannot restore snapshot: ' + String(error && error.message ? error.message : error) }
  }
  return { at: now, previous, sessionIds: uniqueSessions, cardUpdated: true, sidebarUpdated: true }
}

/**
 * Puzzle that automatic backtracking should stay within: the current-card puzzle
 * when it was just (re)written, else the newest tag snapshot's puzzle, else the
 * sidebar seed. Prevents restoring another puzzle's snapshot in a mixed history.
 */
function currentPuzzleForBacktrack() {
  const stored = readJson(CURRENT_CARD_FILE)
  const latest = loadLatest()
  const storedAt = stored && typeof stored.updatedAt === 'string' ? Date.parse(stored.updatedAt) || 0 : 0
  const latestAt = latest ? Date.parse(latest.receivedAt || latest.savedAt || '') || 0 : 0
  if (stored && stored.card && typeof stored.card.id === 'string' && stored.card.id !== '' && (!latest || storedAt >= latestAt)) {
    return stored.card.id
  }
  if (latest && typeof latest.puzzle === 'string' && latest.puzzle !== '') return latest.puzzle
  if (stored && stored.card && typeof stored.card.id === 'string' && stored.card.id !== '') return stored.card.id
  const sb = readJson(SIDEBAR_FILE)
  if (sb && sb.state && typeof sb.state.puzzle === 'string' && sb.state.puzzle !== '') return sb.state.puzzle
  try {
    const current = loadCurrentCard()
    if (current && current.card && typeof current.card.id === 'string' && current.card.id !== '') return current.card.id
  } catch { /* ignore */ }
  return ''
}

function backtrackAction(args, session) {
  const dryRun = !!(args && (args.dryRun === true || args.dryRun === 'true' || args.dryRun === '1' || args.dryRun === 1))
  const wantedId = args && args.id !== undefined && args.id !== null ? String(args.id).trim() : ''
  let chosen = null
  const skipped = []
  let scanned = 0
  if (wantedId !== '') {
    const stateId = normalizeStateId(wantedId)
    if (!stateId) return { ok: false, error: 'pass id = 8-hex stateId or a tag such as @MaEw#1a2b3c4d:record / @Mefr#1a2b3c4d:record' }
    const snapshot = loadSnapshot(stateId)
    if (!snapshot) return { ok: false, error: 'snapshot ' + stateId + ' not found; cannot restore' }
    const entries = backtrackEntries()
    chosen = entries.find((entry) => entry.stateId === stateId) || null
    if (!chosen) {
      const purpose = BACKTRACK_PURPOSES.indexOf(snapshot.purpose) >= 0
        ? snapshot.purpose
        : (Array.isArray(snapshot.purposes) ? (snapshot.purposes.find((p) => BACKTRACK_PURPOSES.indexOf(p) >= 0) || 'record') : 'record')
      const at = snapshot.receivedAt || snapshot.savedAt || ''
      chosen = {
        stateId,
        purpose,
        ref: snapshot.ref || ('@' + (snapshot.puzzle || 'MaEw') + '#' + stateId + ':' + purpose),
        at,
        time: Date.parse(at) || 0,
        snapshot,
        source: 'snapshot',
      }
    }
    scanned = 1
    const verdict = validateSnapshot(chosen.snapshot)
    if (!verdict.ok) {
      return {
        ok: false,
        error: 'snapshot ' + chosen.ref + ' has errors; not restored',
        stateId: chosen.stateId,
        ref: chosen.ref,
        errors: verdict.errors,
      }
    }
  } else {
    const allEntries = backtrackEntries()
    const targetPuzzle = currentPuzzleForBacktrack()
    const entries = targetPuzzle
      ? allEntries.filter((entry) => String(entry.snapshot.puzzle || 'MaEw') === targetPuzzle)
      : allEntries
    for (const entry of entries) {
      scanned += 1
      const verdict = validateSnapshot(entry.snapshot)
      if (verdict.ok) { chosen = entry; break }
      skipped.push({
        stateId: entry.stateId,
        ref: entry.ref,
        purpose: entry.purpose,
        at: entry.at,
        errors: verdict.errors.slice(0, 16),
      })
    }
    if (!chosen) {
      if (entries.length === 0) {
        if (allEntries.length === 0) return { ok: false, error: 'no record/analyze/hint snapshots found' }
        return {
          ok: false,
          error: 'no record/analyze/hint snapshots found for puzzle ' + targetPuzzle,
          puzzle: targetPuzzle || undefined,
          scanned: 0,
          skipped: [],
        }
      }
      return {
        ok: false,
        error: 'no error-free snapshot found among ' + entries.length + ' tag snapshot(s)',
        puzzle: targetPuzzle || undefined,
        scanned,
        skipped,
      }
    }
  }
  const summary = backtrackSummary(chosen)
  if (dryRun) return { ok: true, dryRun: true, restored: summary, skipped, scanned }
  const result = restoreBacktrackEntry(chosen, { session })
  if (result.error) return { ok: false, error: result.error, skipped, scanned }
  return {
    ok: true,
    dryRun: false,
    restored: Object.assign({}, summary, { restoredAt: result.at }),
    skipped,
    scanned,
    previous: result.previous,
    note: '已写回 current-card.json 与右侧栏 live state（sidebar.json / 按会话）；请刷新页面让右侧栏重新载入；已打开的旧页面可能继续心跳旧状态，刷新后即以恢复的盘面为准。',
  }
}

function validSnapshot(raw, stateId, purpose) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'missing snapshot'
  if (String(raw.stateId || '') !== stateId) return 'snapshot.stateId does not match'
  if (!raw.puzzle || typeof raw.puzzle !== 'string') return 'snapshot.puzzle missing'
  const ref = '@' + raw.puzzle + '#' + stateId + ':' + purpose
  if (raw.ref !== ref) return 'snapshot.ref mismatch (expected ' + ref + ')'
  if (!raw.values || typeof raw.values !== 'object' || Array.isArray(raw.values)) return 'snapshot.values missing'
  return ''
}

function saveSnapshot(body) {
  const purpose = String((body && body.purpose) || '')
  if (PURPOSES.indexOf(purpose) === -1) return { status: 400, error: 'purpose must be record | analyze | hint' }
  const stateId = normalizeStateId(body && body.stateId)
  if (!stateId) return { status: 400, error: 'stateId must be 8 lowercase hex chars' }
  const snapshot = body && body.snapshot
  const invalid = validSnapshot(snapshot, stateId, purpose)
  if (invalid) return { status: 400, error: invalid }
  if (!ensureDir(SNAPSHOT_DIR)) return { status: 500, error: 'cannot create state directory' }

  const now = new Date().toISOString()
  const previous = loadSnapshot(stateId) || {}
  const purposes = Array.isArray(previous.purposes) ? previous.purposes.slice() : []
  if (purposes.indexOf(purpose) === -1) purposes.push(purpose)
  const tagCells = normalizeSelection(snapshot && snapshot.selection)
  const record = Object.assign({}, snapshot, {
    purpose,
    purposes,
    receivedAt: now,
  })
  if (tagCells.length > 1) record.selection = tagCells
  else delete record.selection
  if (!record.savedAt) record.savedAt = now
  const text = JSON.stringify(record, null, 2) + '\n'
  try {
    writeStateFiles([{ file: join(SNAPSHOT_DIR, stateId + '.json'), text }, { file: LATEST_FILE, text }])
    // The tag snapshot is now the key state: strip a duplicate full `state` from a
    // matching reference record (keep the selection; it resolves through snapshots/**).
    const refFile = vibeRefFile(stateId)
    const refRecord = readJson(refFile)
    if (refRecord && isPlainObject(refRecord.state) && stateSignature(refRecord.state) === stateSignature(record)) {
      delete refRecord.state
      refRecord.stateRef = 'snapshots/' + stateId + '.json'
      writeStateJson(refFile, refRecord)
    }
    appendFileSync(HISTORY_FILE, JSON.stringify({
      at: now,
      stateId,
      purpose,
      ref: record.ref,
      tag: record.tag,
      puzzle: record.puzzle,
      summary: record.summary || '',
      edited: record.edited === true,
      ...(tagCells.length > 1 ? { cells: tagCells } : {}),
      ...countMarks(record),
    }) + '\n')
  } catch (error) {
    return { status: 500, error: 'cannot write snapshot: ' + String(error && error.message ? error.message : error) }
  }
  scheduleCleanup(null, { force: true, keepStateIds: [stateId] })
  return { status: 200, record }
}

/* ------------------------------------------------- sudokuagent fast-think */

/** True for one agent-loop LLM request (same shape test as the sokonanoda fast path). */
function isLoopRequestShape(options) {
  return options !== null && typeof options === 'object'
    && options.purpose === undefined
    && Array.isArray(options.messages) && options.messages.length > 0
    && typeof options.sessionId === 'string' && options.sessionId !== ''
    && Object.isFrozen(options)
}

function loadFastSessions() {
  const data = readJson(FAST_SESSIONS_FILE)
  if (data && isPlainObject(data) && isPlainObject(data.sessions)) return data
  return { schema: 'sudoku-board/fast-think-sessions@1', sessions: {} }
}

function saveFastSessions(data) {
  if (!ensureDir(STATE_DIR)) return false
  try { writeStateText(FAST_SESSIONS_FILE, JSON.stringify(data, null, 2) + '\n'); return true } catch { return false }
}

/** Does this session already have Sudoku state (per-session live/sidebar or a reference)? */
function sessionHasSudokuState(session) {
  const safe = safeSession(session)
  if (!safe) return false
  for (const file of [liveFileFor(session), sidebarFileFor(session)]) {
    if (!file) continue
    const found = readJson(file)
    if (found && found.state) return true
  }
  for (const file of [LIVE_FILE, SIDEBAR_FILE]) {
    const found = readJson(file)
    if (found && found.state && safeSession(found.sessionId) === safe) return true
  }
  try {
    for (const name of readdirSync(VIBE_REF_DIR)) {
      if (!/^[0-9a-f]{8}\.json$/.test(name)) continue
      const ref = readJson(join(VIBE_REF_DIR, name))
      if (ref && safeSession(ref.sessionId) === safe && (isPlainObject(ref.state) || loadSnapshot(extractStateId(ref.stateId)))) return true
    }
  } catch { /* best effort */ }
  return false
}

/**
 * Current board for THIS session only: per-session live/sidebar, or the global
 * live/sidebar when its sessionId matches. Never falls back to another
 * session's board (explicit /sudoku-fast-think on must not write a foreign card).
 */
function fastCurrentState(session) {
  const safe = safeSession(session)
  if (!safe) return null
  for (const file of [liveFileFor(session), sidebarFileFor(session)]) {
    if (!file) continue
    const data = readJson(file)
    if (data && data.state) return { state: data.state, stateId: String(data.state.stateId || '') || null }
  }
  for (const file of [LIVE_FILE, SIDEBAR_FILE]) {
    const data = readJson(file)
    if (data && data.state && safeSession(data.sessionId) === safe) return { state: data.state, stateId: String(data.state.stateId || '') || null }
  }
  return null
}

/**
 * Session policy: explicit on/off wins; otherwise auto-enable sessions that
 * already have Sudoku state (the current chat with a card/live/reference).
 * Subagent sessions have no Sudoku state → never auto-enabled.
 */
function fastSessionState(session) {
  const safe = safeSession(session)
  if (!safe) return { enabled: false, explicit: null, auto: false }
  const data = loadFastSessions()
  const explicit = data.sessions[safe] === true ? true : (data.sessions[safe] === false ? false : null)
  const auto = sessionHasSudokuState(session)
  let enabled = explicit === null ? auto : explicit
  if (process.env.SUDOKU_FAST_THINK === '0' || process.env.SUDOKU_FAST_THINK === 'off') enabled = false
  return { enabled, explicit, auto }
}

function setFastSessionState(session, enable) {
  const safe = safeSession(session)
  if (!safe) return { ok: false, error: 'session id unavailable' }
  const data = loadFastSessions()
  data.sessions[safe] = enable === true
  const saved = saveFastSessions(data)
  return saved ? { ok: true, sessions: data.sessions } : { ok: false, error: 'cannot write ' + FAST_SESSIONS_FILE }
}

function appendFastLog(entry) {
  try {
    if (!ensureDir(STATE_DIR)) return
    appendFileSync(FAST_LOG_FILE, JSON.stringify({ at: new Date().toISOString(), agent: FAST_AGENT, version: FAST_THINK_VERSION, ...entry }) + '\n')
  } catch { /* best effort */ }
}

function readFastLog(limit) {
  try {
    const raw = readFileSync(FAST_LOG_FILE, 'utf8').trim()
    if (!raw) return []
    const rows = raw.split('\n').slice(-Math.max(1, Math.min(100, Number(limit) || 10)))
    return rows.map((line) => { try { return JSON.parse(line) } catch { return null } }).filter(Boolean)
  } catch { return [] }
}

/**
 * Base state to restore for "撤销": only safe when the live board is exactly the
 * result of the latest non-restore apply/vibe-log entry for this session (so
 * manual edits after that apply are never silently discarded). Returns null
 * when undo is ambiguous/unavailable.
 */
function fastUndoBase(session) {
  try {
    const raw = readFileSync(VIBE_LOG_FILE, 'utf8').trim()
    if (!raw) return null
    const want = safeSession(session)
    const current = fastCurrentState(session)
    const liveId = current && current.stateId ? current.stateId : ''
    if (!liveId) return null // no current board of this session → never guess from another session
    const lines = raw.split('\n')
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      let entry
      try { entry = JSON.parse(lines[i]) } catch { continue }
      if (!entry || typeof entry !== 'object' || !entry.baseStateId || !entry.stateId) continue
      if (want && entry.sessionId && safeSession(entry.sessionId) !== want) continue
      if (entry.restore === true) continue
      if (liveId && entry.stateId !== liveId) return null // manual edits happened after the latest apply
      return entry.baseStateId
    }
  } catch { /* best effort */ }
  return null
}

/** Short note for pre-existing/stale warnings returned by applyAction (never more than 2, never a full dump). */
function fastWarningsNote(warnings, skipStale = false) {
  const list = (Array.isArray(warnings) ? warnings : [])
    .filter((w) => typeof w === 'string' && w.trim() !== '' && !(skipStale && /失效候选|stale candidates?/i.test(w)))
    .slice(0, 2)
    .map((w) => w.trim().slice(0, 120))
  return list.length ? '提示：' + list.join('；') : ''
}

/** Apply a planned fast decision through the same applyAction validation/persistence path as the tool. */
function executeFastDecision(decision, ctx) {
  const session = ctx && ctx.sessionId ? ctx.sessionId : ''
  const source = decision.source || '（快思考）'
  const baseId = ctx && ctx.stateId ? ctx.stateId : null

  if (decision.textOnly) {
    if (decision.kind === 'check') {
      let body
      try {
        const validation = validateSnapshot(decision.state || ctx.state)
        const list = Array.isArray(validation.errors) ? validation.errors : []
        if (validation.ok === true || list.length === 0) body = '盘面检查通过：没有发现给定/重复/候选冲突。'
        else {
          const shown = list.slice(0, 8).map((e) => '- ' + e).join('\n')
          body = '盘面检查发现 ' + String(list.length) + ' 个问题：\n' + shown + (list.length > 8 ? '\n- …' : '')
        }
      } catch (error) {
        body = '盘面检查失败：' + String(error && error.message ? error.message : error)
      }
      return { handled: true, kind: 'check', rule: 'check', mode: 'fast', stateIdBefore: baseId, stateIdAfter: null, text: body + '\n\n' + source }
    }
    return {
      handled: true, kind: decision.kind, rule: decision.rule, mode: 'fast', inert: Boolean(decision.inert),
      stateIdBefore: baseId, stateIdAfter: null, text: decision.text || '',
    }
  }

  let base = decision.baseStateId || null
  if (decision.kind === 'undo') {
    base = fastUndoBase(session)
    if (!base) {
      return {
        handled: true, kind: 'undo', rule: 'undo', mode: 'fast', stateIdBefore: baseId, stateIdAfter: null,
        text: '暂时无法自动撤销：可能还没有可撤销的改盘记录，或盘面在最近一次改盘后又手动改过。请说明要撤销到哪一步，或说「回溯」回到历史 tag。\n\n' + source,
      }
    }
  }
  // No-quote commands use the exact live/sidebar state the planner read; never
  // let resolveApplyBase('current') pick a newer reference (or another session's
  // board) over the live board.
  if (!base) base = baseId || null
  if (!base) {
    return {
      handled: true, kind: decision.kind, rule: decision.rule, mode: 'fast-error', stateIdBefore: null, stateIdAfter: null,
      text: '未执行：没有找到当前盘面，请先在最新卡片上选格或打开右侧栏「数独」再试。\n\n' + source,
    }
  }
  let result
  try {
    result = applyAction({ base, ops: decision.ops, meta: decision.meta, selection: decision.selection || [] }, session)
  } catch (error) {
    result = { ok: false, errors: [String(error && error.message ? error.message : error)] }
  }
  if (!result || result.ok !== true) {
    const detail = (result && Array.isArray(result.errors) ? result.errors : ['apply failed']).join('；')
    if (decision.kind === 'technique') return { fallback: true, why: 'apply-failed', rule: decision.rule, detail }
    return {
      handled: true, kind: decision.kind, rule: decision.rule, mode: 'fast-error', stateIdBefore: baseId, stateIdAfter: null,
      text: '未执行：' + detail + '\n\n' + source,
    }
  }
  const changed = result.changed === true
  const before = result.baseStateId || baseId || base
  const after = result.stateId || null
  const changes = Array.isArray(result.changes) ? result.changes : []
  const warningNote = fastWarningsNote(result.warnings, decision.kind === 'technique')
  if (!changed) {
    let body
    switch (decision.kind) {
      case 'technique': body = (decision.prefix || '盘面没有变化。') + '\n盘面没有变化，未生成新卡。'; break
      case 'clean-candidates': body = '没有失效候选，盘面不变。'; break
      case 'auto-candidates': body = decision.mode === 'replace' ? '候选已经是合法状态，盘面不变。' : '候选无需补全，盘面不变。'; break
      case 'fill': body = '填入后盘面没有变化（该格已是这个数字）。'; break
      case 'remove-candidates': body = '所选格没有这些候选，盘面不变。'; break
      case 'undo': body = '盘面已经处于目标状态。'; break
      default: body = '盘面没有变化。'
    }
    return {
      handled: true, kind: decision.kind, rule: decision.rule, mode: 'fast-noop', stateIdBefore: before, stateIdAfter: after,
      text: body + (warningNote ? '\n' + warningNote : '') + '\n\n' + source,
    }
  }
  let body
  switch (decision.kind) {
    case 'technique':
      body = decision.prefix || '已应用。'
      break
    case 'clean-candidates': {
      const items = changes.map((c) => String(c).replace(/^删候选\s*/, '')).filter(Boolean)
      body = '已清理 ' + String(changes.length) + ' 个失效候选' + (items.length ? '：' + items.slice(0, 16).join('、') + (items.length > 16 ? ' …' : '') : '') + '。'
      break
    }
    case 'auto-candidates':
      body = (decision.mode === 'replace' ? '已重新标注候选' : '已补全候选') + '（' + String(changes.length) + ' 处改动）。'
      break
    case 'fill': {
      const fills = Array.isArray(decision.fills) && decision.fills.length
        ? decision.fills.map((f) => f.cell + '=' + f.digit).join('、')
        : changes.map((c) => String(c).replace(/^填\s*/, '')).join('、')
      body = '已填 ' + fills + '。'
      break
    }
    case 'remove-candidates':
      body = '已从所选格删除候选 ' + (Array.isArray(decision.digits) ? decision.digits.join('、') : '') + '（' + String(changes.length) + ' 处改动）。'
      break
    case 'undo':
      body = '已撤销，回到 ' + String(after || result.stateId || '') + '。'
      break
    default:
      body = '已应用。'
  }
  const text = body + (warningNote ? '\n' + warningNote : '') + '\n\n' + source + '\n\n' + (result.cardFence || '')
  return { handled: true, kind: decision.kind, rule: decision.rule, mode: 'fast', stateIdBefore: before, stateIdAfter: after, text, card: Boolean(result.cardFence) }
}

/** Resolve the state for a fast turn: quoted reference first, else current live/sidebar. */
function runFastTurn(text, sessionId) {
  let candidate
  try { candidate = classifyFastText(text) } catch { candidate = null }
  if (!candidate) return { fallback: true, why: 'not-fast' }
  let state = null
  let stateId = null
  let selection = []
  if (candidate.quote) {
    const quote = candidate.quote
    const snap = loadSnapshot(quote.stateId)
    const ref = loadReference(quote.stateId)
    const refSel = ref && Array.isArray(ref.selection) ? normalizeSelection(ref.selection) : []
    const snapSel = snap ? normalizeSelection(snap.selection) : []
    // Tag-with-cells (`@Mefr#id:analyze[cells]`) → the key snapshot is the current board
    // (a same-stateId reference may carry stale annotations); selection = tag cells →
    // snapshot.selection → reference selection. Legacy `[cells@...]` quote → reference first.
    if (quote.purpose && snap) {
      state = snap
      stateId = quote.stateId
      selection = quote.cells.length ? quote.cells.slice() : (snapSel.length ? snapSel : refSel)
    } else if (ref && ref.state) {
      state = ref.state
      stateId = quote.stateId
      selection = quote.cells.length ? quote.cells.slice() : refSel
    } else if (snap) {
      state = snap
      stateId = quote.stateId
      selection = quote.cells.length ? quote.cells.slice() : snapSel
    } else {
      return { fallback: true, why: 'reference-missing', rule: candidate.rule }
    }
  } else {
    const current = fastCurrentState(sessionId)
    if (current) { state = current.state; stateId = current.stateId || null }
    selection = []
  }
  let decision
  try {
    decision = planFastTurn({ text, state, stateId, selection })
  } catch (error) {
    return { fallback: true, why: 'plan-error', rule: candidate.rule, detail: String(error && error.message ? error.message : error) }
  }
  if (!decision || decision.fallback) return { fallback: true, why: (decision && decision.why) || 'not-fast', rule: candidate.rule, detail: decision && decision.detail ? String(decision.detail) : '' }
  // A no-quote write/next/check needs this session's own board; without it we
  // fall back instead of letting applyAction('current') pick another state.
  if (decision.apply === true && decision.base === 'current' && !candidate.quote && !stateId) {
    return { fallback: true, why: 'no-state', rule: decision.rule }
  }
  try {
    return executeFastDecision(decision, { text, sessionId, quote: candidate.quote, state, stateId, selection, candidate })
  } catch (error) {
    return { fallback: true, why: 'execute-error', rule: candidate.rule, detail: String(error && error.message ? error.message : error) }
  }
}

/** Stream a plain assistant reply in the same chunk protocol as the model path. */
async function* synthesizeTextChunks(text, size = 160) {
  const content = typeof text === 'string' ? text : String(text == null ? '' : text)
  yield { type: 'block-start', index: 0, blockType: 'text' }
  for (let offset = 0; offset < content.length; offset += size) {
    yield { type: 'text-delta', index: 0, text: content.slice(offset, offset + size) }
  }
  yield { type: 'block-end', index: 0, block: { type: 'text', text: content } }
  yield { type: 'finish', reason: { kind: 'stop' } }
}

function fastLogSummary(entry) {
  const e = entry && typeof entry === 'object' ? entry : {}
  return { at: e.at || '', mode: e.mode || '', kind: e.kind || '', rule: e.rule || '', ms: Number.isFinite(e.ms) ? e.ms : null, stateIdBefore: e.stateIdBefore || null, stateIdAfter: e.stateIdAfter || null, why: e.why || '', text: e.text || '' }
}

export function apply(ctx) {
  runCleanupNow(null, { force: true }) // prune/compact the key-state store once at plugin load (immediate)
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: PREFIX,
    handler: async (req, res) => {
      const url = new URL(req.url || '/', 'http://localhost')
      const pathname = url.pathname
      if (pathname === PREFIX + '/snapshot' && req.method === 'POST') {
        if (!sameOrigin(req)) { sendJson(res, 403, { ok: false, error: 'cross-origin' }); return }
        try {
          const body = JSON.parse(await readBody(req) || '{}')
          const result = saveSnapshot(body)
          if (result.error) { sendJson(res, result.status, { ok: false, error: result.error }); return }
          const record = result.record
          // 记录 / 分析 / 提示 = 存档 + 同步当前盘 (2026-12-23, user: "“记录”“分析”“提示”都应该有记录和同步的意思").
          // Every tag-button snapshot is saved as the shared current board: rewrite
          // current-card + sidebar/live mirrors so other devices' right sidebars auto-follow
          // it. (2026-12-22's rule that tag snapshots never override current-card applied to
          // the GET fallback; now the tag-click POST explicitly writes current-card.)
          // GET /current-card still falls back to the newest snapshot only when no
          // current-card exists.
          let synced = false
          let syncWarning = ''
          try {
            const card = snapshotToCard(record)
            if (!card) {
              syncWarning = 'cannot convert ' + record.purpose + ' snapshot to a current-card'
            } else {
              const syncSession = typeof body.sessionId === 'string' ? body.sessionId : ''
              writeCurrentStateMirror(record, card, syncSession, new Date().toISOString())
              synced = true
            }
          } catch (error) {
            syncWarning = record.purpose + ' saved, but syncing current-card failed: ' + String(error && error.message ? error.message : error)
          }
          sendJson(res, 200, {
            ok: true,
            stateId: record.stateId,
            purpose: record.purpose,
            tag: record.tag,
            ref: record.ref,
            stored: true,
            synced,
            ...(syncWarning ? { syncWarning } : {}),
          })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: String(error && error.message ? error.message : error) })
        }
        return
      }
      if (pathname === PREFIX + '/puzzles' && req.method === 'GET') {
        const session = url.searchParams.get('sessionId') || ''
        sendJson(res, 200, puzzlesPayload(session))
        return
      }
      if (pathname === PREFIX + '/puzzle' && req.method === 'GET') {
        const rawId = url.searchParams.get('id') || ''
        if (rawId) {
          const id = normalizePuzzleId(rawId)
          if (!id) { sendJson(res, 404, { ok: false, error: 'unknown puzzle id; available: Nx01–Nx65' }); return }
          const entry = PUZZLE_BY_ID.get(id)
          const saved = readPuzzleProgress(id)
          const card = saved && saved.card ? saved.card : puzzleCatalogCard(entry)
          sendJson(res, 200, {
            ok: true, id, title: card.title || entry.title, card,
            restored: Boolean(saved && saved.card), source: saved && saved.card ? 'saved' : 'catalog',
            stateId: saved && saved.stateId ? saved.stateId : puzzleStateForCard(card, new Date().toISOString()).stateId,
            level: entry.level, seScore: entry.seScore, seLevel: entry.seLevel,
          })
          return
        }
        const current = loadCurrentCard()
        const cid = current.card && current.card.id ? String(current.card.id) : ''
        const entry = PUZZLE_BY_ID.get(cid) || null
        sendJson(res, 200, {
          ok: true, id: cid, title: (current.card && current.card.title) || cid, card: current.card,
          updatedAt: current.updatedAt || '', puzzleSwitch: current.puzzleSwitch === true,
          inCatalog: Boolean(entry), restored: Boolean(readPuzzleProgress(cid)),
          level: entry ? entry.level : '', seScore: entry ? entry.seScore : null, seLevel: entry ? entry.seLevel : '',
        })
        return
      }
      if (pathname === PREFIX + '/puzzle' && req.method === 'POST') {
        if (!sameOrigin(req)) { sendJson(res, 403, { ok: false, error: 'cross-origin' }); return }
        try {
          const body = JSON.parse(await readBody(req) || '{}')
          const id = normalizePuzzleId(body && (body.id || body.puzzle || body.puzzleId))
          if (!id) { sendJson(res, 400, { ok: false, error: 'body.id must be a built-in catalog id Nx01–Nx65 (e.g. "Nx55")' }); return }
          const session = body && typeof body.sessionId === 'string' ? body.sessionId : ''
          const result = switchPuzzle(id, session)
          if (!result.ok) { sendJson(res, 400, result); return }
          sendJson(res, 200, result)
        } catch (error) {
          sendJson(res, 400, { ok: false, error: String(error && error.message ? error.message : error) })
        }
        return
      }
      if (pathname === PREFIX + '/puzzle-progress' && req.method === 'POST') {
        if (!sameOrigin(req)) { sendJson(res, 403, { ok: false, error: 'cross-origin' }); return }
        try {
          const body = JSON.parse(await readBody(req) || '{}')
          const id = normalizePuzzleId(body && (body.id || body.puzzle || body.puzzleId))
          if (!id) { sendJson(res, 400, { ok: false, error: 'body.id must be a built-in catalog id Nx01–Nx65' }); return }
          const cleared = removePuzzleProgress(id)
          sendJson(res, 200, { ok: true, id, cleared, clearedAt: new Date().toISOString() })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: String(error && error.message ? error.message : error) })
        }
        return
      }
      if (pathname === PREFIX + '/current-card' && req.method === 'GET') {
        const current = loadCurrentCard()
        const updatedAt = current.updatedAt || ''
        // P3: conditional GET — ETag (content hash) + If-None-Match → 304; ?since → tiny body.
        sendConditionalJson(req, res, { ok: true, card: current.card, source: current.source, updatedAt }, {
          version: updatedAt,
          since: url.searchParams.get('since') || '',
        })
        return
      }
      if (pathname === PREFIX + '/current-card' && req.method === 'POST') {
        if (!sameOrigin(req)) { sendJson(res, 403, { ok: false, error: 'cross-origin' }); return }
        try {
          const body = JSON.parse(await readBody(req) || '{}')
          const card = body && body.card
          if (!card || typeof card !== 'object' || Array.isArray(card)) {
            sendJson(res, 400, { ok: false, error: 'body.card must be a card spec object' })
            return
          }
          if (!ensureDir(STATE_DIR)) { sendJson(res, 500, { ok: false, error: 'cannot create state directory' }); return }
          const updatedAt = new Date().toISOString()
          writeStateJson(CURRENT_CARD_FILE, { updatedAt, card })
          sendJson(res, 200, { ok: true, updatedAt })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: String(error && error.message ? error.message : error) })
        }
        return
      }
      if (pathname === PREFIX + '/sidebar' && req.method === 'GET') {
        // P3: read-only sidebar mirror (per-session → global fallback) + conditional GET.
        const session = url.searchParams.get('sessionId') || ''
        const record = loadSidebar(session)
        if (!record) { sendJson(res, 404, { ok: false, error: 'sidebar state not found' }); return }
        const atMs = Date.parse(record.at || '') || 0
        const payload = {
          ok: true, source: 'sidebar', sessionId: record.sessionId || '', at: record.at || '',
          ageMs: atMs ? Math.max(0, Date.now() - atMs) : null, state: record.state,
        }
        sendConditionalJson(req, res, payload, {
          version: typeof record.at === 'string' ? record.at : '',
          since: url.searchParams.get('since') || '',
          etagSource: JSON.stringify({ sessionId: record.sessionId || '', at: record.at || '', state: record.state }),
        })
        return
      }
      if (pathname === PREFIX + '/sidebar' && req.method === 'POST') {
        if (!sameOrigin(req)) { sendJson(res, 403, { ok: false, error: 'cross-origin' }); return }
        try {
          const body = JSON.parse(await readBody(req) || '{}')
          const result = saveSidebarState(body)
          if (result.error) { sendJson(res, result.status, { ok: false, error: result.error }); return }
          sendJson(res, 200, {
            ok: true,
            sessionId: result.record.sessionId,
            stateId: String(result.record.state.stateId || ''),
            summary: String(result.record.state.summary || ''),
            at: result.record.at,
          })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: String(error && error.message ? error.message : error) })
        }
        return
      }
      if (pathname === PREFIX + '/backtrack' && req.method === 'POST') {
        if (!sameOrigin(req)) { sendJson(res, 403, { ok: false, error: 'cross-origin' }); return }
        try {
          const body = JSON.parse(await readBody(req) || '{}')
          const result = backtrackAction(body, typeof body.sessionId === 'string' ? body.sessionId : undefined)
          sendJson(res, result.ok ? 200 : 400, result)
        } catch (error) {
          sendJson(res, 400, { ok: false, error: String(error && error.message ? error.message : error) })
        }
        return
      }
      if (pathname === PREFIX + '/reference' && req.method === 'POST') {
        if (!sameOrigin(req)) { sendJson(res, 403, { ok: false, error: 'cross-origin' }); return }
        try {
          const body = JSON.parse(await readBody(req) || '{}')
          const result = saveReference(body)
          if (result.error) { sendJson(res, result.status, { ok: false, error: result.error }); return }
          sendJson(res, 200, { ok: true, stateId: result.record.stateId, selection: result.record.selection, at: result.record.at })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: String(error && error.message ? error.message : error) })
        }
        return
      }
      if (pathname === PREFIX + '/reference' && req.method === 'GET') {
        const stateId = extractStateId(url.searchParams.get('id'))
        const record = stateId ? loadReference(stateId) : null
        if (!record) { sendJson(res, 404, { ok: false, error: 'reference not found' }); return }
        sendJson(res, 200, { ok: true, reference: record })
        return
      }
      if (pathname === PREFIX + '/live' && req.method === 'POST') {
        if (!sameOrigin(req)) { sendJson(res, 403, { ok: false, error: 'cross-origin' }); return }
        try {
          const body = JSON.parse(await readBody(req) || '{}')
          const result = saveLiveState(body)
          if (result.error) { sendJson(res, result.status, { ok: false, error: result.error }); return }
          sendJson(res, 200, { ok: true, sessionId: result.record.sessionId, stateId: String(result.record.state.stateId || ''), at: result.record.at })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: String(error && error.message ? error.message : error) })
        }
        return
      }
      if (pathname === PREFIX + '/live' && req.method === 'GET') {
        const session = url.searchParams.get('sessionId') || ''
        const record = loadLiveState(session)
        if (!record) { sendJson(res, 404, { ok: false, error: 'live state not found' }); return }
        const atMs = Date.parse(record.at || '') || 0
        const payload = {
          ok: true, source: 'card', sessionId: record.sessionId || '', at: record.at || '',
          ageMs: atMs ? Math.max(0, Date.now() - atMs) : null, state: record.state,
        }
        sendConditionalJson(req, res, payload, {
          version: typeof record.at === 'string' ? record.at : '',
          since: url.searchParams.get('since') || '',
          etagSource: JSON.stringify({ sessionId: record.sessionId || '', at: record.at || '', state: record.state }),
        })
        return
      }
      if (pathname === PREFIX + '/health' && req.method === 'GET') {
        const latest = loadLatest()
        const current = loadCurrentCard()
        sendJson(res, 200, {
          ok: true,
          snapshots: listSnapshots().length,
          latestStateId: latest ? String(latest.stateId || '') : null,
          latestPurpose: latest ? String(latest.purpose || '') : null,
          historyLines: (() => { try { return readFileSync(HISTORY_FILE, 'utf8').split('\n').filter(Boolean).length } catch { return 0 } })(),
          currentCardSource: current.source,
          sidebar: sidebarStatus(),
        })
        return
      }
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('not found')
    },
  }), 'sudoku-board: snapshot routes')

  ctx.inject(['systemPrompt'], (scope) => {
    scope.effect(() => scope.systemPrompt.section({
      name: 'sudoku-board:guide',
      order: 2440,
      text: () => GUIDE,
    }), 'sudoku-board: prompt guide')
  })

  ctx.tools.register({
    name: 'sudoku_board',
    description: 'Read snapshots of edited Sudoku boards saved by interactive `sudoku-board` cards AND the live state of the same interactive editor in the right sidebar ("数独", formerly "数独 · MaEw"; the old sudoku.coach mirror / sudoku_live tool is retired). '
      + 'Boards are either chaos-construction (e.g. MaEw: unknown regions, 9-colour fills, region borders, outer clue sums) or classic Sudoku (`variant:"classic"`, e.g. Mefr: locked `givens`, fixed 3×3 boxes, optional no outer clues; snapshots carry `variant`/`givens`). '
      + 'With a card tag like `@MaEw#1a2b3c4d:record|analyze|hint` or `@Mefr#1a2b3c4d:record|analyze|hint` in the user message, read the snapshot: it is the source of truth for the edited marks, not the original fence and not the sidebar live state. Multi-select is marking only: it never auto-inserts a composer quote/reference; when 2+ cells were selected at tag click time the tag carries them (e.g. `@Mefr#1a2b3c4d:analyze[r2c1,r2c8]`, cells sorted row-major; plain tag when single/no selection) — parse those cells as the user selection and pass the whole tag to `reference`/`apply`/script `--text`. '
      + 'With NO card tag (e.g. the user asks about their current board / where stuck), call action "sidebar" first for the live marks auto-synced from the right-sidebar editor; if absent ask them to open the right-sidebar tab "数独". '
      + 'Snapshots/sidebar states include values, candidates, colours, borders, clues, summary, edited/originalTag, plus annotation layers links/candColors/twoNets/als and the unified-history record `history` ({nodes:[label...], current}; all tools share one timeline and one 撤销 button; 填数 is 假设 by default; no 假设 button) — legacy `assumptions` records may still appear in old snapshots. '
      + 'VIBE SUDOKU (Mefr demo): the user marks 2+ cells with 多选 (marking only — the card no longer auto-inserts a composer quote/reference and never steals focus), then clicks 记录/分析/提示; the inserted tag carries the cells, e.g. `@Mefr#1a2b3c4d:analyze[r3c1,r3c2,r3c3]`. A legacy selection quote `[cells@Mefr#<stateId>]` (possibly inside a Markdown blockquote) is still accepted. Read the exact board + selection with action "reference" (pass the whole tag or the stateId; selection = cells in the tag/quote, else tag snapshot.selection, else reference selection; for tags/plain stateIds the key snapshot snapshots/<stateId>.json is the current board — a same-stateId selection reference may carry stale annotations; only a legacy [cells@Puzzle#stateId] quote prefers its saved reference; NEVER substitute the sidebar/live board when a tag/quote is present). Action "current" gives the latest card/sidebar state when there is no tag/quote. '
      + 'Then verify any claimed technique on the current candidates; if it does not hold, explain and do NOT change the board. To change the board call action "apply" with base=<stateId or tag from the user (cells in the tag are used as selection) or "current">, ops=[...] and optional meta={intent,technique,selection,label}. Ops: fill{cell,digit} (auto-cleans peer candidates), candidate{cell,digit,on}, addCandidates/removeCandidates{cells,digits}, clearCell{cells}, autoCandidates{mode:"fill"|"replace"}, cleanCandidates{}, color{cells,color}, candColor{cell,digit,color}, link{from:{cell,digit}|{cells:[...],digit},to:{cell,digit}|{cells:[...],digit},kind:"auto"|"strong"|"weak"} (grouped endpoints: 2+ same-digit cells, Grouped X-Chain), clearLinks, clearCandColors, clearTwoNets, clearFills, als{notation} (ALS XY-Wing notation: groups A/B/C, rc X/Y, z, targets → drawn on the board + legend; annotation only), clearAls, restore (with base=previous stateId to undo). Colours: blue/magenta/green/orange/yellow/red/purple/grey/lime or "". Apply hard-validates (givens locked, 1–9, row/column/3×3 duplicates, valid cells/links); stale candidates are warnings. On ok:true + changed:true, reply with a short reason + the returned `cardFence` VERBATIM (new `sudoku-board` card; it becomes the latest card; do not hand-edit it). On ok:false nothing was written — explain and stop. For pure questions/hints reply text only. Never reveal the complete solution; hints give at most one logical step. Hints/explanations are read-only by default; only act when the user asks for an operation. Undo: apply base=<undoStateId> with ops:[{op:"restore"}]. '
      + 'Actions: latest (default; most recent tag snapshot), snapshot (pass id: stateId such as 1a2b3c4d, or the whole tag, with/without [cells]), sidebar (live right-sidebar state; alias live), current (newest of latest-card live + sidebar + selection reference), puzzle (alias switch-puzzle; pass id=Nx01–Nx65 e.g. {action:"puzzle",id:"Nx55"} when the user says 切到/换到 Nx.. with no tag: switches the shared current board to that built-in catalog puzzle, writes current-card + sidebar/live mirrors with puzzleSwitch:true so the right sidebar remounts and other devices follow, saves the previous puzzle base under puzzle-progress/<id>.json; returns ok/id/title/card/updatedAt/puzzleSwitch/restored/stateId; do NOT emit a new card fence unless the user asks for a chat board; after switching, sidebar/current reflect the new puzzle), reference (pass id: stateId, a tag with/without [cells], or a legacy quote; reads the pinned board + selection; tags/bare ids use the key snapshot first, legacy quotes use the selection reference first), apply (apply ops to a base state and return a new card fence), history (last N clicks), status, cleanup (prune/compact the bounded key-state store; dryRun:"true" to inspect), '
      + 'backtrack (alias rollback/restore; when the user asks to go back to a previous error-free board: scans the record/analyze/hint tag snapshots of the current puzzle newest-first, validates each for errors (classic: givens unchanged + row/column/3×3 box duplicates + stale candidates; chaos: clues/borders/colour groups too), restores the most recent error-free one to the live board by rewriting current-card.json + sidebar live state; pass id to target a specific tag, dryRun:"true" to inspect only). '
      + 'Files fallback: ~/.dsh/state/sudoku-board/snapshots/<stateId>.json, latest.json, history.jsonl, sidebar.json, sidebar-<sessionId>.json, references/<stateId>.json, live.json, vibe-log.jsonl, current-card.json, backtrack.json. Bounded key-state store: snapshots max 40 (only states referenced by retained history + latest/backtrack anchors), history max 120 compact lines, references max 8 (selection pointers; full state only when not in snapshots), per-session caches max 8 per kind, logs 100 lines; cleanup runs at load + on an idle coalesced timer after tag/apply/backtrack/sidebar/live/reference writes (never on the request path; \`GET /current-card\` supports ETag/304 + \`?since\` tiny unchanged, as do \`GET /live\`/\`GET /sidebar\`), and immediately for action cleanup or scripts/cleanup.mjs.',
    parameters: {
      action: { type: 'string', description: 'latest (default) | snapshot | sidebar (alias live) | current | reference | apply | history | status | cleanup | backtrack (alias rollback/restore; restores the most recent error-free tag board) | puzzle (alias switch-puzzle; pass id=Nx01–Nx65; switches the shared current board to a built-in catalog puzzle and writes current-card + sidebar/live mirrors with puzzleSwitch:true)' },
      id: { type: 'string', description: 'For action=puzzle/switch-puzzle: built-in catalog id Nx01–Nx65 (e.g. Nx55). For action=snapshot: the 8-hex stateId or a full tag @<puzzle>#<stateId>:<purpose> (e.g. @MaEw#1a2b3c4d:record, @Mefr#1a2b3c4d:analyze) — tags with multi-selected cells like @Mefr#1a2b3c4d:analyze[r2c1,r2c8] are accepted too. For action=reference: the 8-hex stateId, a tag with/without [cells], or the whole legacy selection quote [cells@<puzzle>#<stateId>]. For action=backtrack: optional specific tag/stateId (tag-with-cells accepted) to restore instead of the automatic newest error-free pick for the current puzzle' },
      base: { type: 'string', description: 'For action=apply: stateId or tag (with/without [cells], e.g. @Mefr#1a2b3c4d:analyze[r2c1,r2c8]) from the user, or "current"/"latest" to use the newest live/reference state. Cells in the tag/quote become the selection. Required when the tag/quote pins a specific board; omit only for plain commands.' },
      ops: { type: 'array', description: 'For action=apply: non-empty ops array, e.g. [{"op":"removeCandidates","cells":["r2c4"],"digits":[5]}, {"op":"candColor","cell":"r3c1","digit":5,"color":"red"}, {"op":"als","notation":{"type":"als-xy-wing","groups":{"A":{"cells":[...],"digits":[...]},"B":{...},"C":{...}},"rc":[{"id":"X","digit":5,"between":["A","C"]},{"id":"Y","digit":9,"between":["B","C"]}],"z":[7,8],"targets":[{"cell":"r4c3","digits":[7,8]}]}}]. Supported: fill, candidate, addCandidates, removeCandidates, clearCell, autoCandidates, cleanCandidates, color, candColor, link, clearLinks, clearCandColors, clearTwoNets, clearFills, als, clearAls, restore.' },
      meta: { type: 'object', description: 'For action=apply: optional provenance, e.g. {"intent":"eliminate","technique":"swordfish","selection":["r3c1","r3c2","r3c3"],"label":"三剑鱼/三数对"} (does not affect validation).' },
      selection: { type: 'array', description: 'For action=apply: optional selected cells (rNcM) for the reference/trace; usually parsed from the quote.' },
      limit: { type: 'string', description: 'For action=history: how many recent clicks to return (default 20, max 100)' },
      dryRun: { type: 'string', description: 'For action=backtrack: set "true" to only report which snapshot would be restored and which newer tags were skipped (no writes). For action=cleanup: set "true" to compute the prune/compaction report without writing.' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args, exec) {
      try {
        const action = String((args && args.action) || 'latest')
        const session = exec && exec.agent && exec.agent.session ? exec.agent.session.id : undefined
        if (action === 'status') {
          const latest = loadLatest()
          const current = loadCurrentCard()
          return JSON.stringify({
            ok: true,
            stateDir: STATE_DIR,
            snapshots: listSnapshots().length,
            latestStateId: latest ? String(latest.stateId || '') : null,
            latestPurpose: latest ? String(latest.purpose || '') : null,
            purposes: latest && Array.isArray(latest.purposes) ? latest.purposes : [],
            historyCount: (() => { try { return readFileSync(HISTORY_FILE, 'utf8').split('\n').filter(Boolean).length } catch { return 0 } })(),
            currentCardSource: current.source,
            currentCardUpdatedAt: current.updatedAt || '',
            referencesCount: (() => { try { return readdirSync(VIBE_REF_DIR).filter((n) => /^[0-9a-f]{8}\.json$/.test(n)).length } catch { return 0 } })(),
            storeLimits: STORE_LIMITS,
            sidebar: sidebarStatus(),
            lastBacktrack: (() => {
              const record = readJson(BACKTRACK_FILE)
              return record ? { at: String(record.at || ''), stateId: String(record.stateId || ''), ref: String(record.ref || '') } : null
            })(),
          })
        }
        if (action === 'cleanup') {
          const dryRun = args && (args.dryRun === true || args.dryRun === 'true' || args.dryRun === '1' || args.dryRun === 1)
          // Explicit cleanup: flush any pending idle cleanup first (non-dryRun) so the
          // report reflects the full current state; dryRun only inspects.
          if (!dryRun) { try { flushScheduledCleanup() } catch { /* ignore */ } }
          const report = runStoreCleanup({ dryRun, keepSessions: session ? [safeSession(session)] : [] })
          return JSON.stringify(Object.assign({ ok: Boolean(report) }, report || { error: 'cleanup failed' }))
        }
        if (action === 'puzzle' || action === 'switch-puzzle') {
          const rawId = args && (args.id || args.puzzle || args.puzzleId || args.target)
          const result = switchPuzzle(rawId, session)
          if (result.ok) result.note = '已切换共享当前盘面（写 current-card + sidebar/live 镜像，puzzleSwitch:true）；右侧栏/当前盘面已跟随；除非用户要求聊天卡，不要发新 card fence。'
          return JSON.stringify(result)
        }
        if (action === 'backtrack' || action === 'rollback' || action === 'restore') {
          return JSON.stringify(backtrackAction(args, session))
        }
        if (action === 'reference') {
          const rawId = args && (args.id || args.stateId)
          const stateId = extractStateId(rawId)
          if (!stateId) return JSON.stringify({ ok: false, error: 'pass id = 8-hex stateId, a tag such as @Mefr#6a03d54b:analyze[r2c1,r2c8], or a selection quote [cells@Mefr#stateId]' })
          const rawCells = extractSelectionFromRaw(rawId)
          const quoteLike = isQuoteRef(rawId)
          const ref = loadReference(stateId)
          const snap = loadSnapshot(stateId)
          const refOk = Boolean(ref && ref.state)
          const selection = pickSelectionForRef(rawId, rawCells, ref, snap)
          const notes = {
            reference: 'Board + selection from the saved selection reference (fixes the stateId; selection = cells in the tag/quote or saved reference).',
            snapshot: 'Board from the key snapshot snapshots/<stateId>.json (current annotations); selection = cells in the tag/quote, snapshot.selection, or the saved reference selection.',
          }
          // Tags (with or without cells) and bare stateIds → the key snapshot is the current
          // board; a same-stateId selection reference may carry stale annotations. Legacy
          // quotes prefer the selection reference (the board as it was when the cells were selected).
          const preferRef = quoteLike
          const order = preferRef ? [['reference', refOk, ref && ref.state], ['snapshot', Boolean(snap), snap]] : [['snapshot', Boolean(snap), snap], ['reference', refOk, ref && ref.state]]
          for (const [source, ok, state] of order) {
            if (!ok) continue
            if (source === 'reference') {
              return JSON.stringify({ ok: true, source: 'reference', stateId, puzzle: (ref && (ref.puzzle || (ref.state && ref.state.puzzle))) || (snap && snap.puzzle) || '', selection, at: (ref && ref.at) || (snap && (snap.receivedAt || snap.savedAt)) || '', state, note: notes.reference })
            }
            return JSON.stringify({ ok: true, source: 'snapshot', stateId, puzzle: (snap && snap.puzzle) || (ref && (ref.puzzle || (ref.state && ref.state.puzzle))) || '', selection, at: (snap && (snap.receivedAt || snap.savedAt)) || (ref && ref.at) || '', state, note: notes.snapshot })
          }
          const live = loadLiveState(session)
          if (live && live.state && String(live.state.stateId || '') === stateId) {
            return JSON.stringify({ ok: true, source: 'live', stateId, puzzle: live.state.puzzle || '', selection: rawCells, state: live.state, note: 'Live state fallback by matching stateId.' })
          }
          const sb = loadSidebar(session)
          if (sb && sb.state && String(sb.state.stateId || '') === stateId) {
            return JSON.stringify({ ok: true, source: 'sidebar', stateId, puzzle: sb.state.puzzle || '', selection: rawCells, state: sb.state, note: 'Sidebar fallback by matching stateId.' })
          }
          return JSON.stringify({ ok: false, error: 'reference/snapshot ' + stateId + ' not found; ask the user to click a tag button on the card again (or re-select the cells)' })
        }
        if (action === 'current' || action === 'board') {
          const rows = []
          const live = loadLiveState(session)
          if (live && live.state) rows.push({ source: 'card', at: live.at || '', record: live })
          const sb = loadSidebar(session)
          if (sb && sb.state) rows.push({ source: 'sidebar', at: sb.at || '', record: sb })
          if (!rows.length) {
            return JSON.stringify({ ok: false, error: 'no current board state yet; ask the user to select cells on the latest card or open the right-sidebar "数独" editor' })
          }
          rows.sort((a, b) => (Date.parse(b.at || '') || 0) - (Date.parse(a.at || '') || 0))
          const chosen = rows[0]
          const atMs = Date.parse(chosen.record.at || '') || 0
          return JSON.stringify({
            ok: true, source: chosen.source, sessionId: chosen.record.sessionId || '', at: chosen.record.at || '',
            ageMs: atMs ? Math.max(0, Date.now() - atMs) : null, state: chosen.record.state,
            note: 'Newest current board state (one-way live sync from the latest card, or the right-sidebar editor).',
          })
        }
        if (action === 'apply' || action === 'restore') {
          const result = applyAction(args || {}, session)
          if (action === 'restore' && result && result.ok === false && args && !args.base && args.id) {
            return JSON.stringify(applyAction(Object.assign({}, args, { base: args.id, ops: [{ op: 'restore' }] }), session))
          }
          return JSON.stringify(result)
        }
        if (action === 'sidebar' || action === 'live') {
          const record = loadSidebar(session)
          if (!record) {
            return JSON.stringify({ ok: false, error: 'no right-sidebar live state yet; ask the user to open the right-sidebar tab "数独" (the interactive board editor), or use a card tag if their message contains one' })
          }
          const atMs = Date.parse(record.at || '') || 0
          return JSON.stringify({
            ok: true,
            source: 'sidebar',
            sessionId: typeof record.sessionId === 'string' ? record.sessionId : '',
            at: typeof record.at === 'string' ? record.at : '',
            ageMs: atMs ? Math.max(0, Date.now() - atMs) : null,
            state: record.state,
            note: 'live marks auto-synced from the interactive right-sidebar board editor (not a tag snapshot)',
          })
        }
        if (action === 'latest' || action === 'state') {
          const latest = loadLatest()
          if (!latest) return JSON.stringify({ ok: false, error: 'no card snapshot has been saved yet; ask the user to click a tag button (记录/分析/提示) on the sudoku-board card' })
          return JSON.stringify({ ok: true, snapshot: latest })
        }
        if (action === 'snapshot') {
          const stateId = normalizeStateId(args && args.id)
          if (!stateId) return JSON.stringify({ ok: false, error: 'pass id = 8-hex stateId or a tag such as @MaEw#1a2b3c4d:analyze / @Mefr#1a2b3c4d:analyze' })
          const record = loadSnapshot(stateId)
          if (!record) return JSON.stringify({ ok: false, error: 'snapshot ' + stateId + ' not found yet; ask the user to click the tag button again' })
          return JSON.stringify({ ok: true, snapshot: record })
        }
        if (action === 'history') {
          const raw = Number(args && args.limit)
          const limit = Number.isFinite(raw) && raw > 0 ? Math.min(100, Math.floor(raw)) : 20
          return JSON.stringify({ ok: true, history: loadHistory(limit) })
        }
        return JSON.stringify({ ok: false, error: 'unknown action "' + action + '" (use latest | snapshot | sidebar | current | reference | apply | history | status | backtrack | puzzle)' })
      } catch (error) {
        return JSON.stringify({ ok: false, error: String(error && error.message ? error.message : error) })
      }
    },
  })

  /* ---- sudokuagent fast path: local llm/stream interception + command + tool ---- */

  ctx.effect(() => ctx.on('llm/stream', (options, next) => {
    if (!isLoopRequestShape(options)) return next()
    const sessionId = options.sessionId
    let policy
    try { policy = fastSessionState(sessionId) } catch { policy = { enabled: false } }
    if (!policy.enabled) return next()
    return (async function* sudokuFastPath() {
      const started = Date.now()
      let candidate = null
      try {
        const text = findCurrentUserText(options.messages)
        if (!text) { yield* next(); return }
        candidate = classifyFastText(text)
        if (!candidate) { yield* next(); return }
        if (options.signal && options.signal.aborted === true) return
        const result = runFastTurn(text, sessionId)
        if (!result || result.handled !== true) {
          const why = result && result.why ? String(result.why) : 'unknown'
          appendFastLog({
            sessionId, mode: 'fallback', kind: candidate.kind, rule: candidate.rule, why,
            detail: result && result.detail ? String(result.detail).slice(0, 240) : '',
            text: text.slice(0, 80), ms: Date.now() - started,
          })
          yield* next()
          return
        }
        const ms = Date.now() - started
        appendFastLog({
          sessionId, mode: result.mode === 'fast-error' ? 'error' : 'fast',
          kind: result.kind, rule: result.rule, ms, stateIdBefore: result.stateIdBefore || null,
          stateIdAfter: result.stateIdAfter || null, inert: Boolean(result.inert), card: Boolean(result.card),
          noop: result.mode === 'fast-noop',
          text: text.slice(0, 80), chars: result.text.length,
        })
        yield* synthesizeTextChunks(result.text)
      } catch (error) {
        appendFastLog({
          sessionId, mode: 'error', kind: candidate ? candidate.kind : '', rule: candidate ? candidate.rule : '',
          why: String(error && error.message ? error.message : error), ms: Date.now() - started,
        })
        yield* next()
      }
    })()
  }), 'sudoku-board: sudokuagent fast path')

  ctx.effect(() => ctx.commands.register({
    name: 'sudoku-fast-think',
    description: '按会话开关 sudokuagent 快思考（仅本插件：引用 + 技巧名、清理失效候选、填数、删候选、撤销、下一步、检查等短指令本地直答；其它消息仍走主模型）',
    input: { hint: 'on | off | status' },
    handler(invocation) {
      const agent = invocation !== null && typeof invocation === 'object' ? invocation.agent : undefined
      const session = agent !== null && typeof agent === 'object' ? agent.session : undefined
      const sessionId = session !== null && typeof session === 'object' && typeof session.id === 'string' ? session.id : ''
      const action = String(invocation && invocation.rawInput !== undefined ? invocation.rawInput : '').trim().toLowerCase()
      if (action === '' || action === 'status') {
        const st = fastSessionState(sessionId)
        const src = st.explicit === null ? (st.auto ? '自动开启（本会话已有数独盘面）' : '自动关闭（本会话还没有数独盘面）') : (st.explicit ? '已手动开启' : '已手动关闭')
        return {
          kind: 'success',
          text: 'sudokuagent 快思考：' + (st.enabled ? '已开启' : '已关闭') + '（' + src + '）。'
            + '用法：/sudoku-fast-think on | off | status。开启后：带选区 quote 的技巧（命中时）、清理失效候选、全标候选、填 rNcM=d、删除所选候选 d、撤销、下一步、检查由本地直答，不调主模型；未命中/不支持的技巧/问句自动回落主模型。',
        }
      }
      if (action !== 'on' && action !== 'off') return { kind: 'error', text: '用法：/sudoku-fast-think on | off | status' }
      if (!sessionId) return { kind: 'error', text: '当前会话不可用，无法切换快思考。' }
      const saved = setFastSessionState(sessionId, action === 'on')
      if (!saved.ok) return { kind: 'error', text: '保存快思考开关失败：' + String(saved.error || 'unknown') }
      return {
        kind: 'success',
        text: action === 'on'
          ? '本会话 sudokuagent 快思考已开启：高置信度数独短指令/技巧引用由本地直答，其它消息仍走主模型。'
          : '本会话 sudokuagent 快思考已关闭：所有消息都走主模型（临时关闭可设 SUDOKU_FAST_THINK=off）。',
      }
    },
  }), 'sudoku-board: /sudoku-fast-think command')

  // /sudoku-test — 版本预览页（/v2/）入口：地址链路 + 逻辑工具（2026-12-27 晚（续五）；2026-12-28 晚（续十八）
  // 由 /test/ 改 /v2/：正式页同款 + 逻辑工具 + 地址链路）。只拼公开链接并返回说明；真正的链路/工具在 /v2/ 页里跑，不写主站状态、不触网。
  ctx.effect(() => ctx.commands.register({
    name: 'sudoku-test',
    description: '打开「版本预览页」（/v2/，正式页同款 + 逻辑工具）：数对 / 三剑鱼 / XY-Wing / X链 等工具（先点候选数字多选 → 点工具即删数/填数，记入时间轴）+ 地址链路（/v2/Nx36/Nx34/Nx25）',
    input: { hint: '<地址...>（Nx36/Nx34/Nx25…，用 / 空格 逗号分隔；空=默认链路）' },
    handler(invocation) {
      const raw = invocation !== null && typeof invocation === 'object' && invocation.rawInput !== undefined ? String(invocation.rawInput) : ''
      const reply = buildTestPageReply(raw)
      return { kind: 'success', text: reply.text }
    },
  }), 'sudoku-board: /sudoku-test command')

  ctx.tools.register({
    name: 'sudoku_fast_think',
    description: 'Inspect and control the foreground sudokuagent fast path of the sudoku-board plugin. High-confidence Sudoku turns (a selection quote + recognised technique that actually holds, or short built-in commands such as 清理失效候选 / 全标候选 / 填 rNcM=d / 删除所选候选 d / 撤销 / 下一步 / 检查) are answered locally through the llm/stream waterfall without calling the model; everything else falls back to the main model. '
      + 'Actions: status (session policy + recent fast/fallback log), explain (classify a message and show the planned action without executing), log (recent decisions), enable / disable (toggle for the current session). The fast path auto-enables for sessions that already have Sudoku state (live/sidebar/reference); subagent sessions without Sudoku state are never auto-enabled. Fast decisions are logged to fast-think-log.jsonl; applied changes go through the same apply validation as sudoku_board apply.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['status', 'explain', 'log', 'enable', 'disable'], description: 'status | explain | log | enable | disable' },
        text: { type: 'string', description: 'For action="explain": the user message to classify (may include a selection quote).' },
        limit: { type: 'number', description: 'For action="log": how many recent decisions (1-100, default 10).' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' }, action: { type: 'string' }, enabled: { type: 'boolean' }, auto: { type: 'boolean' },
          sessionId: { type: 'string' }, logPath: { type: 'string' }, entries: { type: 'array' }, candidate: { type: 'boolean' },
          kind: { type: 'string' }, rule: { type: 'string' }, why: { type: 'string' }, quote: { type: 'object', additionalProperties: true },
          names: { type: 'array' }, plan: { type: 'object', additionalProperties: true }, error: { type: 'string' }, note: { type: 'string' },
        },
        required: ['ok'],
        additionalProperties: true,
      },
      render(_args, value) {
        const data = value !== null && typeof value === 'object' ? value : {}
        if (data.ok !== true) return [{ type: 'text', text: 'sudoku_fast_think 失败：' + String(data.error || 'unknown') }]
        const lines = []
        if (data.action === 'status') {
          lines.push('sudokuagent 快思考：' + (data.enabled === true ? '本会话开启' : '本会话关闭') + (data.auto ? '（会话已有数独盘面 → 自动开启）' : '') + (data.explicit === null ? '' : '（手动' + (data.explicit ? '开启' : '关闭') + '）'))
          lines.push('日志：' + String(data.logPath || ''))
          const entries = Array.isArray(data.entries) ? data.entries : []
          for (const e of entries.slice(-6)) {
            lines.push('- ' + String(e.at || '').slice(11, 19) + ' ' + String(e.mode || '?') + ' ' + String(e.rule || e.kind || '') + (Number.isFinite(e.ms) ? ' ' + String(e.ms) + 'ms' : '') + (e.why ? ' · ' + e.why : '') + (e.text ? ' · ' + String(e.text).slice(0, 36) : ''))
          }
          return [{ type: 'text', text: lines.join('\n') }]
        }
        if (data.action === 'explain') {
          if (data.candidate !== true) { lines.push('不是快思考候选：该消息会走主模型。'); return [{ type: 'text', text: lines.join('\n') }] }
          lines.push('快思考候选：' + (data.kind || '') + ' / ' + (data.rule || ''))
          if (data.quote) lines.push('quote：[' + (data.quote.cells || []).join(',') + '@' + (data.quote.puzzle || '') + '#' + (data.quote.stateId || '') + ']')
          if (data.names && data.names.length) lines.push('技巧：' + data.names.map((n) => n.terms + '→' + n.id + (n.supported ? '' : '（仅目录）')).join('；'))
          if (data.plan) {
            const p = data.plan
            lines.push(p.fallback ? ('预计回落主模型：' + (p.why || 'unknown') + (p.detail ? '（' + String(p.detail).slice(0, 120) + '）' : '')) : ('预计本地直答：' + (p.kind || '') + (p.inert ? '（成立但无可排除项，无卡）' : '') + (p.textOnly ? '（仅文字）' : p.ops && p.ops.length ? '（' + p.ops.length + ' 个 op）' : '')))
          }
          return [{ type: 'text', text: lines.join('\n') }]
        }
        if (data.action === 'enable' || data.action === 'disable') {
          lines.push(data.enabled === true ? '本会话 sudokuagent 快思考已开启。' : '本会话 sudokuagent 快思考已关闭。')
          return [{ type: 'text', text: lines.join('\n') }]
        }
        const entries = Array.isArray(data.entries) ? data.entries : []
        for (const e of entries) lines.push(JSON.stringify(e))
        return [{ type: 'text', text: lines.join('\n') || '（暂无快思考日志）' }]
      },
    },
    async execute(args, exec) {
      try {
        const action = args !== null && typeof args === 'object' && typeof args.action === 'string' ? args.action : 'status'
        const sessionId = exec && exec.agent && exec.agent.session ? exec.agent.session.id : ''
        if (action === 'status') {
          const st = fastSessionState(sessionId)
          return { ok: true, action, enabled: st.enabled, auto: st.auto, explicit: st.explicit, sessionId, logPath: FAST_LOG_FILE, entries: readFastLog(6) }
        }
        if (action === 'log') {
          const limit = Math.max(1, Math.min(100, Math.floor(Number(args && args.limit) || 10)))
          return { ok: true, action, entries: readFastLog(limit), logPath: FAST_LOG_FILE }
        }
        if (action === 'enable' || action === 'disable') {
          if (!sessionId) return { ok: false, action, error: 'session id unavailable' }
          const saved = setFastSessionState(sessionId, action === 'enable')
          if (!saved.ok) return { ok: false, action, error: saved.error || 'cannot save session switch' }
          const st = fastSessionState(sessionId)
          return { ok: true, action, enabled: st.enabled, auto: st.auto, explicit: st.explicit, sessionId }
        }
        if (action === 'explain') {
          const text = args && typeof args.text === 'string' ? args.text : ''
          const cand = classifyFastText(text)
          if (!cand) return { ok: true, action, candidate: false, note: 'not a fast candidate → main model' }
          let state = null
          let stateId = null
          let selection = []
          let why = ''
          if (cand.quote) {
            const ref = loadReference(cand.quote.stateId)
            if (ref && ref.state) { state = ref.state; stateId = cand.quote.stateId; selection = cand.quote.cells.length ? cand.quote.cells.slice() : (Array.isArray(ref.selection) ? ref.selection.slice() : []) }
            else why = 'reference-missing for ' + cand.quote.stateId
          } else {
            const current = fastCurrentState(sessionId)
            if (current) { state = current.state; stateId = current.stateId || null }
          }
          let plan = null
          if (!why) {
            try {
              const p = planFastTurn({ text, state, stateId, selection })
              plan = p && p.fallback ? { fallback: true, why: p.why || 'fallback', detail: p.detail || '' } : { fallback: false, handled: true, kind: p.kind, rule: p.rule, textOnly: Boolean(p.textOnly), inert: Boolean(p.inert), ops: p.ops || [], opsCount: Array.isArray(p.ops) ? p.ops.length : 0 }
            } catch (error) { plan = { fallback: true, why: 'plan-error', detail: String(error && error.message ? error.message : error) } }
          }
          const out = {
            ok: true, action, candidate: true, kind: cand.kind, rule: cand.rule,
            names: (cand.names || []).map((n) => ({ id: n.id, terms: n.terms, supported: Boolean(n.supported) })),
            plan: why ? { fallback: true, why } : plan,
          }
          if (cand.quote) out.quote = { cells: cand.quote.cells, puzzle: cand.quote.puzzle, stateId: cand.quote.stateId }
          if (Array.isArray(cand.fills)) out.fills = cand.fills.map((f) => ({ cell: f.cell, digit: f.digit }))
          if (Array.isArray(cand.digits)) out.digits = cand.digits.slice()
          if (cand.mode) out.mode = cand.mode
          return out
        }
        return { ok: false, action, error: 'unknown action; use status | explain | log | enable | disable' }
      } catch (error) {
        return { ok: false, error: String(error && error.message ? error.message : error) }
      }
    },
  })
}
