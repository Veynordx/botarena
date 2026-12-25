/* BotArena engine — deterministic sealed-bid duel. Classic script (file:// safe),
   also require()-able from Node for tests. No network, no Math.random. */
(function (global) {
  'use strict';
  var ORDERS_PER_LEG = 30, START_CAPACITY = 24, COST_PER_UNIT = 3;

  // --- deterministic PRNG: xmur3 seed hash + mulberry32 stream ---
  function xmur3(str) {
    var h = 1779033703 ^ str.length;
    for (var i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return function () {
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      return (h ^= h >>> 16) >>> 0;
    };
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function rngFor(seedStr) { return mulberry32(xmur3(String(seedStr))()); }

  function ordersForSeed(seed) {
    var rnd = rngFor('orders:' + seed), orders = [];
    for (var i = 0; i < ORDERS_PER_LEG; i++) {
      orders.push({
        index: i,
        size: 1 + Math.floor(rnd() * 5),          // 1..5 capacity
        ceiling: 8 + Math.floor(rnd() * 21)       // 8..28 points
      });
    }
    return orders;
  }

  function hashLog(log) { // cyrb53 -> 8 hex chars, stable across runs/browsers
    var str = JSON.stringify(log), h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < str.length; i++) {
      var ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    var n = 4294967296 * (2097151 & h2) + (h1 >>> 0);
    return ('0000000' + n.toString(16)).slice(-8);
  }

  /* Bot interface: function(state) -> integer bid | null (pass).
     state = { seed, leg, orderIndex, ordersRemaining, order:{size,ceiling,cost},
               self:{id,seat,capacity,score}, opponent:{id,seat,capacity,score},
               history:[...previous entries this leg...], rng: seeded ()->[0,1) }
     A bid is valid iff integer, cost < bid <= ceiling, size <= self.capacity. */
  function clampBid(state, bid) {
    if (bid === null || bid === undefined || bid === 'pass') return null;
    bid = Math.round(Number(bid));
    if (!isFinite(bid)) return null;
    return bid;
  }
  function isValid(state, bid) {
    return bid !== null && Number.isInteger(bid) &&
      bid > state.order.cost && bid <= state.order.ceiling &&
      state.order.size <= state.self.capacity;
  }

  var BOTS = [
    {
      id: 'sprint', name: 'Sprint', tag: 'Tempo',
      desc: 'Tempo bot: snipes small orders at cost+1, refuses capacity-hungry big orders, takes the ceiling when unopposed, spends freely in the endgame.',
      bid: function (s) {
        if (s.order.size > s.self.capacity || s.order.ceiling <= s.order.cost) return null;
        if (s.opponent.capacity < s.order.size) return s.order.ceiling;
        var spread = s.order.ceiling - s.order.cost;
        if (s.ordersRemaining <= 5) return s.order.cost + 1;
        if (spread >= 12 && s.order.size <= 3) return s.order.cost + 2;
        if (s.self.capacity <= 9 && s.ordersRemaining > 9 && s.order.size > 1) return null;
        if (s.order.size <= 2) return s.order.cost + 1;
        return null;
      }
    },
    {
      id: 'marge', name: 'Marge', tag: 'Margin',
      desc: 'Only plays orders with real headroom (ceiling-cost >= 8) and asks for half the spread. Patient and greedy; arrives late with capacity to burn.',
      bid: function (s) {
        var spread = s.order.ceiling - s.order.cost;
        if (s.order.size > s.self.capacity || spread < 8) return null;
        return s.order.cost + Math.max(3, Math.floor(spread / 2));
      }
    },
    {
      id: 'taktik-v1', name: 'Taktik v1', tag: 'Adaptive',
      desc: 'Paces capacity against orders left, skips thin spreads, bids cost+2; when unopposed it asks for 60% of the spread.',
      bid: function (s) {
        if (s.order.size > s.self.capacity || s.order.ceiling <= s.order.cost) return null;
        var spread = s.order.ceiling - s.order.cost;
        if (s.opponent.capacity < s.order.size)
          return s.order.cost + Math.max(2, Math.ceil(spread * 0.6));
        if (spread < 7 && s.order.size > 1) return null;
        if (s.order.size >= 4 && spread < 14) return null; // big orders eat capacity
        var pace = s.self.capacity / Math.max(1, s.ordersRemaining);
        if (pace < 0.4 && spread < 10) return null;
        return Math.min(s.order.ceiling, s.order.cost + 2);
      }
    },
    {
      id: 'taktik-v2', name: 'Taktik v2', tag: 'Adaptive+',
      desc: 'v1 pacing plus endgame logic: full ceiling when unopposed, cost+1 on fat spreads, chases when behind late, protects a lead by passing thin orders.',
      bid: function (s) {
        if (s.order.size > s.self.capacity || s.order.ceiling <= s.order.cost) return null;
        if (s.opponent.capacity < s.order.size) return s.order.ceiling;
        var spread = s.order.ceiling - s.order.cost;
        var pace = s.self.capacity / Math.max(1, s.ordersRemaining);
        var diff = s.self.score - s.opponent.score;
        var chasing = s.ordersRemaining <= 8 && diff < 0;
        if (spread < 7 && s.order.size > 1 && !chasing) return null;
        if (s.order.size >= 4 && spread < 14 && !chasing) return null;
        if (pace < 0.4 && spread < 10 && diff >= 0) return null;
        var extra = chasing ? 1 : 2;
        return Math.min(s.order.ceiling, s.order.cost + extra);
      }
    },
    {
      id: 'zufall', name: 'Zufall-fix', tag: 'Seeded random',
      desc: 'Random markup of 1-3 over cost (or 10% pass) from a PRNG seeded by duel seed + bot + leg. Same seed, same chaos.',
      bid: function (s) {
        if (s.order.size > s.self.capacity || s.order.ceiling <= s.order.cost) return null;
        if (s.order.size >= 4 && s.order.ceiling - s.order.cost < 10) return null;
        if (s.rng() < 0.1) return null;
        if (s.opponent.capacity < s.order.size && s.rng() < 0.7) return s.order.ceiling;
        var hi = Math.min(s.order.ceiling, s.order.cost + 3);
        return s.order.cost + 1 + Math.floor(s.rng() * (hi - s.order.cost));
      }
    }
  ];
  function botById(id) {
    for (var i = 0; i < BOTS.length; i++) if (BOTS[i].id === id) return BOTS[i];
    return null;
  }

  /* One leg: seatA bot vs seatB bot over the seed's 30 orders.
     Lowest valid bid wins; tie -> Seat A (fixed seat priority).
     Winner spends `size` capacity, scores bid - cost. */
  function playLeg(seed, leg, botA, botB, orders) {
    var cap = { A: START_CAPACITY, B: START_CAPACITY };
    var score = { A: 0, B: 0 };
    var rngs = {
      A: rngFor('bot:' + seed + ':' + leg + ':' + botA.id),
      B: rngFor('bot:' + seed + ':' + leg + ':' + botB.id)
    };
    var entries = [];
    orders.forEach(function (order, i) {
      var cost = order.size * COST_PER_UNIT;
      function stateFor(seat) {
        var other = seat === 'A' ? 'B' : 'A';
        return {
          seed: seed, leg: leg, orderIndex: i,
          ordersRemaining: ORDERS_PER_LEG - i,
          order: { size: order.size, ceiling: order.ceiling, cost: cost },
          self: { id: (seat === 'A' ? botA : botB).id, seat: seat, capacity: cap[seat], score: score[seat] },
          opponent: { id: (seat === 'A' ? botB : botA).id, seat: other, capacity: cap[other], score: score[other] },
          history: entries.slice(),
          rng: rngs[seat]
        };
      }
      var sA = stateFor('A'), sB = stateFor('B');
      var bidA = clampBid(sA, safeBid(botA, sA));
      var bidB = clampBid(sB, safeBid(botB, sB));
      var validA = isValid(sA, bidA), validB = isValid(sB, bidB);
      var winner = null, reason;
      if (validA && validB) {
        if (bidA < bidB) { winner = 'A'; reason = 'Lower bid wins (' + bidA + ' < ' + bidB + ').'; }
        else if (bidB < bidA) { winner = 'B'; reason = 'Lower bid wins (' + bidB + ' < ' + bidA + ').'; }
        else { winner = 'A'; reason = 'Tie at ' + bidA + ' — fixed seat priority goes to Seat A.'; }
      } else if (validA) { winner = 'A'; reason = 'Only Seat A placed a valid bid.'; }
      else if (validB) { winner = 'B'; reason = 'Only Seat B placed a valid bid.'; }
      else reason = 'No valid bid — order goes unfilled.';
      var profit = 0;
      if (winner) {
        profit = (winner === 'A' ? bidA : bidB) - cost;
        cap[winner] -= order.size;
        score[winner] += profit;
      }
      entries.push({
        leg: leg, index: i, size: order.size, ceiling: order.ceiling, cost: cost,
        bidA: bidA, bidB: bidB, validA: validA, validB: validB,
        winnerSeat: winner,
        winnerId: winner ? (winner === 'A' ? botA.id : botB.id) : null,
        profit: profit, reason: reason,
        capA: cap.A, capB: cap.B, scoreA: score.A, scoreB: score.B
      });
    });
    return { entries: entries, scoreA: score.A, scoreB: score.B, capA: cap.A, capB: cap.B };
  }
  function safeBid(bot, state) {
    try { return bot.bid(state); } catch (e) { return null; }
  }

  /* A match = same order sequence twice, seats swapped (leg 2). */
  function playMatch(seed, botX, botY) {
    seed = String(seed);
    var orders = ordersForSeed(seed);
    var leg1 = playLeg(seed, 1, botX, botY, orders);
    var leg2 = playLeg(seed, 2, botY, botX, orders);
    var totalX = leg1.scoreA + leg2.scoreB;
    var totalY = leg1.scoreB + leg2.scoreA;
    var log = {
      game: 'BotArena', version: 1, seed: seed,
      botX: botX.id, botY: botY.id, orders: orders,
      leg1: leg1.entries, leg2: leg2.entries,
      totalX: totalX, totalY: totalY,
      winnerId: totalX > totalY ? botX.id : totalY > totalX ? botY.id : null
    };
    log.hash = hashLog({ seed: log.seed, botX: log.botX, botY: log.botY, leg1: log.leg1, leg2: log.leg2 });
    return log;
  }

  function roundRobin(seedBase, seedsPerPair) {
    var table = {};
    BOTS.forEach(function (b) { table[b.id] = { id: b.id, name: b.name, w: 0, d: 0, l: 0, pts: 0, score: 0, matches: 0 }; });
    for (var i = 0; i < BOTS.length; i++) for (var j = i + 1; j < BOTS.length; j++) {
      for (var k = 0; k < seedsPerPair; k++) {
        var m = playMatch(seedBase + '-' + k, BOTS[i], BOTS[j]);
        var a = table[BOTS[i].id], b = table[BOTS[j].id];
        a.matches++; b.matches++; a.score += m.totalX; b.score += m.totalY;
        if (m.totalX > m.totalY) { a.w++; b.l++; a.pts += 3; }
        else if (m.totalY > m.totalX) { b.w++; a.l++; b.pts += 3; }
        else { a.d++; b.d++; a.pts++; b.pts++; }
      }
    }
    return Object.keys(table).map(function (id) {
      var r = table[id]; r.avg = r.matches ? r.score / r.matches : 0; return r;
    }).sort(function (a, b) { return b.pts - a.pts || b.avg - a.avg; });
  }

  /* X vs Y, each against the same 3 opponents on the same seeds. */
  function versionComparison(seedBase, botX, botY, opponents, seedsPerOpponent) {
    function run(bot) {
      return opponents.map(function (opp) {
        var total = 0, oppTotal = 0, wins = 0, matches = [];
        for (var k = 0; k < seedsPerOpponent; k++) {
          var m = playMatch(seedBase + '-' + k, bot, opp);
          total += m.totalX; oppTotal += m.totalY;
          if (m.totalX > m.totalY) wins++;
          matches.push(m);
        }
        return { opponent: opp, total: total, oppTotal: oppTotal, wins: wins, matches: matches };
      });
    }
    var rx = run(botX), ry = run(botY), changed = [];
    rx.forEach(function (row, oi) {
      row.matches.forEach(function (mx, k) {
        var my = ry[oi].matches[k];
        ['leg1', 'leg2'].forEach(function (leg) {
          mx[leg].forEach(function (ex, idx) {
            var ey = my[leg][idx];
            // Compare from the tested bot's perspective (it is Seat A in leg1, Seat B in leg2).
            var xWon = ex.winnerId === botX.id, yWon = ey.winnerId === botY.id;
            var xBid = leg === 'leg1' ? ex.bidA : ex.bidB;
            var yBid = leg === 'leg1' ? ey.bidA : ey.bidB;
            if (xWon !== yWon || xBid !== yBid) {
              changed.push({ opponent: row.opponent.id, seed: mx.seed, leg: leg === 'leg1' ? 1 : 2,
                index: idx, size: ex.size, ceiling: ex.ceiling,
                xBid: xBid, yBid: yBid, xWon: xWon, yWon: yWon });
            }
          });
        });
      });
    });
    function sum(rows, key) { return rows.reduce(function (a, r) { return a + r[key]; }, 0); }
    return { x: rx, y: ry, totalX: sum(rx, 'total'), totalY: sum(ry, 'total'),
             diff: sum(rx, 'total') - sum(ry, 'total'), changed: changed };
  }

  var api = { ORDERS_PER_LEG: ORDERS_PER_LEG, START_CAPACITY: START_CAPACITY,
    COST_PER_UNIT: COST_PER_UNIT, BOTS: BOTS, botById: botById,
    ordersForSeed: ordersForSeed, playMatch: playMatch, playLeg: playLeg,
    roundRobin: roundRobin, versionComparison: versionComparison,
    hashLog: hashLog, rngFor: rngFor };
  global.BotArena = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
