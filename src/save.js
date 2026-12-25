// One saved elk per name. The game supplies getContext() (elk, apples, got, runT, onFoot,
// barnKeys, barnOpen, done), applyState(st, source), sendToServer(st) and optional onStatus(info).
// Pass appleIds, appleGoal and isTest to init. At start, setName(name, waitForWelcome),
// then apply consumeGlResume() if present, otherwise tryRestoreLocal(). Call onServerWelcome
// for every welcome, even an empty one, and onServerAck for each save reply.
const SAVE = (() => {
  const GL_RESUME_KEY = 'elkGlResume', GL_RESUME_MAX_MS = 30 * 60 * 1000;
  const SEND_MS = 600, URGENT_MS = 550, WELCOME_MS = 5000;
  // Frozen v1/v2 index order. Never regenerate this from a newer world.
  const LEGACY_APPLES = Object.freeze([
    '-4.6:-352', '180.8:563.9', '465.8:-309.5', '150.2:692.7', '424.3:393.6', '343:-510.5',
    '214:345.5', '446.8:460.3', '372.6:464.9', '150.4:215.8', '53.4:297.5', '52.3:-267.4',
    '-1048:-5766.4', '-1197.2:-7348.7', '5582.8:548.5', '770.6:-1323.8', '3642.3:2390.3',
    '573.6:-3622.8', '754.7:-4716.5', '-862.9:6888.5', '6182.2:5318.2', '5897.5:6944.3',
    '1354:-5882.8', '-718.1:4383', '1066:-2116.1', '5787.8:8187.3', '1703.1:7094.4',
    '3102.9:-4330.3', '-239:3803.3', '5069.1:6096.6',
  ]);
  const START = { x: -5, z: 9.5, h: Math.PI * 0.55 };
  const ACTIVITIES = new Set(['race', 'mtb', 'skipbo', 'svamp', 'birds', 'boat', 'ryds', 'tractor', 'ferry', 'casino', 'wagon', 'sanctuary']);
  const nameKey = name => String(name || '').trim().toLowerCase().slice(0, 16) || '__anon__';
  const storageKey = name => (opts.isTest ? 'elkTestSave:' : 'elkSave:') + nameKey(name);
  const testWrites = new Map();
  let opts = {}, name = '', safeSpot = null, restoredLocal = null, glRestored = false;
  let activeState = null, provisionalState = null; // also keep snapshots when storage is denied
  let restorePending = false, welcomeTimer = null, deferred = false, cleared = false, clearPending = false;
  let pendingTimer = null, pendingState = null, awaitingAck = 0;
  let lastSavedJson = '', lastServerSendMs = null, serverConfirmedAt = 0, localSavedAt = 0, status = 'idle';

  function isSharedDefaultName(n) {
    const key = String(n || '').trim().toLowerCase();
    return !key || key === 'älg' || key === 'anonym älg';
  }
  function activities(list) {
    const ids = new Set();
    if (Array.isArray(list) || list instanceof Set) {
      for (const id of list) if (ACTIVITIES.has(id)) ids.add(id);
    }
    return [...ids].sort().slice(0, ACTIVITIES.size);
  }
  function validPosition(p) {
    return p && Number.isFinite(p.x) && Math.abs(p.x) <= 20000 && Number.isFinite(p.z) && Math.abs(p.z) <= 20000;
  }
  // Called on foot each frame. Copy the coordinates since the game moves the same elk object.
  function recordSafeSpot(elk) {
    if (!validPosition(elk) || elk.wasAirborne || !Number.isFinite(elk.h)) return;
    if (!safeSpot) safeSpot = {};
    safeSpot.x = elk.x; safeSpot.z = elk.z; safeSpot.h = elk.h;
  }
  // Previews share the live relay. Old clients still need a in the original order.
  function legacyIndices(ids) {
    return ids.map(id => LEGACY_APPLES.indexOf(id)).filter(i => i >= 0).sort((a, b) => a - b);
  }
  function buildState(ctx) {
    const { elk, apples = [] } = ctx;
    if (ctx.onFoot !== false && !ctx.inBoat && !ctx.inTractor && !ctx.inMinigame && !ctx.airborne) recordSafeSpot(elk);
    const pos = safeSpot || START, ids = [];
    for (let i = 0; i < apples.length; i++) if (apples[i].got) ids.push(opts.appleIds[i]);
    return {
      v: 2, at: Date.now(), x: +pos.x.toFixed(2), z: +pos.z.toFixed(2), h: +pos.h.toFixed(3),
      hp: Math.round(elk.hp), sta: Math.round(elk.stam), got: Math.round(ctx.got), t: Math.round(ctx.runT), ids, a: legacyIndices(ids),
      keys: ctx.barnKeys ? 1 : 0, barn: ctx.barnOpen ? 1 : 0, done: activities(ctx.done),
    };
  }
  const timestamp = n => Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  function normalizeState(raw, appleCount = opts.appleCount ?? opts.appleIds.length, appleGoal = opts.appleGoal ?? 25) {
    if (!validPosition(raw) || (raw.v !== 1 && raw.v !== 2)) return null;
    const num = (v, lo, hi, fallback) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback;
    const got = Number.isFinite(raw.got) ? raw.got : 0;
    if (got >= appleGoal) return null;
    const collected = new Set(Array.isArray(raw.ids) ? raw.ids : []);
    if (!Array.isArray(raw.ids) && Array.isArray(raw.a)) {
      for (const i of raw.a) if (Number.isInteger(i)) collected.add(LEGACY_APPLES[i]);
    }
    // Keep earned points even if an apple has since been removed from the map.
    const a = [];
    opts.appleIds.forEach((id, i) => { if (i < appleCount && collected.has(id)) a.push(i); });
    return {
      v: 2, at: timestamp(raw.at), x: raw.x, z: raw.z, h: num(raw.h, -100, 100, START.h),
      hp: num(raw.hp, 1, 100, 100), sta: num(raw.sta, 0, 100, 100),
      got: num(Math.round(got), 0, appleGoal - 1, 0), t: num(raw.t, 0, 1e6, 0),
      a, ids: a.map(i => opts.appleIds[i]), keys: !!raw.keys, barn: !!raw.barn, done: activities(raw.done),
    };
  }

  const candidateKey = n => 'pending:' + storageKey(n);
  const restartKey = n => 'restart:' + storageKey(n);
  function readValue(key) {
    try {
      const json = localStorage.getItem(key);
      if (opts.isTest && !opts.allowLocalInTest && testWrites.get(key) !== json) return null;
      return json;
    } catch (e) { return null; }
  }
  function readLocal(key, appleCount, appleGoal) {
    try {
      return normalizeState(JSON.parse(readValue(key)), appleCount, appleGoal);
    } catch (e) { return null; }
  }
  function peekLocal(n, appleCount, appleGoal) {
    const saved = readLocal(storageKey(n), appleCount, appleGoal);
    const candidate = readLocal(candidateKey(n), appleCount, appleGoal);
    if (!candidate || (saved && (saved.at > candidate.at || saved.got > candidate.got))) return saved;
    return candidate;
  }
  // The game reads booleans. Keep the compact 0/1 format for both local and server copies.
  function compact(st) {
    return { ...st, a: legacyIndices(st.ids), keys: st.keys ? 1 : 0, barn: st.barn ? 1 : 0 };
  }
  function writeLocal(st, provisional = false) {
    activeState = normalizeState(st);
    provisionalState = provisional ? activeState : null;
    const key = provisional ? candidateKey(name) : storageKey(name), json = JSON.stringify(st);
    try {
      localStorage.setItem(key, json);
      if (opts.isTest) testWrites.set(key, json);
      lastSavedJson = json;
      localSavedAt = st.at;
      if (!provisional) removeLocal(candidateKey(name));
    } catch (e) { lastSavedJson = ''; }
  }
  function clearLocal(n) {
    removeLocal(storageKey(n));
    removeLocal(candidateKey(n));
  }
  function removeLocal(key) {
    testWrites.delete(key);
    try { localStorage.removeItem(key); } catch (e) {}
  }
  function saveGlResume(st) {
    const saved = { owner: storageKey(name), at: Date.now(), provisional: restorePending, st };
    try { sessionStorage.setItem(GL_RESUME_KEY, JSON.stringify(saved)); } catch (e) {}
  }
  function takeGlResume() {
    const saved = JSON.parse(sessionStorage.getItem(GL_RESUME_KEY));
    if (saved?.owner !== storageKey(name)) return null;
    sessionStorage.removeItem(GL_RESUME_KEY);
    return saved;
  }
  function consumeGlResume() {
    try {
      const saved = takeGlResume();
      if (!saved || !Number.isFinite(saved.at) || Date.now() - saved.at >= GL_RESUME_MAX_MS) return null;
      const st = normalizeState(saved.st);
      if (st) {
        if (saved.provisional) restoredLocal = activeState = provisionalState = st;
        else {
          glRestored = true;
          finishWaiting();
        }
        recordSafeSpot(st);
      }
      return st;
    } catch (e) { return null; }
  }

  function compareProgress(a, b) {
    return (a.got || 0) - (b.got || 0) || (a.t || 0) - (b.t || 0);
  }
  // Within three seconds the clocks may disagree. Prefer progress, then elapsed time.
  function pickNewer(localSt, serverSt, serverAt) {
    if (!localSt && !serverSt) return { winner: null, state: null, shouldPushToServer: false };
    let local = !!localSt;
    if (localSt && serverSt) {
      const diff = timestamp(localSt.at) - Math.max(timestamp(serverSt.at), timestamp(serverAt));
      local = Math.abs(diff) > 3000 ? diff > 0 : compareProgress(localSt, serverSt) > 0;
    }
    return { winner: local ? 'local' : 'server', state: local ? localSt : serverSt, shouldPushToServer: local };
  }
  function statusText() {
    if (status === 'saving') return 'Sparar…';
    if (status === 'synced') return lastSavedJson ? 'Sparad lokalt & på servern' : 'Sparad på servern';
    if (status === 'local') return 'Sparad på denna enhet' + (isSharedDefaultName(name) ? ' (välj ett eget namn för molnsparning)' : '');
    if (status === 'error') return 'Kunde inte spara';
    return 'Ej sparad ännu';
  }
  function getState() {
    return { name, status, text: statusText(), restorePending, glRestored, restoredLocal: !!restoredLocal,
      lastSavedJson, localSavedAt, lastServerSendMs, serverConfirmedAt, pending: pendingTimer !== null };
  }
  function setStatus(s) {
    status = s;
    if (opts.onStatus) opts.onStatus(getState());
  }
  function cancelSend() {
    clearTimeout(pendingTimer);
    pendingTimer = pendingState = null;
  }
  function finishWaiting() {
    clearTimeout(welcomeTimer);
    welcomeTimer = null;
    restorePending = deferred = false;
  }
  function setName(n, waitForWelcome = opts.restorePending) {
    cancelSend();
    finishWaiting();
    name = String(n || '').trim().slice(0, 16);
    safeSpot = restoredLocal = activeState = provisionalState = lastServerSendMs = null;
    glRestored = cleared = false;
    clearPending = readValue(restartKey(name)) === '1';
    awaitingAck = serverConfirmedAt = localSavedAt = 0;
    lastSavedJson = '';
    // The timeout releases offline writes, not permission to replace the canonical save.
    restorePending = !isSharedDefaultName(name) && (waitForWelcome || !!readValue(candidateKey(name)));
    if (restorePending && waitForWelcome) {
      welcomeTimer = setTimeout(() => {
        welcomeTimer = null;
        if (deferred) requestSave('offline', true);
      }, WELCOME_MS);
    }
    setStatus('idle');
  }
  function init(options = {}) {
    opts = { appleIds: LEGACY_APPLES, appleGoal: 25, isTest: typeof location !== 'undefined' && /[?&]test(=|&|$)/.test(location.search), ...options };
    testWrites.clear();
    setName(opts.name);
  }

  function send(st) {
    if (!opts.sendToServer || isSharedDefaultName(name)) return false;
    try {
      // Oversized runs remain available locally; never truncate collected IDs for the relay.
      if (st && new TextEncoder().encode(JSON.stringify(st)).length > 2048) return false;
      if (opts.sendToServer(st) === false) return false;
      lastServerSendMs = Date.now(); // a clear also starts the relay's cooldown
      return true;
    } catch (e) { return false; }
  }
  function flush() {
    const st = pendingState;
    cancelSend();
    if (send(st)) {
      awaitingAck++;
      setStatus('saving');
    } else {
      awaitingAck = 0;
      setStatus(lastSavedJson ? 'local' : 'error');
    }
  }
  function persist(st, urgent) {
    cleared = false;
    writeLocal(st);
    pendingState = st;
    // Local writes are immediate. Even a rapid pause + manual save must respect
    // the relay's 500 ms interval. Leave a small margin for network jitter.
    const interval = urgent ? URGENT_MS : SEND_MS;
    const delay = lastServerSendMs === null ? 0 : interval - (Date.now() - lastServerSendMs);
    if (delay <= 0 || delay > interval) flush();
    else {
      if (urgent || pendingTimer === null) {
        clearTimeout(pendingTimer);
        pendingTimer = setTimeout(flush, delay);
      }
      setStatus('saving');
    }
  }
  function saveCurrent(ctx, urgent) {
    if (!ctx || !ctx.elk || ctx.started === false || ctx.ended || ctx.got >= opts.appleGoal) return false;
    const st = buildState(ctx);
    if (restorePending) {
      // The page may disappear before welcome. Keep a local copy, never send it yet.
      writeLocal(st, true);
      setStatus(lastSavedJson ? 'local' : 'error');
      return !!lastSavedJson;
    }
    persist(st, urgent);
    return true;
  }
  function requestSave(reason, urgent = false) {
    if (welcomeTimer !== null) {
      deferred = true;
      if (reason !== 'leave' && reason !== 'glloss') return false;
    }
    return saveCurrent(opts.getContext?.(), urgent);
  }
  function onServerAck(msg) {
    if (clearPending && msg?.ok && (msg.cleared || awaitingAck)) {
      clearPending = false;
      removeLocal(restartKey(name));
    }
    if (!msg || msg.cleared || !awaitingAck) return;
    // WebSocket replies are ordered. An older reply can't confirm a newer queued or sent save.
    awaitingAck--;
    if (msg.ok) serverConfirmedAt = timestamp(msg.at);
    if (!awaitingAck && !pendingState) setStatus(msg.ok ? 'synced' : lastSavedJson ? 'local' : 'error');
  }

  function apply(st, source) {
    if (!opts.applyState || opts.applyState(st, source) === false) return false;
    recordSafeSpot(st);
    return true;
  }
  function tryRestoreLocal() {
    if (glRestored || cleared || restoredLocal) return false;
    const st = peekLocal(name);
    if (!st || !apply(st, 'local')) return false;
    restoredLocal = activeState = st;
    lastSavedJson = JSON.stringify(compact(st));
    localSavedAt = st.at;
    setStatus('local');
    return true;
  }
  function onServerWelcome(serverSave, serverAt, currentRun = opts.getContext?.()) {
    const provisional = restorePending;
    const previous = restoredLocal;
    const retry = deferred || awaitingAck > 0 || pendingState !== null;
    finishWaiting();
    cancelSend();
    awaitingAck = 0;
    lastServerSendMs = null;
    restoredLocal = null;
    if (status === 'saving') setStatus(lastSavedJson ? 'local' : 'idle');
    if (isSharedDefaultName(name)) return;
    if (cleared || (clearPending && !activeState)) { if (clearPending) send(null); return; }
    if (currentRun?.ended || currentRun?.started === false) return;
    const live = currentRun?.elk ? currentRun : opts.getContext?.();
    // Reconnects can keep playing an established run. First welcomes must still
    // compare even a long offline session against the server's starting point.
    const advanced = currentRun?.got > (previous?.got || 0) || currentRun?.runT > (previous?.t || 0) + 60;
    if (clearPending || glRestored || currentRun?.glRestored || (!provisional && advanced)) {
      saveCurrent(live, true);
      return;
    }
    const server = normalizeState(serverSave);
    // Compare confirmed snapshots first. A pre-welcome exit's timestamp says nothing
    // about which run is newer, even after a reload. Keep it if it adds progress.
    let candidate = provisionalState || readLocal(candidateKey(name));
    if (provisional && live?.elk && (advanced || retry || candidate)) {
      const snapshot = normalizeState(buildState(live));
      if (snapshot && (!candidate || compareProgress(snapshot, candidate) >= 0)) candidate = snapshot;
    }
    let local = readLocal(storageKey(name));
    if (!candidate && (!local || !lastSavedJson) && activeState) local = activeState;
    const { winner, state, shouldPushToServer } = pickNewer(local, server, serverAt);
    const progress = candidate && state ? compareProgress(candidate, state) : 0;
    if (candidate && (!state || progress > 0 || (progress === 0 && shouldPushToServer))) {
      persist(compact(candidate), true);
      return;
    }
    if (!state) {
      if (retry) saveCurrent(live, true);
      return;
    }
    const same = activeState && JSON.stringify(activeState) === JSON.stringify(state);
    // A deferred milestone or interrupted send may be ahead of the snapshot we started from.
    if (same && retry && !provisional && saveCurrent(live, true)) return;
    if (!same && !apply(state, winner)) return;
    if (shouldPushToServer) persist(compact(state), true);
    else {
      serverConfirmedAt = Math.max(state.at, timestamp(serverAt));
      writeLocal(compact(state));
      setStatus('synced');
    }
  }
  function clear() {
    setName(name, false);
    restorePending = false;
    cleared = clearPending = true;
    clearLocal(name);
    if (!isSharedDefaultName(name)) {
      try {
        localStorage.setItem(restartKey(name), '1');
        if (opts.isTest) testWrites.set(restartKey(name), '1');
      } catch (e) {}
    }
    try { takeGlResume(); } catch (e) {}
    send(null);
  }

  return {
    init, setName, recordSafeSpot, buildState, normalizeState, pickNewer, peekLocal, clearLocal,
    saveGlResume, consumeGlResume, tryRestoreLocal, onServerWelcome, onServerAck, requestSave,
    clear, statusText, isSharedDefaultName, getState,
  };
})();
