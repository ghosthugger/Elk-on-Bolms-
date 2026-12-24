// ============================================================================
//  The Elk of Bolmsö — Police, Wanted System, Destructible Props & Villagers
//  Defines global: POLICE
// ============================================================================

const POLICE = (() => {
  'use strict';

  const { clamp, wrapAngle, dist2 } = WORLD_SERVICES;
  const STAR_THRESH = [0, 22, 52, 100, 165, 245];

  // Escalation table indexed by wanted star level (0..5)
  const ESCALATION = [
    { cars: 0, officers: 0, rangers: 0, heli: false },
    { cars: 1, officers: 2, rangers: 0, heli: false },
    { cars: 2, officers: 3, rangers: 0, heli: false },
    { cars: 2, officers: 2, rangers: 2, heli: false },
    { cars: 3, officers: 3, rangers: 3, heli: true },
    { cars: 4, officers: 4, rangers: 4, heli: true },
  ];

  // Dependencies initialized by init()
  let models = null;
  let bldRamCd = [];
  let eng = null;
  let audio = null;
  let cb = {};

  let spatial = WORLD_SERVICES.create();
  let routing = createRoadRouting([], spatial.safeH);
  let village = createVillage({}, spatial, { burst, playAudio });

  // Entities
  let cruisers = [];
  let officers = []; // both police officers (ranger: false) and forest rangers (ranger: true)
  let darts = [];
  let heli = null;

  // Game / wanted state
  let heat = 0;
  let stars = 0;
  let maxStars = 0;
  let chaos = 0;
  let smashed = 0;
  let carsRammed = 0;
  let villagersSpooked = 0;
  let evading = false;
  let evadeTimer = 0;
  let sightTimer = 0;
  let seenByUnit = false;
  let carAlarmPos = null;
  let carAlarmTimer = 0;
  let warnMsgCd = 0;
  let arrestPct = 0;
  let busted = false;
  let tranqTimer = 0;
  let lastKnownPos = { x: 0, z: 0 };

  let spawnCarCd = 0;
  let spawnRangerCd = 0;
  let nextEntityId = 1;
  let simTime = 0;
  let camEye = [0, 12, 0];

  // Callback change tracking
  let lastCbStars = 0;
  let lastCbEvading = false;
  let lastCbArrest = -1;

  // ---------- helpers ----------
  function say(text, ms = 2500) {
    if (cb && typeof cb.onSay === 'function' && text) cb.onSay(text, ms);
  }

  function notifyStars(s, ev) {
    if (s !== lastCbStars || ev !== lastCbEvading) {
      lastCbStars = s;
      lastCbEvading = ev;
      if (cb && typeof cb.onStars === 'function') cb.onStars(s, ev);
    }
  }

  function notifyArrest(pct) {
    if (Math.abs(pct - lastCbArrest) > 0.004 || (pct === 0 && lastCbArrest !== 0) || (pct >= 1 && lastCbArrest < 1)) {
      lastCbArrest = pct;
      if (cb && typeof cb.onArrestProgress === 'function') cb.onArrestProgress(pct);
    }
  }

  function burst(x, y, z, count, col, speed, size, life, grav) {
    const e = eng || (typeof ENG !== 'undefined' ? ENG : null);
    if (e && e.particles && typeof e.particles.burst === 'function') {
      e.particles.burst(x, y, z, count, col, speed, size, life, grav);
    }
  }

  function playAudio(fnName, arg) {
    const a = audio || (typeof AUDIO !== 'undefined' ? AUDIO : null);
    if (a && typeof a[fnName] === 'function') {
      a[fnName](arg);
    }
  }

  function starsForHeat(h) {
    let s = 0;
    for (let i = 1; i < STAR_THRESH.length; i++) {
      if (h >= STAR_THRESH[i]) s = i;
    }
    return s;
  }

  function pickCruiserSpawnNode(elkX, elkZ) {
    if (routing.nodes.length === 0) return -1;

    const tryRange = (minD, maxD) => {
      const candidates = [];
      const min2 = minD * minD;
      const max2 = maxD * maxD;
      for (let i = 0; i < routing.nodes.length; i++) {
        const n = routing.nodes[i];
        if (n.edges.length === 0) continue;
        if (spatial.safeH(n.x, n.z) < 0.25) continue;
        const d2 = dist2(n.x, n.z, elkX, elkZ);
        if (d2 < min2 || d2 > max2) continue;

        let crowded = false;
        for (let c = 0; c < cruisers.length; c++) {
          if (dist2(n.x, n.z, cruisers[c].x, cruisers[c].z) < 14 * 14) {
            crowded = true;
            break;
          }
        }
        if (!crowded) candidates.push(i);
      }
      if (candidates.length === 0) return -1;
      // Prefer nodes that have a valid route to targetNode
      const routed = candidates.filter((idx) => routing.distance(idx) < 1e8);
      const pool = routed.length > 0 ? routed : candidates;
      return pool[Math.floor(Math.random() * pool.length)];
    };

    let idx = tryRange(85, 130);
    if (idx < 0) idx = tryRange(65, 175);
    if (idx < 0) idx = tryRange(40, 260);
    return idx;
  }

  // ---------- Wanted / Heat API ----------
  function addHeat(amount, reason, x, z, chaosBonus) {
    if (busted) return;
    const amt = Number.isFinite(amount) ? Math.max(0, amount) : 0;
    heat += amt;

    const addChaos = chaosBonus !== undefined ? chaosBonus : Math.round(amt * 10);
    if (addChaos > 0) chaos += addChaos;

    if (Number.isFinite(x) && Number.isFinite(z)) {
      lastKnownPos.x = x;
      lastKnownPos.z = z;
    }

    evadeTimer = 0;
    evading = false;
    sightTimer = Math.max(sightTimer, 8);

    const nextStars = starsForHeat(heat);
    if (nextStars > stars) {
      stars = nextStars;
      if (stars > maxStars) maxStars = stars;
      playAudio('starUp', stars);
      notifyStars(stars, false);
    } else if (stars > 0) {
      notifyStars(stars, false);
    } else if (heat >= 8 && warnMsgCd <= 0) {
      warnMsgCd = 3.0;
      say('Grannarna håller utkik… fortsätt bråka så kommer POLISEN!', 2200);
    }

    if (cb && typeof cb.onChaos === 'function' && (addChaos > 0 || reason)) {
      cb.onChaos(chaos, reason || '');
    }
  }

  function taxVillager(v) {
    if (!v || v.taxed) return null;
    v.taxed = true;
    burst(v.x, v.y + 1.1, v.z, 16, [0.98, 0.78, 0.25], 5.2, 0.18, 0.6, 11);
    if (cb && typeof cb.onDropLoot === 'function') {
      // Big outlaw reward: 2 bonus apples + 1 Fika Kanelbulle turbo boost!
      cb.onDropLoot('apple', v.x + 0.7, v.z + 0.5);
      cb.onDropLoot('apple', v.x - 0.7, v.z - 0.5);
      cb.onDropLoot('fika', v.x, v.z + 0.9);
    }
    return 'bundle';
  }

  // ---------- Prop Launching & Ramming ----------
  function smashProp(p, dirX, dirZ, elkSpeed) {
    const spec = p.spec;
    village.launchProp(p, dirX, dirZ, elkSpeed, true);
    if (cb && cb.onPropSmash) cb.onPropSmash(p.idx, p.x, p.z);
    let outMsg = spec.msg;
    let heatAmt = spec.heat;
    if (p.t === 'crate') {
      burst(p.x, p.y + 0.6, p.z, 10, [0.88, 0.14, 0.10], 5.6, 0.24, 0.8, 13);
      if (cb && typeof cb.onDropLoot === 'function') {
        cb.onDropLoot('apple', p.x + dirX * 1.1, p.z + dirZ * 1.1);
        cb.onDropLoot(Math.random() < 0.35 ? 'fika' : 'apple', p.x - dirZ * 1.0, p.z + dirX * 1.0);
      }
      heatAmt = 22;
      outMsg = 'Plundrade en äpplelåda! Extraäpplen rullade ut! +Efterlyst';
    }
    playAudio('smash', spec.sound);
    smashed++;
    addHeat(heatAmt, outMsg, p.x, p.z, spec.chaos);
    return stars > 0 ? outMsg : outMsg.replace(' +Efterlyst', '');   // a mailbox alone doesn't bring the police
  }

  function ram(elkX, elkZ, elkHeading, elkSpeed) {
    if (busted || !Number.isFinite(elkX) || !Number.isFinite(elkZ)) {
      return { hit: false, hitCount: 0 };
    }
    const h = Number.isFinite(elkHeading) ? elkHeading : 0;
    const sp = Number.isFinite(elkSpeed) ? elkSpeed : 0;
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    const ix = elkX + fx * 2.6;
    const iz = elkZ + fz * 2.6;
    const nx = elkX + fx * 1.1;
    const nz = elkZ + fz * 1.1;

    let hitCount = 0;
    let bestMsg = null;
    let bestPrio = -1;
    const recordMsg = (msg, prio) => {
      if (prio > bestPrio) {
        bestPrio = prio;
        bestMsg = msg;
      }
    };

    const getDir = (tx, tz) => {
      let dx = tx - elkX;
      let dz = tz - elkZ;
      const l = Math.hypot(dx, dz);
      if (l > 0.01) {
        dx = dx / l * 0.55 + fx * 0.45;
        dz = dz / l * 0.55 + fz * 0.45;
      } else {
        dx = fx;
        dz = fz;
      }
      const nl = Math.hypot(dx, dz) || 1;
      return [dx / nl, dz / nl];
    };

    // 1. Destructible props & parked cars
    for (let i = 0; i < village.props.length; i++) {
      const p = village.props[i];
      if (!p.spec.isCar) {
        if (p.state !== 'intact') continue;
        const r = 2.3 + p.spec.radius * 0.65;
        const rNear = 1.85 + p.spec.radius * 0.65;
        if (dist2(p.x, p.z, ix, iz) <= r * r || dist2(p.x, p.z, nx, nz) <= rNear * rNear) {
          const [dx, dz] = getDir(p.x, p.z);
          const msg = smashProp(p, dx, dz, sp);
          hitCount++;
          recordMsg(msg, 2);
        }
      } else {
        if (p.ramCd > 0) continue;
        const r = 2.3 + 1.85;
        if (dist2(p.x, p.z, ix, iz) <= r * r || dist2(p.x, p.z, nx, nz) <= (r - 0.3) * (r - 0.3)) {
          const [dx, dz] = getDir(p.x, p.z);
          const wasIntact = p.state === 'intact';
          p.state = 'damaged';
          p.ramCd = 1.5;
          p.dmgTilt = (Math.random() < 0.5 ? -1 : 1) * (0.05 + Math.random() * 0.04);
          p.vx += dx * 5.8;
          p.vz += dz * 5.8;
          burst(p.x - dx * 1.1, p.y + 0.9, p.z - dz * 1.1, 14, [1.0, 0.85, 0.28], 7.0, 0.18, 0.55, 14);
          burst(p.x - dx * 1.0, p.y + 1.0, p.z - dz * 1.0, 8, [0.7, 0.74, 0.78], 5.2, 0.22, 0.65, 15);
          playAudio('smash', 'car');
          playAudio('carAlarm');
          carAlarmPos = { x: p.x, z: p.z };
          carAlarmTimer = 11.0;
          if (cb && typeof cb.onCarAlarm === 'function') cb.onCarAlarm(p.x, p.z);
          if (wasIntact) carsRammed++;
          addHeat(30, 'Stångade en parkerad Volvo!', p.x, p.z, 350);
          hitCount++;
          recordMsg('Billarmet tjuter! Vargarna skräms och polisen blir distraherad!', 4);
        }
      }
    }

    // 2. Police cruisers
    for (let i = 0; i < cruisers.length; i++) {
      const c = cruisers[i];
      if (c.ramCd > 0) continue;
      const r = 2.3 + 2.05;
      if (dist2(c.x, c.z, ix, iz) <= r * r || dist2(c.x, c.z, nx, nz) <= (r - 0.25) * (r - 0.25)) {
        const [dx, dz] = getDir(c.x, c.z);
        c.ramCd = 1.4;
        c.stunT = 1.0;
        c.sp *= 0.25;
        c.shoveVx += dx * 9.5;
        c.shoveVz += dz * 9.5;
        c.roll = (Math.random() < 0.5 ? -1 : 1) * 0.22;
        burst(c.x - dx * 1.2, c.y + 0.95, c.z - dz * 1.2, 16, [1.0, 0.86, 0.28], 7.5, 0.2, 0.55, 14);
        burst(c.x, c.y + 1.4, c.z, 8, [0.25, 0.55, 1.0], 5.5, 0.18, 0.55, 13);
        playAudio('smash', 'car');
        carsRammed++;
        addHeat(35, 'Stångade en polisbil med hornen!', c.x, c.z, 400);
        hitCount++;
        recordMsg('Stångade en polisbil med hornen!', 6);
      }
    }

    // 3. Police officers & Forest rangers
    for (let i = 0; i < officers.length; i++) {
      const o = officers[i];
      if (o.ramCd > 0) continue;
      const r = 2.3 + 0.9;
      if (dist2(o.x, o.z, ix, iz) <= r * r || dist2(o.x, o.z, nx, nz) <= (r - 0.2) * (r - 0.2)) {
        const [dx, dz] = getDir(o.x, o.z);
        o.ramCd = 1.1;
        o.stunT = 2.2;
        o.kvx = dx * 10.5;
        o.kvy = 3.4;
        o.kvz = dz * 10.5;
        burst(o.x, o.y + 1.1, o.z, 10, [0.95, 0.92, 0.72], 5.0, 0.18, 0.5, 12);
        playAudio('hit');
        addHeat(30, 'Puffade en polis med hornen!', o.x, o.z, 300);
        hitCount++;
        recordMsg(
          o.ranger
            ? 'Puffade en skogvaktare med hornen! +Efterlyst'
            : 'Puffade en polis med hornen! +Efterlyst',
          5
        );
      }
    }

    // 4. Villagers
    for (let i = 0; i < village.villagers.length; i++) {
      const v = village.villagers[i];
      if (v.ramCd > 0) continue;
      const r = 2.3 + 0.85;
      if (dist2(v.x, v.z, ix, iz) <= r * r || dist2(v.x, v.z, nx, nz) <= (r - 0.2) * (r - 0.2)) {
        const [dx, dz] = getDir(v.x, v.z);
        v.ramCd = 2.0;
        if (v.state !== 'panic') villagersSpooked++;
        v.state = 'panic';
        v.panicT = 14;
        v.called = true;
        v.h = Math.atan2(dx, dz);
        burst(v.x, v.y + 1.0, v.z, 8, [0.95, 0.9, 0.7], 4.2, 0.16, 0.45, 11);
        playAudio('hit');
        const lootKind = taxVillager(v);
        addHeat(24, 'Älgskatt på en bybo!', v.x, v.z, 220);
        hitCount++;
        recordMsg(
          lootKind
            ? 'Rånade en bybo! +2 extraäpplen och fikaturbo, men polisen är larmad!'
            : 'Rusade mot en bybo! Hen ringde 112!',
          4
        );
      }
    }

    // 5. Buildings (rattling walls with 2.5s cooldown per building)
    {
      const i = SOLID.hit(spatial.buildings, ix, iz, 1.15, (b, k) => !(bldRamCd[k] > 0));
      if (i >= 0) {
        bldRamCd[i] = 2.5;
        const gy = spatial.safeH(ix, iz);
        burst(ix, gy + 1.5, iz, 12, [0.68, 0.22, 0.16], 5.2, 0.22, 0.65, 13);
        burst(ix, gy + 1.3, iz, 8, [0.84, 0.80, 0.72], 4.0, 0.26, 0.6, 8);
        playAudio('smash', 'wood');
        addHeat(12, 'Skallade en stuga!', ix, iz, 120);
        hitCount++;
        recordMsg('Skallade en stuga! Den arga ägaren ringde 112!', 1);
      }
    }

    if (bestMsg) say(bestMsg, 2600);
    return { hit: hitCount > 0, hitCount };
  }

  function checkGallopSmash(elk) {
    if (!busted) village.checkGallopSmash(elk, smashProp, say);
  }

  // ---------- Bellow ----------
  function bellow(elkX, elkZ) {
    if (busted || !Number.isFinite(elkX) || !Number.isFinite(elkZ)) return;
    let scaredAny = false;
    let taxedLoot = null;
    for (let i = 0; i < village.villagers.length; i++) {
      const v = village.villagers[i];
      const d2 = dist2(v.x, v.z, elkX, elkZ);
      if (d2 <= 28 * 28) {
        if (v.state !== 'panic') {
          v.state = 'panic';
          v.panicT = 10 + Math.random() * 5;
          v.callT = 1.4 + Math.random() * 2.2;
          v.called = false;
          villagersSpooked++;
          scaredAny = true;
        } else {
          v.panicT = Math.max(v.panicT, 10);
        }
        if (d2 <= 18 * 18 && !v.taxed) {
          taxedLoot = taxVillager(v);
          v.called = true;
          addHeat(24, 'Vrålade fram älgskatt från en bybo!', v.x, v.z, 220);
        }
      }
    }

    // Alert nearby police units to elk's exact position
    if (stars > 0) {
      let alerted = false;
      for (let i = 0; i < cruisers.length; i++) {
        if (!cruisers[i].leaving && dist2(cruisers[i].x, cruisers[i].z, elkX, elkZ) < 110 * 110) {
          alerted = true;
          break;
        }
      }
      if (!alerted) {
        for (let i = 0; i < officers.length; i++) {
          if (!officers[i].leaving && dist2(officers[i].x, officers[i].z, elkX, elkZ) < 95 * 95) {
            alerted = true;
            break;
          }
        }
      }
      if (!alerted && heli && !heli.leaving) alerted = true;

      if (alerted) {
        lastKnownPos.x = elkX;
        lastKnownPos.z = elkZ;
        evading = false;
        evadeTimer = 0;
        sightTimer = Math.max(sightTimer, 6);
        notifyStars(stars, false);
      }
    }
    if (taxedLoot) {
      say('Rånade en bybo! +2 extraäpplen och fikaturbo, men polisen är larmad!', 2800);
    } else if (scaredAny && stars === 0) {
      say('Ditt mäktiga älgvrål skrämde byborna!', 2000);
    }
  }

  // ---------- Spawning ----------
  function spawnCruiser(refPos) {
    const nodeIdx = pickCruiserSpawnNode(refPos.x, refPos.z);
    if (nodeIdx < 0) return false;
    const node = routing.nodes[nodeIdx];
    let nextIdx = routing.nextHop(nodeIdx);
    if (nextIdx < 0 || nextIdx === nodeIdx) {
      nextIdx = node.edges.length > 0 ? node.edges[0].to : nodeIdx;
    }
    const nextN = routing.nodes[nextIdx];
    const h = nextN && nextIdx !== nodeIdx
      ? Math.atan2(nextN.x - node.x, nextN.z - node.z)
      : Math.atan2(lastKnownPos.x - node.x, lastKnownPos.z - node.z);

    cruisers.push({
      id: nextEntityId++,
      x: node.x,
      y: spatial.safeH(node.x, node.z),
      z: node.z,
      h,
      sp: 10,
      steer: 0,
      wheelPh: 0,
      roll: 0,
      curNode: nodeIdx,
      nextNode: nextIdx,
      passengers: 2,
      deployCd: 0.5,
      ramCd: 0,
      stunT: 0,
      shoveVx: 0,
      shoveVz: 0,
      leaving: false,
      leaveT: 0,
    });
    return true;
  }

  function spawnOfficerAt(x, z, heading, isRanger) {
    const px = spatial.clampX(x);
    const pz = spatial.clampZ(z);
    officers.push({
      id: nextEntityId++,
      ranger: !!isRanger,
      x: px,
      y: spatial.safeH(px, pz),
      z: pz,
      h: Number.isFinite(heading) ? heading : 0,
      sp: 0,
      ph: Math.random() * 6.28,
      stunT: 0,
      ramCd: 0,
      kvx: 0,
      kvy: 0,
      kvz: 0,
      shootCd: isRanger ? (1.4 + Math.random() * 1.4) : 0,
      aimT: 0,
      flankAngle: (Math.random() - 0.5) * 2.2,
      leaving: false,
      leaveT: 0,
    });
  }

  function spawnRanger(refPos) {
    for (let attempt = 0; attempt < 22; attempt++) {
      const ang = Math.random() * Math.PI * 2;
      const d = 60 + Math.random() * 32;
      const sx = spatial.clampX(refPos.x + Math.cos(ang) * d);
      const sz = spatial.clampZ(refPos.z + Math.sin(ang) * d);
      if (dist2(sx, sz, refPos.x, refPos.z) < 52 * 52) continue;
      if (spatial.safeH(sx, sz) < 0.35) continue;
      if (spatial.isInBuilding(sx, sz, 1.5)) continue;
      spawnOfficerAt(sx, sz, Math.atan2(refPos.x - sx, refPos.z - sz), true);
      return true;
    }
    return false;
  }

  function spawnHeli(elk) {
    const ang = Math.random() * Math.PI * 2;
    const hx = elk.x + Math.cos(ang) * 145;
    const hz = elk.z + Math.sin(ang) * 145;
    const hy = Math.max(0, spatial.safeH(hx, hz)) + 28;
    heli = {
      x: hx,
      y: hy,
      z: hz,
      vx: 0,
      vz: 0,
      yaw: Math.atan2(elk.x - hx, elk.z - hz),
      pitch: 0,
      roll: 0,
      rotor: 0,
      tailRotor: 0,
      orbitAng: ang,
      spotX: lastKnownPos.x,
      spotZ: lastKnownPos.z,
      spotY: Math.max(0, spatial.safeH(lastKnownPos.x, lastKnownPos.z)),
      leaving: false,
    };
  }

  function disengageAllPolice() {
    for (let i = 0; i < cruisers.length; i++) {
      cruisers[i].leaving = true;
      cruisers[i].leaveT = 0;
    }
    for (let i = 0; i < officers.length; i++) {
      officers[i].leaving = true;
      officers[i].leaveT = 0;
    }
    if (heli) heli.leaving = true;
    darts = [];
  }

  // ---------- Per-frame Updates ----------
  function updateCruisers(dt, elk, maxOfficers) {
    const activeOfficerCount = () => {
      let n = 0;
      for (let i = 0; i < officers.length; i++) {
        if (!officers[i].ranger && !officers[i].leaving) n++;
      }
      return n;
    };

    for (let i = cruisers.length - 1; i >= 0; i--) {
      const c = cruisers[i];
      if (c.ramCd > 0) c.ramCd = Math.max(0, c.ramCd - dt);
      if (c.deployCd > 0) c.deployCd = Math.max(0, c.deployCd - dt);
      if (c.stunT > 0) c.stunT = Math.max(0, c.stunT - dt);
      c.roll *= Math.exp(-5 * dt);

      const dElk = Math.hypot(elk.x - c.x, elk.z - c.z);

      if (c.leaving) {
        c.leaveT += dt;
        if (dElk > 125 || c.leaveT > 11) {
          cruisers.splice(i, 1);
          continue;
        }
      } else if (stars > 0 && dElk > 220) {
        // Recycle very distant cruiser so reinforcements can spawn closer
        cruisers.splice(i, 1);
        continue;
      }

      // Advance along road waypoint graph
      let wpX = lastKnownPos.x;
      let wpZ = lastKnownPos.z;
      let atFinalRoadNode = false;

      if (routing.nodes.length > 0) {
        if (c.curNode < 0 || c.curNode >= routing.nodes.length) {
          c.curNode = routing.nearest(c.x, c.z, true);
        }
        if (c.nextNode < 0 || c.nextNode >= routing.nodes.length) {
          c.nextNode = c.curNode;
        }

        const nextN = routing.nodes[c.nextNode];
        if (nextN) {
          const distToNext = Math.hypot(nextN.x - c.x, nextN.z - c.z);
          if (distToNext < 6.0) {
            c.curNode = c.nextNode;
            if (c.leaving) {
              // Pick neighbor farthest from elk
              const edges = routing.nodes[c.curNode].edges;
              let bestTo = c.curNode;
              let bestD = -1;
              for (let e = 0; e < edges.length; e++) {
                const cand = routing.nodes[edges[e].to];
                const d = dist2(cand.x, cand.z, elk.x, elk.z);
                if (d > bestD) {
                  bestD = d;
                  bestTo = edges[e].to;
                }
              }
              c.nextNode = bestTo;
            } else {
              const hop = routing.nextHop(c.curNode);
              if (hop >= 0 && hop !== c.curNode) {
                c.nextNode = hop;
              } else {
                atFinalRoadNode = true;
              }
            }
          } else if (!c.leaving && c.curNode === routing.target && c.nextNode === routing.target) {
            atFinalRoadNode = true;
          }

          const destN = routing.nodes[c.nextNode];
          if (destN) {
            wpX = destN.x;
            wpZ = destN.z;
            // keep right: aim for the right-hand lane of the road towards the next node
            const lx = destN.x - c.x, lz = destN.z - c.z, ll = Math.hypot(lx, lz);
            if (ll > 6) {
              const adv = TRAFFIC.advise('pol' + i, c.x, c.z, Math.atan2(lx, lz), 'police', true);
              wpX += -lz / ll * adv.off; wpZ += lx / ll * adv.off;
            }
          }
        }
      }

      // Compute desired speed & steering
      const dx = wpX - c.x;
      const dz = wpZ - c.z;
      const dWp = Math.hypot(dx, dz);
      let wantH = dWp > 0.5 ? Math.atan2(dx, dz) : c.h;

      // Avoid colliding into other cruisers
      let blockedAhead = false;
      for (let j = 0; j < cruisers.length; j++) {
        if (i === j) continue;
        const o = cruisers[j];
        const ox2 = o.x - c.x;
        const oz2 = o.z - c.z;
        const od = Math.hypot(ox2, oz2);
        if (od < 7.5 && od > 0.01) {
          const fwdDot = (ox2 * Math.sin(c.h) + oz2 * Math.cos(c.h)) / od;
          if (fwdDot > 0.55) blockedAhead = true;
          if (od < 4.5) {
            c.x -= (ox2 / od) * (4.5 - od) * 0.25;
            c.z -= (oz2 / od) * (4.5 - od) * 0.25;
          }
        }
      }

      const dTarget = Math.hypot(lastKnownPos.x - c.x, lastKnownPos.z - c.z);
      const maxSpd = c.leaving ? 12 : (13 + stars * 1.0);
      let targetSpd = maxSpd;

      if (c.stunT > 0 || blockedAhead) {
        targetSpd = 0;
      } else if (!c.leaving) {
        if (dElk < 18 || (atFinalRoadNode && dTarget < 24) || (atFinalRoadNode && dWp < 6)) {
          targetSpd = 0;
        } else if (dElk < 26) {
          targetSpd = maxSpd * 0.45;
        }
      }

      // Slow down on tight corners
      const angDiff = wrapAngle(wantH - c.h);
      if (Math.abs(angDiff) > 0.55 && targetSpd > 0) {
        targetSpd *= Math.max(0.45, 1 - Math.abs(angDiff) * 0.32);
      }

      // Water probe ahead: cruisers NEVER enter water
      const p1x = c.x + Math.sin(c.h) * 4.0;
      const p1z = c.z + Math.cos(c.h) * 4.0;
      const p2x = c.x + Math.sin(c.h) * 7.5;
      const p2z = c.z + Math.cos(c.h) * 7.5;
      if (spatial.safeH(p1x, p1z) < 0.22 || spatial.safeH(p2x, p2z) < 0.22) {
        targetSpd = 0;
      }

      // Apply acceleration / braking
      const accel = targetSpd > c.sp ? 7.5 : 13.0;
      c.sp += clamp(targetSpd - c.sp, -accel * dt, accel * dt);
      if (c.sp < 0.05 && targetSpd === 0) c.sp = 0;

      // Smooth steering
      if (c.sp > 0.3 && c.stunT <= 0) {
        const turnRate = 2.6 * Math.min(1, c.sp / 5);
        const turnStep = clamp(angDiff, -turnRate * dt, turnRate * dt);
        c.h = wrapAngle(c.h + turnStep);
        c.steer += (clamp(angDiff * 0.7, -0.45, 0.45) - c.steer) * Math.min(1, dt * 8);
      } else {
        c.steer *= Math.exp(-6 * dt);
      }

      // Move cruiser (forward + shove)
      const moveX = (Math.sin(c.h) * c.sp + c.shoveVx) * dt;
      const moveZ = (Math.cos(c.h) * c.sp + c.shoveVz) * dt;
      let nx = spatial.clampX(c.x + moveX);
      let nz = spatial.clampZ(c.z + moveZ);

      [nx, nz] = spatial.pushOutBuildings(nx, nz, 1.35);

      if (spatial.safeH(nx, nz) >= 0.18) {
        c.x = nx;
        c.z = nz;
        c.y = spatial.safeH(c.x, c.z);
        TRAFFIC.report('pol' + i, c.x, c.z, c.h, c.sp, 'police');
      } else {
        c.sp = 0;
        c.shoveVx *= -0.2;
        c.shoveVz *= -0.2;
      }

      const shDamp = Math.exp(-6.5 * dt);
      c.shoveVx *= shDamp;
      c.shoveVz *= shDamp;
      if (Math.hypot(c.shoveVx, c.shoveVz) < 0.05) {
        c.shoveVx = c.shoveVz = 0;
      }

      c.wheelPh += (c.sp * dt) / 0.36;

      // Deploy police officers on foot when near target or stopped close by
      if (
        !c.leaving &&
        c.passengers > 0 &&
        c.deployCd <= 0 &&
        stars > 0 &&
        activeOfficerCount() < maxOfficers &&
        (dElk < 30 || dTarget < 28 || (atFinalRoadNode && c.sp < 3.5))
      ) {
        const side = c.passengers % 2 === 0 ? 1 : -1;
        const rx = Math.cos(c.h) * 1.75 * side;
        const rz = -Math.sin(c.h) * 1.75 * side;
        let oxs = c.x + rx;
        let ozs = c.z + rz;
        if (spatial.safeH(oxs, ozs) < 0.1 || spatial.isInBuilding(oxs, ozs, 0.6)) {
          oxs = c.x - rx;
          ozs = c.z - rz;
        }
        if (spatial.safeH(oxs, ozs) >= -0.2) {
          spawnOfficerAt(oxs, ozs, Math.atan2(elk.x - oxs, elk.z - ozs), false);
          c.passengers--;
          c.deployCd = 0.85;
        }
      }
    }
  }

  function updateOfficers(dt, elk) {
    for (let i = officers.length - 1; i >= 0; i--) {
      const o = officers[i];
      if (o.ramCd > 0) o.ramCd = Math.max(0, o.ramCd - dt);
      if (o.shootCd > 0) o.shootCd = Math.max(0, o.shootCd - dt);
      if (o.aimT > 0) o.aimT = Math.max(0, o.aimT - dt);

      const dElk = Math.hypot(elk.x - o.x, elk.z - o.z);

      if (o.leaving) {
        o.leaveT += dt;
        if (dElk > 95 || o.leaveT > 9) {
          officers.splice(i, 1);
          continue;
        }
      } else if (stars > 0 && dElk > 190) {
        officers.splice(i, 1);
        continue;
      }

      // Stunned / knocked back by antler ram
      if (o.stunT > 0) {
        o.stunT = Math.max(0, o.stunT - dt);
        o.kvy -= 16 * dt;
        let nx = spatial.clampX(o.x + o.kvx * dt);
        let nz = spatial.clampZ(o.z + o.kvz * dt);
        [nx, nz] = spatial.pushOutBuildings(nx, nz, 0.55);
        if (spatial.safeH(nx, nz) > -0.95) {
          o.x = nx;
          o.z = nz;
        }
        o.y += o.kvy * dt;
        const gy = spatial.safeH(o.x, o.z);
        if (o.y <= gy) {
          o.y = gy;
          o.kvy = 0;
          o.kvx *= Math.exp(-8 * dt);
          o.kvz *= Math.exp(-8 * dt);
        }
        o.sp = 0;
        continue;
      }

      // Determine chase / investigate / disengage target
      let tx, tz;
      if (o.leaving) {
        // Jog away from elk
        const dx = o.x - elk.x;
        const dz = o.z - elk.z;
        const l = Math.hypot(dx, dz) || 1;
        tx = o.x + (dx / l) * 30;
        tz = o.z + (dz / l) * 30;
      } else if (seenByUnit) {
        // Slight flanking offset so multiple officers surround the elk
        const fDist = dElk > 5 ? 1.8 : 0.4;
        tx = elk.x + Math.cos(o.flankAngle + simTime * 0.25) * fDist;
        tz = elk.z + Math.sin(o.flankAngle + simTime * 0.25) * fDist;
      } else if (carAlarmTimer > 0 && carAlarmPos && dist2(o.x, o.z, carAlarmPos.x, carAlarmPos.z) < 42 * 42) {
        tx = carAlarmPos.x + Math.cos(o.flankAngle) * 3.5;
        tz = carAlarmPos.z + Math.sin(o.flankAngle) * 3.5;
      } else {
        tx = lastKnownPos.x + Math.cos(o.flankAngle) * 3.0;
        tz = lastKnownPos.z + Math.sin(o.flankAngle) * 3.0;
      }

      let dx = tx - o.x;
      let dz = tz - o.z;
      const distT = Math.hypot(dx, dz);

      // Ranger tranquilizer dart firing
      if (
        o.ranger &&
        !o.leaving &&
        seenByUnit &&
        !busted &&
        dElk < 28 &&
        dElk > 4.2 &&
        o.shootCd <= 0 &&
        spatial.hasClearLOS(o.x, o.z, elk.x, elk.z)
      ) {
        const leadT = Math.min(0.55, dElk / 28) * 0.55;
        const aimX = elk.x + Math.sin(elk.h || 0) * (elk.sp || 0) * leadT;
        const aimZ = elk.z + Math.cos(elk.h || 0) * (elk.sp || 0) * leadT;
        const aimY = elk.y + 1.45;
        const sx = o.x;
        const sy = o.y + 1.38;
        const sz = o.z;
        const ddx = aimX - sx;
        const ddy = aimY - sy + 0.22 * (dElk / 28); // subtle arc compensation
        const ddz = aimZ - sz;
        const dl = Math.hypot(ddx, ddy, ddz) || 1;
        const dartSpd = 28;
        darts.push({
          x: sx,
          y: sy,
          z: sz,
          vx: (ddx / dl) * dartSpd,
          vy: (ddy / dl) * dartSpd,
          vz: (ddz / dl) * dartSpd,
          life: 1.9,
        });
        o.h = Math.atan2(ddx, ddz);
        o.shootCd = 3.0 + Math.random() * 0.5;
        o.aimT = 0.55;
        playAudio('dart');
      }

      // Base speed
      let maxSpd = o.leaving ? 4.2 : (o.ranger ? 8.6 : 7.5);
      const curH = spatial.safeH(o.x, o.z);
      if (curH < 0) {
        // Slowed in shallow water
        maxSpd *= clamp(1 + curH * 0.6, 0.45, 1.0);
      }

      // Slow down slightly while aiming a shot or when at destination
      if (o.aimT > 0.2) maxSpd *= 0.45;
      if (distT < 1.2 && !o.leaving) maxSpd = 0;

      // Separation from other officers
      let sepX = 0, sepZ = 0;
      for (let j = 0; j < officers.length; j++) {
        if (i === j) continue;
        const other = officers[j];
        const sx = o.x - other.x;
        const sz = o.z - other.z;
        const sd = Math.hypot(sx, sz);
        if (sd < 1.3 && sd > 0.001) {
          sepX += (sx / sd) * (1.3 - sd) * 2.5;
          sepZ += (sz / sd) * (1.3 - sd) * 2.5;
        }
      }

      if (distT > 0.1) {
        dx = dx / distT + sepX * 0.35;
        dz = dz / distT + sepZ * 0.35;
        const wantH = Math.atan2(dx, dz);
        o.h += wrapAngle(wantH - o.h) * Math.min(1, dt * 8.5);
      }

      o.sp += (maxSpd - o.sp) * Math.min(1, dt * 7);

      let nx = spatial.clampX(o.x + Math.sin(o.h) * o.sp * dt);
      let nz = spatial.clampZ(o.z + Math.cos(o.h) * o.sp * dt);

      // Push out of buildings, trees, and cars
      const prevX = o.x, prevZ = o.z;
      [nx, nz] = spatial.pushOutBuildings(nx, nz, 0.55);
      if (spatial.treeCollide) [nx, nz] = spatial.treeCollide(nx, nz);

      // Push out of cruisers
      for (let c = 0; c < cruisers.length; c++) {
        const car = cruisers[c];
        const cdx = nx - car.x;
        const cdz = nz - car.z;
        const cd = Math.hypot(cdx, cdz);
        if (cd < 2.2 && cd > 0.01) {
          nx = car.x + (cdx / cd) * 2.2;
          nz = car.z + (cdz / cd) * 2.2;
        }
      }

      // Stop at deep water (hAt < -0.9)
      const nextH = spatial.safeH(nx, nz);
      if (nextH < -0.9) {
        // Try sliding along shoreline
        const tx = -Math.cos(o.h), tz = Math.sin(o.h);
        const s1x = spatial.clampX(o.x + tx * o.sp * dt * 0.55);
        const s1z = spatial.clampZ(o.z + tz * o.sp * dt * 0.55);
        const s2x = spatial.clampX(o.x - tx * o.sp * dt * 0.55);
        const s2z = spatial.clampZ(o.z - tz * o.sp * dt * 0.55);
        const h1 = spatial.safeH(s1x, s1z);
        const h2 = spatial.safeH(s2x, s2z);
        if (h1 >= -0.9 && (h2 < -0.9 || dist2(s1x, s1z, tx, tz) < dist2(s2x, s2z, tx, tz))) {
          o.x = s1x; o.z = s1z; o.y = h1;
        } else if (h2 >= -0.9) {
          o.x = s2x; o.z = s2z; o.y = h2;
        } else {
          o.sp *= 0.5;
        }
      } else {
        o.x = nx;
        o.z = nz;
        o.y = nextH;
      }

      // If blocked by a cottage corner, nudge flank angle to sidestep smoothly
      if (o.sp > 2 && Math.hypot(o.x - prevX, o.z - prevZ) < o.sp * dt * 0.25) {
        o.flankAngle += 1.2 * dt;
      }

      o.ph += o.sp * dt * 2.15;
    }
  }

  function updateDarts(dt, elk) {
    for (let i = darts.length - 1; i >= 0; i--) {
      const d = darts[i];
      d.life -= dt;
      if (d.life <= 0) {
        darts.splice(i, 1);
        continue;
      }
      d.vy -= 2.0 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;

      // Hit ground or building
      if (d.y < spatial.safeH(d.x, d.z) || spatial.isInBuilding(d.x, d.z, -0.1)) {
        darts.splice(i, 1);
        continue;
      }

      // Hit elk within 1.4m
      const hDist = Math.hypot(d.x - elk.x, d.z - elk.z);
      const vDist = Math.abs(d.y - (elk.y + 1.45));
      if (hDist < 1.4 && vDist < 1.65) {
        darts.splice(i, 1);
        tranqTimer = 2.5;
        playAudio('hit');
        burst(elk.x, elk.y + 1.5, elk.z, 16, [0.28, 0.95, 0.72], 4.8, 0.2, 0.6, 8);
        say('Träffad av en bedövningspil! Sicksacka för att undvika dem!', 2100);
      }
    }
  }

  function updateHeli(dt, elk) {
    if (!heli) return;
    heli.rotor += dt * 28;
    heli.tailRotor += dt * 44;

    if (heli.leaving) {
      const dx = heli.x - elk.x;
      const dz = heli.z - elk.z;
      const l = Math.hypot(dx, dz) || 1;
      const vx = (dx / l) * 28;
      const vz = (dz / l) * 28;
      heli.x += vx * dt;
      heli.z += vz * dt;
      heli.y += 6 * dt;
      heli.yaw += wrapAngle(Math.atan2(vx, vz) - heli.yaw) * Math.min(1, dt * 3);
      heli.pitch += (0.14 - heli.pitch) * Math.min(1, dt * 3);
      heli.roll *= Math.exp(-3 * dt);
      if (l > 230) heli = null;
      return;
    }

    const focusX = seenByUnit ? elk.x : lastKnownPos.x;
    const focusZ = seenByUnit ? elk.z : lastKnownPos.z;
    const orbitR = stars >= 5 ? 17 : 23;
    const angSpeed = stars >= 5 ? 0.52 : 0.42;
    heli.orbitAng += angSpeed * dt;

    const wantX = focusX + Math.cos(heli.orbitAng) * orbitR;
    const wantZ = focusZ + Math.sin(heli.orbitAng) * orbitR;
    const wantY = Math.max(0, spatial.safeH(heli.x, heli.z)) + 26;

    const ax = (wantX - heli.x) * 1.4;
    const az = (wantZ - heli.z) * 1.4;
    heli.vx += (clamp(ax, -22, 22) - heli.vx) * Math.min(1, dt * 2.5);
    heli.vz += (clamp(az, -22, 22) - heli.vz) * Math.min(1, dt * 2.5);
    heli.x += heli.vx * dt;
    heli.z += heli.vz * dt;
    heli.y += (wantY - heli.y) * Math.min(1, dt * 2.2);

    const spd = Math.hypot(heli.vx, heli.vz);
    if (spd > 1) {
      const wantYaw = Math.atan2(heli.vx, heli.vz);
      const yd = wrapAngle(wantYaw - heli.yaw);
      heli.yaw = wrapAngle(heli.yaw + yd * Math.min(1, dt * 3.0));
      heli.roll += (clamp(-yd * 0.55, -0.35, 0.35) - heli.roll) * Math.min(1, dt * 4);
      heli.pitch += (clamp(spd * 0.012, 0, 0.22) - heli.pitch) * Math.min(1, dt * 4);
    }

    // Searchlight tracking / sweeping
    let targetSpotX, targetSpotZ;
    if (seenByUnit) {
      targetSpotX = elk.x;
      targetSpotZ = elk.z;
    } else {
      // Sweeping search pattern around lastKnownPos
      targetSpotX = lastKnownPos.x + Math.sin(simTime * 0.75) * 18;
      targetSpotZ = lastKnownPos.z + Math.cos(simTime * 0.52) * 18;
    }
    const trackRate = stars >= 5 ? 2.8 : 1.9;
    heli.spotX += (targetSpotX - heli.spotX) * Math.min(1, dt * trackRate);
    heli.spotZ += (targetSpotZ - heli.spotZ) * Math.min(1, dt * trackRate);
    heli.spotY = Math.max(0, spatial.safeH(heli.spotX, heli.spotZ));
  }

  // ---------- Main Update ----------
  function update(dtRaw, elk, eye) {
    const dt = clamp(Number.isFinite(dtRaw) ? dtRaw : 0, 0, 0.1);
    simTime += dt;
    if (Array.isArray(eye) && eye.length >= 3) {
      camEye = [eye[0], eye[1], eye[2]];
    }

    for (let i = 0; i < bldRamCd.length; i++) {
      if (bldRamCd[i] > 0) bldRamCd[i] = Math.max(0, bldRamCd[i] - dt);
    }

    if (tranqTimer > 0) tranqTimer = Math.max(0, tranqTimer - dt);
    if (sightTimer > 0) sightTimer = Math.max(0, sightTimer - dt);
    if (spawnCarCd > 0) spawnCarCd = Math.max(0, spawnCarCd - dt);
    if (spawnRangerCd > 0) spawnRangerCd = Math.max(0, spawnRangerCd - dt);
    if (carAlarmTimer > 0) carAlarmTimer = Math.max(0, carAlarmTimer - dt);
    if (warnMsgCd > 0) warnMsgCd = Math.max(0, warnMsgCd - dt);
    // Slowly cool down low warning heat when below 1 star so accidental single bumps never trap you
    if (stars === 0 && heat > 0) heat = Math.max(0, heat - dt * 1.8);

    const safeElk = elk && Number.isFinite(elk.x) && Number.isFinite(elk.z)
      ? elk
      : { x: 0, y: 0, z: 0, gy: 0, h: 0, sp: 0, swim: false };

    village.updateProps(dt);
    checkGallopSmash(safeElk);
    village.updateVillagers(dt, safeElk);

    // Police escalation & spawning when wanted
    const esc = ESCALATION[clamp(stars, 0, 5)];
    if (stars > 0 && !busted) {
      const spawnRef = seenByUnit ? safeElk : lastKnownPos;
      routing.routeTo(lastKnownPos.x, lastKnownPos.z);

      let activeCars = 0;
      for (let i = 0; i < cruisers.length; i++) {
        if (!cruisers[i].leaving) activeCars++;
      }
      if (activeCars < esc.cars && spawnCarCd <= 0) {
        if (spawnCruiser(spawnRef)) {
          spawnCarCd = 2.6;
        } else {
          spawnCarCd = 1.5;
        }
      }

      let activeRangers = 0;
      for (let i = 0; i < officers.length; i++) {
        if (officers[i].ranger && !officers[i].leaving) activeRangers++;
      }
      if (activeRangers < esc.rangers && spawnRangerCd <= 0) {
        if (spawnRanger(spawnRef)) {
          spawnRangerCd = 3.0;
        } else {
          spawnRangerCd = 1.5;
        }
      }

      if (esc.heli && (!heli || heli.leaving)) {
        spawnHeli(spawnRef);
      }
    }

    updateCruisers(dt, safeElk, esc.officers);
    updateOfficers(dt, safeElk);
    updateDarts(dt, safeElk);
    updateHeli(dt, safeElk);

    // Directional GTA Spotting & Clear Evasion (Woods 2×, Lake 1.8×)
    seenByUnit = false;
    const inWoods = spatial.isInThickForest(safeElk.x, safeElk.z);
    const inLake = !!(safeElk.swim || spatial.safeH(safeElk.x, safeElk.z) < -0.5);
    const escapeTime = 12 + stars * 2.5;
    let escapeRate = 1.0;

    function canUnitSee(ux, uz, uh, fwdRange, rearRange) {
      const dx = safeElk.x - ux, dz = safeElk.z - uz;
      const d = Math.hypot(dx, dz);
      if (d <= rearRange) return true;
      if (d > fwdRange) return false;
      const fx = Math.sin(uh), fz = Math.cos(uh);
      const dot = (dx * fx + dz * fz) / (d || 1);
      return dot > 0.34; // ~±70 deg forward vision cone
    }

    if (stars > 0 && !busted) {
      const concealed = inWoods || inLake;
      const offFwd = concealed ? 21 : 36;
      const offRear = concealed ? 9 : 14;
      const carFwd = concealed ? 24 : 44;
      const carRear = concealed ? 10 : 15;

      for (let i = 0; i < officers.length; i++) {
        const o = officers[i];
        if (o.leaving || o.stunT > 0) continue;
        if (canUnitSee(o.x, o.z, o.h, offFwd, offRear)) {
          seenByUnit = true;
          break;
        }
      }
      if (!seenByUnit) {
        for (let i = 0; i < cruisers.length; i++) {
          const c = cruisers[i];
          if (c.leaving) continue;
          if (canUnitSee(c.x, c.z, c.h, carFwd, carRear)) {
            seenByUnit = true;
            break;
          }
        }
      }
      if (!seenByUnit && heli && !heli.leaving) {
        if (dist2(heli.spotX, heli.spotZ, safeElk.x, safeElk.z) <= 10.5 * 10.5) {
          seenByUnit = true;
        }
      }

      if (seenByUnit) {
        evading = false;
        evadeTimer = 0;
        lastKnownPos.x = safeElk.x;
        lastKnownPos.z = safeElk.z;
        notifyStars(stars, false);
      } else if (sightTimer > 0) {
        evading = false;
        evadeTimer = 0;
        notifyStars(stars, false);
      } else {
        evading = true;
        escapeRate = inWoods ? 2.0 : (inLake ? 1.8 : 1.0);
        evadeTimer += dt * escapeRate;
        notifyStars(stars, true);

        if (evadeTimer >= escapeTime) {
          stars = 0;
          heat = 0;
          evading = false;
          evadeTimer = 0;
          arrestPct = 0;
          disengageAllPolice();
          playAudio('escaped');
          say('UNDKOMMEN! Polisen har tappat spåret.', 3200);
          notifyStars(0, false);
          notifyArrest(0);
        }
      }
    }

    // Arrest ("BUSTED") meter
    if (stars > 0 && !busted) {
      let closeOfficers = 0;
      for (let i = 0; i < officers.length; i++) {
        const o = officers[i];
        if (o.leaving || o.stunT > 0) continue;
        if (dist2(o.x, o.z, safeElk.x, safeElk.z) <= 2.8 * 2.8) {
          closeOfficers++;
        }
      }

      if (closeOfficers > 0 && ((safeElk.sp || 0) < 8.5 || tranqTimer > 0)) {
        const mult = 1 + (closeOfficers - 1) * 0.45;
        arrestPct = Math.min(1, arrestPct + (dt / 1.45) * mult);
      } else {
        arrestPct = Math.max(0, arrestPct - dt * 0.7);
      }
      notifyArrest(arrestPct);

      if (arrestPct >= 1) {
        busted = true;
        playAudio('busted');
        if (cb && typeof cb.onBusted === 'function') {
          cb.onBusted(getStats());
        }
      }
    } else if (!busted && arrestPct > 0) {
      arrestPct = Math.max(0, arrestPct - dt * 1.2);
      notifyArrest(arrestPct);
    }

    // Compute audio & shader spotlight return info
    let nearestSirenDist = 9999;
    let activeCruiserCount = 0;
    for (let i = 0; i < cruisers.length; i++) {
      const c = cruisers[i];
      if (c.leaving) continue;
      activeCruiserCount++;
      const d = Math.hypot(c.x - safeElk.x, c.z - safeElk.z);
      if (d < nearestSirenDist) nearestSirenDist = d;
    }

    let spotPos = [0, 100, 0];
    let spotDir = [0, -1, 0];
    let spotOn = 0;
    let heliDist = 9999;
    let heliActive = false;

    if (heli) {
      heliDist = Math.hypot(heli.x - safeElk.x, heli.z - safeElk.z);
      heliActive = !heli.leaving;
      if (!heli.leaving) {
        // Under-nose searchlight gimbal pod at local (0, -0.66, 1.76)
        const sx = heli.x + Math.sin(heli.yaw) * 1.76;
        const sy = heli.y - 0.66;
        const sz = heli.z + Math.cos(heli.yaw) * 1.76;
        const dx = heli.spotX - sx;
        const dy = heli.spotY - sy;
        const dz = heli.spotZ - sz;
        const dl = Math.hypot(dx, dy, dz) || 1;
        spotPos = [sx, sy, sz];
        spotDir = [dx / dl, dy / dl, dz / dl];
        spotOn = 1;
      }
    }

    return {
      tranqSlow: tranqTimer > 0 ? 0.45 : 1,
      spotPos,
      spotDir,
      spotOn,
      arrestPct,
      nearestSirenDist,
      sirenActive: stars > 0 && activeCruiserCount > 0,
      heliDist,
      heliActive,
      stars,
      heat,
      evading,
      seen: seenByUnit,
      sightTimer,
      escapePct: stars > 0 && evading ? clamp(evadeTimer / escapeTime, 0, 1) : 0,
      escapeRemaining: stars > 0 && evading ? Math.max(0, (escapeTime - evadeTimer) / escapeRate) : 0,
      escapeMode: inWoods ? 'woods' : (inLake ? 'lake' : 'open'),
      inWoods,
    };
  }

  function draw(E, T) {
    const renderer = E || eng || (typeof ENG !== 'undefined' ? ENG : null);
    const M = models || (typeof MODELS !== 'undefined' ? MODELS : null);
    if (!renderer || !M) return;
    drawPolice(renderer, M, Number.isFinite(T) ? T : simTime, camEye, spatial.safeH, {
      props: village.props, villagers: village.villagers, cruisers, officers, darts, heli,
    });
  }

  // ---------- Elk Collision Against Cars & Intact Props ----------
  function collide(nx, nz) {
    const P = village.collide(nx, nz);
    let [x, z] = P;

    // Active police cruisers (OBB push-out)
    for (let i = 0; i < cruisers.length; i++) {
      const car = cruisers[i];
      if (SOLID.pushYawBox(car.x, car.z, 1.65, 2.85, car.h, x, z, P)) { x = P[0]; z = P[1]; }
    }

    return P;
  }

  // ---------- Viking Sanctuary Instant Escape ----------
  function trySanctuary(elkX, elkZ, sanctuaries) {
    if (stars <= 0 || busted || !sanctuaries || !sanctuaries.length) return false;
    for (let i = 0; i < sanctuaries.length; i++) {
      const s = sanctuaries[i];
      if (dist2(elkX, elkZ, s.x, s.z) < 7.8 * 7.8) {
        // Only works if no active officer is right on top of you (< 16m)
        let tooClose = false;
        for (let k = 0; k < officers.length; k++) {
          const o = officers[k];
          if (!o.leaving && o.stunT <= 0 && dist2(o.x, o.z, elkX, elkZ) < 16 * 16) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) return false;
        stars = 0;
        heat = 0;
        evading = false;
        evadeTimer = 0;
        sightTimer = 0;
        arrestPct = 0;
        disengageAllPolice();
        playAudio('sanctuary');
        burst(elkX, spatial.safeH(elkX, elkZ) + 1.5, elkZ, 18, [0.35, 0.88, 0.56], 5.5, 0.2, 0.85, 4);
        say('FRISTAD! Skeppssättningens urgamla stenar dolde dina spår. Inte längre efterlyst!', 3400);
        notifyStars(0, false);
        notifyArrest(0);
        return true;
      }
    }
    return false;
  }

  // ---------- Queries & Lifecycle ----------
  function getMinimapEntities() {
    const cars = [];
    for (let i = 0; i < cruisers.length; i++) {
      const c = cruisers[i];
      if (!c.leaving) cars.push({ x: c.x, z: c.z, h: c.h });
    }
    const offs = [];
    for (let i = 0; i < officers.length; i++) {
      const o = officers[i];
      if (!o.leaving) offs.push({ x: o.x, z: o.z, h: o.h, ranger: o.ranger });
    }
    const vils = [];
    for (let i = 0; i < village.villagers.length; i++) {
      const v = village.villagers[i];
      if (!v.taxed) vils.push({ x: v.x, z: v.z });
    }
    return {
      cars,
      officers: offs,
      heli: heli && !heli.leaving ? { x: heli.x, z: heli.z, spotX: heli.spotX, spotZ: heli.spotZ } : null,
      alarm: carAlarmTimer > 0 && carAlarmPos ? { x: carAlarmPos.x, z: carAlarmPos.z } : null,
      villagers: vils,
    };
  }

  function getStats() {
    return {
      stars,
      maxStars,
      chaos,
      smashed,
      carsRammed,
      villagersSpooked,
      evading,
      arrestPct,
      busted,
    };
  }

  function reset() {
    heat = 0;
    stars = 0;
    maxStars = 0;
    chaos = 0;
    smashed = 0;
    carsRammed = 0;
    villagersSpooked = 0;
    evading = false;
    evadeTimer = 0;
    sightTimer = 0;
    seenByUnit = false;
    arrestPct = 0;
    busted = false;
    tranqTimer = 0;
    spawnCarCd = 0;
    spawnRangerCd = 0;
    lastKnownPos = { x: 0, z: 0 };
    routing.reset();

    cruisers = [];
    officers = [];
    darts = [];
    heli = null;

    for (let i = 0; i < bldRamCd.length; i++) bldRamCd[i] = 0;

    village.reset();
    carAlarmPos = null;
    carAlarmTimer = 0;
    warnMsgCd = 0;

    lastCbStars = -1;
    lastCbEvading = false;
    lastCbArrest = -1;
    notifyStars(0, false);
    notifyArrest(0);
  }

  function init(worldObj, modelsObj, hAtFn, bldColliders, treeCollideFn, engObj, audioObj, callbacks) {
    const world = worldObj || {};
    models = modelsObj || null;
    eng = engObj || null;
    audio = audioObj || null;
    cb = callbacks || {};

    spatial = WORLD_SERVICES.create(world, hAtFn, bldColliders, treeCollideFn);
    bldRamCd = new Float32Array(spatial.buildings.length);
    routing = createRoadRouting(world.roads, spatial.safeH);
    village = createVillage(world, spatial, {
      burst, playAudio,
      // A call can change the wanted level before the next villager reacts.
      get stars() { return stars; },
      get heat() { return heat; },
      onSpook() { villagersSpooked++; },
      onCall(elk) {
        addHeat(15, '112 Call', elk.x, elk.z, 120);
        say('En panikslagen bybo ringde 112!', 2400);
      },
    });
    reset();
  }

  return {
    init,
    reset,
    addHeat,
    ram,
    bellow,
    checkGallopSmash,
    update,
    draw,
    collide,
    trySanctuary,
    hasNearbyVillager: (...args) => village.hasNearbyVillager(...args),
    getMinimapEntities,
    getStats,
    applyRemoteSmash: (...args) => village.applyRemoteSmash(...args),
    propsState: () => village.props.map(({ idx, t, state }) => ({ idx, t, state })),
  };
})();
