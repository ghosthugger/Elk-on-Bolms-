// The old grey tractor in Urban's barn, a Ferguson TE20 ("Gråtass"), in the real one's size: 2.92 x 1.61 m, wheelbase 1.77 m.
// It is made with the same tools and drawn with the same paint, metal and glass as the family's cars (src/family-cars.js).
// Local frame: +z forward, +x the tractor's left, y = 0 on the ground.
const BARN_TRACTOR = (() => {
  const { MODE, NEAR, COL, EDGE, lowerBody, tessellate, split, cut, poly, put, slab, pebble, rod, lathe, letters, unit, dirOf, isSide, isWall, SIDE, WRAP } = FAMILY_CARS.parts;
  const { PAINT, METAL, MATTE, LAMP, RED, GLOSS } = FAMILY_CARS.MAT, TAU = Math.PI * 2;
  const GREY = [0.40, 0.425, 0.435], CAST = [0.29, 0.31, 0.32], IRON = [0.2, 0.2, 0.21], STEEL = [0.52, 0.53, 0.55], RIM = [0.36, 0.37, 0.385], RUST = [0.2, 0.12, 0.085];
  const REAR = { R: 0.645, rim: 0.365, w: 0.28, x: 0.665, z: -0.55 }, FRONT = { R: 0.36, rim: 0.212, w: 0.155, x: 0.61, z: 1.22 };
  const SEAT = [0.97, -0.56];   // height and z of the seat, where Urban sits
  // The foot of the steering column, and where the steering wheel sits: by the seat, or pulled out to the elk's front hooves
  const FOOT = [0, 1.0, 0.4], WHEEL = { seat: { at: [0, 1.27, 0.02], tilt: -0.97 }, elk: { at: [0, 1.62, 1.5], tilt: -0.7 } };

  // ---------- helpers ----------
  // add what make(h) draws, moved by M (and once more mirrored to the other side)
  function stamp(g, M, both, make) {
    const h = new Geo(); make(h);
    for (let i = 0; i < h.d.length; i += 33) {
      const v = [0, 11, 22].map(k => ({ p: tp(M, h.d.slice(i + k, i + k + 3)), n: dirOf(M, h.d.slice(i + k + 3, i + k + 6)) }));
      put(g, v[0].p, v[1].p, v[2].p, v[0].n, v[1].n, v[2].n, h.d[i + 9], h.d.slice(i + 6, i + 9), both);
    }
  }
  const alongZ = (x, y, z) => M4.ch(M4.T(x, y, z), M4.RY(-Math.PI / 2));   // turns a lathe's x axis to point forwards
  const alongY = (x, y, z) => M4.ch(M4.T(x, y, z), M4.RZ(Math.PI / 2));    // ... or upwards
  // a sheet of metal f(u, v), u and v 0..1, seen from both sides
  function sheet(g, f, nu, nv, m, col, both) {
    const e = 0.002, P = [], N = [];
    for (let i = 0; i <= nu; i++) { P.push([]); N.push([]); for (let j = 0; j <= nv; j++) {
      const u = i / nu, v = j / nv, a = f(Math.max(0, u - e), v), b = f(Math.min(1, u + e), v), c = f(u, Math.max(0, v - e)), d = f(u, Math.min(1, v + e));
      const p = b.map((x, k) => x - a[k]), q = d.map((x, k) => x - c[k]);
      P[i].push(f(u, v)); N[i].push(unit([p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]));
    } }
    const neg = n => n.map(x => -x);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) for (const [[a, b], [c, d], [k, l]] of [[[i, j], [i + 1, j], [i + 1, j + 1]], [[i, j], [i + 1, j + 1], [i, j + 1]]]) {
      const n = [N[a][b], N[c][d], N[k][l]];
      put(g, P[a][b], P[c][d], P[k][l], ...n, m, col, both);
      put(g, P[a][b], P[c][d], P[k][l], ...n.map(neg), m, col, both);
    }
  }

  // ---------- wheels ----------
  // both rear wheels in one, on their axle: lugged tyres on dished steel wheels
  function rearGeo(fine) {
    const g = new Geo(), { R, rim, w, x } = REAR, h = w / 2, seg = fine ? 48 : 20, r0 = R - 0.032;
    stamp(g, M4.T(x, 0, 0), true, k => {
      lathe(k, [[-h * 0.82, rim], [-h, rim + 0.07], [-h, r0 - 0.07], [-h * 0.88, r0 - 0.02], [-h * 0.5, r0 - 0.004], [0, r0], [h * 0.5, r0 - 0.004], [h * 0.88, r0 - 0.02], [h, r0 - 0.07], [h, rim + 0.07], [h * 0.82, rim]], seg, MATTE, COL.tyre);
      // the lugs: slanting bars from the middle of the tread out over the shoulder, the middle first to the ground
      const lugs = 22, steps = fine ? 4 : 1, lug = [0.05, 0.05, 0.053];
      for (const s of [1, -1]) for (let i = 0; i < lugs; i++) {
        const a0 = (i + (s > 0 ? 0 : 0.5)) / lugs * TAU, row = [];
        for (let j = 0; j <= steps; j++) {
          const t = j / steps, px = s * (0.012 + t * (h * 1.0 - 0.012)), a = a0 - t * 0.27, top = R - 0.03 * t * t, low = r0 - 0.012 - 0.05 * t * t;
          const P = (r, da) => [px, r * Math.cos(a + da), r * Math.sin(a + da)];
          row.push([P(low, 0.052), P(top, 0.03), P(top, -0.03), P(low, -0.052)]);
        }
        const face = (A, B, C, D) => {
          const n = unit([(B[1] - A[1]) * (D[2] - A[2]) - (B[2] - A[2]) * (D[1] - A[1]), (B[2] - A[2]) * (D[0] - A[0]) - (B[0] - A[0]) * (D[2] - A[2]), (B[0] - A[0]) * (D[1] - A[1]) - (B[1] - A[1]) * (D[0] - A[0])]).map(q => q * s);
          put(k, A, B, C, n, n, n, MATTE, lug); put(k, A, C, D, n, n, n, MATTE, lug);
        };
        for (let j = 0; j < steps; j++) for (let q = 0; q < 3; q++) face(row[j][q], row[j][q + 1], row[j + 1][q + 1], row[j + 1][q]);
        const e = row[steps]; face(e[0], e[1], e[2], e[3]);
      }
      // rim and dished centre
      lathe(k, [[h * 0.8, rim + 0.012], [h * 0.9, rim + 0.01], [h * 0.9, rim - 0.006], [h * 0.72, rim - 0.018], [h * 0.4, rim - 0.022], [h * 0.3, rim - 0.045], [-h * 0.3, rim - 0.05], [-h * 0.8, rim - 0.02], [-h * 0.9, rim + 0.01]], seg, METAL, RIM);
      lathe(k, [[h * 0.34, rim - 0.045], [h * 0.3, 0.3], [h * 0.12, 0.265], [-h * 0.1, 0.22], [-h * 0.16, 0.17], [-h * 0.16, 0.105]], seg, PAINT, GREY);
      lathe(k, [[-h * 0.4, 0.105], [-h * 0.34, rim - 0.05]], seg, PAINT, CAST);   // the back of it
      lathe(k, [[-h * 0.16, 0.105], [h * 0.05, 0.1], [h * 0.12, 0.085], [h * 0.14, 0.05], [h * 0.42, 0.045], [h * 0.46, 0.03], [h * 0.46, 0.0001]], fine ? 24 : 10, PAINT, GREY);
      if (fine) {
        for (let i = 0; i < 8; i++) stamp(k, M4.ch(M4.RX((i + 0.5) / 8 * TAU), M4.T(-h * 0.16, 0.14, 0)), false, b => lathe(b, [[0, 0.015], [0.016, 0.014], [0.018, 0.0001]], 6, METAL, STEEL));
        for (let i = 0; i < 6; i++) stamp(k, M4.ch(M4.RX(i / 6 * TAU), M4.T(h * 0.3, 0.312, 0)), false, b => { slab(b, M4.T(0.002, 0, 0), 0.02, 0.055, 0.06, PAINT, GREY); lathe(b, [[0.012, 0.015], [0.03, 0.014], [0.032, 0.0001]], 6, METAL, STEEL); });
      }
    });
    return g;
  }
  // one front wheel, its outside at +x: a narrow tyre with ribs round it
  function frontGeo(fine) {
    const g = new Geo(), { R, rim, w } = FRONT, h = w / 2, seg = fine ? 40 : 16;
    const ribs = fine ? [[-0.72, 0], [-0.52, 0], [-0.48, 0.016], [-0.22, 0.016], [-0.18, 0], [0.18, 0], [0.22, 0.016], [0.48, 0.016], [0.52, 0], [0.72, 0]] : [[-0.7, 0], [0.7, 0]];
    lathe(g, [[-h * 0.75, rim], [-h, rim + 0.06], [-h * 0.95, R - 0.04], ...ribs.map(([x, d]) => [x * h, R - d - 0.012 * x * x]), [h * 0.95, R - 0.04], [h, rim + 0.06], [h * 0.75, rim]], seg, MATTE, COL.tyre);
    lathe(g, [[h * 0.74, rim + 0.01], [h * 0.86, rim + 0.006], [h * 0.84, rim - 0.008], [h * 0.4, rim - 0.022], [h * 0.3, rim - 0.035]], seg, METAL, RIM);
    lathe(g, [[h * 0.34, rim - 0.03], [h * 0.3, 0.16], [h * 0.62, 0.115], [h * 0.62, 0.062], [h * 0.95, 0.056], [h * 1.08, 0.04], [h * 1.1, 0.0001]], seg, PAINT, GREY);
    lathe(g, [[-h * 0.5, 0.0001], [-h * 0.5, 0.07], [-h * 0.1, 0.09], [-h * 0.1, rim - 0.02], [-h * 0.75, rim]], seg, PAINT, CAST);
    if (fine) for (let i = 0; i < 6; i++) stamp(g, M4.ch(M4.RX(i / 6 * TAU), M4.T(h * 0.62, 0.09, 0)), false, b => lathe(b, [[0, 0.011], [0.012, 0.01], [0.014, 0.0001]], 6, METAL, STEEL));
    return g;
  }

  // ---------- body ----------
  // the bonnet with the nose, as the car bodies: an outline from above, the sections of its sides, and its edges along z
  const HOOD = {
    plan: [[0, 1.55], [0.09, 1.55], [0.19, 1.535], [0.245, 1.47], [0.255, 1.36], [0.258, 1.1], [0.262, 0.8], [0.265, 0.55], [0.268, 0.3], [0.265, 0.24], [0.13, 0.235], [0, 0.235]],
    nose: [[0.012, 0], [0, 0.1], [0, 0.45], [0.006, 0.7], [0.03, 0.86], [0.075, 0.96], [0.13, 1]],
    side: [[0, 0], [0, 0.2], [0, 0.45], [0.012, 0.66], [0.04, 0.85], [0.085, 0.96], [0.13, 1]],
    tail: [[0, 0], [0, 0.5], [0.004, 1]],
    top: [[0.23, 1.155], [0.8, 1.145], [1.3, 1.12], [1.55, 1.09]],
    bottom: [[0.23, 0.83], [1.24, 0.83], [1.3, 0.8], [1.36, 0.54], [1.55, 0.52]], crown: 0.035, bulges: [],
  };
  function hood(g, fine) {
    const low = lowerBody(HOOD), len = low.len;
    let L = tessellate(low, fine ? 76 : 30, fine ? 22 : 10, 1, PAINT, GREY);
    const wrap = (pts, m, c) => { L = cut(L, isWall, poly(WRAP, pts), m, c); };
    const bars = fine ? 7 : 4, step = 0.182 / bars;   // the grille: two halves of upright bars
    for (let i = 0; i < bars; i++) { const a = 0.026 + i * step; wrap([[a, 0.585], [a, 0.955 - i * i * 0.0009 * 49 / bars / bars], [a + step * 0.62, 0.955 - i * i * 0.0009 * 49 / bars / bars], [a + step * 0.62, 0.585]], MATTE, COL.black); }
    if (fine) {
      const slot = (z0, y0, z1, y1) => { L = cut(L, v => isSide(v) && v[0][7] <= EDGE + 0.05, poly(SIDE, [[z0, y0], [z1, y0], [z1, y1], [z0, y1]]), MATTE, COL.gap); };
      for (let i = 0; i < 6; i++) slot(0.42 + i * 0.035, 0.87, 0.432 + i * 0.035, 0.97);   // louvres by the tank
      L = L.flatMap(t => {   // the joint between nose and bonnet, straight across
        const [back, rest] = split(t.v, v => v[2] - 1.297), [gap, front] = rest ? split(rest, v => v[2] - 1.302) : [];
        return [back && { ...t, v: back }, gap && { v: gap, m: MATTE, c: COL.gap }, front && { ...t, v: front }].filter(Boolean);
      });
    }
    for (const t of L) for (let i = 1; i < t.v.length - 1; i++) {
      const n = v => unit([v[0] < 0.002 ? 0 : v[3], v[4], v[5]]), [a, b, c] = [t.v[0], t.v[i], t.v[i + 1]];
      put(g, a, b, c, n(a), n(b), n(c), t.m, t.c, true);
    }
    // a bright strip down the middle of the nose, and the badge
    slab(g, M4.T(0, 0.77, 1.552), 0.02, 0.4, 0.012, METAL, COL.alu);
    const badge = M4.ch(M4.T(0, 1.015, 1.543), M4.RX(-0.1));
    pebble(g, badge, 0.25, 0.062, 0.022, METAL, COL.chrome, false, 0.7, fine ? 20 : 10, 6);
    pebble(g, M4.ch(badge, M4.T(0, 0, 0.004)), 0.235, 0.05, 0.02, GLOSS, [0.05, 0.075, 0.2], false, 0.7, fine ? 20 : 10, 6);
    if (fine) letters(g, M4.ch(badge, M4.T(0, 0, 0.0155)), 'FERGUSON', 0.026, 0.01, 0.0045, METAL, COL.chrome);
    // fuel cap
    stamp(g, alongY(0, 1.165, 0.72), false, k => lathe(k, [[0, 0.045], [0.022, 0.045], [0.032, 0.036], [0.034, 0.0001]], fine ? 20 : 8, METAL, COL.alu));
    return len;
  }
  function bodyGeo(fine) {
    const g = new Geo(), n = fine ? 1 : 0, S = (a, b) => fine ? a : b;
    const block = (x, y, z, sx, sy, sz, m = PAINT, c = CAST, both = false, e = 0.22) => pebble(g, M4.T(x, y, z), sx, sy, sz, m, c, both, e, S(20, 8), S(10, 4));
    const tube = (pts, r, m = PAINT, c = CAST, both = true) => rod(g, pts, r, m, c, both, S(10, 5));
    const turned = (M, prof, m = PAINT, c = CAST, both = false) => stamp(g, M, both, k => lathe(k, prof, S(24, 8), m, c));
    hood(g, fine);
    // ---- engine under the bonnet, and the radiator behind the grille ----
    slab(g, M4.T(0, 0.79, 1.36), 0.4, 0.44, 0.05, MATTE, COL.black);
    slab(g, M4.T(0, 0.8, 1.24), 0.38, 0.44, 0.09, MATTE, [0.045, 0.045, 0.05]);
    block(0, 0.72, 0.76, 0.25, 0.36, 0.74); block(0, 0.92, 0.76, 0.2, 0.12, 0.7); block(0, 0.5, 0.78, 0.23, 0.16, 0.7);
    slab(g, M4.T(0, 0.545, 0.78), 0.27, 0.018, 0.74, PAINT, CAST);
    turned(alongZ(0, 0.57, 1.13), [[0, 0.075], [0.03, 0.075], [0.03, 0.0001]], MATTE, IRON);
    turned(alongZ(0, 0.8, 1.13), [[0, 0.05], [0.03, 0.05], [0.03, 0.0001]], MATTE, IRON);
    for (let k = 0; k < 4 * n; k++) slab(g, M4.ch(M4.T(0, 0.8, 1.17), M4.RZ(k * Math.PI / 2), M4.T(0, 0.1, 0), M4.RY(0.5)), 0.07, 0.17, 0.004, MATTE, IRON);
    // left: exhaust manifold, its pipe under the tractor, carburettor; right: dynamo, oil filter, plugs and leads
    tube([[0.15, 0.83, 0.5], [0.175, 0.83, 0.55], [0.175, 0.83, 0.98], [0.15, 0.83, 1.02]], 0.028, MATTE, RUST, false);
    for (const z of [0.64, 0.88]) tube([[0.1, 0.84, z], [0.175, 0.83, z]], 0.025, MATTE, RUST, false);
    tube([[0.175, 0.83, 0.62], [0.19, 0.7, 0.58], [0.19, 0.42, 0.5], [0.19, 0.33, 0.36], [0.19, 0.32, -0.3], [0.24, 0.32, -0.7], [0.25, 0.32, -1.16]], 0.022, MATTE, RUST, false);
    turned(alongZ(0.21, 0.32, -0.3), [[0, 0.0225], [0.03, 0.05], [0.42, 0.05], [0.45, 0.0225]], MATTE, RUST);
    block(0.19, 0.7, 0.84, 0.09, 0.13, 0.1, METAL, [0.4, 0.4, 0.42]);
    turned(alongY(0.2, 0.55, 1.02), [[0, 0.055], [0.2, 0.055], [0.22, 0.03], [0.22, 0.0001]], PAINT, GREY);   // air cleaner
    turned(alongZ(-0.2, 0.74, 0.84), [[0, 0.0001], [0, 0.055], [0.24, 0.055], [0.24, 0.03], [0.29, 0.03], [0.29, 0.05], [0.31, 0.05], [0.31, 0.0001]], MATTE, IRON);
    turned(alongY(-0.18, 0.56, 0.6), [[0, 0.045], [0.15, 0.045], [0.16, 0.0001]], GLOSS, [0.12, 0.14, 0.2]);
    turned(alongY(-0.17, 0.78, 0.72), [[0, 0.03], [0.05, 0.038], [0.09, 0.034], [0.09, 0.0001]], GLOSS, COL.black);
    for (let k = 0; k < 4 * n; k++) rod(g, [[-0.17, 0.87, 0.72], [-0.2, 0.9, 0.66 + k * 0.06], [-0.15, 0.9, 0.5 + k * 0.17], [-0.11, 0.88, 0.5 + k * 0.17]], 0.005, MATTE, COL.black, false, 5);
    for (const s of n ? [1, -1] : []) for (let k = 0; k < 7; k++) turned(M4.T(s * 0.124, 0.6, 0.47 + k * 0.1), s > 0 ? [[0, 0.011], [0.012, 0.01], [0.013, 0.0001]] : [[-0.013, 0.0001], [-0.012, 0.01], [0, 0.011]], METAL, STEEL);
    // ---- clutch housing, gearbox, rear axle ----
    turned(alongZ(0, 0.63, 0.1), [[-0.02, 0.14], [0.1, 0.17], [0.27, 0.205], [0.31, 0.205], [0.31, 0.0001]]);
    block(0, 0.63, -0.08, 0.27, 0.32, 0.56); block(0, 0.65, -0.55, 0.36, 0.42, 0.44); block(0, 0.87, -0.55, 0.28, 0.08, 0.34);
    slab(g, M4.T(0, 0.8, 0.0), 0.22, 0.03, 0.34, PAINT, CAST);
    turned(M4.T(0, REAR.R, REAR.z), [[0.15, 0.17], [0.19, 0.165], [0.24, 0.115], [0.42, 0.08], [0.44, 0.19], [0.53, 0.19], [0.54, 0.17], [0.54, 0.0001]], PAINT, CAST, true);
    // ---- front axle: a beam, stays back to the gearbox, king pins; the Ferguson has a steering rod on each side ----
    block(0, 0.5, 1.22, 0.24, 0.12, 0.2);
    stamp(g, M4.id(), true, k => {
      rod(k, [[0, 0.47, 1.24], [0.2, 0.47, 1.24], [0.5, 0.46, 1.22]], 0.034, PAINT, CAST, false, S(8, 4));
      rod(k, [[0.5, 0.33, 1.22], [0.5, 0.56, 1.22]], 0.026, PAINT, CAST, false, S(12, 5));
      rod(k, [[0.5, FRONT.R, 1.22], [0.57, FRONT.R, 1.22]], 0.024, METAL, STEEL, false, S(10, 5));
      rod(k, [[0.4, 0.45, 1.2], [0.15, 0.44, 0.3]], 0.018, PAINT, CAST, false, S(8, 4));
      rod(k, [[0.5, 0.56, 1.22], [0.46, 0.575, 1.07]], 0.016, PAINT, CAST, false, S(8, 4));
      rod(k, [[0.46, 0.59, 1.07], [0.23, 0.72, 0.2]], 0.011, METAL, STEEL, false, S(8, 4));
      rod(k, [[0.12, 0.9, 0.27], [0.225, 0.9, 0.27], [0.23, 0.71, 0.2]], 0.017, PAINT, CAST, false, S(8, 4));
      pebble(k, M4.T(0.46, 0.59, 1.07), 0.04, 0.04, 0.04, METAL, STEEL, false, 1, 8, 5);
      pebble(k, M4.T(0.23, 0.72, 0.2), 0.04, 0.04, 0.04, METAL, STEEL, false, 1, 8, 5);
    });
    // ---- the driver's place: dash with dials, foot plates, pedals, gear lever, seat ----
    block(0, 0.94, 0.3, 0.26, 0.3, 0.2); turned(alongY(0, 1.0, 0.4), [[-0.05, 0.05], [0.05, 0.04]]);
    const dash = M4.ch(M4.T(0, 1.03, 0.226), M4.RY(Math.PI));
    slab(g, dash, 0.44, 0.17, 0.014, GLOSS, [0.05, 0.05, 0.055]);
    for (const [x, r] of [[-0.15, 0.036], [0.15, 0.036]]) stamp(g, M4.ch(dash, M4.T(x, 0.01, 0.007), M4.RY(-Math.PI / 2)), false, k => {
      lathe(k, [[0, r + 0.006], [0.012, r + 0.005], [0.012, r]], S(20, 8), METAL, COL.chrome); lathe(k, [[0.008, r], [0.008, 0.0001]], S(20, 8), MATTE, COL.white);
      if (fine) slab(k, M4.ch(M4.T(0.0095, 0, 0), M4.RX(0.8), M4.T(0, r * 0.4, 0)), 0.002, r * 0.85, 0.004, MATTE, COL.red);
    });
    slab(g, M4.T(0.34, 0.41, 0.04), 0.2, 0.016, 0.34, PAINT, GREY, true); tube([[0.13, 0.46, 0.04], [0.3, 0.4, 0.04]], 0.02);
    if (fine) for (let k = 0; k < 6; k++) slab(g, M4.T(0.34, 0.42, -0.09 + k * 0.052), 0.18, 0.008, 0.012, PAINT, CAST, true);
    tube([[0.17, 0.56, -0.12], [0.27, 0.56, -0.05], [0.29, 0.58, 0.18]], 0.012, METAL, IRON); slab(g, M4.ch(M4.T(0.29, 0.59, 0.19), M4.RX(0.9)), 0.075, 0.014, 0.075, MATTE, IRON, true);
    tube([[0, 0.8, 0.0], [0.01, 0.95, -0.02], [0.03, 1.05, -0.08]], 0.011, METAL, STEEL, false); block(0.03, 1.06, -0.085, 0.045, 0.045, 0.045, GLOSS, COL.black, false, 1);
    tube([[-0.13, 0.86, -0.42], [-0.19, 0.95, -0.36], [-0.2, 1.02, -0.3]], 0.009, METAL, STEEL, false); block(-0.2, 1.03, -0.29, 0.035, 0.035, 0.035, GLOSS, [0.45, 0.03, 0.03], false, 1);
    // pressed steel seat on its spring
    const [sy, sz] = SEAT;
    sheet(g, (u, v) => {
      const r = 0.02 + 0.98 * v, a = u * TAU, x = Math.sin(a) * r, z = Math.cos(a) * r, back = Math.max(0, -z);
      return [x * 0.235 * (z > 0 ? 1 - 0.12 * z : 1), sy - 0.035 + 0.06 * x * x * x * x + 0.15 * back ** 2.6 - 0.02 * Math.max(0, z) ** 3 + 0.012 * r * r, sz + z * 0.19];
    }, S(32, 12), S(9, 4), PAINT, GREY);
    const lip = Array.from({ length: S(33, 13) }, (_, i, L = S(32, 12)) => { const a = i / L * TAU, x = Math.sin(a), z = Math.cos(a), b = Math.max(0, -z); return [x * 0.235 * (z > 0 ? 1 - 0.12 * z : 1), sy - 0.023 + 0.06 * x ** 4 + 0.15 * b ** 2.6 - 0.02 * Math.max(0, z) ** 3, sz + z * 0.19]; });
    rod(g, lip, 0.007, PAINT, GREY, false, 5);
    slab(g, M4.ch(M4.T(0, 0.915, sz + 0.03), M4.RX(0.08)), 0.06, 0.014, 0.4, METAL, IRON);
    // ---- mudguards over the rear wheels: a rolled top and a flat inside ----
    const r = REAR.R + 0.06, arc = u => 0.12 + u * 2.55;
    const at = (x, q, a) => [x, REAR.R + Math.sin(a) * q, REAR.z + Math.cos(a) * q];
    sheet(g, (u, v) => { const t = Math.min(1, v * 3), k = Math.max(0, (v - 1 / 3) * 1.5); return at(v < 1 / 3 ? 0.5 + 0.03 * (1 - Math.cos(t * Math.PI / 2)) : 0.53 + k * 0.255, v < 1 / 3 ? r - 0.03 * (1 - Math.sin(t * Math.PI / 2)) : r - 0.02 * k ** 6, arc(u)); }, S(36, 14), S(12, 6), PAINT, GREY, true);
    sheet(g, (u, v) => at(0.5, 0.34 + v * (r - 0.03 - 0.34), arc(u)), S(36, 14), 1, PAINT, GREY, true);
    rod(g, Array.from({ length: S(37, 15) }, (_, i) => at(0.785, r - 0.02, arc(i / S(36, 14)))), 0.008, PAINT, GREY, true, 5);
    // ---- the three-point linkage and drawbar at the back ----
    tube([[0.17, 0.36, -0.62], [0.24, 0.38, -0.9], [0.37, 0.4, -1.33]], 0.02); tube([[0.1, 0.9, -0.66], [0.19, 0.9, -0.7], [0.23, 0.87, -1.0]], 0.022); tube([[0.23, 0.87, -1.0], [0.28, 0.4, -1.03]], 0.011, METAL, STEEL);
    tube([[0, 0.74, -0.74], [0, 0.64, -1.2]], 0.014, METAL, STEEL, false); block(0, 0.63, -1.22, 0.05, 0.05, 0.05, METAL, STEEL, false, 0.8); block(0.375, 0.4, -1.34, 0.045, 0.055, 0.055, METAL, STEEL, true, 0.8);
    slab(g, M4.T(0, 0.4, -1.335), 0.72, 0.05, 0.022, PAINT, CAST);
    for (let k = -4; k <= 4 && n; k++) stamp(g, M4.ch(M4.T(k * 0.07, 0.4, -1.3465), M4.RY(Math.PI / 2)), false, h => lathe(h, [[0, 0.013], [0, 0.0001]], 10, MATTE, COL.gap));
    turned(M4.ch(M4.T(0, 0.55, -0.76), M4.RY(Math.PI / 2)), [[0, 0.06], [0.04, 0.05], [0.04, 0.018], [0.12, 0.018], [0.12, 0.0001]], METAL, STEEL);   // power take-off
    // ---- lamps ----
    tube([[0.24, 0.92, 1.3], [0.36, 0.92, 1.3], [0.36, 0.96, 1.3]], 0.012);
    turned(alongZ(0.36, 1.02, 1.29), [[-0.05, 0.0001], [-0.045, 0.03], [-0.015, 0.065], [0.03, 0.08], [0.045, 0.08]], PAINT, GREY, true);
    turned(alongZ(0.36, 1.02, 1.29), [[0.04, 0.083], [0.055, 0.082], [0.056, 0.072]], METAL, COL.chrome, true);
    turned(alongZ(0.36, 1.02, 1.29), [[0.052, 0.074], [0.064, 0.045], [0.068, 0.0001]], LAMP, [0.72, 0.75, 0.78], true);
    const tail = at(0.66, r + 0.012, arc(0.93));
    turned(M4.ch(M4.T(...tail), M4.RY(Math.PI / 2)), [[0, 0.036], [0.03, 0.036], [0.034, 0.03]], MATTE, COL.black, true);
    turned(M4.ch(M4.T(...tail), M4.RY(Math.PI / 2)), [[0.03, 0.032], [0.042, 0.02], [0.044, 0.0001]], RED, COL.red, true);
    return g;
  }
  // steering wheel, axis = local y: black rim on three steel spokes
  function steeringGeo(fine) {
    const g = new Geo(), seg = fine ? 32 : 12;
    rod(g, Array.from({ length: seg + 1 }, (_, i) => [Math.cos(i / seg * TAU) * 0.215, 0, Math.sin(i / seg * TAU) * 0.215]), 0.015, GLOSS, COL.black, false, fine ? 8 : 4);
    for (let k = 0; k < 3; k++) { const a = k / 3 * TAU + Math.PI / 2; rod(g, [[0, -0.02, 0], [Math.cos(a) * 0.12, -0.018, Math.sin(a) * 0.12], [Math.cos(a) * 0.21, 0, Math.sin(a) * 0.21]], 0.008, METAL, STEEL, false, 6); }
    pebble(g, M4.T(0, -0.012, 0), 0.075, 0.045, 0.075, GLOSS, COL.black, false, 0.8, 14, 6);
    return g;
  }

  let model = null;
  function build(ENG) {
    if (model) return model;
    const pair = make => ({ near: ENG.mesh(make(true)), far: ENG.mesh(make(false)) });
    const column = new Geo(), shade = new Geo();
    rod(column, [[0, 0, 0], [0, 1, 0]], 0.019, METAL, STEEL, false, 12);
    shade.quad([-1, 0, 1.75], [1, 0, 1.75], [1, 0, -1.55], [-1, 0, -1.55], [1, 1, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    return model = { body: pair(bodyGeo), rear: pair(rearGeo), front: pair(frontGeo), steering: pair(steeringGeo), column: ENG.mesh(column), shade: ENG.mesh(shade) };
  }
  // Draw it at world matrix M. roll = metres driven, wheel = how far the steering wheel is turned, steer = the front wheels'
  // angle, elk = an elk drives it, eye = the camera, shadow = drawing the shadow map.
  function draw(ENG, m, M, eye, { roll = 0, wheel = 0, steer = 0, elk = false, shadow = false } = {}) {
    const d = Math.hypot(eye[0] - M[12], eye[1] - M[13], eye[2] - M[14]), v = !shadow && d < NEAR ? 'near' : 'far';
    ENG.draw(m.body[v], M, MODE);
    ENG.draw(m.rear[v], M4.ch(M, M4.T(0, REAR.R, REAR.z), M4.RX(roll / REAR.R)), MODE);
    for (const s of [1, -1]) ENG.draw(m.front[v], M4.ch(M, M4.T(s * FRONT.x, FRONT.R, FRONT.z), M4.RY(steer + (s > 0 ? 0 : Math.PI)), M4.RX(s * roll / FRONT.R)), MODE);
    const { at, tilt } = WHEEL[elk ? 'elk' : 'seat'], dy = at[1] - FOOT[1], dz = at[2] - FOOT[2];
    ENG.draw(m.column, M4.ch(M, M4.T(...FOOT), M4.RX(Math.atan2(dz, dy)), M4.S(1, Math.hypot(dy, dz), 1)), MODE);
    ENG.draw(m.steering[v], M4.ch(M, M4.T(...at), M4.RX(tilt), M4.RY(-wheel * 1.4)), MODE);
    if (!shadow && d < 90) {   // soft shade on the ground under it, as under the cars
      ENG.setBlend(true, false, false);
      ENG.draw(m.shade, M4.ch(M, M4.T(0, 0.05, 0)), 4, 0.6);
      ENG.setBlend(false);
    }
  }
  return { SEAT, REAR, FRONT, build, draw, bodyGeo, rearGeo, frontGeo, steeringGeo };
})();
