// Qwixx rules engine. Pure functions on a plain JSON game object (stored in Supabase).
// Works in the browser (window.Q) and in Node (module.exports) for testing.
//
// Turn flow (mirrors Allen's paper score sheet, with multiplayer turn logic):
//  - The roller rolls. Everyone may mark the white total (one mark). The roller may ALSO mark
//    one white die + one colored die (so up to two marks), in EITHER order (Riggs house rule, qx4):
//    each mark just has to be legal left to right on the card when it is placed (see whiteCheck).
//    Marks stay "this turn" until the turn is finalized.
//  - Like the sheet, you can tap your newest mark to take it back (only marks from this turn,
//    and only before you tap Done).
//  - Redo box (one per player per game, Allen's house rule): the roller can always re-roll
//    all the remaining dice once per game on their turn (before the turn ends). Other players
//    who marked a box from the first roll keep that mark and are done for this turn. Other
//    players who did not mark (even if they tapped Done) may mark the white total of the new
//    roll as usual. The roller's own marks from the first roll are cleared and they play the
//    new dice normally (penalty if they mark nothing).
//  - FIRST-TURN RE-ROLL (qx6, Allen Dec 12 2026): on each player's FIRST turn as roller they may re-roll the dice
//    once for free if they want it (action 'freeroll'). It works exactly like Redo (roller's marks cleared, players
//    who already marked keep that mark and sit out the new roll) but it does NOT use up the once-per-game Redo box.
//  - MARK SLOTS (qx6): the roller has two slots, 'white' (white total) and 'color' (white + color). Which slot a tapped
//    box uses is decided for you: if the slot it would take is already held by your other mark and that mark could just
//    as well sit in the other slot, the two are swapped (see reslot) so any valid pairing is always possible.
//  - The turn is finalized when every player has tapped Done. Then: roller penalty if they
//    marked nothing, rows locked this turn close for everyone (die removed), game-end check.
(function () {
  const BUILD = '2026-12-12-qx6';
  const ROWS = ['red', 'yellow', 'green', 'blue'];
  const POINTS = [0, 1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 66, 78];
  const NAMES = { red: 'Red', yellow: 'Yellow', green: 'Green', blue: 'Blue' };
  const numAt = (row, i) => (row === 'red' || row === 'yellow') ? i + 2 : 12 - i;
  const idxOf = (row, n) => (row === 'red' || row === 'yellow') ? n - 2 : 12 - n;
  const d6 = () => 1 + Math.floor(Math.random() * 6);
  const colorDie = { red: 'r', yellow: 'y', green: 'g', blue: 'b' };

  function newCard() {
    const rows = {}, lock = {};
    for (const r of ROWS) { rows[r] = Array(11).fill(false); lock[r] = false; }
    return { rows, lock, pen: 0, redo: false, freeUsed: false };
  }
  function newGame(players) {
    const cards = {};
    for (const p of players) cards[p.id] = newCard();
    return {
      order: players.map((p) => p.id),
      names: Object.fromEntries(players.map((p) => [p.id, p.name])),
      cur: 0, phase: 'roll', dice: null, rollSeq: 0, turnNo: 1,
      closed: { red: false, yellow: false, green: false, blue: false },
      cards, turn: null, log: ['Game started. ' + players[0].name + ' rolls first.'], over: null,
    };
  }
  const marks = (card, row) => card.rows[row].filter(Boolean).length;
  const rowCount = (card, row) => marks(card, row) + (card.lock[row] ? 1 : 0);
  function score(card) {
    const rows = {}; let total = 0;
    for (const r of ROWS) { rows[r] = POINTS[rowCount(card, r)]; total += rows[r]; }
    const pen = card.pen * -5;
    return { rows, pen, total: total + pen };
  }
  function lastIdx(card, row) { let m = -1; card.rows[row].forEach((v, i) => { if (v) m = i; }); return m; }
  const curId = (g) => g.order[g.cur];
  const whiteSum = (g) => g.dice.w1 + g.dice.w2;
  const myMarks = (g, pid) => (g.turn && g.turn.marks[pid]) || { white: null, color: null };
  // rows somebody locked this turn (not final until the turn ends)
  function pendingLocks(g) {
    const out = [];
    if (!g.turn) return out;
    for (const id of g.order) {
      const m = myMarks(g, id);
      for (const k of ['white', 'color']) if (m[k] && m[k].i === 10 && !out.includes(m[k].row)) out.push(m[k].row);
    }
    return out;
  }
  function canMark(g, card, row, n, colorPhase) {
    if (!ROWS.includes(row)) return 'Pick a row.';
    if (g.closed[row]) return NAMES[row] + ' is locked.';
    if (card.lock[row]) return 'You locked that row.';
    if (colorPhase && pendingLocks(g).includes(row)) return NAMES[row] + ' was just locked.';
    const i = idxOf(row, n);
    if (i < 0 || i > 10) return 'Not on the card.';
    if (i <= lastIdx(card, row)) return 'You can only mark to the right of your last mark.';
    if (i === 10 && marks(card, row) < 5) return 'You need 5 marks in ' + NAMES[row] + ' before you can mark the last number.';
    return '';
  }
  function put(card, row, i) { card.rows[row][i] = true; if (i === 10) card.lock[row] = true; }
  function take(card, row, i) { card.rows[row][i] = false; if (i === 10) card.lock[row] = false; }
  // Riggs house rule (qx4, Allen Nov 27 2026): the roller may make the white-total mark and the
  // white + color mark in EITHER order. Each mark only has to be legal (left to right, 5 marks to lock)
  // on the card as it is when it is placed, so the second mark counts the first. Same row example:
  // white + blue 11 then white total 10 (to its right) is fine; white 10 then blue 11 (to its left) is not.
  // Returns '' if the white total can go in that row now, else the reason.
  function whiteCheck(g, card, m, row) {
    return canMark(g, card, row, whiteSum(g), false);
  }

  // Final result (qx5): ranked scores, the winner(s) (a tie when the top totals match) and a headline.
  function gameOver(g, reason) {
    const results = g.order.map((id, k) => ({ id, name: g.names[id], ...score(g.cards[id]), penN: g.cards[id].pen, k }))
      .sort((a, b) => b.total - a.total || a.k - b.k);
    let rank = 0;
    results.forEach((r, i) => { if (i === 0 || r.total !== results[i - 1].total) rank = i + 1; r.rank = rank; delete r.k; });
    const top = results[0].total, winners = results.filter((r) => r.total === top).map((r) => r.name);
    const tie = winners.length > 1;
    const headline = tie ? 'It\'s a tie! ' + winners.slice(0, -1).join(', ') + ' and ' + winners[winners.length - 1] + ' with ' + top + '!' : winners[0] + ' wins with ' + top + '!';
    return { reason, results, winners, tie, top, headline };
  }
  // For games that ended on an older build (no winners/headline saved): fill them in from results.
  function overInfo(over) {
    if (!over || !over.results || !over.results.length) return null;
    if (over.headline && over.winners) return over;
    const results = over.results.slice().sort((a, b) => b.total - a.total);
    let rank = 0; results.forEach((r, i) => { if (i === 0 || r.total !== results[i - 1].total) rank = i + 1; r.rank = rank; });
    const top = results[0].total, winners = results.filter((r) => r.total === top).map((r) => r.name), tie = winners.length > 1;
    return { ...over, results, winners, tie, top, headline: tie ? 'It\'s a tie! ' + winners.slice(0, -1).join(', ') + ' and ' + winners[winners.length - 1] + ' with ' + top + '!' : winners[0] + ' wins with ' + top + '!' };
  }
  // qx6: free re-roll on a player's first turn as roller. Turn k (1-based) belongs to player k on the first lap, so
  // turnNo <= number of players means it is somebody's first turn. Eligible = it is my turn, dice are out, unused.
  function canFreeRoll(g, pid) {
    return g.phase === 'mark' && !!g.turn && pid === curId(g) && g.turnNo <= g.order.length && !g.cards[pid].freeUsed;
  }
  // qx6: move the mark held in slot `from` to the other slot (white <-> color) if that same box is legal that way.
  // On success the card is unchanged and m has the mark in the other slot; on failure nothing changes. Returns '' or a reason.
  function reslot(g, pid, card, m, from) {
    const to = from === 'white' ? 'color' : 'white', e = m[from];
    if (!e || m[to]) return 'No free slot.';
    const n = numAt(e.row, e.i);
    if (to === 'white') {
      if (n !== whiteSum(g)) return 'Not the white total.';
      if (g.turn.rerolled && g.turn.usedFirst && g.turn.usedFirst[pid]) return 'You already used the first roll.';
    } else {
      if (pid !== curId(g)) return 'Only the roller can use a colored die.';
      const cd = g.dice[colorDie[e.row]];
      if (cd == null) return 'That die is out of the game.';
      if (g.dice.w1 + cd !== n && g.dice.w2 + cd !== n) return 'Not white + color.';
    }
    take(card, e.row, e.i); m[from] = null;
    const err = canMark(g, card, e.row, n, to === 'color');
    put(card, e.row, e.i);
    if (err) { m[from] = e; return err; }
    m[to] = e; return '';
  }
  // Shared by Redo and the qx6 free first-turn re-roll: the roller's own marks are cleared, players who marked from
  // the first roll keep that mark and sit out the new roll, everyone else may mark the new white total.
  function reroll(g, pid, card, nm, what) {
    const t = g.turn;
    { const m = myMarks(g, pid); for (const k of ['color', 'white']) if (m[k]) { take(card, m[k].row, m[k].i); m[k] = null; } }
    t.usedFirst = t.usedFirst || {};
    for (const id of g.order) {
      const m = myMarks(g, id);
      const used = id !== pid && (!!(m.white || m.color) || !!t.usedFirst[id]); // marked from an earlier roll: keeps it, done
      if (used) t.usedFirst[id] = true; else delete t.usedFirst[id];
      t.done[id] = used;
    }
    t.rerolled = true;
    const d = { w1: d6(), w2: d6() };
    for (const r of ROWS) d[colorDie[r]] = g.closed[r] ? null : d6();
    g.dice = d; g.rollSeq++;
    g.log.push(nm + ' used ' + what + ' and rolled again. White dice: ' + d.w1 + ' + ' + d.w2 + ' = ' + (d.w1 + d.w2) + '.');
  }
  function canRedo(g, pid) {
    return g.phase === 'mark' && !!g.turn && pid === curId(g) && !g.cards[pid].redo;
  }
  function finalize(g) {
    const t = g.turn;
    if (!t || !g.order.every((id) => t.done[id])) return;
    const aid = curId(g), am = myMarks(g, aid);
    const locks = pendingLocks(g);
    if (!am.white && !am.color) {
      g.cards[aid].pen++;
      g.log.push(g.names[aid] + ' marked nothing and takes a penalty (' + g.cards[aid].pen + '/4).');
    }
    for (const r of locks) {
      g.closed[r] = true;
      g.log.push(NAMES[r] + ' row is locked. The ' + NAMES[r].toLowerCase() + ' die is out.');
    }
    const nClosed = ROWS.filter((r) => g.closed[r]).length;
    const busted = g.order.find((id) => g.cards[id].pen >= 4);
    g.turn = null;
    if (nClosed >= 2 || busted) {
      g.over = gameOver(g, nClosed >= 2 ? 'Two rows are locked.' : g.names[busted] + ' has 4 penalties.');
      g.phase = 'over';
      g.log.push('Game over. ' + g.over.reason + ' ' + g.over.headline);
      return;
    }
    g.cur = (g.cur + 1) % g.order.length;
    g.turnNo++; g.phase = 'roll';
  }

  function act(g, pid, a) {
    if (g.phase === 'over') return 'The game is over.';
    const card = g.cards[pid];
    if (!card) return 'You are not in this game.';
    const isActive = pid === curId(g), nm = g.names[pid];
    const t = g.turn;
    const inMark = g.phase === 'mark' && t;
    switch (a.type) {
      case 'roll': {
        if (!isActive) return 'Not your turn.';
        if (g.phase !== 'roll') return 'Already rolled.';
        const d = { w1: d6(), w2: d6() };
        for (const r of ROWS) d[colorDie[r]] = g.closed[r] ? null : d6();
        g.dice = d; g.rollSeq++; g.phase = 'mark';
        g.turn = { marks: {}, done: {} };
        for (const id of g.order) g.turn.marks[id] = { white: null, color: null };
        g.log.push(nm + ' rolled. White dice: ' + d.w1 + ' + ' + d.w2 + ' = ' + (d.w1 + d.w2) + '.');
        return;
      }
      case 'white': {
        if (!inMark) return 'Roll first.';
        if (t.rerolled && t.usedFirst && t.usedFirst[pid]) return 'You already used the first roll.';
        if (t.done[pid]) return 'You already tapped Done.';
        const m = myMarks(g, pid);
        let swapped = false;
        if (m.white) { // qx6: that mark may be able to move to the white + color slot to free the white total
          if (reslot(g, pid, card, m, 'white')) return 'You already marked the white total.';
          swapped = true;
        }
        const n = whiteSum(g), e = whiteCheck(g, card, m, a.row);
        if (e) { if (swapped) { m.white = m.color; m.color = null; } return e; }
        const i = idxOf(a.row, n); put(card, a.row, i); m.white = { row: a.row, i };
        g.log.push(nm + ' marked ' + NAMES[a.row] + ' ' + n + (i === 10 ? ' and LOCKED it!' : '.'));
        return;
      }
      case 'color': {
        if (!isActive) return 'Only the roller can use a colored die.';
        if (!inMark) return 'Roll first.';
        if (t.done[pid]) return 'You already tapped Done.';
        const m = myMarks(g, pid);
        const cd = g.dice[colorDie[a.row]];
        if (cd == null) return 'That die is out of the game.';
        const n = (a.white === 2 ? g.dice.w2 : g.dice.w1) + cd;
        let swapped = false;
        if (m.color) { // qx6: that mark may be able to move to the white total slot to free the colored die
          if (reslot(g, pid, card, m, 'color')) return 'You already used a colored die.';
          swapped = true;
        }
        const e = canMark(g, card, a.row, n, true);
        if (e) { if (swapped) { m.color = m.white; m.white = null; } return e; }
        const i = idxOf(a.row, n); put(card, a.row, i); m.color = { row: a.row, i };
        g.log.push(nm + ' marked ' + NAMES[a.row] + ' ' + n + ' (white + ' + NAMES[a.row].toLowerCase() + ')' + (i === 10 ? ' and LOCKED it!' : '.'));
        return;
      }
      case 'undo': { // tap your newest mark from this turn to take it back (like unchecking on the sheet)
        if (!inMark) return false;
        if (t.done[pid]) return 'You already tapped Done.';
        const m = myMarks(g, pid);
        const k = ['color', 'white'].find((k) => m[k] && m[k].row === a.row && m[k].i === a.i);
        if (!k) return 'You can only take back a mark you made this turn.';
        const ok2 = k === 'white' ? 'color' : 'white', o = m[ok2];
        if (o && o.row === a.row) {
          // the other mark in this row must still be legal without this one (e.g. it needed this one for the 5-marks lock rule)
          const mk = m[k];
          take(card, a.row, a.i); take(card, o.row, o.i); m.color = null; m.white = null;
          const oe = canMark(g, card, o.row, numAt(o.row, o.i), ok2 === 'color');
          put(card, o.row, o.i); m[ok2] = o; m[k] = mk;
          if (oe) { put(card, a.row, a.i); return 'Take back your ' + NAMES[o.row] + ' ' + numAt(o.row, o.i) + ' first.'; }
        } else take(card, a.row, a.i);
        m[k] = null;
        g.log.push(nm + ' took back ' + NAMES[a.row] + ' ' + numAt(a.row, a.i) + '.');
        return;
      }
      case 'done': {
        if (!inMark) return 'Roll first.';
        if (t.done[pid]) return false;
        t.done[pid] = true;
        finalize(g); return;
      }
      case 'freeroll': { // qx6: free re-roll on each player's first turn as roller (does not use the Redo box)
        if (!isActive) return 'Only the roller can re-roll.';
        if (!inMark) return 'Roll first, then you can re-roll.';
        if (card.freeUsed) return 'You already used your free first-turn re-roll.';
        if (!canFreeRoll(g, pid)) return 'The free re-roll is only for your first turn. (Redo is once per game.)';
        card.freeUsed = true;
        reroll(g, pid, card, nm, 'their free first-turn re-roll');
        return;
      }
      case 'redo': { // once per game: the roller re-rolls all remaining dice
        if (card.redo) return 'You already used your Redo this game.';
        if (!isActive) return 'Only the roller can use Redo.';
        if (!inMark) return 'Roll first, then you can use Redo to roll again.';
        card.redo = true;
        reroll(g, pid, card, nm, 'their Redo');
        return;
      }
      case 'skipWaiting': { // host: move on for players who are away
        if (g.phase === 'roll') {
          g.log.push(g.names[curId(g)] + ' was skipped.');
          g.cur = (g.cur + 1) % g.order.length; g.turnNo++; return;
        }
        for (const id of g.order) t.done[id] = true;
        g.log.push('Moved on without waiting.');
        finalize(g); return;
      }
    }
    return 'Unknown action.';
  }

  // Marks this player could make right now: [{kind:'white'|'color', row, n, white}]
  // qx6: each candidate is tried for real on a copy of the game, so the list includes boxes that only work by moving
  // the roller's other mark to the other slot (the swap in the 'white'/'color' actions).
  function options(g, pid) {
    const out = [];
    if (g.phase !== 'mark' || !g.turn || g.turn.done[pid]) return out;
    const works = (a) => !act(JSON.parse(JSON.stringify({ ...g, log: [] })), pid, a);
    const m = myMarks(g, pid), ws = whiteSum(g);
    for (const r of ROWS) {
      if (works({ type: 'white', row: r })) out.push({ kind: 'white', row: r, n: ws });
      if (pid !== curId(g) || g.dice[colorDie[r]] == null) continue;
      const cd = g.dice[colorDie[r]];
      [1, 2].forEach((w) => {
        const n = (w === 1 ? g.dice.w1 : g.dice.w2) + cd;
        if (out.some((o) => o.row === r && o.n === n)) return;
        if (works({ type: 'color', row: r, white: w })) out.push({ kind: 'color', row: r, n, white: w });
      });
    }
    return out;
  }

  const api = { BUILD, gameOver, overInfo, ROWS, POINTS, NAMES, numAt, idxOf, newGame, act, options, score, rowCount, marks, canMark, whiteCheck, curId, myMarks, pendingLocks, canRedo, canFreeRoll };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else window.Q = api;
})();
