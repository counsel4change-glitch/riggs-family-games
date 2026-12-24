// The built-in pictures. Each one is painted in code on a 1600 x 1200 canvas,
// always the same way (seeded random numbers), so a saved puzzle can repaint its own picture.
const ART = (() => {
  const W = 1600, H = 1200, TAU = Math.PI * 2;

  function rng(seed) {
    let a = seed >>> 0;
    const f = () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.r = (lo, hi) => lo + f() * (hi - lo);
    f.i = (lo, hi) => Math.floor(f.r(lo, hi + 1));
    f.pick = a => a[Math.floor(f() * a.length)];
    return f;
  }

  // ---- small drawing helpers ----
  const vgrad = (g, y0, y1, stops) => {
    const q = g.createLinearGradient(0, y0, 0, y1);
    stops.forEach((s, i) => q.addColorStop(i / (stops.length - 1), s));
    return q;
  };
  const glow = (g, x, y, r, col, a = 1) => {
    const q = g.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, col); q.addColorStop(1, col.replace(/[\d.]+\)$/, '0)'));
    g.globalAlpha = a; g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); g.globalAlpha = 1;
  };
  const poly = (g, pts, fill) => {
    g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
    g.closePath(); g.fillStyle = fill; g.fill();
  };
  const disc = (g, x, y, r, fill) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = fill; g.fill(); };
  const oval = (g, x, y, a, b, rot, fill) => { g.beginPath(); g.ellipse(x, y, a, b, rot, 0, TAU); g.fillStyle = fill; g.fill(); };

  // A wavy ground line made of a few sines.
  const hill = (R, base, amp) => {
    const w = [1, 2.1, 4.3].map((k, i) => [k * TAU / W, R.r(0, TAU), amp / (i + 1)]);
    return x => base + w.reduce((s, [k, p, a]) => s + Math.sin(x * k + p) * a, 0);
  };
  const fillHill = (g, f, fill, to = H) => {
    g.beginPath(); g.moveTo(0, to);
    for (let x = 0; x <= W; x += 8) g.lineTo(x, f(x));
    g.lineTo(W, to); g.closePath(); g.fillStyle = fill; g.fill();
  };

  // Turns the flat drawing into brushwork. This also puts something to look at on every piece.
  function brush(c, g, R, fine = 1) {
    const d = g.getImageData(0, 0, W, H).data;
    const lum = (x, y) => {
      x = x < 0 ? 0 : x >= W ? W - 1 : x | 0; y = y < 0 ? 0 : y >= H ? H - 1 : y | 0;
      const i = (y * W + x) * 4; return d[i] * .3 + d[i + 1] * .6 + d[i + 2] * .1;
    };
    const f1 = R.r(0, 9), f2 = R.r(0, 9);
    g.lineCap = 'round';
    for (const [size, n, lim] of [[20, 9000, 5], [10, 17000, 16], [4.5, 26000 * fine, 999]]) {
      for (let k = 0; k < n; k++) {
        const x = R() * W, y = R() * H;
        const gx = lum(x + 4, y) - lum(x - 4, y), gy = lum(x, y + 4) - lum(x, y - 4);
        const m = Math.hypot(gx, gy);
        if (m > lim) continue;
        const a = m > 7 ? Math.atan2(gy, gx) + Math.PI / 2
          : Math.sin(x * .004 + f1) * .8 + Math.cos(y * .006 + f2) * .7;
        const i = ((y | 0) * W + (x | 0)) * 4, j = (R() - .5) * 24;
        const l = size * (m > 40 ? .5 : 1.3);
        g.strokeStyle = `rgba(${d[i] + j | 0},${d[i + 1] + j | 0},${d[i + 2] + j * .8 | 0},.62)`;
        g.lineWidth = size * R.r(.5, 1);
        g.beginPath(); g.moveTo(x - Math.cos(a) * l, y - Math.sin(a) * l);
        g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
    }
  }

  function pine(g, R, x, y, h, dark, light, snow) {
    g.fillStyle = '#3b2a26'; g.fillRect(x - h * .03, y - h * .1, h * .06, h * .12);
    const n = 6;
    for (let i = 0; i < n; i++) {
      const t = i / n, by = y - h * .06 - t * h * .78, w = h * .27 * (1 - t * .82), th = h * .3 * (1 - t * .35);
      const tip = [x, by - th];
      poly(g, [[x - w, by], [x - w * .5, by - th * .12], [x, by + th * .06], [x + w * .5, by - th * .1], [x + w, by], tip], dark);
      poly(g, [[x - w, by], [x - w * .5, by - th * .12], [x - w * .1, by], tip], light);
      if (snow) poly(g, [[x - w * .98, by - 1], [x - w * .55, by - th * .3], [x - w * .1, by - th * .18], tip, [x - w * .42, by - th * .52]], snow);
    }
  }

  // ---- 1. Christmas Eve village ----
  function village(c, g, R) {
    g.fillStyle = vgrad(g, 0, 760, ['#0f1e4a', '#27417f', '#6b6fa8', '#e39c8c']); g.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) disc(g, R() * W, R() * 460, R.r(.8, 3), `rgba(255,248,220,${R.r(.4, 1)})`);
    glow(g, 1240, 190, 330, 'rgba(255,240,200,.5)'); disc(g, 1240, 190, 66, '#fff3cf');
    disc(g, 1222, 176, 13, '#f0dcae'); disc(g, 1262, 206, 18, '#f3e0b4'); disc(g, 1250, 160, 8, '#f0dcae');
    const peak = (x, y, w, h, a, b) => {
      poly(g, [[x - w, y], [x, y - h], [x + w, y]], a);
      poly(g, [[x, y - h], [x + w, y], [x + w * .1, y], [x + w * .16, y - h * .5], [x - w * .04, y - h * .7]], b);
    };
    for (let i = 0; i < 9; i++) peak(i * 205 + R.r(-50, 50), 640, R.r(200, 290), R.r(210, 380), '#a9b5dc', '#6d7db6');
    const h1 = hill(R, 610, 26), h2 = hill(R, 700, 24), h3 = hill(R, 940, 22);
    fillHill(g, h1, vgrad(g, 560, 760, ['#b8c4e8', '#8c9dd0']));
    for (let i = 0; i < 90; i++) { const x = R() * W; pine(g, R, x, h1(x) + R.r(0, 40), R.r(50, 95), '#22396a', '#31508a', 'rgba(214,226,250,.7)'); }
    fillHill(g, h2, vgrad(g, 680, 960, ['#dfe7fb', '#a9b9e4']));

    const house = (x, y, w, h, wall, roof) => {
      const rh = w * .55;
      g.fillStyle = wall; g.fillRect(x, y - h, w, h);
      g.fillStyle = 'rgba(20,20,70,.28)'; g.fillRect(x + w * .72, y - h, w * .28, h);
      poly(g, [[x, y - h + 1], [x + w / 2, y - h - rh], [x + w, y - h + 1]], wall);
      const cx = x + w * .74, cy = y - h - rh * .62;
      g.fillStyle = '#7d3b36'; g.fillRect(cx, cy - rh * .3, w * .12, rh * .6);
      g.fillStyle = '#fff'; g.fillRect(cx - 3, cy - rh * .35, w * .12 + 6, 9);
      for (let i = 0; i < 9; i++) disc(g, cx + 8 + i * 7 + Math.sin(i) * 9, cy - rh * .4 - i * 17, 9 + i * 2.6, `rgba(226,226,245,${.42 - i * .04})`);
      g.lineJoin = 'round'; g.lineCap = 'round';
      g.strokeStyle = roof; g.lineWidth = 24; g.beginPath(); g.moveTo(x - 14, y - h + 14); g.lineTo(x + w / 2, y - h - rh); g.lineTo(x + w + 14, y - h + 14); g.stroke();
      g.strokeStyle = '#f7f9ff'; g.lineWidth = 17; g.beginPath(); g.moveTo(x - 16, y - h + 4); g.lineTo(x + w / 2, y - h - rh - 11); g.lineTo(x + w + 16, y - h + 4); g.stroke();
      const lights = ['#ff5a4d', '#ffd24a', '#58d68d', '#5bb8ff'];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12, lx = x - 8 + t * (w + 16), ly = y - h + 20 - (1 - Math.abs(t * 2 - 1)) * (rh + 2);
        disc(g, lx, ly, 5, lights[i % 4]);
      }
      const win = (wx, wy, ww, wh) => {
        glow(g, wx + ww / 2, wy + wh / 2, ww * 1.6, 'rgba(255,200,90,.45)');
        g.fillStyle = '#5b2f2a'; g.fillRect(wx - 5, wy - 5, ww + 10, wh + 10);
        g.fillStyle = vgrad(g, wy, wy + wh, ['#ffe89a', '#ffb648']); g.fillRect(wx, wy, ww, wh);
        g.fillStyle = '#5b2f2a'; g.fillRect(wx + ww / 2 - 2, wy, 4, wh); g.fillRect(wx, wy + wh / 2 - 2, ww, 4);
        g.fillStyle = '#fff'; g.fillRect(wx - 7, wy + wh + 4, ww + 14, 7);
      };
      const ww = w * .17;
      disc(g, x + w / 2, y - h - rh * .32, w * .075, '#5b2f2a'); disc(g, x + w / 2, y - h - rh * .32, w * .055, '#ffd773');
      for (let fy = y - h + 26; fy < y - 78; fy += 84) { win(x + w * .13, fy, ww, 42); win(x + w * .69, fy, ww, 42); if (fy > y - h + 30 || h > 150) win(x + w * .41, fy, ww, 42); }
      const dw = w * .2, dx = x + w / 2 - dw / 2;
      g.fillStyle = '#fff'; g.fillRect(dx - 5, y - 67, dw + 10, 67);
      g.fillStyle = R.pick(['#8f2f2b', '#25564f', '#2d4c86']); g.fillRect(dx, y - 62, dw, 62);
      g.strokeStyle = '#3f9a5b'; g.lineWidth = 6; g.beginPath(); g.arc(dx + dw / 2, y - 42, 9, 0, TAU); g.stroke(); disc(g, dx + dw / 2, y - 33, 4, '#ff5144');
      oval(g, x + w / 2, y + 3, w * .62, 13, 0, '#eef3ff');
    };
    const walls = ['#d8604f', '#e9b44c', '#5e8fb5', '#c98aa0', '#77a07a', '#e6d3b1', '#b75a3c', '#8a78b8'];
    let k = 0;
    for (const [x, y, w, h] of [[40, 770, 130, 105], [215, 752, 120, 165], [1090, 752, 126, 110], [1262, 760, 120, 170], [1430, 772, 134, 108]]) house(x, y, w, h, walls[k++], '#6a4a63');
    // church
    g.fillStyle = '#efe6da'; g.fillRect(650, 560, 250, 210); g.fillStyle = 'rgba(40,40,100,.22)'; g.fillRect(820, 560, 80, 210);
    poly(g, [[630, 566], [775, 430], [920, 566]], '#f8faff'); poly(g, [[668, 562], [775, 464], [882, 562]], '#efe6da');
    g.fillStyle = '#e4d8c8'; g.fillRect(730, 330, 90, 150); g.fillStyle = 'rgba(40,40,100,.22)'; g.fillRect(790, 330, 30, 150);
    poly(g, [[716, 336], [775, 130], [834, 336]], '#46628f'); poly(g, [[716, 336], [775, 130], [770, 336]], '#f4f7ff');
    g.strokeStyle = '#ffd773'; g.lineWidth = 6; g.beginPath(); g.moveTo(775, 134); g.lineTo(775, 90); g.moveTo(760, 106); g.lineTo(790, 106); g.stroke();
    glow(g, 775, 392, 60, 'rgba(255,205,100,.6)'); disc(g, 775, 392, 25, '#5b2f2a'); disc(g, 775, 392, 20, '#ffe08a');
    for (const x of [690, 775, 860]) {
      g.beginPath(); g.moveTo(x - 17, 690); g.lineTo(x - 17, 620); g.arc(x, 620, 17, Math.PI, 0); g.lineTo(x + 17, 690); g.closePath();
      g.fillStyle = x === 775 ? '#7a3430' : '#ffcf66'; g.fill(); g.strokeStyle = '#6b4a48'; g.lineWidth = 5; g.stroke();
      if (x !== 775) { g.beginPath(); g.moveTo(x, 604); g.lineTo(x, 690); g.moveTo(x - 17, 645); g.lineTo(x + 17, 645); g.stroke(); }
    }
    for (const [x, y, w, h] of [[-50, 930, 190, 150], [190, 900, 170, 205], [395, 868, 150, 140], [1010, 872, 156, 150], [1206, 906, 172, 215], [1420, 940, 200, 158]]) house(x, y, w, h, walls[k++ % 8], '#5b3f57');
    fillHill(g, h3, vgrad(g, 920, 1200, ['#f3f6ff', '#b4c3ec']));
    // square tree
    pine(g, R, 775, 1000, 330, '#1d5a48', '#2f7d5c', 'rgba(235,243,255,.75)');
    for (let i = 0; i < 80; i++) { const t = R(), w = 80 * (1 - t); disc(g, 775 + R.r(-w, w), 975 - t * 270, R.r(4, 8), R.pick(['#ff4e42', '#ffd34d', '#6fd3ff', '#ffffff', '#ff8ad0'])); }
    glow(g, 775, 676, 90, 'rgba(255,235,140,.85)');
    g.fillStyle = '#ffe36b'; g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 11 : 27, a = i * Math.PI / 5 - Math.PI / 2; g.lineTo(775 + r * Math.cos(a), 676 + r * Math.sin(a)); } g.fill();
    // pond with skaters
    oval(g, 1080, 1092, 330, 72, 0, '#fff'); oval(g, 1080, 1094, 312, 62, 0, vgrad(g, 1030, 1160, ['#8fb7e6', '#5a86c7']));
    g.strokeStyle = 'rgba(255,255,255,.65)'; g.lineWidth = 3;
    for (let i = 0; i < 16; i++) { g.beginPath(); g.ellipse(1080 + R.r(-190, 190), 1094 + R.r(-34, 34), R.r(20, 80), R.r(5, 16), 0, R.r(0, 3), R.r(3, 6)); g.stroke(); }
    const person = (x, y, s, coat, hat, skate) => {
      oval(g, x, y + 2, 20 * s, 5 * s, 0, 'rgba(40,50,110,.3)');
      g.strokeStyle = '#2c2a45'; g.lineWidth = 7 * s; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x - 4 * s, y - 28 * s); g.lineTo(x - (skate ? 14 : 5) * s, y - 2); g.moveTo(x + 4 * s, y - 28 * s); g.lineTo(x + 8 * s, y - 2); g.stroke();
      poly(g, [[x - 13 * s, y - 22 * s], [x - 9 * s, y - 60 * s], [x + 9 * s, y - 60 * s], [x + 13 * s, y - 22 * s]], coat);
      g.strokeStyle = coat; g.lineWidth = 7 * s; g.beginPath(); g.moveTo(x - 8 * s, y - 55 * s); g.lineTo(x - 23 * s, y - 38 * s); g.moveTo(x + 8 * s, y - 55 * s); g.lineTo(x + 24 * s, y - 44 * s); g.stroke();
      disc(g, x, y - 69 * s, 9 * s, '#f0c3a0'); g.fillStyle = hat; g.beginPath(); g.arc(x, y - 71 * s, 10 * s, Math.PI, 0); g.fill(); disc(g, x, y - 83 * s, 4 * s, '#fff');
      g.fillStyle = hat; g.fillRect(x - 9 * s, y - 61 * s, 18 * s, 5 * s);
    };
    person(960, 1100, 1, '#d63f3a', '#2d6e5b', 1); person(1050, 1078, .85, '#2f7f9e', '#f0b73c', 1); person(1170, 1108, 1.05, '#e7a63a', '#c03a50', 1); person(1262, 1086, .85, '#7a4fa0', '#e05c4a', 1);
    person(610, 1064, 1.1, '#2d5fa8', '#d63f3a'); person(655, 1068, .75, '#d85b8a', '#f4d35e');
    // snowman
    disc(g, 360, 1090, 58, '#dfe6fa'); disc(g, 352, 1084, 52, '#fff'); disc(g, 360, 1008, 42, '#dfe6fa'); disc(g, 354, 1003, 37, '#fff'); disc(g, 360, 946, 30, '#f8faff');
    g.fillStyle = '#23233d'; g.fillRect(324, 918, 72, 9); g.fillRect(338, 874, 44, 46); g.fillStyle = '#d63f3a'; g.fillRect(338, 906, 44, 10); g.fillRect(330, 966, 60, 14); g.fillRect(376, 972, 15, 48);
    disc(g, 350, 940, 4, '#23233d'); disc(g, 370, 940, 4, '#23233d'); poly(g, [[358, 948], [396, 956], [359, 957]], '#f08a35'); for (const y of [995, 1014, 1064]) disc(g, 360, y, 5, '#23233d');
    // lamps
    for (const x of [500, 920, 1440]) {
      const y = 1040; glow(g, x, y - 170, 130, 'rgba(255,214,120,.6)');
      g.fillStyle = '#262a48'; g.fillRect(x - 4, y - 150, 8, 155); g.fillRect(x - 12, y - 4, 24, 10);
      poly(g, [[x - 11, y - 150], [x - 17, y - 186], [x + 17, y - 186], [x + 11, y - 150]], '#ffe79a'); poly(g, [[x - 22, y - 184], [x, y - 208], [x + 22, y - 184]], '#fff');
    }
    for (const [x, y, h] of [[70, 1190, 330], [205, 1215, 230], [1525, 1200, 340], [1400, 1225, 210], [560, 1235, 150]]) pine(g, R, x, y, h, '#1b4a52', '#2c6a68', 'rgba(240,246,255,.9)');
    brush(c, g, R);
    for (let i = 0; i < 420; i++) disc(g, R() * W, R() * H, R.r(1.5, 5), `rgba(255,255,255,${R.r(.5, .95)})`);
  }

  // ---- 2. Mountain lake at sunrise ----
  function lake(c, g, R) {
    const S = 690;
    g.fillStyle = vgrad(g, 0, S, ['#3f6fb0', '#8fb0d6', '#f7c9a4', '#ffdf9e']); g.fillRect(0, 0, W, H);
    glow(g, 480, 470, 520, 'rgba(255,240,180,.9)'); disc(g, 480, 455, 48, '#fffbe2');
    for (let i = 0; i < 26; i++) { const x = R() * W, y = R.r(60, 330), l = R.r(70, 240); for (let j = 0; j < 14; j++) oval(g, x + R.r(-l, l), y + R.r(-10, 10), R.r(20, 70), R.r(5, 15), 0, `rgba(255,${R.i(190, 232)},${R.i(180, 210)},.35)`); }
    const range = (base, top, n, lit, dark, snow) => {
      const pts = []; for (let i = 0; i <= n; i++) pts.push([i * W / n + R.r(-30, 30), i % 2 ? base - top * R.r(.65, 1) : base - top * R.r(.2, .45)]);
      pts[0][0] = -60; pts[n][0] = W + 60;
      poly(g, [[-60, S], ...pts, [W + 60, S]], dark);
      for (let i = 1; i < n; i += 2) {
        const [x, y] = pts[i], [lx, ly] = pts[i - 1], [rx, ry] = pts[i + 1];
        poly(g, [[x, y], [lx, ly], [lx, S], [x + 30, S], [x - 22, y + (S - y) * .6], [x + 16, y + (S - y) * .3]], lit);
        for (let j = 0; j < 12; j++) { const t = R.r(.15, .9), sx = x + (lx - x) * t * R.r(.2, 1), sy = y + (S - y) * t; poly(g, [[sx, sy], [sx - R.r(20, 60), sy + R.r(50, 120)], [sx + R.r(0, 14), sy + R.r(40, 90)]], R() < .5 ? dark : snow); }
        poly(g, [[x, y - 3], [x + (lx - x) * .5, y + (ly - y) * .5], [x + (lx - x) * .34, y + (ly - y) * .62], [x + (lx - x) * .2, y + (ly - y) * .4], [x - 6, y + (S - y) * .34], [x + 14, y + (S - y) * .16], [x + (rx - x) * .22, y + (ry - y) * .5], [x + (rx - x) * .36, y + (ry - y) * .36]], snow);
      }
    };
    range(560, 420, 10, '#d99f8e', '#6f7fae', '#fff1e2');
    range(660, 330, 14, '#b9786a', '#475a8c', '#ffe3cd');
    for (let r = 0; r < 3; r++) for (let i = 0; i < 95; i++) pine(g, R, R() * W, S - 30 + r * 14, R.r(60, 135) - r * 12, ['#36566a', '#25505a', '#1a4147'][r], ['#5d7a7a', '#467468', '#336253'][r]);
    // reflection: the top flipped, squeezed and rippled
    const t = document.createElement('canvas'); t.width = W; t.height = S; t.getContext('2d').drawImage(c, 0, 0);
    for (let y = 0; y < H - S; y += 3) {
      const src = S - 4 - y * 1.25, off = Math.sin(y * .22) * (2 + y * .02) + Math.sin(y * .07) * 5;
      g.drawImage(t, 0, Math.max(0, src), W, 3, off - 10, S + y, W + 20, 4);
    }
    g.fillStyle = vgrad(g, S, H, ['rgba(40,80,120,.1)', 'rgba(20,58,100,.62)']); g.fillRect(0, S, W, H - S);
    for (let i = 0; i < 260; i++) { const y = S + 6 + Math.pow(R(), 1.4) * (H - S), w = R.r(14, 60) * (y / S); g.fillStyle = R() < .5 ? 'rgba(255,232,190,.4)' : 'rgba(30,66,110,.35)'; g.fillRect(R() * W, y, w, 3); }
    for (let i = 0; i < 90; i++) { const y = S + 6 + R() * 330; g.fillStyle = 'rgba(255,240,190,.6)'; g.fillRect(480 + R.r(-1, 1) * (24 + (y - S) * .3), y, R.r(14, 54), 4); }
    // canoe
    oval(g, 1010, 936, 190, 17, 0, 'rgba(18,40,72,.55)');
    g.beginPath(); g.moveTo(820, 872); g.quadraticCurveTo(1010, 922, 1200, 866); g.quadraticCurveTo(1174, 940, 1100, 942); g.lineTo(916, 944); g.quadraticCurveTo(842, 942, 820, 872); g.fillStyle = vgrad(g, 870, 945, ['#e4513d', '#9c2a2c']); g.fill();
    g.strokeStyle = '#f2c98c'; g.lineWidth = 7; g.beginPath(); g.moveTo(820, 872); g.quadraticCurveTo(1010, 922, 1200, 866); g.stroke();
    const pad = (x, coat, hat) => { poly(g, [[x - 22, 906], [x - 15, 846], [x + 15, 846], [x + 22, 906]], coat); disc(g, x, 830, 14, '#eebf98'); g.fillStyle = hat; g.beginPath(); g.arc(x, 827, 15, Math.PI, 0); g.fill(); g.fillRect(x - 23, 824, 46, 5); g.strokeStyle = '#d7a765'; g.lineWidth = 6; g.beginPath(); g.moveTo(x - 24, 826); g.lineTo(x + 36, 936); g.stroke(); };
    pad(940, '#f2b63d', '#4c3a30'); pad(1072, '#3f9c94', '#e8dcc0');
    // near shore
    const sh = hill(R, 1105, 22); fillHill(g, x => sh(x) - Math.pow(Math.abs(x - 860) / 860, 2.4) * 170, vgrad(g, 940, H, ['#5d8a46', '#234a37']));
    const ground = x => sh(x) - Math.pow(Math.abs(x - 860) / 860, 2.4) * 170;
    for (let i = 0; i < 2600; i++) { const x = R() * W, y = ground(x) + R() * 230, h = R.r(16, 46); g.strokeStyle = R.pick(['#3f7a42', '#76a24c', '#2c5a3b', '#a8bd5a']); g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x, y - h * .6, x + R.r(-14, 14), y - h); g.stroke(); }
    brush(c, g, R);
    for (let i = 0; i < 420; i++) {
      const x = R() * W, y = ground(x) + 6 + R() * 220, col = R.pick(['#e8514a', '#f7c93e', '#8d6fd1', '#fdf6ea', '#ef7fae', '#5f8fe0']), s = R.r(5, 11);
      for (let p = 0; p < 6; p++) oval(g, x + Math.cos(p * TAU / 6) * s * .8, y + Math.sin(p * TAU / 6) * s * .8, s * .62, s * .42, p * TAU / 6, col); disc(g, x, y, s * .4, '#6b3e1e');
    }
    for (const [x, y, h] of [[60, 1130, 620], [1540, 1120, 700], [1420, 1140, 430], [185, 1150, 380]]) pine(g, R, x, y, h, '#15393c', '#2b5f4c');
  }

  // ---- 3. Balloon morning ----
  function balloons(c, g, R) {
    g.fillStyle = vgrad(g, 0, 860, ['#2f86c9', '#7fc0e4', '#d8ecec', '#ffe6b8']); g.fillRect(0, 0, W, H);
    for (let i = 0; i < 15; i++) {
      const x = R() * W, y = R.r(60, 700), s = R.r(.5, 1.5) * (1.1 - y / 1400);
      for (let j = 0; j < 16; j++) disc(g, x + R.r(-130, 130) * s, y + R.r(-8, 34) * s, R.r(18, 50) * s, 'rgba(190,212,230,.5)');
      for (let j = 0; j < 20; j++) disc(g, x + R.r(-115, 115) * s, y + R.r(-34, 12) * s, R.r(18, 48) * s, 'rgba(255,255,255,.72)');
    }
    fillHill(g, hill(R, 800, 30), '#8fa9c4'); fillHill(g, hill(R, 838, 24), '#7d9f9c');
    // patchwork farmland in perspective
    const hz = 860; g.fillStyle = '#8fb257'; g.fillRect(0, hz, W, H - hz);
    const cols = ['#d9b84a', '#9cbf4e', '#5f9a45', '#c98f3e', '#7fae58', '#e6d27a', '#4c8443', '#b5c95e', '#a8683c', '#c9a0c9'];
    const px = (u, v) => 800 + u * (90 + v * v * 560), py = v => hz + v * v * (H - hz);
    for (let r = 0; r < 7; r++) for (let q = -10; q < 10; q++) {
      const a = r / 7, b = (r + 1) / 7, col = R.pick(cols), u0 = q * .9 + (r % 2) * .3, u1 = u0 + .9;
      poly(g, [[px(u0, a), py(a)], [px(u1, a), py(a)], [px(u1, b), py(b)], [px(u0, b), py(b)]], col);
      if (R() < .75) { g.strokeStyle = R() < .5 ? 'rgba(60,60,10,.25)' : 'rgba(255,250,200,.35)'; for (let l = 1; l < 8; l++) { const u = u0 + .9 * l / 8; g.lineWidth = 1 + b * 5; g.beginPath(); g.moveTo(px(u, a), py(a)); g.lineTo(px(u, b), py(b)); g.stroke(); } }
      g.strokeStyle = '#4b7a3d'; g.lineWidth = 2 + b * 6; g.beginPath(); g.moveTo(px(u0, b), py(b)); g.lineTo(px(u1, b), py(b)); g.stroke();
    }
    g.strokeStyle = '#a9d5ea'; for (let i = 0; i < 40; i++) { const v = i / 40, w = v + .025; g.lineWidth = 5 + v * v * 60; g.lineCap = 'round'; g.beginPath(); g.moveTo(px(Math.sin(v * 7) * .8 - .5, v), py(v)); g.lineTo(px(Math.sin(w * 7) * .8 - .5, w), py(w)); g.stroke(); }
    for (let i = 0; i < 190; i++) { const v = Math.sqrt(R()), x = R() * W, y = py(v), s = 5 + v * 24; oval(g, x + s * .4, y + s * .5, s * 1.2, s * .35, 0, 'rgba(30,50,20,.35)'); disc(g, x, y - s * .4, s, '#33643a'); disc(g, x - s * .25, y - s * .7, s * .62, '#5b9147'); }
    for (const [x, v] of [[1120, .62], [330, .5], [1440, .8]]) { const y = py(v), s = v * 60; g.fillStyle = '#b63a31'; g.fillRect(x, y - s, s * 1.5, s); poly(g, [[x - 6, y - s], [x + s * .75, y - s * 1.7], [x + s * 1.5 + 6, y - s]], '#eee6da'); g.fillStyle = '#fff'; g.fillRect(x + s * .5, y - s * .6, s * .5, s * .6); }
    const balloon = (x, y, r, pal, band) => {
      const N = 12, bot = y + r * 1.38;
      const half = t => t < .5 ? Math.sin(Math.acos(1 - t * 2)) : Math.pow(Math.cos((t - .5) * Math.PI * .86), .85); // half-width at height t
      const yy = t => y - r + t * (r * 2.38);
      for (let i = 0; i < N; i++) {
        const a0 = Math.sin((i / N - .5) * Math.PI), a1 = Math.sin(((i + 1) / N - .5) * Math.PI), P = [];
        for (let k = 0; k <= 24; k++) P.push([x + a0 * r * half(k / 24), yy(k / 24)]);
        for (let k = 24; k >= 0; k--) P.push([x + a1 * r * half(k / 24) + .6, yy(k / 24)]);
        poly(g, P, pal[i % pal.length]);
      }
      if (band) for (const [t0, t1, col] of band) {
        const P = []; for (let k = 0; k <= 20; k++) { const a = Math.sin((k / 20 - .5) * Math.PI); P.push([x + a * r * half(t0), yy(t0) + Math.cos(a * 1.5) * r * .1]); }
        for (let k = 20; k >= 0; k--) { const a = Math.sin((k / 20 - .5) * Math.PI); P.push([x + a * r * half(t1), yy(t1) + Math.cos(a * 1.5) * r * .1]); } poly(g, P, col);
      }
      g.save(); g.beginPath(); for (let k = 0; k <= 24; k++) g.lineTo(x - r * half(k / 24), yy(k / 24)); for (let k = 24; k >= 0; k--) g.lineTo(x + r * half(k / 24), yy(k / 24)); g.clip();
      let q = g.createRadialGradient(x - r * .4, y - r * .4, r * .1, x, y, r * 1.6); q.addColorStop(0, 'rgba(255,255,230,.5)'); q.addColorStop(.35, 'rgba(255,255,255,0)'); q.addColorStop(1, 'rgba(40,10,60,.6)'); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2.5); g.restore();
      const bw = r * .2, bh = r * .19, by = bot + r * .22;
      g.strokeStyle = '#5a4434'; g.lineWidth = Math.max(2, r * .015); g.beginPath(); for (const s of [-1, -.35, .35, 1]) { g.moveTo(x + s * r * .2, bot - 3); g.lineTo(x + s * bw, by); } g.stroke();
      poly(g, [[x - r * .06, bot + r * .15], [x, bot], [x + r * .06, bot + r * .15]], '#ffb52e');
      for (const s of [-.5, .1, .6]) { disc(g, x + s * bw, by - r * .06, r * .045, '#e8b48e'); }
      g.fillStyle = '#9a6335'; g.fillRect(x - bw, by, bw * 2, bh); g.fillStyle = '#c98f52'; for (let i = 0; i < 4; i++) g.fillRect(x - bw, by + i * bh / 4, bw * 2, bh / 9); g.fillStyle = '#6b4022'; g.fillRect(x - bw - 2, by - 3, bw * 2 + 4, Math.max(4, bh * .2));
    };
    for (const [x, y, r, p, b] of [
      [870, 640, 34, ['#e95f4e', '#fff1cf']], [700, 560, 44, ['#4f7ec6', '#f6d34f', '#fff']], [1040, 520, 52, ['#4aa17c', '#fbe8b4']], [110, 640, 56, ['#8056a6', '#f3a93c']], [1500, 610, 62, ['#de4b54', '#f9c846', '#3e8dbf', '#5db075']],
      [560, 300, 92, ['#f08c2e', '#ffd25c'], [[.42, .52, '#c0392f'], [.56, .6, '#c0392f']]], [1370, 270, 130, ['#1f6fb2', '#1f6fb2', '#f4f1e4'], [[.4, .5, '#f0b429']]], [250, 330, 180, ['#d7352f', '#f6e7c8', '#f3a52b', '#f6e7c8']], [960, 270, 190, ['#e4458a', '#fbb83f', '#2ba59b', '#7c4fa8', '#f4663b', '#3f86d1'], [[.44, .5, '#fff6df']]]]) balloon(x, y, r, p, b);
    brush(c, g, R, .7);
  }

  // ---- 4. Coral reef ----
  function reef(c, g, R) {
    g.fillStyle = vgrad(g, 0, H, ['#7fe0e6', '#25a5c9', '#0f6aa5', '#0b3d78']); g.fillRect(0, 0, W, H);
    for (let i = 0; i < 16; i++) { const x = R.r(-100, W), w = R.r(20, 90); poly(g, [[x, -10], [x + w, -10], [x + w * 3 - 260, 950], [x - 330, 950]], 'rgba(230,255,250,.07)'); }
    fillHill(g, hill(R, 850, 60), '#1a5f97'); fillHill(g, hill(R, 940, 50), '#1f4f86');
    const sand = hill(R, 1080, 18); fillHill(g, sand, vgrad(g, 1040, H, ['#f0d9a2', '#c99f6b']));
    for (let i = 0; i < 500; i++) { const x = R() * W; oval(g, x, sand(x) + R() * 130, R.r(3, 12), R.r(2, 5), 0, R.pick(['#fff0c9', '#b98b5c', '#e2bd84'])); }
    const branch = (x, y, a, l, w, col, tip, d) => {
      const nx = x + Math.cos(a) * l, ny = y + Math.sin(a) * l; g.strokeStyle = col; g.lineCap = 'round'; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
      if (d) for (let i = 0, n = R.i(2, 3); i < n; i++) branch(nx, ny, a + R.r(-.62, .62), l * R.r(.68, .92), w * .74, col, tip, d - 1); else disc(g, nx, ny, w * .75, tip);
    };
    const fan = (x, y, r, col, line) => { g.fillStyle = col; g.beginPath(); g.moveTo(x, y); for (let i = 0; i <= 30; i++) { const a = Math.PI * (1.08 + i / 30 * .84), q = r * (1 + Math.sin(i * 1.7) * .05); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); g.strokeStyle = line; g.lineWidth = 3; for (let i = 0; i <= 18; i++) { const a = Math.PI * (1.1 + i / 18 * .8); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * r * .5 + 8, y + Math.sin(a) * r * .5, x + Math.cos(a) * r * .97, y + Math.sin(a) * r * .97); g.stroke(); } for (let k = 1; k < 7; k++) { g.beginPath(); g.arc(x, y, r * k / 7, Math.PI * 1.08, Math.PI * 1.92); g.stroke(); } };
    const brain = (x, y, r, a, b) => { g.save(); g.beginPath(); g.ellipse(x, y, r, r * .8, 0, Math.PI, 0); g.closePath(); g.fillStyle = a; g.fill(); g.clip(); g.strokeStyle = b; g.lineWidth = r * .07; for (let i = 0; i < 26; i++) { let px = x + R.r(-r, r), py = y - R() * r * .8, d = R() * TAU; g.beginPath(); g.moveTo(px, py); for (let k = 0; k < 9; k++) { d += R.r(-1.1, 1.1); px += Math.cos(d) * r * .15; py += Math.sin(d) * r * .15; g.lineTo(px, py); } g.stroke(); } g.restore(); };
    const tubes = (x, y, s, col, dk) => { for (let i = 0; i < 7; i++) { const h = R.r(80, 210) * s, w = R.r(20, 32) * s, tx = x + (i - 3) * 30 * s; g.fillStyle = col; g.fillRect(tx - w / 2, y - h, w, h); g.fillStyle = 'rgba(30,0,60,.22)'; g.fillRect(tx + w * .15, y - h, w * .35, h); oval(g, tx, y - h, w * .62, w * .3, 0, col); oval(g, tx, y - h, w * .42, w * .18, 0, dk); } };
    const anem = (x, y, s, col, tip) => { for (let i = 0; i < 46; i++) { const a = Math.PI * R.r(1.08, 1.92), l = R.r(60, 105) * s; const ex = x + Math.cos(a) * l * 1.2, ey = y + Math.sin(a) * l; g.strokeStyle = col; g.lineWidth = 9 * s; g.lineCap = 'round'; g.beginPath(); g.moveTo(x + Math.cos(a) * 40 * s, y); g.quadraticCurveTo(x + Math.cos(a) * l, y - l * .5, ex, ey); g.stroke(); disc(g, ex, ey, 7 * s, tip); } };
    for (let i = 0; i < 9; i++) branch(i * 190 + R.r(-30, 60), 985, -Math.PI / 2, R.r(50, 70), 20, '#3d6fa8', '#6fa0cf', 4);
    for (let i = 0; i < 30; i++) { const x = R() < .5 ? R.r(0, 330) : R.r(1260, W); let y = sand(x) + 20; g.strokeStyle = R.pick(['#3f9a62', '#74b84f', '#2a7a5c']); g.lineWidth = R.r(9, 17); g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 9; k++) g.lineTo(x + Math.sin(k * .9 + i) * 19, y -= R.r(28, 56)); g.stroke(); }
    fan(250, 1090, 300, '#b23a8e', '#e889c6'); fan(1330, 1080, 270, '#e2632f', '#ffb27a');
    branch(560, 1110, -Math.PI / 2, 78, 30, '#f0506a', '#ffd3d3', 5); branch(1060, 1110, -Math.PI / 2 + .1, 76, 28, '#f7a33a', '#fff0b8', 5); branch(60, 1120, -1.3, 70, 26, '#8a5fd0', '#dcc6ff', 5); branch(1530, 1120, -1.8, 76, 27, '#ef6fa6', '#ffe0ee', 5);
    tubes(800, 1120, 1.05, '#8d54c4', '#3b1d66'); tubes(1210, 1130, .8, '#f2c53d', '#8a5a12');
    brain(400, 1130, 118, '#5fbf8f', '#2f8468'); brain(960, 1150, 92, '#e9d25c', '#ab8322'); brain(1440, 1150, 104, '#e88a5a', '#a94a35'); brain(170, 1170, 80, '#f2a1b4', '#bd5674');
    anem(670, 1140, 1.1, '#e98fb8', '#fff2c9'); anem(1130, 1165, .9, '#7fd6c6', '#f4fff0');
    // turtle
    g.save(); g.translate(1120, 330); g.rotate(-.16);
    for (const [x, y, a, b, r] of [[-105, -62, 38, 88, .9], [92, -84, 40, 128, -.9], [96, 78, 36, 108, .75], [-120, 58, 32, 62, -.8]]) oval(g, x, y, a, b, r + Math.PI / 2, '#5a8f58');
    oval(g, 196, -4, 52, 36, 0, '#7bab68'); disc(g, 216, -14, 7, '#14262b'); disc(g, 218, -16, 2.5, '#fff');
    oval(g, 0, 0, 158, 108, 0, '#6b4a2b'); g.beginPath(); g.ellipse(0, 0, 148, 98, 0, 0, TAU); g.clip(); g.fillStyle = '#c08a45'; g.fillRect(-160, -110, 320, 220);
    for (let r = -2; r <= 2; r++) for (let q = -3; q <= 3; q++) { const hx = q * 62 + (r & 1) * 31, hy = r * 54; g.beginPath(); for (let k = 0; k < 6; k++) g.lineTo(hx + 31 * Math.cos(k * TAU / 6 + TAU / 12), hy + 31 * Math.sin(k * TAU / 6 + TAU / 12)); g.closePath(); g.fillStyle = (q + r) & 1 ? '#8a5a2c' : '#a06c33'; g.fill(); }
    g.restore();
    const fish = (x, y, s, dir, body, stripe, fin, tall = .55) => {
      g.save(); g.translate(x, y); g.scale(dir * s, s); poly(g, [[-44, 0], [-88, -36], [-74, 0], [-88, 36]], fin); poly(g, [[-26, -18], [6, -60 * tall * 1.7], [34, -18]], fin); poly(g, [[-20, 16], [-4, 56 * tall * 1.6], [22, 16]], fin);
      g.beginPath(); g.ellipse(0, 0, 58, 58 * tall, 0, 0, TAU); g.fillStyle = body; g.fill(); g.save(); g.clip(); g.fillStyle = stripe; g.fillRect(14, -60, 13, 120); g.fillRect(-22, -60, 13, 120); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(-60, -60, 120, 46); g.restore();
      poly(g, [[2, 4], [-18, 20], [-12, 0]], fin); disc(g, 38, -7, 8, '#fff'); disc(g, 40, -7, 4.5, '#10182a'); g.restore();
    };
    for (let i = 0; i < 70; i++) { const t = R(); fish(200 + t * 620 + R.r(-60, 60), 210 + Math.sin(t * 5) * 90 + R.r(-70, 70), R.r(.22, .4), 1, '#ffd84a', '#f39a26', '#f0792b', .42); }
    brush(c, g, R);
    for (const f of [[300, 540, 1.5, 1, '#ff7a2f', '#fff', '#e0501d'], [500, 660, 1.05, 1, '#ff7a2f', '#fff', '#e0501d'], [720, 520, 1.35, -1, '#2f62d9', '#ffd93d', '#ffd93d', .62], [900, 700, 1.1, 1, '#fff6d6', '#222a4a', '#ffd23f', .85], [1360, 620, 1.6, -1, '#f4c430', '#30407a', '#e98a1f', .8], [1180, 760, .95, -1, '#e94a7d', '#ffd1dc', '#a72a60'], [620, 830, .9, 1, '#35c4a5', '#0e6d78', '#f3e36b'], [1500, 430, 1, -1, '#9c5bd2', '#f7c6ff', '#ff9f45'], [160, 760, .95, 1, '#fff6d6', '#222a4a', '#ffd23f', .85], [1000, 880, .8, 1, '#ff7a2f', '#fff', '#e0501d'], [110, 330, 1.1, 1, '#2f62d9', '#ffd93d', '#ffd93d', .62], [810, 90, .9, -1, '#e94a7d', '#ffd1dc', '#a72a60']]) fish(...f);
    for (let i = 0; i < 90; i++) { const x = R.pick([420, 860, 1290, 1420]) + R.r(-50, 50), y = R() * 900, r = R.r(4, 17); disc(g, x, y, r, 'rgba(220,250,255,.28)'); g.strokeStyle = 'rgba(240,255,255,.8)'; g.lineWidth = 2; g.stroke(); disc(g, x - r * .35, y - r * .35, r * .22, '#fff'); }
  }

  // ---- 5. Harbor houses ----
  function harbor(c, g, R) {
    const S = 800;
    g.fillStyle = vgrad(g, 0, S, ['#5fa8d8', '#a9d3e8', '#fbe7c8']); g.fillRect(0, 0, W, H);
    for (let i = 0; i < 12; i++) { const x = R() * W, y = R.r(40, 280); for (let j = 0; j < 22; j++) disc(g, x + R.r(-120, 120), y + R.r(-26, 22), R.r(16, 44), 'rgba(255,255,255,.55)'); }
    const cols = ['#d94f3d', '#f0b23e', '#3f7fa6', '#e98b6d', '#5c9a72', '#f3dfb6', '#b8486a', '#7a6bb0', '#ea7a2f', '#79b8c4'];
    let x = -20, i = 0;
    while (x < W) {
      const w = R.r(118, 172), h = R.r(330, 500), col = cols[i % cols.length], y = S - 26, top = y - h, st = i % 3, cx = x + w / 2;
      g.fillStyle = col; g.fillRect(x, top, w, h);
      if (st === 0) { g.beginPath(); g.moveTo(x, top + 1); for (let k = 0; k < 4; k++) { g.lineTo(x + w * k * .11, top - 32 * (k + 1)); g.lineTo(x + w * (k + 1) * .11, top - 32 * (k + 1)); } for (let k = 3; k >= 0; k--) { g.lineTo(x + w * (1 - (k + 1) * .11), top - 32 * (k + 1)); g.lineTo(x + w * (1 - k * .11), top - 32 * (k + 1)); } g.lineTo(x + w, top + 1); g.fill(); g.strokeStyle = '#fbf4e6'; g.lineWidth = 7; g.stroke(); }
      else if (st === 1) { poly(g, [[x - 8, top + 2], [cx, top - 128], [x + w + 8, top + 2]], '#a8432f'); g.strokeStyle = 'rgba(70,15,15,.35)'; g.lineWidth = 4; for (let k = 1; k < 9; k++) { const q = k / 9; g.beginPath(); g.moveTo(cx - (w / 2 + 6) * q, top - 128 + 128 * q); g.lineTo(cx + (w / 2 + 6) * q, top - 128 + 128 * q); g.stroke(); } }
      else { g.beginPath(); g.moveTo(x, top + 1); g.bezierCurveTo(x + 6, top - 66, x + w * .3, top - 34, x + w * .3, top - 98); g.quadraticCurveTo(cx, top - 148, x + w * .7, top - 98); g.bezierCurveTo(x + w * .7, top - 34, x + w - 6, top - 66, x + w, top + 1); g.fill(); g.strokeStyle = '#fbf4e6'; g.lineWidth = 8; g.stroke(); }
      disc(g, cx, top - 52, 17, '#fbf4e6'); disc(g, cx, top - 52, 12, '#2f4a63');
      g.fillStyle = 'rgba(40,20,70,.13)'; g.fillRect(x + w * .8, top, w * .2, h); g.fillStyle = '#fbf4e6'; g.fillRect(x, top - 3, w, 9);
      const nx = w > 146 ? 4 : 3, ww = w / nx * .5; let fy = top + 28;
      for (; fy < y - 140; fy += 88) for (let k = 0; k < nx; k++) {
        const wx = x + w * (k + .5) / nx - ww / 2; g.fillStyle = '#fbf4e6'; g.fillRect(wx - 5, fy - 5, ww + 10, 66); g.fillStyle = vgrad(g, fy, fy + 56, R() < .22 ? ['#ffe9a3', '#ffc561'] : ['#2c4660', '#7fa6bd']); g.fillRect(wx, fy, ww, 56); g.fillStyle = '#fbf4e6'; g.fillRect(wx + ww / 2 - 2, fy, 4, 56); g.fillRect(wx, fy + 22, ww, 4);
        if (R() < .4) { g.fillStyle = '#7b4a2d'; g.fillRect(wx - 6, fy + 58, ww + 12, 11); for (let f = 0; f < 7; f++) disc(g, wx + R() * ww, fy + 55 + R.r(-4, 4), 6, R.pick(['#ff5a6a', '#ffd24a', '#fff', '#57a35c', '#d56fd0'])); }
      }
      // shop front
      g.fillStyle = '#3a3346'; g.fillRect(x + 12, y - 92, w - 24, 92); g.fillStyle = '#ffd98a'; g.fillRect(x + 20, y - 72, w * .42, 56); g.fillStyle = R.pick(['#8f2f3a', '#2c6b62', '#e9e0cf']); g.fillRect(x + w * .62, y - 76, w * .22, 76);
      const aw = R.pick(['#d6403a', '#2f7d6d', '#2f63a5', '#e59b2b']); for (let k = 0; k < 8; k++) { const a = x + 4 + k * (w - 8) / 8; poly(g, [[a, y - 108], [a + (w - 8) / 8, y - 108], [a + (w - 8) / 8 + 1, y - 78], [a - 1, y - 78]], k % 2 ? '#fff8ea' : aw); disc(g, a + (w - 8) / 16, y - 78, (w - 8) / 16, k % 2 ? '#fff8ea' : aw); }
      x += w; i++;
    }
    g.fillStyle = '#b7a592'; g.fillRect(0, S - 27, W, 40); g.fillStyle = '#857466'; g.fillRect(0, S + 6, W, 26); for (let k = 0; k < 60; k++) { g.fillStyle = 'rgba(60,45,45,.3)'; g.fillRect(k * 27 + 3, S + 8 + (k % 2) * 11, 22, 3); }
    for (let k = 0; k < 34; k++) { const px = R() * W, s = R.r(.7, .95), b = R.pick(['#d6403a', '#2f63a5', '#f0b23e', '#2f7d6d', '#fff', '#6d4b8c']); g.fillStyle = '#2b2a40'; g.fillRect(px - 6 * s, S - 24, 12 * s, 24); g.fillStyle = b; g.fillRect(px - 9 * s, S - 52, 18 * s, 32); disc(g, px, S - 60, 8, '#e8b893'); }
    const t = document.createElement('canvas'); t.width = W; t.height = S + 32; t.getContext('2d').drawImage(c, 0, 0); const B = S + 32;
    for (let y = 0; y < H - B; y += 3) { const o = Math.sin(y * .3) * (3 + y * .03) + Math.sin(y * .11) * 6; g.drawImage(t, 0, B - 4 - y * 1.7, W, 5, o - 14, B + y, W + 28, 4); }
    g.fillStyle = vgrad(g, B, H, ['rgba(20,70,110,.22)', 'rgba(14,52,92,.6)']); g.fillRect(0, B, W, H - B);
    for (let k = 0; k < 380; k++) { const y = B + R() * (H - B); g.fillStyle = R() < .5 ? 'rgba(235,248,255,.4)' : 'rgba(15,50,90,.4)'; g.fillRect(R() * W, y, R.r(16, 80), 4); }
    const boat = (x, y, s, hull, trim, sail) => {
      oval(g, x, y + 48 * s, 170 * s, 14 * s, 0, 'rgba(8,34,66,.5)'); g.strokeStyle = '#6b4a30'; g.lineCap = 'round'; g.lineWidth = 9 * s; g.beginPath(); g.moveTo(x - 10 * s, y); g.lineTo(x - 10 * s, y - 330 * s); g.moveTo(x - 10 * s, y - 40 * s); g.lineTo(x + 130 * s, y - 50 * s); g.stroke();
      if (sail) { g.beginPath(); g.moveTo(x - 2 * s, y - 320 * s); g.quadraticCurveTo(x + 105 * s, y - 180 * s, x + 128 * s, y - 60 * s); g.lineTo(x - 2 * s, y - 50 * s); g.fillStyle = sail; g.fill(); g.strokeStyle = 'rgba(80,50,30,.35)'; g.lineWidth = 4 * s; for (let k = 1; k < 5; k++) { g.beginPath(); g.moveTo(x - 2 * s, y - (50 + k * 54) * s); g.lineTo(x + (128 - k * 25) * s, y - (56 + k * 54) * s); g.stroke(); } poly(g, [[x - 20 * s, y - 300 * s], [x - 130 * s, y - 18 * s], [x - 20 * s, y - 46 * s]], '#fffaf0'); }
      else { g.fillStyle = '#fff8ea'; g.fillRect(x - 70 * s, y - 70 * s, 100 * s, 72 * s); g.fillStyle = '#35597a'; for (let k = 0; k < 3; k++) g.fillRect(x + (-60 + k * 30) * s, y - 56 * s, 21 * s, 26 * s); g.fillStyle = trim; g.fillRect(x - 78 * s, y - 80 * s, 116 * s, 13 * s); }
      g.beginPath(); g.moveTo(x - 165 * s, y - 12 * s); g.quadraticCurveTo(x, y + 14 * s, x + 170 * s, y - 24 * s); g.quadraticCurveTo(x + 135 * s, y + 52 * s, x + 95 * s, y + 52 * s); g.lineTo(x - 115 * s, y + 52 * s); g.quadraticCurveTo(x - 155 * s, y + 40 * s, x - 165 * s, y - 12 * s); g.fillStyle = hull; g.fill();
      g.strokeStyle = trim; g.lineWidth = 11 * s; g.beginPath(); g.moveTo(x - 165 * s, y - 10 * s); g.quadraticCurveTo(x, y + 16 * s, x + 170 * s, y - 22 * s); g.stroke();
      for (let k = -1; k < 2; k++) { disc(g, x + k * 70 * s, y + 24 * s, 11 * s, '#fff8ea'); disc(g, x + k * 70 * s, y + 24 * s, 5 * s, hull); }
    };
    boat(260, 925, .95, '#2b5f8c', '#fff3d6', '#d9573f'); boat(660, 900, .72, '#b23a34', '#ffe2a3'); boat(1330, 930, 1.05, '#2e7a62', '#ffd77a', '#f3c14b'); boat(960, 1050, 1.1, '#e0a030', '#7d2f2a'); boat(430, 1120, .8, '#7a3f78', '#ffe7c4');
    brush(c, g, R, .55);
    for (const [gx, gy, s] of [[420, 170, 1], [510, 215, .7], [1080, 120, 1.1], [1180, 190, .7], [760, 90, .8]]) { g.strokeStyle = '#fff'; g.lineWidth = 9 * s; g.lineCap = 'round'; g.beginPath(); g.moveTo(gx - 46 * s, gy - 12 * s); g.quadraticCurveTo(gx - 20 * s, gy - 32 * s, gx, gy); g.quadraticCurveTo(gx + 20 * s, gy - 32 * s, gx + 46 * s, gy - 12 * s); g.stroke(); }
  }

  // ---- 6. Button tin ----
  function buttons(c, g, R) {
    g.fillStyle = '#4a2438'; g.fillRect(0, 0, W, H);
    const pal = [['#e5484d', '#a4242f'], ['#f7b32b', '#b87610'], ['#2d9c8f', '#13615a'], ['#3b73c8', '#1d4286'], ['#f4ead5', '#bfae8b'], ['#7d4fa3', '#4b2a6b'], ['#ee7fa8', '#b04570'], ['#6fb14a', '#3d7424'], ['#2f3148', '#15162a'], ['#f27b35', '#ae4611'], ['#8fd0e0', '#4c93a8'], ['#9c6238', '#5f3618'], ['#d9d4e8', '#9790b3']];
    const pts = []; for (let tries = 0; pts.length < 620 && tries < 9000; tries++) { const r = R() < .12 ? R.r(70, 98) : R() < .5 ? R.r(40, 60) : R.r(24, 38), x = R() * W, y = R() * H; if (pts.every(p => Math.hypot(p[0] - x, p[1] - y) > (p[2] + r) * .72)) pts.push([x, y, r]); }
    for (let i = 0; i < 260; i++) pts.unshift([R() * W, R() * H, R.r(34, 60)]);
    for (const [x, y, r] of pts) {
      const [a, b] = R.pick(pal), kind = R.i(0, 5);
      g.save(); g.shadowColor = 'rgba(20,5,20,.6)'; g.shadowBlur = 14; g.shadowOffsetX = 6; g.shadowOffsetY = 8;
      if (kind === 5) { g.beginPath(); for (let k = 0; k <= 60; k++) { const q = k / 60 * TAU, s = r * (.93 + .07 * Math.cos(q * 10)); g.lineTo(x + Math.cos(q) * s, y + Math.sin(q) * s); } g.fillStyle = b; g.fill(); } else disc(g, x, y, r, b);
      g.restore();
      let q = g.createLinearGradient(x - r, y - r, x + r, y + r); q.addColorStop(0, '#fff'); q.addColorStop(.25, a); q.addColorStop(1, b); disc(g, x, y, r * .95, q);
      q = g.createLinearGradient(x - r, y - r, x + r, y + r); q.addColorStop(0, b); q.addColorStop(.7, a); q.addColorStop(1, '#fff'); disc(g, x, y, r * .76, q); disc(g, x, y, r * .71, a);
      const [m] = R.pick(pal), rot = R() * TAU;
      if (kind === 1) for (let k = 0; k < 12; k++) disc(g, x + Math.cos(k * TAU / 12 + rot) * r * .57, y + Math.sin(k * TAU / 12 + rot) * r * .57, r * .07, m);
      if (kind === 2) { g.strokeStyle = m; g.lineWidth = r * .09; g.beginPath(); g.arc(x, y, r * .55, 0, TAU); g.stroke(); }
      if (kind === 3) for (let k = 0; k < 8; k++) oval(g, x + Math.cos(k * TAU / 8 + rot) * r * .47, y + Math.sin(k * TAU / 8 + rot) * r * .47, r * .17, r * .08, k * TAU / 8 + rot, m);
      if (kind === 4) { g.save(); g.beginPath(); g.arc(x, y, r * .7, 0, TAU); g.clip(); g.strokeStyle = m; g.lineWidth = r * .08; for (let k = -4; k < 5; k++) { g.beginPath(); g.moveTo(x + k * r * .24 - r, y - r); g.lineTo(x + k * r * .24 + r, y + r); g.stroke(); } g.restore(); disc(g, x, y, r * .36, a); }
      const n = R() < .55 ? 4 : 2, H4 = []; for (let k = 0; k < n; k++) H4.push([x + Math.cos(rot + k * TAU / n) * r * .2, y + Math.sin(rot + k * TAU / n) * r * .2]);
      H4.forEach(p => { disc(g, p[0] + 1.5, p[1] + 1.5, r * .095, 'rgba(255,255,255,.5)'); disc(g, p[0], p[1], r * .09, '#2a1424'); });
      if (R() < .5) { g.strokeStyle = m; g.lineWidth = r * .07; g.lineCap = 'round'; for (let k = 0; k < n / 2; k++) { g.beginPath(); g.moveTo(...H4[k]); g.lineTo(...H4[k + n / 2]); g.stroke(); } }
      g.strokeStyle = 'rgba(255,255,255,.65)'; g.lineWidth = r * .06; g.lineCap = 'round'; g.beginPath(); g.arc(x, y, r * .85, Math.PI * 1.08, Math.PI * 1.42); g.stroke();
    }
  }

  const list = [
    { id: 'village', name: 'Christmas Eve', note: 'Good first puzzle', seed: 24, draw: village },
    { id: 'lake', name: 'Sunrise paddle', note: 'Tricky water', seed: 7, draw: lake },
    { id: 'balloons', name: 'Balloon morning', note: 'Easy balloons, slow sky', seed: 11, draw: balloons },
    { id: 'reef', name: 'Busy reef', note: 'Lots to spot', seed: 5, draw: reef },
    { id: 'harbor', name: 'Harbor street', note: 'Many small windows', seed: 31, draw: harbor },
    { id: 'buttons', name: 'The button tin', note: 'The hard one', seed: 3, draw: buttons }
  ];
  const make = id => {
    const p = list.find(q => q.id === id), c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true }); p.draw(c, g, rng(p.seed)); return c;
  };
  return { list, make, rng };
})();
