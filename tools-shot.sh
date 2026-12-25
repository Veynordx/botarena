#!/usr/bin/env bash
# Real Chromium renders of game/index.html?shot=1..4 (arena, replay,
# leaderboard, version comparison). Usage: CHROME=/path/to/chrome ./tools-shot.sh
set -euo pipefail
cd "$(dirname "$0")"
CHROME="${CHROME:-$HOME/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome}"
mkdir -p screenshots
names=(1-arena-live-duel 2-replay-seed-hash 3-leaderboard 4-version-comparison)
for i in 1 2 3 4; do
  "$CHROME" --headless=new --no-sandbox --disable-gpu --hide-scrollbars \
    --window-size=1280,860 --virtual-time-budget=3000 \
    --screenshot="screenshots/${names[$((i-1))]}.png" \
    "file://$PWD/game/index.html?shot=$i"
done
ls -la screenshots/
