// Riggs Sorry rules engine (classic Hasbro Sorry! rules). Pure functions on a plain JSON
// game object stored in Supabase. Works in the browser (window.R) and in Node (module.exports).
//
// Board: 60-square track, numbered 0..59 clockwise. Each color owns one side of 15 squares
// (side start = color*15). On each side, relative to the side start:
//   +1..+4  short slide (triangle at +1),  +2 = that color's Safety Zone entrance,
//   +4      where that color's pawns come out of Start,  +9..+13 long slide (triangle at +9).
// Pawn locations: 'S' Start, 'T<n>' track square n, 'Z<n>' Safety square 1..5, 'H' Home.
(function () {
  const BUILD = '2026-11-14-sorry3';
  const COLORS = ['red', 'blue', 'yellow', 'green'];
  const NAMES = { red: 'Red', blue: 'Blue', yellow: 'Yellow', green: 'Green' };
  const DECK = [1, 1, 1, 1, 1].concat(...[2, 3, 4, 5, 7, 8, 10, 11, 12, 'S'].map((v) => [v, v, v, v]));
  const TEXT = {
    1: 'Move a pawn out of Start, or move one pawn forward 1.',
    2: 'Move a pawn out of Start plus one more space, or move one pawn forward 2. Then draw again!',
    3: 'Move one pawn forward 3.',
    4: 'Move one pawn BACKWARD 4.',
    5: 'Move one pawn forward 5.',
    7: 'Move one pawn forward 7, or split the 7 between two pawns (like 4 and 3).',
    8: 'Move one pawn forward 8.',
    10: 'Move one pawn forward 10, or move one pawn backward 1.',
    11: 'Move one pawn forward 11, or swap places with another player\'s pawn.',
    12: 'Move one pawn forward 12.',
    S: 'Sorry! Take a pawn from your Start and bump another player\'s pawn back to their Start.',
  };
  const cardName = (v) => (v === 'S' ? 'Sorry!' : String(v));
  const N = 60;
  const sideStart = (ci) => ci * 15;
  const entrance = (ci) => sideStart(ci) + 2;
  const exitSq = (ci) => sideStart(ci) + 4;
  // slides: [triangle, end, owner color index]
  const SLIDES = [];
  for (let ci = 0; ci < 4; ci++) { SLIDES.push([ci * 15 + 1, ci * 15 + 4, ci]); SLIDES.push([ci * 15 + 9, ci * 15 + 13, ci]); }
  const slideAt = (a) => SLIDES.find((s) => s[0] === a) || null;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const tnum = (loc) => (loc && loc[0] === 'T' ? +loc.slice(1) : -1);

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  function newGame(players) {
    const g = { v: 1, order: [], colors: {}, names: {}, pawns: {}, deck: shuffle(DECK.slice()), reshuffles: 0,
      turn: 0, turnNo: 1, phase: 'draw', card: null, drawSeq: 0, moveSeq: 0, last: null, log: [], winner: null };
    players.slice(0, 4).forEach((p, i) => {
      g.order.push(p.id);
      g.colors[p.id] = COLORS.includes(p.color) ? p.color : COLORS[i];
      g.names[p.id] = p.name;
      g.pawns[p.id] = ['S', 'S', 'S', 'S'];
    });
    g.log.push('Game started. ' + g.names[g.order[0]] + ' goes first.');
    return g;
  }
  const curId = (g) => g.order[g.turn];
  const ciOf = (g, pid) => COLORS.indexOf(g.colors[pid]);

  // Where would a pawn end after moving k steps forward? null if not possible (overshoots Home).
  function fwd(ci, loc, k) {
    if (loc === 'S' || loc === 'H') return null;
    let l = loc;
    for (let i = 0; i < k; i++) {
      if (l === 'H') return null;
      if (l[0] === 'Z') { const n = +l.slice(1); l = n === 5 ? 'H' : 'Z' + (n + 1); }
      else { const a = tnum(l); l = a === entrance(ci) ? 'Z1' : 'T' + ((a + 1) % N); }
    }
    return l;
  }
  // Backward k steps. Pawns can back out of their Safety Zone but never back into it.
  function back(ci, loc, k) {
    if (loc === 'S' || loc === 'H') return null;
    let l = loc;
    for (let i = 0; i < k; i++) {
      if (l[0] === 'Z') { const n = +l.slice(1); l = n === 1 ? 'T' + entrance(ci) : 'Z' + (n - 1); }
      else l = 'T' + ((tnum(l) - 1 + N) % N);
    }
    return l;
  }
  // Who is on a square? returns [pid, idx] or null. Safety squares are per-color, so pass the color.
  function occupant(g, loc, pid) {
    if (loc[0] === 'T') {
      for (const id of g.order) { const i = g.pawns[id].indexOf(loc); if (i >= 0) return [id, i]; }
      return null;
    }
    if (loc[0] === 'Z') { const i = g.pawns[pid].indexOf(loc); return i >= 0 ? [pid, i] : null; }
    return null;
  }
  const ownBlocked = (g, pid, idx, loc) => {
    if (loc === 'H') return false;
    const o = occupant(g, loc, pid);
    return !!(o && o[0] === pid && o[1] !== idx);
  };

  // Apply one step to g (mutates). Returns a list of short event strings for the log.
  function applyStep(g, pid, st) {
    const ci = ciOf(g, pid), ev = [], P = g.pawns[pid];
    const from = P[st.p];
    const name = (id) => g.names[id];
    if (st.kind === 'swap') {
      const o = occupant(g, st.to, pid);
      g.pawns[o[0]][o[1]] = from;
      P[st.p] = st.to;
      ev.push('swapped with ' + name(o[0]));
    } else {
      if (st.to[0] === 'T') {
        const o = occupant(g, st.to, pid);
        if (o && o[0] !== pid) { g.pawns[o[0]][o[1]] = 'S'; ev.push('bumped ' + name(o[0]) + ' back to Start'); }
      }
      P[st.p] = st.to;
    }
    // slides (only on another color's slide, only for the pawn that moved)
    const a = tnum(P[st.p]), s = a >= 0 ? slideAt(a) : null;
    if (s && s[2] !== ci) {
      const bumped = [];
      for (let q = s[0] + 1; q <= s[1]; q++) {
        const o = occupant(g, 'T' + q, pid);
        if (o) { g.pawns[o[0]][o[1]] = 'S'; bumped.push(o[0] === pid ? 'own pawn' : name(o[0])); }
      }
      P[st.p] = 'T' + s[1];
      ev.push('slid' + (bumped.length ? ' and bumped ' + bumped.join(', ') : ''));
    }
    if (P[st.p] === 'H') ev.push('made it Home');
    return ev;
  }

  // Single-step options for one pawn moving forward/back k
  function stepFwd(g, pid, i, k) {
    const ci = ciOf(g, pid), to = fwd(ci, g.pawns[pid][i], k);
    if (!to || ownBlocked(g, pid, i, to)) return null;
    return { p: i, to, kind: 'fwd', n: k };
  }
  function stepBack(g, pid, i, k) {
    const ci = ciOf(g, pid), to = back(ci, g.pawns[pid][i], k);
    if (!to || ownBlocked(g, pid, i, to)) return null;
    return { p: i, to, kind: 'back', n: k };
  }

  // All legal moves for pid with card v. Each move = { steps:[...] } (7 splits have 2 steps).
  // pass:true marks the optional "don't swap" choice for an 11 when moving 11 is impossible.
  function moves(g, pid, v) {
    if (v === undefined) v = g.card && g.card.v;
    const P = g.pawns[pid], ci = ciOf(g, pid), out = [];
    const startIdx = P.indexOf('S');
    const opp = [];
    for (const id of g.order) if (id !== pid) g.pawns[id].forEach((l, j) => { if (l[0] === 'T') opp.push([id, j, l]); });
    const push = (steps) => out.push({ steps });
    if (v === 1 || v === 2) {
      if (startIdx >= 0) { const to = 'T' + (exitSq(ci) + (v === 2 ? 1 : 0)); if (!ownBlocked(g, pid, startIdx, to)) push([{ p: startIdx, to, kind: 'out' }]); }
    }
    if ([1, 2, 3, 5, 8, 12, 10, 11].includes(v)) {
      for (let i = 0; i < 4; i++) { const s = stepFwd(g, pid, i, v); if (s) push([s]); }
    }
    if (v === 4 || v === 10) {
      for (let i = 0; i < 4; i++) { const s = stepBack(g, pid, i, v === 4 ? 4 : 1); if (s) push([s]); }
    }
    if (v === 7) {
      for (let i = 0; i < 4; i++) { const s = stepFwd(g, pid, i, 7); if (s) push([s]); }
      for (let i = 0; i < 4; i++) for (let a = 1; a <= 6; a++) {
        const s1 = stepFwd(g, pid, i, a); if (!s1) continue;
        const g2 = clone(g); applyStep(g2, pid, s1);
        for (let j = 0; j < 4; j++) if (j !== i) {
          const s2 = stepFwd(g2, pid, j, 7 - a); if (s2) push([s1, s2]);
        }
      }
    }
    if (v === 11) {
      const fwdCount = out.length;
      for (let i = 0; i < 4; i++) if (P[i][0] === 'T') for (const o of opp) push([{ p: i, to: o[2], kind: 'swap' }]);
      if (!fwdCount && out.length) out.push({ steps: [], pass: true });
    }
    if (v === 'S' && startIdx >= 0) for (const o of opp) push([{ p: startIdx, to: o[2], kind: 'sorry' }]);
    return out;
  }

  const sameSteps = (a, b) => a.length === b.length && a.every((s, k) => s.p === b[k].p && s.to === b[k].to && s.kind === b[k].kind);

  function locText(loc) {
    if (loc === 'S') return 'Start'; if (loc === 'H') return 'Home';
    if (loc[0] === 'Z') return 'Safety ' + loc.slice(1);
    return 'square ' + loc.slice(1);
  }
  function describe(m) {
    if (m.pass) return 'skip (no swap)';
    return m.steps.map((s) => s.kind === 'out' ? 'pawn out of Start' : s.kind === 'swap' ? 'swap' : s.kind === 'sorry' ? 'Sorry! from Start'
      : (s.kind === 'back' ? 'back ' : 'forward ') + s.n + (s.to === 'H' ? ' to Home' : '')).join(' + ');
  }

  function endTurn(g, again) {
    g.moveSeq++;
    if (g.order.some((id) => g.pawns[id].every((l) => l === 'H'))) {
      const w = g.order.find((id) => g.pawns[id].every((l) => l === 'H'));
      g.phase = 'over'; g.winner = w; g.log.push('🏆 ' + g.names[w] + ' got all 4 pawns Home and wins!');
      return;
    }
    if (!again) { g.turn = (g.turn + 1) % g.order.length; g.turnNo++; }
    g.phase = 'draw';
  }

  // act(g, pid, {type}) mutates g. Returns an error string, false (nothing to do), or undefined (ok).
  function act(g, pid, m) {
    if (!g || !g.order.includes(pid)) return 'You are not in this game.';
    const name = g.names[pid];
    if (m.type === 'skip') { // host skips a stuck player's turn
      if (g.phase === 'over' || pid === curId(g)) return false;
      g.log.push(g.names[curId(g)] + "'s turn was skipped.");
      g.last = null; endTurn(g, false); return;
    }
    if (g.phase === 'over') return 'The game is over.';
    if (curId(g) !== pid) return "It's not your turn.";
    if (m.type === 'draw') {
      if (g.phase !== 'draw') return false;
      if (!g.deck.length) { g.deck = shuffle(DECK.slice()); g.reshuffles++; g.log.push('Deck reshuffled.'); }
      const v = g.deck.pop();
      g.drawSeq++;
      g.card = { v, by: pid, seq: g.drawSeq, noMove: false };
      g.last = null;
      const ms = moves(g, pid, v);
      if (!ms.length) {
        g.card.noMove = true;
        g.log.push(name + ' drew ' + cardName(v) + ': no move possible' + (v === 2 ? ', draws again.' : ', turn passes.'));
        endTurn(g, v === 2);
      } else {
        g.phase = 'move';
        g.log.push(name + ' drew ' + cardName(v) + '.');
      }
      return;
    }
    if (m.type === 'move') {
      if (g.phase !== 'move') return false;
      const ms = moves(g, pid, g.card.v);
      const steps = Array.isArray(m.steps) ? m.steps : [];
      const mv = m.pass ? ms.find((x) => x.pass) : ms.find((x) => !x.pass && sameSteps(x.steps, steps));
      if (!mv) return 'That move is not allowed.';
      const ev = [];
      const before = clone(g.pawns);
      for (const s of mv.steps) ev.push(...applyStep(g, pid, s));
      g.last = { by: pid, steps: mv.steps, before };
      g.log.push(name + ': ' + describe(mv) + (ev.length ? ', ' + ev.join(', ') : '') + '.');
      endTurn(g, g.card.v === 2);
      return;
    }
    return false;
  }

  const api = { BUILD, COLORS, NAMES, DECK, TEXT, SLIDES, cardName, sideStart, entrance, exitSq, slideAt, fwd, back,
    newGame, curId, ciOf, moves, act, applyStep, describe, locText, sameSteps, occupant };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.R = api;
})();
