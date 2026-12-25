// The relay owns vehicle claims. Each browser advances the ferry and farm timetable
// from the same clock, and keeps its own apples, police and wildlife.
const MPSYNC = (() => {
  const activities = new Map([
    ['race', 'Kör Coronetracet'], ['mtb', 'Cyklar i Värnamo'], ['skipbo', 'Spelar Skip-Bo'],
    ['svamp', 'Plockar kantareller'], ['birds', 'Fågelskådning'], ['boat', 'I Titanic'], ['ryds', 'Kör Ryds 460'],
    ['tractor', 'Kör traktorn'], ['ferry', 'På färjan'], ['casino', 'På Ladcasinot']
  ]);
  const messages = new Map([
    ['apple_10', 'har ätit 10 äpplen'], ['apple_25', 'åt alla 25 äpplen och klarade rundan'],
    ['barn_open', 'låste upp Urbans lada uppe på Hjärtstorp'], ['race_win', 'körde i mål i Coronetracet'],
    ['mtb_win', 'klarade cyklingen i Värnamo'], ['skipbo_win', 'vann ett parti Skip-Bo'],
    ['svamp_win', 'vann kantarellplockningen på Haganäs'], ['casino_win', 'vann stort på Ladcasinot'],
    ['birds_win', 'tävlade i fågelskådning med Urban']
  ]);
  let elk, boat, barn, say, chat, shared = false;
  let remoteBoat, remoteBarn, drivingBoat = false, drivingTractor = false, lastMotion = 0;
  let myActivity = '', wasPlaying = false, inRyds = false;
  const smashed = new Map();

  // A leg starts with the wait at the landing, then accelerates, cruises and brakes.
  // Limit peak speed on crossings too short to reach cruising speed.
  function syncFerry(run, seconds) {
    const { st, LEN, VMAX } = run;
    const acc = 0.6, dec = 0.45, wait = 20;
    const peak = Math.min(VMAX, Math.sqrt(2 * LEN / (1 / acc + 1 / dec)));
    const up = peak / acc, down = peak / dec;
    const cruise = Math.max(0, LEN / peak - (up + down) / 2);
    const leg = wait + up + cruise + down;
    const phase = seconds % (2 * leg), t = phase % leg - wait;
    st.wait = Math.max(0, -t);
    st.dir = phase < leg ? 1 : -1;
    let distance = 0;
    if (t <= 0) st.v = 0;
    else if (t < up) { st.v = acc * t; distance = st.v * t / 2; }
    else if (t < up + cruise) { st.v = peak; distance = peak * (t - up / 2); }
    else {
      const left = up + cruise + down - t;
      st.v = left * dec;
      distance = LEN - left * st.v / 2;
    }
    st.s = st.dir > 0 ? distance : LEN - distance;
  }

  // Smooth local targets each frame, snapping a distant initial placement or teleport.
  function follow(local, target, dt) {
    const f = Math.hypot(target.x - local.x, target.z - local.z) > 45 ? 1 : 1 - Math.exp(-14 * dt);
    local.x += (target.x - local.x) * f;
    local.z += (target.z - local.z) * f;
    const dh = target.h - local.h;
    local.h += Math.atan2(Math.sin(dh), Math.cos(dh)) * f;
    local.v = target.v;
    return f;
  }
  function claimBoat() {
    if (!shared || !boat?.aboard || boat.state.passenger || drivingBoat) return;
    drivingBoat = NET.world('boat_claim', boat.getSyncState());
    remoteBoat = null;
  }
  function tractorMotion() {
    const { x, z, h, v, wheel } = barn.getSyncState();
    return { x, z, h, v, wheel };
  }
  function claimTractor() {
    if (!shared || !barn?.aboard || drivingTractor) return;
    drivingTractor = NET.world('tractor_claim', tractorMotion());
    remoteBarn = null;
  }
  function release() {
    if (drivingBoat) {
      const st = boat.getSyncState();
      if (boat.state.tieBack) Object.assign(st, boat.npcHome(), { tied: true });
      NET.world('boat_leave', st);
    }
    if (drivingTractor) NET.world('tractor_leave', tractorMotion());
    drivingBoat = drivingTractor = false;
  }
  function receive(m) {
    if (m.k === 'smash') {
      smashed.set(m.id, Date.now());
      POLICE.applyRemoteSmash(m.id, m.x, m.z, elk.x, elk.z);
    } else if (m.k === 'boat' || m.k === 'boat_denied') {
      if (!boat || m.driver === NET.me) return;
      if (m.driver) {
        drivingBoat = false;
        if (boat.aboard && !boat.state.passenger) say('Du åker med i Titanic! Hoppa för att kliva ur.', 3200);
      } else if (drivingBoat) return; // still waiting for our claim
      remoteBoat = m.k === 'boat' ? m : { ...remoteBoat, driver: m.driver };
      const wasPassenger = boat.state.passenger;
      boat.applyRemote(remoteBoat, 0);
      // No position means Gösta has taken the boat back to its pole (boat-fetch.js). Only when the
      // message arrives: remoteBoat is applied every frame and may be stale once we take the boat out again.
      if (m.k === 'boat' && m.x == null && !m.driver && !boat.aboard && !boat.home()) boat.sentHome?.();
      if (wasPassenger && !boat.state.passenger && wasPlaying) {
        claimBoat();
        say('Nu kan du styra Titanic! Hoppa för att kliva ur.', 3000);
      }
    } else if (m.k === 'barn' || m.k === 'tractor_denied') {
      if (!barn || m.driver === NET.me) return;
      if (m.driver) {
        drivingTractor = false;
        if (barn.aboard) {
          barn.leave(elk); elk.drivePose = null;
          say('En annan älg kör traktorn just nu!', 2600);
        }
      } else if (drivingTractor) return;
      remoteBarn = m.k === 'barn' ? m : { ...remoteBarn, driver: m.driver };
      barn.applyRemote(remoteBarn, 0);
    }
  }
  function initWorld(world) {
    shared = true;
    smashed.clear();
    for (const id of world.smashed || []) { smashed.set(id, Date.now()); POLICE.applyRemoteSmash(id); }
    if (world.boat) receive({ ...world.boat, k: 'boat' });
    if (world.barn) receive({ ...world.barn, k: 'barn' });
    if (barn?.state.open && !world.barn?.open) NET.world('barn_open');
  }
  function reset() {
    release();
    myActivity = ''; wasPlaying = false;
    NET.setActivity('');
    closePlayers();
  }
  function restoreWorld() {
    if (!shared) return;
    if (remoteBarn) barn.applyRemote(remoteBarn, 1);
    if (remoteBoat) boat.applyRemote(remoteBoat, 1);
    for (const [id, at] of smashed) {
      if (Date.now() - at < 300000) POLICE.applyRemoteSmash(id);
      else smashed.delete(id);
    }
  }
  function onPropSmash(id, x, z) {
    if (shared && NET.world('smash', { id, x, z })) smashed.set(id, Date.now());
  }
  function tick(dt, playing, activity, away, wagon, ryds) {
    const now = performance.now();
    if (playing && wasPlaying && myActivity && activity !== myActivity) SAVE.requestSave('activity');
    wasPlaying = playing;
    myActivity = playing ? activity : '';
    NET.setActivity(myActivity);
    inRyds = !!ryds;
    if (remoteBoat && !drivingBoat) boat.applyRemote(remoteBoat, dt);
    if (remoteBarn && !drivingTractor) barn.applyRemote(remoteBarn, dt);
    if (playing) {
      if ((drivingBoat && !boat.aboard) || (drivingTractor && !barn.aboard)) release();
      claimBoat(); claimTractor();
      if (now - lastMotion >= 100) {
        if (drivingBoat) NET.world('boat', boat.getSyncState());
        if (drivingTractor) NET.world('tractor', tractorMotion());
        lastMotion = now;
      }
    }
    if (NET.online) {
      NET.send(elk, (elk.swim ? NET.F_SWIM : 0) | (elk.wasAirborne ? NET.F_AIR : 0) |
        (barn?.aboard ? NET.F_DRIVE | NET.F_SEAT : 0) | (away ? NET.F_AWAY : 0) |
        (boat?.aboard ? NET.F_BOAT : 0) | (elk.fikaT > 0 ? NET.F_FIKA : 0) | (wagon ? NET.F_WAGON : 0) | (ryds ? NET.F_BOAT | NET.F_WAGON : 0));
      if (away) NET.placeTags(null, null, 0, 0, true);
    }
    NET.update(dt);
    if (!panel.hidden && now >= nextRefresh) { refresh(); nextRefresh = now + 350; }
  }
  function separateElk(e, dt) {
    for (const [id, o] of NET.others) {
      const s = o.st;
      if (!s || s.away || Math.abs(s.y - e.y) > 1.5) continue;
      const dx = e.x - s.x, dz = e.z - s.z, d = Math.hypot(dx, dz);
      if (d >= 1.4) continue;
      const push = (1.4 - d) * Math.min(0.2, dt * 4);
      e.x += push * (d ? dx / d : id > NET.me ? -1 : 1);
      e.z += push * (d ? dz / d : 0);
    }
  }
  function event(k, o, msg) {
    if (k === 'milestone') {
      const line = messages.get(msg.m);
      if (!line || NET.isPlayerMuted(msg.n)) return;
      const time = msg.m === 'race_win' && Number.isInteger(msg.v) && msg.v > 0
        ? ' på ' + (msg.v / 1000).toFixed(2).replace('.', ',') + ' sekunder' : '';
      chat(null, o.name + ' ' + line + time + '!', 'sys');
      return;
    }
    const s = o.st;
    if (!s || s.away) return;
    const d = Math.hypot(s.x - elk.x, s.z - elk.z);
    const puff = ENG.particles.burst;
    if (k === 'bellow' && d < 110) {
      AUDIO.bellow();
      puff(s.x + Math.sin(s.h) * 1.9, s.y + 2.3, s.z + Math.cos(s.h) * 1.9, 8, [0.92, 0.96, 1], 2.5, 0.14, 0.5, -1);
    } else if ((k === 'ram' && d < 60) || (k === 'jump' && d < 80)) {
      if (k === 'ram') AUDIO.land('gravel');
      puff(s.x, s.y + 0.2, s.z, k === 'ram' ? 8 : 3, [0.68, 0.62, 0.5], 2, 0.16, 0.42, 6);
    } else if (k === 'splash' && d < 100) {
      puff(s.x, 0.1, s.z, 9, [0.8, 0.92, 1], 3.2, 0.15, 0.45, 10);
    }
  }
  function sparkle(o, now) {
    if (!o.st.fika || now < (o.nextSpark || 0)) return;
    o.nextSpark = now + 120;
    ENG.particles.burst(o.st.x, o.st.y + 1, o.st.z, 2, [1, 0.76, 0.16], 1.2, 0.1, 0.35, -1);
  }

  // Keep the same buttons while refreshing distances so a tap or keyboard focus survives.
  const panel = document.getElementById('mp-players'), pill = document.getElementById('mp-pill');
  const rows = new Map();
  let nextRefresh = 0, showMap, toggleMute, releaseMouse;
  function playersByActivity() {
    const groups = new Map();
    if (NET.online) for (const [id, o] of NET.others) {
      const act = o.st?.wagon ? 'wagon' : o.st?.ryds ? 'ryds' : o.act;
      if (!act || NET.isPlayerMuted(id)) continue;
      if (!groups.has(act)) groups.set(act, []);
      groups.get(act).push(o.name);
    }
    return groups;
  }
  function travel(o) {
    return activities.get(o.st?.boat ? 'boat' : o.st?.ryds ? 'ryds' : o.st?.drivePose ? 'tractor' : o.act === 'ferry' ? 'ferry' : '') || '';
  }
  function refresh() {
    function row(id, name, act, st, self) {
      let r = rows.get(id);
      if (!r) {
        const box = document.createElement('div');
        const add = (tag, text) => {
          const el = document.createElement(tag); el.textContent = text; box.appendChild(el); return el;
        };
        r = { box, name: add('strong', name), badge: add('span', ''), distance: add('small', '') };
        if (!self) {
          r.map = add('button', 'Visa på kartan');
          r.map.onclick = () => {
            const s = NET.others.get(id)?.st;
            if (s && !s.away) { closePlayers(); showMap(s); }
          };
          r.mute = add('button', '');
          r.mute.onclick = () => { toggleMute(id, name); refresh(); };
        }
        panel.appendChild(box); rows.set(id, r);
      }
      r.badge.textContent = activities.get(act) || (st?.away ? 'I minispel' : st?.wagon ? 'På hövagnen' : 'På Bolmsö');
      if (self) { r.distance.textContent = 'Du'; return; }
      const d = st && Math.hypot(st.x - elk.x, st.z - elk.z);
      r.distance.textContent = !st ? 'Ansluter…' : st.away ? 'I minispel' :
        d >= 1000 ? (d / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(d) + ' m';
      r.map.hidden = !st || st.away;
      r.mute.textContent = NET.isPlayerMuted(id) ? 'Avtysta' : 'Tysta';
    }
    for (const [id, r] of rows) if (id !== NET.me && !NET.others.has(id)) { r.box.remove(); rows.delete(id); }
    row(NET.me, SAVE.getState().name, inRyds ? 'ryds' : myActivity, elk, true);
    for (const [id, o] of NET.others) row(id, o.name, o.st?.ryds ? 'ryds' : o.act, o.st, false);
  }
  function closePlayers() {
    panel.hidden = true;
    pill.setAttribute('aria-expanded', 'false');
  }
  function togglePlayers() {
    if (!NET.online || !panel.hidden) return closePlayers();
    panel.hidden = false;
    pill.setAttribute('aria-expanded', 'true');
    refresh();
    releaseMouse();
  }
  function init(options) {
    ({ elk, boat, barn, say, chat, showMap, toggleMute, releaseMouse } = options);
    NET.on('event', event);
    NET.on('world_init', initWorld);
    NET.on('world', receive);
    NET.on('status', online => {
      if (online) return;
      closePlayers();
      for (const r of rows.values()) r.box.remove();
      rows.clear();
      shared = drivingBoat = drivingTractor = false;
      remoteBoat = remoteBarn = null;
      if (boat) {
        if (boat.state.passenger) boat.leave(elk);
        if (boat.state.remoteDriver) {
          boat.state.remoteDriver = null; boat.state.v = 0; boat.state.motor = false;
        }
      }
      if (barn?.tractor.remoteDriver) {
        barn.tractor.remoteDriver = null; barn.tractor.v = barn.tractor.wheel = 0;
      }
    });
    pill.onclick = togglePlayers;
    document.getElementById('mp-players-close').onclick = closePlayers;
    document.addEventListener('pointerdown', e => {
      if (!panel.hidden && !panel.contains(e.target) && !pill.contains(e.target)) closePlayers();
    }, true);
  }
  return { init, tick, syncFerry, follow, claimBoat, claimTractor, release, reset, restoreWorld, onPropSmash,
    separateElk, sparkle, travel, playersByActivity, togglePlayers, closePlayers, get playersOpen() { return !panel.hidden; } };
})();
