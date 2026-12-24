(function () { // wrapper so the rules don't clash with page variables in the browser
// Authoritative game rules for a Settlers of Catan-style game.
const RES = ['wood', 'brick', 'sheep', 'wheat', 'ore'];
const COSTS = {
  road: { wood: 1, brick: 1 },
  settlement: { wood: 1, brick: 1, sheep: 1, wheat: 1 },
  city: { wheat: 2, ore: 3 },
  dev: { sheep: 1, wheat: 1, ore: 1 },
};
const LIMITS = { road: 15, settlement: 5, city: 4 };
const WIN_VP = 10;
const SQ3 = Math.sqrt(3);

const rnd = (n) => Math.floor(Math.random() * n);
function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------- Board ----------
// House rules for number tokens (fixed lists, nothing random):
//  - regular board (19 hexes): three 5s, three 9s, two 11s, no 2s
//  - no two touching hexes ever share a number, and 6s/8s never touch each other
const TOKENS = {
  19: { 3: 2, 4: 2, 5: 3, 6: 2, 8: 2, 9: 3, 10: 2, 11: 2, 12: 1 },
  37: { 3: 4, 4: 4, 5: 6, 6: 4, 8: 4, 9: 5, 10: 4, 11: 4, 12: 2 },
  61: { 3: 7, 4: 7, 5: 9, 6: 6, 8: 6, 9: 9, 10: 7, 11: 7, 12: 3 },
};
function tokenList(H) {
  const c = TOKENS[H];
  if (!c) throw new Error('No token list for ' + H + ' hexes');
  const out = [];
  for (const [n, k] of Object.entries(c)) for (let i = 0; i < k; i++) out.push(+n);
  return out;
}
const hot = (n) => n === 6 || n === 8;
// Deal tokens so no neighbours share a number and 6/8 never touch (backtracking with restarts).
function dealNumbers(neighbors, pool, rand) {
  const H = neighbors.length;
  const shuf = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  for (let attempt = 0; attempt < 200; attempt++) {
    const left = {};
    for (const n of pool) left[n] = (left[n] || 0) + 1;
    const nums = new Array(H);
    const order = shuf([...Array(H).keys()]);
    let steps = 0;
    const ok = (i, n) => neighbors[i].every((j) => nums[j] === undefined || (nums[j] !== n && !(hot(n) && hot(nums[j]))));
    const go = (k) => {
      if (k === H) return true;
      if (++steps > 20000) return false;
      const i = order[k];
      // hot tokens first so they get placed while there is room
      const vals = shuf(Object.keys(left).filter((n) => left[n] > 0).map(Number)).sort((a, b) => hot(b) - hot(a));
      for (const n of vals) {
        if (!ok(i, n)) continue;
        nums[i] = n; left[n]--;
        if (go(k + 1)) return true;
        nums[i] = undefined; left[n]++;
      }
      return false;
    };
    if (go(0)) return nums;
  }
  throw new Error('Could not deal number tokens');
}
function boardNeighbors(hexes) {
  return hexes.map((h) => hexes.filter((o) => o !== h && Math.hypot(o.x - h.x, o.y - h.y) < 1.8).map((o) => o.id));
}
// Check a board against the token house rules.
function tokensValid(board) {
  const hexes = board.hexes, c = TOKENS[hexes.length];
  if (!c) return false;
  const got = {};
  for (const h of hexes) got[h.num] = (got[h.num] || 0) + 1;
  if (Object.keys(got).length !== Object.keys(c).length || Object.entries(c).some(([n, k]) => got[n] !== k)) return false;
  const nb = boardNeighbors(hexes);
  return hexes.every((h, i) => nb[i].every((j) => hexes[j].num !== h.num && !(hot(h.num) && hot(hexes[j].num))));
}
// Small seeded random so every player repairs a board the same way.
function seeded(str) {
  let a = 2166136261;
  for (let i = 0; i < str.length; i++) a = Math.imul(a ^ str.charCodeAt(i), 16777619);
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function buildBoard(radius) {
  const hexes = [];
  for (let q = -radius; q <= radius; q++) {
    for (let r = Math.max(-radius, -q - radius); r <= Math.min(radius, -q + radius); r++) {
      hexes.push({ id: hexes.length, q, r, x: SQ3 * (q + r / 2), y: 1.5 * r, verts: [] });
    }
  }
  const verts = [];
  const vkey = new Map();
  const edges = [];
  const ekey = new Map();
  for (const h of hexes) {
    for (let i = 0; i < 6; i++) {
      const ang = ((60 * i - 30) * Math.PI) / 180;
      const x = h.x + Math.cos(ang);
      const y = h.y + Math.sin(ang);
      const k = Math.round(x * 100) + ',' + Math.round(y * 100);
      let id = vkey.get(k);
      if (id === undefined) {
        id = verts.length;
        vkey.set(k, id);
        verts.push({ id, x, y, hexes: [], adj: [], edges: [] });
      }
      verts[id].hexes.push(h.id);
      h.verts.push(id);
    }
  }
  for (const h of hexes) {
    for (let i = 0; i < 6; i++) {
      const a = h.verts[i];
      const b = h.verts[(i + 1) % 6];
      const k = Math.min(a, b) + '-' + Math.max(a, b);
      let id = ekey.get(k);
      if (id === undefined) {
        id = edges.length;
        ekey.set(k, id);
        edges.push({ id, a, b, hexes: [] });
        verts[a].edges.push(id);
        verts[b].edges.push(id);
        verts[a].adj.push(b);
        verts[b].adj.push(a);
      }
      edges[id].hexes.push(h.id);
    }
  }

  // Resources and numbers
  const H = hexes.length;
  const land = H; // house rules: no desert, every hex produces
  const base = Math.floor(land / 5);
  let extra = land - base * 5;
  const order = ['wood', 'wheat', 'brick', 'ore', 'sheep']; // sheep gets the fewest (house rule: 4/4/4/4/3 on the base board)
  let pool = [];
  for (const r of order) {
    const c = base + (extra-- > 0 ? 1 : 0);
    for (let i = 0; i < c; i++) pool.push(r);
  }
  const numPool = tokenList(H);

  const neighbors = hexes.map((h) =>
    hexes.filter((o) => o !== h && Math.hypot(o.x - h.x, o.y - h.y) < 1.8).map((o) => o.id)
  );
  // House rule: resources are spread out, never touching a hex of the same kind.
  // Build the layout hex by hex (random restarts on a dead end), then deal number tokens
  // so that 6s and 8s never touch.
  let resList = null;
  for (let tries = 0; tries < 5000 && !resList; tries++) {
    const left = {};
    for (const r of pool) left[r] = (left[r] || 0) + 1;
    const out = [];
    let dead = false;
    for (let i = 0; i < H && !dead; i++) {
      const used = new Set(neighbors[i].filter((j) => j < i).map((j) => out[j]));
      const opts = Object.keys(left).filter((r) => left[r] > 0 && !used.has(r));
      if (!opts.length) {
        dead = true;
        break;
      }
      const bag = opts.flatMap((r) => Array(left[r]).fill(r));
      const r = bag[rnd(bag.length)];
      left[r]--;
      out.push(r);
    }
    if (!dead) resList = out;
  }
  if (!resList) resList = shuffle(pool);
  const nums = dealNumbers(neighbors, numPool, Math.random);
  const assignment = resList.map((r, i) => ({ res: r, num: nums[i] }));
  hexes.forEach((h, i) => {
    h.res = assignment[i].res;
    h.num = assignment[i].num;
  });

  // Ports on coast edges
  const coast = edges
    .filter((e) => e.hexes.length === 1)
    .map((e) => {
      const mx = (verts[e.a].x + verts[e.b].x) / 2;
      const my = (verts[e.a].y + verts[e.b].y) / 2;
      return { e, ang: Math.atan2(my, mx), mx, my };
    })
    .sort((p, q) => p.ang - q.ang);
  const N = coast.length;
  const pc = Math.round(N / 3.33);
  // House rule: every port is a resource-specific 2:1 port. Resources go round the coast
  // in a shuffled repeating order, so each resource is covered evenly and no two
  // neighbouring ports share a resource.
  const rr = shuffle(RES);
  const typesShuf = [];
  for (let i = 0; i < pc; i++) typesShuf.push(rr[i % 5]);
  if (pc > 5 && pc % 5 === 1) [typesShuf[pc - 1], typesShuf[pc - 2]] = [typesShuf[pc - 2], typesShuf[pc - 1]];
  const ports = [];
  for (let i = 0; i < pc; i++) {
    const c = coast[Math.floor((i * N) / pc)];
    const hex = hexes[c.e.hexes[0]];
    ports.push({ edge: c.e.id, a: c.e.a, b: c.e.b, type: typesShuf[i], hx: hex.x, hy: hex.y });
  }
  const portAt = {};
  for (const p of ports) {
    portAt[p.a] = p.type;
    portAt[p.b] = p.type;
  }
  return { radius, hexes, verts, edges, ports, portAt };
}

// ---------- Helpers ----------
const cards = (p) => RES.reduce((s, r) => s + p.res[r], 0);
const sumObj = (o) => RES.reduce((s, r) => s + (o && o[r] > 0 ? o[r] : 0), 0);
const canAfford = (p, cost) => RES.every((r) => p.res[r] >= (cost[r] || 0));
function pay(p, cost) {
  for (const r of RES) p.res[r] -= cost[r] || 0;
}
function validRes(o) {
  return o && typeof o === 'object' && RES.every((r) => o[r] === undefined || (Number.isInteger(o[r]) && o[r] >= 0 && o[r] <= 99));
}
const cleanRes = (o) => Object.fromEntries(RES.map((r) => [r, (o && o[r]) || 0]));
const log = (g, s) => {
  g.log.push(s);
  if (g.log.length > 300) g.log.shift();
};
const nm = (g, pid) => g.info[pid].name;

function setupSeq(g) {
  return g.order.concat(g.order.slice().reverse());
}
function curPlayer(g) {
  if (g.phase === 'order') return null;
  if (g.phase === 'setup') return setupSeq(g)[g.setup.k];
  return g.order[g.turn];
}
const count = (g, pid, type) => Object.values(g.buildings).filter((b) => b.owner === pid && b.type === type).length;
const roadCount = (g, pid) => Object.values(g.roads).filter((o) => o === pid).length;

function newGame(plist) {
  const n = plist.length;
  const radius = n <= 4 ? 2 : n <= 6 ? 3 : 4;
  let board = buildBoard(radius);
  for (let i = 0; i < 20 && !tokensValid(board); i++) board = buildBoard(radius); // defensive check
  if (!tokensValid(board)) throw new Error('Board failed the house-rule check');
  const f = Math.max(1, n / 4);
  const deck = [];
  const add = (t, c) => {
    for (let i = 0; i < Math.ceil(c * f); i++) deck.push(t);
  };
  add('knight', 14);
  add('vp', 5);
  add('roadbuilding', 2);
  add('yearofplenty', 2);
  add('monopoly', 2);
  const g = {
    board,
    order: shuffle(plist.map((p) => p.id)),
    info: {},
    players: {},
    buildings: {},
    roads: {},
    phase: 'order',
    ro: { groups: [plist.map((p) => p.id)], rolls: {}, ranked: [] },
    setup: { k: 0, step: 'settlement', last: null },
    turn: 0,
    turnNo: 1,
    rolled: false,
    dice: null,
    sub: null,
    pending: {},
    victims: [],
    rb: 0,
    devPlayed: false,
    robber: null, // house rules: no robber
    trade: null,
    longest: null,
    army: null,
    deck: shuffle(deck),
    log: [],
    winner: null,
    streak: {},
    rollSeq: 0,
  };
  for (const p of plist) {
    g.info[p.id] = { name: p.name, color: p.color };
    g.players[p.id] = { res: cleanRes({}), dev: [], knights: 0 };
  }
  log(g, `Game started with ${n} players. Everyone rolls the dice to see who goes first.`);
  return g;
}

// ---------- Legality ----------
function settlementLegal(g, pid, v, setup) {
  if (g.buildings[v]) return false;
  const V = g.board.verts[v];
  if (V.adj.some((w) => g.buildings[w])) return false;
  if (setup) return true;
  return V.edges.some((e) => g.roads[e] === pid);
}
function roadLegal(g, pid, e) {
  if (g.roads[e] !== undefined) return false;
  const E = g.board.edges[e];
  if (g.phase === 'setup') return E.a === g.setup.last || E.b === g.setup.last;
  return [E.a, E.b].some((v) => {
    const b = g.buildings[v];
    if (b) return b.owner === pid;
    return g.board.verts[v].edges.some((e2) => g.roads[e2] === pid);
  });
}
function legalSets(g, pid) {
  const B = g.board;
  const L = { settlement: [], city: [], road: [], hexes: [] };
  if (g.phase === 'setup') {
    if (g.setup.step === 'settlement') B.verts.forEach((v) => settlementLegal(g, pid, v.id, true) && L.settlement.push(v.id));
    else B.edges.forEach((e) => roadLegal(g, pid, e.id) && L.road.push(e.id));
    return L;
  }
  if (g.sub === 'robber') {
    B.hexes.forEach((h) => h.id !== g.robber && L.hexes.push(h.id));
    return L;
  }
  if (g.sub === 'roadbuilding') {
    B.edges.forEach((e) => roadLegal(g, pid, e.id) && L.road.push(e.id));
    return L;
  }
  if (g.sub) return L;
  B.verts.forEach((v) => settlementLegal(g, pid, v.id, false) && L.settlement.push(v.id));
  Object.entries(g.buildings).forEach(([v, b]) => b.owner === pid && b.type === 'settlement' && L.city.push(+v));
  B.edges.forEach((e) => roadLegal(g, pid, e.id) && L.road.push(e.id));
  return L;
}

function rates(g, pid) {
  const out = {};
  for (const r of RES) out[r] = 4;
  for (const [v, b] of Object.entries(g.buildings)) {
    if (b.owner !== pid) continue;
    const t = g.board.portAt[v];
    if (!t) continue;
    if (t === '3:1') for (const r of RES) out[r] = Math.min(out[r], 3); // boards from before the 2:1 rule
    else if (t === '2:1') for (const r of RES) out[r] = Math.min(out[r], 2);
    else out[t] = Math.min(out[t], 2);
  }
  return out;
}

function longestRoad(g, pid) {
  const B = g.board;
  let best = 0;
  const used = new Set();
  const dfs = (v, len) => {
    if (len > best) best = len;
    for (const e of B.verts[v].edges) {
      if (g.roads[e] !== pid || used.has(e)) continue;
      const E = B.edges[e];
      const w = E.a === v ? E.b : E.a;
      used.add(e);
      const b = g.buildings[w];
      if (b && b.owner !== pid) {
        if (len + 1 > best) best = len + 1;
      } else dfs(w, len + 1);
      used.delete(e);
    }
  };
  const starts = new Set();
  for (const [e, o] of Object.entries(g.roads)) {
    if (o === pid) {
      starts.add(B.edges[e].a);
      starts.add(B.edges[e].b);
    }
  }
  starts.forEach((v) => dfs(v, 0));
  return best;
}

function updateAwards(g) {
  const lens = {};
  for (const pid of g.order) lens[pid] = longestRoad(g, pid);
  g.lens = lens;
  const max = Math.max(...Object.values(lens));
  const top = g.order.filter((p) => lens[p] === max);
  let holder = null;
  if (max >= 5) {
    if (g.longest && top.includes(g.longest)) holder = g.longest;
    else if (top.length === 1) holder = top[0];
  }
  if (holder !== g.longest) {
    if (holder) log(g, `${nm(g, holder)} takes Longest Road (${max}).`);
    else if (g.longest) log(g, `${nm(g, g.longest)} loses Longest Road.`);
    g.longest = holder;
  }
}

function vp(g, pid, hidden) {
  let v = 0;
  for (const b of Object.values(g.buildings)) if (b.owner === pid) v += b.type === 'city' ? 2 : 1;
  if (g.longest === pid) v += 2;
  if (g.army === pid) v += 2;
  if (hidden) v += g.players[pid].dev.filter((d) => d.type === 'vp').length;
  return v;
}
function checkWin(g, pid) {
  if (g.phase === 'main' && !g.winner && vp(g, pid, true) >= WIN_VP) {
    g.winner = pid;
    g.phase = 'over';
    g.trade = null;
    log(g, `🏆 ${nm(g, pid)} wins with ${vp(g, pid, true)} victory points!`);
  }
}

// Does this number pay anyone? (a hex with that number that has a settlement or city on it)
function pays(g, n) {
  return g.board.hexes.some((h) => h.num === n && h.id !== g.robber && h.verts.some((v) => g.buildings[v]));
}
function payingNumbers(g) {
  return [2, 3, 4, 5, 6, 8, 9, 10, 11, 12].filter((n) => pays(g, n));
}
function produce(g, roll, only) {
  const got = {};
  for (const h of g.board.hexes) {
    if (h.num !== roll || h.id === g.robber) continue;
    for (const v of h.verts) {
      const b = g.buildings[v];
      if (!b || (only && b.owner !== only)) continue;
      got[b.owner] = got[b.owner] || cleanRes({});
      got[b.owner][h.res] += b.type === 'city' ? 2 : 1;
    }
  }
  for (const [pid, r] of Object.entries(got)) {
    for (const k of RES) g.players[pid].res[k] += r[k];
    log(g, `${nm(g, pid)} collects ${RES.filter((k) => r[k]).map((k) => r[k] + ' ' + k).join(', ')}.`);
  }
  if (!Object.keys(got).length) log(g, 'No one collects resources.');
}

function stealFrom(g, thief, victim) {
  const vp_ = g.players[victim];
  const pool = RES.flatMap((r) => Array(vp_.res[r]).fill(r));
  if (!pool.length) return;
  const r = pool[rnd(pool.length)];
  vp_.res[r]--;
  g.players[thief].res[r]++;
  log(g, `${nm(g, thief)} steals a card from ${nm(g, victim)}.`);
}

function afterRobberMove(g, pid, hexId) {
  g.robber = hexId;
  const H = g.board.hexes[hexId];
  const vic = [...new Set(H.verts.map((v) => g.buildings[v] && g.buildings[v].owner).filter((o) => o && o !== pid && cards(g.players[o]) > 0))];
  g.sub = null;
  if (vic.length === 1) stealFrom(g, pid, vic[0]);
  else if (vic.length > 1) {
    g.sub = 'steal';
    g.victims = vic;
  }
}

function startRobber(g, pid) {
  g.sub = 'robber';
}

// ---------- Turn order dice-off ----------
function rollForOrder(g, pid) {
  const ro = g.ro;
  if (g.phase !== 'order') return 'Turn order is already decided.';
  const active = ro.groups[0];
  if (!active.includes(pid)) return 'You are not part of this roll.';
  if (ro.rolls[pid]) return 'You already rolled.';
  const d1 = 1 + rnd(6), d2 = 1 + rnd(6);
  ro.rolls[pid] = [d1, d2];
  g.rollSeq++;
  log(g, `${nm(g, pid)} rolls ${d1 + d2} for turn order.`);
  if (!active.every((p) => ro.rolls[p])) return null;
  const tot = (p) => ro.rolls[p][0] + ro.rolls[p][1];
  const sorted = active.slice().sort((a, b) => tot(b) - tot(a));
  const subs = [];
  for (const p of sorted) {
    const last = subs[subs.length - 1];
    if (last && tot(last[0]) === tot(p)) last.push(p);
    else subs.push([p]);
  }
  ro.groups.shift();
  ro.groups.unshift(...subs);
  while (ro.groups.length && ro.groups[0].length === 1) ro.ranked.push(ro.groups.shift()[0]);
  if (ro.groups.length) {
    ro.prev = ro.rolls;
    ro.rolls = {};
    log(g, `Tie! ${ro.groups[0].map((p) => nm(g, p)).join(' and ')} roll again.`);
  } else {
    g.order = ro.ranked;
    g.phase = 'setup';
    log(g, `Turn order: ${g.order.map((p) => nm(g, p)).join(', ')}. ${nm(g, g.order[0])} places first.`);
  }
  return null;
}

// ---------- Actions ----------
// House rule: every port names a resource. A game set up by an out-of-date page may still
// have "any resource" ports; before anything is built, give each of them a resource
// (the least-used ones first, never the same as a neighbouring port). Deterministic.
function fixPorts(g) {
  if (!g || !g.board || (g.phase !== 'order' && g.phase !== 'setup') || Object.keys(g.buildings || {}).length) return;
  // A board made by an out-of-date page may break the token rules: re-deal its numbers
  // (same for every player, since the random seed comes from the board itself).
  if (!tokensValid(g.board)) {
    const hexes = g.board.hexes;
    const nums = dealNumbers(boardNeighbors(hexes), tokenList(hexes.length), seeded(hexes.map((h) => h.res).join(',')));
    hexes.forEach((h, i) => (h.num = nums[i]));
    if (g.log) log(g, 'Number tokens re-dealt to match the house rules.');
  }
  const P = g.board.ports;
  if (!P.some((p) => !RES.includes(p.type))) return;
  const cnt = {};
  for (const r of RES) cnt[r] = 0;
  for (const p of P) if (RES.includes(p.type)) cnt[p.type]++;
  P.forEach((p, i) => {
    if (RES.includes(p.type)) return;
    const near = [P[(i + P.length - 1) % P.length].type, P[(i + 1) % P.length].type];
    const opts = RES.slice().sort((x, y) => cnt[x] - cnt[y] || RES.indexOf(x) - RES.indexOf(y));
    const r = opts.find((x) => !near.includes(x)) || opts[0];
    p.type = r;
    cnt[r]++;
    g.board.portAt[p.a] = r;
    g.board.portAt[p.b] = r;
  });
}

function act(g, pid, m) {
  fixPorts(g);
  if (g.phase === 'over') return 'The game is over.';
  const a = m.a;
  const me = g.players[pid];
  if (!me) return 'You are not in this game.';

  if (a === 'discard') {
    if (g.sub !== 'discard' || !g.pending[pid]) return 'You do not need to discard.';
    if (!validRes(m.res)) return 'Bad selection.';
    const need = g.pending[pid];
    if (sumObj(m.res) !== need) return `Choose exactly ${need} cards.`;
    if (!canAfford(me, m.res)) return 'You do not have those cards.';
    pay(me, m.res);
    delete g.pending[pid];
    log(g, `${nm(g, pid)} discards ${need} cards.`);
    if (!Object.keys(g.pending).length) startRobber(g, curPlayer(g));
    return null;
  }
  if (a === 'trade_respond') {
    const t = g.trade;
    if (!t || t.from === pid) return 'No offer to answer.';
    if (m.accept && !canAfford(me, t.get)) return 'You do not have the requested cards.';
    t.resp[pid] = !!m.accept;
    return null;
  }

  if (a === 'roll_order') return rollForOrder(g, pid);
  if (g.phase === 'order') return 'Everyone must roll for turn order first.';
  const cur = curPlayer(g);
  if (pid !== cur) return 'It is not your turn.';

  // ----- setup -----
  if (g.phase === 'setup') {
    const s = g.setup;
    if (a === 'place_settlement' && s.step === 'settlement') {
      if (!settlementLegal(g, pid, m.v, true)) return 'Cannot build there.';
      g.buildings[m.v] = { owner: pid, type: 'settlement' };
      s.last = m.v;
      s.step = 'road';
      const got = [];
      for (const hid of g.board.verts[m.v].hexes) {
        const h = g.board.hexes[hid];
        if (h.res !== 'desert') {
          me.res[h.res]++;
          got.push(h.res);
        }
      }
      log(g, `${nm(g, pid)} places a settlement and collects ${got.join(', ') || 'nothing'}.`);
      return null;
    }
    if (a === 'place_road' && s.step === 'road') {
      if (!roadLegal(g, pid, m.e)) return 'Cannot build there.';
      g.roads[m.e] = pid;
      s.k++;
      s.step = 'settlement';
      s.last = null;
      if (s.k >= g.order.length * 2) {
        g.phase = 'main';
        g.turn = 0;
        log(g, `Setup complete. ${nm(g, g.order[0])} rolls first.`);
      } else log(g, `${nm(g, pid)} places a road. Next: ${nm(g, curPlayer(g))}.`);
      updateAwards(g);
      return null;
    }
    return 'Place your ' + s.step + '.';
  }

  // ----- main -----
  if (g.sub === 'discard') return 'Waiting for players to discard.';
  const needRoll = () => (g.rolled ? null : 'Roll the dice first.');
  const free = () => (g.sub ? 'Finish the current step first.' : null);

  switch (a) {
    case 'roll': {
      // House rule: a roll that pays no one (a 7, a number not on the board, or a number
      // nobody has built on) is rolled again automatically. After 3 such rolls in a row
      // this turn, the roller chooses a paying number and everyone collects.
      if (g.rolled) return 'Already rolled.';
      if (g.sub) return free();
      g.rolls = [];
      g.rolled = true;
      for (let k = 1; k <= 3; k++) {
        const d1 = 1 + rnd(6), d2 = 1 + rnd(6), n = d1 + d2;
        g.dice = [d1, d2];
        g.rolls.push(n);
        g.rollSeq++;
        if (pays(g, n)) {
          log(g, `${nm(g, pid)} rolls ${n}.`);
          produce(g, n);
          return null;
        }
        const why = n === 7 ? '7 (no robber)' : !g.board.hexes.some((h) => h.num === n) ? `${n} (not on the board)` : `${n} (no one has built on it)`;
        log(g, `${nm(g, pid)} rolls ${why}. No one collects` + (k < 3 ? `, roll again (${k} of 3).` : ` (3 of 3).`));
      }
      g.sub = 'pick';
      log(g, `🎰 3 rolls with no payout! ${nm(g, pid)} chooses a number for everyone.`);
      return null;
    }
    case 'pick_number': {
      if (g.sub !== 'pick') return 'You cannot choose a number now.';
      const ok = payingNumbers(g);
      if (!Number.isInteger(m.n) || (ok.length ? !ok.includes(m.n) : m.n < 2 || m.n > 12 || m.n === 7)) return 'Choose a number that someone has built on.';
      g.sub = null;
      log(g, `${nm(g, pid)} chooses ${m.n}.`);
      produce(g, m.n);
      return null;
    }
    case 'move_robber': {
      if (g.sub !== 'robber') return 'Not moving the robber.';
      if (m.hex === g.robber || !g.board.hexes[m.hex]) return 'Pick a different hex.';
      afterRobberMove(g, pid, m.hex);
      log(g, `${nm(g, pid)} moves the robber.`);
      return null;
    }
    case 'steal': {
      if (g.sub !== 'steal' || !g.victims.includes(m.target)) return 'Invalid target.';
      g.sub = null;
      stealFrom(g, pid, m.target);
      return null;
    }
    case 'build_road': {
      if (g.sub === 'roadbuilding') {
        if (!roadLegal(g, pid, m.e) || roadCount(g, pid) >= LIMITS.road) return 'Cannot build there.';
        g.roads[m.e] = pid;
        g.rb--;
        log(g, `${nm(g, pid)} builds a road.`);
        updateAwards(g);
        if (g.rb <= 0 || roadCount(g, pid) >= LIMITS.road || !legalSets(g, pid).road.length) g.sub = null;
        checkWin(g, pid);
        return null;
      }
      const e0 = needRoll() || free();
      if (e0) return e0;
      if (roadCount(g, pid) >= LIMITS.road) return 'No road pieces left.';
      if (!canAfford(me, COSTS.road)) return 'Not enough resources.';
      if (!roadLegal(g, pid, m.e)) return 'Cannot build there.';
      pay(me, COSTS.road);
      g.roads[m.e] = pid;
      log(g, `${nm(g, pid)} builds a road.`);
      updateAwards(g);
      checkWin(g, pid);
      return null;
    }
    case 'finish_roads': {
      if (g.sub === 'roadbuilding') g.sub = null;
      return null;
    }
    case 'build_settlement': {
      const e0 = needRoll() || free();
      if (e0) return e0;
      if (count(g, pid, 'settlement') >= LIMITS.settlement) return 'No settlement pieces left.';
      if (!canAfford(me, COSTS.settlement)) return 'Not enough resources.';
      if (!settlementLegal(g, pid, m.v, false)) return 'Cannot build there.';
      pay(me, COSTS.settlement);
      g.buildings[m.v] = { owner: pid, type: 'settlement' };
      log(g, `${nm(g, pid)} builds a settlement.`);
      updateAwards(g);
      checkWin(g, pid);
      return null;
    }
    case 'build_city': {
      const e0 = needRoll() || free();
      if (e0) return e0;
      const b = g.buildings[m.v];
      if (!b || b.owner !== pid || b.type !== 'settlement') return 'Pick one of your settlements.';
      if (count(g, pid, 'city') >= LIMITS.city) return 'No city pieces left.';
      if (!canAfford(me, COSTS.city)) return 'Not enough resources.';
      pay(me, COSTS.city);
      b.type = 'city';
      log(g, `${nm(g, pid)} upgrades to a city.`);
      checkWin(g, pid);
      return null;
    }
    case 'buy_dev': {
      const e0 = needRoll() || free();
      if (e0) return e0;
      if (!g.deck.length) return 'No development cards left.';
      if (!canAfford(me, COSTS.dev)) return 'Not enough resources.';
      pay(me, COSTS.dev);
      const t = g.deck.pop();
      me.dev.push({ type: t, turn: g.turnNo });
      log(g, `${nm(g, pid)} buys a development card.`);
      checkWin(g, pid);
      return null;
    }
    case 'play_dev': {
      if (g.sub) return free();
      if (g.devPlayed) return 'Only one development card per turn.';
      const t = m.card;
      if (!['knight', 'roadbuilding', 'yearofplenty', 'monopoly'].includes(t)) return 'Bad card.';
      if (t !== 'knight' && !g.rolled) return 'Roll the dice first.';
      const i = me.dev.findIndex((d) => d.type === t && d.turn < g.turnNo);
      if (i < 0) return 'You cannot play that card now.';
      if (t === 'yearofplenty') {
        if (!RES.includes(m.r1) || !RES.includes(m.r2)) return 'Pick two resources.';
        me.res[m.r1]++;
        me.res[m.r2]++;
        log(g, `${nm(g, pid)} plays Year of Plenty (${m.r1}, ${m.r2}).`);
      } else if (t === 'monopoly') {
        if (!RES.includes(m.r1)) return 'Pick a resource.';
        let tot = 0;
        for (const p of g.order) {
          if (p === pid) continue;
          tot += g.players[p].res[m.r1];
          g.players[p].res[m.r1] = 0;
        }
        me.res[m.r1] += tot;
        log(g, `${nm(g, pid)} plays Monopoly on ${m.r1} and takes ${tot}.`);
      } else if (t === 'roadbuilding') {
        g.sub = 'roadbuilding';
        g.rb = Math.min(2, LIMITS.road - roadCount(g, pid));
        log(g, `${nm(g, pid)} plays Road Building.`);
        if (g.rb <= 0 || !legalSets(g, pid).road.length) g.sub = null;
      } else {
        me.knights++;
        log(g, `${nm(g, pid)} plays a Knight.`);
        if (me.knights >= 3 && g.army !== pid && (!g.army || me.knights > g.players[g.army].knights)) {
          g.army = pid;
          log(g, `${nm(g, pid)} takes Largest Army.`);
        }
      }
      me.dev.splice(i, 1);
      g.devPlayed = true;
      checkWin(g, pid);
      return null;
    }
    case 'trade_offer': {
      const e0 = needRoll() || free();
      if (e0) return e0;
      if (!validRes(m.give) || !validRes(m.get)) return 'Bad offer.';
      const give = cleanRes(m.give), get = cleanRes(m.get);
      if (!sumObj(give) || !sumObj(get)) return 'Offer must include cards on both sides.';
      if (RES.some((r) => give[r] && get[r])) return 'Do not offer and request the same resource.';
      if (!canAfford(me, give)) return 'You do not have those cards.';
      g.trade = { from: pid, give, get, resp: {} };
      log(g, `${nm(g, pid)} offers a trade.`);
      return null;
    }
    case 'trade_cancel':
      g.trade = null;
      return null;
    case 'trade_confirm': {
      const t = g.trade;
      if (!t || t.from !== pid || !t.resp[m.with]) return 'No such acceptance.';
      const other = g.players[m.with];
      if (!canAfford(me, t.give) || !canAfford(other, t.get)) return 'Someone no longer has the cards.';
      pay(me, t.give);
      pay(other, t.get);
      for (const r of RES) {
        me.res[r] += t.get[r];
        other.res[r] += t.give[r];
      }
      log(g, `${nm(g, pid)} trades with ${nm(g, m.with)}.`);
      g.trade = null;
      return null;
    }
    case 'bank_trade': {
      const e0 = needRoll() || free();
      if (e0) return e0;
      if (!RES.includes(m.give) || !RES.includes(m.get) || m.give === m.get) return 'Bad trade.';
      const rate = rates(g, pid)[m.give];
      if (me.res[m.give] < rate) return `You need ${rate} ${m.give}.`;
      me.res[m.give] -= rate;
      me.res[m.get]++;
      log(g, `${nm(g, pid)} trades ${rate} ${m.give} to the bank for 1 ${m.get}.`);
      return null;
    }
    case 'end_turn': {
      const e0 = needRoll() || free();
      if (e0) return e0;
      g.trade = null;
      g.turn = (g.turn + 1) % g.order.length;
      g.turnNo++;
      g.rolled = false;
      g.dice = null;
      g.rolls = null;
      g.devPlayed = false;
      log(g, `${nm(g, g.order[g.turn])}'s turn.`);
      return null;
    }
  }
  return 'Unknown action.';
}

// ---------- Per-player view ----------
function view(g, pid, connected) {
  fixPorts(g);
  const cur = curPlayer(g);
  const players = {};
  for (const p of g.order) {
    const pl = g.players[p];
    players[p] = {
      name: g.info[p].name,
      color: g.info[p].color,
      connected: !!connected[p],
      cards: cards(pl),
      devCount: pl.dev.length,
      knights: pl.knights,
      streak: 0, // old three-7s counter, no longer used
      vp: vp(g, p, false),
      roadLen: (g.lens && g.lens[p]) || 0,
      rates: undefined,
    };
  }
  const me = g.players[pid];
  const v = {
    phase: g.phase,
    rollSeq: g.rollSeq || 0,
    ro: g.phase === 'order' ? { active: g.ro.groups[0], rolls: g.ro.rolls, ranked: g.ro.ranked } : null,
    order: g.order,
    cur,
    turnNo: g.turnNo,
    rolled: g.rolled,
    dice: g.dice,
    rolls: g.rolls || null,
    payNums: g.sub === 'pick' ? payingNumbers(g) : null,
    sub: g.sub,
    pending: g.pending,
    victims: g.victims,
    rb: g.rb,
    setup: g.phase === 'setup' ? { step: g.setup.step, k: g.setup.k, total: g.order.length * 2 } : null,
    robber: g.robber,
    buildings: g.buildings,
    roads: g.roads,
    players,
    longest: g.longest,
    army: g.army,
    deckLeft: g.deck.length,
    trade: g.trade,
    log: g.log.slice(-80),
    winner: g.winner,
    devPlayed: g.devPlayed,
  };
  if (me) {
    v.me = {
      res: me.res,
      dev: me.dev.map((d) => ({ type: d.type, playable: d.turn < g.turnNo && d.type !== 'vp' })),
      vp: vp(g, pid, true),
      rates: rates(g, pid),
      legal: pid === cur ? legalSets(g, pid) : null,
    };
  }
  if (g.phase === 'over') {
    v.finalVp = Object.fromEntries(g.order.map((p) => [p, vp(g, p, true)]));
  }
  return v;
}

if (typeof module !== 'undefined' && module.exports) module.exports = { newGame, act, view, fixPorts, tokensValid };
else window.G = { newGame, act, view, fixPorts, tokensValid, BUILD: '2026-11-14-hub' };

})();
