// BotArena logic tests: node test.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert';
const BA = createRequire(import.meta.url)('./game/engine.js');

let passed = 0;
function check(name, fn) { fn(); passed++; console.log('ok -', name); }

check('orders: 30 per seed, size 1-5, ceiling 8-28', () => {
  for (const seed of ['BOT-42', 'x', 'LEAGUE-1-3', '']) {
    const o = BA.ordersForSeed(seed);
    assert.equal(o.length, 30);
    for (const x of o) {
      assert.ok(x.size >= 1 && x.size <= 5, 'size range');
      assert.ok(x.ceiling >= 8 && x.ceiling <= 28, 'ceiling range');
    }
  }
});

check('determinism: same seed+bots = identical log and hash', () => {
  const a = BA.playMatch('BOT-42', BA.botById('taktik-v2'), BA.botById('zufall'));
  const b = BA.playMatch('BOT-42', BA.botById('taktik-v2'), BA.botById('zufall'));
  assert.deepEqual(a, b);
  assert.match(a.hash, /^[0-9a-f]{8}$/);
  const c = BA.playMatch('BOT-43', BA.botById('taktik-v2'), BA.botById('zufall'));
  assert.notEqual(c.hash, a.hash);
});

check('rules invariant across all bot pairs x 20 seeds', () => {
  for (const x of BA.BOTS) for (const y of BA.BOTS) {
    if (x.id === y.id) continue;
    for (let k = 0; k < 20; k++) {
      const m = BA.playMatch('T-' + k, x, y);
      assert.deepEqual(m.orders, BA.ordersForSeed('T-' + k));
      for (const leg of [m.leg1, m.leg2]) {
        assert.equal(leg.length, 30);
        let capA = 24, capB = 24, sA = 0, sB = 0;
        for (const e of leg) {
          assert.equal(e.cost, e.size * 3);
          for (const [bid, valid, cap] of [[e.bidA, e.validA, capA], [e.bidB, e.validB, capB]]) {
            if (valid) assert.ok(Number.isInteger(bid) && bid > e.cost && bid <= e.ceiling && e.size <= cap);
          }
          // winner = lowest valid, tie -> Seat A
          let expect = null;
          if (e.validA && e.validB) expect = e.bidA <= e.bidB ? 'A' : 'B';
          else if (e.validA) expect = 'A'; else if (e.validB) expect = 'B';
          assert.equal(e.winnerSeat, expect);
          if (expect === 'A') { capA -= e.size; sA += e.bidA - e.cost; assert.equal(e.profit, e.bidA - e.cost); }
          if (expect === 'B') { capB -= e.size; sB += e.bidB - e.cost; assert.equal(e.profit, e.bidB - e.cost); }
          if (!expect) assert.equal(e.profit, 0);
          assert.equal(e.capA, capA); assert.equal(e.capB, capB);
          assert.equal(e.scoreA, sA); assert.equal(e.scoreB, sB);
          assert.ok(capA >= 0 && capB >= 0);
        }
      }
      // seats swapped: leg2 seat A is botY; totals consistent
      assert.equal(m.totalX, m.leg1.at(-1).scoreA + m.leg2.at(-1).scoreB);
      assert.equal(m.totalY, m.leg1.at(-1).scoreB + m.leg2.at(-1).scoreA);
    }
  }
});

check('seat swap fairness: identical bot vs itself splits by seat priority only', () => {
  const s = BA.botById('sprint');
  const m = BA.playMatch('BOT-42', s, s);
  // Same strategy both seats: leg1 seat A == leg2 seat A outcomes per order.
  assert.deepEqual(m.leg1.map(e => e.winnerSeat), m.leg2.map(e => e.winnerSeat));
});

check('invalid/pass handling: custom bots cannot break the engine', () => {
  const bad = { id: 'bad', name: 'Bad', bid: () => 9999 };
  const boom = { id: 'boom', name: 'Boom', bid: () => { throw new Error('x'); } };
  const m = BA.playMatch('BOT-42', bad, boom);
  assert.equal(m.totalX + m.totalY, 0);
  assert.equal(m.winnerId, null);
});

check('round-robin: points and matches add up', () => {
  const rows = BA.roundRobin('LEAGUE-1', 12);
  assert.equal(rows.length, BA.BOTS.length);
  for (const r of rows) assert.equal(r.matches, (BA.BOTS.length - 1) * 12);
  const totalPts = rows.reduce((a, r) => a + r.pts, 0);
  const draws = rows.reduce((a, r) => a + r.d, 0) / 2;
  const matches = (BA.BOTS.length * (BA.BOTS.length - 1) / 2) * 12;
  assert.equal(totalPts, (matches - draws) * 3 + draws * 2);
  console.log('   leaderboard:', rows.map(r => `${r.name} ${r.pts}pts avg ${r.avg.toFixed(1)}`).join(' | '));
});

check('version comparison: same opponents/seeds, diff consistent', () => {
  const x = BA.botById('taktik-v2'), y = BA.botById('taktik-v1');
  const opps = BA.BOTS.filter(b => b.id !== x.id && b.id !== y.id).slice(0, 3);
  assert.equal(opps.length, 3);
  const cmp = BA.versionComparison('PATCH-7', x, y, opps, 8);
  assert.equal(cmp.diff, cmp.totalX - cmp.totalY);
  console.log(`   Taktik v2 ${cmp.totalX} vs v1 ${cmp.totalY} (diff ${cmp.diff >= 0 ? '+' : ''}${cmp.diff}), changed orders: ${cmp.changed.length}`);
});

check('export/import round-trip: JSON log rehashes identically', () => {
  const m = BA.playMatch('BOT-42', BA.botById('marge'), BA.botById('zufall'));
  const back = JSON.parse(JSON.stringify(m));
  const h = BA.hashLog({ seed: back.seed, botX: back.botX, botY: back.botY, leg1: back.leg1, leg2: back.leg2 });
  assert.equal(h, m.hash);
  console.log(`   sample BOT-42 Taktik v2 vs Sprint:`,
    (() => { const s = BA.playMatch('BOT-42', BA.botById('taktik-v2'), BA.botById('sprint'));
             return `${s.totalX}-${s.totalY} hash #${s.hash}`; })());
});

console.log(`\nAll ${passed} checks passed.`);
