// ---------- Main Game Controller: The Elk of Bolmsö ----------
(() => {
  const cv = document.getElementById('c');
  const { gl, ok } = ENG.init(cv);
  if (!ok) {
    const g = document.getElementById('go');
    g.textContent = "Den här webbläsaren kan inte visa 3D (WebGL2 är avstängt)";
    document.getElementById('err').dataset.nogl = '1';
    return;
  }

  // ---------- Graphics quality: Ultra (src/ultra.js, computers only), Realistic (photo textures, sun shadows, filmic colour) or Classic ----------
  const gfxMobile = matchMedia('(pointer:coarse)').matches;
  let gfxPref = 'high';
  try { gfxPref = localStorage.getItem('elkGfx') || 'high'; } catch (e) {}
  let ULTRAX = null;   // made further down, when there is a world to draw
  const GFX = { gfxUltra: 'ultra', gfxHigh: 'high', gfxLow: 'low' };
  function applyGfx(q) {
    const note = document.getElementById('gfxNote');
    let why = '';
    if (ULTRAX && !ULTRAX.set(q === 'ultra')) { q = 'high'; why = 'Ultra fungerar inte på den här datorn'; }
    else if (q === 'ultra') why = 'För datorer med grafikkort. Sänker sig själv om det går för trögt.';
    gfxPref = q;
    try { localStorage.setItem('elkGfx', q); } catch (e) {}
    for (const id in GFX) document.getElementById(id)?.classList.toggle('on', q === GFX[id]);
    ENG.setQuality(q, {
      mobile: gfxMobile,
      onProgress: f => { if (note) note.textContent = f < 1 ? 'Laddar texturer ' + Math.round(f * 100) + '%' : ''; }
    }).then(() => { if (note) note.textContent = why; });
  }
  Object.keys(GFX).forEach(id => {
    const b = document.getElementById(id);
    if (b) b.addEventListener('click', e => { e.stopPropagation(); applyGfx(GFX[id]); });
  });
  applyGfx(gfxPref);
  // ---------- Christmas mode: winter night, snow and the elk as an illuminated light sculpture ----------
  let xmasPref = null;
  try { xmasPref = localStorage.getItem('elkXmas'); } catch (e) {}
  const dNow = new Date(), xmasSeason = dNow.getMonth() === 11 || (dNow.getMonth() === 0 && dNow.getDate() <= 6);
  function applyXmas(on, save) {
    ENG.setXmas(on);
    if (save) try { localStorage.setItem('elkXmas', on ? '1' : '0'); } catch (e) {}
    ['xmasOn', 'xmasOff'].forEach(id => { const b = document.getElementById(id); if (b) b.classList.toggle('on', (id === 'xmasOn') === on); });
    const pb = document.getElementById('xmas-btn'); if (pb) pb.textContent = 'Julläge: ' + (on ? 'PÅ' : 'AV');
  }
  ['xmasOn', 'xmasOff'].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.addEventListener('click', e => { e.stopPropagation(); applyXmas(id === 'xmasOn', true); });
  });
  { const pb = document.getElementById('xmas-btn'); if (pb) pb.addEventListener('click', e => { e.stopPropagation(); applyXmas(!ENG.xmas, true); }); }
  applyXmas(xmasPref === null ? xmasSeason : xmasPref === '1', false);
  let shadowTick = 0;

  // ---------- World Heightmap ----------
  const Wd = WORLD;
  // Test mode (game.html?test): tests/ step the game by hand through window.__test, see tests/README.md
  const TEST = { on: /[?&]test(=|&|$)/.test(location.search), manual: false, inStep: false, noDraw: false, why: [] };
  const ox = Wd.ox, oz = Wd.oz, cell = Wd.cell, GW = Wd.gw, GH = Wd.gh;
  const WM = Wd.W, HM = Wd.H;
  const hraw = Uint8Array.from(atob(Wd.hgt), c => c.charCodeAt(0));
  const HG = new Float32Array(GW * GH);
  if (Wd.hfmt === 'u8') {
    // Whole-island map: 8 m grid, 0.25 m steps
    for (let i = 0; i < HG.length; i++) HG[i] = Wd.hmin + hraw[i] * Wd.hstep;
  } else if (Wd.hbits === 16) {
    // Real terrain (Lantmäteriet laser data) needs more range: little-endian int16, 5 cm steps
    const dv = new DataView(hraw.buffer);
    for (let i = 0; i < HG.length; i++) HG[i] = dv.getInt16(i * 2, true) / 20;
  } else {
    for (let i = 0; i < HG.length; i++) {
      let v = hraw[i];
      if (v > 127) v -= 256;
      HG[i] = v / 20;
    }
  }
  // Playable area (real-data worlds have scenery margins around it)
  const PLAY = Wd.play || { x0: ox, z0: oz, x1: ox + Wd.W, z1: oz + Wd.H };
  const hg = (i, j) => HG[Math.max(0, Math.min(GH - 1, j)) * GW + Math.max(0, Math.min(GW - 1, i))];

  // 4 m detail heights around Bollstad / Hjärtstorp (the banks between houses and roads)
  const HP = Wd.hpatch ? (() => {
    const P = Wd.hpatch, bin = atob(P.u8), a = new Float32Array(bin.length);
    for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i) * 0.25 - 5;
    return { x0: P.x0, z0: P.z0, c: P.cell, w: P.w, h: P.h, a };
  })() : null;
  function hAt(x, z) {
    if (HP) {
      const px = (x - HP.x0) / HP.c, pz = (z - HP.z0) / HP.c;
      if (px >= 0 && pz >= 0 && px < HP.w - 1 && pz < HP.h - 1) {
        const i = Math.floor(px), j = Math.floor(pz), fx = px - i, fz = pz - j, w = HP.w, A = HP.a;
        return A[j * w + i] * (1 - fx) * (1 - fz) + A[j * w + i + 1] * fx * (1 - fz) + A[(j + 1) * w + i] * (1 - fx) * fz + A[(j + 1) * w + i + 1] * fx * fz;
      }
    }
    const gx = (x - ox) / cell;
    const gz = (z - oz) / cell;
    // Outside bounds: smoothly clamp to edge height (no sharp cliff artifact!), deepening into Lake Bolmen on NW water side
    const cx = Math.max(0, Math.min(GW - 1.0001, gx));
    const cz = Math.max(0, Math.min(GH - 1.0001, gz));
    const i = Math.floor(cx), j = Math.floor(cz);
    const fx = cx - i, fz = cz - j;
    let h =
      hg(i, j) * (1 - fx) * (1 - fz) +
      hg(i + 1, j) * fx * (1 - fz) +
      hg(i, j + 1) * (1 - fx) * fz +
      hg(i + 1, j + 1) * fx * fz;
    if (gx < 0 || gz < 0 || gx > GW - 1 || gz > GH - 1) {
      if (h < -0.1) {
        const outD = Math.max(0, -gx, -gz, gx - (GW - 1), gz - (GH - 1)) * cell;
        h = Math.max(-4.0, h - outD * 0.08);
      }
    }
    return h;
  }

  // ---------- Real surroundings beyond the playable map (Lantmäteriet terrain + land cover, low detail) ----------
  let farMesh = null;
  if (Wd.far) {
    const F = Wd.far;
    const fb = Uint8Array.from(atob(F.hgt), c => c.charCodeAt(0));
    const fdv = new DataView(fb.buffer);
    const fcol = Uint8Array.from(atob(F.col), c => c.charCodeAt(0));
    const fh = (i, j) => fdv.getInt16((Math.max(0, Math.min(F.gh - 1, j)) * F.gw + Math.max(0, Math.min(F.gw - 1, i))) * 2, true) / 10;
    const fc = (i, j) => { const k = (j * F.gw + i) * 3; return [fcol[k] / 255, fcol[k + 1] / 255, fcol[k + 2] / 255]; };
    const fg = new Geo();
    const FP = (i, j) => [F.ox + i * F.cell, fh(i, j), F.oz + j * F.cell];
    for (let j = 0; j < F.gh - 1; j++) {
      for (let i = 0; i < F.gw - 1; i++) {
        const c = fc(i, j);
        fg.tri(FP(i, j), FP(i, j + 1), FP(i + 1, j + 1), c);
        fg.tri(FP(i, j), FP(i + 1, j + 1), FP(i + 1, j), c);
      }
    }
    farMesh = ENG.mesh(fg);
  }

  // ---------- Build Terrain, Outer Land, Water & Sky ----------
  const tg = new Geo();
  if (!Wd.stream) {
    const nrm = (i, j) => {
      const dx = hg(i + 1, j) - hg(i - 1, j);
      const dz = hg(i, j + 1) - hg(i, j - 1);
      const l = Math.hypot(dx, 2 * cell, dz) || 1;
      return [-dx / l, (2 * cell) / l, -dz / l];
    };
    const P = (i, j) => [ox + i * cell, hg(i, j), oz + j * cell];
    const UV = (i, j) => [(i * cell) / WM, (j * cell) / HM];
    for (let j = 0; j < GH - 1; j++) {
      for (let i = 0; i < GW - 1; i++) {
        tg.tri(P(i, j), P(i, j + 1), P(i + 1, j + 1), [1, 1, 1], [nrm(i, j), nrm(i, j + 1), nrm(i + 1, j + 1)], [UV(i, j), UV(i, j + 1), UV(i + 1, j + 1)]);
        tg.tri(P(i, j), P(i + 1, j + 1), P(i + 1, j), [1, 1, 1], [nrm(i, j), nrm(i + 1, j + 1), nrm(i + 1, j)], [UV(i, j), UV(i + 1, j + 1), UV(i + 1, j)]);
      }
    }
  }
  const terrainMesh = Wd.stream ? null : ENG.mesh(tg);

  // Huge Lake Bolmen water plane stretching cleanly to the surrounding low-detail mainland shores
  const wg = new Geo();
  wg.quad([-3400, 0, 3400], [3400, 0, 3400], [3400, 0, -3400], [-3400, 0, -3400], [1, 1, 1]);
  const waterMesh = ENG.mesh(wg);

  // Inland ponds sit above Lake Bolmen: each gets its own water sheet at its own level. The builder gives
  // grid-point runs covering the pond plus its shore ring; a square is water when all four corners are listed.
  let pondMesh = null;
  if (Wd.ponds && Wd.ponds.length) {
    const pg = new Geo();
    const C = Wd.cell;
    for (const pd of Wd.ponds) {
      const S = new Set();
      for (const [r, c0, c1] of pd.runs) for (let c = c0; c <= c1; c++) S.add(r * 100000 + c);
      for (const key of S) {
        const r = Math.floor(key / 100000), c = key - r * 100000;
        if (S.has(key + 1) && S.has(key + 100000) && S.has(key + 100001)) {
          const x0 = Wd.ox + c * C, z0 = Wd.oz + r * C, x1 = x0 + C, z1 = z0 + C, y = pd.y;
          pg.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [1, 1, 1]);
        }
      }
    }
    pondMesh = ENG.mesh(pg);
  }

  // Sky Dome (mode 3 renders gradient + sun + clouds from ray dir)
  const sg = new Geo();
  {
    const R = 2900;
    for (let j = 0; j < 10; j++) {
      for (let i = 0; i < 20; i++) {
        const p = (ii, jj) => {
          const t = (jj / 10) * (Math.PI * 0.54) - 0.08;
          const a = (ii / 20) * Math.PI * 2;
          return [Math.cos(t) * Math.cos(a) * R, Math.sin(t) * R, Math.cos(t) * Math.sin(a) * R];
        };
        sg.quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), [1, 1, 1]);
      }
    }
  }
  const skyMesh = ENG.mesh(sg);

  // ---------- Build All 3D Models & Full Island Landmarks / Surrounding Mainland ----------
  // Tannåker (mainland, at the end of the road from the Bolmsö bridges): the map's plain shop is replaced by a
  // detailed ICA To Go and Qstar filling station
  const TANN_B = (() => {
    const T = Wd.tractor, stop = T && T.stops && T.stops.find(s => /Tannåker/.test(s.name));
    const p = stop && T.path[stop.i];
    if (!p || !Wd.bld) return null;
    let best = null, bd = 60;
    for (const b of Wd.bld) { const d = Math.hypot(b.p[0] - p[0], b.p[1] - p[1]); if (b.type === 'shop' && d < bd) { bd = d; best = b; } }
    if (best) Wd.bld = Wd.bld.filter(b => b !== best);
    // The shop and the station stand along the road from the Bolmsö bridges (the stem of the T), on the right-hand
    // side as you come from Bolmsö, facing that road, with the ICA end towards the T-junction.
    let J = null, jd = 80;
    for (const r of Wd.roads || []) for (const e of [r.p[0], r.p[r.p.length - 1]]) { const d = Math.hypot(e[0] - p[0], e[1] - p[1]); if (d < jd) { jd = d; J = e; } }
    const q = T.path[Math.max(0, stop.i - 4)];
    if (!J) return best;
    let dx = J[0] - q[0], dz = J[1] - q[1]; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const rx = -dz, rz = dx;                              // right-hand side when driving towards the junction
    return { p: [J[0] - dx * 36 + rx * 13, J[1] - dz * 36 + rz * 13], r: Math.atan2(-dz, -dx) };   // +u away from the junction, +v towards the road
  })();
  const models = MODELS.buildAll(ENG, Wd.stream ? Object.assign({}, Wd, { bld: [], roads: [] }) : Wd, hAt);
  const STR = (Wd.stream && typeof STREAM !== 'undefined') ? STREAM.create(ENG, Wd, hAt, models, MODELS) : null;
  // no grass where a rock, a deck or a stone wall lies on the ground (a hay wagon is only passing)
  const covered = (x, z) => !FARMX?.deckAt(x, z, 1e9) && (deckInfoAt(x, z, 1e9)?.y ?? -1e9) > terrainAt(x, z) + 0.06;
  if (!gfxMobile) ULTRAX = ULTRA.create(ENG, gl, { stream: STR, hAt, covered });
  if (ULTRAX) document.getElementById('gfxUltra').hidden = false;
  if (gfxPref === 'ultra') applyGfx(ULTRAX ? 'ultra' : 'high');
  const roadTopAt = STR ? STR.roadTopAt : MODELS.createRoadHeight(Wd.roads || [], hAt);
  const terrainAt = STR ? STR.terrainAt : hAt;
  const FARMX = (Wd.tractor && typeof FARM !== 'undefined') ? FARM.create(ENG, Wd, hAt) : null;
  const island = (typeof ISLAND !== 'undefined') ? ISLAND.build(ENG, Wd, hAt) : null;
  const BLD = (STR ? STR.colliders : (models.buildingColliders || [])).slice();
  const TANNX = TANN_B && typeof TANNAKER !== 'undefined' ? TANNAKER.build(ENG, hAt, TANN_B) : null;
  if (TANNX) {
    BLD.push(...TANNX.colliders);
    // the shop here is not the one on the map: whoever has their place where it stands is out in front of it instead
    for (const n of Wd.npcs || []) for (const b of TANNX.colliders) {
      const dx = n.homeX - b.x, dz = n.homeZ - b.z, v = -dx * b.s + dz * b.c;
      if (Math.abs(dx * b.c + dz * b.s) > b.hw || Math.abs(v) > b.hd) continue;
      const out = b.hd + 0.8 - v;
      n.x = n.homeX -= b.s * out; n.z = n.homeZ += b.c * out;
    }
  }
  window.__tann = TANNX;
  const ISLAND_COLS = island && island.colliders ? island.colliders : [];
  const RAILINGS = createRailings();
  for (const r of (FARMX ? FARMX.rails : []).concat(TANNX ? TANNX.rails : [])) RAILINGS.rail(...r);
  for (const b of TANNX ? TANNX.boxes : []) RAILINGS.box(...b);
  const WALK_DECKS = (island && island.walkableDecks ? island.walkableDecks : []).concat(FARMX ? FARMX.decks : [], TANNX ? TANNX.decks : []);
  // ---------- Bolmsöleden: the yellow car ferry between Bolmsö and Sunnaryd on the mainland in the northwest ----------
  // She shuttles back and forth all day: waits at a landing, sails across (about a kilometre), waits at the other.
  // Her vehicle deck is a walkable deck that moves with her, and an elk standing on it is carried across.
  const FERRYRUN = island && island.ferry ? (() => {
    const F = island.ferry, A = F.a, B = F.b, LEN = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const ux = (B[0] - A[0]) / LEN, uz = (B[1] - A[1]) / LEN, fx = Math.sin(F.ry), fz = Math.cos(F.ry);
    const st = { s: 0, v: 0, dir: 1, wait: 8, x: A[0], z: A[1], onDeck: false, said: '' };
    const HALF = 17, VMAX = 12;
    // The cabin on the starboard side and the bulwarks, in the ferry's own frame (lat to starboard, along the deck)
    const CABIN = { lat: 3.95, hw: 1.45, hd: 5.6, top: 6.2 }, HULL = { hw: 5.3, hd: 14 }, RAIL = { lat: 4.87, hd: 12, top: 1.05 };
    const deck = { name: 'Bolmsöleden', surface: 'asphalt', startX: 0, startZ: 0, dirX: fx, dirZ: fz, len: HALF * 2, halfW: 4.9, yStart: F.deckY, yEnd: F.deckY };
    WALK_DECKS.push(deck);
    const place = () => { st.x = A[0] + ux * st.s; st.z = A[1] + uz * st.s; deck.startX = st.x - fx * HALF; deck.startZ = st.z - fz * HALF; };
    place();
    const onDeck = e => {
      const rx = e.x - st.x, rz = e.z - st.z, along = rx * fx + rz * fz, lat = rx * fz - rz * fx;
      return Math.abs(along) < HALF && Math.abs(lat) < 5.1 && e.y > F.deckY - 0.6;
    };
    // What stops an elk (src/railings.js) and the camera: the cabin for one on deck, and the hull for one that swims
    const solid = () => [
      { x: st.x + CABIN.lat * fz, z: st.z - CABIN.lat * fx, hw: CABIN.hw, hd: CABIN.hd, c: fz, s: -fx, base: F.deckY, top: F.deckY + CABIN.top, below: 0.3 },
      { x: st.x, z: st.z, hw: HULL.hw, hd: HULL.hd, c: fz, s: -fx, base: -2, top: F.deckY - 1.15, below: 1 }];
    // Keep an elk on the deck (hooves at height y) inside the bulwarks; it can jump over those
    function pushOut(x, z, y) {
      const rx = x - st.x, rz = z - st.z;
      if (Math.abs(rx) + Math.abs(rz) > 40 || y < F.deckY - 0.3) return [x, z];
      let along = rx * fx + rz * fz, lat = rx * fz - rz * fx;
      if (y < F.deckY + RAIL.top && Math.abs(along) < RAIL.hd && Math.abs(lat) < RAIL.lat + 0.3) lat = Math.max(-RAIL.lat + 0.6, Math.min(RAIL.lat - 0.6, lat));
      return [st.x + along * fx + lat * fz, st.z + along * fz - lat * fx];
    }
    // Is she in, so that you can walk aboard? back: on the mainland side
    const docked = back => st.v < 0.5 && Math.abs(st.s - (back ? LEN : 0)) < 1;
    const lamps = [['red', 2.95, [0.98, 0.16, 0.12]], ['green', 2.58, [0.16, 0.92, 0.35]]].map(([name, y, col]) => {
      const g = new Geo();
      g.box(M4.T(0, y, -0.13), 0.21, 0.21, 0.04, col);
      return [name, ENG.mesh(g)];
    });
    const light = dock => docked(dock === B) ? 'green' : 'red';
    function update(dt, elk, playing, worldSeconds) {
      const was = st.onDeck;
      st.onDeck = playing && onDeck(elk);
      const toB = st.dir > 0;
      if (st.onDeck && !was) markDone('ferry');
      if (st.onDeck && !was && st.v < 0.5) say(toB ? 'Ombord på Bolmsöleden! Färjan går snart över till fastlandet vid Sunnaryd.' : 'Ombord på Bolmsöleden! Färjan går snart tillbaka till Bolmsö.', 3200);
      const ox = st.x, oz = st.z, waiting = st.wait > 0;
      if (worldSeconds != null) {
        MPSYNC.syncFerry(FERRYRUN, worldSeconds);
      } else if (waiting) {
        st.wait -= dt;
      } else {
        // speed up, cruise, slow down into the other landing
        const left = toB ? LEN - st.s : st.s;
        const vt = Math.min(VMAX, Math.max(1.2, Math.sqrt(2 * 0.45 * left)));
        st.v += Math.max(-1.2 * dt, Math.min(0.6 * dt, vt - st.v));
        st.s += st.dir * st.v * dt;
        if ((toB && st.s >= LEN) || (!toB && st.s <= 0)) {
          st.s = toB ? LEN : 0; st.v = 0; st.dir = -st.dir; st.wait = 20;
        }
      }
      if (waiting && st.wait <= 0) {
        if (Math.hypot(elk.x - st.x, elk.z - st.z) < 160) AUDIO.horn?.(0.35, 1.6);
        if (st.onDeck) say(st.dir > 0 ? 'Bolmsöleden lägger ut mot Sunnaryd på fastlandet. Stå kvar på bildäcket!' : 'Bolmsöleden lägger ut mot Bolmsö.', 3200);
      } else if (!waiting && st.wait > 0 && st.onDeck) {
        say(st.dir < 0 ? 'Framme vid Sunnaryd på fastlandet! Gå i land och utforska. Färjan går tillbaka om en stund.' : 'Tillbaka på Bolmsö!', 3600);
      }
      place();
      // carry the elk standing on the deck
      if (st.onDeck) { elk.x += st.x - ox; elk.z += st.z - oz; }
    }
    function draw() {
      const bob = st.v > 0.5 ? Math.sin(performance.now() / 900) * 0.04 : 0;
      ENG.draw(F.mesh, M4.ch(M4.T(st.x, bob, st.z), M4.RY(F.ry)), 0);
      for (const [dock, at] of [[A, F.signalA], [B, F.signalB]]) ENG.draw(lamps.find(l => l[0] === light(dock))[1], at, 0);
    }
    const hits = (x, z, pad) => SOLID.inBox(solid()[1], x, z, pad);
    // The hull pushes a boat in her way aside
    const shove = b => { [b.x, b.z] = SOLID.pushOut([solid()[1]], b.x, b.z, 1.2); };
    return { update, draw, pushOut, solid, hits, shove, docked, light, st, F, LEN, VMAX };
  })() : null;
  window.__ferryRun = FERRYRUN;
  // the jetties and piers (bryggor): walkable wooden decks
  const JETTY_DECKS = models.jettyDecks || [];
  for (const d of JETTY_DECKS) WALK_DECKS.push(d);
  const PIERS = JETTY_DECKS.concat(WALK_DECKS.filter(d => /^Bolmsöledens/.test(d.name)));   // the ferry's piers too
  for (const d of PIERS) RAILINGS.deck(d);
  function onJetty(x, z, pad = 0) {
    for (let i = 0; i < PIERS.length; i++) {
      const d = PIERS[i], rx = x - d.startX, rz = z - d.startZ;
      const t = rx * d.dirX + rz * d.dirZ;
      if (t >= -0.3 && t <= d.len + pad && Math.abs(-rx * d.dirZ + rz * d.dirX) <= d.halfW + pad) return true;
    }
    return false;
  }
  const logColliders = models.logColliders || [];

  // Granite rocks breaking the surface off Bollstad: drawn as low weathered domes, and the elk can climb onto them
  const LAKE_ROCKS = Wd.lakeRocks || [];
  let lakeRockMesh = null;
  if (LAKE_ROCKS.length) {
    const rg = new Geo();
    LAKE_ROCKS.forEach((k, i) => {
      const base = M4.ch(M4.T(k.x, 0, k.z), M4.RY(k.r));
      const gr = [[0.47, 0.46, 0.45], [0.40, 0.40, 0.41], [0.53, 0.51, 0.48]];
      rg.mat = ENG.MAT.ROCK;
      rg.sph(M4.ch(base, M4.S(k.w / 2, k.top, k.l / 2)), 1.0, 12, 7, gr[i % 3]);
      // a few lumps so the outline isn't a perfect ellipse
      for (let j = 0; j < 3; j++) {
        const f = (j - 1) * 0.32, side = (j % 2 ? 1 : -1) * 0.18;
        rg.sph(M4.ch(base, M4.T(side * k.w, 0, f * k.l), M4.S(k.w * 0.34, k.top * 0.82, k.l * 0.22)), 1.0, 8, 5, gr[(i + j + 1) % 3]);
      }
      rg.mat = ENG.MAT.MOSS;   // pale lichen patches on top
      rg.sph(M4.ch(base, M4.T(k.w * 0.08, k.top * 0.93, -k.l * 0.12), M4.S(k.w * 0.22, 0.06, k.l * 0.16)), 1.0, 6, 3, [0.58, 0.60, 0.48]);
      rg.mat = -1;
    });
    lakeRockMesh = ENG.mesh(rg);
  }
  // The bay by the start house: stone piers, decks, beaches, hidden stones, hedge, flagpole and the villagers who swim
  const BAYX = Wd.bay ? BAY.create(ENG, Wd.bay, { hAt, groundAt: terrainAt, footAt: (x, z) => roadTopAt(x, z) ?? hAt(x, z), rocks: LAKE_ROCKS, say: (m, ms) => say(m, ms) }) : null;
  window.__bay = BAYX;
  // The 200-year-old stone wall along the road at Hjärtstorp: rounded field stones (2-5 dm) piled about
  // 0.85 m high, grown over with grass and flowers beside it and here and there on top
  const STONE_WALLS = Wd.stoneWalls || [];
  let stoneWallMesh = null;
  const WALL_SEGS = [];
  if (STONE_WALLS.length) {
    const g = new Geo();
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const GRANITE = [[0.52, 0.50, 0.48], [0.44, 0.43, 0.42], [0.58, 0.54, 0.50], [0.40, 0.39, 0.40], [0.55, 0.47, 0.42], [0.48, 0.47, 0.44]];
    const FLOWERS = [[0.97, 0.97, 0.92], [0.98, 0.86, 0.18], [0.52, 0.42, 0.86], [0.90, 0.42, 0.66], [0.96, 0.96, 0.98], [0.86, 0.22, 0.18]];
    for (const W of STONE_WALLS) {
      seed = (W.seed || 7) * 7919;
      const P = W.p;
      for (let i = 0; i < P.length - 1; i++) WALL_SEGS.push([P[i][0], P[i][1], P[i + 1][0], P[i + 1][1]]);
      // walk along the wall in small steps
      let acc = 0;
      for (let i = 0; i < P.length - 1; i++) {
        const ax = P[i][0], az = P[i][1], bx = P[i + 1][0], bz = P[i + 1][1];
        const L = Math.hypot(bx - ax, bz - az);
        if (L < 0.01) continue;
        const ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux;
        for (let t = acc; t < L; t += 0.34) {
          const cx = ax + ux * t, cz = az + uz * t;
          const stone = (o, y, r0, r1) => {
            const r = r0 + (r1 - r0) * rnd();
            const sx = cx + nx * (o + (rnd() - 0.5) * 0.08) + ux * (rnd() - 0.5) * 0.12;
            const sz = cz + nz * (o + (rnd() - 0.5) * 0.08) + uz * (rnd() - 0.5) * 0.12;
            const gy = hAt(sx, sz);
            const mossy = y > 0.5 && rnd() < 0.35;
            g.mat = mossy ? ENG.MAT.MOSS : ENG.MAT.ROCK;
            const c = mossy ? [0.42, 0.48, 0.30] : GRANITE[Math.floor(rnd() * GRANITE.length)];
            g.sph(M4.ch(M4.T(sx, gy + y + (rnd() - 0.5) * 0.05, sz), M4.RY(rnd() * 6.28), M4.S(r * (0.95 + rnd() * 0.3), r * (0.75 + rnd() * 0.2), r * (0.9 + rnd() * 0.25))), 1.0, 6, 4, c);
          };
          stone(-0.36, 0.17, 0.18, 0.25);
          stone(0.36, 0.17, 0.18, 0.25);
          if (rnd() < 0.85) stone(-0.18, 0.44, 0.14, 0.21);
          if (rnd() < 0.85) stone(0.18, 0.44, 0.14, 0.21);
          if (rnd() < 0.8) stone((rnd() - 0.5) * 0.12, 0.66, 0.11, 0.18);
          if (rnd() < 0.5) stone(0, 0.28, 0.24, 0.3);           // filler in the core
          g.mat = -1;
          // grass and flowers along the foot of the wall, now and then on top
          for (let k = 0; k < 3; k++) {
            const top = rnd() < 0.18;
            const side = rnd() < 0.5 ? -1 : 1;
            const o = top ? (rnd() - 0.5) * 0.3 : side * (0.5 + rnd() * 0.45);
            const fx = cx + nx * o + ux * (rnd() - 0.5) * 0.3, fz = cz + nz * o + uz * (rnd() - 0.5) * 0.3;
            const fy = hAt(fx, fz) + (top ? 0.74 : 0);
            const hgt = 0.18 + rnd() * (top ? 0.2 : 0.45);
            if (rnd() < 0.55) {
              // flower: thin stem and a small head
              const col = FLOWERS[Math.floor(rnd() * FLOWERS.length)];
              g.box(M4.T(fx, fy + hgt / 2, fz), 0.015, hgt, 0.015, [0.30, 0.48, 0.18]);
              g.sph(M4.T(fx, fy + hgt, fz), 0.035 + rnd() * 0.03, 5, 3, col);
            } else {
              // grass tuft
              const gc = [0.32 + rnd() * 0.1, 0.50 + rnd() * 0.12, 0.20];
              for (let q = 0; q < 3; q++) {
                const a = rnd() * 6.28, lx = Math.cos(a) * 0.07, lz = Math.sin(a) * 0.07;
                g.triDouble([fx - lz, fy, fz + lx], [fx + lz, fy, fz - lx], [fx + lx * 2, fy + hgt, fz + lz * 2], gc);
              }
            }
          }
        }
        acc = 0;
      }
    }
    stoneWallMesh = ENG.mesh(g);
  }
  // ---------- the terrace (altan) on the lake side of the start house (house 2, Urban and Lisa's) ----------
  // Built in the house's own frame (local x along the long wall, local +z = the front door side, -z = the lake side),
  // on posts above the falling ground, with a glazed door into the house and stairs down towards the lake.
  let terraceMesh = null, TERRACE_INFO = null;
  const TERRACE_DECKS = [];
  {
    const hb = (Wd.bld || []).find(b => b.type === 'house' && Wd.family && Math.hypot(b.p[0] - Wd.family.lower[0], b.p[1] - Wd.family.lower[1]) < 3);
    if (hb) {
      const [hx, hz] = hb.p, cr = Math.cos(hb.r), sr = Math.sin(hb.r);
      const W = (lx, lz) => [hx + lx * cr - lz * sr, hz + lx * sr + lz * cr];            // house-local -> world
      const y1 = Math.max(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => hAt(...W(u * hb.w / 2, v * hb.d / 2))));
      const B = M4.ch(M4.T(hx, y1, hz), M4.RY(-hb.r));
      const gl = (lx, lz) => hAt(...W(lx, lz)) - y1;                                    // ground height in the frame
      const g = new Geo();
      const deckA = [0.52, 0.42, 0.32], deckB = [0.47, 0.38, 0.29], post = [0.42, 0.34, 0.26], white = [0.95, 0.94, 0.91];
      const FL = 0.3, x0 = -4.7, x1 = 4.7, z0 = -hb.d / 2 - 0.13, z1 = z0 - 3.6;      // floor top, extent
      const zc = (z0 + z1) / 2, dep = z0 - z1, wid = x1 - x0;
      // floor boards (running along the wall), with a frame beam round the edge
      const nb = 24;
      for (let k = 0; k < nb; k++) {
        const z = z0 - (k + 0.5) * dep / nb;
        g.box(M4.mul(B, M4.T(0, FL - 0.035, z)), wid, 0.07, dep / nb - 0.012, k % 3 === 1 ? deckB : deckA);
      }
      g.box(M4.mul(B, M4.T(0, FL - 0.17, z1 + 0.05)), wid, 0.2, 0.1, post);
      for (const x of [x0 + 0.05, x1 - 0.05]) g.box(M4.mul(B, M4.T(x, FL - 0.17, zc)), 0.1, 0.2, dep, post);
      // posts down to the ground (under the outer edge and the middle)
      for (const x of [x0 + 0.12, -1.6, 1.6, x1 - 0.12]) for (const z of [z1 + 0.12, zc]) {
        const gy = Math.min(gl(x, z), FL - 0.3), h = FL - 0.07 - gy + 0.3;
        g.box(M4.mul(B, M4.T(x, FL - 0.07 - h / 2, z)), 0.14, h, 0.14, post);
      }
      // a skirt of vertical boards hides the crawl space where the ground falls away
      for (let x = x0 + 0.1; x < x1; x += 0.16) {
        const gy = gl(x, z1), h = FL - 0.07 - gy;
        if (h > 0.08) g.box(M4.mul(B, M4.T(x, FL - 0.07 - h / 2, z1 + 0.02)), 0.12, h, 0.03, deckB);
      }
      for (const x of [x0, x1]) for (let z = z0 - 0.1; z > z1; z -= 0.16) {
        const gy = gl(x, z), h = FL - 0.07 - gy;
        if (h > 0.08) g.box(M4.mul(B, M4.T(x + (x < 0 ? 0.02 : -0.02), FL - 0.07 - h / 2, z)), 0.03, h, 0.12, deckB);
      }
      // stairs down from the lake-side edge, beside the door
      const sx = 2.9, sw = 1.3;
      let n = 0, zs = z1;
      while (n < 14) {
        const ty = FL - (n + 1) * 0.18;
        if (ty <= gl(sx, zs - 0.15) + 0.06) break;
        n++; zs -= 0.28;
      }
      for (let k = 0; k < n; k++) {
        const ty = FL - (k + 1) * 0.18, z = z1 - (k + 0.5) * 0.28;
        const gy = Math.min(gl(sx, z), ty - 0.1);
        g.box(M4.mul(B, M4.T(sx, ty - 0.03, z)), sw, 0.05, 0.3, deckA);                   // tread
        g.box(M4.mul(B, M4.T(sx, (ty - 0.06 + gy) / 2, z + 0.13)), sw, Math.max(0.05, ty - 0.06 - gy), 0.03, deckB);   // riser
      }
      const zEnd = z1 - n * 0.28, yEnd = FL - n * 0.18;
      const UNDER = 3;   // the lawn is lower than the floor, but not so low that the elk fits underneath
      // stringers and stair handrails
      for (const s of [-1, 1]) {
        const xs = sx + s * (sw / 2 + 0.04);
        RAILINGS.rail(...W(xs, z1 + 0.05), ...W(xs, zEnd), y1 + FL, 1.0, 0.3, UNDER);
        const len = Math.hypot(n * 0.28, n * 0.18), ang = Math.atan2(n * 0.18, n * 0.28);
        g.box(M4.ch(B, M4.T(xs, (FL + yEnd) / 2 - 0.12, (z1 + zEnd) / 2), M4.RX(-ang)), 0.06, 0.24, len, post);
        g.box(M4.ch(B, M4.T(xs, (FL + yEnd) / 2 + 0.88, (z1 + zEnd) / 2), M4.RX(-ang)), 0.07, 0.07, len + 0.1, white);
        g.box(M4.mul(B, M4.T(xs, yEnd + 0.45, zEnd + 0.1)), 0.09, 0.9, 0.09, white);
      }
      // railing (white, with balusters) round the open sides, with a gap at the stairs
      const rail = (ax, az, bx, bz) => {
        RAILINGS.rail(...W(ax, az), ...W(bx, bz), y1 + FL, 1.0, 0.3, UNDER);
        const L = Math.hypot(bx - ax, bz - az), mx = (ax + bx) / 2, mz = (az + bz) / 2, alongX = Math.abs(bx - ax) > Math.abs(bz - az);
        g.box(M4.mul(B, M4.T(mx, FL + 0.95, mz)), alongX ? L : 0.09, 0.07, alongX ? 0.09 : L, white);
        g.box(M4.mul(B, M4.T(mx, FL + 0.1, mz)), alongX ? L : 0.07, 0.06, alongX ? 0.07 : L, white);
        const nbal = Math.max(1, Math.round(L / 0.13));
        for (let k = 0; k <= nbal; k++) {
          const t = k / nbal, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
          g.box(M4.mul(B, M4.T(x, FL + 0.52, z)), k === 0 || k === nbal ? 0.1 : 0.045, k === 0 || k === nbal ? 1.0 : 0.85, k === 0 || k === nbal ? 0.1 : 0.045, white);
        }
      };
      rail(x0 + 0.05, z0, x0 + 0.05, z1 + 0.05);
      rail(x1 - 0.05, z0, x1 - 0.05, z1 + 0.05);
      rail(x0 + 0.05, z1 + 0.05, sx - sw / 2 - 0.05, z1 + 0.05);
      rail(sx + sw / 2 + 0.05, z1 + 0.05, x1 - 0.05, z1 + 0.05);
      // glazed door into the house (between the back-wall windows)
      const dx = 1.88, wb = 0.34;
      const dm = M4.ch(B, M4.T(dx, wb, -hb.d / 2), M4.RY(Math.PI));
      g.box(M4.mul(dm, M4.T(0, 1.08, 0.03)), 1.18, 2.2, 0.08, white);
      g.box(M4.mul(dm, M4.T(0, 1.06, 0.06)), 0.98, 2.06, 0.07, white);
      for (const [py, ph] of [[0.62, 0.78], [1.5, 0.78]]) g.box(M4.mul(dm, M4.T(0, py, 0.1)), 0.74, ph, 0.03, [0.12, 0.2, 0.27]);
      g.box(M4.mul(dm, M4.T(0.36, 1.05, 0.13)), 0.04, 0.14, 0.05, [0.7, 0.7, 0.68]);   // handle
      g.box(M4.mul(dm, M4.T(0, -0.02, 0.2)), 1.2, 0.05, 0.3, white);                    // threshold
      // an outdoor table with two chairs, and Lisa's pelargoner in pots along the railing
      const tm = M4.mul(B, M4.T(-1.8, FL, zc - 0.2));
      RAILINGS.box(...W(-1.8, zc - 0.2), 1.25, 0.4, cr, sr, y1 + FL, 0.8);   // the table with its chairs
      g.box(M4.mul(tm, M4.T(0, 0.72, 0)), 1.4, 0.05, 0.8, [0.6, 0.48, 0.34]);
      for (const [lx, lz] of [[-0.6, -0.32], [0.6, -0.32], [-0.6, 0.32], [0.6, 0.32]]) g.box(M4.mul(tm, M4.T(lx, 0.36, lz)), 0.06, 0.72, 0.06, [0.5, 0.4, 0.3]);
      for (const s of [-1, 1]) {
        const cm = M4.mul(tm, M4.T(s * 1.05, 0, 0));
        g.box(M4.mul(cm, M4.T(0, 0.44, 0)), 0.45, 0.05, 0.45, white);
        g.box(M4.mul(cm, M4.T(s * 0.21, 0.72, 0)), 0.04, 0.6, 0.45, white);
        for (const [lx, lz] of [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]]) g.box(M4.mul(cm, M4.T(lx, 0.22, lz)), 0.04, 0.44, 0.04, white);
      }
      for (const [px, pz] of [[x0 + 0.35, z1 + 0.35], [x0 + 0.35, z0 - 0.6], [x1 - 0.35, z1 + 0.35], [sx - sw / 2 - 0.35, z1 + 0.3], [0.9, z0 - 0.35]]) {
        const pm = M4.mul(B, M4.T(px, FL, pz));
        g.cyl(pm, 0.13, 0.17, 0.3, 10, [0.72, 0.36, 0.22]);                                 // terracotta pot
        g.sph(M4.ch(pm, M4.T(0, 0.42, 0), M4.S(1, 0.7, 1)), 0.24, 8, 6, [0.2, 0.42, 0.16]); // leaves
        for (let k = 0; k < 6; k++) {
          const a = k * 1.05 + px;
          g.sph(M4.mul(pm, M4.T(Math.sin(a) * 0.15, 0.55 + (k % 2) * 0.06, Math.cos(a) * 0.15)), 0.075, 6, 5, k % 3 ? [0.86, 0.1, 0.12] : [0.95, 0.3, 0.38]);
        }
      }
      terraceMesh = ENG.mesh(g);
      // walkable: the floor, and the stairs as a slope down to the ground
      const [fx, fz] = W(x0, zc), dirX = cr, dirZ = sr;
      // (edge: no deck outside the railing, and nobody steps up through it from the lawn)
      TERRACE_DECKS.push({ edge: 0, step: 0.75, startX: fx, startZ: fz, dirX, dirZ, len: wid, halfW: dep / 2, yStart: y1 + FL, yEnd: y1 + FL, surface: 'wood' });
      if (n > 0) {
        const [s0x, s0z] = W(sx, z1 + 0.1), [s1x, s1z] = W(sx, zEnd);
        const L = Math.hypot(s1x - s0x, s1z - s0z);
        TERRACE_DECKS.push({ edge: 0, step: 0.75, startX: s0x, startZ: s0z, dirX: (s1x - s0x) / L, dirZ: (s1z - s0z) / L, len: L, halfW: sw / 2, yStart: y1 + FL, yEnd: y1 + yEnd, surface: 'wood' });
      }
      for (const d of TERRACE_DECKS) WALK_DECKS.push(d);
      // the terrace door (Urban's bird room) and the view out over the lake from the terrace
      const [ddx, ddz] = W(1.88, -hb.d / 2 - 0.7), [ex0, ez0] = W(0.6, z1 + 0.9), [lx0, lz0] = W(0.6, z1 - 60);
      TERRACE_INFO = { door: [ddx, ddz], y: y1 + FL, eye: [ex0, y1 + FL + 1.65, ez0], tgt: [lx0, y1 - 2, lz0], out: W(1.88, -hb.d / 2 - 1.6), h: Math.atan2(lx0 - ex0, lz0 - ez0),
        // house frame, to tell where the elk stands relative to the wall and the door
        hx, hz, cr, sr, wallZ: -hb.d / 2, doorX: 1.88 };
      window.__terrace = { n, y1, W, hb, info: () => TERRACE_INFO };
    }
  }
  // pasture fences: grey wooden posts with two wires
  let fenceMesh = null;
  if ((Wd.fences || []).length) {
    const g = new Geo();
    for (const f of Wd.fences) {
      for (let i = 0; i < f.p.length; i++) {
        const [x, z] = f.p[i], y = hAt(x, z);
        g.box(M4.T(x, y + 0.6, z), 0.1, 1.2, 0.1, [0.5, 0.47, 0.42]);
        if (i > 0) {
          const [px, pz] = f.p[i - 1], py = hAt(px, pz);
          const L = Math.hypot(x - px, z - pz), yaw = Math.atan2(x - px, z - pz), pit = -Math.atan2(y - py, L);
          for (const h of [0.55, 0.95]) g.box(M4.ch(M4.T((x + px) / 2, (y + py) / 2 + h, (z + pz) / 2), M4.RY(yaw), M4.RX(pit)), 0.015, 0.015, L, [0.55, 0.55, 0.55]);
        }
      }
    }
    fenceMesh = ENG.mesh(g);
  }
  function stoneWallAt(x, z) {
    let best = 1e9;
    for (const [ax, az, bx, bz] of WALL_SEGS) {
      if (x < Math.min(ax, bx) - 1 || x > Math.max(ax, bx) + 1 || z < Math.min(az, bz) - 1 || z > Math.max(az, bz) + 1) continue;
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
    return best < 0.55 ? hAt(x, z) + 0.82 * Math.sqrt(1 - (best / 0.55) ** 2) : null;
  }

  function lakeRockAt(x, z) {
    for (const k of LAKE_ROCKS) {
      const dx = x - k.x, dz = z - k.z;
      if (Math.abs(dx) > k.l || Math.abs(dz) > k.l) continue;
      const c = Math.cos(k.r), s = Math.sin(k.r);
      const lx = (dx * c - dz * s) / (k.w / 2 + 0.2), lz = (dx * s + dz * c) / (k.l / 2 + 0.2);
      const u = lx * lx + lz * lz;
      if (u < 1) return k.top * Math.sqrt(1 - u);
    }
    return null;
  }

  // Within pad metres of the Coronet's hull, where she lies at her buoy
  const atCoronet = (x, z, pad) => {
    const dx = x - COR_AT.x, dz = z - COR_AT.z, s = Math.sin(COR_AT.h), c = Math.cos(COR_AT.h);
    return Math.abs(dx * c - dz * s) < CORONET.BEAM / 2 + pad && Math.abs(dx * s + dz * c) < CORONET.LEN / 2 + pad;
  };

  // The little wooden boat, tied to a pole between the shore below the start house and the innermost rock
  // Where no small boat can go: land and shallows, stones, jetties, the Coronet, the ferry and the edge of the map
  const boatStop = (x, z) => hAt(x, z) > -0.32 || lakeRockAt(x, z) !== null || BAYX?.blocked(x, z) || onJetty(x, z, 0.4) || atCoronet(x, z, 0.3) || !!FERRYRUN?.hits(x, z, 0.6) ||
    x < PLAY.x0 + 30 || x > PLAY.x1 - 30 || z < PLAY.z0 + 30 || z > PLAY.z1 - 30;
  const boatBump = b => {
    try { AUDIO.land(); } catch (_) {}
    if (b.aboard && BAYX?.reefAt(b.x, b.z, 3)) say('Duns! En sten precis under ytan.', 2600);
  };
  const BOATX = Wd.stream && typeof BOAT !== 'undefined' ? BOAT.create(ENG, {
    pole: { x: (Wd.boatPole || [-22, -34])[0], z: (Wd.boatPole || [-22, -34])[1], h: -Math.PI / 2 },
    blocked: (x, z) => boatStop(x, z) || !!RYDSX?.covers(x, z, 0.1),
    bed: (x, z) => hAt(x, z),
    bump: () => boatBump(BOATX.state),
  }) : null;
  window.__boat = BOATX;
  // The white Ryds 460 with an outboard motor, moored in front of the start house
  const RYDSX = Wd.bay?.ryds ? RYDS.create(ENG, {
    at: Wd.bay.ryds, hAt, blocked: (x, z) => boatStop(x, z) || !!BOATX?.covers(x, z, 0.1),
    bump: () => boatBump(RYDSX.state), say: (m, ms) => say(m, ms), how: (...a) => how(...a), clock: () => fetchClock(),
  }) : null;
  window.__ryds = RYDSX;
  const afloat = () => !!(BOATX?.aboard || RYDSX?.aboard);   // the elk is in one of the small boats

  // Urban, his barn keys, and the old grey tractor in the long barn by house 10
  const inAnyBuilding = (x, z) => SOLID.inside(BLD, x, z, 0.3);
  const walkRoute = createWalkRoutes(BLD);   // round the houses, for the family and Urban
  const guideTips = { getDone: () => done, onTip: GUIDE.noteTip };
  const BARNX = Wd.urban && Wd.barnTractor && typeof BARN !== 'undefined' ? BARN.create(ENG, {
    ...guideTips,
    U: Wd.urban, B: Wd.barnTractor, hAt, inBuilding: inAnyBuilding, walkRoute, say: (m, ms) => say(m, ms),
    footing: (x, z) => Math.max(hAt(x, z), roadTopAt(x, z) ?? -Infinity),
    // trees, parked cars, props and the farmers' tractors stop it
    pushOut: (x, z) => {
      [x, z] = collideTrees(x, z, 0.3);
      if (FAMX) [x, z] = FAMX.pushOut(x, z, 0.9);
      if (FARMX) [x, z] = FARMX.pushOut(x, z, hAt(x, z));
      return POLICE.collide(x, z);
    },
    // bridges and other walkable decks the tractor can drive on (not the hay wagons of the other tractors)
    deckY: (x, z, curY) => { const d = deckInfoAt(x, z, curY); return d ? d.y : null; },
  }) : null;
  window.__barn = BARNX;
  // Urban drives the tractor home when it has stood outside for an hour
  // Offline, Urban and Gösta count their hour by the wall clock, so it passes while the game is paused or
  // in the background too. Test mode uses the game clock instead, so stepped tests are repeatable.
  const fetchClock = () => TEST.on ? T : Date.now() / 1000;
  const FETCHX = BARNX ? TRACTORFETCH.create(BARNX, (m, ms) => say(m, ms), fetchClock) : null;
  window.__fetch = FETCHX;
  // The rest of the family: Lisa, Gösta, Yvonne, Åsa, Oskar and the kids Vidar, Jonathan, Elin, Alva and Erik
  const FAMX = Wd.family && typeof FAMILY !== 'undefined' ? FAMILY.create(ENG, {
    ...guideTips,
    say: (m, ms) => { if (!BDX?.active) say(m, ms); },   // not in front of the birds during the bird contest
    F: Wd.family, hAt, inBuilding: inAnyBuilding, walkRoute, boat: BOATX,
    offWalls: (x, z) => SOLID.pushOut(BLD, x, z, -0.4),   // the colliders reach 0.75 m outside the walls
    urban: BARNX ? BARNX.urban : null,
    footing: (x, z) => Math.max(hAt(x, z), roadTopAt(x, z) ?? -Infinity),
    deckY: (x, z, curY) => { const d = deckInfoAt(x, z, curY); return d ? d.y : null; },
    // Oskar asks the elk along to Värnamo (the mountain-bike minigame in src/mtb.js)
    canInvite: () => activities.canInvite(), invite: tip => { releaseMouse(); activities.invite(tip); }, drawRack: (M, eye) => { if (MTBX) MTBX.drawRack(M, eye); },
    barn: Wd.barnTractor ? (() => { const B = Wd.barnTractor, u = B.w / 2; return [B.x + Math.cos(B.r) * B.door * u, B.z + Math.sin(B.r) * B.door * u]; })() : null,
  }) : null;
  window.__fam = FAMX;
  // Gösta takes the wooden boat back to its pole when it has been left somewhere else for an hour
  const BOATFETCHX = BOATX && typeof BOATFETCH !== 'undefined' ? BOATFETCH.create(BOATX,
    () => FAMX?.people.find(a => a.name === 'Gösta') || null,
    Wd.family?.spots?.fish || [BOATX.npcHome().x, BOATX.npcHome().z], (m, ms) => say(m, ms), fetchClock) : null;
  window.__boatFetch = BOATFETCHX;
  // Kantarellplockning at Haganäs: the elk against Lisa and Åsa (who leave home for the forest while it lasts)
  const SVX = FAMX && typeof SVAMP !== 'undefined' ? SVAMP.create(ENG, {
    onComplete: () => completed('svamp'),
    hAt, inBuilding: inAnyBuilding, say: (m, ms) => say(m, ms),
    people: () => FAMX.people.filter(a => a.name === 'Lisa' || a.name === 'Åsa').map(a => ({ name: a.name, look: a.c, s: a.s })),
    onStart: () => { for (const a of FAMX.people) if (a.name === 'Lisa' || a.name === 'Åsa') a.away = true; },
    onClose: () => { for (const a of FAMX.people) a.away = false; },
    ask: o => askStart(o),
    // the world stands still behind the result card
    onResult: () => { clearKeys(); releaseMouse(); session.pause(); }, relock: () => { session.resume(); relockMouse(); }
  }) : null;
  window.__svamp = SVX;
  // Fågelskådning: Urban's bird room behind the terrace door, and the contest out on the terrace
  const ROOMX = typeof BIRDROOM !== 'undefined' ? deferredScene(() => BIRDROOM.create(ENG)) : null;
  Object.defineProperty(window, '__room', { get: () => ROOMX?.instance });
  const BDX = typeof BIRDS !== 'undefined' ? BIRDS.create({
    onComplete: () => completed('birds'),
    say: (m, ms) => say(m, ms), room: ROOMX,
    onTerrace: () => { if (TERRACE_INFO) { elk.x = TERRACE_INFO.out[0]; elk.z = TERRACE_INFO.out[1]; elk.y = elk.gy = TERRACE_INFO.y; elk.vy = 0; elk.sp = 0; elk.h = TERRACE_INFO.h; } },
    onExit: () => { if (TERRACE_INFO) { elk.x = TERRACE_INFO.out[0]; elk.z = TERRACE_INFO.out[1]; elk.y = elk.gy = TERRACE_INFO.y; elk.vy = 0; elk.sp = 0; elk.h = TERRACE_INFO.h; } say('Tillbaka ute på altanen. Urban stannar inne hos fåglarna.', 2400); }
  }) : null;
  window.__birds = BDX;
  function tractorMove(dt) {
    let fwd = jz + PADX.y + PADX.rt - PADX.lt, turn = jx + PADX.x;
    if (K.KeyW || K.ArrowUp) fwd += 1;
    if (K.KeyS || K.ArrowDown) fwd -= 1;
    if (K.KeyA || K.ArrowLeft) turn -= 1;
    if (K.KeyD || K.ArrowRight) turn += 1;
    fwd = Math.max(-1, Math.min(1, fwd)); turn = Math.max(-1, Math.min(1, turn));
    const fast = !!(K.ShiftLeft || K.ShiftRight || PADX.fast || (joy && Math.hypot(jx, jz) > 0.78));
    const r = BARNX.drive(dt, fwd, turn, fast);
    camera.rotate(r.dh);
    const st = BARNX.seat();
    elk.x = st.x; elk.z = st.z; elk.y = st.y; elk.gy = st.y; elk.vy = 0; elk.h = st.h;
    elk.drivePose = { wheel: st.wheel };
    elk.sp = 0; elk.swim = false; elk.idle = 0;
    elk.stam = Math.min(100, elk.stam + dt * 6);
    stamBar.style.width = Math.round(elk.stam) + '%';
    const gl = 'Traktor';
    if (gaitEl.textContent !== gl) gaitEl.textContent = gl;
  }
  function boatMove(dt) {
    const ryds = RYDSX?.aboard, craft = ryds ? RYDSX : BOATX;
    let fwd = jz + PADX.y + PADX.rt - PADX.lt, turn = jx + PADX.x;
    if (K.KeyW || K.ArrowUp) fwd += 1;
    if (K.KeyS || K.ArrowDown) fwd -= 1;
    if (K.KeyA || K.ArrowLeft) turn -= 1;
    if (K.KeyD || K.ArrowRight) turn += 1;
    fwd = Math.max(-1, Math.min(1, fwd)); turn = Math.max(-1, Math.min(1, turn));
    const motor = ryds ? RYDSX.state.engine : !!(K.ShiftLeft || K.ShiftRight || PADX.fast || (joy && Math.hypot(jx, jz) > 0.78));
    const r = craft.drive(dt, fwd, turn, motor);
    camera.rotate(r.dh);
    const st = craft.seat();
    elk.x = st.x; elk.z = st.z; elk.y = st.y; elk.gy = st.y; elk.vy = 0; elk.h = st.h; elk.turn = st.turn || 0;
    elk.sp = 0; elk.swim = false; elk.idle = 0;
    elk.gait = motor ? 'motor' : 'row';
    elk.stam = Math.min(100, elk.stam + dt * 6);
    stamBar.style.width = Math.round(elk.stam) + '%';
    const gl = craft.state.passenger ? 'Passagerare' : motor ? 'Motor' : 'Ror';
    if (gaitEl.textContent !== gl) gaitEl.textContent = gl;
  }

  // The porches of the houses: a floor to stand on, a slope over the steps, and the side railings (measures from src/models.js)
  const PORCH_CELL = 32, porchDecks = new Map();
  for (const b of BLD) if (b.porch) {
    const { u, floor, ground, run, steps, under } = b.porch, v = b.d / 2, dirX = -b.s, dirZ = b.c;
    const at = (u, v) => [b.x + b.c * u - b.s * v, b.z + b.s * u + b.c * v];
    const deck = (v0, len, halfW, yStart, yEnd) => {
      const [startX, startZ] = at(u, v0);
      const d = { name: 'Verandan', surface: 'wood', edge: 0, step: 0.75, startX, startZ, dirX, dirZ, len, halfW, yStart, yEnd };
      for (const di of [-2, 2]) for (const dj of [-2, 2]) {
        const key = Math.floor((startX + di) / PORCH_CELL) + ',' + Math.floor((startZ + dj) / PORCH_CELL);
        if (!porchDecks.has(key)) porchDecks.set(key, new Set());
        porchDecks.get(key).add(d);
      }
    };
    deck(v, 1.45, 1.05, floor, floor);
    deck(v + 1.45, run, 0.75, floor, ground);
    for (const sx of [-1.055, 1.055]) RAILINGS.rail(...at(u + sx, v), ...at(u + sx, v + 1.4), floor, 0.82, 0.3, Math.max(1.2, floor - under + 0.3));
    // long steps on a slope are solid from the side, up to the height of the steps there
    for (let t = 0; steps > 2 && t < run; t += 0.6) {
      const y = floor + (ground - floor) * Math.min(1, (t + 0.6) / run);
      for (const sx of [-0.78, 0.78]) if (y - hAt(...at(u + sx, v + 1.45 + t)) > 0.6) RAILINGS.rail(...at(u + sx, v + 1.45 + t), ...at(u + sx, v + 2.05 + t), y, 0, 0.3, 3);
    }
  }
  const NO_DECKS = [];
  const porchesNear = (x, z) => porchDecks.get(Math.floor(x / PORCH_CELL) + ',' + Math.floor(z / PORCH_CELL)) || NO_DECKS;

  function deckInfoAt(x, z, curY) {
    const wy = stoneWallAt(x, z);
    if (wy !== null && curY >= wy - 1.15) return { y: wy, surf: 'asphalt' };
    const ry = lakeRockAt(x, z);
    if (ry !== null && ry > 0.05 && curY >= ry - 2.4) return { y: ry, surf: 'asphalt' };
    const by = BAYX ? BAYX.topAt(x, z) : null;
    if (by !== null && by > hAt(x, z) && curY >= by - 2.4) return { y: by, surf: BAYX.deckAt(x, z) ? 'wood' : 'asphalt' };
    if (FARMX) {
      const wd = FARMX.deckAt(x, z, curY);
      if (wd) return { y: wd.y, surf: wd.surf };
    }
    let best = null;
    const ry2 = roadTopAt(x, z);
    if (ry2 !== null && curY >= ry2 - 1.15) best = { y: ry2, surf: surfaceAt(x, z) };
    for (const list of [WALK_DECKS, porchesNear(x, z)]) for (const d of list) {
      const rx = x - d.startX, rz = z - d.startZ;
      const t = rx * d.dirX + rz * d.dirZ;
      if (t < -(d.edge ?? 0.5) || t > d.len + (d.edge ?? 0.5)) continue;
      const lat = rx * d.dirZ - rz * d.dirX;
      if (Math.abs(lat) > d.halfW + (d.edge ?? 0.25)) continue;
      const frac = Math.max(0, Math.min(1, t / (d.len || 1)));
      const dy = d.yStart + (d.yEnd - d.yStart) * frac;
      if (curY >= dy - (d.step ?? 1.15) && (!best || dy > best.y)) {
        best = { y: dy, surf: d.surface === 'concrete' ? 'asphalt' : (d.surface || 'asphalt') };
      }
    }
    return best;
  }

  // ---------- Instanced Forest (3 species on Bolmsö, NO vanishing!) ----------
  const allTrees = Wd.trees.slice();

  function makeTreeInst(speciesId, geo) {
    const inst = [];
    for (let i = 0; i < allTrees.length; i++) {
      const t = allTrees[i];
      if (t[2] !== speciesId) continue;
      const v = 0.86 + rnd() * 0.28;
      const g = 0.92 + rnd() * 0.18;
      const rot = rnd() * Math.PI * 2;
      inst.push([t[0], hAt(t[0], t[1]) - 0.12, t[1], t[3], v, v * g, v, rot]);
    }
    return ENG.buildInstanced(geo, inst, 45);
  }
  const treeBatches = [
    makeTreeInst(1, models.trees.spruce),
    makeTreeInst(0, models.trees.birch),
    makeTreeInst(2, models.trees.pine),
  ];

  // Spatial hash for playable tree trunks (collision & camera spring-arm)
  const TH = STR ? STR.TH : new Map();
  for (let i = 0; i < Wd.trees.length; i++) {
    const t = Wd.trees[i];
    const k = Math.floor(t[0] / 6) + ',' + Math.floor(t[1] / 6);
    if (!TH.has(k)) TH.set(k, []);
    TH.get(k).push(t);
  }

  function collideTrees(nx, nz, extraR = 0.55) {
    const kx = Math.floor(nx / 6), kz = Math.floor(nz / 6);
    for (let a = -1; a <= 1; a++) {
      for (let c = -1; c <= 1; c++) {
        const L = TH.get((kx + a) + ',' + (kz + c));
        if (!L) continue;
        for (let i = 0; i < L.length; i++) {
          const t = L[i];
          const dx = nx - t[0], dz = nz - t[1];
          const r = extraR + 0.26 * t[3];
          const d = Math.hypot(dx, dz);
          if (d < r && d > 0.001) {
            nx = t[0] + (dx / d) * r;
            nz = t[1] + (dz / d) * r;
          }
        }
      }
    }
    return [nx, nz];
  }

  // ---------- Instanced Classified Foliage ----------
  const fol = Wd.foliage || {};
  function makeFolInst(arr, geo, chunkSize, colorFn) {
    const inst = [];
    if (!arr || !geo) return null;
    for (let i = 0; i < arr.length; i++) {
      const f = arr[i];
      const x = f[0], z = f[1], s = f[2] || 1;
      const y = hAt(x, z);
      const col = colorFn ? colorFn(f) : [0.9 + rnd() * 0.2, 0.92 + rnd() * 0.16, 0.88 + rnd() * 0.2];
      inst.push([x, y - 0.04, z, s, col[0], col[1], col[2], rnd() * Math.PI * 2]);
    }
    return ENG.buildInstanced(geo, inst, chunkSize);
  }
  const FLOWER_COLS = [
    [1.05, 0.95, 0.45], // Buttercup gold
    [1.05, 1.05, 1.02], // Oxeye daisy white
    [0.85, 0.65, 1.08], // Lupine violet
    [1.05, 0.72, 0.82], // Clover pink
  ];
  const folBatches = [
    { batch: makeFolInst(fol.grass, models.foliage.grass, 32), dist: 78, sway: 0.55 },
    { batch: makeFolInst(fol.flowers, models.foliage.flower, 32, f => FLOWER_COLS[(f[3] || 0) % 4]), dist: 72, sway: 0.45 },
    { batch: makeFolInst(fol.ferns, models.foliage.fern, 36), dist: 82, sway: 0.28 },
    { batch: makeFolInst(fol.bushes, models.foliage.bush, 36), dist: 92, sway: 0.16 },
    { batch: makeFolInst(fol.rocks, models.foliage.rock, 44, () => { const v = 0.85 + rnd() * 0.3; return [v, v, v]; }), dist: 145, sway: 0 },
    { batch: makeFolInst(fol.reeds, models.foliage.reed, 36), dist: 108, sway: 0.55 },
  ];

  // Boulder colliders for larger rocks
  const rockHash = new Map();
  if (fol.rocks) {
    for (let i = 0; i < fol.rocks.length; i++) {
      const r = fol.rocks[i];
      if (r[2] < 1.15) continue;
      const k = Math.floor(r[0] / 8) + ',' + Math.floor(r[1] / 8);
      if (!rockHash.has(k)) rockHash.set(k, []);
      rockHash.get(k).push(r);
    }
  }

  // Border dry-stone walls & road barriers & floating buoys
  const borderWallBatch = (Wd.borderWalls && models.border && models.border.stoneWall)
    ? null // models.border.stoneWall is already a mesh, draw nearby or batch
    : null;
  const BARRIERS = Wd.barriers || [];
  const BUOYS = Wd.buoys || [];
  const BORDER_WALLS = Wd.borderWalls || [];

  // Road & trail segment lookup for surface detection & speed bonus
  const allPaths = [];
  for (const r of (Wd.roads || [])) {
    for (let k = 0; k < r.p.length - 1; k++) {
      allPaths.push([r.p[k][0], r.p[k][1], r.p[k + 1][0], r.p[k + 1][1], r.w * 0.55, r.n === 'main' ? 'asphalt' : 'gravel']);
    }
  }
  for (const tr of (Wd.trails || [])) {
    for (let k = 0; k < tr.p.length - 1; k++) {
      allPaths.push([tr.p[k][0], tr.p[k][1], tr.p[k + 1][0], tr.p[k + 1][1], tr.w * 0.65, 'gravel']);
    }
  }
  const PATHCELL = 40, pathHash = new Map();
  for (const p of allPaths) {
    const x0 = Math.floor((Math.min(p[0], p[2]) - p[4]) / PATHCELL), x1 = Math.floor((Math.max(p[0], p[2]) + p[4]) / PATHCELL);
    const z0 = Math.floor((Math.min(p[1], p[3]) - p[4]) / PATHCELL), z1 = Math.floor((Math.max(p[1], p[3]) + p[4]) / PATHCELL);
    for (let a = x0; a <= x1; a++) for (let c = z0; c <= z1; c++) {
      const k = a + ',' + c;
      if (!pathHash.has(k)) pathHash.set(k, []);
      pathHash.get(k).push(p);
    }
  }
  function surfaceAt(x, z) {
    if (onJetty(x, z)) return 'wood';
    const h = hAt(x, z);
    if (h < 0.08) return 'water';
    const near = pathHash.get(Math.floor(x / PATHCELL) + ',' + Math.floor(z / PATHCELL)) || [];
    for (let i = 0; i < near.length; i++) {
      const p = near[i];
      const dx = p[2] - p[0], dz = p[3] - p[1];
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / l2));
      const d = Math.hypot(x - (p[0] + t * dx), z - (p[1] + t * dz));
      if (d < p[4]) return p[5];
    }
    return 'grass';
  }

  // ---------- Apples, Dynamic Loot Drops & Viking Sanctuaries ----------
  const APPLES = (Wd.apples || []).map(a => ({ x: a[0], z: a[1], yard: !!a[2], got: false }));
  const APPLE_GOAL = 25;   // a full run is 25 apples (the map has 30, so you don't have to find every one)
  document.getElementById('tot').textContent = APPLE_GOAL;

  // Dynamic loot drops from Elk Tax (villagers) & apple crate raids
  const lootDrops = [];
  function spawnLoot(kind, x, z) {
    const a = Math.random() * Math.PI * 2;
    const sp = 2.2 + Math.random() * 2.4;
    lootDrops.push({
      kind, // 'apple' | 'fika'
      x, z,
      y: hAt(x, z) + 0.9,
      vx: Math.cos(a) * sp,
      vy: 4.8 + Math.random() * 1.8,
      vz: Math.sin(a) * sp,
      age: 0,
      got: false,
    });
  }

  // Ancient Bolmsö Viking Stone Ship Sanctuaries (Skeppssättning) — instant Wanted Star clear!
  const SANCTUARIES = (Wd.sanctuaries && Wd.sanctuaries.length) ? Wd.sanctuaries : [
    { x: 78, z: -48, r: 0.4, name: 'Bollstad Skeppssättning' },
    { x: 96, z: 572, r: -0.6, name: 'Skeppssättningen i söder' },
  ];

  // The standing stones stand on the ground, also on a slope, and stop the elk
  const sanctuaryMeshes = SANCTUARIES.map(({ x, z, r }) => {
    const c = Math.cos(r), s = Math.sin(r), at = (u, v) => [x + u * c + v * s, z - u * s + v * c];
    for (const k of models.sanctuaryStones) RAILINGS.box(...at(k.x, k.z), k.hw, k.hd, Math.cos(r + k.r), -Math.sin(r + k.r), hAt(...at(k.x, k.z)) - 0.1, k.h);
    return models.buildSanctuary(ENG, (u, v) => hAt(...at(u, v)) - hAt(x, z));
  });

  // ---------- UI Elements ----------
  const cntEl = document.getElementById('cnt');
  const chaosPill = document.getElementById('chaos-pill');
  const chaosVal = document.getElementById('chaos-val');
  const hpBar = document.getElementById('hp-bar');
  const stamBar = document.getElementById('stam-bar');
  const gaitEl = document.getElementById('gait'), bashBtn = document.getElementById('bash');
  const starsBox = document.getElementById('stars');
  const starEls = Array.from(starsBox.querySelectorAll('.st'));
  const chaseStatus = document.getElementById('chase-status');
  const chaseLbl = document.getElementById('chase-lbl');
  const chaseBar = document.getElementById('chase-bar');
  const fikaPill = document.getElementById('fika-pill');
  const fikaTEl = document.getElementById('fika-t');
  const msgEl = document.getElementById('msg');
  const arrestBox = document.getElementById('arrest-box');
  const arrestFill = document.getElementById('arrest-fill');
  const wolfWarn = document.getElementById('wolf-warn');
  const vignette = document.getElementById('vignette');
  const sirenEdge = document.getElementById('siren-edge');
  const reticle = document.getElementById('reticle');
  const introOv = document.getElementById('intro');
  const pauseOv = document.getElementById('pause');
  const endOv = document.getElementById('end');
  const endCard = document.getElementById('end-card');
  const mm = document.getElementById('mm');
  const mx = mm.getContext('2d');
  const K = {};   // the keys that are held down
  let isTouch = matchMedia('(pointer:coarse)').matches || ('ontouchstart' in window && (navigator.maxTouchPoints || 0) > 0);
  // A gamepad, such as the Steam Deck's own controls (src/gamepad.js)
  const PADX = createGamepad({
    keys: K, map: { pan: panMap, zoom: mmZoomBy, pick: () => pickOnMap(mm.width / 2, mm.height / 2, 30 * mmK()), home() { mmCenter = null; } },
    mode() {
      if (FILM.active) return 'film';
      if (mmBig) return 'map';
      const id = activities.current()?.id;
      if (id && id !== 'svamp') return id;
      if (!session.playing) return '';
      return id === 'svamp' ? 'picking' : keysBar.dataset.on;
    },
    // degrees per second rather than pixels: the camera turns 150 a second with the stick right out
    camera(x, y) { if (x || y) camera.look(x * 1100, y * 750, mouseSens, false, performance.now()); },
    look(x, y) {   // the rooms the player looks around in
      const room = activities.current()?.id === 'casino' ? CASINOX : ROOMX?.active ? ROOMX.instance : null;
      return !!room?.look(-x * 520, -y * 420);
    },
    film(play) { if (play) document.getElementById('film-play').click(); else FILM.stop(); },
    jump: doJump, ram: doRam, bellow: doBellow, zoom: () => camera.cycleZoom(),
    releaseMouse, wakeAudio: () => AUDIO.init(), onChange: describeControls,
  });
  // How to do something, for the controls the player is using
  const how = (keyboard, touch, gamepad) => PADX.on ? gamepad : isTouch ? touch : keyboard;
  // The pause menu is shared: on a phone there is no mouse pointer to free
  function describeControls() {
    const text = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
    text('pause-note', how('Muspekaren är fri. Klicka på Fortsätt för att låsa musen och återvända till Bolmsö.',
      'Tryck på Fortsätt för att återvända till Bolmsö.', 'Välj Fortsätt för att återvända till Bolmsö.'));
    text('sens-label', how('Muskänslighet', 'Pekkänslighet', 'Kamerans känslighet'));
    text('resume', how('Fortsätt och lås muspekaren', 'Fortsätt', 'Fortsätt'));
    if (!session.started && !document.getElementById('go').disabled) text('go', how('Klicka för att börja och låsa muspekaren', 'Börja springa', 'Börja springa'));
  }
  function applyTouchUI() {
    if (document.body && document.body.classList) document.body.classList.add('touch');
    describeControls();
  }
  function enableTouchMode() {
    if (!isTouch) {
      isTouch = true;
      applyTouchUI();
    }
  }

  let msgTimer = 0;
  const keysBar = document.getElementById('keys-bar');
  let sayGate = null; // while a minigame owns the screen, world messages are held back
  function say(text, ms = 2500, force) {
    if (!force && sayGate && sayGate()) return;
    msgEl.textContent = text;
    msgEl.classList.add('on');
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => msgEl.classList.remove('on'), ms);
  }

  function updateStarsUI(stars, evading) {
    for (let i = 0; i < 5; i++) starEls[i].classList.toggle('on', i < stars);
    starsBox.classList.toggle('chase', stars > 0 && !evading);
    starsBox.classList.toggle('evading', stars > 0 && evading);
    sirenEdge.classList.toggle('on', stars > 0 && !evading);
  }

  // ---------- Game State & Elk ----------
  const session = createGameSession({
    onPause: () => activities.cancelEntry(),
    onReset: () => activities.reset(),
  });
  if (isTouch) applyTouchUI();
  let got = 0, runT = 0, lastSec = -1;
  const startScreen = createStartScreen({ session,
    status: () => 'Din runda är pausad med ' + got + ' av ' + APPLE_GOAL + ' äpplen.' });
  const tmEl = document.getElementById('tm');
  const stopBtn = document.getElementById('stop');
  const stopPauseBtn = document.getElementById('stop-pause');
  const endSaveBtn = document.getElementById('end-save');
  let mouseSens = 1.0;
  let isLocked = false;
  let mmBig = false;
  // zoomable big map: width of the view in metres (300 m up to the whole island), optional pan centre
  const MM_MIN = 300, MM_MAX = 12500;
  let mmZoom = 4200, mmCenter = null;
  let borderWarnCd = 0;
  let vignetteT = 0;

  const elk = {
    x: -5, z: 9.5,
    y: hAt(-5, 9.5), gy: hAt(-5, 9.5),
    h: Math.PI * 0.55,
    vy: 0, sp: 0, ph: 0, idle: 0,
    swim: false,
    hp: 100, stam: 100,
    ramT: 0, ramCd: 0, bellowCd: 0,
    fikaT: 0,
    stepAccum: 0,
    wasAirborne: false,
    tranqSlow: 1,
  };

  const camera = createCamera({ elk, hAt, SOLID, buildings: BLD, landmarks: ISLAND_COLS, trees: TH, moving: () => FERRYRUN ? [FERRYRUN.solid()[0]] : [] });

  // ---------- Initialize Police & Wolves ----------
  function showEndScreen(kind, title, sub) {
    session.finish();
    SAVE.clear(); MPSYNC.reset();
    if (chatOpen) closeChat(false);
    releaseMouse();
    endCard.className = 'card ' + kind;
    document.getElementById('end-title').textContent = title;
    document.getElementById('end-sub').textContent = sub;
    const st = POLICE.getStats();
    document.getElementById('st-apples').textContent = got + ' / ' + APPLE_GOAL;
    document.getElementById('st-chaos').textContent = st.chaos;
    document.getElementById('st-stars').textContent = st.maxStars + ' ★';
    document.getElementById('st-smashed').textContent = st.smashed + st.carsRammed + famCarsRammed;
    arrestBox.classList.remove('on');
    wolfWarn.classList.remove('on');
    if (stopBtn) stopBtn.classList.remove('on');
    if (stopPauseBtn) stopPauseBtn.style.display = 'none';
    if (endSaveBtn) endSaveBtn.style.display = got > 0 && typeof window.showWin === 'function' ? 'block' : 'none';
    endOv.classList.add('on');
  }

  function finishAndSave(allDone) {
    if (session.ended || !got) return;
    session.finish();
    SAVE.clear(); MPSYNC.reset();
    if (chatOpen) closeChat(false);
    releaseMouse();
    pauseOv.classList.remove('on');
    endOv.classList.remove('on');
    if (stopBtn) stopBtn.classList.remove('on');
    if (stopPauseBtn) stopPauseBtn.style.display = 'none';
    arrestBox.classList.remove('on');
    wolfWarn.classList.remove('on');
    if (typeof window.showWin === 'function') {
      window.showWin(Math.max(runT, got + 0.5), got, allDone);
    } else {
      showEndScreen('win', allDone ? 'BOLMSÖMÄSTARE!' : 'RUNDAN SPARAD', 'Äpplen ätna: ' + got + ' / ' + APPLE_GOAL);
    }
  }

  POLICE.init(Wd, models, hAt, BLD, collideTrees, ENG, AUDIO, {
    onSay: say,
    onStars: updateStarsUI,
    onPropSmash: MPSYNC.onPropSmash,
    onChaos: (score, reason) => {
      if (TEST.on && reason) TEST.why.push(reason);
      chaosVal.textContent = score;
      if (score > 0) chaosPill.classList.add('on');
    },
    onArrestProgress: (pct) => {
      arrestBox.classList.toggle('on', pct > 0.02 && !session.ended);
      arrestFill.style.width = Math.min(100, Math.round(pct * 100)) + '%';
    },
    onBusted: () => {
      showEndScreen('busted', 'GRIPEN', 'Ljungbypolisen fick tag på busälgen från Bolmsö! Ditt stångande har nått vägs ände.');
    },
    onDropLoot: (kind, x, z) => {
      spawnLoot(kind, x, z);
    },
    onCarAlarm: (x, z) => {
      const scared = WOLVES.scareFrom(x, z, 72, 20);
      if (scared > 0) say('Billarmet skrämde iväg ' + scared + (scared > 1 ? ' vargar' : ' varg') + ' i närheten!', 2500);
    },
  });

  WOLVES.init(Wd, models, hAt, BLD, collideTrees, ENG, AUDIO, {
    onSay: say,
    onBite: (dmg) => {
      elk.hp = Math.max(0, elk.hp - dmg);
      vignetteT = 0.45;
      say('En gråvarg bet dig! Galoppera, simma eller stånga den!', 2200);
      if (elk.hp <= 0 && !session.ended) {
        AUDIO.busted();
        showEndScreen('wolf', 'NEDLAGD', 'En varg ur flocken i de småländska skogarna tog dig. Håll utkik på skogsstigarna!');
      }
    },
  });

  function resetGame(lockNow = true) {
    GUIDE.reset(); setMapBig(false);
    done.clear(); mpSaveT = performance.now();
    elk.drivePose = null; elk.wasAirborne = false;
    SAVE.clear(); MPSYNC.reset();
    if (chatOpen) closeChat(false);
    got = 0;
    runT = 0;
    lastSec = -1;
    if (tmEl) tmEl.textContent = '0:00';
    if (stopBtn) stopBtn.classList.remove('on');
    if (stopPauseBtn) stopPauseBtn.style.display = 'none';
    const winOv = document.getElementById('win');
    if (winOv) winOv.classList.remove('on');
    const saveBox = document.getElementById('saveBox');
    if (saveBox) saveBox.style.display = '';
    cntEl.textContent = '0';
    chaosVal.textContent = '0';
    chaosPill.classList.remove('on');
    for (let i = 0; i < APPLES.length; i++) APPLES[i].got = false;
    lootDrops.length = 0;
    elk.x = -5; elk.z = 9.5;
    elk.gy = hAt(-5, 9.5); elk.y = elk.gy;
    elk.h = Math.PI * 0.55; elk.vy = 0; elk.sp = 0; elk.ph = 0; elk.idle = 0;
    elk.swim = false; elk.hp = 100; elk.stam = 100; elk.winded = false; elk.gait = 'stand';
    if (BOATX) BOATX.reset();
    if (RYDSX) RYDSX.reset();
    elk.turn = 0;
    if (BARNX) BARNX.reset();
    if (NIGHTX) NIGHTX.reset();
    if (FETCHX) FETCHX.reset();
    if (BOATFETCHX) BOATFETCHX.reset();
    if (FAMX) FAMX.reset();
    if (BAYX) BAYX.reset();
    elk.ramT = 0; elk.ramCd = 0; elk.bellowCd = 0; elk.fikaT = 0; elk.tranqSlow = 1;
    if (fikaPill) fikaPill.classList.remove('on');
    if (chaseStatus) chaseStatus.className = '';
    camera.reset();
    POLICE.reset(); famCarsRammed = 0;
    MPSYNC.restoreWorld();
    WOLVES.reset();
    updateStarsUI(0, false);
    arrestBox.classList.remove('on');
    wolfWarn.classList.remove('on');
    endOv.classList.remove('on');
    pauseOv.classList.remove('on');
    introOv.classList.remove('on');
    session.start();
    say('Utforska Bollstad, ät äpplen eller ' + how('klicka/tryck F', 'tryck Stånga', 'stånga med X') + ' för att ställa till kaos!', 3200);
    if (lockNow) relockMouse();
  }

  // ---------- Actions: Jump, Antler Ram, Bellow ----------
  function doJump() {
    if (!session.playing) return;
    if (BARNX && BARNX.aboard) {
      BARNX.leave(elk); elk.drivePose = null;
      MPSYNC.release(); SAVE.requestSave('activity');
      say('Du hoppade av traktorn.', 1600);
      return;
    }
    if (BOATX && BOATX.aboard) {
      BOATX.leave(elk);
      MPSYNC.release(); SAVE.requestSave('activity');
      say(BOATX.state.tieBack ? 'Titanic är förtöjd vid sin påle igen.' : 'Du klev ur Titanic.', 1800);
      return;
    }
    if (RYDSX?.aboard) {
      RYDSX.leave(elk); elk.turn = 0;
      SAVE.requestSave('activity');
      say(RYDSX.state.tieBack ? 'Ryds-båten är förtöjd vid sin boj igen.' : 'Du klev ur Ryds-båten.', 1800);
      return;
    }
    if (elk.y <= elk.gy + 0.08 && !elk.swim && elk.stam >= 8) {
      elk.vy = 6.6;
      elk.stam = Math.max(0, elk.stam - 8);
      AUDIO.jump(); NET.event('jump');
    }
  }

  let famCarsRammed = 0;
  function doRam() {
    if (!session.playing || elk.ramCd > 0) return;
    if (RYDSX?.aboard && !RYDSX.state.engine) { RYDSX.pullRope(); return; }   // the starting rope
    elk.ramT = 0.36;
    elk.ramCd = 0.62;
    NET.event('ram');
    if (!elk.swim) elk.sp = Math.max(elk.sp, 11.5);
    const pRes = POLICE.ram(elk.x, elk.z, elk.h, elk.sp);
    const wHit = WOLVES.ramCheck(elk.x, elk.z, elk.h);
    const fHit = FAMX && FAMX.ramCars ? FAMX.ramCars(elk.x, elk.z, elk.h, elk.sp) : null;
    if (fHit) {
      famCarsRammed++;
      AUDIO.smash('car'); AUDIO.carAlarm();
      POLICE.addHeat(30, 'Stångade ' + fHit.label + '!', fHit.x, fHit.z, 350);
    }
    if (!pRes.hit && !wHit && !fHit) {
      AUDIO.jump();
      ENG.particles.burst(elk.x + Math.sin(elk.h) * 1.8, elk.y + 1.2, elk.z + Math.cos(elk.h) * 1.8, 5, [0.75, 0.72, 0.62], 3.0, 0.14, 0.35, 9);
    }
  }

  function doBellow() {
    if (!session.playing || elk.bellowCd > 0) return;
    elk.bellowCd = 2.6;
    AUDIO.bellow();
    NET.event('bellow');
    POLICE.bellow(elk.x, elk.z);
    WOLVES.alertNearby(elk.x, elk.z, 62);
    ENG.particles.burst(elk.x + Math.sin(elk.h) * 1.9, elk.y + 2.3, elk.z + Math.cos(elk.h) * 1.9, 8, [0.92, 0.96, 1.0], 2.5, 0.14, 0.5, -1);
    say('BUUUUAAAH! (Ditt älgvrål ekar över Bolmsö)', 1800);
  }

  // ---------- Pointer Lock & Input Handling ----------
  let chatOpen = false, chatHadLock = false, voicePrompting = false;
  function clearKeys() { for (const k in K) K[k] = 0; }

  addEventListener('keydown', e => {
    if (chatOpen) {
      if (e.code === 'Escape') { e.preventDefault(); closeChat(false); }
      return;
    }
    if (startScreen.isOpen()) {   // opened from the pause menu, so Esc goes back there
      if (e.code === 'Escape' && !e.repeat) startScreen.backToPause();
      return;
    }
    // Esc closes the big map first, also while picking kantareller (where Esc otherwise leaves the minigame)
    if (e.code === 'Escape' && !e.repeat && mmBig && activities.allowsMap() && !session.paused && !CHOICES.asking) {
      if (GUIDE.getMapTip()) GUIDE.closeMapTip(); else setMapBig(false);
      return;
    }
    if (activities.key(e)) return;
    const tgt = e.target;
    if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT' || tgt.isContentEditable)) return;
    if (e.code === 'KeyG' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.repeat) { GUIDE.toggle(); return; }
    if (GUIDE.isOpen()) {
      if (e.code === 'Escape') { e.preventDefault(); GUIDE.close(); }
      return;
    }
    if (MPSYNC.playersOpen && e.code === 'Escape') { MPSYNC.closePlayers(); return; }
    if (e.code === 'Escape' && !e.repeat && !session.paused && !CHOICES.asking && !activities.current() && mmBig) {
      if (GUIDE.getMapTip()) GUIDE.closeMapTip(); else setMapBig(false);
      return;
    }
    if (e.code === 'Escape' && e.repeat) return;
    if (e.code === 'KeyP' && !e.ctrlKey && !e.metaKey && NET.online && !session.paused && !session.ended && !activities.current() && !CHOICES.asking && !e.repeat) {
      clearKeys(); MPSYNC.togglePlayers(); return;
    }
    if (CHOICES.asking) return;   // a minigame's start card is up: 1 / Enter / 2 / Esc are handled in src/choices.js
    if (session.playing && NET.supportsChat && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const onBtn = tgt && (tgt.tagName === 'BUTTON' || tgt.tagName === 'A');
      if ((e.code === 'KeyT' || (e.code === 'Enter' && !onBtn))) { e.preventDefault(); openChat(true); return; }
      if (e.code === 'KeyV' && !onBtn) { e.preventDefault(); toggleVoiceAction(); return; }
    }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'AltLeft', 'AltRight'].includes(e.code)) {
      if (session.playing) e.preventDefault();
    }
    K[e.code] = 1;
    if (e.code === 'Space') doJump();
    else if (e.code === 'KeyF') doRam();
    else if (e.code === 'KeyQ') doBellow();
    else if (e.code === 'KeyM' || e.code === 'Tab') {
      if (session.playing) {
        setMapBig(!mmBig);
      }
    } else if ((e.code === 'Equal' || e.code === 'NumpadAdd') && mmBig) {
      mmZoomBy(1 / 1.6);
    } else if ((e.code === 'Minus' || e.code === 'NumpadSubtract') && mmBig) {
      mmZoomBy(1.6);
    } else if (e.code === 'KeyR' && session.ended) {
      resetGame(true);
    } else if (e.code === 'Escape' && session.live) {
      // If pointer wasn't locked, Escape still toggles Pause cleanly
      if (!isLocked) {
        session.togglePause();
        pauseOv.classList.toggle('on', session.paused);
        if (session.paused) { clearKeys(); SAVE.requestSave('pause', true); }
      }
    }
  });
  addEventListener('keyup', e => { K[e.code] = 0; });
  addEventListener('blur', clearKeys);

  // An overlay may close before the browser delivers its unlock notification.
  // Mark intentional releases now so only a live mouse lock can trigger pause.
  let ignoreUnlockUntil = 0;
  function releaseMouse() {
    isLocked = false;
    if (document.pointerLockElement === cv && document.exitPointerLock) {
      ignoreUnlockUntil = performance.now() + 350;
      try { document.exitPointerLock(); } catch (e) {}
    }
  }
  document.addEventListener('pointerlockchange', () => {
    const wasLocked = isLocked;
    isLocked = (document.pointerLockElement === cv);
    reticle.classList.toggle('on', isLocked);
    if (!isLocked && !wasLocked) return;
    if (isLocked) {
      if (startScreen.isOpen() || GUIDE.isOpen() || MPSYNC.playersOpen || mmBig || MTBX.inviteOpen) { releaseMouse(); return; }
      ignoreUnlockUntil = 0;
      if (chatOpen) closeChat(false);
      session.resume();
      pauseOv.classList.remove('on');
    } else if (GUIDE.isOpen() || mmBig || MPSYNC.playersOpen || performance.now() < ignoreUnlockUntil) {
      clearKeys();
    } else if (session.playing && !chatOpen && !voicePrompting && document.hasFocus() && activities.pointerLost()) {
      return;
    } else if (session.live && !isTouch && !chatOpen && !voicePrompting && !inMinigameScreen()) {
      // User pressed Esc (or exited lock): release cursor cleanly & open pause menu
      session.pause();
      clearKeys();
      pauseOv.classList.add('on');
      SAVE.requestSave('pause', true);
    }
  });

  // A minigame screen or choice box is in front: the cursor is let go so its buttons can be clicked, without the pause menu
  function inMinigameScreen() {
    return CHOICES.open() || activities.blocksMouseLook();
  }
  // number keys and Enter pick on choice screens (src/choices.js); not while the pause menu or the chat is up
  CHOICES.blocked = () => (session.paused && !SVX?.resultOpen) || chatOpen;
  // a choice made with the keyboard that leads back out into the world locks the mouse again for mouse look
  async function relockMouse() {
    if (mmBig || isTouch || PADX.on || isLocked || !session.playing || chatOpen || inMinigameScreen()) return;
    if (!cv.requestPointerLock || !document.hasFocus()) return;
    try {
      await cv.requestPointerLock();
    } catch (err) {
      // Focus can move to another tab before the browser grants the lock.
      if (session.playing && document.hasFocus() && !isLocked) say('Klicka på spelet för att styra med musen.', 2500);
    }
  }
  CHOICES.onPick = relockMouse;
  // every minigame starts with a card that asks first (src/choices.js): 1 / Enter = yes, 2 / Esc = not now
  function askStart(o) {
    clearKeys(); elk.sp = 0;
    releaseMouse();
    CHOICES.ask(o);
  }

  // Mouse look when pointer-locked
  document.addEventListener('mousemove', e => {
    if (!isLocked || session.paused || session.ended) return;
    // Clamp extreme browser jump spikes on lock entry
    const dx = Math.max(-180, Math.min(180, e.movementX || 0));
    const dy = Math.max(-180, Math.min(180, e.movementY || 0));
    camera.look(dx, dy, mouseSens, false, performance.now());
  });

  // Mouse clicks on canvas: lock cursor or antler ram / bellow when locked
  cv.addEventListener('mousedown', e => {
    if (isTouch) return;
    if (!session.live) return;
    if (mmBig) { setMapBig(false); return; }
    if (inMinigameScreen()) return;
    AUDIO.init();
    if (chatOpen) closeChat(false);
    if (!isLocked) {
      relockMouse();
      return;
    }
    if (e.button === 0) doRam();
    else if (e.button === 2) doBellow();
  });
  cv.addEventListener('contextmenu', e => e.preventDefault());

  cv.addEventListener('wheel', e => {
    camera.zoom(e.deltaY);
    e.preventDefault();
  }, { passive: false });

  // Prevent mobile double-tap-to-zoom & Safari pinch-zoom across canvas & non-interactive HUD
  let lastTouchEnd = 0;
  function isInteractiveTarget(t) {
    if (!t || !t.tagName) return false;
    if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'BUTTON' || t.tagName === 'A' || t.tagName === 'SELECT' || t.tagName === 'LABEL') return true;
    return typeof t.closest === 'function' && !!t.closest('button, input, textarea, a, select, #mp-chat, .mp-controls, #skipbo');
  }
  document.addEventListener('touchend', e => {
    if (isInteractiveTarget(e.target)) return;
    const now = Date.now();
    if (now - lastTouchEnd <= 320) e.preventDefault();
    lastTouchEnd = now;
  }, { passive: false });
  document.addEventListener('dblclick', e => {
    if (!isInteractiveTarget(e.target)) e.preventDefault();
  }, { passive: false });
  document.addEventListener('gesturestart', e => e.preventDefault(), { passive: false });
  document.addEventListener('gesturechange', e => e.preventDefault(), { passive: false });

  // Mobile Touch Controls (virtual left joystick + right orbit drag)
  let joy = null, jx = 0, jz = 0, drag = null;
  const jb = document.getElementById('joy'), jk = document.getElementById('knob');
  const touchHint = document.getElementById('touch-hint');
  cv.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') enableTouchMode();
    if (e.pointerType !== 'touch' && !isTouch) return;
    if (!session.playing) return;
    if (chatOpen) { closeChat(false); return; }
    AUDIO.init();
    if (touchHint) touchHint.classList.add('hide');
    try { cv.setPointerCapture(e.pointerId); } catch (err) {}
    if (e.clientX < innerWidth * 0.45 && !joy) {
      joy = { id: e.pointerId, x: e.clientX, y: e.clientY };
      jb.style.display = 'block';
      jb.style.left = e.clientX + 'px';
      jb.style.top = e.clientY + 'px';
      jk.style.transform = 'translate(-50%,-50%)';
    } else if (!drag) {
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    }
  });
  cv.addEventListener('pointermove', e => {
    if (!session.playing) return;
    if (joy && e.pointerId === joy.id) {
      let dx = e.clientX - joy.x, dy = e.clientY - joy.y;
      const l = Math.hypot(dx, dy), m = 55;
      if (l > m) { dx *= m / l; dy *= m / l; }
      jx = dx / m; jz = -dy / m;
      jk.style.transform = `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`;
    } else if (drag && e.pointerId === drag.id) {
      camera.look(e.clientX - drag.x, e.clientY - drag.y, mouseSens, true, performance.now());
      drag.x = e.clientX; drag.y = e.clientY;
    }
  });
  const endTouch = e => {
    if (joy && e.pointerId === joy.id) { joy = null; jx = jz = 0; jb.style.display = 'none'; }
    if (drag && e.pointerId === drag.id) drag = null;
  };
  cv.addEventListener('pointerup', endTouch);
  cv.addEventListener('pointercancel', endTouch);

  document.getElementById('jump').addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); AUDIO.init(); doJump(); });
  bashBtn.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); AUDIO.init(); doRam(); });
  document.getElementById('bellow').addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); AUDIO.init(); doBellow(); });
  document.getElementById('zoom').addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); camera.cycleZoom(); });
  const pauseBtn = document.getElementById('pause-btn');
  if (pauseBtn) {
    pauseBtn.addEventListener('pointerdown', e => {
      e.stopPropagation(); e.preventDefault();
      if (!session.live) return;
      session.togglePause();
      if (session.paused) SAVE.requestSave('pause', true);
      joy = null; jx = jz = 0; drag = null; jb.style.display = 'none';
      pauseOv.classList.toggle('on', session.paused);
    });
  }
  // Big map: drag to pan, pinch / mouse wheel / + − buttons to zoom, tap to close, ◎ re-centres on the elk
  const mmPtrs = new Map();
  let mmMoved = false, mmPinch0 = 0, mmZoom0 = 0;
  const mmK = () => mm.width / Math.max(40, mm.clientWidth || mm.width);
  function mmButtons() {
    const W = mm.width, H = mm.height, r = 26, x = W - r - 12;
    return [{ id: 'in', x, y: H - r * 5.4 - 12, r }, { id: 'out', x, y: H - r * 3.2 - 12, r }, { id: 'me', x, y: H - r - 12, r }];
  }
  function mmZoomBy(f) { mmZoom = Math.max(MM_MIN, Math.min(MM_MAX, mmZoom * f)); }
  // On a phone held sideways the big map is wide instead of tall: give the canvas the shape of its box
  function fitMap() {
    const w = mmBig && mm.clientHeight ? Math.round(mm.height * mm.clientWidth / mm.clientHeight) : 360;
    if (mm.width !== w) mm.width = w;
  }
  addEventListener('resize', fitMap);
  function setMapBig(b) {
    mmBig = b; mm.classList.toggle('big', b);
    fitMap();
    GUIDE.closeMapTip();
    if (b) { releaseMouse(); clearKeys(); }
    else { mmCenter = null; mmPtrs.clear(); }
  }
  // The middle of the big map stays on the island and the lake round it
  function centreMap(x, z) { mmCenter = { x: Math.max(ox, Math.min(ox + WM, x)), z: Math.max(oz, Math.min(oz + HM, z)) }; }
  // Move the big map by a part of its own width
  function panMap(dx, dz) {
    const c = mmCenter || { x: elk.x, z: elk.z };
    centreMap(c.x + dx * mmZoom, c.z + dz * mmZoom);
  }
  function pickOnMap(x, y, radius) { return GUIDE.hitMapLandmark(x, y, mapProjection(), radius); }
  function showMap(p) {
    setMapBig(true); mmZoom = 600; mmCenter = { x: p.x, z: p.z };
  }
  function mapProjection() {
    const width = mmBig ? mmZoom : 900, scale = mm.width / width;
    const c = mmBig && mmCenter ? mmCenter : elk;
    return (x, z) => [(x - c.x) * scale + mm.width / 2, (z - c.z) * scale + mm.height / 2];
  }
  mm.addEventListener('pointerdown', e => {
    e.stopPropagation(); e.preventDefault();
    if (!mmBig) { setMapBig(true); return; }
    const k = mmK(), cx = e.offsetX * k, cy = e.offsetY * k;
    for (const b of mmButtons()) {
      if (Math.hypot(cx - b.x, cy - b.y) < b.r + 8) {
        if (b.id === 'in') mmZoomBy(1 / 1.6); else if (b.id === 'out') mmZoomBy(1.6); else mmCenter = null;
        return;
      }
    }
    try { mm.setPointerCapture(e.pointerId); } catch (_) {}
    mmPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    mmMoved = mmPtrs.size > 1;
    if (mmPtrs.size === 2) {
      const [a, b] = [...mmPtrs.values()];
      mmPinch0 = Math.hypot(a.x - b.x, a.y - b.y) || 1; mmZoom0 = mmZoom;
    }
  });
  mm.addEventListener('pointermove', e => {
    const p = mmPtrs.get(e.pointerId);
    if (!p || !mmBig) return;
    e.preventDefault();
    if (mmPtrs.size === 1) {
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      if (!mmMoved && Math.hypot(dx, dy) < 6) return;
      mmMoved = true;
      const mPerPx = mmZoom / Math.max(40, mm.clientWidth);
      const c = mmCenter || { x: elk.x, z: elk.z };
      centreMap(c.x - dx * mPerPx, c.z - dy * mPerPx);
      p.x = e.clientX; p.y = e.clientY;
    } else {
      p.x = e.clientX; p.y = e.clientY;
      const [a, b] = [...mmPtrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      mmZoom = Math.max(MM_MIN, Math.min(MM_MAX, mmZoom0 * mmPinch0 / d));
    }
  });
  // The browser follows a tap with a click on whatever lies there by then: a button of the card that the tap opened, or
  // one that the closed map had covered. Drop that click.
  function swallowClick() {
    const drop = e => { e.stopPropagation(); e.preventDefault(); done(); };
    const done = () => { removeEventListener('click', drop, true); removeEventListener('pointerdown', done, true); };
    addEventListener('click', drop, true);
    addEventListener('pointerdown', done, true);   // the next tap is a new one
    setTimeout(done, 400);
  }
  const mmUp = e => {
    if (!mmPtrs.has(e.pointerId)) return;
    mmPtrs.delete(e.pointerId);
    if (mmBig && !mmPtrs.size && !mmMoved && e.type === 'pointerup') {
      const k = mmK();
      if (!pickOnMap(e.offsetX * k, e.offsetY * mm.height / mm.clientHeight, 22 * k)) setMapBig(false);
      swallowClick();
    }
    if (mmPtrs.size === 1) mmMoved = true;
  };
  mm.addEventListener('pointerup', mmUp);
  mm.addEventListener('pointercancel', mmUp);
  mm.addEventListener('wheel', e => {
    e.preventDefault(); e.stopPropagation();
    if (!mmBig) return;
    mmZoomBy(Math.exp(e.deltaY * 0.0015));
  }, { passive: false });

  // UI Buttons
  function continueRun() {
    AUDIO.init();
    session.resume();
    introOv.classList.remove('on');
    pauseOv.classList.remove('on');
    relockMouse();
  }
  document.getElementById('go').addEventListener('click', () => {
    if (startScreen.isOpen()) { continueRun(); return; }
    AUDIO.init();
    session.start();
    const resumed = startMultiplayer();
    if (FARMX) setTimeout(() => say('Traktorer kör förbi på stora vägen öster om Bollstad. Följ den gröna pilen på kartan och hoppa upp på hövagnen!', 5200), 7000);
    introOv.classList.remove('on');
    if (isTouch) {
      try { if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {}); } catch (e) {}
    } else relockMouse();
    if (!resumed) say('Ät ' + APPLE_GOAL + ' äpplen, eller ' + how('klicka/tryck F', 'tryck Stånga', 'stånga med X') +
      ' för att slå sönder saker och locka dit POLISEN!', 3500);
  });

  document.getElementById('resume').addEventListener('click', continueRun);
  document.getElementById('restart-p').addEventListener('click', () => { AUDIO.init(); resetGame(true); });
  for (const id of ['play-again', 'again']) document.getElementById(id).addEventListener('click', () => { AUDIO.init(); resetGame(true); });
  if (stopBtn) {
    stopBtn.addEventListener('pointerdown', e => e.stopPropagation());
    stopBtn.addEventListener('click', e => { e.stopPropagation(); finishAndSave(false); });
  }
  if (stopPauseBtn) {
    stopPauseBtn.addEventListener('click', () => finishAndSave(false));
  }
  if (endSaveBtn) {
    endSaveBtn.addEventListener('click', () => {
      endOv.classList.remove('on');
      if (typeof window.showWin === 'function') window.showWin(Math.max(runT, got + 0.5), got, false);
    });
  }

  const sensIn = document.getElementById('sens');
  const sensV = document.getElementById('sens-v');
  sensIn.addEventListener('input', () => {
    mouseSens = parseFloat(sensIn.value) || 1.0;
    sensV.textContent = mouseSens.toFixed(1) + '×';
  });
  const muteBtn = document.getElementById('mute-btn');
  muteBtn.addEventListener('click', () => {
    AUDIO.init();
    const next = !AUDIO.isMuted();
    AUDIO.setMuted(next);
    muteBtn.textContent = next ? 'Ljud: AV' : 'Ljud: PÅ';
  });

  // ---------- Movement & Collision ----------
  function move(dt) {
    elk.drivePose = null;
    elk.ramT = Math.max(0, elk.ramT - dt);
    elk.ramCd = Math.max(0, elk.ramCd - dt);
    elk.bellowCd = Math.max(0, elk.bellowCd - dt);
    if (elk.fikaT > 0) {
      elk.fikaT = Math.max(0, elk.fikaT - dt);
      elk.stam = 100; elk.winded = false;
      if (fikaPill) {
        fikaPill.classList.toggle('on', elk.fikaT > 0);
        if (fikaTEl) fikaTEl.textContent = Math.ceil(elk.fikaT) + 's';
      }
      if (elk.sp > 7 && Math.random() < dt * 14) {
        ENG.particles.spawn(elk.x, elk.y + 0.6, elk.z, (Math.random() - 0.5) * 1.5, 1.2, (Math.random() - 0.5) * 1.5, [1.0, 0.82, 0.24], 0.14, 0.45, 2);
      }
    } else if (fikaPill) {
      fikaPill.classList.remove('on');
    }
    borderWarnCd = Math.max(0, borderWarnCd - dt);
    vignetteT = Math.max(0, vignetteT - dt);
    vignette.classList.toggle('on', vignetteT > 0 || elk.hp < 35);

    // Passive slow health regen when not actively taking damage
    if (elk.hp > 0 && elk.hp < 100) elk.hp = Math.min(100, elk.hp + dt * 1.4);

    let ix = jx + PADX.x, iz = jz + PADX.y;
    if (K.KeyW || K.ArrowUp) iz += 1;
    if (K.KeyS || K.ArrowDown) iz -= 1;
    if (K.KeyA || K.ArrowLeft) ix -= 1;
    if (K.KeyD || K.ArrowRight) ix += 1;
    const rawLen = Math.hypot(ix, iz);
    if (rawLen > 1) { ix /= rawLen; iz /= rawLen; }

    // Gaits: walk (light stick push / Alt), trot (default long-distance pace, never tires),
    // gallop (Shift / R2 / touch stick pushed far) which spends stamina. Running out leaves the elk winded
    // until the bar has refilled to 30 %, so the sprint can't be feathered at zero.
    let mag = Math.min(1, Math.hypot(ix, iz));
    const wantGallop = ((K.ShiftLeft || K.ShiftRight || PADX.fast) && mag > 0.1) || (joy && mag > 0.78);
    const light = joy ? 0.42 : PADX.x || PADX.y ? 0.6 : 0;   // a stick pushed less than this walks, the slower the lighter
    if (elk.winded && elk.stam >= 30) elk.winded = false;
    const canGallop = wantGallop && (elk.fikaT > 0 || (!elk.winded && elk.stam > 0)) && !elk.swim;
    let gait;
    if (canGallop) {
      gait = 'gallop';
      if (elk.fikaT <= 0) {
        elk.stam = Math.max(0, elk.stam - dt * 3.75);         // ~27 s of full gallop from a full bar
        if (elk.stam <= 0) { elk.winded = true; say('Andfådd! Trava för att hämta andan', 1600); }
      }
    } else {
      const walking = light ? mag < light : (K.AltLeft || K.AltRight);
      gait = mag < 0.08 ? 'stand' : (walking ? 'walk' : 'trot');
      elk.stam = Math.min(100, elk.stam + dt * (gait === 'stand' ? 14 : gait === 'walk' ? 9 : 4));
    }
    elk.gait = gait;

    const fx = -Math.sin(camera.yaw), fz = -Math.cos(camera.yaw);
    const rx = Math.cos(camera.yaw), rz = -Math.sin(camera.yaw);
    const mvx = fx * iz + rx * ix;
    const mvz = fz * iz + rz * ix;
    const ml = Math.hypot(mvx, mvz);

    // Check walkable decks (jetty, Bolmsöbron bridge, Bolmsöleden ferry pier) vs terrain height
    const deck = deckInfoAt(elk.x, elk.z, elk.y);
    const terrainH = hAt(elk.x, elk.z);
    elk.gy = deck ? Math.max(terrainH, deck.y) : terrainH;
    const depth = deck ? 0 : -terrainH;
    elk.swim = !deck && depth > 1.3;

    const surf = deck ? deck.surf : surfaceAt(elk.x, elk.z);
    const pathBoost = (surf === 'asphalt' || surf === 'gravel') ? 1.12 : 1.0;

    // Trot 7 m/s (25 km/h) can be held forever; gallop 17.3 m/s (62 km/h)
    let target = gait === 'stand' ? 0 : gait === 'walk' ? (light ? Math.max(1.2, mag / light * 4.2) : 3.6)
      : gait === 'trot' ? 7.0 : 17.3;
    target *= pathBoost;
    if (elk.fikaT > 0) target *= 1.32;
    if (elk.swim) target *= 0.38;
    else if (depth > 0) target *= Math.max(0.45, 1 - depth * 0.35);
    if (elk.tranqSlow < 0.99) target *= elk.tranqSlow;

    elk.sp += (target - elk.sp) * Math.min(1, dt * (target > elk.sp ? 5.5 : 7.0));

    if (ml > 0.01) {
      const wantH = Math.atan2(mvx, mvz);
      let d = wantH - elk.h;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      elk.h += d * Math.min(1, dt * (elk.sp > 7 ? 6.5 : 10.0));
    }

    if (NET.online && !elk.wasAirborne) MPSYNC.separateElk(elk, dt);
    let nx = elk.x + Math.sin(elk.h) * elk.sp * dt;
    let nz = elk.z + Math.cos(elk.h) * elk.sp * dt;

    // Building OBB collisions + Full Island Landmark OBB colliders (Bolmsöbron barrier/rails, Ferry gate/hull, Church)
    [nx, nz] = BARNX?.walkInside(elk, nx, nz) ?? SOLID.moveTo(BLD, nx, nz, elk.x, elk.z);
    [nx, nz] = SOLID.pushOut(ISLAND_COLS, nx, nz, 0.55, b => {
      if (b.msg && borderWarnCd <= 0) {
        borderWarnCd = 3.2;
        say(b.msg, 2600);
      }
    });
    const P = [nx, nz];

    // Tree trunk collisions
    if (FARMX) [nx, nz] = FARMX.pushOut(nx, nz, elk.y);
    if (BAYX) [nx, nz] = BAYX.pushOut(nx, nz, elk.y);
    if (FAMX) [nx, nz] = FAMX.pushOut(nx, nz, 0.5);
    const trP = collideTrees(nx, nz, 0.55);
    nx = trP[0]; nz = trP[1];

    // Log piles & boat collisions
    for (let i = 0; i < logColliders.length; i++) {
      const lc = logColliders[i];
      if (SOLID.pushCircle(lc.x, lc.z, lc.r, nx, nz, P)) { nx = P[0]; nz = P[1]; }
    }

    // Large mossy boulders collision
    const rkx = Math.floor(nx / 8), rkz = Math.floor(nz / 8);
    for (let a = -1; a <= 1; a++) {
      for (let c = -1; c <= 1; c++) {
        const L = rockHash.get((rkx + a) + ',' + (rkz + c));
        if (!L) continue;
        for (let i = 0; i < L.length; i++) {
          const rk = L[i];
          if (SOLID.pushCircle(rk[0], rk[1], 0.72 * rk[2], nx, nz, P)) { nx = P[0]; nz = P[1]; }
        }
      }
    }

    // Police cruisers & intact parked cars / props collision
    const polP = POLICE.collide(nx, nz);
    nx = polP[0]; nz = polP[1];

    [nx, nz] = RAILINGS.pushOut(nx, nz, elk.x, elk.z, elk.y, elk.h, dt, FERRYRUN?.solid());
    if (FERRYRUN) [nx, nz] = FERRYRUN.pushOut(nx, nz, elk.y);
    if (atCoronet(nx, nz, 0.6) && SOLID.pushYawBox(COR_AT.x, COR_AT.z, CORONET.BEAM / 2 + 0.6, CORONET.LEN / 2 + 0.6, COR_AT.h, nx, nz, P)) [nx, nz] = P;

    if (BOATX) [nx, nz] = BOATX.pushOut(nx, nz, elk.y);
    if (RYDSX) [nx, nz] = RYDSX.pushOut(nx, nz, elk.y);

    // Physical roadblock/closed-bridge barrier collisions
    for (let i = 0; i < BARRIERS.length; i++) {
      const br = BARRIERS[i];
      if (SOLID.pushYawBox(br.x, br.z, (br.w || 6) * 0.55, 1.1, br.r, nx, nz, P)) {
        nx = P[0]; nz = P[1];
        if (borderWarnCd <= 0) {
          borderWarnCd = 3.5;
          say('Här är vägen avstängd. Ta en annan väg runt.', 2400);
        }
      }
    }

    // 360-degree Lake Bolmen Deep-Water Current — the elk can't swim off Bolmsö; the ways off are the bridges and the ferry
    const deckNext = deckInfoAt(nx, nz, elk.y);
    const hNext = hAt(nx, nz);
    const nearOuterEdge = nx < PLAY.x0 + 42 || nx > PLAY.x1 - 42 || nz < PLAY.z0 + 42 || nz > PLAY.z1 - 42;
    // ...except out to the granite rocks off Bollstad, which you're welcome to swim to
    const nearLakeRock = LAKE_ROCKS.some(k => Math.hypot(nx - k.x, nz - k.z) < 80);
    // ...and out to the Coronet at her buoy (she is moored in deeper water), so you can always swim back aboard
    const nearCoronet = Math.hypot(nx - COR_AT.x, nz - COR_AT.z) < 32;
    if (!deckNext && !nearLakeRock && !nearCoronet && (hNext < -2.35 || (nearOuterEdge && hNext < -0.5))) {
      // Compute uphill gradient back toward Bolmsö shore (plus gentle nudge toward island interior)
      const eps = 6.0;
      let gx = hAt(nx + eps, nz) - hAt(nx - eps, nz);
      let gz = hAt(nx, nz + eps) - hAt(nx, nz - eps);
      let gl = Math.hypot(gx, gz);
      if (gl < 0.05) {
        gx = (ox + WM * 0.5) - nx;
        gz = (oz + HM * 0.5) - nz;
        gl = Math.hypot(gx, gz) || 1;
      }
      const push = (hNext < -2.7 ? 12.0 : 7.5) * dt;
      nx += (gx / gl) * push;
      nz += (gz / gl) * push;
      if (borderWarnCd <= 0) {
        borderWarnCd = 3.8;
        say('Djupa Bolmen! Strömmen är för stark att simma i. Ta bron eller färjan om du vill lämna ön.', 2600);
      }
    }

    const edgePad = Wd.play ? 2 : 10;
    if (Wd.play && (nx < PLAY.x0 + edgePad || nx > PLAY.x1 - edgePad || nz < PLAY.z0 + edgePad || nz > PLAY.z1 - edgePad) && borderWarnCd <= 0) {
      borderWarnCd = 3.8;
      say('Här tar kartan slut. Längre än så kommer du inte.', 2400);
    }
    nx = Math.max(PLAY.x0 + edgePad, Math.min(PLAY.x1 - edgePad, nx));
    nz = Math.max(PLAY.z0 + edgePad, Math.min(PLAY.z1 - edgePad, nz));

    if (Math.hypot(nx - elk.x, nz - elk.z) < elk.sp * dt * 0.25) elk.sp *= 0.88;
    elk.x = nx; elk.z = nz;

    const deck2 = deckInfoAt(nx, nz, elk.y);
    const h2 = hAt(nx, nz);
    elk.gy = deck2 ? Math.max(h2, deck2.y) : h2;
    const wasSwimming = elk.swim;
    elk.swim = !deck2 && -h2 > 1.3;
    if (elk.swim && !wasSwimming) NET.event('splash');
    const base = elk.swim ? -1.3 : elk.gy;

    elk.vy -= 17.5 * dt;
    elk.y += elk.vy * dt;
    if (elk.y <= base) {
      if (elk.wasAirborne && elk.vy < -3.5) {
        AUDIO.land(surf);
        const col = surf === 'water' ? [0.85, 0.94, 1.0] : (surf === 'gravel' ? [0.68, 0.62, 0.5] : [0.35, 0.52, 0.25]);
        ENG.particles.burst(elk.x, Math.max(0.05, elk.y + 0.1), elk.z, 7, col, 3.2, 0.15, 0.45, 10);
      }
      elk.y = base;
      elk.vy = 0;
      elk.wasAirborne = false;
    } else if (elk.y > base + 0.25) {
      elk.wasAirborne = true;
    }

    // Gait phase, hoofstep audio & movement dust/splash particles
    const dPh = dt * (elk.sp < 5 ? elk.sp * 2.1 : 6.2 + elk.sp * 0.78);
    elk.ph += dPh;
    elk.idle = elk.sp < 0.3 ? elk.idle + dt : 0;

    if (elk.sp > 0.7 && !elk.wasAirborne) {
      elk.stepAccum += dPh;
      const stepStride = elk.sp > 7 ? 2.8 : 3.2;
      if (elk.stepAccum >= stepStride) {
        elk.stepAccum -= stepStride;
        AUDIO.step(surf, elk.sp > 7.5);
        if (elk.swim || surf === 'water') {
          ENG.particles.burst(elk.x, 0.08, elk.z, 4, [0.85, 0.94, 1.0], 2.2, 0.14, 0.45, 7);
        } else if (elk.sp > 7.2) {
          const pCol = surf === 'gravel' ? [0.7, 0.64, 0.52] : (surf === 'asphalt' ? [0.55, 0.55, 0.56] : [0.38, 0.52, 0.28]);
          ENG.particles.burst(elk.x - Math.sin(elk.h) * 0.9, elk.gy + 0.12, elk.z - Math.cos(elk.h) * 0.9, 3, pCol, 2.0, 0.13, 0.4, 8);
        }
      }
    }

    // Gentle auto-follow camera with touch and gamepad when not looking around (desktop pointer-lock stays fully under mouse control!)
    if ((isTouch || PADX.on) && ml > 0.01 && !drag) camera.follow(dt, performance.now());

    function collectApple(ax, az, isYard, customQuip) {
      got = Math.min(APPLE_GOAL, got + 1);
      cntEl.textContent = got;
      elk.hp = Math.min(100, elk.hp + 35);
      elk.stam = Math.min(100, elk.stam + 65);
      AUDIO.apple();
      if (got === 10 || got === APPLE_GOAL) NET.milestone('apple_' + got);
      SAVE.requestSave('apple');
      ENG.particles.burst(ax, hAt(ax, az) + 1.5, az, 14, [0.92, 0.18, 0.12], 4.5, 0.16, 0.55, 11);
      ENG.particles.burst(ax, hAt(ax, az) + 1.6, az, 6, [0.35, 0.72, 0.22], 3.8, 0.14, 0.5, 9);
      const witnessed = isYard && POLICE.hasNearbyVillager && POLICE.hasNearbyVillager(ax, az, 36);
      if (witnessed) {
        POLICE.addHeat(22, 'Ertappad med att sno äpplen nära en bybo!', ax, az);
      }
      if (got < APPLE_GOAL) {
        if (stopBtn) stopBtn.classList.add('on');
        if (stopPauseBtn) stopPauseBtn.style.display = 'block';
      }
      if (got >= APPLE_GOAL) {
        markDone('apples');
        AUDIO.victory();
        say(APPLE_GOAL + ' äpplen uppätna, rundan är klar! ' + (typeof window.fmt === 'function' ? window.fmt(runT) : ''), 2600);
        finishAndSave(true);
      } else {
        const quip = customQuip || (witnessed
          ? 'Sedd när du snodde äpplen nära en bybo! +Efterlyst'
          : (isYard ? 'Ett smygäpple från tomten!' : ['Mums!', 'Krasch!', 'Sött skogsäpple!', 'Ett till!'][got % 4]));
        say(quip + '  ' + got + ' / ' + APPLE_GOAL, 1700);
      }
    }

    // World apple pickups
    for (let i = 0; i < APPLES.length; i++) {
      const a = APPLES[i];
      if (!a.got && Math.hypot(a.x - elk.x, a.z - elk.z) < 2.5) {
        a.got = true;
        collectApple(a.x, a.z, a.yard, null);
      }
    }

    // Dynamic loot drops (Elk Tax apples & Fika Cinnamon Buns!)
    for (let i = lootDrops.length - 1; i >= 0; i--) {
      const d = lootDrops[i];
      d.age += dt;
      const gy = Math.max(0, hAt(d.x, d.z)) + 0.45;
      if (d.y > gy || d.vy > 0) {
        d.vy -= 15 * dt;
        d.x += d.vx * dt;
        d.z += d.vz * dt;
        d.y += d.vy * dt;
        if (d.y <= gy) {
          d.y = gy;
          d.vy *= -0.3;
          d.vx *= 0.5;
          d.vz *= 0.5;
          if (Math.abs(d.vy) < 0.8) { d.vy = 0; d.vx = 0; d.vz = 0; }
        }
      }
      if (d.age > 0.25 && Math.hypot(d.x - elk.x, d.z - elk.z) < 2.6) {
        lootDrops.splice(i, 1);
        if (d.kind === 'fika') {
          elk.fikaT = 14.0;
          elk.stam = 100; elk.winded = false;
          elk.hp = Math.min(100, elk.hp + 25);
          AUDIO.fika();
          ENG.particles.burst(d.x, d.y + 0.6, d.z, 18, [0.98, 0.78, 0.24], 5.2, 0.18, 0.65, 8);
          say('FIKA: KANELBULLE! 14 s turbogalopp och obegränsad ork!', 2600);
        } else {
          collectApple(d.x, d.z, false, 'Älgskatt-äpple!');
        }
      }
    }

    // Check Viking Stone Sanctuaries (instant Wanted clear!)
    if (POLICE.trySanctuary(elk.x, elk.z, SANCTUARIES)) markDone('sanctuary');

    // Update HUD bars
    hpBar.style.width = Math.round(elk.hp) + '%';
    hpBar.classList.toggle('low', elk.hp < 40);
    stamBar.style.width = Math.round(elk.stam) + '%';
    stamBar.classList.toggle('winded', !!elk.winded);
    stamBar.classList.toggle('low', !elk.winded && elk.stam < 25 && elk.gait === 'gallop');
    const gl = elk.fikaT > 0 ? 'Turbo' : elk.winded ? 'Andfådd' : elk.swim ? 'Simmar'
      : ({ gallop: 'Galopp', trot: 'Trav', walk: 'Skritt', stand: 'Vila', row: 'Ror', motor: 'Motor' })[elk.gait] || '';
    if (gaitEl.textContent !== gl) gaitEl.textContent = gl;
  }

  const { drawElk, drawOtherElks, drawElkPosed, drawElkSeated } = createElkRenderer({
    ENG, M4, SKIN, model: SKDATA.elk, gfxMobile, player: elk, isDriving: () => BARNX?.aboard,
    others: () => NET.others, sparkle: MPSYNC.sparkle, debug: window,
    footing: (x, z) => Math.max(terrainAt(x, z), roadTopAt(x, z) ?? -Infinity),
  });

  // ---------- Multiplayer: other players' elks, text chat & experimental proximity voice ----------
  const mpRow = document.getElementById('mp-row'), mpName = document.getElementById('mp-name'), mpNote = document.getElementById('mp-note');
  const mpPill = document.getElementById('mp-pill');
  const mpControls = document.getElementById('mp-controls');
  const mpChatBtn = document.getElementById('mp-chat-btn');
  const mpVoiceBtn = document.getElementById('mp-voice-btn');
  const mpVoiceLeave = document.getElementById('mp-voice-leave');
  const mpChat = document.getElementById('mp-chat');
  const mpChatLog = document.getElementById('mp-chat-log');
  const mpChatForm = document.getElementById('mp-chat-form');
  const mpChatIn = document.getElementById('mp-chat-in');
  const mpKeys = document.getElementById('mp-keys');
  const mpVoicePauseRow = document.getElementById('mp-voice-pause-row');
  const mpVoicePauseBtn = document.getElementById('mp-voice-pause-btn');
  let mpChatFadeT = null, mpWelcomeShown = false, mpPillTxt = '';

  // Resume from the last safe position, including when a ride or minigame was interrupted.
  const done = new Set();
  let mpHistoryShown = false, mpSaveT = 0, freshName = null;
  const wagon = createWagonPassenger({ farm: FARMX, elk, rotateCamera: camera.rotate, say });
  function onFoot() {
    return !afloat() && !BARNX?.aboard && !activities.current() && !FERRYRUN?.st.onDeck &&
      !wagon.riding && !elk.wasAirborne && elk.vy <= 0 && !elk.swim;
  }
  function saveContext() {
    return { elk, apples: APPLES, got, runT, started: session.started, ended: session.ended, onFoot: onFoot(), inBoat: afloat(),
      inTractor: BARNX?.aboard, inMinigame: !!activities.current(), airborne: elk.wasAirborne,
      barnKeys: BARNX?.state.keys, barnOpen: BARNX?.state.open, done };
  }
  function applyState(st, source) {
    elk.x = st.x; elk.z = st.z; elk.h = st.h;
    elk.gy = elk.y = hAt(st.x, st.z); elk.vy = elk.sp = 0;
    elk.hp = st.hp; elk.stam = st.sta;
    elk.wasAirborne = elk.swim = false;
    for (const a of APPLES) a.got = false;
    for (const i of st.a) APPLES[i].got = true;
    got = st.got; runT = st.t; lastSec = -1;
    cntEl.textContent = got;
    hpBar.style.width = elk.hp + '%'; stamBar.style.width = elk.stam + '%';
    stopBtn?.classList.toggle('on', got > 0);
    if (stopPauseBtn) stopPauseBtn.style.display = got ? 'block' : 'none';
    BARNX?.setSaveState(st.keys, st.barn);
    done.clear();
    for (const id of st.done) done.add(id);
    camera.set({ yaw: elk.h + Math.PI });
    say((source === 'gl' ? 'Grafiken är tillbaka!' : 'Välkommen tillbaka!') +
      ' Du fortsätter där du var' + (got ? ', med ' + got + ' av ' + APPLE_GOAL + ' äpplen.' : '.'), 3600);
  }
  function markDone(id) {
    if (GUIDE.getWaypoint() === id) GUIDE.clearWaypoint();
    if (done.has(id)) return;
    done.add(id);
    SAVE.requestSave('activity');
  }
  function completed(id, time) {
    markDone(id);
    NET.milestone(id + '_win', time);
  }
  SAVE.init({ appleIds: APPLES.map(a => `${a.x}:${a.z}`), appleGoal: APPLE_GOAL, isTest: TEST.on,
    allowLocalInTest: TEST.on && new URLSearchParams(location.search).has('testSave'),
    getContext: saveContext, applyState, sendToServer: NET.save,
    onStatus(info) { document.getElementById('pause-save-status').textContent = info.text; }
  });
  NET.on('welcome', (st, at) => SAVE.onServerWelcome(st, at));
  NET.on('saved', SAVE.onServerAck);
  NET.on('history', list => {
    if (mpHistoryShown || !list.length) return;
    mpHistoryShown = true;
    appendChatMsg(null, 'Senaste i chatten:', 'sys');
    for (const m of list) appendChatMsg(m.name, m.text, 'hist');
  });
  document.getElementById('save-now').onclick = () => {
    SAVE.requestSave('manual', true);
    say(SAVE.statusText(), 2000);
  };
  function saveOnLeave() {
    // A restart followed by an immediate reload must not recreate the discarded save.
    if (session.live && (runT >= 5 || got || done.size || BARNX?.state.keys || Math.hypot(elk.x + 5, elk.z - 9.5) > 0.1))
      SAVE.requestSave('leave', true);
  }
  addEventListener('pagehide', saveOnLeave);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveOnLeave(); });

  // Preserve the run across a forced WebGL reload even without local storage or a relay.
  ENG.onContextLost(() => {
    GUIDE.close();
    if (session.live) {
      SAVE.saveGlResume(SAVE.buildState(saveContext()));
      SAVE.requestSave('glloss', true);
    }
    releaseMouse();
    clearKeys();
    document.getElementById('gl-lost').classList.add('on');
  });
  const reloadAfterGlLoss = () => location.reload();
  ENG.onContextRestored(reloadAfterGlLoss);
  document.getElementById('gl-reload').onclick = reloadAfterGlLoss;

  try { mpName.value = localStorage.getItem('elkName') || ''; } catch (e) {}
  const currentName = () => mpName.value.trim().slice(0, 16) || 'Anonym älg';
  function showResume() {
    const st = SAVE.peekLocal(currentName());
    document.getElementById('save-resume-row').hidden = !st;
    if (st) document.getElementById('save-resume-text').textContent =
      'Du fortsätter automatiskt din sparade runda med ' + st.got + ' av ' + APPLE_GOAL + ' äpplen.';
  }
  document.getElementById('save-new').onclick = () => {
    if (startScreen.isOpen()) { AUDIO.init(); resetGame(true); return; }
    freshName = currentName().toLowerCase();
    SAVE.clearLocal(currentName());
    showResume();
  };
  mpName.addEventListener('input', showResume);
  showResume();
  if (NET.enabled && mpRow) {
    mpName.addEventListener('keydown', e => e.stopPropagation());
    mpName.addEventListener('keyup', e => e.stopPropagation());
    mpName.addEventListener('click', e => e.stopPropagation());
    NET.peek().then(n => {
      if (n === null) return;
      mpRow.style.display = '';
      mpNote.textContent = n === 0 ? 'Ingen annan älg är ute just nu.' : n === 1 ? '1 älg till är ute på Bolmsö just nu.' : n + ' älgar till är ute på Bolmsö just nu.';
    });
  }
  function startMultiplayer(connect = NET.enabled) {
    const name = currentName();
    if (mpRow.style.display !== 'none') {
      try {
        const typed = mpName.value.trim();
        if (typed !== localStorage.getItem('elkName')) localStorage.removeItem('elkScoreName');   // a new elk: suggest its name on the score card
        localStorage.setItem('elkName', typed);
      } catch (e) {}
    }
    SAVE.setName(name, connect);
    mpSaveT = performance.now();
    if (connect) NET.start(name);
    if (freshName === name.toLowerCase()) { SAVE.clear(); return false; }
    const resume = SAVE.consumeGlResume();
    if (resume) { applyState(resume, 'gl'); return true; }
    return SAVE.tryRestoreLocal();
  }

  function bumpChatFade() {
    if (!mpChat) return;
    mpChat.classList.remove('idle');
    clearTimeout(mpChatFadeT);
    mpChatFadeT = setTimeout(() => {
      if (!chatOpen && mpChat) mpChat.classList.add('idle');
    }, 8000);
  }
  function syncMuteButtons(playerId) {
    if (!mpChatLog) return;
    const mutedNow = NET.isPlayerMuted(playerId);
    const btns = mpChatLog.querySelectorAll('button.mp-mute[data-pid="' + playerId + '"]');
    for (const b of btns) b.textContent = mutedNow ? 'Avtysta' : 'Tysta';
  }
  function toggleMutePlayer(playerId, name) {
    if (!playerId) return;
    const next = !NET.isPlayerMuted(playerId);
    NET.mutePlayer(playerId, next);
    syncMuteButtons(playerId);
    appendChatMsg(null, next
      ? ('Du tystade ' + name + ' (chatt och röst).')
      : ('Du avtystade ' + name + '.'), 'sys');
  }
  function appendChatMsg(who, text, kind, senderId) {
    if (!mpChatLog || !text) return;
    const row = document.createElement('div');
    row.className = 'mp-msg' + (kind ? ' ' + kind : '');
    if (who) {
      const sp = document.createElement('span');
      sp.className = 'mp-who';
      sp.textContent = who + ':';
      row.appendChild(sp);
      row.appendChild(document.createTextNode(text));
      if (senderId && kind !== 'self') {
        const mb = document.createElement('button');
        mb.type = 'button';
        mb.className = 'mp-mute';
        mb.dataset.pid = String(senderId);
        mb.textContent = NET.isPlayerMuted(senderId) ? 'Avtysta' : 'Tysta';
        mb.title = 'Tysta eller avtysta spelarens chatt och röst';
        mb.addEventListener('pointerdown', e => e.stopPropagation());
        mb.addEventListener('mousedown', e => e.preventDefault());
        mb.addEventListener('click', e => { e.stopPropagation(); toggleMutePlayer(senderId, who); });
        row.appendChild(mb);
      }
    } else {
      row.textContent = text;
    }
    mpChatLog.appendChild(row);
    while (mpChatLog.children.length > 30) mpChatLog.removeChild(mpChatLog.firstChild);
    mpChatLog.scrollTop = mpChatLog.scrollHeight;
    bumpChatFade();
  }
  function openChat(syncFocus) {
    if (!NET.supportsChat || !session.playing || chatOpen || !mpChat || !mpChatIn) return;
    chatHadLock = isLocked;
    chatOpen = true;
    clearKeys();
    joy = null; jx = jz = 0; drag = null;
    if (jb) jb.style.display = 'none';
    releaseMouse();
    mpChatIn.placeholder = isTouch ? 'Skriv till andra älgar…' : 'Skriv till andra älgar… (Esc stänger)';
    mpChat.classList.add('open');
    mpChat.classList.remove('idle');
    clearTimeout(mpChatFadeT);
    // Focus synchronously inside the tap/key gesture so mobile Safari opens the virtual keyboard.
    if (syncFocus) mpChatIn.focus();
    else setTimeout(() => { if (chatOpen && mpChatIn) mpChatIn.focus(); }, 0);
  }
  function closeChat(relock) {
    if (!chatOpen) return;
    const shouldRelock = relock && chatHadLock && !isTouch && !session.paused && !session.ended;
    chatOpen = false;
    chatHadLock = false;
    if (mpChat) mpChat.classList.remove('open');
    if (mpChatIn) mpChatIn.blur();
    bumpChatFade();
    if (shouldRelock) relockMouse();
  }
  function renderVoiceUi(st) {
    if (!mpVoiceBtn) return;
    if (!st.supported) {
      mpVoiceBtn.textContent = 'Röst (beta): Stöds ej';
      mpVoiceBtn.classList.remove('on', 'muted', 'speaking');
      if (mpVoiceLeave) mpVoiceLeave.classList.remove('on');
      if (mpVoicePauseBtn) mpVoicePauseBtn.textContent = 'Röstchatt stöds ej';
      return;
    }
    if (st.joining) {
      mpVoiceBtn.textContent = 'Röst (beta): Startar…';
      mpVoiceBtn.classList.remove('on', 'muted', 'speaking');
      if (mpVoiceLeave) mpVoiceLeave.classList.remove('on');
      if (mpVoicePauseBtn) mpVoicePauseBtn.textContent = 'Startar röstchatt…';
      return;
    }
    if (!st.active) {
      mpVoiceBtn.textContent = 'Röst (beta): Av';
      mpVoiceBtn.classList.remove('on', 'muted', 'speaking');
      if (mpVoiceLeave) mpVoiceLeave.classList.remove('on');
      if (mpVoicePauseBtn) mpVoicePauseBtn.textContent = 'Gå med i röstchatt';
    } else if (st.muted) {
      mpVoiceBtn.textContent = 'Röst (beta): Mikrofon av';
      mpVoiceBtn.classList.remove('on', 'speaking');
      mpVoiceBtn.classList.add('muted');
      if (mpVoiceLeave) mpVoiceLeave.classList.add('on');
      if (mpVoicePauseBtn) mpVoicePauseBtn.textContent = 'Lämna röstchatten';
    } else {
      const cnt = st.connectedCount || st.peerCount || 0;
      mpVoiceBtn.textContent = cnt > 0 ? 'Röst (beta): På (' + cnt + ')' : 'Röst (beta): På';
      mpVoiceBtn.classList.add('on');
      mpVoiceBtn.classList.remove('muted');
      mpVoiceBtn.classList.toggle('speaking', !!st.speaking);
      if (mpVoiceLeave) mpVoiceLeave.classList.add('on');
      if (mpVoicePauseBtn) mpVoicePauseBtn.textContent = 'Lämna röstchatten';
    }
  }
  function toggleVoiceAction() {
    if (!NET.supportsChat || typeof VOICE === 'undefined') return;
    AUDIO.init();
    if (!VOICE.active) {
      // Release pointer lock before requesting microphone permission so the browser prompt is clickable.
      if (!isTouch && document.pointerLockElement === cv && document.exitPointerLock) {
        voicePrompting = true;
        releaseMouse();
      }
      VOICE.join().then(res => {
        voicePrompting = false;
        if (!res || !res.ok) {
          say((res && res.reason) || 'Kunde inte starta röstchatten.', 3200);
        } else {
          say(isTouch || PADX.on
            ? 'Röstchatt (beta) på! Hörs inom 85 m via servern. Hörlurar rekommenderas.'
            : 'Röstchatt (beta) på! Hörs inom 85 m via servern (tryck V för mikrofon av). Hörlurar rekommenderas.', 3400);
          appendChatMsg(null, 'Du gick med i röstchatten (beta, hörs inom 85 m via servern). Hörlurar rekommenderas mot eko.', 'sys');
        }
      });
    } else {
      VOICE.toggleMute();
      say(VOICE.muted ? 'Mikrofon av.' : 'Mikrofon på.', 1400);
    }
  }
  function leaveVoiceAction() {
    if (typeof VOICE !== 'undefined' && (VOICE.active || VOICE.joining)) {
      VOICE.leave();
      say('Röstchatten är avstängd.', 1800);
      appendChatMsg(null, 'Du lämnade röstchatten.', 'sys');
    }
  }
  function syncMpOnlineUi(online) {
    const socialOn = online && NET.supportsChat;
    if (mpControls) mpControls.classList.toggle('on', socialOn);
    if (mpChat) mpChat.classList.toggle('on', socialOn);
    if (mpKeys) mpKeys.style.display = socialOn ? '' : 'none';
    if (mpVoicePauseRow) mpVoicePauseRow.style.display = socialOn ? '' : 'none';
    if (!socialOn) {
      voicePrompting = false;
      if (chatOpen) closeChat(false);
      mpWelcomeShown = false;
    } else if (!mpWelcomeShown) {
      mpWelcomeShown = true;
      appendChatMsg(null, 'Ansluten till Bolmsö! Tryck ' + how('T för chatt eller V för röstchatt (beta).', 'Chatt eller Röst (beta).',
        'styrkorset nedåt för chatt eller uppåt för att se vilka som är här.'), 'sys');
    }
    if (!online && mpPill) { mpPill.style.display = 'none'; mpPillTxt = ''; }
  }

  if (mpChatForm && mpChatIn) {
    mpChatForm.addEventListener('submit', e => {
      e.preventDefault();
      const txt = mpChatIn.value.trim();
      if (txt) {
        if (!NET.sendChat(txt)) {
          say('Kunde inte skicka – inte ansluten till servern.', 2400);
          return;
        }
      }
      mpChatIn.value = '';
      closeChat(true);
    });
    mpChatIn.addEventListener('keydown', e => {
      if (e.code === 'Escape') { e.preventDefault(); closeChat(false); }
      e.stopPropagation();
    });
    mpChatIn.addEventListener('keyup', e => e.stopPropagation());
    mpChatIn.addEventListener('pointerdown', e => e.stopPropagation());
    mpChatIn.addEventListener('mousedown', e => e.stopPropagation());
  }
  // Close chat when tapping/clicking anywhere outside the chat box (safe on iOS Safari where tapping Skicka/Tysta blurs the input without focusing the button).
  document.addEventListener('pointerdown', e => {
    if (!chatOpen) return;
    const t = e.target;
    if (mpChat && mpChat.contains(t)) return;
    if (mpChatBtn && mpChatBtn.contains(t)) return;
    closeChat(false);
  }, true);
  if (mpChat) {
    mpChat.addEventListener('pointerdown', e => { if (chatOpen) e.stopPropagation(); });
    mpChat.addEventListener('mousedown', e => { if (chatOpen) e.stopPropagation(); });
  }
  if (mpChatBtn) {
    mpChatBtn.addEventListener('pointerdown', e => e.stopPropagation());
    mpChatBtn.addEventListener('mousedown', e => e.stopPropagation());
    mpChatBtn.addEventListener('click', e => {
      e.stopPropagation();
      if (chatOpen) closeChat(false);
      else openChat(true);
    });
  }
  if (mpVoiceBtn) {
    mpVoiceBtn.addEventListener('pointerdown', e => e.stopPropagation());
    mpVoiceBtn.addEventListener('mousedown', e => e.stopPropagation());
    mpVoiceBtn.addEventListener('click', e => { e.stopPropagation(); toggleVoiceAction(); });
  }
  if (mpVoiceLeave) {
    mpVoiceLeave.addEventListener('pointerdown', e => e.stopPropagation());
    mpVoiceLeave.addEventListener('mousedown', e => e.stopPropagation());
    mpVoiceLeave.addEventListener('click', e => { e.stopPropagation(); leaveVoiceAction(); });
  }
  if (mpVoicePauseBtn) {
    mpVoicePauseBtn.addEventListener('click', e => {
      e.stopPropagation();
      if (typeof VOICE !== 'undefined' && (VOICE.active || VOICE.joining)) leaveVoiceAction();
      else toggleVoiceAction();
    });
  }

  NET.on('status', syncMpOnlineUi);
  NET.on('chat', m => appendChatMsg(m.name, m.text, m.self ? 'self' : '', m.n));
  NET.on('chat_err', code => {
    say(code === 'rate' ? 'Skriv lite lugnare i chatten.' : 'Meddelandet kunde inte skickas.', 2200);
  });
  NET.on('join', (n, o) => appendChatMsg(null, ((o && o.name) || 'En älg') + ' anslöt till Bolmsö.', 'sys'));
  NET.on('leave', (n, o) => appendChatMsg(null, ((o && o.name) || 'En älg') + ' lämnade Bolmsö.', 'sys'));
  if (typeof VOICE !== 'undefined') {
    VOICE.onState(renderVoiceUi);
    VOICE.onNotice(msg => say(msg, 3200));
    renderVoiceUi({ supported: VOICE.supported, active: VOICE.active, joining: VOICE.joining, muted: VOICE.muted, speaking: VOICE.speaking, peerCount: VOICE.peerCount, connectedCount: VOICE.connectedCount });
  }
  MPSYNC.init({ elk, boat: BOATX, barn: BARNX, say, chat: appendChatMsg, toggleMute: toggleMutePlayer, releaseMouse,
    showMap
  });
  function netTick(dt) {
    const activity = activities.current();
    const game = activity?.id;
    const away = !session.live || (!!activity && !activity.inWorld);
    const act = game || (BOATX?.aboard ? 'boat' : BARNX?.aboard ? 'tractor' : FERRYRUN?.st.onDeck ? 'ferry' : '');
    MPSYNC.tick(dt, session.live, act, away, wagon.riding, RYDSX?.aboard);
    const nowMs = performance.now();
    if (session.playing && nowMs - mpSaveT >= 5000) { mpSaveT = nowMs; SAVE.requestSave('tick'); }
    if (typeof VOICE !== 'undefined') VOICE.update(elk, camera.yaw, away);
    if (mpPill) {
      const c = NET.count;
      const t = NET.online ? (c === 1 ? '1 älg online' : c + ' älgar online') : '';
      if (t !== mpPillTxt) { mpPillTxt = t; mpPill.textContent = t; mpPill.style.display = t ? '' : 'none'; }
    }
  }
  const SNOW = Array.from({ length: gfxMobile ? 500 : 900 }, (_, i) => [Math.random() * 60 - 30, Math.random() * 24, Math.random() * 60 - 30, 0.6 + Math.random() * 0.6, Math.random() * 6.28]);
  let snowT = performance.now();
  function drawSnow(eye) {
    const now = performance.now(), dt = Math.min(0.1, (now - snowT) / 1000); snowT = now;
    for (const s of SNOW) {
      s[1] -= s[3] * dt; s[4] += dt * 0.9;
      if (s[1] < 0) { s[1] += 24; s[0] = Math.random() * 60 - 30; s[2] = Math.random() * 60 - 30; }
      let x = s[0] + Math.sin(s[4]) * 0.3, z = s[2] + Math.cos(s[4] * 0.8) * 0.3;
      // wrap the flakes in a box that follows the camera
      x = ((x - eye[0]) % 60 + 90) % 60 - 30 + eye[0]; z = ((z - eye[2]) % 60 + 90) % 60 - 30 + eye[2];
      ENG.glow(x, eye[1] - 8 + s[1], z, 0.035, 0.32, 0.34, 0.4);
    }
  }
  window.__drawSnow = drawSnow;

  // ---------- The Coronet 32 Oceanfarer moored in the small bay north of Hjärtsvik (the race minigame) ----------
  const COR_AT = { x: 75, z: -520, h: -Math.PI / 2 };
  const corB = Wd.stream && typeof CORONET !== 'undefined' ? CORONET.build(ENG) : null;
  const corBuoy = (() => {
    const g = new Geo();
    g.sph(M4.T(0, 0.15, 0), 0.42, 14, 8, [0.95, 0.95, 0.93]);
    g.sph(M4.ch(M4.T(0, 0.38, 0), M4.S(1, 0.5, 1)), 0.3, 12, 5, [0.85, 0.12, 0.1]);
    g.cyl(M4.T(0, 0.62, 0), 0.03, 0.03, 0.2, 6, [0.7, 0.7, 0.7]);
    return ENG.mesh(g);
  })();
  const corRope = (() => { const g = new Geo(); g.box(M4.T(0, 0, 0.5), 0.03, 0.03, 1, [0.85, 0.8, 0.65]); return ENG.mesh(g); })();
  function corMatrix() {
    const t = performance.now() / 1000;
    return M4.ch(M4.T(COR_AT.x, Math.sin(t * 1.1) * 0.05, COR_AT.z), M4.RY(COR_AT.h + Math.sin(t * 0.13) * 0.06), M4.RZ(Math.sin(t * 0.9) * 0.015), M4.RX(Math.sin(t * 0.7) * 0.008));
  }
  function drawMoored(eye) {
    if (!corB || Math.hypot(eye[0] - COR_AT.x, eye[2] - COR_AT.z) > 900) return;
    const M = corMatrix();
    CORONET.draw(ENG, corB, M);
    const bow = [M[0] * 0 + M[8] * 5.3 + M[12], M[9] * 5.3 + M[13] + 0.6, M[10] * 5.3 + M[14]];
    const by = [COR_AT.x + Math.sin(COR_AT.h) * 11, 0, COR_AT.z + Math.cos(COR_AT.h) * 11];
    ENG.draw(corBuoy, M4.T(by[0], Math.sin(performance.now() / 700) * 0.05, by[2]));
    const dx = by[0] - bow[0], dy = by[1] + 0.4 - bow[1], dz = by[2] - bow[2], L = Math.hypot(dx, dy, dz);
    ENG.draw(corRope, M4.ch(M4.T(...bow), M4.RY(Math.atan2(dx, dz)), M4.RX(-Math.atan2(dy, Math.hypot(dx, dz))), M4.S(1, 1, L)));
  }
  const RACEX = corB && typeof RACE !== 'undefined' ? deferredScene(() => RACE.create(ENG, {
    onComplete: ms => completed('race', ms),
    skyMesh, waterMesh, models, say, K, pad: PADX,
    audioIdle: dt => AUDIO.update(dt, { speed: 0, swim: false, nearestSirenDist: 999, sirenActive: false, heliDist: 999, heliActive: false, inForest: false }),
    drawElkSeated,
  })) : null;
  Object.defineProperty(window, '__race', { get: () => RACEX?.instance });

  // ---------- Mountain biking with Oskar at Borgen Outdoor in Värnamo (src/mtb.js) ----------
  // Pass Oskar and he asks if the elk wants to come along. Say yes and he fetches the red Ford, puts his fat bike on
  // the rack and drives up to the barn up at Hjärtstorp; jump in beside the car and you are off to Värnamo.
  const MTBX = FAMX && typeof MTB !== 'undefined' ? MTB.create(ENG, {
    onComplete: () => completed('mtb'),
    skyMesh, models, say: (t, ms) => say(t, ms, true), K, drawElk: drawElkPosed, drawElkSeated, oskar: FAMX.oskar, ford: FAMX.ford,
  }) : null;
  sayGate = () => MTBX && MTBX.active;
  window.__mtb = MTBX;
  function mtbBoard(car) {
    msgEl.classList.remove('on');   // an old world message shouldn't hang over the drive
    // when you come back you stand beside the car: on the verge, clear of the lane he drives home in, if there is room
    let bx = car.x - Math.cos(car.h) * 4.5, bz = car.z + Math.sin(car.h) * 4.5;
    if (inAnyBuilding(bx, bz)) { bx = car.x + Math.cos(car.h) * 4.5; bz = car.z - Math.sin(car.h) * 4.5; }
    MTBX.start(() => {
      elk.x = bx; elk.z = bz; elk.gy = hAt(bx, bz); elk.y = elk.gy; elk.vy = 0; elk.sp = 0; elk.wasAirborne = false;
      // face along the road, so the camera behind the elk looks past the Ford instead of into its roof
      elk.h = car.h;
      camera.face(elk.h);
      FAMX.oskarHome();
      clearKeys();
      say('Hemma på Bolmsö igen. Oskar: "Tack för idag, älgen! Nu kör jag hem Forden."', 3600);
    });
  }

  // ---------- Skip-Bo with Alva and Jonathan inside house 10 (Åsa and Oskar's house) ----------
  const H10 = Wd.family && Wd.family.upper ? (() => {
    const [hx, hz] = Wd.family.upper;
    let best = null, bd = 1e9;
    for (const b of BLD) { const d = Math.hypot(b.x - hx, b.z - hz); if (d < bd && b.hw * b.hd > 12) { bd = d; best = b; } }
    return bd < 25 ? best : null;
  })() : null;
  const SBX = H10 && typeof SKIPBO !== 'undefined' ? SKIPBO.create({
    onComplete: () => completed('skipbo'), say, onExit: sbBack => {
    if (sbBack) { elk.x = sbBack[0]; elk.z = sbBack[1]; elk.y = elk.gy = deckInfoAt(elk.x, elk.z, hAt(elk.x, elk.z))?.y ?? hAt(elk.x, elk.z); elk.vy = 0; elk.h += Math.PI; }
    clearKeys(); relockMouse();
    say('Ute från Åsas och Oskars hus igen. Alva och Jonathan blandar redan inför nästa parti.', 3200);
  } }) : null;
  window.__skipbo = SBX;
  // The casino's sign and visitors out on the road, and the old stable inside (built the first time the elk goes in)
  const NIGHTX = BARNX ? CASINONIGHT.create(ENG, { door: BARNX.casinoDoor, say: (m, ms) => say(m, ms),
    footing: (x, z) => Math.max(hAt(x, z), roadTopAt(x, z) ?? -Infinity) }) : null;
  const CASINOX = CASINO.create(BARNX && BARNX.casinoDoor, askStart, (door, message) => {
    elk.x = door.x - 3 * door.ux; elk.z = door.z - 3 * door.uz;
    elk.y = elk.gy = hAt(elk.x, elk.z); elk.vy = elk.sp = 0;
    elk.h = door.h + Math.PI; camera.face(elk.h);
    clearKeys(); relockMouse(); say(message, 3200); SAVE.requestSave('activity');
  }, () => NET.milestone('casino_win'), () => markDone('casino'),
    { night: NIGHTX, stable: rules => CASINOSTABLE.create(ENG, rules), skipDraw: () => TEST.noDraw });
  // The front door, where src/models.js draws it: on the +v long wall, at the middle window bay, under the porch.
  // Skip-Bo starts only there, so an elk that just brushes past a wall of the house is left alone.
  const H10_DOOR = H10 ? (() => {
    const w = H10.w, nw = Math.max(1, Math.floor(w / 3.2));
    const u = w > 6.0 ? ((Math.floor(nw / 2) + 0.5) / nw) * w - w / 2 : 0, v = H10.d / 2;
    return { u, v, x: H10.x + H10.c * u - H10.s * v, z: H10.z + H10.s * u + H10.c * v };
  })() : null;
  const activities = createActivities({
    casino: CASINOX, skipbo: SBX, birds: BDX, room: ROOMX, mtb: MTBX, race: RACEX, mushrooms: SVX,
    session, choices: CHOICES, elk, afloat, boat: BOATX, ryds: RYDSX, barn: BARNX, family: FAMX, terrace: TERRACE_INFO,
    houseDoor: H10_DOOR, atHouseDoor: atH10Door, coronet: COR_AT, boardBike: mtbBoard,
    say, clearKeys, askStart, chatOpen: () => chatOpen, keys: K,
  });
  window.__h10 = (x, z) => H10 ? h10Dist(x, z) : null;
  function h10Dist(x, z) {   // distance from a point to house 10's walls (negative inside)
    const b = H10, dx = x - b.x, dz = z - b.z, u = dx * b.c + dz * b.s, v = -dx * b.s + dz * b.c;
    const ox = Math.abs(u) - b.hw, oz = Math.abs(v) - b.hd;
    return Math.max(ox, oz) > 0 ? Math.hypot(Math.max(ox, 0), Math.max(oz, 0)) : Math.max(ox, oz);
  }
  // Is the elk on the porch in front of the door, facing it?
  function atH10Door(x, z, h) {
    const b = H10, D = H10_DOOR, dx = x - b.x, dz = z - b.z, u = dx * b.c + dz * b.s, v = -dx * b.s + dz * b.c;
    const facing = Math.sin(h) * b.s - Math.cos(h) * b.c;   // the elk's forward direction against the wall's inward normal
    return Math.abs(u - D.u) < 1.3 && v > D.v && v < D.v + 1.4 && facing > 0.5;
  }

  // ---------- Stylized GTA Minimap ----------
  const mapImg = new Image();
  const guideAvailable = () => session.live && !ENG.contextLost() && !chatOpen && !activities.current() && !CHOICES.asking &&
    !MTBX.inviteOpen && !MTBX.starting && !RACEX.starting && !SVX?.resultOpen;
  // the big map is open whenever the guide could be, and while picking kantareller, where it shows the clusters left
  const mapAvailable = () => guideAvailable() || (session.live && !ENG.contextLost() && !chatOpen && !CHOICES.asking && activities.allowsMap());
  let guideFromPause = false;
  GUIDE.init({
    elk, done, got: () => got, family: FAMX, barn: BARNX, boat: BOATX, ryds: RYDSX, ferry: FERRYRUN,
    wagon: FARMX.tractors, apples: APPLES, sanctuary: SANCTUARIES, basket: SVX.START,
    coronet: COR_AT, terrace: TERRACE_INFO.door, porch: H10_DOOR, house: H10,
    available: guideAvailable, ready: activities.ready, big: () => mmBig, showMap, closeMap: () => setMapBig(false),
    playing: () => !session.paused && !MPSYNC.playersOpen && guideAvailable(),
    walking: () => !afloat() && !BARNX.aboard && !wagon.riding && !FERRYRUN.st.onDeck,
    enter() {
      guideFromPause = session.paused;
      MPSYNC.closePlayers(); setMapBig(false); clearKeys(); releaseMouse();
      joy = drag = null; jx = jz = 0; jb.style.display = 'none';
      session.pause(); pauseOv.classList.remove('on');
    },
    // closed without a choice: back to the pause menu, if that is where it was opened
    leave(chose) {
      if (guideFromPause && !chose) pauseOv.classList.add('on'); else session.resume();
    }
  });

  const drawMap = createMinimap({
    mm, mx, mapImg, mmButtons, Wd, ox, oz, WM, HM, elk, APPLES, SANCTUARIES, lootDrops,
    FARMX, FAMX, SVX, BARNX, corB, COR_AT, TANNX, FERRYRUN, BDX, TERRACE_INFO, SBX, H10,
  });

  // ---------- The intro film: a drone flight over the island while the start screen waits (src/flyover.js) ----------
  const FILM = FLYOVER.create(ENG, {
    hAt, elk, terrace: TERRACE_INFO, coronet: COR_AT, stones: SANCTUARIES[0], phone: gfxMobile,
    auto: !TEST.on || /[?&]film(=|&|$)/.test(location.search),
    barn: { door: BARNX.door, casinoDoor: BARNX.casinoDoor, halfLength: BARNX.halfLength, halfWidth: BARNX.halfWidth,
      show(a, sign) { BARNX.showDoor(a); NIGHTX.showSign(sign); } },
    wagons: () => FARMX.tractors, road: FARMX.roadAhead, basket: SVX.START, chanterelle: SVX.mushroom, shop: { x: TANNX.at[0], z: TANNX.at[1] }, church: Wd.church, ferry: { x: FERRYRUN.F.a[0], z: FERRYRUN.F.a[1] },
    elkOnFoot: () => onFoot() && !elk.swim && !inAnyBuilding(elk.x, elk.z),
    clear: (x, z, r) => !SOLID.inside(BLD, x, z, r) && !SOLID.inside(ISLAND_COLS, x, z, r) && collideTrees(x, z, r)[0] === x,
    play() { document.getElementById('go').click(); },
    // The island in the film is drawn in Ultra on every computer that can, also when the game itself is set to Realistic
    onStart() { if (gfxPref === 'high' && ULTRAX && !ULTRAX.software && !filmTooMuch) ULTRAX.set(true, 1, 30); },
    onStop() { ULTRAX?.set(gfxPref === 'ultra'); },
  });
  let filmTooMuch = false;   // Ultra was too slow the last time

  // ---------- Main Loop (Fixed dt<=0 bug & proper CULL_FACE!) ----------
  const frameTime = createFrameTime();
  let t0 = performance.now(), T = 0;
  let lastPolState = { spotOn: false, spotPos: [0, 30, 0], spotDir: [0, -1, 0], nearestSirenDist: 999, sirenActive: false, heliDist: 999, heliActive: false };

  const ahead = (a, b, k) => a[k] + (b[k] - a[k]) * 1.5;   // 1.5 times the way from a to b
  function nextFrame() { if (!TEST.manual) requestAnimationFrame(frame); }

  function frame(now) {
    if (TEST.manual && !TEST.inStep) return;   // a test has taken over the clock; drop the browser's pending frame
    // An error costs one frame, not the whole run: the page shows it (window.onerror) and the game goes on.
    try { runFrame(now); } finally { nextFrame(); }
  }

  function runFrame(now) {
    if (ENG.contextLost()) { PADX.poll(1 / 60); t0 = now; return; }   // the 3D graphics are gone; wait for the reload
    const rawDt = (now - t0) / 1000;
    t0 = now;
    const dt = frameTime.advance(rawDt);
    if (!session.paused || FILM.active) T += dt;
    netTick(dt);
    PADX.poll(dt);
    if (mmBig && !mapAvailable()) setMapBig(false);
    if (activities.current()) GUIDE.update(0);
    let dpr = Math.min(devicePixelRatio || 1, frameTime.fps < 34 ? 1.0 : 1.5);
    if (activities.frame(dt, cv, dpr, T)) return;   // the minigames have their own light, also in Ultra
    FILM.rest(dt, !session.started && introOv.classList.contains('on') && !document.getElementById('go').disabled);
    const film = FILM.update(dt, (STR ? STR.missing : 0) + (ULTRAX?.missing || 0));
    if (film?.room) {
      if (TEST.noDraw) return;
      FILM.drawRoom(film, Math.max(1, Math.round(cv.clientWidth * dpr)), Math.max(1, Math.round(cv.clientHeight * dpr)), T);
      return;
    }
    const ultra = ULTRAX?.on ? ULTRAX : null;
    if (ultra) dpr = Math.min(devicePixelRatio || 1, ultra.sharp);

    const worldSeconds = NET.online ? (TEST.on ? TEST.worldSeconds : NET.worldTime()) : null;
    // Tractors drive; an elk standing on a hay wagon rides along with it
    if (FARMX && !session.paused) {
      const canRide = session.live && !BARNX?.aboard && !afloat();   // not while it drives something else
      TRAFFIC.tick(dt);
      if (session.live) TRAFFIC.report('elk', elk.x, elk.z, elk.h, BARNX?.aboard ? Math.abs(BARNX.tractor.v) : elk.sp || 0, BARNX?.aboard ? 'urban' : 'elk');
      if (BARNX && !BARNX.aboard) TRAFFIC.report('urban', BARNX.tractor.x, BARNX.tractor.z, BARNX.tractor.h, 0, 'urban');
      if (worldSeconds != null) FARMX.syncToClock(worldSeconds, dt);
      const moves = FARMX.update(dt, (m, ms) => say(m, ms), canRide ? elk : null);
      wagon.update(moves, canRide, dt);
      if (wagon.riding) markDone('wagon');
    }
    // the island is built round the elk, or a little ahead of the film's camera
    if (STR) { if (film) STR.update(ahead(film.eye, film.focus, 0), ahead(film.eye, film.focus, 2)); else STR.update(elk.x, elk.z); }
    window.__farm = FARMX; window.__str = STR;

    const fixedView = film || window.__camLook || BARNX?.doorView(camera.yaw) || (BDX?.onTerrace && TERRACE_INFO);
    const { tgt, eye } = camera.compute(dt, fixedView);

    if (BOATX && !session.paused) {
      BOATX.update(dt);
      BOATFETCHX?.update(dt, elk, NET.online);
      if (session.live && !afloat() && !(BARNX && BARNX.aboard) && BOATX.tryBoard(elk)) {
        markDone('boat'); MPSYNC.claimBoat();
        say(BOATX.state.passenger ? 'Du åker med i Titanic! Hoppa för att kliva ur.' : 'Ombord på Titanic! ' + how(
          'W/S ror, A/D styr, håll Shift för elmotorn. Hoppa för att kliva ur.',
          'Dra till vänster för att ro och styra, långt för elmotorn. Tryck Hoppa för att kliva ur.',
          'Ro och styr med vänster spak, håll R2 för elmotorn. Hoppa med A för att kliva ur.'), 4500);
      }
    }
    if (RYDSX && !session.paused) {
      RYDSX.update(dt, elk, NET.online ? NET.others : null);
      if (session.live && !afloat() && !BARNX?.aboard && RYDSX.tryBoard(elk)) {
        markDone('ryds'); camera.face(RYDSX.state.h);
        say('Ombord på Ryds 460! Här inne är det för grunt för motorn, så ro ut 50 meter från land först. ' + how(
          'W/S ror, A/D styr. Hoppa för att kliva ur.',
          'Dra till vänster för att ro och styra. Tryck Hoppa för att kliva ur.',
          'Ro och styr med vänster spak. Hoppa med A för att kliva ur.'), 5500);
      }
    }
    const rope = !!RYDSX?.aboard && !RYDSX.state.engine;
    if (bashBtn.dataset.rope !== String(rope)) { bashBtn.dataset.rope = rope; bashBtn.textContent = rope ? 'Starta' : 'Stånga'; }
    const on = BARNX?.aboard ? 'tractor' : RYDSX?.aboard ? 'ryds' : !BOATX?.aboard ? 'walk' : BOATX.state.passenger ? 'passenger' : 'boat';
    if (keysBar.dataset.on !== on) keysBar.dataset.on = on;
    document.body.classList.toggle('picking', !!SVX?.active);   // Esc ends the contest, and "Att göra" waits until after it
    if (BARNX && !session.paused) {
      const { keys, open } = BARNX.state;
      const wasAboard = BARNX.aboard;
      BARNX.update(dt, elk, session.live && !afloat());
      FETCHX?.update(dt, elk, NET.online);
      if (!wasAboard && BARNX.aboard) camera.face(BARNX.tractor.h);
      if (session.live && BARNX.aboard) { markDone('tractor'); MPSYNC.claimTractor(); }
      if (!open && BARNX.state.open) { NET.world('barn_open'); NET.milestone('barn_open'); }
      if (keys !== BARNX.state.keys || open !== BARNX.state.open) SAVE.requestSave('barn');
    }
    if (NIGHTX && session.playing) NIGHTX.update(dt, elk, worldSeconds);
    if (FERRYRUN && !session.paused) FERRYRUN.update(dt, elk, session.live, worldSeconds);
    if (FERRYRUN && RYDSX && !RYDSX.state.remote) FERRYRUN.shove(RYDSX.state);
    if (FERRYRUN && BOATX && (BOATX.aboard || !NET.online)) FERRYRUN.shove(BOATX.state);
    if (TANNX && session.playing) TANNX.update(dt, elk, say, AUDIO);
    if (FAMX && !session.paused) FAMX.update(dt, elk, session.live);
    if (BAYX && !session.paused) BAYX.update(dt, elk, session.live);
    activities.update(dt);
    if (session.playing) {
      if (BARNX && BARNX.aboard) tractorMove(dt);
      else if (afloat()) boatMove(dt); else move(dt);
      if (!session.ended && onFoot()) SAVE.recordSafeSpot(elk);
      runT += dt;
      const sc = Math.floor(runT);
      if (sc !== lastSec) {
        lastSec = sc;
        if (tmEl) tmEl.textContent = Math.floor(sc / 60) + ':' + String(sc % 60).padStart(2, '0');
      }
      lastPolState = POLICE.update(dt, elk, eye);
      elk.tranqSlow = lastPolState.tranqSlow ?? 1;
      // Update Spotted / Evading / Neighbors Watching status HUD
      if (chaseStatus) {
        if (lastPolState.stars > 0) {
          if (lastPolState.evading) {
            chaseStatus.className = 'on evading';
            const modeTag = lastPolState.escapeMode === 'woods' ? 'SKOGEN 2×' : (lastPolState.escapeMode === 'lake' ? 'SJÖN 1,8×' : 'SMITER UNDAN');
            chaseLbl.textContent = modeTag + ' — ' + lastPolState.escapeRemaining.toFixed(1) + 's';
            chaseBar.style.width = Math.round((1 - (lastPolState.escapePct || 0)) * 100) + '%';
          } else {
            chaseStatus.className = 'on spotted';
            chaseLbl.textContent = lastPolState.seen ? 'UPPTÄCKT! Bryt sikten' : 'POLISEN LETAR…';
          }
        } else if ((lastPolState.heat || 0) >= 6) {
          chaseStatus.className = 'on warn';
          chaseLbl.textContent = 'GRANNARNA HÅLLER UTKIK…';
        } else {
          chaseStatus.className = '';
        }
      }
      const wRes = WOLVES.update(dt, elk, eye);
      wolfWarn.classList.toggle('on', wRes.anyChasing);
      ENG.particles.update(dt);
      AUDIO.update(dt, {
        speed: elk.sp,
        swim: elk.swim,
        nearestSirenDist: lastPolState.nearestSirenDist,
        sirenActive: lastPolState.sirenActive,
        heliDist: lastPolState.heliDist,
        heliActive: lastPolState.heliActive,
        inForest: surfaceAt(elk.x, elk.z) === 'grass',
      });
    } else if (session.ended) {
      // Gentle cinematic orbit around the elk on BUSTED / VICTORY screen!
      camera.rotate(dt * 0.35);
      ENG.particles.update(dt);
      AUDIO.update(dt, { speed: 0, swim: false, nearestSirenDist: 999, sirenActive: false, heliDist: 999, heliActive: false, inForest: false });
    } else {
      // Intro/paused idle slow camera drift
      if (!session.started) camera.rotate(dt * 0.09);
      AUDIO.update(dt, { speed: 0, swim: false, nearestSirenDist: 999, sirenActive: false, heliDist: 999, heliActive: false, inForest: true });
    }

    GUIDE.update(dt);
    if (TEST.noDraw) return;   // test steps run the game without drawing it

    const w = Math.max(1, Math.round(cv.clientWidth * dpr));
    const h = Math.max(1, Math.round(cv.clientHeight * dpr));

    const casters = film ? film.focus : tgt;   // what the sun shadows are centred on
    const drawCasters = () => {
      if (STR) {
        STR.drawTerrain(eye, true, casters);
        STR.drawStatic(eye, true, casters);
        if (ultra) ultra.drawTrees(eye, 0, 0, { near: 26 }); else STR.drawTrees(eye, 0, 0, 0.75, false);
      } else {
        ENG.draw(terrainMesh, M4.id(), 1);
        ENG.draw(models.buildingsMesh, M4.id(), 0);
        for (let i = 0; i < treeBatches.length; i++) ENG.drawInstanced(treeBatches[i], eye, 0, 0, 290, 0.75, false);
      }
      ENG.draw(models.staticLandmarksMesh, M4.id(), 0);
      if (lakeRockMesh) ENG.draw(lakeRockMesh, M4.id(), 0);
      if (stoneWallMesh) ENG.draw(stoneWallMesh, M4.id(), 0);
      if (terraceMesh) ENG.draw(terraceMesh, M4.id(), 0);
      if (fenceMesh) ENG.draw(fenceMesh, M4.id(), 0);
      if (BAYX) BAYX.draw(casters, true);
      if (island && island.landmarksMesh) ENG.draw(island.landmarksMesh, M4.id(), 0);
      if (FERRYRUN) FERRYRUN.draw();
      if (TANNX) TANNX.draw(casters, true, models.kanelbulle);
      if (FARMX) FARMX.draw(casters, true);
      if (BOATX) BOATX.draw(casters, true);
      if (RYDSX) RYDSX.draw(casters, true);
      drawMoored(casters);
      if (BARNX) BARNX.draw(casters, true);
      if (NIGHTX) NIGHTX.draw(casters, true);
      if (FAMX) FAMX.draw(casters, true);
      if (SVX) SVX.draw(casters, true);
      FILM.draw(true);
      drawElk();
      drawOtherElks(casters);
      WOLVES.draw(ENG, T);
      POLICE.draw(ENG, T);
    };
    // Ultra's second shadow map, for what is further away: the ground, houses and trees
    const drawFarCasters = () => {
      STR.drawTerrain(casters, false);
      STR.drawStatic(casters, false);
      ultra.drawTrees(eye, 0, 0, { near: 0 });
      ENG.draw(models.staticLandmarksMesh, M4.id(), 0);
    };
    // Sun shadow pass (Realistic graphics): everything solid near the elk casts a real shadow
    shadowTick = (shadowTick + 1) % (gfxMobile ? 2 : 1); // phones refresh the shadow map every other frame
    if (!ultra && ENG.shadowsEnabled() && shadowTick === 0 && ENG.beginShadow(casters, film?.sun)) { drawCasters(); ENG.endShadow(); }

    const insideHouse = !fixedView && camera.hides(eye);   // then the house is cut away
    const look = {
      elkPos: film ? [elk.x, elk.y + 2.35, elk.z] : tgt,
      fov: film?.fov, sunDir: film?.sun, fogColor: film?.sun && film.haze,
      spotPos: film?.lamp || lastPolState.spotPos,
      spotDir: film?.lamp ? [0, -1, 0] : lastPolState.spotDir,
      spotOn: film ? film.lampOn : lastPolState.spotOn ? 1 : 0,
      fogNear: Wd.stream ? 170 : 140,
      fogFar: Wd.stream ? 1500 : 420,
    };
    const FOG0 = Wd.stream ? 170 : 140, FOG1 = Wd.stream ? 1500 : 420;

    const yaw = film ? Math.atan2(eye[0] - tgt[0], eye[2] - tgt[2]) : camera.yaw;
    const fwdX = -Math.sin(yaw), fwdZ = -Math.cos(yaw);

    // Everything but the water. mirror: only what shows in the lake's mirror image (Ultra), so no small plants
    const drawSolid = mirror => {
      // 1. Sky dome (disable cull & depth write, then IMMEDIATELY restore both!)
      const drawSky = () => {
        ENG.setBlend(false, false, false);
        ENG.setCull(false);
        if (film && FILM.sky) { ENG.setPhotoSky(FILM.sky, film.skyTurn); ENG.draw(skyMesh, M4.T(eye[0], 0, eye[2]), 12); }
        else ENG.draw(skyMesh, M4.T(eye[0], 0, eye[2]), 3);
        ENG.setCull(true);
        ENG.setBlend(false, false, true);
      };
      // Ultra has a costly sky and costly ground, and draws them only where no tree hides them
      if (ultra) ultra.drawTrees(eye, fwdX, fwdZ, mirror ? { near: 0 } : { fade: !film });
      else drawSky();

      // 2. Low-detail surrounding Lake Bolmen mainland shores & neighboring islands (soft atmospheric blue haze)
      if (farMesh) {
        if (!Wd.stream) ENG.setFog(300, 2300);
        ENG.setHole(Wd.far.hole || 0);
        ENG.draw(farMesh, M4.id(), 0);
        ENG.setHole(0);
        ENG.setFog(FOG0, FOG1);
      } else if (island && island.mainlandMesh) {
        ENG.setFog(440, 2650);
        ENG.draw(island.mainlandMesh, M4.id(), 0);
        ENG.setFog(140, 420);
      } else if (models.horizonMesh) {
        ENG.setFog(260, 1300);
        ENG.draw(models.horizonMesh, M4.T(ox + WM * 0.5, 0, oz + HM * 0.5), 0);
        ENG.setFog(140, 420);
      }

      // 3. High-quality procedural biome-splatted Bolmsö terrain, roads, buildings, landmarks & bridge/ferry/church
      if (STR) {
        STR.drawTerrain(eye, false);
        STR.drawStatic(eye, false, null, insideHouse && eye);
      } else {
        ENG.draw(terrainMesh, M4.id(), 1);
        ENG.draw(models.roadsMesh, M4.id(), 0);
        ENG.draw(models.buildingsMesh, M4.id(), 0);
      }
      ENG.setSeeThrough(insideHouse && eye);
      ENG.draw(models.staticLandmarksMesh, M4.id(), 0);
      ENG.setSeeThrough(false);
      if (lakeRockMesh) ENG.draw(lakeRockMesh, M4.id(), 0);
      if (stoneWallMesh) ENG.draw(stoneWallMesh, M4.id(), 0);
      if (terraceMesh) ENG.draw(terraceMesh, M4.id(), 0);
      if (fenceMesh) ENG.draw(fenceMesh, M4.id(), 0);
      if (BAYX) BAYX.draw(eye, false);
      if (FARMX) FARMX.draw(eye, false);
      if (BOATX) BOATX.draw(eye, false);
      if (RYDSX) RYDSX.draw(eye, false);
      drawMoored(eye);
      if (BARNX) BARNX.draw(eye, false, insideHouse && eye);
      ENG.setSeeThrough(insideHouse && eye);
      if (NIGHTX) NIGHTX.draw(eye, false);
      ENG.setSeeThrough(false);
      if (FAMX) FAMX.draw(eye, false);
      if (SVX) SVX.draw(eye, false);
      if (island && island.landmarksMesh) {
        if (!Wd.stream) ENG.setFog(180, 620);
        ENG.setSeeThrough(insideHouse && eye);
        ENG.draw(island.landmarksMesh, M4.id(), 0);
        ENG.setSeeThrough(false);
        ENG.setFog(FOG0, FOG1);
      }
      if (FERRYRUN) FERRYRUN.draw();
      ENG.setSeeThrough(insideHouse && eye);
      if (TANNX) TANNX.draw(eye, false, models.kanelbulle);
      ENG.setSeeThrough(false);

      // 4. Natural border props: closed-road barriers, dry-stone walls, bobbing lake buoys
      FILM.draw(false);
      if (models.border) {
        if (models.border.barrier) {
          for (let i = 0; i < BARRIERS.length; i++) {
            const br = BARRIERS[i];
            if (Math.hypot(br.x - eye[0], br.z - eye[2]) > 220) continue;
            const sc = (br.w || 6) / 5.5;
            ENG.draw(models.border.barrier, M4.ch(M4.T(br.x, hAt(br.x, br.z), br.z), M4.RY(br.r), M4.S(sc, 1, 1)));
          }
        }
        if (models.border.stoneWall) {
          for (let i = 0; i < BORDER_WALLS.length; i++) {
            const bw = BORDER_WALLS[i];
            if (Math.hypot(bw[0] - eye[0], bw[1] - eye[2]) > 180) continue;
            ENG.draw(models.border.stoneWall, M4.ch(M4.T(bw[0], hAt(bw[0], bw[1]) - 0.1, bw[1]), M4.RY(bw[2]), M4.S(2.3, 1.05, 1.0)));
          }
        }
        if (models.border.buoy) {
          for (let i = 0; i < BUOYS.length; i++) {
            const bu = BUOYS[i];
            if (Math.hypot(bu[0] - eye[0], bu[1] - eye[2]) > 240) continue;
            const bobY = Math.sin(T * 2.1 + i * 1.3) * 0.12;
            const tilt = Math.cos(T * 1.7 + i) * 0.08;
            ENG.draw(models.border.buoy, M4.ch(M4.T(bu[0], bobY, bu[1]), M4.RZ(tilt)));
          }
        }
      }

      // 5. Instanced Trees (they never vanish, but are see-through right in front of the elk)
      if (STR && !ultra) STR.drawTrees(eye, fwdX, fwdZ, 0.75, !film);
      for (let i = 0; i < treeBatches.length; i++) {
        ENG.drawInstanced(treeBatches[i], eye, fwdX, fwdZ, 290, 0.75, !film);
      }

      // 6. Instanced Classified Foliage (grass, wildflowers, ferns, bilberry bushes, boulders, reeds)
      ENG.setCull(false); // double-sided thin grass/fern/reed blades
      if (STR && !mirror) STR.drawFoliage(eye, fwdX, fwdZ, ultra ? 'grass fern' : '');
      for (let i = 0; i < folBatches.length; i++) {
        const fb = folBatches[i];
        if (fb.batch) ENG.drawInstanced(fb.batch, eye, fwdX, fwdZ, fb.dist, fb.sway, false);
      }
      ENG.setCull(true);
      if (ultra && !mirror) ultra.drawCover(eye, fwdX, fwdZ);

      // 7. Elk, Apples, Home Pin, Wolves & Police/Props/Villagers
      drawElk();
      drawOtherElks(tgt);

      for (let i = 0; i < APPLES.length; i++) {
        const a = APPLES[i];
        if (a.got) continue;
        if (Math.hypot(a.x - eye[0], a.z - eye[2]) > 210) continue;
        const y = hAt(a.x, a.z);
        ENG.draw(models.apple.bush, M4.T(a.x, y, a.z));
        const appleTint = a.yard ? [1.12, 0.92, 0.72] : [1, 1, 1];
        ENG.draw(models.apple.apple, M4.ch(M4.T(a.x, y + 1.55 + Math.sin(T * 2.2 + a.x) * 0.2, a.z), M4.RY(T * 1.6)), 0, 1, appleTint);
      }

      // Viking Stone Sanctuaries (Skeppssättning)
      for (let i = 0; i < SANCTUARIES.length; i++) {
        const sc = SANCTUARIES[i];
        if (Math.hypot(sc.x - eye[0], sc.z - eye[2]) > 240) continue;
        ENG.draw(sanctuaryMeshes[i], M4.ch(M4.T(sc.x, hAt(sc.x, sc.z) - 0.1, sc.z), M4.RY(sc.r)));
      }

      // Dynamic loot drops (bonus apples & Fika Kanelbullar!)
      for (let i = 0; i < lootDrops.length; i++) {
        const d = lootDrops[i];
        const bobY = d.y + 0.35 + Math.sin(T * 3.5 + i) * 0.14;
        const M = M4.ch(M4.T(d.x, bobY, d.z), M4.RY(T * 2.4 + i));
        if (d.kind === 'fika' && models.kanelbulle) {
          ENG.draw(models.kanelbulle, M4.mul(M, M4.S(1.35, 1.35, 1.35)));
        } else {
          ENG.draw(models.apple.apple, M4.mul(M, M4.S(1.15, 1.15, 1.15)), 0, 1, [1.15, 1.0, 0.78]);
        }
      }

      // Floating home Bollstad pin
      const py = hAt(0, 0) + 17 + Math.sin(T * 1.5) * 0.6;
      if (!film) ENG.draw(models.pin, M4.ch(M4.T(-1, py, -1), M4.RY(T)));

      if (ultra) drawSky();   // before the see-through things, such as the helicopter's searchlight
      WOLVES.draw(ENG, T);
      POLICE.draw(ENG, T);

      // 8. Particles
      ENG.particles.draw();
    };

    const drawWater = () => {
      ENG.flushGlow(0);   // lights under the lake first, so the water covers them
      // 9. Transparent pass: altitude-scaled elk blob shadow + Lake Bolmen water
      ENG.setBlend(true, false, false);
      if (!elk.swim) {
        const alt = Math.max(0, elk.y - elk.gy);
        const sc = Math.max(0.45, 1 - alt * 0.22);
        const alpha = Math.max(0.12, 0.45 - alt * 0.14);
        ENG.draw(models.blob, M4.ch(M4.T(elk.x, elk.gy + 0.08, elk.z), M4.RY(elk.h), M4.S(1.1 * sc, 1, 2.0 * sc)), 4, alpha);
      }
      if (film && FILM.sky) ENG.setPhotoSky(FILM.sky, film.skyTurn);
      ENG.draw(waterMesh, Wd.stream ? M4.T(Math.round(eye[0] / 100) * 100, 0, Math.round(eye[2] / 100) * 100) : M4.id(), 2);
      if (pondMesh) ENG.draw(pondMesh, M4.id(), 2);
      if (RYDSX) RYDSX.drawWake();
      ENG.setBlend(false, false, true);
      if (ENG.xmas) drawSnow(eye);
      ENG.flushGlow();
    };

    if (ultra) {
      // the film's camera flies fast and looks far: trees and grass are built just ahead of it
      const plants = film && [0, 1, 2].map(k => eye[k] + (tgt[k] - eye[k]) * Math.min(1, 12 / (Math.hypot(tgt[0] - eye[0], tgt[2] - eye[2]) || 1)));
      ultra.frame({ w, h, eye, tgt, T, casters, plants: plants || casters, sun: film?.sun, mist: film ? 0.35 : 1, fwdX, fwdZ, opts: look }, { shadows: far => far ? drawFarCasters() : drawCasters(), solid: drawSolid, water: drawWater });
      if (film ? !film.waiting : !session.paused) ultra.pace(rawDt);
      if (ultra.gaveUp && film) filmTooMuch = true;
      if (ultra.gaveUp && gfxPref !== 'ultra') ultra.set(false);   // the rest of the film is Realistic
      else if (ultra.gaveUp) { applyGfx('high'); say('Ultra är för tungt för den här datorn. Grafiken är nu Realistisk.', 6000); }
    } else {
      ENG.beginFrame(w, h, eye, tgt, T, look);
      drawSolid(false);
      drawWater();
    }
    NET.placeTags(ENG.getVP(), eye, cv.clientWidth, cv.clientHeight, !session.started);

    if (!film) drawMap(T, camera.yaw, mmBig, mmZoom, mmCenter);
  }

  // ---------- Load Biome Splat Texture & Stylized Minimap ----------
  let loadedCount = 0;
  function onAssetReady() {
    loadedCount++;
    if (loadedCount >= 2) {
      const goBtn = document.getElementById('go');
      document.getElementById('film-btn').disabled = false;
      goBtn.disabled = false;
      describeControls();
    }
  }

  const bmImg = new Image();
  bmImg.onload = () => { ENG.setBiomeTexture(bmImg); if (STR) STR.decodeBiome(bmImg); onAssetReady(); };
  bmImg.src = BIOME_IMG;

  mapImg.onload = onAssetReady;
  mapImg.src = MAP_IMG;

  // Debug hooks
  window.__elk = elk; window.__hAt = hAt; window.__bld = BLD;
  window.__apples = APPLES;
  window.__police = POLICE;
  window.__wolves = WOLVES;
  window.__start = () => {
    session.start();
    startMultiplayer(false);
    introOv.classList.remove('on');
  };
  window.__cam = camera.set;

  if (TEST.on) {
    let clock = 0;
    // The minigames move and draw in one go. In a step without a picture their WebGL calls do nothing: software WebGL
    // needs seconds for every frame of the race on a slow machine.
    const gl = cv.getContext('webgl2');
    function hide(on) {
      for (const k of ['clear', 'drawArrays', 'drawArraysInstanced']) if (on) gl[k] = () => {}; else delete gl[k];
    }
    window.__test = {
      // Run n frames of dt seconds each; only the last one is drawn, and only if draw is true
      step(n = 1, dt = 1 / 60, draw = false) {
        if (!TEST.manual) { TEST.manual = true; clock = t0; }
        TEST.inStep = true;
        try {
          for (let i = 0; i < n; i++) {
            TEST.noDraw = !(draw && i === n - 1);
            hide(TEST.noDraw);
            clock += dt * 1000;
            frame(clock);
          }
        } finally { TEST.inStep = false; TEST.noDraw = false; hide(false); }
      },
      // Start a new run the way "Spela igen" does, without reloading the page
      restart() { resetGame(false); TEST.why.length = 0; },
      // Give the clock back to the browser
      resume() { TEST.manual = false; t0 = performance.now(); requestAnimationFrame(frame); },
      teleport(x, z, h) {
        elk.x = x; elk.z = z; elk.y = elk.gy = hAt(x, z); elk.vy = 0; elk.sp = 0;
        if (h !== undefined) { elk.h = h; camera.face(h); }
      },
      // Point the camera so that W runs the elk towards heading h
      face(h) { camera.face(h); },
      eye: () => camera.compute(0).eye,   // where the camera is
      state() {
        const p = POLICE.getStats();
        const activity = activities.current()?.id;
        return {
          started: session.started, ended: session.ended, paused: session.paused, got, goal: APPLE_GOAL, runT,
          elk: { x: elk.x, z: elk.z, y: elk.y, h: elk.h, sp: elk.sp, hp: elk.hp, stam: elk.stam, swim: !!elk.swim },
          police: { stars: lastPolState.stars || 0, heat: lastPolState.heat || 0, chaos: p.chaos, smashed: p.smashed, spooked: p.villagersSpooked, busted: p.busted },
          why: TEST.why.slice(-20),   // reasons the police heat or chaos score went up, newest last
          asking: !!CHOICES.asking,
          casino: CASINOX.state(),
          minigame: activity === 'birds' ? 'birdroom' : activity ?? null,
        };
      },
      guide: () => ({ open: GUIDE.isOpen(), waypoint: GUIDE.getWaypoint(), prox: GUIDE.getProx(), tips: GUIDE.getTips(),
        done: [...done], count: GUIDE.items.length, mapTip: GUIDE.getMapTip() }),
      family: () => FAMX.people.map(({ name, x, z }) => ({ name, x, z })),
      saveState: SAVE.getState,
      film: FILM,
      ultra: ULTRAX,
      mp: () => ({ online: NET.online, count: NET.count, worldTime: NET.worldTime(),
        others: [...NET.others].map(([id, o]) => ({ id, name: o.name, act: o.act, st: o.st })) }),
      worldClock(seconds) { TEST.worldSeconds = seconds; },
      ferry: () => FERRYRUN && ({ ...FERRYRUN.st }),
      boat: () => BOATX && ({ ...BOATX.getSyncState(), aboard: BOATX.aboard, passenger: BOATX.state.passenger }),
      ryds: () => RYDSX && (({ x, z, h, v, aboard, engine, pulls, land, tied, remote }) => ({ x, z, h, v, aboard, engine, pulls, land, tied, remote }))(RYDSX.state),
      barn: () => BARNX?.getSyncState(),
      // Urban gets on his bike at once (bike: true), or: where his hands, seat and feet were when he was last drawn on it
      urbanBike(bike) {
        const ur = BARNX && BARNX.urban;
        if (!ur) return null;
        if (bike) { ur.state = 'bike'; ur.drawn = null; ur.dir = ur.home === 0 ? 1 : -1; ur.d = ur.home === 0 ? 0 : 1; ur.wait = 0; return { x: ur.x, z: ur.z, h: ur.h }; }
        if (!ur.drawn) return { state: ur.state, x: ur.x, z: ur.z, h: ur.h };
        // in the bike's own space: x to the right, y up from the ground, z forward
        const { Bm, M } = ur.drawn, toBike = W => {
          const dx = W[12] - Bm[12], dy = W[13] - Bm[13], dz = W[14] - Bm[14];
          return [dx * Bm[0] + dy * Bm[1] + dz * Bm[2], dx * Bm[4] + dy * Bm[5] + dz * Bm[6], dx * Bm[8] + dy * Bm[9] + dz * Bm[10]];
        };
        const hands = ['l', 'r'].map(s => toBike(HUMAN.handMat(BARNX.urbanPerson, M, s)));
        return { state: ur.state, x: ur.x, z: ur.z, h: ur.h, origin: toBike(M), hands, frame: BARNX.bikeFrame };
      },
      heat: POLICE.addHeat,
      propsState: POLICE.propsState,
      villagers: () => POLICE.getMinimapEntities().villagers,
      // The family: where each one is and what they are doing (mode 'bike' or 'mtb' while act is 'move' means riding)
      family: () => (FAMX ? FAMX.people : []).map(a => ({ name: a.name, x: a.x, z: a.z, h: a.h, s: a.s, mode: a.mode, act: a.act, gy: a.drawnY })),
      apples: () => APPLES.map(a => ({ x: a.x, z: a.z, got: !!a.got })),
      props: t => (Wd.props || []).filter(p => !t || p.t === t).map(p => ({ t: p.t, x: p.x, z: p.z })),
      coronet: () => ({ x: COR_AT.x, z: COR_AT.z }),
      // Building colliders within r m of a point: centre, half-sizes and axes (u along c,s; v along -s,c)
      buildings: (x, z, r = 200) => BLD.filter(b => Math.hypot(b.x - x, b.z - z) < r)
        .map(b => ({ x: b.x, z: b.z, hw: b.hw, hd: b.hd, c: b.c, s: b.s })),
      // Where the wolf packs live (each wolf patrols around its home)
      wolves: () => (Wd.wolves || []).map(w => ({ x: w.homeX, z: w.homeZ, r: w.patrolR })),
      ground: (x, z) => hAt(x, z),
      // Åsa and Oskar's house: its centre, half-sizes and axes (u along c,s; v along -s,c), and the front door
      casinoDoor: () => ({ ...BARNX.casinoDoor }),
      casinoNight: () => ({ open: NIGHTX.open, walking: NIGHTX.walking, inside: NIGHTX.inside }),
      skipboHouse: () => H10 && ({ x: H10.x, z: H10.z, hw: H10.hw, hd: H10.hd, c: H10.c, s: H10.s, door: { ...H10_DOOR } }),
    };
  }

  requestAnimationFrame(frame);
})();
