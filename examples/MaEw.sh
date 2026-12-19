#!/usr/bin/env bash
# Run the MaEw demo commands against the puzzle page.
# Usage: bash examples/MaEw.sh             (requires/launches headless Chromium on SUDOKU_CDP_PORT or 9333)
set -euo pipefail
cd "$(dirname "$0")/.."
S=.agents/skills/sudoku-coach/scripts/sudoku.mjs
node "$S" I
node "$S" X
node "$S" F 563874291/891235746/746592318/374619825/925487163/287361459/138926574/652148937/419753682
node "$S" K AABBBBCCC/AAAAABCCC/AADDBBCEC/DDDBBFEEC/DFFFFFGEE/DDHFFFGEE/DHHIIIGEE/HHHIIIGGG/HHHIIIGGG
node "$S" B AABBBBCCC/AAAAABCCC/AADDBBCEC/DDDBBFEEC/DFFFFFGEE/DDHFFFGEE/DHHIIIGEE/HHHIIIGGG/HHHIIIGGG
node "$S" R
