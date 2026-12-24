{
const $ = id => document.getElementById(id);
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('jigsaw.' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('jigsaw.' + k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem('jigsaw.' + k); } catch {} }
};
const COUNTS = [12, 24, 48, 96, 150, 300];
const FELTS = [['#5a2036', '#3a1223'], ['#24504f', '#143332'], ['#3b4a63', '#232e42'], ['#d8ccb8', '#b3a48b']];
const opt = Object.assign({ n: 48, turned: false, felt: 0, sound: true }, store.get('opt'));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const saveOpt = () => store.set('opt', opt);
const fmt = s => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, q = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${q}` : `${m}:${q}`; };

let photo = store.get('photo'); // data URL of the player's own picture
const photoImg = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

async function picture(id) {
  if (id !== 'photo') return ART.make(id);
  const i = await photoImg(photo), c = document.createElement('canvas'), k = 1600 / Math.max(i.width, i.height);
  c.width = Math.round(i.width * k); c.height = Math.round(i.height * k);
  c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return c;
}

// ============================== the shelf ==============================
const thumbs = {};
$('counts').insertAdjacentHTML('beforeend', COUNTS.map(n => `<input type="radio" name="n" id="n${n}" value="${n}"${n === opt.n ? ' checked' : ''}><label for="n${n}">${n}</label>`).join(''));
$('counts').addEventListener('change', e => { opt.n = +e.target.value; saveOpt(); shelf(); });
$('turned').checked = opt.turned;
$('turned').addEventListener('change', e => { opt.turned = e.target.checked; saveOpt(); shelf(); });

function shelf() {
  const items = [...ART.list, { id: 'photo', name: 'Your own photo', note: photo ? 'Stays on this device' : 'Pick any picture you have' }];
  $('boxes').innerHTML = items.map(p => {
    const s = store.get('save.' + p.id), best = store.get('best.' + p.id + '.' + opt.n + (opt.turned ? 't' : ''));
    const empty = p.id === 'photo' && !photo;
    const tag = s ? `${s.pct}% done` : empty ? 'Add' : `${opt.n} pcs`;
    const note = s ? `Continue, ${s.n} pieces` : best ? `Best time ${fmt(best)}` : p.note;
    const under = [s ? `<button class="link" data-over="${p.id}">Start over</button>` : '', p.id === 'photo' && photo ? '<button class="link" data-change="1">Change photo</button>' : ''].filter(Boolean).join('<span style="width:18px"></span>');
    return `<div class="slot"><button class="box" data-id="${p.id}">${empty ? '<span class="blank"><svg viewBox="0 0 100 100"><path fill="currentColor" d="M10 30h24c-7-20 27-20 20 0h26v22c20-7 20 26 0 20v20H54c7-19-27-19-20 0H10z"/></svg></span>' : `<canvas width="480" height="360" data-pic="${p.id}"></canvas>`}<span class="lid"><span><span class="name">${p.name}</span><small>${note}</small></span><b>${tag}</b></span></button><div class="plank"></div><div class="under">${under}</div></div>`;
  }).join('');
  for (const c of $('boxes').querySelectorAll('canvas')) if (thumbs[c.dataset.pic]) c.getContext('2d').drawImage(thumbs[c.dataset.pic], 0, 0);
}
function setThumb(id, src) {
  const t = document.createElement('canvas'); t.width = 480; t.height = 360;
  const g = t.getContext('2d'), k = Math.max(480 / src.width, 360 / src.height);
  g.imageSmoothingQuality = 'high'; g.drawImage(src, 240 - src.width * k / 2, 180 - src.height * k / 2, src.width * k, src.height * k);
  thumbs[id] = t;
  document.querySelector(`canvas[data-pic=${id}]`)?.getContext('2d').drawImage(t, 0, 0);
}
async function paintShelf() {
  if (photo) picture('photo').then(c => setThumb('photo', c)).catch(() => { photo = null; store.del('photo'); shelf(); });
  for (const p of ART.list) { await new Promise(r => setTimeout(r, 20)); while ($('home').hidden) await new Promise(r => setTimeout(r, 400)); if (!thumbs[p.id]) setThumb(p.id, ART.make(p.id)); }
}
$('boxes').addEventListener('click', e => {
  const over = e.target.closest('[data-over]'), box = e.target.closest('.box');
  if (over) { store.del('save.' + over.dataset.over); start(over.dataset.over); }
  else if (e.target.closest('[data-change]')) $('file').click();
  else if (box) box.dataset.id === 'photo' && !photo ? $('file').click() : start(box.dataset.id);
});
async function takePhoto(f) {
  if (!f) return;
  const url = URL.createObjectURL(f);
  try {
    const i = await photoImg(url), k = Math.min(1, 1500 / Math.max(i.width, i.height)), c = document.createElement('canvas');
    c.width = Math.round(i.width * k); c.height = Math.round(i.height * k);
    if (Math.max(c.width / c.height, c.height / c.width) > 3) { $('say').textContent = 'That picture is too long and thin to cut. Try one closer to square.'; return; }
    c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
    photo = c.toDataURL('image/jpeg', .86); store.del('save.photo');
    COUNTS.forEach(n => { store.del('best.photo.' + n); store.del('best.photo.' + n + 't'); });
    if (!store.set('photo', photo)) store.del('photo');
    $('say').textContent = ''; setThumb('photo', c); start('photo');
  } catch { $('say').textContent = "That file wouldn't open as a picture. Try a JPG or PNG."; }
  finally { URL.revokeObjectURL(url); }
}
$('file').addEventListener('change', e => { takePhoto(e.target.files[0]); e.target.value = ''; });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); if (!$('home').hidden) takePhoto(e.dataTransfer.files[0]); });

// ============================== the pieces ==============================
// A group of joined pieces has a quarter-turn `rot` and an offset (x, y).
// A point p of the picture sits on the table at turn(p, rot) + (x, y).
// The board is the picture's own rectangle, so a group is home at rot 0, (0, 0).
const turn = (x, y, k) => k === 0 ? [x, y] : k === 1 ? [-y, x] : k === 2 ? [-x, -y] : [y, -x];
const cv = $('table'), ctx = cv.getContext('2d');
let S = null;                        // the puzzle being played
const cam = { x: 0, y: 0, z: 1 };
let vw = 0, vh = 0, dpr = 1, dirty = true, cache = null;
let fx = [], confetti = [], camTo = null, sheen = 0, sparkles = [], magnet = null, picked = null;

async function cut(img, cols, rows, seed) {
  const R = ART.rng(seed), W = img.width, H = img.height, cw = W / cols, ch = H / rows;
  // One interlocking edge from (x0,y0) to (x1,y1), as ten bezier points.
  const edge = (x0, y0, x1, y1, flat) => {
    if (flat) return [[x0, y0], [x1, y1]];
    const s = R() < .5 ? 1 : -1, t = R.r(.088, .112), j = () => R.r(-.035, .035), b = j(), c = j(), d = j();
    const P = [[0, 0], [.2, j()], [.5 + b + d, -t + c], [.5 - t + b, t + c], [.5 - 2 * t + b - d, 3 * t + c], [.5 + 2 * t + b - d, 3 * t + c], [.5 + t + b, t + c], [.5 + b + d, -t + c], [.8, j()], [1, 0]];
    const dx = x1 - x0, dy = y1 - y0, n = Math.min(cw, ch) / Math.hypot(dx, dy); // tab height follows the short side
    return P.map(([u, v]) => [x0 + dx * u - dy * v * s * n, y0 + dy * u + dx * v * s * n]);
  };
  const hz = [], vt = [];
  for (let r = 0; r <= rows; r++) { hz[r] = []; for (let c = 0; c < cols; c++) hz[r][c] = edge(c * cw, r * ch, (c + 1) * cw, r * ch, r === 0 || r === rows); }
  for (let r = 0; r < rows; r++) { vt[r] = []; for (let c = 0; c <= cols; c++) vt[r][c] = edge(c * cw, r * ch, c * cw, (r + 1) * ch, c === 0 || c === cols); }
  const run = (p, e) => { if (e.length === 2) p.lineTo(...e[1]); else for (let i = 1; i < 10; i += 3) p.bezierCurveTo(...e[i], ...e[i + 1], ...e[i + 2]); };
  const back = e => e.slice().reverse();
  const m = Math.ceil(Math.min(cw, ch) * .36) + 4, lw = Math.max(1.6, Math.min(cw, ch) * .017), pieces = [];
  // All pieces share one sheet (and one for shadows). Hundreds of separate canvases stall the graphics chip.
  const w = Math.ceil(cw) + m * 2, h = Math.ceil(ch) + m * 2, q = .5, across = Math.ceil(Math.sqrt(cols * rows * h / w)), down = Math.ceil(cols * rows / across);
  const sheet = k => { const c = document.createElement('canvas'); c.width = Math.ceil(across * w * k); c.height = Math.ceil(down * h * k); return c.getContext('2d', { willReadFrequently: true }); };
  const g = sheet(1), k = sheet(q), pat = g.createPattern(img, 'no-repeat');
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const path = new Path2D(); path.moveTo(c * cw, r * ch);
    run(path, hz[r][c]); run(path, vt[r][c + 1]); run(path, back(hz[r + 1][c])); run(path, back(vt[r][c])); path.closePath();
    const i = pieces.length, ox = Math.floor(c * cw) - m, oy = Math.floor(r * ch) - m, ax = (i % across) * w, ay = Math.floor(i / across) * h;
    g.setTransform(1, 0, 0, 1, ax - ox, ay - oy); g.fillStyle = g.strokeStyle = pat; g.lineJoin = 'round';
    g.fill(path); g.lineWidth = .9; g.stroke(path);
    // pressed cardboard edge: light from the top left
    g.save(); g.clip(path); g.lineWidth = lw * 1.5;
    g.translate(lw * .55, lw * .55); g.strokeStyle = 'rgba(255,255,255,.42)'; g.stroke(path);
    g.translate(-lw * 1.1, -lw * 1.1); g.strokeStyle = 'rgba(20,0,20,.42)'; g.stroke(path); g.restore();
    k.shadowColor = 'rgba(15,0,8,.75)'; k.shadowBlur = Math.max(3, m * .13); k.shadowOffsetX = 9000;
    k.setTransform(q, 0, 0, q, (ax - ox) * q - 9000, (ay - oy) * q); k.fill(path);
    pieces.push({ i, r, c, path, ax, ay, ox, oy, cx: (c + .5) * cw, cy: (r + .5) * ch, edge: !r || !c || r === rows - 1 || c === cols - 1, g: null });
  }
  const still = async x => { try { return await createImageBitmap(x.canvas); } catch { return x.canvas; } };
  return { pieces, cw, ch, pw: w, ph: h, q, sheet: await still(g), shade: await still(k) };
}

const near = p => [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([a, b]) => {
  const r = p.r + a, c = p.c + b; return r < 0 || c < 0 || r >= S.rows || c >= S.cols ? null : S.pieces[r * S.cols + c];
}).filter(Boolean);
const center = p => { const [x, y] = turn(p.cx, p.cy, p.g.rot); return [x + p.g.x, y + p.g.y]; };
const hiddenG = g => S.edges && !g.home && g.ps.length === 1 && !g.ps[0].edge;

// Lays loose single pieces out in neat rows around the board.
function lay(list) {
  const cell = Math.max(S.cw, S.ch) * 1.52, asp = Math.min(2.2, Math.max(.5, vw / Math.max(200, vh - 130))), pad = cell * .62;
  const keep = S.groups.filter(g => g.ps.length > 1 && !g.home).map(bounds);
  const slots = [], cx = S.W / 2, cy = S.H / 2;
  for (let a = -30; a <= 30; a++) for (let b = -30; b <= 30; b++) {
    const x = cx + a * cell, y = cy + b * cell;
    if (x > -pad && x < S.W + pad && y > -pad && y < S.H + pad) continue;
    if (keep.some(k => x > k[0] - pad && x < k[2] + pad && y > k[1] - pad && y < k[3] + pad)) continue;
    slots.push([x, y, Math.max(Math.abs(x - cx) / asp, Math.abs(y - cy))]);
  }
  slots.sort((p, q) => p[2] - q[2]);
  const use = slots.slice(0, list.length);
  const mix = (lo, hi) => { for (let i = hi - 1; i > lo; i--) { const j = lo + Math.floor(Math.random() * (i - lo + 1)); [use[i], use[j]] = [use[j], use[i]]; } };
  list.sort((a, b) => hiddenG(a) - hiddenG(b)); const seen = list.filter(g => !hiddenG(g)).length; mix(0, seen); mix(seen, use.length);
  list.forEach((g, i) => {
    const p = g.ps[0], [x, y] = turn(p.cx, p.cy, g.rot), j = () => (Math.random() - .5) * cell * .1;
    g.x = use[i][0] + j() - x; g.y = use[i][1] + j() - y;
  });
}
function bounds(g) {
  let a = 1e9, b = 1e9, c = -1e9, d = -1e9; const h = Math.max(S.cw, S.ch) * .6;
  for (const p of g.ps) { const [x, y] = center(p); a = Math.min(a, x - h); b = Math.min(b, y - h); c = Math.max(c, x + h); d = Math.max(d, y + h); }
  return [a, b, c, d];
}

async function start(id) {
  $('home').hidden = true; $('play').hidden = false; $('won').hidden = true; $('wait').hidden = false; $('lid').hidden = true;
  S = null; fx = []; confetti = []; sheen = 0; camTo = null; cache = null; scrollTo(0, 0); size(); felt();
  await new Promise(r => setTimeout(r, 40));
  let img;
  try { img = await picture(id); } catch { $('say').textContent = 'That photo is no longer saved here. Please add it again.'; return toShelf(); }
  const sv = store.get('save.' + id), n = sv ? sv.n0 : opt.n;
  // Pick the grid whose piece count is closest to the chosen number (and whose pieces are close to square).
  let cols = 2, rows = 2;
  if (sv) { cols = sv.cols; rows = sv.rows; } else {
    let best = Infinity;
    for (let c = 2; c <= 40; c++) for (let rr = 2; rr <= 40; rr++) {
      const score = Math.abs(c * rr - n) * 10 + Math.abs(Math.log((img.width / c) / (img.height / rr)));
      if (score < best) { best = score; cols = c; rows = rr; }
    }
  }
  const seed = sv ? sv.seed : Math.floor(Math.random() * 1e9);
  S = { id, img, W: img.width, H: img.height, cols, rows, seed, n0: n, n: cols * rows, turned: sv ? sv.turned : opt.turned, time: sv ? sv.time : 0, guide: false, edges: false, hints: sv ? sv.hints : 0, done: false, groups: [] };
  const made = await cut(img, cols, rows, seed); if (!S || S.seed !== seed) return; Object.assign(S, made);
  if (sv) S.groups = sv.groups.map(([x, y, rot, home, ps]) => ({ x, y, rot, home: !!home, ps: ps.map(i => S.pieces[i]) }));
  else S.groups = S.pieces.map(p => ({ x: 0, y: 0, rot: S.turned ? Math.floor(Math.random() * 4) : 0, home: false, ps: [p] }));
  S.groups.forEach(g => g.ps.forEach(p => p.g = g));
  if (!sv) { S.groups.sort(() => Math.random() - .5); lay(S.groups); }
  const l = $('lid').firstChild; l.width = 600; l.height = Math.round(600 * S.H / S.W); l.getContext('2d').drawImage(img, 0, 0, l.width, l.height);
  for (const b of ['t-lid', 't-guide', 't-edge']) $(b).setAttribute('aria-pressed', 'false');
  $('t-turn').hidden = !S.turned; picked = null; sparkles = []; magnet = null;
  $('bot').hidden = false; $('wait').hidden = true; fit(true); status(); dirty = true;
  store.set('open', id); // so a refresh comes straight back to this puzzle
  if (!sv) tip(S.turned ? 'Drag pieces together. Tap a piece, then press Turn (or double-tap the piece) to turn it.' : 'Drag pieces together. Drag the felt to look around, and scroll or pinch to zoom.', 6000);
}
function save() {
  if (!S || !S.sheet || S.done) return;
  store.set('save.' + S.id, { n0: S.n0, n: S.n, cols: S.cols, rows: S.rows, seed: S.seed, turned: S.turned, time: Math.round(S.time), hints: S.hints, pct: pct(), groups: S.groups.map(g => [Math.round(g.x * 10) / 10, Math.round(g.y * 10) / 10, g.rot, g.home ? 1 : 0, g.ps.map(p => p.i)]) });
}
function toShelf() { save(); store.del('open'); S = null; $('play').hidden = true; $('home').hidden = false; shelf(); }
const pct = () => S.groups.length === 1 ? 100 : Math.min(99, Math.floor((S.n - S.groups.length) / (S.n - 1) * 100));
function status() { const p = pct(); $('pct').textContent = p + '%'; $('meter').firstChild.style.width = p + '%'; $('clock').textContent = fmt(S.time); }
let tipT; function tip(t, ms = 2600) { $('tip').textContent = t; $('tip').hidden = false; clearTimeout(tipT); tipT = setTimeout(() => $('tip').hidden = true, ms); }

// If a piece or group ends up far away from the board, slide it back beside the board.
function bringBack(g) {
  if (!g || g.home) return;
  const lim = Math.max(S.W, S.H) * 1.15, [x, y] = center(g.ps[0]);
  if (Math.abs(x - S.W / 2) < lim && Math.abs(y - S.H / 2) < lim) return;
  const pad = Math.max(S.cw, S.ch) * .9;
  const tx = Math.max(-pad, Math.min(S.W + pad, x)), ty = Math.max(-pad, Math.min(S.H + pad, y));
  g.x += tx - x; g.y += ty - y;
}

// While dragging, find a matching neighbour (or the board) close enough to snap, to show a magnet glow.
function magnetFor(g) {
  if (!g || g.home) return null;
  const tol = Math.min(Math.min(S.cw, S.ch) * .34, Math.max(Math.min(S.cw, S.ch) * .17, 11 / cam.z)) * 1.35;
  if (g.rot === 0 && Math.hypot(g.x, g.y) < tol && (S.guide || g.ps.some(p => p.edge))) return { board: true, ps: g.ps };
  for (const p of g.ps) for (const q of near(p)) {
    const o = q.g; if (o === g || o.rot !== g.rot || hiddenG(o)) continue;
    if (Math.hypot(o.x - g.x, o.y - g.y) < tol) return { ps: [p, q] };
  }
  return null;
}

// Scatter: toss the loose single pieces into a jumbled pile around the board (like emptying the box).
function scatter() {
  const list = S.groups.filter(g => !g.home && g.ps.length === 1 && !hiddenG(g));
  const m = Math.max(S.cw, S.ch), pad = m * .75, placed = [];
  for (const g of list) {
    const p = g.ps[0];
    let x, y, tries = 0;
    do {
      const side = Math.floor(Math.random() * 4);
      if (side === 0) { x = -pad - Math.random() * m * 2.2; y = -pad + Math.random() * (S.H + pad * 2); }
      else if (side === 1) { x = S.W + pad + Math.random() * m * 2.2; y = -pad + Math.random() * (S.H + pad * 2); }
      else if (side === 2) { x = -pad + Math.random() * (S.W + pad * 2); y = S.H + pad + Math.random() * m * 2.2; }
      else { x = -pad + Math.random() * (S.W + pad * 2); y = -pad - Math.random() * m * 1.6; }
    } while (++tries < 14 && placed.some(o => Math.hypot(o[0] - x, o[1] - y) < m * .6));
    placed.push([x, y]);
    if (S.turned) g.rot = Math.floor(Math.random() * 4);
    const [cx, cy] = turn(p.cx, p.cy, g.rot);
    g.x = x - cx; g.y = y - cy;
  }
  fit(); cache = null; dirty = true; save();
}

// ---- joining ----
function join(a, b) { // the smaller group moves into the bigger one, or into the one on the board
  if (b.home || (!a.home && b.ps.length >= a.ps.length)) [a, b] = [b, a];
  b.ps.forEach(p => { p.g = a; a.ps.push(p); }); S.groups.splice(S.groups.indexOf(b), 1); return a;
}
function drop(g) {
  const tol = Math.min(Math.min(S.cw, S.ch) * .34, Math.max(Math.min(S.cw, S.ch) * .17, 11 / cam.z)), moved = new Set(g.ps);
  let hit = false, again = true;
  while (again) {
    again = false;
    if (!g.home && g.rot === 0 && Math.hypot(g.x, g.y) < tol && (S.guide || g.ps.some(p => p.edge))) { g.x = g.y = 0; g.home = true; hit = again = true; }
    out: for (const p of g.ps) for (const q of near(p)) {
      const o = q.g; if (o === g || o.rot !== g.rot || hiddenG(o) || Math.hypot(o.x - g.x, o.y - g.y) > tol) continue;
      if (g.home) { o.x = o.y = 0; } else { g.x = o.x; g.y = o.y; }
      g = join(g, o); hit = again = true; break out;
    }
  }
  if (g.home) { S.groups.splice(S.groups.indexOf(g), 1); S.groups.unshift(g); }
  if (hit) {
    click();
    if (!calm) {
      fx.push({ ps: [...moved], t: performance.now(), d: 420, c: '255,255,255' });
      const now = performance.now(), u = Math.max(S.cw, S.ch) / 100;
      for (const p of moved) { const [x, y] = center(p); for (let i = 0; i < 5; i++) { const a = Math.random() * Math.PI * 2, v = (40 + Math.random() * 90) * u; sparkles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30 * u, t: now, d: 550 + Math.random() * 350, s: Math.max(S.cw, S.ch) * (.05 + Math.random() * .05), c: ['#ffc93c', '#fff4e2', '#ff9f43', '#ffffff'][i % 4] }); } }
    }
    if (navigator.vibrate) try { navigator.vibrate(12); } catch {}
  }
  bringBack(g);
  status(); cache = null; dirty = true;
  if (S.groups.length === 1) finish(); else save();
  return hit;
}
function rotate(g, wx, wy) {
  if (!S.turned || g.home) return;
  g.rot = (g.rot + 1) % 4; const [x, y] = turn(g.x - wx, g.y - wy, 1); g.x = wx + x; g.y = wy + y;
  if (!calm) g.spin = { x: wx, y: wy, t: performance.now() }; cache = null; dirty = true;
}
function finish() {
  const g = S.groups[0]; g.x = g.y = 0; g.rot = 0; g.home = true; S.done = true; g.spin = null;
  store.del('save.' + S.id); store.del('open');
  const key = 'best.' + S.id + '.' + S.n0 + (S.turned ? 't' : ''), best = store.get(key), rec = !best || S.time < best;
  if (rec) store.set(key, Math.round(S.time));
  $('won').querySelector('p').textContent = `${S.n} pieces in ${fmt(S.time)}` + (S.hints ? ` with ${S.hints} hint${S.hints > 1 ? 's' : ''}. ` : '. ') + (best ? rec ? `That beats your best of ${fmt(best)}.` : `Your best is ${fmt(best)}.` : 'Your first time through this one.');
  $('won').hidden = false; $('bot').hidden = true; $('lid').hidden = true; $('tip').hidden = true; fanfare();
  camTo = view(-40, -40, S.W + 40, S.H + 40, $('won').offsetHeight + 40);
  if (calm) { Object.assign(cam, camTo); camTo = null; }
  else { sheen = performance.now(); for (let i = 0; i < 130; i++) confetti.push({ x: Math.random() * vw, y: -20 - Math.random() * vh * .7, v: 90 + Math.random() * 150, s: 7 + Math.random() * 10, a: Math.random() * 6, w: (Math.random() - .5) * 6, c: ['#ffc93c', '#ff5d5d', '#4fc3b0', '#6aa8ff', '#fff4e2'][i % 5] }); }
}

// ---- camera ----
function size() {
  vw = innerWidth; vh = innerHeight; dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr); cache = null; dirty = true;
}
addEventListener('resize', () => { if (!$('play').hidden) { size(); if (S && S.sheet) S.done ? Object.assign(cam, view(-40, -40, S.W + 40, S.H + 40, $('won').offsetHeight + 40)) : fit(true); } });
function view(a, b, c, d, bottom = 80) {
  const top = 60, z = Math.min((vw - 20) / (c - a), (vh - top - bottom) / (d - b), 2);
  return { x: (a + c) / 2, y: (b + d) / 2 + (bottom - top) / 2 / z, z };
}
function fit(now) {
  let a = 0, b = 0, c = S.W, d = S.H;
  for (const g of S.groups) if (!hiddenG(g)) { const k = bounds(g); a = Math.min(a, k[0]); b = Math.min(b, k[1]); c = Math.max(c, k[2]); d = Math.max(d, k[3]); }
  const v = view(a, b, c, d); S.fitZ = v.z; if (now || calm) { Object.assign(cam, v); camTo = null; cache = null; dirty = true; } else camTo = v;
}
const world = (x, y) => [(x - vw / 2) / cam.z + cam.x, (y - vh / 2) / cam.z + cam.y];
function zoom(k, x = vw / 2, y = vh / 2) {
  camTo = null; const [wx, wy] = world(x, y), z = Math.max((S.fitZ || .2) * .6, Math.min(3, cam.z * k));
  cam.z = z; cam.x = wx - (x - vw / 2) / z; cam.y = wy - (y - vh / 2) / z; clampCam(); cache = null; dirty = true;
}
function clampCam() { const m = Math.max(S.W, S.H) * 1.6; cam.x = Math.max(-m, Math.min(S.W + m, cam.x)); cam.y = Math.max(-m, Math.min(S.H + m, cam.y)); }

// ---- drawing ----
const set = (c, g, dx = 0, dy = 0, now = 0) => {
  const z = cam.z * dpr, k = g.rot; let co = [1, 0, -1, 0][k], si = [0, 1, 0, -1][k], x = g.x, y = g.y;
  if (g.spin) {
    const t = Math.min(1, (now - g.spin.t) / 140);
    if (t >= 1) g.spin = null; else { const a = -(1 - t) * Math.PI / 2, C = Math.cos(a), N = Math.sin(a), px = x - g.spin.x, py = y - g.spin.y; x = g.spin.x + px * C - py * N; y = g.spin.y + px * N + py * C; [co, si] = [co * C - si * N, si * C + co * N]; }
  }
  c.setTransform(z * co, z * si, -z * si, z * co, (x + dx - cam.x) * z + cv.width / 2, (y + dy - cam.y) * z + cv.height / 2);
};
function drawGroup(c, g, now, lift) {
  if (hiddenG(g)) return;
  const m = Math.max(S.cw, S.ch), hw = vw / 2 / cam.z + m, hh = vh / 2 / cam.z + m;
  const seen = g.ps.filter(p => { const [x, y] = center(p); return Math.abs(x - cam.x) < hw && Math.abs(y - cam.y) < hh; });
  const o = m * (lift ? .075 : .022); set(c, g, o, o * 1.3, now);
  for (const p of seen) c.drawImage(S.shade, p.ax * S.q, p.ay * S.q, S.pw * S.q, S.ph * S.q, p.ox, p.oy, S.pw, S.ph);
  set(c, g, lift ? -m * .012 : 0, lift ? -m * .018 : 0, now);
  for (const p of seen) c.drawImage(S.sheet, p.ax, p.ay, S.pw, S.ph, p.ox, p.oy, S.pw, S.ph);
}
function drawTable(c, skip, now) {
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = FELTS[opt.felt][0]; c.fillRect(0, 0, cv.width, cv.height);
  c.imageSmoothingQuality = 'medium';
  set(c, { rot: 0, x: 0, y: 0 }); const e = Math.max(5, S.W * .008);
  c.fillStyle = FELTS[opt.felt][1]; c.fillRect(-e, -e, S.W + e * 2, S.H + e * 2);
  c.strokeStyle = 'rgba(255,244,226,.4)'; c.lineWidth = Math.max(2, 1.5 / cam.z); c.strokeRect(-e, -e, S.W + e * 2, S.H + e * 2);
  if (S.guide) { c.globalAlpha = .3; c.drawImage(S.img, 0, 0); c.globalAlpha = 1; }
  for (const g of S.groups) if (g !== skip) drawGroup(c, g, now);
}
let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (now - last) / 1000); last = now;
  if (!S || !S.sheet || $('play').hidden) return;
  if (camTo) { const k = 1 - Math.exp(-dt * 9); for (const q of ['x', 'y', 'z']) cam[q] += (camTo[q] - cam[q]) * k; if (Math.abs(camTo.z - cam.z) < cam.z * .002 && Math.hypot(camTo.x - cam.x, camTo.y - cam.y) < 1) { Object.assign(cam, camTo); camTo = null; } cache = null; dirty = true; }
  // when zoomed in, holding a piece at the screen edge slides the table
  if (held && held.g && cam.z > S.fitZ * 1.15) {
    const e = 34, sx = held.sx < e ? -1 : held.sx > vw - e ? 1 : 0, sy = held.sy < e ? -1 : held.sy > vh - e ? 1 : 0;
    if (sx || sy) { cam.x += sx * dt * 520 / cam.z; cam.y += sy * dt * 520 / cam.z; clampCam(); moveHeld(); cache = null; dirty = true; }
  }
  const spin = S.groups.some(g => g.spin);
  if (!dirty && !fx.length && !confetti.length && !sheen && !spin && !sparkles.length) return;
  dirty = false;
  const lift = held && held.g;
  if (lift && !spin) { // everything but the held piece is kept as one still picture
    if (!cache || cache.skip !== lift) { const c = cache?.c || document.createElement('canvas'); c.width = cv.width; c.height = cv.height; drawTable(c.getContext('2d'), lift, now); cache = { c, skip: lift }; }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(cache.c, 0, 0);
  } else drawTable(ctx, lift, now);
  if (lift) drawGroup(ctx, lift, now, true);
  fx = fx.filter(f => now - f.t < f.d);
  for (const f of fx) { const t = (now - f.t) / f.d, a = f.pulse ? .35 + .65 * Math.abs(Math.cos(t * Math.PI * 4)) * (1 - t * t) : 1 - t; for (const p of f.ps) { set(ctx, p.g); ctx.lineWidth = Math.max(f.pulse ? 5 / cam.z : 3 / cam.z, 2); ctx.strokeStyle = `rgba(${f.c},${a})`; ctx.stroke(p.path); if (f.pulse) { ctx.fillStyle = `rgba(${f.c},${a * .28})`; ctx.fill(p.path); } } }
  if (fx.length === 0) dirty = dirty || false; else dirty = true;
  if (sheen) {
    const t = (now - sheen) / 1700; if (t > 1) { sheen = 0; dirty = true; } else { set(ctx, { rot: 0, x: 0, y: 0 }); const x = -S.W * .4 + t * S.W * 1.8, q = ctx.createLinearGradient(x - S.W * .2, 0, x + S.W * .2, S.H * .3); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(.5, 'rgba(255,255,255,.55)'); q.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = q; ctx.fillRect(0, 0, S.W, S.H); }
  }
  if (magnet && held && held.g) {
    const gl = .45 + .35 * Math.sin(now / 110);
    ctx.lineWidth = Math.max(4 / cam.z, 2.2); ctx.strokeStyle = 'rgba(120,230,255,' + gl + ')';
    ctx.shadowColor = 'rgba(120,230,255,.9)'; ctx.shadowBlur = 14 * dpr;
    if (magnet.board) { set(ctx, { rot: 0, x: 0, y: 0 }); ctx.strokeRect(0, 0, S.W, S.H); for (const p of magnet.ps) ctx.stroke(p.path); }
    else for (const p of magnet.ps) { set(ctx, p.g); ctx.stroke(p.path); }
    ctx.shadowBlur = 0;
  }
  if (sparkles.length) {
    sparkles = sparkles.filter(k => now - k.t < k.d); dirty = true;
    for (const k of sparkles) {
      const t = (now - k.t) / k.d, x = k.x + k.vx * t * 6, y = k.y + k.vy * t * 6 + t * t * 40, r = k.s * (1 - t * .6);
      set(ctx, { rot: 0, x: 0, y: 0 }); ctx.globalAlpha = 1 - t; ctx.fillStyle = k.c;
      ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + t * 2, rr = i % 2 ? r * .38 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  if (confetti.length) {
    confetti = confetti.filter(p => p.y < vh + 30); dirty = true;
    for (const p of confetti) { p.y += p.v * dt; p.x += Math.sin(p.y * .02 + p.a) * 30 * dt; p.a += p.w * dt; ctx.setTransform(dpr * Math.cos(p.a), dpr * Math.sin(p.a), -dpr * Math.sin(p.a), dpr * Math.cos(p.a), p.x * dpr, p.y * dpr); ctx.fillStyle = p.c; const h = p.s / 2, k = p.s * .24; ctx.beginPath(); ctx.moveTo(-h, -h); ctx.lineTo(h, -h); ctx.lineTo(h, -k * .6); ctx.arc(h + k * .8, 0, k, -2.5, 2.5); ctx.lineTo(h, h); ctx.lineTo(-h, h); ctx.lineTo(-h, k * .6); ctx.arc(-h + k * .8, 0, k, 2.5, -2.5, true); ctx.closePath(); ctx.fill(); }
  }
}

// ---- hands ----
const ptrs = new Map(); let held = null, pinch = null, lastTap = null;
const test = document.createElement('canvas').getContext('2d');
function pick(wx, wy, slack) {
  let bestP = null, bestD = slack;
  for (let i = S.groups.length - 1; i >= 0; i--) {
    const g = S.groups[i]; if (g.home || hiddenG(g)) continue;
    const [x, y] = turn(wx - g.x, wy - g.y, (4 - g.rot) % 4), m = Math.max(S.cw, S.ch);
    for (const p of g.ps) {
      const d = Math.hypot(p.cx - x, p.cy - y); if (d > m * 1.1 + slack) continue;
      if (test.isPointInPath(p.path, x, y)) return g;
      if (d - Math.min(S.cw, S.ch) * .5 < bestD) { bestD = d - Math.min(S.cw, S.ch) * .5; bestP = g; }
    }
  }
  return bestP;
}
function moveHeld() { const [wx, wy] = world(held.sx, held.sy); held.g.x = wx - held.dx; held.g.y = wy - held.dy; }
function letGo() { if (!held) return; const h = held; held = null; magnet = null; cache = null; dirty = true; cv.style.cursor = ''; if (h.g) drop(h.g); }
cv.addEventListener('pointerdown', e => {
  if (!S || S.done) return; wake(); $('tip').hidden = true; camTo = null;
  try { cv.setPointerCapture(e.pointerId); } catch {}
  ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptrs.size === 2) { letGo(); pinch = 1; return; }
  if (ptrs.size > 1) return;
  const [wx, wy] = world(e.clientX, e.clientY), g = pick(wx, wy, (e.pointerType === 'touch' ? 14 : 3) / cam.z);
  if (e.button === 2) { if (g) { rotate(g, wx, wy); drop(g); } return; }
  held = { id: e.pointerId, g, sx: e.clientX, sy: e.clientY, x0: e.clientX, y0: e.clientY };
  if (g) {
    picked = g;
    S.groups.splice(S.groups.indexOf(g), 1); S.groups.push(g); held.dx = wx - g.x; held.dy = wy - g.y; cv.style.cursor = 'grabbing';
    const now = performance.now();
    if (lastTap && lastTap.g === g && now - lastTap.t < 380 && Math.hypot(lastTap.x - e.clientX, lastTap.y - e.clientY) < 24) { turnHeld(); lastTap = null; } else lastTap = { g, t: now, x: e.clientX, y: e.clientY };
  }
  cache = null; dirty = true;
});
function turnHeld() { const [wx, wy] = world(held.sx, held.sy); rotate(held.g, wx, wy); held.dx = wx - held.g.x; held.dy = wy - held.g.y; }
cv.addEventListener('pointermove', e => {
  if (!S) return;
  const was = ptrs.get(e.pointerId);
  if (!was) { if (!S.done && e.pointerType === 'mouse') cv.style.cursor = pick(...world(e.clientX, e.clientY), 0) ? 'grab' : ''; return; }
  if (pinch && ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], d0 = Math.hypot(a[0] - b[0], a[1] - b[1]), mx0 = (a[0] + b[0]) / 2, my0 = (a[1] + b[1]) / 2;
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    const [c, d] = [...ptrs.values()], d1 = Math.hypot(c[0] - d[0], c[1] - d[1]), mx = (c[0] + d[0]) / 2, my = (c[1] + d[1]) / 2;
    cam.x -= (mx - mx0) / cam.z; cam.y -= (my - my0) / cam.z; zoom(d1 / Math.max(1, d0), mx, my); return;
  }
  ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (!held || held.id !== e.pointerId) return;
  const px = held.sx, py = held.sy; held.sx = e.clientX; held.sy = e.clientY;
  if (held.g) { moveHeld(); magnet = magnetFor(held.g); if (lastTap && Math.hypot(held.x0 - held.sx, held.y0 - held.sy) > 10) lastTap = null; }
  else { cam.x -= (held.sx - px) / cam.z; cam.y -= (held.sy - py) / cam.z; clampCam(); cache = null; }
  dirty = true;
});
const up = e => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; if (held && held.id === e.pointerId) letGo(); };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('wheel', e => { e.preventDefault(); if (S && !S.done) { zoom(Math.exp(-Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode ? 30 : 1))) * .0016), e.clientX, e.clientY); if (held && held.g) moveHeld(); } }, { passive: false });
addEventListener('keydown', e => {
  if (!S || S.done || $('play').hidden || e.ctrlKey || e.metaKey) return;
  const k = e.key.toLowerCase(), s = 70 / cam.z, mv = { arrowleft: [-s, 0], arrowright: [s, 0], arrowup: [0, -s], arrowdown: [0, s] }[k];
  if (k === 'r' && held && held.g) turnHeld();
  else if (k === '+' || k === '=') zoom(1.2); else if (k === '-') zoom(1 / 1.2); else if (k === '0') fit();
  else if (mv) { cam.x += mv[0]; cam.y += mv[1]; clampCam(); cache = null; dirty = true; e.preventDefault(); }
});

// ---- buttons ----
const press = (id, on) => $(id).setAttribute('aria-pressed', on);
$('back').onclick = $('shelf2').onclick = toShelf;
$('again').onclick = () => { store.del('save.' + S.id); start(S.id); };
$('zin').onclick = () => S && zoom(1.3); $('zout').onclick = () => S && zoom(1 / 1.3); $('t-fit').onclick = () => S && fit();
$('t-lid').onclick = $('lid').onclick = () => { const on = $('lid').hidden; $('lid').hidden = !on; press('t-lid', on); };
$('t-guide').onclick = () => { S.guide = !S.guide; press('t-guide', S.guide); cache = null; dirty = true; if (S.guide) tip('Ghost picture on: a faint copy of the picture shows on the board, and any piece clicks in where it belongs.'); };
$('t-edge').onclick = () => { S.edges = !S.edges; fx = []; press('t-edge', S.edges); cache = null; dirty = true; tip(S.edges ? 'Showing edge pieces only. The rest are put aside.' : 'All pieces are back on the table.'); };
$('t-scatter').onclick = () => { if (!S || S.done) return; scatter(); tip('Pieces scattered around the board.'); };
$('t-turn').onclick = () => {
  if (!S || S.done || !S.turned) return;
  let g = picked && S.groups.includes(picked) && !picked.home ? picked : null;
  if (!g) { tip('Tap a piece first, then press Turn.'); return; }
  const [x, y] = center(g.ps[0]); rotate(g, x, y); drop(g);
};
$('t-tidy').onclick = () => { lay(S.groups.filter(g => !g.home && g.ps.length === 1)); fit(); cache = null; dirty = true; save(); };
$('t-hint').onclick = () => {
  const vis = S.groups.filter(g => !hiddenG(g)), big = vis.slice().sort((a, b) => b.home - a.home || b.ps.length - a.ps.length);
  for (const g of big) {
    const pairs = []; for (const p of g.ps) for (const q of near(p)) if (q.g !== g && !hiddenG(q.g)) pairs.push([p, q]);
    if (!pairs.length) continue;
    const edgy = pairs.filter(([p, q]) => p.edge && q.edge), pr = (edgy.length ? edgy : pairs), ps = pr[Math.floor(Math.random() * pr.length)];
    fx = [{ ps, t: performance.now(), d: 3200, c: '255,214,64', pulse: 1 }]; dirty = true; S.hints++; fit();
    tip(S.turned && ps[0].g.rot !== ps[1].g.rot ? 'These two fit together once you turn one.' : 'These two fit together.', 3200); return;
  }
};
function felt() { document.documentElement.style.setProperty('--felt', FELTS[opt.felt][0]); cache = null; dirty = true; }
$('mat').onclick = () => { opt.felt = (opt.felt + 1) % FELTS.length; saveOpt(); felt(); };
const sndUI = () => { press('snd', opt.sound); $('waves').style.display = opt.sound ? '' : 'none'; };
$('snd').onclick = () => { opt.sound = !opt.sound; saveOpt(); sndUI(); if (opt.sound) { wake(); click(); } };

// ---- sound ----
let ac; function wake() { if (!opt.sound) return; try { ac = ac || new AudioContext(); ac.resume().catch(() => {}); } catch {} }
function tone(f, t, len, vol, type = 'triangle') { const o = ac.createOscillator(), v = ac.createGain(), a = ac.currentTime + t; o.type = type; o.frequency.setValueAtTime(f, a); v.gain.setValueAtTime(vol, a); v.gain.exponentialRampToValueAtTime(.0001, a + len); o.connect(v).connect(ac.destination); o.start(a); o.stop(a + len); }
function click() { if (!opt.sound || !ac) return; tone(210, 0, .07, .35); tone(1500, .012, .03, .12, 'square'); }
function fanfare() { if (!opt.sound || !ac) return; [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, .12 + i * .13, .6, .2)); }

// ---- clock and saving ----
setInterval(() => { if (S && !S.done && !document.hidden && $('wait').hidden) { S.time++; $('clock').textContent = fmt(S.time); if (S.time % 15 === 0 && !held) save(); } }, 1000);
addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => document.hidden && save());

sndUI(); felt(); shelf(); requestAnimationFrame(frame); setTimeout(paintShelf, 30);
// Refresh while playing: go straight back into the saved puzzle.
{ const open = store.get('open'); if (open && store.get('save.' + open) && (open !== 'photo' || photo)) start(open); }
window.jigsaw = { get state() { return S; }, cam, drop, world, get magnet() { return magnet; }, get sparkles() { return sparkles.length; }, center }; // for testing in the console
}
