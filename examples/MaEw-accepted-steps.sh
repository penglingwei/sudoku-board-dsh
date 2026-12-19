#!/usr/bin/env bash
# Replay accepted logic steps 001..008 ui_ops on the puzzle page.
# Usage: bash examples/MaEw-accepted-steps.sh   (uses SUDOKU_CDP_PORT or 9333)
set -euo pipefail
cd "$(dirname "$0")/.."
S=.agents/skills/sudoku-coach/scripts/sudoku.mjs
node "$S" I
node "$S" X
node "$S" F r7c1=1
node "$S" B 'r7c1|r7c2'
node "$S" K 'blue=r2c3,r2c2,r1c2,r1c1,r2c1,r3c1,r3c2' 'magenta=r3c9,r2c9,r2c8,r1c8,r1c9' 'purple=r1c7,r2c7' 'green=r1c6,r2c6' 'grey=r6c8,r6c9' 'lime=r7c8,r7c9' 'orange=r6c7,r7c7,r8c7,r9c7,r9c8,r8c8,r8c9,r9c9' 'yellow=r8c1,r8c2,r9c2,r9c1' 'red=r6c3,r7c3,r8c3,r9c3'
node "$S" F r1c3=3
node "$S" B 'r1c2|r1c3 r1c3|r2c3'
node "$S" K 'blue=r2c4,r2c3,r2c2,r1c2,r1c1,r2c1,r3c1,r3c2'
node "$S" K 'orange=r5c7,r6c7,r7c7,r8c7,r9c7,r9c8,r8c8,r8c9,r9c9'
node "$S" B 'r4c7|r5c7 r5c6|r5c7 r5c7|r5c8 r6c6|r6c7 r6c7|r6c8 r7c6|r7c7 r7c7|r7c8 r7c8|r8c8 r8c6|r8c7 r7c9|r8c9 r9c6|r9c7'
node "$S" F r7c7=5
node "$S" C r5c7=1234 r6c7=1234 r8c7=6789 r9c7=6789 r8c9=123678 r9c9=123678 r8c8=234789 r9c8=234789
node "$S" R
