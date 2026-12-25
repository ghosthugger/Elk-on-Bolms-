// The Ryds 460 that lies moored in front of the start house: a white plastic open boat, 4.55 x 1.75 m, with a
// 15 hp Mercury outboard steered by its tiller. It is too shallow to run the motor by the shore, so the elk first
// rows about 50 metres out, pulls the starting rope until the motor catches, and then does 20 knots.
const RYDS = (() => {
  const KNOT = 0.5144, TOP = 20 * KNOT, ROW = 2.3, BACK = 2.2;   // m/s
  const DEEP = 50, SHOAL = 25;     // metres from land: where the motor can be started, and where it has to stop again
  const COLD = 3;                  // pulls of the rope the first time; a warm motor starts on the first
  const PULL = 0.95, YANK = 0.4;   // seconds a pull takes, and when in it the rope is yanked
  const SEAT = -0.45;              // where the elk stands, from the middle of the boat towards the bow
  const LEFT_OUT = 3600;           // seconds left out before Gösta has taken her home

  // ---------- model (local: +z bow, +x port, y = 0 at the waterline) ----------
  const LEN = 4.55, STERN = -2.27, BOW = STERN + LEN, FLOOR = 0.15, PIVOT = [0, 0.46, STERN - 0.05];
  //         z     half beam  rail  chine: share of the beam, height  keel
  const SECTIONS = [
    [-2.27, 0.72, 0.50, 0.84, -0.05, -0.15],
    [-1.60, 0.81, 0.49, 0.83, -0.05, -0.17],
    [-0.80, 0.865, 0.49, 0.81, -0.05, -0.18],
    [0.00, 0.865, 0.51, 0.77, -0.03, -0.18],
    [0.75, 0.80, 0.56, 0.70, 0.02, -0.16],
    [1.35, 0.65, 0.62, 0.59, 0.10, -0.09],
    [1.80, 0.44, 0.68, 0.48, 0.21, 0.05],
    [2.10, 0.23, 0.72, 0.40, 0.34, 0.24],
    [2.28, 0.05, 0.75, 0.35, 0.50, 0.46],
  ];
  const WHITE = [0.95, 0.95, 0.93], INSIDE = [0.84, 0.85, 0.83], DECK = [0.76, 0.78, 0.77], RUBBER = [0.10, 0.11, 0.12];
  const BLACK = [0.045, 0.045, 0.05], METAL = [0.42, 0.43, 0.45], WOOD = [0.74, 0.57, 0.36], RED = [0.72, 0.08, 0.07];

  // The hull's measures at z, on a smooth curve through the sections
  function section(z) {
    let i = 0;
    while (i < SECTIONS.length - 2 && SECTIONS[i + 1][0] < z) i++;
    const at = k => SECTIONS[Math.max(0, Math.min(SECTIONS.length - 1, k))];
    const [p, a, b, q] = [at(i - 1), at(i), at(i + 1), at(i + 2)], L = b[0] - a[0], t = (z - a[0]) / L;
    const mix = k => {
      const ma = i ? (b[k] - p[k]) / (b[0] - p[0]) * L : b[k] - a[k], mb = q === b ? b[k] - a[k] : (q[k] - a[k]) / (q[0] - a[0]) * L;
      return a[k] + ma * t + (3 * (b[k] - a[k]) - 2 * ma - mb) * t * t + (2 * (a[k] - b[k]) + ma + mb) * t * t * t;
    };
    const w = mix(1), rail = mix(2), chine = w * mix(3), yc = mix(4);
    // a point on the topsides, f = 0 at the chine and 1 at the rail
    const side = f => [chine + (w - chine) * Math.pow(f, 0.75), yc + (rail - yc) * f];
    return { z, w, rail, chine, yc, keel: mix(5), side };
  }

  function face(g, a, b, c, d, col, ref) {
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    if (n[0] * ref[0] + n[1] * ref[1] + n[2] * ref[2] >= 0) g.quad(a, b, c, d, col); else g.quad(a, d, c, b, col);
  }

  function hullGeo() {
    const g = new Geo(), N = 30, S = [];
    for (let i = 0; i <= N; i++) S.push(section(STERN + LEN * i / N));
    // Half a section from the keel up over the rail and down to the floor: the topsides have two moulded laps
    const outline = s => {
      const P = [[0, s.keel], [s.chine, s.yc]];
      for (const f of [0.36, 0.68]) { const [x, y] = s.side(f); P.push([x, y], [x + Math.min(0.022, s.w * 0.2), y + 0.012]); }
      P.push([s.w, s.rail]);
      const inner = Math.max(0.01, s.w - 0.075), y0 = Math.max(FLOOR, s.keel + 0.04), wall = s.side(Math.max(0, (y0 - s.yc) / (s.rail - s.yc)))[0];
      P.push([inner, s.rail + 0.012], [Math.min(inner, Math.max(0.005, wall - 0.05)), y0], [0, y0]);
      return P.map(([x, y]) => [x, y, s.z]);
    };
    const COL = [WHITE, WHITE, WHITE, WHITE, WHITE, WHITE, WHITE, INSIDE, DECK];
    const REF = [[0.3, -1, 0], [1, 0, 0], [0.3, -1, 0], [1, 0, 0], [0.3, -1, 0], [1, 0, 0], [0, 1, 0], [-1, 0.3, 0], [0, 1, 0]];
    const flip = p => [-p[0], p[1], p[2]];
    for (let i = 0; i < N; i++) {
      const A = outline(S[i]), B = outline(S[i + 1]);
      for (let k = 0; k < A.length - 1; k++) {
        const r = REF[k];
        face(g, A[k], B[k], B[k + 1], A[k + 1], COL[k], r);
        face(g, flip(A[k]), flip(B[k]), flip(B[k + 1]), flip(A[k + 1]), COL[k], flip(r));
      }
      // the black rubber strake round the rail
      for (const s of [1, -1]) {
        const a = [s * S[i].w, S[i].rail - 0.03, S[i].z], b = [s * S[i + 1].w, S[i + 1].rail - 0.03, S[i + 1].z];
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], flat = Math.hypot(dx, dz);
        g.box(M4.ch(M4.T((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), M4.RY(Math.atan2(dx, dz)), M4.RX(-Math.atan2(dy, flat))), 0.045, 0.05, Math.hypot(flat, dy) + 0.015, RUBBER);
      }
    }
    // the transom, with a plate for the motor
    const t = outline(S[0]), T = t.slice(0, 7);
    for (let k = 0; k < T.length - 1; k++) for (const m of [p => p, flip]) {
      const mid = [0, T[6][1], STERN];
      face(g, mid, m(T[k]), m(T[k + 1]), mid, WHITE, [0, 0, -1]);
    }
    const w0 = S[0].w;
    g.box(M4.T(0, S[0].rail - 0.16, STERN + 0.05), w0 * 1.84, 0.35, 0.05, INSIDE);
    g.box(M4.T(0, S[0].rail - 0.005, STERN + 0.035), w0 * 1.94, 0.03, 0.11, WHITE);
    g.box(M4.T(0, S[0].rail - 0.14, STERN - 0.012), 0.42, 0.3, 0.025, DECK);
    // moulded benches: the stern bench, the rowing bench and one in the bow, each a box down to the floor
    for (const [z0, z1, y] of [[-2.2, -1.72, 0.37], [-0.30, 0.02, 0.36], [0.98, 1.26, 0.40]]) {
      const w = Math.min(section(z0).w, section(z1).w) - 0.09, m = (z0 + z1) / 2, d = z1 - z0;
      g.box(M4.T(0, y, m), w * 2, 0.045, d, WHITE);
      g.box(M4.T(0, (y + FLOOR) / 2, m), w * 1.86, y - FLOOR, d - 0.07, INSIDE);
    }
    // the little foredeck, with a cleat
    for (let i = 0; i < 6; i++) {
      const a = section(1.72 + i * 0.09), b = section(1.72 + (i + 1) * 0.09), p = s => [Math.max(0.01, s.w - 0.05), s.rail + 0.016, s.z];
      face(g, p(a), p(b), flip(p(b)), flip(p(a)), WHITE, [0, 1, 0]);
    }
    const fore = section(1.72);
    g.box(M4.T(0, fore.rail - 0.06, 1.725), fore.w * 1.8, 0.14, 0.025, WHITE);
    g.box(M4.T(0, section(1.95).rail + 0.05, 1.95), 0.035, 0.03, 0.16, METAL);
    // rowlocks, and the red petrol tank with its hose
    for (const s of [1, -1]) g.box(M4.T(s * (section(0.42).w - 0.03), section(0.42).rail + 0.06, 0.42), 0.035, 0.12, 0.05, METAL);
    g.box(M4.T(0.42, FLOOR + 0.12, -1.45), 0.26, 0.24, 0.36, RED);
    g.cyl(M4.T(0.42, FLOOR + 0.24, -1.45), 0.035, 0.035, 0.03, 8, BLACK);
    return g;
  }

  // The motor hangs from its pivot on the transom. Rings of a rounded box make the cowl.
  function motorGeo() {
    const g = new Geo(), RING = 20;
    //           height  half width, half length, middle
    const cowl = [[0.13, 0.115, 0.20, -0.17], [0.17, 0.150, 0.255, -0.18], [0.30, 0.160, 0.270, -0.185], [0.42, 0.155, 0.255, -0.19], [0.50, 0.130, 0.215, -0.20], [0.54, 0.075, 0.13, -0.21]];
    const at = ([y, hw, hl, m], i) => {
      const a = i / RING * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = v => Math.sign(v) * Math.pow(Math.abs(v), 0.55);
      return [q(c) * hw, y, m + q(s) * hl];
    };
    for (let k = 0; k < cowl.length - 1; k++) for (let i = 0; i < RING; i++) {
      const a = at(cowl[k], i), b = at(cowl[k], i + 1);
      face(g, a, b, at(cowl[k + 1], i + 1), at(cowl[k + 1], i), k ? BLACK : METAL, [a[0] + b[0], 0.05, a[2] + b[2] - 2 * cowl[k][3]]);
    }
    const top = cowl[cowl.length - 1];
    for (let i = 0; i < RING; i++) g.triDouble([0, top[0] + 0.008, top[3]], at(top, i), at(top, i + 1), BLACK);
    g.box(M4.T(0, -0.03, 0.02), 0.24, 0.26, 0.07, BLACK);                        // clamp
    for (const s of [1, -1]) g.box(M4.T(s * 0.08, -0.10, 0.10), 0.03, 0.03, 0.12, METAL);
    g.box(M4.T(0, -0.12, -0.17), 0.13, 0.52, 0.20, BLACK);                       // leg
    g.box(M4.T(0, -0.52, -0.18), 0.075, 0.36, 0.17, BLACK);
    g.box(M4.T(0, -0.55, -0.25), 0.19, 0.018, 0.34, BLACK);                      // plate above the propeller
    g.sph(M4.ch(M4.T(0, -0.72, -0.21), M4.S(0.055, 0.055, 0.21)), 1, 10, 6, BLACK);
    g.box(M4.T(0, -0.83, -0.20), 0.014, 0.18, 0.13, BLACK);                      // skeg
    return g;
  }
  function tillerGeo() {
    const g = new Geo();
    g.box(M4.T(0, 0, 0.19), 0.05, 0.055, 0.38, BLACK);
    g.cyl(M4.ch(M4.T(0, 0, 0.37), M4.RX(Math.PI / 2)), 0.024, 0.021, 0.19, 8, [0.16, 0.16, 0.17]);
    return g;
  }
  function propGeo() {
    const g = new Geo();
    for (let i = 0; i < 3; i++) g.box(M4.ch(M4.RZ(i * 2.094), M4.T(0, 0.075, 0), M4.RY(0.6)), 0.075, 0.11, 0.012, METAL);
    g.cyl(M4.ch(M4.T(0, 0, 0.03), M4.RX(-Math.PI / 2)), 0.032, 0.02, 0.09, 8, BLACK);
    return g;
  }
  function oarGeo() {   // along +x from the rowlock, handle inside
    const g = new Geo();
    g.box(M4.T(0.40, 0, 0), 2.3, 0.045, 0.045, WOOD);
    g.box(M4.T(1.45, 0, 0), 0.52, 0.02, 0.15, WOOD);
    return g;
  }
  // The names: MERCURY 15 on the cowl and RYDS 460 on the hull, two rows in one picture
  function decalTex(ENG) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = '#0c0c0e'; x.fillRect(0, 0, 512, 128);
    x.fillStyle = '#f2f2ef'; x.fillRect(0, 128, 512, 128);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#f4f4f4'; x.font = 'italic 800 74px Arial, sans-serif'; x.fillText('MERCURY', 205, 66, 370);
    x.fillStyle = '#d3262b'; x.fillText('15', 450, 66, 90);
    x.fillStyle = '#1c3d6e'; x.font = 'italic 800 92px Arial, sans-serif'; x.fillText('RYDS 460', 256, 196, 480);
    return ENG.modelTex(c);
  }
  const label = (g, a, b, c, d, v) => g.quad(a, b, c, d, [1, 1, 1], [[0, v + 0.5], [1, v + 0.5], [1, v], [0, v]]);
  function motorLabelGeo() {
    const g = new Geo();
    for (const s of [1, -1]) {
      const x = s * 0.163, z = k => -0.185 - s * 0.2 * k;   // read from the stern on starboard, from the front on port
      label(g, [x, 0.27, z(-1)], [x, 0.27, z(1)], [x, 0.37, z(1)], [x, 0.37, z(-1)], 0);
    }
    return g;
  }
  function hullLabelGeo() {
    const g = new Geo();
    for (const s of [1, -1]) {
      const p = (z, f) => { const q = section(z), [x, y] = q.side(f); return [s * (x + 0.028), y, z]; };
      const a = s > 0 ? 1.0 : 0.4, b = s > 0 ? 0.4 : 1.0;
      label(g, p(a, 0.40), p(b, 0.40), p(b, 0.655), p(a, 0.655), 0.5);
    }
    return g;
  }

  // ---------- sound: a two-cylinder four-stroke ----------
  // Every call also books its own silence a moment later, so the motor falls silent by itself whenever the game
  // stops calling: in the pause menu, in a minigame or in the background.
  function createSound() {
    let n = null;
    function make({ ctx, out, noise }) {
      const vol = ctx.createGain(), lp = ctx.createBiquadFilter(), fire = ctx.createOscillator(), half = ctx.createOscillator();
      const hiss = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), gate = ctx.createGain(), depth = ctx.createGain(), low = ctx.createGain();
      vol.gain.value = 0; lp.type = 'lowpass'; lp.Q.value = 1.2; bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 0.8;
      fire.type = 'sawtooth'; half.type = 'square'; low.gain.value = 0.35;
      hiss.buffer = noise; hiss.loop = true; gate.gain.value = 0.35; depth.gain.value = 0.35;
      fire.connect(lp); half.connect(low).connect(lp); lp.connect(vol);
      fire.connect(depth).connect(gate.gain); hiss.connect(bp).connect(gate).connect(vol);
      vol.connect(out);
      fire.start(); half.start(); hiss.start();
      return { ctx, vol, lp, fire, half, bp };
    }
    function run(rpm, load) {
      const bus = AUDIO.bus();
      if (!bus) return;
      n ??= make(bus);
      const now = n.ctx.currentTime, f = rpm / 60;   // one bang per turn
      n.fire.frequency.setTargetAtTime(f, now, 0.06);
      n.half.frequency.setTargetAtTime(f / 2, now, 0.06);
      n.lp.frequency.setTargetAtTime(160 + rpm * 0.12 + load * 260, now, 0.08);
      n.bp.frequency.setTargetAtTime(380 + rpm * 0.12, now, 0.1);
      n.vol.gain.cancelScheduledValues(now);
      n.vol.gain.setTargetAtTime(0.07 + 0.09 * rpm / 5500 + 0.03 * load, now, 0.08);
      n.vol.gain.setTargetAtTime(0, now + 0.5, 0.12);
    }
    // the rope: a ratcheting whirr, and a cough when the motor doesn't catch
    function pull() {
      const bus = AUDIO.bus();
      if (!bus) return;
      const { ctx, out, noise } = bus, now = ctx.currentTime;
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), chop = ctx.createOscillator(), cg = ctx.createGain();
      s.buffer = noise; f.type = 'bandpass'; f.Q.value = 1.6;
      f.frequency.setValueAtTime(500, now); f.frequency.exponentialRampToValueAtTime(1500, now + 0.28);
      g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.28, now + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
      chop.type = 'square'; chop.frequency.setValueAtTime(22, now); chop.frequency.linearRampToValueAtTime(48, now + 0.3); cg.gain.value = 0.5;
      const gate = ctx.createGain(); gate.gain.value = 0.5;
      chop.connect(cg).connect(gate.gain);
      s.connect(f).connect(gate).connect(g).connect(out);
      s.start(now); chop.start(now); s.stop(now + 0.55); chop.stop(now + 0.55);
    }
    return { run, pull };
  }

  // ---------- the boat ----------
  // at: where she lies ({ x, z, deg }). blocked(x, z): where she can't go. hAt: the height of the ground, above 0 on land.
  function create(ENG, { at, blocked, hAt, say, how, bump, clock }) {
    const hullM = ENG.mesh(hullGeo()), motorM = ENG.mesh(motorGeo()), tillerM = ENG.mesh(tillerGeo()), propM = ENG.mesh(propGeo()), oarM = ENG.mesh(oarGeo());
    const hullL = ENG.mesh(hullLabelGeo()), motorL = ENG.mesh(motorLabelGeo()), decals = decalTex(ENG);
    const ropeG = new Geo(); ropeG.box(M4.T(0, 0, 0.5), 0.018, 0.018, 1, [0.80, 0.78, 0.70]);
    const rope = ENG.mesh(ropeG);
    const buoyG = new Geo();
    buoyG.sph(M4.T(0, 0.12, 0), 0.24, 12, 8, [0.93, 0.36, 0.08]);
    buoyG.cyl(M4.T(0, 0.33, 0), 0.03, 0.03, 0.08, 6, BLACK);
    const buoyM = ENG.mesh(buoyG);
    const sound = createSound(), wake = WAKE.create(ENG, 0.45);

    const home = { x: at.x, z: at.z, h: at.deg * Math.PI / 180 };
    const buoy = { x: home.x + Math.sin(home.h) * (BOW + 1.3), z: home.z + Math.cos(home.h) * (BOW + 1.3) };
    const FRESH = { ...home, v: 0, w: 0, tied: true, tieBack: false, aboard: false, armed: true, remote: null, left: null,
      engine: false, warm: false, pulls: 0, pullT: 0, yanked: false, facing: 0, wait: 0, land: 0, landT: 0, toldDeep: false,
      throttle: 0, rpm: 0, steer: 0, tilt: 1, oarPh: 0, propA: 0, roll: 0, pitch: 0, lift: 0, foam: 0, t: 0 };
    const b = { ...FRESH };
    let others = [];   // boats of other players who are out at the same time as this one is

    const edge = [[0, 2.2], [0, -2.2], ...[[0.2, 2.0], [0.45, 1.7], [0.62, 1.2], [0.72, 0.6], [0.75, 0], [0.75, -0.7], [0.7, -1.4], [0.62, -2.2]].flatMap(([u, v]) => [[u, v], [-u, v]])];
    const hull = HULL.create(b, { bow: BOW, beam: 0.87, edge, blocked, bump });
    const pushOut = (x, z, y) => b.aboard ? [x, z] : hull.pushOut(x, z, y);

    function reset() { Object.assign(b, FRESH); wake.clear(); others = []; }

    // Metres to the nearest land, looking no further than needed
    function landAt(x, z) {
      for (let r = 3; r < DEEP; r += 3) for (let i = 0; i < 24; i++) {
        const a = i * Math.PI / 12;
        if (hAt(x + Math.cos(a) * r, z + Math.sin(a) * r) > 0) return r;
      }
      return DEEP;
    }
    function checkLand(dt, force) {
      b.landT -= dt;
      if (b.landT <= 0 || force) { b.landT = 0.2; b.land = landAt(b.x, b.z); }
      return b.land;
    }

    function tryBoard(elk) {
      if (b.aboard || b.remote || !hull.inReach(elk, 2.4)) return false;
      Object.assign(b, { aboard: true, armed: false, tied: false, tieBack: false, v: 0, w: 0, left: null, toldDeep: false });
      return true;
    }
    function leave(elk) {
      if (!b.aboard) return;
      stopEngine();
      Object.assign(b, { aboard: false, v: 0, w: 0, pullT: 0, facing: 0, wait: 0 });
      hull.hopOut(elk);
      if (Math.hypot(b.x - home.x, b.z - home.z) < 9) b.tieBack = true;
    }
    function stopEngine() { b.engine = false; b.throttle = 0; b.pulls = 0; }

    // The elk pulls the starting rope
    function pullRope() {
      if (!b.aboard || b.engine || b.pullT > 0) return;
      const land = checkLand(0, true);
      if (land < DEEP) {
        say(`För grunt för motorn här! Ro ut ungefär ${DEEP - land} meter till, sen kan du dra i startsnöret.`, 2800);
        return;
      }
      b.pullT = PULL; b.yanked = false;
    }
    function pulling(dt) {
      if (b.pullT <= 0) return;
      b.pullT -= dt;
      if (b.yanked || b.pullT > PULL - YANK) return;
      b.yanked = true; b.pulls++; b.wait = 1.6;
      sound.pull();
      const [mx, mz] = [b.x + Math.sin(b.h) * (STERN - 0.4), b.z + Math.cos(b.h) * (STERN - 0.4)];
      ENG.particles.burst(mx, 0.5, mz, 6, [0.62, 0.64, 0.66], 0.8, 0.1, 0.8, -0.6);
      if (b.pulls >= (b.warm ? 1 : COLD)) {
        b.engine = b.warm = true; b.wait = 0; b.rpm = 1500;
        say('Brrrrm! Mercuryn är igång. ' + how('W gasar och A/D styr med rorkulten.', 'Dra till vänster för att gasa och styra.', 'Gasa med R2 och styr med vänster spak.') + ' 20 knop, håll i hornen!', 3800);
      } else say(b.pulls === 1 ? 'Host, host … Motorn är kall. Dra igen!' : 'Puff … Nästan! En gång till!', 2000);
    }

    // fwd -1..1: the oars, or the throttle when the motor runs. turn -1..1: starboard is positive.
    function drive(dt, fwd, turn) {
      pulling(dt);
      const land = checkLand(dt);
      if (b.engine && land < SHOAL) {
        stopEngine();
        say('Nu blir det för grunt för propellern. Motorn är uppfälld, så ro sista biten.', 3200);
      } else if (!b.engine && land >= DEEP && !b.toldDeep) {
        b.toldDeep = true;
        say('Här är det djupt nog! ' + how('Klicka eller tryck F', 'Tryck Starta', 'Tryck X') + ' för att dra i startsnöret.', 4200);
      } else if (land < SHOAL) b.toldDeep = false;
      if (b.pullT > 0 || b.wait > 0) fwd = turn = 0;   // busy with the rope
      b.throttle = b.engine ? fwd : 0;
      const target = b.engine ? fwd * (fwd > 0 ? TOP : BACK) : fwd * ROW * (fwd < 0 ? 0.5 : 1);
      const push = b.engine ? 2.6 : 1.1, drag = Math.abs(b.v) > ROW ? 3.6 : b.engine ? 1.6 : 0.6;
      const faster = Math.abs(target) > Math.abs(b.v) && target * b.v >= 0;
      const change = (faster || target * b.v < 0 ? push : drag) * dt;
      b.v += Math.max(-change, Math.min(change, target - b.v));
      const speed = Math.abs(b.v);
      const bite = b.engine ? 0.15 + 0.6 * Math.min(1, speed / 3.5) : 0.65;
      b.w += (-turn * bite - b.w) * Math.min(1, dt * 3);
      const ox = b.x, oz = b.z, oh = b.h;
      hull.step(dt, b.w * dt);
      b.steer += (turn * 0.5 - b.steer) * Math.min(1, dt * 6);
      if (!b.engine) b.oarPh += dt * (Math.abs(fwd) * 0.75 + Math.abs(turn) * 0.45);
      return { dx: b.x - ox, dz: b.z - oz, dh: b.h - oh };
    }

    // Someone else's elk is driving her: she is where that elk is. More than one can be out, as each player's own
    // game decides who took her, and then every one of them gets a boat to stand in.
    function follow(peers, dt) {
      const out = [];
      for (const [id, o] of peers) if (o.st?.ryds) out.push([id, o.st]);
      const mine = b.aboard ? null : out.find(([id]) => id === b.remote) || out[0];
      if (mine) {
        const [id, s] = mine, v = b.v, ox = b.x, oz = b.z;
        if (b.remote !== id) Object.assign(b, { remote: id, tied: false, tieBack: false, left: null });
        MPSYNC.follow(b, { x: s.x - Math.sin(s.h) * SEAT, z: s.z - Math.cos(s.h) * SEAT, h: s.h, v }, dt);
        const seen = Math.hypot(b.x - ox, b.z - oz) / Math.max(dt, 1e-3);
        b.v += (Math.min(TOP, seen) - v) * Math.min(1, dt * 4);
        b.engine = b.v > ROW + 0.5;
        if (!b.engine) b.oarPh += dt * Math.min(1, b.v) * 0.75;
      } else if (b.remote) {
        stopEngine();
        b.remote = null; b.v = 0;
        if (Math.hypot(b.x - home.x, b.z - home.z) < 9) b.tieBack = true;
      }
      others = out.filter(o => o !== mine).map(([, s]) => ({ ...FRESH, tied: false, t: b.t, oarPh: b.t * 0.6,
        x: s.x - Math.sin(s.h) * SEAT, z: s.z - Math.cos(s.h) * SEAT, h: s.h }));
    }

    function update(dt, elk, peers) {
      b.t += dt;
      if (peers) follow(peers, dt); else if (b.remote) follow([], dt);
      if (!b.aboard && !b.remote) {
        if (b.tieBack) {
          if (hull.driftTo(home, dt)) { b.tieBack = false; b.tied = true; b.v = 0; }
        } else if (b.tied) {   // swings a little at her mooring
          b.h = home.h + Math.sin(b.t * 0.21) * 0.1;
          b.x = buoy.x - Math.sin(b.h) * (BOW + 1.3); b.z = buoy.z - Math.cos(b.h) * (BOW + 1.3);
        } else {
          hull.glide(dt);
          b.left ??= clock();
          if (clock() - b.left >= LEFT_OUT && Math.hypot(elk.x - b.x, elk.z - b.z) > 60) {
            Object.assign(b, FRESH, { t: b.t });
            say('Gösta har kört hem Ryds-båten som låg ute och förtöjt den vid bojen igen.', 4200);
          }
        }
      }
      // how she lies in the water: bow up while she climbs onto the plane, then flat and higher
      const v = Math.abs(b.v), ease = Math.min(1, dt * 3), plane = Math.min(1, Math.max(0, (v - 3) / 4));
      b.pitch += (0.09 * Math.exp(-((v - 4.5) ** 2) / 4) + 0.03 * plane - b.pitch) * ease;
      b.lift += (b.pitch * 0.9 + 0.05 * plane - b.lift) * ease;
      b.roll += (-b.w * v * 0.02 - b.roll) * ease;
      b.tilt += ((b.engine || b.pullT > 0 || (b.aboard && b.land >= DEEP) ? 0 : 1) - b.tilt) * Math.min(1, dt * 2.5);
      b.wait = Math.max(0, b.wait - dt);
      b.facing += ((b.pullT > 0 || b.wait > 0 ? 1 : 0) - b.facing) * Math.min(1, dt * 9);
      const load = b.remote ? v / TOP : Math.abs(b.throttle);
      b.rpm += ((b.engine ? 850 + 4650 * Math.max(load * 0.75, v / TOP) : 0) - b.rpm) * Math.min(1, dt * 4);
      b.propA += dt * b.rpm / 60;
      if (b.engine) {
        const near = elk ? Math.max(0, 1 - Math.hypot(elk.x - b.x, elk.z - b.z) / 160) : 1;
        if (near > 0.3) sound.run(b.rpm, load * near);
      }
      b.foam -= dt;
      if (b.foam <= 0) {
        b.foam = 0.12;
        const s = Math.sin(b.h), c = Math.cos(b.h);
        wake.add(b.x + s * (STERN - 0.3), b.z + c * (STERN - 0.3), b.h, b.engine ? b.v : 0);
        if (b.v > 6) for (const k of [-1, 1]) ENG.particles.burst(b.x + s * 0.9 + c * k * 0.8, 0.08, b.z + c * 0.9 - s * k * 0.8, 2, [0.95, 0.97, 1], 1.7, 0.1, 0.4, 9);
      }
      wake.age(dt);
    }

    // ---------- drawing ----------
    const bobY = o => Math.sin(o.t * 1.3 + 2) * 0.025 + Math.sin(o.t * 0.75) * 0.018 + o.lift;
    const matrix = o => M4.ch(M4.T(o.x, bobY(o), o.z), M4.RY(o.h), M4.RZ(o.roll + Math.sin(o.t * 1.05) * 0.018), M4.RX(Math.sin(o.t * 0.85) * 0.012 - o.pitch));
    function drawRope(p, q) {
      const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], flat = Math.hypot(dx, dz);
      ENG.draw(rope, M4.ch(M4.T(...p), M4.RY(Math.atan2(dx, dz)), M4.RX(-Math.atan2(dy, flat)), M4.S(1, 1, Math.hypot(flat, dy))));
    }
    function drawBoat(o, shadow) {
      const B = matrix(o);
      ENG.draw(hullM, B);
      const E = M4.ch(B, M4.T(...PIVOT), M4.RX(o.tilt * 1.05), M4.RY(o.steer));
      ENG.draw(motorM, E);
      ENG.draw(tillerM, M4.ch(E, M4.T(0, 0.17, 0.04), M4.RX(-0.12 - o.tilt * 1.2)));
      ENG.draw(propM, M4.ch(E, M4.T(0, -0.72, -0.43), M4.RZ(o.propA)));
      if (!shadow) {
        ENG.bindModelTex(decals);
        ENG.draw(hullL, B, 6); ENG.draw(motorL, E, 6);
      }
      const rowing = (o.aboard || o.remote) && !o.engine && !(o.facing > 0.1);
      for (const s of [1, -1]) {
        if (rowing) {
          const p = o.oarPh * Math.PI * 2, sweep = Math.sin(p) * 0.55, dip = Math.cos(p) > 0 ? -0.24 : 0.12;
          ENG.draw(oarM, M4.ch(B, M4.T(s * 0.80, 0.64, 0.42), M4.RY(s > 0 ? -sweep : Math.PI + sweep), M4.RZ(dip)));
        } else ENG.draw(oarM, M4.ch(B, M4.T(s * 0.60, 0.45, -0.75), M4.RY(-Math.PI / 2 + s * 0.05)));   // laid along the sides
      }
      return { B, E };
    }
    function draw(eye, shadow) {
      const far = o => Math.hypot(eye[0] - o.x, eye[2] - o.z) > (shadow ? 120 : 700);
      for (const o of others) if (!far(o)) drawBoat(o, shadow);
      if (Math.hypot(eye[0] - buoy.x, eye[2] - buoy.z) < 300) ENG.draw(buoyM, M4.T(buoy.x, Math.sin(b.t * 1.5) * 0.03, buoy.z));
      if (far(b)) return;
      const { B, E } = drawBoat(b, shadow);
      if (b.tied || b.tieBack) drawRope(tp(B, [0, 0.76, 2.0]), [buoy.x, 0.36, buoy.z]);
      if (b.pullT > 0 && b.facing > 0.6) {   // from the front of the cowl to the elk's muzzle
        const st = seat();
        drawRope(tp(E, [0, 0.34, 0.09]), [st.x - Math.sin(b.h) * 1.28, st.y + 1.25, st.z - Math.cos(b.h) * 1.28]);
      }
    }
    // The elk stands behind the rowing bench. It leans back towards the bow when it yanks the rope.
    function seat() {
      const k = b.pullT > 0 ? Math.max(0, Math.sin(Math.min(1, Math.max(0, (PULL - b.pullT - YANK * 0.7) / 0.45)) * Math.PI)) : 0;
      const v = SEAT + 0.4 * k;
      return { x: b.x + Math.sin(b.h) * v, z: b.z + Math.cos(b.h) * v, y: bobY(b) + FLOOR - 0.02, h: b.h, turn: b.facing * Math.PI };
    }
    return { state: b, home, buoy, reset, tryBoard, leave, pullRope, drive, update, draw, drawWake: wake.draw, seat, pushOut, covers: hull.covers, landAt,
      ready: () => b.armed && !b.remote, get aboard() { return b.aboard; } };
  }
  return { create, TOP, DEEP, SHOAL, COLD };
})();
