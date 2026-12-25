# BotArena — a replayable sealed-bid duel arena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Veynordx/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Veynordx/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)


A static, fully offline browser game. Two bots duel over 30 delivery orders;
the same order sequence is then played a second time with seats swapped, so
seat advantage cancels out. Everything is deterministic: the same seed and
the same bots always produce the identical duel log, fingerprinted by a
short hash shown in Arena and Replay.

## Open it

Open `game/index.html` in any modern browser (double-click works — no server,
no build step, no network). Optionally serve the folder with any static file
server, e.g. `python3 -m http.server` inside `game/`.

## Rules

- A leg is **30 delivery orders**. Each order needs **1–5 capacity** and has a
  **ceiling of 8–28 points**, generated deterministically from the seed.
- Each bot starts a leg with **24 capacity**. Fulfilling an order costs
  **3 points per capacity unit** (`cost = 3 × size`).
- Both bots submit a **sealed bid** (or pass). A bid is valid iff it is an
  integer with `cost < bid ≤ ceiling` and the bot has enough capacity left.
- The **lowest valid bid wins**; ties go to **Seat A** (fixed seat priority).
  The winner spends `size` capacity and scores `bid − cost`. The loser
  spends and scores nothing. If neither bid is valid, the order is unfilled.
- A match plays the **same 30 orders twice, seats swapped** (leg 2). Match
  score is the sum of both legs; higher total wins.

Capacity (24) is far scarcer than total demand, so the game is about
*which* orders to win and at what markup — winning cheap, capacity-hungry
orders early leaves you unable to contest the fat orders later, and a bot
left unopposed can bid the ceiling and take the full margin.

## Screens

- **Arena** — pick Bot X / Bot Y / seed, then Play / Pause / Step forward /
  Step back through all 60 orders. Bids, winner, capacity and score are
  visible at every step, with the full log below.
- **Replay** — reload any duel from its seed and step order by order; each
  step explains why the order ended the way it did. Seed and log hash are
  shown prominently.
- **Leaderboard** — round-robin of all bots over a seed set: W/D/L, points
  (win 3, draw 1) and average match score.
- **Version comparison** — version X vs version Y, each against the same
  3 opponents on the same seeds: totals, diff, and every individual order
  whose bid or winner changed between versions.
- **Developer** — the bot interface, a live editor to run your own bot
  against a built-in opponent, and export/import of duel logs as JSON
  (imported logs open in Replay with the hash recomputed).

## Built-in bots

| Bot | Idea |
| --- | --- |
| Sprint | Tempo: snipes small orders at cost+1, refuses big orders, ceiling when unopposed, endgame spend-down. |
| Marge | Margin: only spread ≥ 8, asks half the spread. Patient and greedy. |
| Taktik v1 | Adaptive pacing, skips thin spreads, 60% of spread when unopposed. |
| Taktik v2 | v1 + full ceiling unopposed, chase/protect logic late. |
| Zufall-fix | Seeded random markup 1–3 (10% pass). Same seed, same chaos. |

## Bot interface

A bot is one JavaScript function receiving the visible state and returning
an integer bid or `null` to pass:

```js
function myBot(state) {
  // state: { seed, leg, orderIndex, ordersRemaining,
  //   order: { size, ceiling, cost },           // cost = 3 * size
  //   self:     { id, seat, capacity, score },
  //   opponent: { id, seat, capacity, score },
  //   history: [ ...previous orders this leg ],
  //   rng: () => [0,1)   // seeded — use this, not Math.random
  // }
  if (state.order.size > state.self.capacity) return null;
  if (state.opponent.capacity < state.order.size) return state.order.ceiling;
  return state.order.cost + 2;
}
```

Invalid bids (non-integer, `≤ cost`, `> ceiling`, or unaffordable size) and
exceptions are treated as a pass for winning purposes and marked ✗ in the
log. Use `state.rng` for any randomness so replays stay deterministic.

## Add a bot

1. Add an entry to `BOTS` in `game/engine.js`:
   `{ id: 'my-bot', name: 'My Bot', tag: 'Style', desc: '…', bid: function (s) { … } }`
2. It automatically appears in every picker, the round-robin leaderboard and
   version comparison. No other wiring needed.
3. Or prototype first in the Developer screen's live editor.

## Determinism & hashing

Orders and bot RNG streams derive from the seed via xmur3 + mulberry32
(no `Math.random` anywhere). The log hash is a cyrb53 fingerprint (8 hex
chars) of seed + bot ids + every order outcome; export a duel as JSON,
re-import it, and the recomputed hash must match.

## Develop / verify

```sh
node test.mjs        # logic tests: rules invariants, determinism, balance
node main.ts         # hand-in: writes game/, screenshots/, dossier.json
                     # to /output (or $MAKEFUN_OUTPUT_DIR)
```

`main.ts` runs under Node 22 as-is (erasable TypeScript, standard library
only) and uses the vendored `vendor/makefun-game.ts` `buildDossier`
unchanged. Screenshots in `screenshots/` are real Chromium renders of
`game/index.html?shot=1..4` (arena, replay, leaderboard, version comparison).

## License

MIT — see `LICENSE`.
