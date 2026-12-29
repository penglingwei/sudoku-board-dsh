#!/bin/bash
cd /tmp/sudoku-work2
RUN=$1; EXPECT=$2
for i in $(seq 1 90); do
  st=$(gh run view $RUN --repo penglingwei/sudoku-board-dsh --json status,conclusion --jq '.status+" "+.conclusion' 2>/dev/null)
  echo "$(date +%H:%M:%S) run=$RUN $st"
  case "$st" in "completed success") break;; completed*) break;; esac
  sleep 10
done
echo "=== waiting live version $EXPECT"
for i in $(seq 1 40); do
  v=$(curl -s -m 10 "https://penglingwei.github.io/sudoku-board-dsh/version.json?t=$(date +%s)" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("version",""))' 2>/dev/null)
  echo "$(date +%H:%M:%S) version=$v"
  if [ "$v" = "$EXPECT" ]; then break; fi
  sleep 6
done
curl -s -m 25 "https://penglingwei.github.io/sudoku-board-dsh/changelog.html?t=$(date +%s)" -o /tmp/sudoku-work2/live-changelog-r25.html
echo "changelog: r25=$(grep -o 'id="r25"' /tmp/sudoku-work2/live-changelog-r25.html | wc -l | tr -d ' ') c25=$(grep -o 'id="c25"' /tmp/sudoku-work2/live-changelog-r25.html | wc -l | tr -d ' ') 续二十五=$(grep -o '续二十五' /tmp/sudoku-work2/live-changelog-r25.html | wc -l | tr -d ' ') r24live_c0e5=$(grep -o 'c0e5dc48047b' /tmp/sudoku-work2/live-changelog-r25.html | wc -l | tr -d ' ') r24_live8=$(grep -o 'live 8/8 与本地一致' /tmp/sudoku-work2/live-changelog-r25.html | wc -l | tr -d ' ')"
echo "=== probe live (U/M)"
timeout 170 node probe-r25.mjs --base https://penglingwei.github.io/sudoku-board-dsh/ --out /tmp/sudoku-work2/r25-evidence/live-after --tag live > probe-r25-live.log 2>&1
echo "probe EXIT=$?"
tail -c 430 probe-r25-live.log; echo
node compare-r25-live.mjs > compare-r25-live.log 2>&1
echo "compare EXIT=$?"
cat compare-r25-live.log
