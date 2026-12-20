// Destructible props, parked cars and villagers. Police owns the consequences
// of local interactions; remote smashes only affect the simulation and effects.
function createVillage(world, spatial, events) {
  'use strict';
  const { dist2, wrapAngle } = WORLD_SERVICES;
  const { safeH, clampX, clampZ, isInBuilding, pushOutBuildings, treeCollide } = spatial;
  const { burst, playAudio } = events;
  const props = [];
  const villagers = [];

  const PROP_SPECS = {
    mailbox: {
      radius: 0.45,
      collidable: true,
      gallopSmash: true,
      isCar: false,
      heat: 12,
      chaos: 120,
      sound: 'metal',
      debris: [0.95, 0.85, 0.2],
      msg: 'Krossade en brevlåda! +Efterlyst',
      comY: 0.7,
    },
    fence: {
      radius: 1.05,
      collidable: true,
      gallopSmash: true,
      isCar: false,
      heat: 10,
      chaos: 100,
      sound: 'wood',
      debris: [0.62, 0.18, 0.14],
      msg: 'Spräckte en småländsk gärdesgård!',
      comY: 0.55,
    },
    trash: {
      radius: 0.55,
      collidable: true,
      gallopSmash: true,
      isCar: false,
      heat: 12,
      chaos: 130,
      sound: 'metal',
      debris: [0.22, 0.48, 0.26],
      msg: 'Vräkte omkull en soptunna!',
      comY: 0.55,
    },
    table: {
      radius: 1.05,
      collidable: true,
      gallopSmash: true,
      isCar: false,
      heat: 15,
      chaos: 180,
      sound: 'wood',
      debris: [0.64, 0.46, 0.28],
      msg: 'Vände upp och ner på ett picknickbord!',
      comY: 0.5,
    },
    sign: {
      radius: 0.45,
      collidable: true,
      gallopSmash: true,
      isCar: false,
      heat: 16,
      chaos: 200,
      sound: 'metal',
      debris: [0.96, 0.8, 0.12],
      msg: 'Knockade en varningsskylt för älg! Ironiskt.',
      comY: 1.0,
    },
    crate: {
      radius: 0.6,
      collidable: true,
      gallopSmash: true,
      isCar: false,
      heat: 12,
      chaos: 150,
      sound: 'wood',
      debris: [0.74, 0.52, 0.26],
      msg: 'Spred ut en äpplelåda!',
      comY: 0.45,
    },
    car: {
      radius: 2.0,
      hw: 1.08,
      hd: 2.35,
      collidable: true,
      gallopSmash: false,
      isCar: true,
      heat: 28,
      chaos: 350,
      sound: 'car',
      debris: [0.98, 0.82, 0.28],
      msg: 'Stångade en parkerad Volvo! Polisen larmad!',
      comY: 0.75,
    },
  };

  const VILLAGER_TINTS = [
    [0.86, 0.34, 0.28],
    [0.28, 0.52, 0.78],
    [0.88, 0.72, 0.26],
    [0.34, 0.62, 0.40],
    [0.72, 0.42, 0.62],
    [0.85, 0.52, 0.28],
    [0.42, 0.66, 0.68],
    [0.78, 0.76, 0.68],
  ];

  // ---------- Entity Initialization ----------
  function initProps() {
    const src = world && Array.isArray(world.props) ? world.props : [];
    for (let i = 0; i < src.length; i++) {
      const p = src[i];
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
      const spec = PROP_SPECS[p.t] || PROP_SPECS.crate;
      const gy = safeH(p.x, p.z);
      const r = Number.isFinite(p.r) ? p.r : 0;
      props.push({
        idx: i,
        t: p.t,
        spec,
        origX: p.x,
        origZ: p.z,
        origY: gy,
        origR: r,
        col: Array.isArray(p.col) && p.col.length >= 3 ? p.col : null,
        x: p.x,
        y: gy,
        z: p.z,
        rx: 0,
        ry: r,
        rz: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        state: 'intact', // 'intact' | 'flying' | 'settled' | 'damaged'
        ramCd: 0,
        dmgTilt: 0,
      });
    }
  }

  function initVillagers() {
    const src = world && Array.isArray(world.npcs) ? world.npcs : [];
    for (let i = 0; i < src.length; i++) {
      const n = src[i];
      if (!n || !Number.isFinite(n.x) || !Number.isFinite(n.z)) continue;
      const hx = Number.isFinite(n.homeX) ? n.homeX : n.x;
      const hz = Number.isFinite(n.homeZ) ? n.homeZ : n.z;
      const r = Number.isFinite(n.r) ? n.r : 0;
      villagers.push({
        id: i + 1,
        origX: n.x,
        origZ: n.z,
        origR: r,
        homeX: hx,
        homeZ: hz,
        x: n.x,
        y: safeH(n.x, n.z),
        z: n.z,
        h: r,
        sp: 0,
        ph: Math.random() * 6.28,
        state: 'stroll', // 'stroll' | 'panic'
        waitT: 1 + Math.random() * 3.5,
        targetX: hx,
        targetZ: hz,
        panicT: 0,
        callT: 0,
        called: false,
        taxed: false,
        ramCd: 0,
        tint: VILLAGER_TINTS[i % VILLAGER_TINTS.length],
      });
    }
  }

  function hasNearbyVillager(x, z, radius = 36) {
    const r2 = radius * radius;
    for (let i = 0; i < villagers.length; i++) {
      if (dist2(villagers[i].x, villagers[i].z, x, z) <= r2) return true;
    }
    return false;
  }

  // Purely visual launch. Only a local ram can award loot, chaos or police heat.
  function launchProp(p, dirX, dirZ, elkSpeed, debris) {
    p.state = 'flying';
    const spd = 8.5 + Math.min(10, (elkSpeed || 0) * 0.65) + Math.random() * 3.0;
    const spread = (Math.random() - 0.5) * 0.45;
    const cs = Math.cos(spread), sn = Math.sin(spread);
    const vx = (dirX * cs - dirZ * sn) * spd;
    const vz = (dirX * sn + dirZ * cs) * spd;
    p.vx = vx;
    p.vy = 5.2 + Math.random() * 3.4;
    p.vz = vz;
    p.vrx = (Math.random() < 0.5 ? -1 : 1) * (5 + Math.random() * 6);
    p.vry = (Math.random() - 0.5) * 10;
    p.vrz = (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 6);

    if (debris) burst(p.x, p.y + p.spec.comY, p.z, 13, p.spec.debris, 6.2, 0.22, 0.7, 14);
  }
  function applyRemoteSmash(idx, fromX, fromZ, elkX, elkZ) {
    const p = props[idx]?.idx === idx ? props[idx] : props.find(q => q.idx === idx);
    if (!p || p.state !== 'intact' || p.spec.isCar) return;
    if (elkX === undefined) { p.state = 'settled'; p.rz = Math.PI / 2; return; }
    const dist = Math.hypot(p.x - elkX, p.z - elkZ);
    const dx = p.x - (fromX ?? p.x), dz = p.z - (fromZ ?? p.z), len = Math.hypot(dx, dz);
    launchProp(p, len ? dx / len : Math.sin(p.ry), len ? dz / len : Math.cos(p.ry), 8, dist < 160);
    if (dist < 90) playAudio('smash', p.spec.sound);
  }

  // Auto-smash light props when galloping at full speed right into them
  function checkGallopSmash(elk, smashProp, say) {
    if (!elk || elk.swim || (elk.sp || 0) <= 10.5) return;
    const fx = Math.sin(elk.h || 0);
    const fz = Math.cos(elk.h || 0);
    const nx = elk.x + fx * 1.25;
    const nz = elk.z + fz * 1.25;
    let firstMsg = null;

    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      if (p.state !== 'intact' || !p.spec.gallopSmash) continue;
      const r = 1.25 + p.spec.radius;
      if (dist2(p.x, p.z, nx, nz) <= r * r || dist2(p.x, p.z, elk.x, elk.z) <= (r - 0.1) * (r - 0.1)) {
        let dx = p.x - elk.x;
        let dz = p.z - elk.z;
        const l = Math.hypot(dx, dz) || 1;
        dx = dx / l * 0.45 + fx * 0.55;
        dz = dz / l * 0.45 + fz * 0.55;
        const nl = Math.hypot(dx, dz) || 1;
        const msg = smashProp(p, dx / nl, dz / nl, elk.sp);
        if (!firstMsg) firstMsg = msg;
      }
    }
    if (firstMsg) say(firstMsg, 2200);
  }

  function collide(nx, nz) {
    let x = Number.isFinite(nx) ? nx : 0;
    let z = Number.isFinite(nz) ? nz : 0;
    const P = [x, z];

    // Parked cars & intact props
    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      if (!p.spec.collidable) continue;

      if (p.spec.isCar) {
        // Oriented bounding box push-out for parked Volvos
        if (SOLID.pushYawBox(p.x, p.z, (p.spec.hw || 1.08) + 0.6, (p.spec.hd || 2.35) + 0.6, p.ry, x, z, P)) { x = P[0]; z = P[1]; }
      } else if (p.state === 'intact') {
        // Light circle collision for intact props (tables/fences/crates/etc.)
        if (SOLID.pushCircle(p.x, p.z, p.spec.radius + 0.45, x, z, P)) { x = P[0]; z = P[1]; }
      }
    }

    return P;
  }

  function updateProps(dt) {
    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      if (p.ramCd > 0) p.ramCd = Math.max(0, p.ramCd - dt);

      if (p.state === 'flying') {
        p.vy -= 18 * dt;
        p.x = clampX(p.x + p.vx * dt);
        p.y += p.vy * dt;
        p.z = clampZ(p.z + p.vz * dt);
        p.rx += p.vrx * dt;
        p.ry += p.vry * dt;
        p.rz += p.vrz * dt;

        const gy = safeH(p.x, p.z);
        if (p.y <= gy) {
          p.y = gy;
          if (gy < -0.25) {
            // Splashed into Lake Bolmen
            burst(p.x, 0.1, p.z, 10, [0.78, 0.88, 0.96], 4.5, 0.25, 0.65, 11);
            p.vx *= 0.2;
            p.vz *= 0.2;
            p.vy = 0;
            p.vrx *= 0.1;
            p.vry *= 0.1;
            p.vrz *= 0.1;
            p.state = 'settled';
          } else {
            p.vy = -p.vy * 0.34;
            p.vx *= 0.56;
            p.vz *= 0.56;
            p.vrx *= 0.52;
            p.vry *= 0.52;
            p.vrz *= 0.52;
            if (Math.abs(p.vy) < 0.85 && Math.hypot(p.vx, p.vz) < 0.7) {
              p.vx = p.vy = p.vz = p.vrx = p.vry = p.vrz = 0;
              p.state = 'settled';
            }
          }
        }
      } else if (p.spec.isCar && (Math.abs(p.vx) > 0.02 || Math.abs(p.vz) > 0.02)) {
        const nx = clampX(p.x + p.vx * dt);
        const nz = clampZ(p.z + p.vz * dt);
        if (safeH(nx, nz) > 0.15 && !isInBuilding(nx, nz, 1.2)) {
          p.x = nx;
          p.z = nz;
          p.y = safeH(p.x, p.z);
        } else {
          p.vx *= -0.25;
          p.vz *= -0.25;
        }
        const damp = Math.exp(-7.5 * dt);
        p.vx *= damp;
        p.vz *= damp;
        if (Math.hypot(p.vx, p.vz) < 0.05) {
          p.vx = p.vz = 0;
        }
      }
    }
  }

  function updateVillagers(dt, elk) {
    for (let i = 0; i < villagers.length; i++) {
      const v = villagers[i];
      if (v.ramCd > 0) v.ramCd = Math.max(0, v.ramCd - dt);

      const d2Elk = dist2(v.x, v.z, elk.x, elk.z);

      // Startle villagers if the elk charges very close or is already heavily wanted. They only ring 112 if the
      // elk has been up to mischief (it is wanted, or there is still heat from something it just did): an elk that
      // only trots or gallops past, doing no harm, makes them jump aside but never brings the police (rule 7).
      if (v.state === 'stroll') {
        const spookR = events.stars >= 2 ? 12 : (elk.sp > 7.5 ? 8.5 : 4.5);
        if (d2Elk < spookR * spookR && (elk.sp > 3.5 || events.stars >= 2)) {
          v.state = 'panic';
          v.panicT = 10 + Math.random() * 4;
          v.callT = 1.6 + Math.random() * 2.0;
          v.called = !(events.stars > 0 || events.heat > 0);
          events.onSpook();
        }
      }

      if (v.state === 'panic') {
        v.panicT -= dt;
        if (!v.called) {
          v.callT -= dt;
          if (v.callT <= 0) {
            v.called = true;
            events.onCall(elk);
          }
        }

        // Run away from elk
        let rx = v.x - elk.x;
        let rz = v.z - elk.z;
        const rl = Math.hypot(rx, rz);
        if (rl > 0.01) {
          rx /= rl;
          rz /= rl;
        } else {
          rx = Math.sin(v.h);
          rz = Math.cos(v.h);
        }

        // Avoid lake water when fleeing
        const probeX = v.x + rx * 3.0;
        const probeZ = v.z + rz * 3.0;
        if (safeH(probeX, probeZ) < 0.25) {
          // Turn tangent toward home/inland
          const tx = -rz, tz = rx;
          if (safeH(v.x + tx * 3, v.z + tz * 3) > safeH(v.x - tx * 3, v.z - tz * 3)) {
            rx = tx; rz = tz;
          } else {
            rx = -tx; rz = -tz;
          }
        }

        const wantH = Math.atan2(rx, rz);
        v.h += wrapAngle(wantH - v.h) * Math.min(1, dt * 8);
        v.sp += (4.8 - v.sp) * Math.min(1, dt * 6);

        let nx = clampX(v.x + Math.sin(v.h) * v.sp * dt);
        let nz = clampZ(v.z + Math.cos(v.h) * v.sp * dt);
        [nx, nz] = pushOutBuildings(nx, nz, 0.5);
        if (treeCollide) [nx, nz] = treeCollide(nx, nz);

        if (safeH(nx, nz) > 0.15) {
          v.x = nx;
          v.z = nz;
          v.y = safeH(v.x, v.z);
        } else {
          v.h += 1.4 * dt;
        }
        v.ph += v.sp * dt * 2.4;

        if (v.panicT <= 0 && d2Elk > 22 * 22) {
          v.state = 'stroll';
          v.called = false;
          v.waitT = 1.5;
          v.targetX = v.homeX;
          v.targetZ = v.homeZ;
        }
      } else {
        // Peaceful strolling near homeX / homeZ
        const dtgt = Math.hypot(v.targetX - v.x, v.targetZ - v.z);
        if (dtgt < 1.2) {
          v.sp *= Math.max(0, 1 - dt * 8);
          v.waitT -= dt;
          if (v.waitT <= 0) {
            const ang = Math.random() * Math.PI * 2;
            const rad = 2 + Math.random() * 11;
            const cx = clampX(v.homeX + Math.cos(ang) * rad);
            const cz = clampZ(v.homeZ + Math.sin(ang) * rad);
            if (safeH(cx, cz) > 0.3 && !isInBuilding(cx, cz, 0.8)) {
              v.targetX = cx;
              v.targetZ = cz;
            }
            v.waitT = 2.0 + Math.random() * 4.0;
          }
        } else {
          let wantH = Math.atan2(v.targetX - v.x, v.targetZ - v.z);
          // keep right when meeting someone
          const adv = TRAFFIC.advise('vil' + i, v.x, v.z, wantH, 'ped', false);
          TRAFFIC.report('vil' + i, v.x, v.z, v.h, v.sp, 'ped');
          if (adv.off > 0.05) wantH -= Math.atan2(adv.off, Math.max(2, dtgt));   // a smaller heading turns right
          v.h += wrapAngle(wantH - v.h) * Math.min(1, dt * 4.5);
          v.sp += (1.5 * Math.max(0.3, adv.slow) - v.sp) * Math.min(1, dt * 4);
          let nx = clampX(v.x + Math.sin(v.h) * v.sp * dt);
          let nz = clampZ(v.z + Math.cos(v.h) * v.sp * dt);
          [nx, nz] = pushOutBuildings(nx, nz, 0.5);
          if (treeCollide) [nx, nz] = treeCollide(nx, nz);
          if (safeH(nx, nz) > 0.25) {
            v.x = nx;
            v.z = nz;
            v.y = safeH(v.x, v.z);
          } else {
            v.targetX = v.homeX;
            v.targetZ = v.homeZ;
          }
          v.ph += v.sp * dt * 2.2;
        }
      }
    }
  }

  function reset() {
    // Restore props & parked cars to intact state
    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      p.x = p.origX;
      p.y = p.origY;
      p.z = p.origZ;
      p.rx = 0;
      p.ry = p.origR;
      p.rz = 0;
      p.vx = p.vy = p.vz = 0;
      p.vrx = p.vry = p.vrz = 0;
      p.state = 'intact';
      p.ramCd = 0;
      p.dmgTilt = 0;
    }

    // Restore villagers
    for (let i = 0; i < villagers.length; i++) {
      const v = villagers[i];
      v.x = v.origX;
      v.y = safeH(v.origX, v.origZ);
      v.z = v.origZ;
      v.h = v.origR;
      v.sp = 0;
      v.state = 'stroll';
      v.waitT = 1 + Math.random() * 3;
      v.targetX = v.homeX;
      v.targetZ = v.homeZ;
      v.panicT = 0;
      v.callT = 0;
      v.called = false;
      v.taxed = false;
      v.ramCd = 0;
    }
  }

  initProps();
  initVillagers();
  return { props, villagers, reset, hasNearbyVillager, launchProp, applyRemoteSmash,
    checkGallopSmash, collide, updateProps, updateVillagers };
}
