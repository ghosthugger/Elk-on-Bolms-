// Multiplayer: other players' elks on the same island, with their names floating above them,
// plus live text chat and server-relayed binary frames for experimental proximity voice chat.
//
// The relay shares movement and selected island objects. Police, wolves and apples stay local.
// Interpolate stamped snapshots a little behind real time, falling back to arrival time on older relays.
// Saved elks: the server remembers each player's elk by name (no accounts, so anyone typing the same name gets
// the same elk) and sends it back with the welcome, together with the last day's chat. See server/src/store.rs.
//
// The server address is MP_URL below; ?mp=wss://… in the page address overrides it (?mp=off turns it off).
const NET = (() => {
  const MP_URL = 'wss://elk.gosta.cloud.forsum.se';
  const SEND_MS = 100;           // own state, 10 per second
  const DELAY = 0.14;            // draw others this far in the past (s)
  const MAX_EXTRA = 0.35;         // keep guessing ahead at most this long when updates stop
  const TAG_RANGE = 260;         // name tags fade out beyond this (m)
  // flags
  const F_SWIM = 1, F_AIR = 2, F_DRIVE = 4, F_SEAT = 8, F_AWAY = 16, F_BOAT = 32, F_FIKA = 64, F_WAGON = 128;

  let url = MP_URL;
  try {
    const q = new URLSearchParams(location.search).get('mp');
    if (q === 'off') url = '';
    else if (q && /^wss?:\/\//.test(q)) url = q;
  } catch (e) {}

  let ws = null, me = 0, open = false, wanted = false, retryMs = 3000, retryT = null, lastSend = 0, lastSent = null;
  let myName = 'Älg', hasChatVoice = false;
  const others = new Map();      // n -> { name, buf, st, tag, ramT, inst, skinT, voice, speaking }
  const mutedPlayers = new Set(); // locally muted player ids (blocks both chat and voice)
  const listeners = { restore: [], history: [], event: [], chat: [], chat_err: [], status: [], join: [], leave: [], voice: [], voice_data: [], mute: [] };
  const clock = () => performance.now() / 1000;
  function emit(k, ...args) {
    (listeners[k] || []).forEach(fn => {
      try { fn(...args); } catch (e) { console.warn('[NET]', k, e); }
    });
  }

  // ---- name tags: one HTML label per other elk, positioned over its head each frame ----
  let layer = null;
  function tagLayer() {
    if (layer) return layer;
    layer = document.createElement('div');
    layer.id = 'mp-tags';
    layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:5';
    document.body.appendChild(layer);
    return layer;
  }
  function makeTag(name) {
    const d = document.createElement('div');
    d.className = 'mp-tag';
    d.style.cssText = 'position:absolute;left:0;top:0;transform-origin:50% 100%;white-space:nowrap;padding:2px 8px;border-radius:9px;' +
      'background:rgba(20,28,22,.62);color:#fff;font:700 14px system-ui,sans-serif;text-shadow:0 1px 2px #000;display:none;will-change:transform';
    d.textContent = name;     // text only, never HTML
    tagLayer().appendChild(d);
    return d;
  }

  function wsUrl() {
    let u = url.replace(/\/+$/, '');
    if (!/\/ws$/.test(u)) u += '/ws';
    return u;
  }

  function handleBinaryVoice(buf) {
    const bytes = buf instanceof Uint8Array
      ? buf
      : (ArrayBuffer.isView(buf) ? new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) : new Uint8Array(buf));
    if (bytes.length < 12 || bytes[0] !== 0x56) return;
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const from = dv.getUint32(1, true);
    if (!from || from === me || mutedPlayers.has(from)) return;
    emit('voice_data', from, bytes);
  }

  let serverOffsetMs = 0, bestRtt = Infinity, syncTimer, syncAgain, stamped = false;
  let activity = '', sentActivity = null;
  function worldTime() { return (Date.now() + (me ? serverOffsetMs : 0)) / 1000; }
  function transmit(msg) {
    if (!me || ws?.readyState !== 1) return false;
    ws.send(JSON.stringify(msg));
    return true;
  }
  function sync() { transmit({ t: 'sync', c: performance.now() }); }
  function syncReply({ c, s }) {
    if (!Number.isFinite(c) || !Number.isFinite(s)) return;
    const rtt = performance.now() - c;
    if (rtt < 0 || rtt > 2000) return;
    const weight = bestRtt === Infinity ? 1 : 0.45 * Math.min(1, (bestRtt + 1) / (rtt + 1));
    bestRtt = Math.min(bestRtt, rtt);
    serverOffsetMs += (s + rtt / 2 - Date.now() - serverOffsetMs) * weight;
  }
  function world(k, fields) { return transmit({ t: 'w', k, ...fields }); }
  function setActivity(act) {
    activity = act;
    if (act !== sentActivity && transmit({ t: 'act', act })) sentActivity = act;
  }
  function milestone(m, v) { transmit({ t: 'e', k: 'milestone', m, v }); }

  function connect() {
    if (!url || ws) return;
    try { ws = new WebSocket(wsUrl()); } catch (e) { ws = null; retry(); return; }
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => {
      open = true;
      retryMs = 3000;
      ws.send(JSON.stringify({ t: 'hello', name: myName }));
    };
    ws.onmessage = ev => {
      if (typeof ev.data !== 'string') {
        if (ev.data instanceof ArrayBuffer || ArrayBuffer.isView(ev.data)) {
          handleBinaryVoice(ev.data);
        } else if (typeof Blob !== 'undefined' && ev.data instanceof Blob && ev.data.arrayBuffer) {
          ev.data.arrayBuffer().then(handleBinaryVoice).catch(() => {});
        }
        return;
      }
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 's') {
        const age = Number.isFinite(m.ts) ? worldTime() - m.ts / 1000 : 0;
        const t = clock() - Math.max(-0.05, Math.min(1, age));
        for (const s of m.p) {
          const o = others.get(s[0]);
          if (!o) continue;
          const prev = o.buf[o.buf.length - 1];
          if (prev && Math.hypot(s[1] - prev.x, s[3] - prev.z) > 45) o.buf.length = 0;
          else if (prev && t <= prev.t) continue;
          o.buf.push({ t, x: s[1], y: s[2], z: s[3], h: s[4], sp: s[5], ph: s[6], f: s[7] });
          if (o.buf.length > 12) o.buf.shift();
        }
      } else if (m.t === 'welcome') {
        me = m.you;
        stamped = Number.isFinite(m.now);
        serverOffsetMs = stamped ? m.now - Date.now() : 0;
        bestRtt = Infinity;
        sync();
        syncAgain = setTimeout(sync, 1000);
        syncTimer = setInterval(sync, 15000);
        sentActivity = lastSent = null;
        setActivity(activity);
        hasChatVoice = Array.isArray(m.voice);
        const vSet = new Set(hasChatVoice ? m.voice : []);
        for (const [n, name] of m.players) addOther(n, name, vSet.has(n));
        for (const [id, act] of m.acts || []) if (others.has(id)) others.get(id).act = act;
        emit('status', true);
        emit('welcome', m.save || null, m.saveAt || 0);
        if (m.world) emit('world_init', m.world);
        if (m.save && typeof m.save === 'object') emit('restore', m.save, m.saveAt);
        {   // always emitted (empty from servers without history) so the game knows the welcome is done
          emit('history', (Array.isArray(m.history) ? m.history : [])
            .filter(h => Array.isArray(h) && typeof h[2] === 'string' && h[2])
            .map(h => ({ at: Number(h[0]) || 0, name: String(h[1] || 'Älg'), text: h[2] })));
        }
      } else if (m.t === 'sync') syncReply(m);
      else if (m.t === 'saved') emit('saved', m);
      else if (m.t === 'w') emit('world', m);
      else if (m.t === 'act') {
        const o = others.get(m.n);
        if (o) { o.act = m.act; emit('act', m.n, m.act, o); }
      } else if (m.t === 'join') {
        const o = addOther(m.n, m.name, false);
        if (o) emit('join', m.n, o);
      } else if (m.t === 'leave') {
        const o = others.get(m.n);
        mutedPlayers.delete(m.n);
        removeOther(m.n);
        if (o) emit('leave', m.n, o);
      } else if (m.t === 'e') {
        const o = others.get(m.n);
        if (!o) return;
        if (m.k === 'ram') o.ramT = 0.36;
        emit('event', m.k, o, m);
      } else if (m.t === 'chat') {
        if (typeof m.text !== 'string' || !m.text) return;
        if (m.n !== me && mutedPlayers.has(m.n)) return;
        emit('chat', { n: m.n, name: String(m.name || 'Älg'), text: m.text, self: m.n === me });
      } else if (m.t === 'chat_err') {
        emit('chat_err', String(m.code || 'err'));
      } else if (m.t === 'voice') {
        const o = others.get(m.n);
        if (!o) return;
        o.voice = !!m.on;
        if (!o.voice) o.speaking = false;
        emit('voice', m.n, o.voice, o);
      }
    };
    ws.onclose = () => {
      const wasOnline = me !== 0;
      ws = null; open = false; me = 0; hasChatVoice = false;
      clearInterval(syncTimer); clearTimeout(syncAgain);
      mutedPlayers.clear();
      for (const n of [...others.keys()]) removeOther(n);
      if (wasOnline) emit('status', false);
      retry();
    };
    ws.onerror = () => { try { ws && ws.close(); } catch (e) {} };
  }
  function retry() {
    if (!wanted || retryT) return;
    retryT = setTimeout(() => { retryT = null; connect(); }, retryMs);
    retryMs = Math.min(60000, retryMs * 1.6);
  }
  function addOther(n, name, voiceOn = false) {
    if (n === me) return null;
    removeOther(n);
    const o = { name, buf: [], st: null, tag: makeTag(name), tagTxt: name, ramT: 0, inst: null, skinT: -1, voice: !!voiceOn, speaking: false };
    others.set(n, o);
    return o;
  }
  function removeOther(n) {
    const o = others.get(n);
    if (!o) return;
    if (o.tag) o.tag.remove();
    others.delete(n);
  }

  // Start sharing the elk under this name (called when a run starts).
  function start(name) {
    myName = String(name || '').trim().slice(0, 16) || 'Älg';
    if (!url) return;
    wanted = true;
    if (ws && open) { ws.close(); }   // reconnect so everyone gets the new name
    else connect();
  }

  // Asks the server how many are online, for the start screen. Resolves to a number, or null if it can't be reached.
  async function peek() {
    if (!url) return null;
    try {
      const r = await fetch(url.replace(/^ws/, 'http').replace(/\/ws\/?$/, '').replace(/\/+$/, '') + '/', { cache: 'no-store' });
      if (!r.ok) return null;
      const j = await r.json();
      return typeof j.players === 'number' ? j.players : null;
    } catch (e) { return null; }
  }

  // Own elk, every frame. Sends at most every SEND_MS, and once a second when standing still.
  function send(elk, flags) {
    if (!open || !ws || ws.readyState !== 1) return;
    const now = performance.now();
    if (now - lastSend < SEND_MS) return;
    const s = { t: 's', x: elk.x, y: elk.y, z: elk.z, h: elk.h, sp: elk.sp || 0, ph: elk.ph || 0, f: flags };
    const still = lastSent && Math.abs(s.x - lastSent.x) < 0.01 && Math.abs(s.z - lastSent.z) < 0.01 && Math.abs(s.h - lastSent.h) < 0.005 &&
      s.f === lastSent.f && s.sp < 0.05;
    if (still && now - lastSend < 1000) return;
    lastSend = now; lastSent = s;
    ws.send(JSON.stringify(s));
  }
  function event(k) { if (open && ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'e', k })); }
  function sendChat(text) {
    const clean = [...String(text || '').trim()].slice(0, 140).join('');
    if (!clean || !open || !ws || ws.readyState !== 1) return false;
    ws.send(JSON.stringify({ t: 'chat', text: clean }));
    return true;
  }
  // Saves the elk's state on the server under this player's name (null clears it, e.g. after a finished run).
  function save(st) {
    if (!open || !ws || ws.readyState !== 1 || me === 0) return false;
    const msg = JSON.stringify({ t: 'save', st: st || null });
    if (msg.length > 3800) return false;
    ws.send(msg);
    // Older relays accept saves but have no acknowledgements. Only promise local storage.
    return stamped;
  }
  function setVoice(on) {
    if (open && ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'voice', on: !!on }));
  }
  function sendVoiceFrame(bytes) {
    if (!open || !ws || ws.readyState !== 1) return false;
    if (typeof ws.bufferedAmount === 'number' && ws.bufferedAmount > 16384) return false;
    ws.send(bytes);
    return true;
  }
  function mutePlayer(id, on) {
    if (!id || id === me) return;
    if (on) mutedPlayers.add(id);
    else mutedPlayers.delete(id);
    const o = others.get(id);
    if (o && on) o.speaking = false;
    emit('mute', id, !!on);
  }
  function isPlayerMuted(id) { return mutedPlayers.has(id); }

  const lerp = (a, b, u) => a + (b - a) * u;
  function lerpAng(a, b, u) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * u; }

  // Works out where each other elk is right now (DELAY in the past), every frame.
  function update(dt) {
    const rt = clock() - DELAY;
    for (const o of others.values()) {
      o.ramT = Math.max(0, o.ramT - dt);
      const B = o.buf;
      if (!B.length) { o.st = null; continue; }
      while (B.length > 2 && B[1].t <= rt) B.shift();
      const a = B[0], b = B[1];
      let s = a;
      if (b && rt > a.t) {
        const span = Math.max(0.02, b.t - a.t);
        const u = Math.min(1 + MAX_EXTRA / span, (rt - a.t) / span);
        const pose = Math.min(1, u);
        s = { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), z: lerp(a.z, b.z, u),
          h: lerpAng(a.h, b.h, pose), sp: lerp(a.sp, b.sp, pose), ph: lerp(a.ph, b.ph, u), f: b.f };
      }
      // the server passes on eight flags and all are taken: in a boat and on a wagon at once means driving the Ryds 460
      const ryds = (s.f & (F_BOAT | F_WAGON)) === (F_BOAT | F_WAGON);
      // the shape poseElk() and the elk drawing read
      o.st = {
        x: s.x, y: s.y, z: s.z, h: s.h, sp: s.sp, ph: s.ph,
        swim: !!(s.f & F_SWIM), wasAirborne: !!(s.f & F_AIR), drivePose: (s.f & F_DRIVE) ? { wheel: 0 } : null,
        boat: !ryds && !!(s.f & F_BOAT), fika: !!(s.f & F_FIKA), wagon: !ryds && !!(s.f & F_WAGON), ryds,
        seat: !!(s.f & F_SEAT), away: !!(s.f & F_AWAY), idle: s.sp < 0.05 ? 5 : 0, ramT: o.ramT,
      };
    }
  }

  // Moves the name tags over the elks' heads. vp = the camera's view-projection matrix (column-major).
  function placeTags(vp, eye, w, h, hidden) {
    for (const [id, o] of others) {
      const s = o.st, d = o.tag;
      if (!d) continue;
      if (!s || s.away || hidden || !vp) { d.style.display = 'none'; continue; }
      const x = s.x, y = s.y + (s.seat ? 3.4 : 3.2), z = s.z;
      const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
      const dist = Math.hypot(x - eye[0], y - eye[1], z - eye[2]);
      if (cw < 0.5 || dist > TAG_RANGE) { d.style.display = 'none'; continue; }
      const sx = ((vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / cw * 0.5 + 0.5) * w;
      const sy = (0.5 - (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / cw * 0.5) * h;
      if (sx < -200 || sx > w + 200 || sy < -60 || sy > h + 60) { d.style.display = 'none'; continue; }
      const wantTxt = mutedPlayers.has(id) ? ('🔇 ' + o.name) : (o.speaking ? ('🔊 ' + o.name) : o.name);
      if (o.tagTxt !== wantTxt) { o.tagTxt = wantTxt; d.textContent = wantTxt; }
      const k = Math.max(0.55, Math.min(1.1, 22 / Math.max(1, dist)));
      d.style.display = 'block';
      d.style.opacity = dist > TAG_RANGE * 0.75 ? String((TAG_RANGE - dist) / (TAG_RANGE * 0.25)) : '1';
      d.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px) translate(-50%,-100%) scale(${k.toFixed(3)})`;
    }
  }

  return {
    get enabled() { return !!url; },
    get online() { return open && me !== 0; },
    get supportsChat() { return open && me !== 0 && hasChatVoice; },
    get me() { return me; },
    get count() { return open && me !== 0 ? others.size + 1 : 0; },
    others,
    F_SWIM, F_AIR, F_DRIVE, F_SEAT, F_AWAY, F_BOAT, F_FIKA, F_WAGON,
    worldTime, world, setActivity, milestone,
    start, peek, send, event, save, sendChat, setVoice, sendVoiceFrame, mutePlayer, isPlayerMuted, update, placeTags,
    on(k, fn) { (listeners[k] = listeners[k] || []).push(fn); },
  };
})();
