// Urban, the barn keys and the old grey tractor at Hjärtstorp.
// Urban hangs around house 2 (the start house) and house 10 (Åsa and Oskar's house up at Hjärtstorp), and now and then bikes between them.
// Now and then he drives the black Kia to ICA To Go in Tannåker to buy food (the trip itself is run by family.js,
// which sets ur.state to 'tocar' and then 'incar'; while he is in the car he is not drawn here).
// When the tractor has stood outside for an hour, tractor-fetch.js sets ur.state to 'tractor' and he drives it home.
// Meet him and he hands over the keys to the long barn by house 10. With the keys, the double door at the
// barn's northern end swings open; inside stands an old grey tractor the elk can drive anywhere on land.
// A plank wall across the middle keeps the tractor's half apart from Ladcasinot, which has its own door on the road side.
const BARN = (() => {
  const doorW = 3.9, doorH = 3.8;
  const WALL = 0;   // where the wall towards the casino stands, along the barn (0 = halfway, + towards the tractor's door)
  const casinoAt = B => -B.w / 4;   // the casino's door: a quarter in from the right, seen from the road

  function create(ENG, opts) {
    const { U, B, hAt, inBuilding, walkRoute, say, pushOut = (x, z) => [x, z] } = opts;
    const ground = opts.footing || hAt;   // road-aware ground: standing on a road, not sunk into it
    const deckY = opts.deckY || (() => null);   // U = Wd.urban, B = Wd.barnTractor

    // ---------- barn frame: u along the long side (towards the door), v across ----------
    const ux = Math.cos(B.r) * B.door, uz = Math.sin(B.r) * B.door;   // points out of the door end
    const vx = -uz, vz = ux;
    const HL = B.w / 2, HW = B.d / 2;
    const toLocal = (x, z) => { const dx = x - B.x, dz = z - B.z; return [dx * ux + dz * uz, dx * vx + dz * vz]; };
    const toWorld = (u, v) => [B.x + ux * u + vx * v, B.z + uz * u + vz * v];
    const [dcx, dcz] = toWorld(HL, 0);
    const doorY = hAt(dcx, dcz);
    const outward = Math.atan2(ux, uz);   // RY angle that turns local +z to point out of the door

    // ---------- meshes ----------
    const FALU = [0.55, 0.13, 0.10], WHITE = [0.93, 0.92, 0.88], DARK = [0.05, 0.04, 0.035];
    function leafGeo(sign) {
      // one door leaf, hinge at x = 0, leaf extending towards x = sign * doorW / 2
      const g = new Geo(), w = doorW / 2;
      g.mat = ENG.MAT.WOOD;
      g.box(M4.T(sign * w / 2, doorH / 2, 0), w, doorH, 0.08, FALU);
      g.mat = -1;
      g.box(M4.T(sign * w / 2, doorH - 0.06, 0.05), w, 0.12, 0.03, WHITE);
      g.box(M4.T(sign * w / 2, 0.06, 0.05), w, 0.12, 0.03, WHITE);
      g.box(M4.T(sign * 0.06, doorH / 2, 0.05), 0.12, doorH, 0.03, WHITE);
      g.box(M4.T(sign * (w - 0.06), doorH / 2, 0.05), 0.12, doorH, 0.03, WHITE);
      const diag = Math.hypot(w, doorH), ang = Math.atan2(doorH, w);
      g.box(M4.ch(M4.T(sign * w / 2, doorH / 2, 0.05), M4.RZ(sign * ang)), diag - 0.2, 0.11, 0.03, WHITE);
      g.box(M4.T(sign * (w - 0.25), doorH * 0.5, 0.09), 0.05, 0.3, 0.05, [0.15, 0.15, 0.15]);   // handle
      return g;
    }
    const leafL = ENG.mesh(leafGeo(1)), leafR = ENG.mesh(leafGeo(-1));
    const og = new Geo();
    og.box(M4.T(0, doorH + 0.08, 0.02), doorW + 0.3, 0.16, 0.06, WHITE);
    for (const s of [-1, 1]) og.box(M4.T(s * (doorW / 2 + 0.08), doorH / 2, 0.02), 0.16, doorH + 0.1, 0.06, WHITE);
    const opening = ENG.mesh(og);

    // The casino's single braced door on the long side facing the road, with a small iron lantern.
    // Its ux, uz and h point into the barn.
    const [x, z] = toWorld(casinoAt(B), -HW);
    const casinoDoor = { x, z, ux: vx, uz: vz, h: Math.atan2(vx, vz) };
    const cd = leafGeo(1);
    cd.box(M4.T(2.3, 2.75, 0.18), 0.24, 0.44, 0.24, DARK);
    cd.box(M4.T(2.3, 2.75, 0.19), 0.26, 0.31, 0.26, [1, 0.76, 0.33]);
    const casinoDoorMs = ENG.mesh(cd);
    const casinoFrame = M4.ch(M4.T(x, hAt(x, z), z), M4.RY(casinoDoor.h + Math.PI),
      M4.T(-doorW / 4, 0, 0.09), M4.S(1, 0.8, 1));

    // The wall between the tractor and the casino, floor to loft, with a few old tools hung on the tractor's side
    const wg = new Geo(), wallH = B.h + 0.9;
    wg.mat = ENG.MAT.WOOD;
    for (let k = 0; k < 40; k++) wg.box(M4.T(-HW + 0.2 + (k + 0.5) * (B.d - 0.4) / 40, wallH / 2 - 0.4, 0), (B.d - 0.4) / 40 - 0.012, wallH, 0.08, k % 2 ? [0.4, 0.29, 0.19] : [0.35, 0.25, 0.16]);
    for (const y of [0.7, 2.4]) wg.box(M4.T(0, y, 0.07), B.d - 0.4, 0.16, 0.07, [0.28, 0.19, 0.12]);
    wg.mat = -1;
    for (const k of [-3, -2.4, 2.2, 2.8, 3.4]) { wg.box(M4.T(k, 1.7, 0.13), 0.04, 1.3, 0.04, [0.6, 0.46, 0.3]); wg.box(M4.T(k, 1.05, 0.13), k > 2.5 ? 0.4 : 0.2, 0.2, 0.03, [0.4, 0.41, 0.42]); }
    const innerWall = ENG.mesh(wg);
    const [wallX, wallZ] = toWorld(WALL, 0), wallAt = [wallX, doorY, wallZ];

    // the old grey tractor ("Gråtass" type): open seat, big rear wheels, +z forward, ground y = 0
    const GREY = [0.56, 0.58, 0.58], GREYDK = [0.40, 0.42, 0.42], BLK = [0.07, 0.07, 0.08], RED = [0.62, 0.12, 0.10];
    const tg = new Geo();
    tg.box(M4.T(0, 1.0, 0.75), 0.62, 0.62, 1.7, GREY);        // engine / hood
    tg.box(M4.T(0, 0.78, 1.62), 0.66, 0.5, 0.12, GREYDK);     // grille
    tg.box(M4.T(0, 0.85, -0.45), 0.78, 0.55, 0.9, GREYDK);    // gearbox / rear axle housing
    tg.box(M4.T(0, 1.25, -0.25), 0.36, 0.12, 0.34, BLK);      // seat
    tg.box(M4.T(0, 1.48, -0.42), 0.36, 0.34, 0.08, BLK);      // seat back
    tg.cyl(M4.ch(M4.T(0, 1.25, 1.05), M4.RX(0.75)), 0.035, 0.035, 0.6, 5, BLK);   // steering column up to the wheel
    tg.cyl(M4.T(0.22, 1.25, 1.2), 0.04, 0.04, 0.55, 6, BLK);  // exhaust
    for (const s of [-1, 1]) {
      tg.box(M4.T(s * 0.62, 1.42, -0.55), 0.3, 0.06, 0.95, GREY);   // rear mudguards
      tg.cyl(M4.ch(M4.T(s * 0.42, 0.7, -0.55), M4.RZ(-Math.PI / 2 * s)), 0.7, 0.7, 0.3, 14, BLK, 'both');
      tg.cyl(M4.ch(M4.T(s * 0.43, 0.7, -0.55), M4.RZ(-Math.PI / 2 * s)), 0.36, 0.36, 0.32, 10, GREY, 'both');
      tg.cyl(M4.ch(M4.T(s * 0.4, 0.38, 1.25), M4.RZ(-Math.PI / 2 * s)), 0.38, 0.38, 0.18, 12, BLK, 'both');
      tg.cyl(M4.ch(M4.T(s * 0.41, 0.38, 1.25), M4.RZ(-Math.PI / 2 * s)), 0.2, 0.2, 0.2, 8, GREY, 'both');
    }
    tg.box(M4.T(0, 0.42, 1.25), 0.9, 0.1, 0.1, GREYDK);       // front axle
    tg.box(M4.T(0, 1.33, 1.63), 0.3, 0.06, 0.02, RED);         // badge
    const tractorMs = ENG.mesh(tg);
    // steering wheel (separate so it can turn): rim, hub and three spokes, axis = local y
    const swg = new Geo();
    for (let k = 0; k < 14; k++) {
      const a0 = k / 14 * Math.PI * 2, a1 = (k + 1) / 14 * Math.PI * 2, r = 0.24;
      const p0 = [Math.cos(a0) * r, 0, Math.sin(a0) * r], p1 = [Math.cos(a1) * r, 0, Math.sin(a1) * r];
      const L = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
      swg.box(M4.ch(M4.T((p0[0] + p1[0]) / 2, 0, (p0[2] + p1[2]) / 2), M4.RY(-Math.atan2(p1[2] - p0[2], p1[0] - p0[0]))), L + 0.02, 0.04, 0.04, BLK);
    }
    for (let k = 0; k < 3; k++) swg.box(M4.ch(M4.RY(k * Math.PI * 2 / 3), M4.T(0.12, 0, 0)), 0.24, 0.025, 0.035, BLK);
    swg.cyl(M4.T(0, -0.03, 0), 0.05, 0.05, 0.06, 8, RED);
    const wheelMs = ENG.mesh(swg);
    const WHEEL_AT = [0, 1.62, 1.5], WHEEL_TILT = -0.7;   // where the elk's front hooves hold it

    // Urban: green shirt, jeans, cap (skinned person, src/human.js); and his bicycle
    const urbanH = HUMAN.make({ shirt: [0.16, 0.46, 0.2], trousers: [0.22, 0.26, 0.38], hair: [0.45, 0.36, 0.28], hairStyle: 'short', cap: [0.86, 0.80, 0.30], shoes: [0.25, 0.18, 0.12] });
    const bg = new Geo();
    const FR = [0.12, 0.38, 0.30];
    for (const z of [-0.52, 0.52]) {
      for (let k = 0; k < 12; k++) {
        const a0 = k / 12 * Math.PI * 2, a1 = (k + 1) / 12 * Math.PI * 2;
        const p0 = [0, 0.34 + Math.sin(a0) * 0.33, z + Math.cos(a0) * 0.33], p1 = [0, 0.34 + Math.sin(a1) * 0.33, z + Math.cos(a1) * 0.33];
        const L = Math.hypot(p1[1] - p0[1], p1[2] - p0[2]);
        bg.box(M4.ch(M4.T(0, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2), M4.RX(-Math.atan2(p1[1] - p0[1], p1[2] - p0[2]))), 0.04, 0.04, L + 0.02, BLK);
      }
    }
    bg.box(M4.ch(M4.T(0, 0.55, -0.05), M4.RX(0.25)), 0.04, 0.04, 0.95, FR);
    bg.box(M4.ch(M4.T(0, 0.55, -0.28), M4.RX(-0.5)), 0.04, 0.5, 0.04, FR);
    // the same frame as the family's bikes (src/family.js bikeGeo), so he sits and pedals the same way
    const CB = HUMAN.CITY_BIKE, SADDLE = { y: CB.seat[0], z: CB.seat[1] }, BB = { y: CB.bb[0], z: CB.bb[1], r: CB.r };
    bg.box(M4.T(0, SADDLE.y - 0.025, SADDLE.z), 0.16, 0.05, 0.24, BLK);   // saddle
    bg.box(M4.ch(M4.T(0, 0.62, 0.42), M4.RX(0.3)), 0.04, 0.6, 0.04, FR);
    bg.box(M4.T(0, 0.95, 0.5), 0.52, 0.04, 0.04, BLK);         // handlebar
    for (const sx of [-1, 1]) bg.box(M4.ch(M4.T(sx * 0.245, 0.962, 0.41), M4.RX(0.14)), 0.04, 0.04, 0.2, BLK);   // swept-back grips
    bg.box(M4.T(0, 0.7, 0.6), 0.28, 0.16, 0.2, [0.6, 0.45, 0.25]);   // basket
    const bike = ENG.mesh(bg);

    // ---------- state ----------
    const P = U.path, cum = [0];
    for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const total = cum[cum.length - 1] || 1;
    function along(d) {
      d = Math.max(0, Math.min(total, d));
      let i = 1;
      while (i < P.length - 1 && cum[i] < d) i++;
      const f = (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
      return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * f, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * f, Math.atan2(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])];
    }
    const homeSpot = k => k === 0 ? P[0] : P[P.length - 1];
    const tips = { birds: 'Kom in genom altandörren nere vid sjön så ska jag visa dig fåglarna!',
      casino: 'Sugen på att kasta pil? Gå in genom dörren på långladans långsida, den mot vägen, så hittar du Ladcasinot.' };
    const ur = { name: 'Urban', home: 0, state: 'idle', t: 12, x: P[0][0], z: P[0][1], h: 0, d: 0, dir: 1, tx: P[0][0], tz: P[0][1], ph: 0, talkCd: 0, wait: 0 };
    ur.homes0 = P[0];   // where he potters about at house 2 (family.js sends him back here after shopping)
    const tr = { x: 0, z: 0, h: 0, v: 0, steer: 0, aboard: false, armed: true, pitch: 0, roll: 0 };
    const st = { keys: false, doorA: 0, open: false };
    function parkTractor() {
      const [x, z] = toWorld(HL - 2.3, 0);
      tr.x = x; tr.z = z; tr.h = outward; tr.v = 0; tr.steer = 0; tr.aboard = false; tr.armed = true;
    }
    function reset() {
      st.keys = false; st.doorA = 0; st.open = false; st.lockedMsg = st.awayMsg = false;
      Object.assign(ur, { atCar: false, home: 0, state: 'idle', t: 12, x: P[0][0], z: P[0][1], d: 0, dir: 1, tx: P[0][0], tz: P[0][1], talkCd: 0, wait: 0 });
      parkTractor();
      tr.remoteDriver = null; tr.wheel = tr.roll = tr.pitch = 0;
    }
    reset();

    // inside the barn the tractor may move freely; it leaves only through the door
    function insideBarn(x, z, pad) {
      const [u, v] = toLocal(x, z);
      return Math.abs(u) < HL + pad && Math.abs(v) < HW + pad;
    }
    // Replace the solid building box only for a walking elk crossing the north doorway
    // or already inside. Keep the other walls solid even at galloping speed.
    function walkInside(elk, x, z) {
      if (st.doorA < 0.7 || !insideBarn(elk.x, elk.z, 2)) return null;
      const [fromU, fromV] = toLocal(elk.x, elk.z);
      const [u, v] = toLocal(x, z);
      const gap = doorW / 2 - 0.45;
      const throughDoor = Math.abs(v) < gap && Math.abs(fromV) < gap;
      if (fromU >= HL) {
        if (!throughDoor || u > HL + 1) return null;
        return [x, z];
      }
      if (fromU <= WALL || Math.abs(fromV) >= HW) return null;
      return toWorld(Math.max(WALL + 0.7, throughDoor ? u : Math.min(u, HL - 0.65)),
        Math.max(-HW + 0.65, Math.min(HW - 0.65, v)));
    }
    function tractorFree(x, z) {
      const [u, v] = toLocal(x, z);
      // around the barn, decide here (the building's own collider is a little bigger than its walls)
      if (Math.abs(u) < HL + 1.6 && Math.abs(v) < HW + 1.6) {
        const interior = u > WALL + 0.25 && u < HL - 0.5 && Math.abs(v) < HW - 0.7;
        const doorway = st.open && st.doorA > 0.7 && Math.abs(v) < doorW / 2 - 0.1 && u > HL - 1.2;
        const outside = Math.abs(u) > HL + 0.25 || Math.abs(v) > HW + 0.25;
        if (interior || doorway) return true;
        if (!outside) return false;
        return hAt(x, z) >= 0.15 || deckY(x, z, (tr.y || 0) + 2.5) !== null;
      }
      if (deckY(x, z, (tr.y || 0) + 2.5) !== null) return true;   // bridges
      if (inBuilding(x, z)) return false;
      if (hAt(x, z) < 0.15) return false;   // no driving into the lake
      return true;
    }

    // How far the nearest tree, parked car, prop or hay wagon would push a front corner of the tractor back
    const depth = (x, z) => { const [px, pz] = pushOut(x, z); return Math.hypot(px - x, pz - z); };
    // The tractor stops when it drives into one of them, but can always back out again
    function runsInto(x, z, h, lead) {
      const front = (x, z, h, side) => depth(x + Math.sin(h) * lead + Math.cos(h) * side, z + Math.cos(h) * lead - Math.sin(h) * side);
      return [-0.8, 0, 0.8].some(side => front(x, z, h, side) > front(tr.x, tr.z, tr.h, side) + 1e-4);
    }

    function getSyncState() {
      return { open: st.open, keys: st.keys, x: tr.x, z: tr.z, h: tr.h, v: tr.v, wheel: tr.wheel || 0, aboard: tr.aboard };
    }
    function setSaveState(keys, open) {
      st.keys = !!keys; st.open = !!open; st.doorA = open ? 1 : 0; st.lockedMsg = false;
    }
    function applyRemote(remote, dt) {
      if (remote.open) st.open = true;
      tr.remoteDriver = remote.driver || null;
      // No position on the shared island means the tractor is back in the barn.
      if (!tr.aboard && !remote.driver && remote.x == null && !home()) api.sentHome?.();
      if (tr.aboard || !Number.isFinite(remote.x) || !Number.isFinite(remote.z)) return;
      const { x, z, h } = tr;
      const f = MPSYNC.follow(tr, remote, dt);
      tr.wheel += (remote.wheel - tr.wheel) * f;
      if (tr.v || tr.x !== x || tr.z !== z || tr.h !== h) followGround();
    }
    // Where Urban walks next, seen from where he stands: towards (tx, tz), round the houses
    function ahead() {
      if (!ur.way || ur.wayX !== ur.tx || ur.wayZ !== ur.tz) { ur.way = walkRoute(ur.x, ur.z, ur.tx, ur.tz); ur.wayX = ur.tx; ur.wayZ = ur.tz; }
      while (ur.way.length > 1 && Math.hypot(ur.way[0][0] - ur.x, ur.way[0][1] - ur.z) < 0.3) ur.way.shift();
      const dx = ur.way[0][0] - ur.x, dz = ur.way[0][1] - ur.z;
      return [dx, dz, Math.hypot(dx, dz)];
    }
    let elkNow = null;
    function update(dt, elk, started) {
      elkNow = elk;
      updateBarn(dt, elk, started);
      if (ur.state === 'incar' || ur.state === 'tractor') return;   // in the Kia (family.js) or on the tractor (tractor-fetch.js)
      ur.talkCd = Math.max(0, ur.talkCd - dt);
      const ed = Math.hypot(elk.x - ur.x, elk.z - ur.z);
      // Urban notices the elk: stops, turns and talks
      if (started && ed < 7 && ur.talkCd <= 0) {
        ur.talkCd = 14;
        ur.wait = 3.5;
        if (!st.keys) {
          st.keys = true;
          say('Urban: "Hej där, älgen! Är det ladnycklarna du är ute efter? Varsågod. Gamla traktorn står i långladan uppe på Hjärtstorp, porten är på norra gaveln." (Du har fått ladnycklarna.)', 6000);
        } else {
          // Math.random is replaced by the seeded PRNG in shell.html under ?test=SEED (constitution rule 19).
          const tip = GUIDE.chooseTip(ur, tips, opts, opts.rnd || Math.random);
          if (tip) say('Urban: "' + tip + '"', 4600);
          else say(['Urban: "Kör försiktigt med traktorn nu!"', 'Urban: "Fin dag idag, va?"', 'Urban: "Har du sett stenmuren vid vägen? Den är över tvåhundra år gammal!"', 'Urban: "Jag ska nog ta Kian till ICA i Tannåker och handla lite mat sen."'][Math.floor((opts.rnd || Math.random)() * 4)], 3200);
        }
      }
      if (ur.wait > 0) {
        ur.wait -= dt;
        ur.h = Math.atan2(elk.x - ur.x, elk.z - ur.z);
        if (ur.state === 'bike') ur.ph = 0;
      } else if (ur.state === 'tocar') {
        // walking over to the Kia by the access road (family.js puts him in it when he gets there)
        const [dx, dz, L] = ahead();
        if (L > 0.4) {
          const s = Math.min(L, 1.3 * dt); ur.x += dx / L * s; ur.z += dz / L * s; ur.h = Math.atan2(dx, dz); ur.ph += dt * 6;
          TRAFFIC.report('urban', ur.x, ur.z, ur.h, 1.3, 'ped');
        } else ur.atCar = true;
      } else if (ur.state === 'idle') {
        ur.t -= dt;
        // potter about the yard
        const [dx, dz, L] = ahead();
        if (L > 0.3) {
          // keep right when meeting someone in the yard
          const adv = TRAFFIC.advise('urban', ur.x, ur.z, Math.atan2(dx, dz), 'ped', false);
          TRAFFIC.report('urban', ur.x, ur.z, ur.h, 1.2, 'ped');
          const ox = -dz / L * adv.off, oz = dx / L * adv.off, mx = dx + ox, mz = dz + oz, ML = Math.hypot(mx, mz) || 1;
          const s = Math.min(L, 1.2 * adv.slow * dt); ur.x += mx / ML * s; ur.z += mz / ML * s; ur.h = Math.atan2(dx, dz); ur.ph += dt * 6;
        }
        else if (Math.random() < dt * 0.25) {
          const hs = U.homes[ur.home], a = Math.random() * 6.28, r = 6 + Math.random() * 6;
          const nx = hs[0] + Math.cos(a) * r, nz = hs[1] + Math.sin(a) * r;
          if (!inBuilding(nx, nz) && hAt(nx, nz) > 0.3) { ur.tx = nx; ur.tz = nz; }
        }
        if (ur.t <= 0) {   // off he bikes, from where the bike path begins
          [ur.tx, ur.tz] = homeSpot(ur.home);
          if (Math.hypot(ur.tx - ur.x, ur.tz - ur.z) > 0.8) return;
          ur.state = 'bike'; ur.dir = ur.home === 0 ? 1 : -1; ur.d = ur.home === 0 ? 0 : total;
        }
      } else {
        // on the bike: keep right on the road, further right (and slower) when meeting traffic
        const [cx0, cz0, h0] = along(ur.d);
        const adv = TRAFFIC.advise('urban', cx0, cz0, ur.dir > 0 ? h0 : h0 + Math.PI, 'bike', true);
        ur.d += ur.dir * 5.2 * adv.slow * dt;
        const [x, z, h] = along(ur.d);
        ur.h = ur.dir > 0 ? h : h + Math.PI; ur.ph += dt * 9;
        ur.lane = TRAFFIC.ease(ur.lane || 0, adv.off * Math.min(1, Math.min(ur.d, total - ur.d) / 8), dt, 2);
        // his side of the road swings round in a sharp bend: he rides over there, he doesn't jump
        const sx = x - Math.cos(ur.h) * ur.lane - ur.x, sz = z + Math.sin(ur.h) * ur.lane - ur.z, f = Math.min(1, 9 * dt / (Math.hypot(sx, sz) || 1));
        ur.x += sx * f; ur.z += sz * f;
        TRAFFIC.report('urban', x, z, ur.h, 5.2 * adv.slow, 'bike');
        if ((ur.dir > 0 && ur.d >= total) || (ur.dir < 0 && ur.d <= 0)) {
          ur.home = ur.dir > 0 ? 1 : 0; ur.state = 'idle'; ur.t = 35 + Math.random() * 40;
          const hs = homeSpot(ur.home); ur.tx = hs[0]; ur.tz = hs[1];
        }
      }
    }

    function updateBarn(dt, elk, started) {
      // the door opens when the elk brings the keys
      const dd = Math.hypot(elk.x - dcx, elk.z - dcz);
      if (st.keys && !st.open && dd < 9 && started) {
        st.open = true;
        if (insideBarn(tr.x, tr.z, 0)) say('Du låser upp ladporten med Urbans nycklar. Gå in och kliv upp på traktorn!', 4500);
      }
      if (!st.open && !st.keys && dd < 5 && started && !st.lockedMsg) { st.lockedMsg = true; say('Ladporten är låst. Urban har nycklarna, han brukar vara nere vid sjön eller uppe hos Åsa och Oskar.', 4000); }
      if (dd > 15) st.lockedMsg = st.awayMsg = false;
      if (started && st.open && !tr.aboard && dd < 7 && !st.awayMsg && !insideBarn(tr.x, tr.z, 0)) {
        st.awayMsg = true;
        const distance = Math.round(Math.hypot(tr.x - elk.x, tr.z - elk.z));
        const where = tr.remoteDriver ? 'En annan älg kör traktorn.' : 'Traktorn står parkerad utanför ladan.';
        say(`${where} Se 🚜 på kartan (${distance} m).`, 5000);
      }
      st.doorA += ((st.open ? 1 : 0) - st.doorA) * Math.min(1, dt * 1.6);

      // An older version of the game let the tractor park where the casino is now: put it back on its own side.
      if (!tr.aboard && insideBarn(tr.x, tr.z, 0) && toLocal(tr.x, tr.z)[0] < WALL + 0.25) parkTractor();

      // climbing onto the tractor
      if (!tr.aboard && started) {
        const td = Math.hypot(elk.x - tr.x, elk.z - tr.z);
        if (td > 6) tr.armed = true;
        const parkedInside = insideBarn(tr.x, tr.z, 0);
        const reachable = parkedInside ? st.open && insideBarn(elk.x, elk.z, 0) : !insideBarn(elk.x, elk.z, 0);
        if (tr.armed && reachable && td < (parkedInside ? 1.6 : 2.6)) {
          tr.armed = false;
          if (tr.remoteDriver) { say('En annan älg kör traktorn just nu!', 2400); return; }
          if (ur.state === 'tractor') { say('Urban: "Nej du, nu kör jag hem den till ladan!"', 2400); return; }
          tr.aboard = true;
          const by = document.body.classList;
          say(by.contains('pad')
            ? 'Du sitter på traktorn! Kör och styr med vänster spak, håll R2 för full gas. Hoppa med A för att kliva av.'
            : by.contains('touch')
            ? 'Du sitter på traktorn! Dra till vänster för att köra och styra, långt för full gas. Tryck Hoppa för att kliva av.'
            : 'Du sitter på traktorn! W/S kör, A/D styr, håll Shift för full gas. Hoppa för att kliva av.', 4500);
        }
      }
    }

    function drive(dt, fwd, turn, fast, quiet) {
      const vmax = fast ? 36 : 18, acc = fast ? 9 : 6;   // full throttle: twice the elk's gallop
      const target = fwd >= 0 ? fwd * vmax : fwd * 3.5;
      tr.v += Math.max(-acc * dt * 1.6, Math.min(acc * dt, target - tr.v));
      if (Math.abs(fwd) < 0.05) tr.v *= Math.exp(-1.4 * dt);
      tr.steer += (turn * 0.55 / (1 + Math.abs(tr.v) / 9) - tr.steer) * Math.min(1, dt * 5);
      tr.wheel = (tr.wheel || 0) + (turn * 1.6 - (tr.wheel || 0)) * Math.min(1, dt * 6);
      const dh = -tr.v * Math.tan(tr.steer) / 2.1 * dt;
      const ox = tr.x, oz = tr.z, oh = tr.h;
      // At full throttle a frame can cover 1.8 m, more than the wall collision band.
      const steps = quiet && !insideBarn(ox, oz, 4) ? 1 : Math.max(1, Math.ceil(Math.abs(tr.v * dt) / 0.4));
      for (let i = 1; i <= steps; i++) {
        const h = oh + dh * i / steps, sin = Math.sin(h), cos = Math.cos(h);
        const nx = tr.x + sin * tr.v * dt / steps, nz = tr.z + cos * tr.v * dt / steps;
        const lead = tr.v >= 0 ? 1.9 : -1.9;
        const fx = nx + sin * lead, fz = nz + cos * lead;
        if (!tractorFree(fx, fz) || !tractorFree(fx + cos * 0.8, fz - sin * 0.8) ||
            !tractorFree(fx - cos * 0.8, fz + sin * 0.8) || !tractorFree(nx, nz) ||
            (!quiet && runsInto(nx, nz, h, lead))) {
          if (Math.abs(tr.v) > 4 && !quiet) say('Bonk!', 700);
          tr.v = -tr.v * 0.2;
          break;
        }
        tr.x = nx; tr.z = nz; tr.h = h;
      }
      followGround();
      return { dx: tr.x - ox, dz: tr.z - oz, dh: tr.h - oh };
    }
    function followGround() {
      tr.y = groundY();
      const hf = surfY(tr.x + Math.sin(tr.h) * 1.3, tr.z + Math.cos(tr.h) * 1.3);
      const hb = surfY(tr.x - Math.sin(tr.h) * 0.9, tr.z - Math.cos(tr.h) * 0.9);
      tr.pitch = -Math.atan2(hf - hb, 2.2);
      const hr = surfY(tr.x + Math.cos(tr.h) * 0.8, tr.z - Math.sin(tr.h) * 0.8), hl = surfY(tr.x - Math.cos(tr.h) * 0.8, tr.z + Math.sin(tr.h) * 0.8);
      tr.roll = Math.atan2(hr - hl, 1.6) * 0.8;
    }
    function surfY(x, z) {
      const g = Math.max(0.15, hAt(x, z)), d = deckY(x, z, (tr.y || g) + 2.5);
      return d !== null ? Math.max(d, g) : g;
    }
    const home = () => insideBarn(tr.x, tr.z, 0);
    function groundY() { return insideBarn(tr.x, tr.z, 0) ? doorY : surfY(tr.x, tr.z); }
    function matrix() { return M4.ch(M4.T(tr.x, groundY(), tr.z), M4.RY(tr.h), M4.RX(tr.pitch), M4.RZ(tr.roll)); }
    function seat() {
      // the elk sits on the seat (this is where its hips go) and holds the steering wheel with its front hooves
      const y = groundY() + 1.3;
      return { x: tr.x - Math.sin(tr.h) * 0.3, z: tr.z - Math.cos(tr.h) * 0.3, y, h: tr.h, wheel: tr.wheel || 0 };
    }
    function leave(elk) {
      tr.aboard = false; tr.v = 0;
      const sx = Math.cos(tr.h), sz = -Math.sin(tr.h);
      let s = 1;
      if (!tractorFree(tr.x + sx * 2.4, tr.z + sz * 2.4)) s = -1;
      elk.x = tr.x + sx * 2.4 * s; elk.z = tr.z + sz * 2.4 * s;
      if (insideBarn(elk.x, elk.z, 0.3)) { const [x, z] = toWorld(HL + 3, 0); elk.x = x; elk.z = z; }
      elk.y = groundY() + 0.8; elk.vy = 3;
    }

    function doorView(yaw) {
      if (!tr.aboard) {
        if (!elkNow || !st.open || !insideBarn(elkNow.x, elkNow.z, 3)) return null;
        const [eu, ev] = toLocal(elkNow.x, elkNow.z);
        // Look past the antlers while approaching the parked tractor.
        if (eu > HL - 2 && Math.abs(ev) < doorW / 2 && Math.cos(yaw - outward) > 0.9) {
          const [x, z] = toWorld(eu + 4, 1.6);
          const [tx, tz] = toWorld(eu - 1.5, 0.4);
          return { eye: [x, doorY + 3.4, z], tgt: [tx, doorY + 1.55, tz] };
        }
        if (!insideBarn(elkNow.x, elkNow.z, 0)) return null;
        const [u, v] = toLocal(elkNow.x + 4 * Math.sin(yaw), elkNow.z + 4 * Math.cos(yaw));
        const throughDoor = Math.abs(v) < doorW / 2 - 0.2;
        const [x, z] = toWorld(Math.max(WALL + 0.4, throughDoor ? u : Math.min(u, HL - 0.4)),
          Math.max(-HW + 0.4, Math.min(HW - 0.4, v)));
        return { eye: [x, doorY + 3.4, z], tgt: [elkNow.x, elkNow.y + 1.8, elkNow.z] };
      }
      const [u, v] = toLocal(tr.x, tr.z);
      if (u < HL - 5 || u > HL + 3.5 || Math.abs(v) > doorW / 2) return null;
      // Keep the chase view below the lintel until the camera clears the doorway.
      const [x, z] = toWorld(u - 4, v * 0.5);
      return { eye: [x, doorY + 3.35, z], tgt: [tr.x, doorY + 1.75, tr.z] };
    }

    let shown = null;   // the intro film holds the door open for its camera without unlocking it
    // cutAway: the camera is inside the barn, so the barn is cut away between it and the elk, but not the tractor
    function draw(eye, shadow, cutAway = false) {
      const doorA = shown ?? st.doorA;
      const far = shadow ? 140 : 500;
      // barn door
      ENG.setSeeThrough(cutAway);
      if (Math.hypot(eye[0] - dcx, eye[2] - dcz) < far) {
        ENG.draw(casinoDoorMs, casinoFrame);
        ENG.draw(innerWall, M4.ch(M4.T(...wallAt), M4.RY(outward)));
        const D = M4.ch(M4.T(dcx, doorY, dcz), M4.RY(outward));
        if (doorA > 0.02) ENG.draw(opening, M4.ch(D, M4.T(0, 0, 0.02)));
        const a = doorA * 1.75;
        ENG.draw(leafL, M4.ch(D, M4.T(-doorW / 2, 0, 0.07), M4.RY(-a)));
        ENG.draw(leafR, M4.ch(D, M4.T(doorW / 2, 0, 0.07), M4.RY(a)));
      }
      ENG.setSeeThrough(false);
      if (Math.hypot(eye[0] - tr.x, eye[2] - tr.z) < far) {
        const Tm = matrix();
        ENG.draw(tractorMs, Tm);
        ENG.draw(wheelMs, M4.ch(Tm, M4.T(...WHEEL_AT), M4.RX(WHEEL_TILT), M4.RY(-(tr.wheel || 0) * 1.4)));
      }
      if (ur.state === 'tractor' && Math.hypot(eye[0] - tr.x, eye[2] - tr.z) < (shadow ? 90 : 260)) {
        // Urban on the seat, driving the tractor home
        if (!shadow) {
          const now = performance.now() / 1000, dt = Math.min(0.1, now - (ur.lastAnim || now)); ur.lastAnim = now;
          HUMAN.update(urbanH, { dt, clip: 'sit' });
        }
        HUMAN.draw(urbanH, M4.ch(matrix(), HUMAN.seatAt(1.31, -0.25, 1)), Math.hypot(eye[0] - tr.x, eye[2] - tr.z), shadow);
      } else if (ur.state !== 'incar' && ur.state !== 'tractor' && Math.hypot(eye[0] - ur.x, eye[2] - ur.z) < (shadow ? 90 : 260)) {
        const gy = Math.max(0.2, ground(ur.x, ur.z));
        const dist = Math.hypot(eye[0] - ur.x, eye[2] - ur.z), now = performance.now() / 1000;
        const moving = Math.hypot(ur.tx - ur.x, ur.tz - ur.z) > 0.3 && ur.wait <= 0;
        if (!shadow) {
          const dt = Math.min(0.1, now - (ur.lastAnim || now)); ur.lastAnim = now;
          HUMAN.update(urbanH, ur.state === 'bike' ? { dt, clip: 'sit',
            fn: (P, J) => HUMAN.ride(P, J, { h: urbanH, bar: 'city', crank: ur.ph, bike: { seat: [SADDLE.y, SADDLE.z], bb: [BB.y, BB.z], r: BB.r, s: 1 } }) } : ur.wait <= 0 && !moving ? (() => {
            // standing around: weight shifts, glances, fidgets, waves at the elk, steps back if it crowds him
            const lf = HUMAN.life(urbanH, { x: ur.x, z: ur.z, h: ur.h, ex: elkNow ? elkNow.x : undefined, ez: elkNow ? elkNow.z : undefined, now, seed: 11 });
            if (lf.back > 0 && elkNow) { const dx = ur.x - elkNow.x, dz = ur.z - elkNow.z, L = Math.hypot(dx, dz) || 1; const mx = dx / L * lf.back * dt, mz = dz / L * lf.back * dt; ur.x += mx; ur.z += mz; ur.tx += mx; ur.tz += mz; }
            return { dt, clip: 'idle', fn: lf.fn };
          })() : { dt, clip: ur.wait > 0 ? 'talk' : moving ? 'walk' : 'idle', speed: moving ? 1.25 : 1 });
        }
        if (ur.state === 'bike') {
          const Bm = M4.ch(M4.T(ur.x, gy, ur.z), M4.RY(ur.h));
          ENG.draw(bike, Bm);
          ENG.draw(HUMAN.cranks(), M4.ch(Bm, M4.T(0, BB.y, BB.z), M4.RX(ur.ph)));
          // the seat of his trousers on top of the saddle
          const M = M4.ch(Bm, HUMAN.seatAt(SADDLE.y, SADDLE.z, 1));
          HUMAN.draw(urbanH, M, dist, shadow);
          if (!shadow) ur.drawn = { Bm, M };   // for tests/riders.test.mjs
        } else {
          HUMAN.draw(urbanH, M4.ch(M4.T(ur.x, gy, ur.z), M4.RY(ur.h)), dist, shadow);
          // his bike leans against the house wall nearby
          const hs = U.homes[ur.home];
          const [bx, bz] = [(hs[0] + homeSpot(ur.home)[0]) / 2, (hs[1] + homeSpot(ur.home)[1]) / 2];
          const Mp = M4.ch(M4.T(bx, Math.max(0.2, ground(bx, bz)), bz), M4.RY(0.7), M4.RZ(0.12));
          ENG.draw(bike, Mp); ENG.draw(HUMAN.cranks(), M4.ch(Mp, M4.T(0, BB.y, BB.z)));
        }
      }
    }
    function minimap(P2, mx, big, k) {
      const [x, y] = P2(ur.x, ur.z), r = (big ? 4.5 : 3.6) * (k || 1) * 0.6;
      if (ur.state !== 'incar') {   // no dot while he is out shopping in the Kia
        mx.fillStyle = '#3d7bff'; mx.strokeStyle = '#fff'; mx.lineWidth = 1.5;
        mx.beginPath(); mx.arc(x, y, r + 1.5, 0, 7); mx.fill(); mx.stroke();
      }
      if (st.keys || st.open) {
        const away = st.open && !insideBarn(tr.x, tr.z, 0);
        const [bx, by] = away ? P2(tr.x, tr.z) : P2(dcx, dcz);
        mx.font = `${Math.round((big ? 16 : 13) * (k || 1) * 0.6)}px system-ui,sans-serif`;
        mx.textAlign = 'center'; mx.textBaseline = 'middle';
        mx.fillText(away ? '🚜' : '🔑', bx, by);
      }
    }
    const api = { door: { x: dcx, z: dcz, ux, uz, h: outward }, halfLength: HL, halfWidth: HW, showDoor(a) { shown = a; }, doorView, walkInside, casinoDoor, getSyncState, setSaveState, applyRemote, reset, update, drive, seat, leave, draw, minimap, state: st, urban: ur, urbanPerson: urbanH, bikeFrame: { SADDLE, BB }, tractor: tr, get aboard() { return tr.aboard; },
      park: parkTractor, home, sentHome: null };
    return api;
  }
  return { create, doorW, doorH, casinoAt };
})();
