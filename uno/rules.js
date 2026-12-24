// Riggs Uno rules engine (official UNO rules). Pure functions over the plain-JSON
// game object stored in Supabase. Works in the browser (window.U) and in Node (module.exports).
(function () {
  const BUILD = '2026-11-14-uno1';
  const COLORS = ['r', 'y', 'g', 'b'];
  const CNAME = { r: 'Red', y: 'Yellow', g: 'Green', b: 'Blue' };
  // 108 cards, card = integer id 0..107. Per color (25): one 0, two each 1-9, two Skip (S),
  // two Reverse (R), two Draw Two (D). Then 4 Wild (W) and 4 Wild Draw Four (W4).
  const CARDS = [];
  for (const c of COLORS) {
    CARDS.push({ c, v: '0' });
    for (const v of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'S', 'R', 'D']) { CARDS.push({ c, v }); CARDS.push({ c, v }); }
  }
  for (let i = 0; i < 4; i++) CARDS.push({ c: 'w', v: 'W' });
  for (let i = 0; i < 4; i++) CARDS.push({ c: 'w', v: 'W4' });
  const card = (id) => CARDS[id];
  const isWild = (id) => CARDS[id].c === 'w';
  const VNAME = { S: 'Skip', R: 'Reverse', D: 'Draw Two', W: 'Wild', W4: 'Wild Draw Four' };
  function cardName(id) {
    const k = CARDS[id];
    if (k.c === 'w') return VNAME[k.v];
    return CNAME[k.c] + ' ' + (VNAME[k.v] || k.v);
  }
  const TEXT = { S: 'Next player is skipped.', R: 'Direction reverses.', D: 'Next player draws 2 and is skipped.',
    W: 'Pick any color.', W4: 'Pick any color. Next player draws 4 and is skipped.' };

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const curId = (g) => g.order[g.turn];
  const top = (g) => g.discard[g.discard.length - 1];
  const step = (g, k) => ((g.turn + g.dir * k) % g.order.length + g.order.length) % g.order.length;
  const nextId = (g) => g.order[step(g, 1)];

  function canPlay(g, id) {
    if (isWild(id)) return true;
    const k = CARDS[id], t = CARDS[top(g)];
    return k.c === g.color || k.v === t.v;
  }
  // Cards in pid's hand that can be played right now (empty if it is not their turn).
  function playable(g, pid) {
    if (g.phase !== 'play' || curId(g) !== pid) return [];
    if (g.drawn !== null && g.drawn !== undefined) return g.hands[pid].includes(g.drawn) && canPlay(g, g.drawn) ? [g.drawn] : [];
    return g.hands[pid].filter((id) => canPlay(g, id));
  }

  // Draw k cards; when the draw pile runs out, the discard pile (except its top card) is reshuffled.
  function drawCards(g, pid, k) {
    const got = [];
    for (let i = 0; i < k; i++) {
      if (!g.draw.length) {
        if (g.discard.length <= 1) break; // every other card is in someone's hand
        const t = g.discard.pop();
        g.draw = shuffle(g.discard);
        g.discard = [t];
        g.reshuffles++;
        g.log.push('Draw pile ran out: discard pile reshuffled.');
      }
      const id = g.draw.pop();
      g.hands[pid].push(id); got.push(id);
    }
    if (g.hands[pid].length > 1) g.said[pid] = false;
    return got;
  }

  function newGame(players) {
    const g = { v: 1, order: [], names: {}, hands: {}, said: {}, draw: shuffle(CARDS.map((_, i) => i)), discard: [],
      color: null, dir: 1, turn: 0, turnNo: 1, phase: 'play', drawn: null, exposed: null, last: null,
      seq: 0, reshuffles: 0, log: [], winner: null };
    players.slice(0, 8).forEach((p) => { g.order.push(p.id); g.names[p.id] = p.name; g.hands[p.id] = []; g.said[p.id] = false; });
    for (let r = 0; r < 7; r++) for (const id of g.order) g.hands[id].push(g.draw.pop());
    // Flip the starting card. A Wild Draw Four goes back in the deck, reshuffled, and a new card is flipped.
    let s = g.draw.pop();
    while (CARDS[s].v === 'W4') { g.draw.push(s); shuffle(g.draw); g.log.push('Wild Draw Four flipped first: put back and reshuffled.'); s = g.draw.pop(); }
    g.discard.push(s);
    applyStart(g, s);
    return g;
  }
  // The dealer is the last player in the list, so the first player is order[0].
  function applyStart(g, s) {
    const n = g.order.length, k = CARDS[s], first = g.order[0];
    g.color = k.c === 'w' ? null : k.c;
    let msg = 'Game started. First card: ' + cardName(s) + '. ';
    if (k.v === 'S') { g.turn = 1 % n; msg += g.names[first] + ' is skipped.'; }
    else if (k.v === 'R') { g.dir = -1; g.turn = n - 1; msg += 'Direction reversed: the dealer ' + g.names[g.order[n - 1]] + ' goes first.'; }
    else if (k.v === 'D') { drawCards(g, first, 2); g.turn = 1 % n; msg += g.names[first] + ' draws 2 and is skipped.'; }
    else if (k.v === 'W') { g.turn = 0; g.phase = 'color'; msg += g.names[first] + ' picks the color.'; }
    else g.turn = 0;
    if (k.v !== 'W') msg += ' ' + g.names[curId(g)] + ' goes first.';
    g.log.push(msg);
  }

  function endTurn(g, k) {
    g.turn = step(g, k); g.turnNo++; g.drawn = null;
  }

  // act(g, pid, {type, ...}) mutates g. Returns an error string, false (nothing to do), or undefined (ok).
  //   play {card, color}  draw  pass  color {color}  uno  catch  skip (host only, checked by net.js)
  function act(g, pid, m) {
    if (!g || !g.order.includes(pid)) return 'You are not in this game.';
    if (g.phase === 'over') return 'The game is over.';
    const name = g.names[pid], hand = g.hands[pid];
    if (m.type === 'uno') {
      if (hand.length === 1 || (hand.length === 2 && curId(g) === pid && g.phase === 'play')) {
        if (g.said[pid]) return false;
        g.said[pid] = true;
        if (g.exposed === pid) g.exposed = null;
        g.seq++; g.last = { kind: 'uno', by: pid, seq: g.seq };
        g.log.push(name + ' called UNO!');
        return;
      }
      return 'Call UNO when you are down to one card (or about to be).';
    }
    if (m.type === 'catch') {
      const x = g.exposed;
      if (!x || x === pid) return false;
      g.exposed = null;
      drawCards(g, x, 2);
      g.seq++; g.last = { kind: 'catch', by: pid, who: x, seq: g.seq };
      g.log.push(name + ' caught ' + g.names[x] + ' not saying UNO: ' + g.names[x] + ' draws 2.');
      return;
    }
    if (m.type === 'skip') { // host skips a stuck player's turn
      if (pid === curId(g)) return false;
      g.exposed = null;
      g.log.push(g.names[curId(g)] + "'s turn was skipped.");
      g.seq++; g.last = { kind: 'skipturn', by: pid, seq: g.seq };
      endTurn(g, 1);
      return;
    }
    if (curId(g) !== pid) return "It's not your turn.";
    if (m.type === 'color') { // first player picks the color when the first card is a Wild
      if (g.phase !== 'color') return false;
      if (!COLORS.includes(m.color)) return 'Pick a color.';
      g.color = m.color; g.phase = 'play';
      g.log.push(name + ' picked ' + CNAME[m.color] + '.');
      return;
    }
    if (g.phase !== 'play') return 'Pick a color first.';
    // The next player starting their turn closes the window for catching a missed UNO.
    if (g.exposed && g.exposed !== pid) g.exposed = null;
    if (m.type === 'draw') {
      if (g.drawn !== null) return 'You already drew a card.';
      const got = drawCards(g, pid, 1);
      g.seq++;
      if (!got.length) { g.log.push(name + " couldn't draw (no cards left) and passed."); g.last = { kind: 'pass', by: pid, seq: g.seq }; endTurn(g, 1); return; }
      if (canPlay(g, got[0])) {
        g.drawn = got[0];
        g.last = { kind: 'draw', by: pid, seq: g.seq, canPlay: true };
        g.log.push(name + ' drew a card they can play.');
      } else {
        g.last = { kind: 'draw', by: pid, seq: g.seq, canPlay: false };
        g.log.push(name + ' drew a card and passed.');
        endTurn(g, 1);
      }
      return;
    }
    if (m.type === 'pass') {
      if (g.drawn === null) return 'Draw a card first.';
      g.seq++; g.last = { kind: 'pass', by: pid, seq: g.seq };
      g.log.push(name + ' kept the card and passed.');
      endTurn(g, 1);
      return;
    }
    if (m.type === 'play') {
      const id = +m.card;
      if (!hand.includes(id)) return "That card isn't in your hand.";
      if (g.drawn !== null && id !== g.drawn) return 'After drawing you can only play the card you drew.';
      if (!canPlay(g, id)) return "That card doesn't match.";
      const k = CARDS[id];
      if (k.c === 'w' && !COLORS.includes(m.color)) return 'Pick a color.';
      hand.splice(hand.indexOf(id), 1);
      g.discard.push(id);
      g.color = k.c === 'w' ? m.color : k.c;
      g.drawn = null;
      g.seq++;
      const n = g.order.length;
      let msg = name + ' played ' + cardName(id) + (k.c === 'w' ? ' and picked ' + CNAME[m.color] : '');
      g.last = { kind: 'play', by: pid, card: id, seq: g.seq };
      if (!hand.length) {
        g.phase = 'over'; g.winner = pid; g.exposed = null;
        g.log.push(msg + '. ' + name + ' wins!');
        return;
      }
      if (hand.length === 1 && !g.said[pid]) g.exposed = pid;
      let adv = 1;
      if (k.v === 'S') { adv = 2; msg += ': ' + g.names[nextId(g)] + ' is skipped'; }
      else if (k.v === 'R') {
        if (n === 2) { adv = 2; msg += ': ' + g.names[nextId(g)] + ' is skipped'; }
        else { g.dir = -g.dir; msg += ': direction reversed'; }
      } else if (k.v === 'D' || k.v === 'W4') {
        const v = nextId(g), c = k.v === 'D' ? 2 : 4;
        drawCards(g, v, c); adv = 2;
        msg += ': ' + g.names[v] + ' draws ' + c + ' and is skipped';
      }
      g.log.push(msg + '.');
      endTurn(g, adv);
      return;
    }
    return false;
  }

  const api = { BUILD, COLORS, CNAME, CARDS, TEXT, card, isWild, cardName, shuffle, newGame, applyStart, curId, top, nextId,
    canPlay, playable, drawCards, act };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.U = api;
})();
