/* BotArena UI — all state derived from BotArena.playMatch(seed, x, y). */
(function () {
  'use strict';
  var BA = window.BotArena;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function botName(id) { var b = BA.botById(id); return b ? b.name : id; }

  // tabs
  document.querySelectorAll('#tabs button').forEach(function (btn) {
    btn.addEventListener('click', function () { showView(btn.dataset.view); });
  });
  function showView(name) {
    document.querySelectorAll('#tabs button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.view === name); });
    document.querySelectorAll('.view').forEach(function (v) {
      v.classList.toggle('active', v.id === 'view-' + name); });
  }

  function fillBotSelect(sel, selected) {
    sel.innerHTML = BA.BOTS.map(function (b) {
      return '<option value="' + b.id + '"' + (b.id === selected ? ' selected' : '') + '>' +
        esc(b.name) + '</option>'; }).join('');
  }
  ['sel-x', 'rep-x', 'ver-x'].forEach(function (id) { fillBotSelect($(id), 'taktik-v2'); });
  ['sel-y', 'rep-y'].forEach(function (id) { fillBotSelect($(id), 'sprint'); });
  fillBotSelect($('ver-y'), 'taktik-v1');
  fillBotSelect($('dev-opp'), 'sprint');

  function flatEntries(log) { return log.leg1.concat(log.leg2); }
  /* Snapshot after `cursor` orders (0..60). Seat A/B swap in leg 2,
     so map entry seat fields back to bot X / bot Y. */
  function snapshot(log, cursor) {
    var entries = flatEntries(log);
    var cap = { x: BA.START_CAPACITY, y: BA.START_CAPACITY };
    var score = { x: 0, y: 0 };
    for (var i = 0; i < cursor; i++) {
      var e = entries[i], leg2 = e.leg === 2;
      cap.x = leg2 ? e.capB : e.capA; cap.y = leg2 ? e.capA : e.capB;
      score.x = leg2 ? e.scoreB : e.scoreA; score.y = leg2 ? e.scoreA : e.scoreB;
    }
    return { cap: cap, score: score, entry: cursor > 0 ? entries[cursor - 1] : null,
             next: cursor < entries.length ? entries[cursor] : null };
  }
  function bidOf(entry, who) { // who: 'x'|'y'
    if (!entry) return null;
    var leg2 = entry.leg === 2;
    if (who === 'x') return leg2 ? entry.bidB : entry.bidA;
    return leg2 ? entry.bidA : entry.bidB;
  }
  function renderBotCard(el, log, who, snap) {
    var id = who === 'x' ? log.botX : log.botY;
    var bot = BA.botById(id) || { name: id, tag: 'custom' };
    var entry = snap.entry;
    var seat = entry ? ((who === 'x') === (entry.leg === 1) ? 'Seat A' : 'Seat B') : '—';
    var bid = bidOf(entry, who);
    var won = entry && entry.winnerId === id;
    el.className = 'bot-card card' + (won ? ' winner' : '');
    el.innerHTML =
      '<div class="bot-tag">' + esc(bot.tag) + ' · ' + seat + '</div>' +
      '<div class="bot-name">' + esc(bot.name) + (won ? ' 🏆' : '') + '</div>' +
      '<div class="big-num">' + snap.score[who] + ' <small>points</small></div>' +
      '<div class="cap-bar"><div class="cap-fill" style="width:' +
        (snap.cap[who] / BA.START_CAPACITY * 100) + '%"></div></div>' +
      '<div class="meta">Capacity left: <b>' + snap.cap[who] + ' / ' + BA.START_CAPACITY + '</b></div>' +
      '<div class="bid">' + (!entry ? 'Waiting for first order…' :
        bid === null ? 'Bid: <span class="pass">PASS</span>' :
        'Bid: <b>' + bid + '</b>' + (won ? ' · profit +' + entry.profit : '')) + '</div>';
  }
  function renderOrderCard(el, log, cursor, snap) {
    var e = snap.entry, next = snap.next;
    var shown = e || next;
    var leg = shown ? shown.leg : 2;
    var title = !shown ? 'Match finished' :
      'Leg ' + leg + ' of 2 · Order ' + (shown.index + 1) + ' / 30' +
      (e ? '' : ' (up next)');
    var banner;
    if (!e) banner = 'Press Play or Step to reveal sealed bids.';
    else if (!e.winnerId) banner = 'No valid bid — order unfilled.';
    else banner = esc(botName(e.winnerId)) + ' wins · +' + e.profit + ' pts · −' + e.size + ' capacity';
    if (cursor >= 60) {
      banner = log.winnerId
        ? '🏆 ' + esc(botName(log.winnerId)) + ' wins the match ' + log.totalX + ' – ' + log.totalY
        : '🤝 Draw ' + log.totalX + ' – ' + log.totalY;
    }
    el.innerHTML =
      '<div class="order-title">' + title + '</div>' +
      (shown ?
        '<div class="order-nums">' +
        '<div><b>' + shown.size + '</b><span>capacity needed</span></div>' +
        '<div><b>' + shown.cost + '</b><span>cost (3/unit)</span></div>' +
        '<div><b>' + shown.ceiling + '</b><span>ceiling</span></div></div>'
        : '<div class="order-nums"><div><b>' + log.totalX + ' – ' + log.totalY + '</b><span>final score X – Y</span></div></div>') +
      '<div class="banner">' + banner + '</div>' +
      '<div class="meta">Seed <b>' + esc(log.seed) + '</b> · log hash <b>#' + log.hash + '</b></div>';
  }
  function logTable(log, cursor) {
    var rows = flatEntries(log).map(function (e, i) {
      var cls = i === cursor - 1 ? 'current' : i >= cursor ? 'dim' : '';
      function fmt(bid, valid) { return bid === null ? 'pass' : bid + (valid ? '' : ' ✗'); }
      return '<tr class="' + cls + '"><td>L' + e.leg + ' #' + (e.index + 1) + '</td>' +
        '<td>size ' + e.size + ' · ceil ' + e.ceiling + ' · cost ' + e.cost + '</td>' +
        '<td>' + esc(botName(log.botX)) + ': ' + fmt(bidOf(e, 'x'), e.leg === 1 ? e.validA : e.validB) + '</td>' +
        '<td>' + esc(botName(log.botY)) + ': ' + fmt(bidOf(e, 'y'), e.leg === 1 ? e.validB : e.validA) + '</td>' +
        '<td>' + (e.winnerId ? esc(botName(e.winnerId)) + ' +' + e.profit : '—') + '</td></tr>';
    }).join('');
    return '<tr><th>Order</th><th>Terms</th><th>Bid X</th><th>Bid Y</th><th>Winner</th></tr>' + rows;
  }

  // ---------- Arena ----------
  var arena = { log: null, cursor: 0, timer: null };
  function newDuel() {
    stopPlay();
    arena.log = BA.playMatch($('inp-seed').value || 'BOT-42',
      BA.botById($('sel-x').value), BA.botById($('sel-y').value));
    arena.cursor = 0;
    renderArena();
  }
  function renderArena() {
    var log = arena.log, snap = snapshot(log, arena.cursor);
    renderBotCard($('card-x'), log, 'x', snap);
    renderBotCard($('card-y'), log, 'y', snap);
    renderOrderCard($('card-order'), log, arena.cursor, snap);
    $('arena-progress').style.width = (arena.cursor / 60 * 100) + '%';
    $('arena-meta').textContent = 'Order ' + arena.cursor + ' / 60 · seed ' + log.seed + ' · #' + log.hash;
    $('arena-log-meta').textContent = '— ' + botName(log.botX) + ' vs ' + botName(log.botY) +
      ' · seed ' + log.seed + ' · hash #' + log.hash;
    $('arena-log').innerHTML = logTable(log, arena.cursor);
    var cur = $('arena-log').querySelector('tr.current');
    if (cur) cur.scrollIntoView({ block: 'nearest' });
  }
  function stopPlay() {
    if (arena.timer) { clearInterval(arena.timer); arena.timer = null; $('btn-play').textContent = '▶ Play'; }
  }
  $('btn-new').addEventListener('click', newDuel);
  $('btn-step').addEventListener('click', function () {
    stopPlay(); if (arena.cursor < 60) { arena.cursor++; renderArena(); } });
  $('btn-back').addEventListener('click', function () {
    stopPlay(); if (arena.cursor > 0) { arena.cursor--; renderArena(); } });
  $('btn-play').addEventListener('click', function () {
    if (arena.timer) { stopPlay(); return; }
    if (arena.cursor >= 60) arena.cursor = 0;
    $('btn-play').textContent = '⏸ Pause';
    arena.timer = setInterval(function () {
      if (arena.cursor >= 60) { stopPlay(); return; }
      arena.cursor++; renderArena();
      if (arena.cursor >= 60) stopPlay();
    }, 650);
  });

  // ---------- Replay ----------
  var replay = { log: null, pos: 0 }; // pos = entry index 0..59
  function loadReplay(log) {
    replay.log = log || BA.playMatch($('rep-seed').value || 'BOT-42',
      BA.botById($('rep-x').value), BA.botById($('rep-y').value));
    if (!log) replay.pos = 0;
    renderReplay();
  }
  function renderReplay() {
    var log = replay.log, cursor = replay.pos + 1, snap = snapshot(log, cursor), e = snap.entry;
    renderBotCard($('rep-card-x'), log, 'x', snap);
    renderBotCard($('rep-card-y'), log, 'y', snap);
    renderOrderCard($('rep-card-order'), log, cursor, snap);
    $('rep-slider').value = replay.pos;
    $('rep-pos').textContent = 'Leg ' + e.leg + ' · order ' + (e.index + 1) + ' / 30' +
      ' (step ' + cursor + ' / 60)';
    $('replay-meta').textContent = 'Seed ' + log.seed + ' · log hash #' + log.hash +
      ' · final ' + log.totalX + ' – ' + log.totalY;
    var bx = bidOf(e, 'x'), by = bidOf(e, 'y');
    $('rep-reason').innerHTML =
      '<b>' + esc(botName(log.botX)) + '</b> bid ' + (bx === null ? '<b>pass</b>' : '<b>' + bx + '</b>') +
      ', <b>' + esc(botName(log.botY)) + '</b> bid ' + (by === null ? '<b>pass</b>' : '<b>' + by + '</b>') +
      ' on a size-' + e.size + ' order (cost ' + e.cost + ', ceiling ' + e.ceiling + '). ' +
      esc(e.reason) +
      (e.winnerId ? ' Winner spends ' + e.size + ' capacity and scores ' +
        (e.winnerId === log.botX ? bx : by) + ' − ' + e.cost + ' = <b>+' + e.profit + '</b>.'
        : ' Nobody spends capacity or scores.') +
      ' Running total: ' + snap.score.x + ' – ' + snap.score.y +
      ', capacity ' + snap.cap.x + ' vs ' + snap.cap.y + '.';
  }
  $('btn-replay-load').addEventListener('click', function () { loadReplay(null); });
  $('rep-prev').addEventListener('click', function () {
    if (replay.pos > 0) { replay.pos--; renderReplay(); } });
  $('rep-next').addEventListener('click', function () {
    if (replay.pos < 59) { replay.pos++; renderReplay(); } });
  $('rep-slider').addEventListener('input', function () {
    replay.pos = Number($('rep-slider').value); renderReplay(); });

  // ---------- Leaderboard ----------
  function runLeaderboard() {
    var n = Math.max(1, Math.min(100, Number($('lb-n').value) || 12));
    var base = $('lb-seed').value || 'LEAGUE-1';
    var rows = BA.roundRobin(base, n);
    $('lb-meta').textContent = BA.BOTS.length + ' bots · ' + (BA.BOTS.length * (BA.BOTS.length - 1) / 2) +
      ' pairs × ' + n + ' seeds (' + base + '-0 … ' + base + '-' + (n - 1) + ')';
    $('lb-table').innerHTML =
      '<tr><th>#</th><th>Bot</th><th>W</th><th>D</th><th>L</th><th>Points (3/1)</th><th>Avg score</th></tr>' +
      rows.map(function (r, i) {
        return '<tr' + (i === 0 ? ' class="current"' : '') + '><td>' + (i + 1) + '</td><td><b>' +
          esc(r.name) + '</b></td><td>' + r.w + '</td><td>' + r.d + '</td><td>' + r.l +
          '</td><td><b>' + r.pts + '</b></td><td>' + r.avg.toFixed(1) + '</td></tr>';
      }).join('');
    $('bot-cards').innerHTML = BA.BOTS.map(function (b) {
      return '<div class="card"><div class="bot-tag">' + esc(b.tag) + '</div>' +
        '<div class="bot-name" style="font-size:18px">' + esc(b.name) + '</div><p>' +
        esc(b.desc) + '</p></div>';
    }).join('');
  }
  $('btn-lb').addEventListener('click', runLeaderboard);

  // ---------- Version comparison ----------
  function runVersions() {
    var x = BA.botById($('ver-x').value), y = BA.botById($('ver-y').value);
    var n = Math.max(1, Math.min(50, Number($('ver-n').value) || 8));
    var base = $('ver-seed').value || 'PATCH-7';
    var opponents = BA.BOTS.filter(function (b) { return b.id !== x.id && b.id !== y.id; }).slice(0, 3);
    var cmp = BA.versionComparison(base, x, y, opponents, n);
    $('ver-meta').textContent = 'Same 3 opponents, same seeds ' + base + '-0 … ' + base + '-' + (n - 1);
    $('ver-table').innerHTML =
      '<tr><th>Opponent</th><th>' + esc(x.name) + ' total</th><th>' + esc(y.name) +
      ' total</th><th>Diff (X−Y)</th><th>Match wins X / Y</th></tr>' +
      cmp.x.map(function (row, i) {
        var d = row.total - cmp.y[i].total;
        return '<tr><td><b>' + esc(row.opponent.name) + '</b></td><td>' + row.total +
          ' (opp ' + row.oppTotal + ')</td><td>' + cmp.y[i].total + ' (opp ' + cmp.y[i].oppTotal +
          ')</td><td><b>' + (d >= 0 ? '+' : '') + d + '</b></td><td>' + row.wins + ' / ' +
          cmp.y[i].wins + ' of ' + n + '</td></tr>';
      }).join('');
    $('ver-diff').innerHTML = 'Overall: <b>' + esc(x.name) + ' ' + cmp.totalX + '</b> vs <b>' +
      esc(y.name) + ' ' + cmp.totalY + '</b> — diff <b>' + (cmp.diff >= 0 ? '+' : '') + cmp.diff +
      '</b> over ' + (opponents.length * n) + ' matches each. ' +
      cmp.changed.length + ' individual orders changed bid or winner between versions.';
    $('ver-changed-meta').textContent = '(' + cmp.changed.length + ' orders)';
    $('ver-changed').innerHTML =
      '<tr><th>Opponent</th><th>Seed</th><th>Order</th><th>Terms</th><th>' + esc(x.name) +
      ' bid</th><th>' + esc(y.name) + ' bid</th><th>Outcome change</th></tr>' +
      cmp.changed.slice(0, 60).map(function (c) {
        return '<tr><td>' + esc(botName(c.opponent)) + '</td><td>' + esc(c.seed) + '</td><td>L' +
          c.leg + ' #' + (c.index + 1) + '</td><td>size ' + c.size + ' · ceil ' + c.ceiling +
          '</td><td>' + (c.xBid === null ? 'pass' : c.xBid) + '</td><td>' +
          (c.yBid === null ? 'pass' : c.yBid) + '</td><td>' +
          (c.xWon === c.yWon ? 'same winner, different bid'
            : c.xWon ? esc(x.name) + ' wins it, ' + esc(y.name) + ' does not'
                     : esc(y.name) + ' wins it, ' + esc(x.name) + ' does not') + '</td></tr>';
      }).join('');
  }
  $('btn-ver').addEventListener('click', runVersions);

  // ---------- Developer ----------
  $('dev-interface').textContent =
    'function myBot(state) {\n' +
    '  // state: { seed, leg, orderIndex, ordersRemaining,\n' +
    '  //   order: { size, ceiling, cost },          // cost = 3 * size\n' +
    '  //   self:     { id, seat, capacity, score },\n' +
    '  //   opponent: { id, seat, capacity, score },\n' +
    '  //   history: [ ...previous orders this leg ],\n' +
    '  //   rng: () => [0,1)  // seeded — use this, not Math.random\n' +
    '  // }\n' +
    '  // return an integer bid (cost < bid <= ceiling) or null to pass\n' +
    '  return state.order.cost + 2;\n' +
    '}';
  $('dev-code').value =
    'function myBot(state) {\n' +
    '  if (state.order.size > state.self.capacity) return null;\n' +
    '  if (state.opponent.capacity < state.order.size)\n' +
    '    return state.order.ceiling; // unopposed: take full margin\n' +
    '  var spread = state.order.ceiling - state.order.cost;\n' +
    '  if (spread < 3) return null;\n' +
    '  return state.order.cost + 2;\n' +
    '}';
  $('btn-dev-run').addEventListener('click', function () {
    try {
      var fn = new Function($('dev-code').value + '\nreturn myBot;')();
      if (typeof fn !== 'function') throw new Error('Define function myBot(state) { ... }');
      var custom = { id: 'my-bot', name: 'My Bot', tag: 'custom', bid: fn };
      var opp = BA.botById($('dev-opp').value);
      var log = BA.playMatch($('dev-seed').value || 'BOT-42', custom, opp);
      $('dev-result').innerHTML = 'My Bot <b>' + log.totalX + '</b> – <b>' + log.totalY +
        '</b> ' + esc(opp.name) + ' on seed ' + esc(log.seed) + ' (hash #' + log.hash + '). ' +
        (log.winnerId === 'my-bot' ? '🏆 You win!' : log.winnerId ? 'Opponent wins — tweak and retry.' : 'Draw.');
      arena.log = log; arena.cursor = 60; renderArena();
    } catch (err) {
      $('dev-result').textContent = 'Error: ' + err.message;
    }
  });
  $('btn-export').addEventListener('click', function () {
    $('dev-json').value = JSON.stringify(arena.log, null, 2);
    $('dev-json-meta').textContent = 'Seed ' + arena.log.seed + ' · hash #' + arena.log.hash;
  });
  $('btn-download').addEventListener('click', function () {
    if (!$('dev-json').value) $('btn-export').click();
    var blob = new Blob([$('dev-json').value], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'botarena-' + arena.log.seed + '-' + arena.log.hash + '.json';
    a.click(); URL.revokeObjectURL(a.href);
  });
  function importLog(text) {
    var log = JSON.parse(text);
    if (!log || !log.leg1 || !log.leg2 || !log.seed) throw new Error('Not a BotArena duel log.');
    log.hash = BA.hashLog({ seed: log.seed, botX: log.botX, botY: log.botY, leg1: log.leg1, leg2: log.leg2 });
    replay.pos = 0; loadReplay(log); showView('replay');
    $('dev-json-meta').textContent = 'Imported seed ' + log.seed + ' · recomputed hash #' + log.hash;
  }
  $('btn-import-text').addEventListener('click', function () {
    try { importLog($('dev-json').value); }
    catch (err) { $('dev-json-meta').textContent = 'Import failed: ' + err.message; }
  });
  $('inp-import').addEventListener('change', function () {
    var f = $('inp-import').files[0]; if (!f) return;
    f.text().then(function (t) {
      $('dev-json').value = t;
      try { importLog(t); } catch (err) { $('dev-json-meta').textContent = 'Import failed: ' + err.message; }
    });
  });

  // ---------- init + screenshot presets (?shot=1..4) ----------
  newDuel(); loadReplay(null); runLeaderboard(); runVersions();
  var shot = new URLSearchParams(location.search).get('shot');
  if (shot === '1') { arena.cursor = 13; renderArena(); showView('arena'); }
  if (shot === '2') { replay.pos = 12; renderReplay(); showView('replay'); }
  if (shot === '3') { showView('leaderboard'); }
  if (shot === '4') { showView('versions'); }
  if (shot === '5') { showView('developer'); }
})();
