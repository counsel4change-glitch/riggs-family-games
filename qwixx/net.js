// Qwixx online play (same pattern as Family Settlers' net.js).
// Room state lives in public.qwixx_rooms; every change is saved only if nobody
// else saved first (version check), and Supabase Realtime pushes changes to everyone.
(function () {
  const SB_URL = 'https://fiqclqkxohiilmjltvhh.supabase.co';
  const SB_KEY = 'sb_publishable_dsn-apniqi9TkawiqSJH3w_fls7b7gm'; // public client key (safe to ship)
  const TABLE = 'qwixx_rooms';
  const MAX_PLAYERS = 8;
  const COLORS = ['#d7263d', '#2e86de', '#f4a300', '#2fa84f', '#8e44ad', '#e67e22', '#16a5a5', '#e84393'];
  const sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

  let room = null, version = 0, code = null, myId = null, channel = null, online = {};
  let queue = Promise.resolve();
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const cleanName = (n) => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Player';
  const emit = (m) => { try { handleMsg(m); } catch (e) { console.error(e); } };
  const err = (text) => emit({ type: 'error', text });
  const netErr = (e) => err('Connection problem, try again. ' + ((e && e.message) || ''));

  function connectedMap() {
    const o = {};
    for (const p of room.players) o[p.id] = p.id === myId || !!online[p.id];
    return o;
  }
  function push() {
    if (!room || !myId) return;
    const connected = connectedMap();
    emit({
      type: 'state',
      code: room.code,
      you: myId,
      host: room.hostId,
      started: room.started,
      lobby: room.players.map((p) => ({ id: p.id, name: p.name, color: p.color, connected: connected[p.id] })),
      chat: (room.chat || []).slice(-60),
      game: room.started && room.game ? room.game : null,
      lastGame: room.lastGame || null,
    });
  }
  function accept(state, ver) {
    if (ver < version) return false;
    room = state; version = ver;
    push();
    return true;
  }
  async function fetchRoom(c) {
    const { data, error } = await sb.from(TABLE).select('state,version').eq('code', c).maybeSingle();
    if (error) throw error;
    return data;
  }
  async function refresh(cheap) {
    if (!code) return;
    try {
      if (cheap) { // just compare the version number first
        const { data } = await sb.from(TABLE).select('version').eq('code', code).maybeSingle();
        if (!data || data.version <= version) return;
      }
      const r = await fetchRoom(code);
      if (r && r.version > version) accept(r.state, r.version);
    } catch (e) {}
  }

  // Run fn on a copy of the latest room and save it only if no one else saved first.
  // fn returns an error string to reject, false for "nothing to do", otherwise it changed the state.
  function mutate(fn) {
    queue = queue.then(async () => {
      if (!code) return err('Not in a room.');
      let cur = room ? { state: clone(room), version } : null;
      let fromLocal = !!cur;
      for (let i = 0; i < 12; i++) {
        try {
          if (!cur) {
            cur = await fetchRoom(code);
            if (!cur) return err('Room not found. Check the code.');
          }
          const st = clone(cur.state);
          let e;
          try { e = fn(st); } catch (x) { console.error(x); e = 'Something went wrong.'; }
          if (e === false) return;
          if (e && fromLocal) { cur = null; fromLocal = false; continue; } // double-check against the saved game
          if (e) { accept(cur.state, cur.version); return err(e); }
          st.lastActive = Date.now();
          const { data, error } = await sb.from(TABLE).update({ state: st, version: cur.version + 1 })
            .eq('code', code).eq('version', cur.version).select('version');
          if (error) throw error;
          if (data && data.length) { accept(st, cur.version + 1); return; }
          cur = null; fromLocal = false; // someone else moved first: reload and try again
          await sleep(40 + Math.random() * 160);
        } catch (x) {
          return netErr(x);
        }
      }
      err('The game is busy, please try again.');
    }).catch((x) => netErr(x));
    return queue;
  }

  function subscribe(c) {
    if (channel) { sb.removeChannel(channel); channel = null; }
    online = {};
    channel = sb.channel('qwixx-' + c, { config: { presence: { key: myId } } });
    channel
      .on('postgres_changes', { event: '*', schema: 'public', table: TABLE, filter: 'code=eq.' + c }, (p) => {
        if (p.eventType === 'DELETE') return;
        const n = p.new || {};
        if (n.version > version) {
          if (n.state) accept(n.state, n.version); else refresh();
        }
      })
      .on('presence', { event: 'sync' }, () => {
        online = {};
        for (const k of Object.keys(channel.presenceState())) online[k] = true;
        push();
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          try { await channel.track({ pid: myId, at: Date.now() }); } catch (e) {}
          refresh();
        }
      });
  }
  function enter(c, pid) {
    const changed = code !== c || myId !== pid;
    code = c; myId = pid;
    emit({ type: 'joined', pid, code: c });
    if (changed || !channel) subscribe(c);
    push();
  }

  function newCode() {
    const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    return Array.from({ length: 4 }, () => L[Math.floor(Math.random() * L.length)]).join('');
  }
  async function create(m) {
    const pid = String(m.pid || '').slice(0, 40) || Math.random().toString(36).slice(2);
    // tidy up: rooms nobody has touched for 30 days are removed
    sb.from(TABLE).delete().lt('updated_at', new Date(Date.now() - 30 * 864e5).toISOString()).then(() => {}, () => {});
    for (let i = 0; i < 20; i++) {
      const c = newCode();
      const state = {
        code: c, hostId: pid,
        players: [{ id: pid, name: cleanName(m.name), color: COLORS[0] }],
        started: false, game: null, chat: [], lastActive: Date.now(),
      };
      const { error } = await sb.from(TABLE).insert({ code: c, state, version: 1 });
      if (!error) { room = null; version = 0; code = null; accept(state, 1); return enter(c, pid); }
      if (error.code !== '23505') return netErr(error);
    }
    err('Could not make a room, try again.');
  }
  async function join(m) {
    const c = String(m.code || '').toUpperCase().trim();
    if (!/^[A-Z]{4}$/.test(c)) return err('Room not found. Check the code.');
    let r;
    try { r = await fetchRoom(c); } catch (e) { return netErr(e); }
    if (!r) return err('Room not found. Check the code.');
    const prevCode = code;
    code = c; room = null; version = 0;
    let seat = null, failed = null;
    await mutate((st) => {
      let pid = String(m.pid || '').slice(0, 40);
      const name = cleanName(m.name);
      let p = st.players.find((x) => x.id === pid);
      if (!p) {
        // rejoin by using the same name (works in the waiting room and mid-game)
        p = st.players.find((x) => x.name.toLowerCase() === name.toLowerCase());
        if (!p && st.started) { failed = 'That game has already started. To rejoin, use the exact name you played with.'; return false; }
      }
      if (p) { seat = p.id; return false; }
      if (st.players.length >= MAX_PLAYERS) { failed = 'Room is full (8 players).'; return false; }
      const used = new Set(st.players.map((x) => x.color));
      pid = pid || Math.random().toString(36).slice(2);
      st.players.push({ id: pid, name, color: COLORS.find((x) => !used.has(x)) });
      seat = pid;
    });
    if (seat) {
      if (!room) await refresh(); // a rejoin changes nothing, so just load the room
      return enter(c, seat);
    }
    code = prevCode;
    if (failed) err(failed);
    if (prevCode) refresh(); else { room = null; version = 0; }
  }

  // Make sure this page is running the newest version before starting or creating a game
  // (an app left open on a phone keeps old code in memory until it reloads).
  const meta = document.querySelector('meta[name=build]');
  const BUILD = (meta && meta.content) || '';
  async function isStale() {
    try {
      const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
      const j = await r.json();
      const ok = j.build === BUILD && (!window.Q || !Q.BUILD || Q.BUILD === j.build);
      return !ok;
    } catch (e) { return false; }
  }
  async function updateIfStale(msg) {
    if (!(await isStale())) return false;
    try { sessionStorage.setItem('updmsg', msg || 'Updated to the newest version.'); } catch (e) {}
    location.reload();
    return true;
  }
  try { const u = sessionStorage.getItem('updmsg'); if (u) { sessionStorage.removeItem('updmsg'); setTimeout(() => err(u), 300); } } catch (e) {}
  document.addEventListener('visibilitychange', () => { if (!document.hidden) updateIfStale(); });
  setInterval(() => updateIfStale(), 5 * 60 * 1000);

  window.send = function (m) {
    if (!m || !m.type) return;
    if (m.type === 'create' || m.type === 'start') {
      updateIfStale('Updated to the newest version. Tap the button again.').then((reloading) => { if (!reloading) send2(m); });
      return;
    }
    return send2(m);
  };
  function send2(m) {
    if (m.type === 'create') return void create(m);
    if (m.type === 'join') return void join(m);
    if (!code || !myId) return err('Not in a room.');
    const pid = myId;
    const me = (st) => st.players.find((p) => p.id === pid);
    if (m.type === 'color') return mutate((st) => {
      if (st.started) return false;
      if (!COLORS.includes(m.color) || st.players.some((p) => p.color === m.color)) return 'Color taken.';
      if (!me(st)) return 'You are not in this room.';
      me(st).color = m.color;
    });
    if (m.type === 'start') return mutate((st) => {
      if (pid !== st.hostId || st.started) return false;
      if (st.players.length < 2) return 'Need at least 2 players.';
      st.game = Q.newGame(st.players);
      st.started = true;
    });
    if (m.type === 'reset') return mutate((st) => {
      if (pid !== st.hostId) return false;
      // qx5: keep the final result so everyone still sees who won in the waiting room
      if (st.game && st.game.phase === 'over' && st.game.over) st.lastGame = { ...(Q.overInfo(st.game.over) || st.game.over), at: Date.now() };
      st.started = false; st.game = null;
    });
    if (m.type === 'chat') return mutate((st) => {
      const text = String(m.text || '').slice(0, 300).trim();
      if (!text || !me(st)) return false;
      st.chat = st.chat || [];
      st.chat.push({ name: me(st).name, text });
      if (st.chat.length > 200) st.chat.shift();
    });
    if (m.type === 'act') return mutate((st) => {
      if (!st.started || !st.game) return false;
      const r = Q.act(st.game, pid, { ...m, type: m.a });
      return r === false ? false : (r || undefined);
    });
  }

  // Leave the room on this device only (the saved game is untouched).
  window.leaveRoom = function () {
    if (channel) { try { channel.untrack(); } catch (e) {} sb.removeChannel(channel); channel = null; }
    code = null; myId = null; room = null; version = 0; online = {};
  };

  window.connect = function () {
    const c = ls.get('qx_code'), n = ls.get('qx_name');
    if (c && n) join({ code: c, name: n, pid: myPid });
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  addEventListener('online', refresh);
  setInterval(() => { if (!document.hidden) refresh(true); }, 8000); // safety net if a live update is missed
  window.__net = { get room() { return room; }, get version() { return version; }, get code() { return code; }, get me() { return myId; }, get online() { return online; } };
})();
