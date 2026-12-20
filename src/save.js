// One saved elk per name. The game supplies getContext() (elk, apples, got, runT, onFoot,
// barnKeys, barnOpen, done), applyState(st, source), sendToServer(st) and optional onStatus(info).
// Pass appleCount, appleGoal and isTest to init. At start, setName(name, waitForWelcome),
// then apply consumeGlResume() if present, otherwise tryRestoreLocal(). Call onServerWelcome
// for every welcome, even an empty one, and onServerAck for each save reply.
const SAVE = (() => {
  const GL_RESUME_KEY = 'elkGlResume', GL_RESUME_MAX_MS = 30 * 60 * 1000;
  const SEND_MS = 600, URGENT_MS = 550, WELCOME_MS = 5000;
  const START = { x: -5, z: 9.5, h: Math.PI * 0.55 };
  const ACTIVITIES = new Set(['race', 'mtb', 'skipbo', 'svamp', 'birds', 'boat', 'tractor', 'ferry', 'casino', 'wagon', 'sanctuary']);
  const nameKey = name => String(name || '').trim().toLowerCase().slice(0, 16) || '__anon__';
  const storageKey = name => (opts.isTest ? 'elkTestSave:' : 'elkSave:') + nameKey(name);
  const testWrites = new Map();
  let opts = {}, name = '', safeSpot = null, restoredLocal = null, glRestored = false;
  let activeState = null;   // keep the current snapshot even when the browser denies storage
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
    return [...ids].sort().slice(0, 12);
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
  function buildState(ctx) {
    const { elk, apples = [] } = ctx;
    if (ctx.onFoot !== false && !ctx.inBoat && !ctx.inTractor && !ctx.inMinigame && !ctx.airborne) recordSafeSpot(elk);
    const pos = safeSpot || START, a = [];
    for (let i = 0; i < apples.length; i++) if (apples[i].got) a.push(i);
    return {
      v: 2, at: Date.now(), x: +pos.x.toFixed(2), z: +pos.z.toFixed(2), h: +pos.h.toFixed(3),
      hp: Math.round(elk.hp), sta: Math.round(elk.stam), got: Math.round(ctx.got), t: Math.round(ctx.runT), a,
      keys: ctx.barnKeys ? 1 : 0, barn: ctx.barnOpen ? 1 : 0, done: activities(ctx.done),
    };
  }
  const timestamp = n => Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  function normalizeState(raw, appleCount = opts.appleCount ?? 30, appleGoal = opts.appleGoal ?? 25) {
    if (!validPosition(raw) || (raw.v !== 1 && raw.v !== 2)) return null;
    const num = (v, lo, hi, fallback) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback;
    const got = Number.isFinite(raw.got) ? raw.got : 0;
    if (got >= appleGoal) return null;
    const indices = new Set();
    if (Array.isArray(raw.a)) {
      for (const i of raw.a) if (Number.isInteger(i) && i >= 0 && i < appleCount) indices.add(i);
    }
    return {
      v: 2, at: timestamp(raw.at), x: raw.x, z: raw.z, h: num(raw.h, -100, 100, START.h),
      hp: num(raw.hp, 1, 100, 100), sta: num(raw.sta, 0, 100, 100),
      got: num(Math.round(got), 0, appleGoal - 1, 0), t: num(raw.t, 0, 1e6, 0),
      a: [...indices].sort((a, b) => a - b), keys: !!raw.keys, barn: !!raw.barn, done: activities(raw.done),
    };
  }

  function peekLocal(n, appleCount, appleGoal) {
    try {
      const key = storageKey(n), json = localStorage.getItem(key);
      if (!json || (opts.isTest && !opts.allowLocalInTest && testWrites.get(key) !== json)) return null;
      return normalizeState(JSON.parse(json), appleCount, appleGoal);
    } catch (e) { return null; }
  }
  // The game reads booleans. Keep the compact 0/1 format for both local and server copies.
  function compact(st) {
    return { ...st, keys: st.keys ? 1 : 0, barn: st.barn ? 1 : 0 };
  }
  function writeLocal(st) {
    activeState = normalizeState(st);
    const key = storageKey(name), json = JSON.stringify(st);
    try {
      localStorage.setItem(key, json);
      if (opts.isTest) testWrites.set(key, json);
      lastSavedJson = json;
      localSavedAt = st.at;
    } catch (e) { lastSavedJson = ''; }
  }
  function clearLocal(n) {
    const key = storageKey(n);
    testWrites.delete(key);
    try { localStorage.removeItem(key); } catch (e) {}
  }
  function saveGlResume(st) {
    try { sessionStorage.setItem(GL_RESUME_KEY, JSON.stringify({ at: Date.now(), st })); } catch (e) {}
  }
  function consumeGlResume() {
    try {
      const json = sessionStorage.getItem(GL_RESUME_KEY);
      sessionStorage.removeItem(GL_RESUME_KEY);
      const saved = JSON.parse(json);
      if (!saved || !Number.isFinite(saved.at) || Date.now() - saved.at >= GL_RESUME_MAX_MS) return null;
      const st = normalizeState(saved.st);
      if (st) {
        glRestored = true;
        finishWaiting();
        recordSafeSpot(st);
      }
      return st;
    } catch (e) { return null; }
  }

  // Within three seconds the clocks may disagree. Prefer progress, then elapsed time.
  function pickNewer(localSt, serverSt, serverAt) {
    if (!localSt && !serverSt) return { winner: null, state: null, shouldPushToServer: false };
    let local = !!localSt;
    if (localSt && serverSt) {
      const diff = timestamp(localSt.at) - Math.max(timestamp(serverSt.at), timestamp(serverAt));
      if (Math.abs(diff) > 3000) local = diff > 0;
      else if ((localSt.got || 0) !== (serverSt.got || 0)) local = (localSt.got || 0) > (serverSt.got || 0);
      else local = (localSt.t || 0) > (serverSt.t || 0);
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
    safeSpot = restoredLocal = activeState = lastServerSendMs = null;
    glRestored = cleared = clearPending = false;
    awaitingAck = serverConfirmedAt = localSavedAt = 0;
    lastSavedJson = '';
    // A server that never answers mustn't disable offline saves for the whole run.
    if (waitForWelcome && !isSharedDefaultName(name)) {
      restorePending = true;
      welcomeTimer = setTimeout(() => {
        const retry = deferred;
        finishWaiting();
        if (retry) requestSave('offline', true);
      }, WELCOME_MS);
    }
    setStatus('idle');
  }
  function init(options = {}) {
    opts = { appleGoal: 25, isTest: typeof location !== 'undefined' && /[?&]test(=|&|$)/.test(location.search), ...options };
    testWrites.clear();
    setName(opts.name);
  }

  function send(st) {
    if (!opts.sendToServer || isSharedDefaultName(name)) return false;
    try {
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
    cleared = clearPending = false;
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
    persist(buildState(ctx), urgent);
    return true;
  }
  function requestSave(reason, urgent = false) {
    if (restorePending) { deferred = true; return false; }
    return saveCurrent(opts.getContext?.(), urgent);
  }
  function onServerAck(msg) {
    if (msg?.ok && msg.cleared) clearPending = false;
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
    const retry = deferred || awaitingAck > 0 || pendingState !== null, previous = restoredLocal;
    finishWaiting();
    cancelSend();
    awaitingAck = 0;
    lastServerSendMs = null;
    restoredLocal = null;
    if (status === 'saving') setStatus(lastSavedJson ? 'local' : 'idle');
    if (isSharedDefaultName(name)) return;
    if (cleared) { if (clearPending) send(null); return; }
    if (currentRun?.ended || currentRun?.started === false) return;
    const live = currentRun?.elk ? currentRun : opts.getContext?.();
    // Compare with the local starting point: its apples and elapsed time aren't new progress.
    if (glRestored || currentRun?.glRestored || currentRun?.got > (previous?.got || 0) ||
        currentRun?.runT > (previous?.t || 0) + 60) {
      saveCurrent(live, true);
      return;
    }
    const server = normalizeState(serverSave);
    const local = activeState && !lastSavedJson ? activeState : peekLocal(name) || activeState;
    const { winner, state, shouldPushToServer } = pickNewer(local, server, serverAt);
    if (!state) {
      if (retry) saveCurrent(live, true);
      return;
    }
    const same = activeState && JSON.stringify(activeState) === JSON.stringify(state);
    // A deferred milestone or interrupted send may be ahead of the snapshot we started from.
    if (same && retry && saveCurrent(live, true)) return;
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
    cleared = clearPending = true;
    clearLocal(name);
    try { sessionStorage.removeItem(GL_RESUME_KEY); } catch (e) {}
    send(null);
  }

  return {
    init, setName, recordSafeSpot, buildState, normalizeState, pickNewer, peekLocal, clearLocal,
    saveGlResume, consumeGlResume, tryRestoreLocal, onServerWelcome, onServerAck, requestSave,
    clear, statusText, isSharedDefaultName, getState,
  };
})();
