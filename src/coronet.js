// Coronet 32 Oceanfarer ("Cheri"): white deep-V hull with a dark sheer stripe and boot line, pale sage-green deck and
// cabin top, cream cabin sides with long aluminium-framed windows (white curtains), raked front, flybridge helm with
// windscreen and folded bimini, aluminium radar arch with a white dome, stainless rails and bow pulpit, blue-capped
// fenders and a life ring on the foredeck, a bow ladder, twin outdrives. Modelled from the owner's photo.
// Local frame: +z bow, +x starboard, y = 0 at the waterline. Length 9.8 m, beam 3.2 m.
const CORONET = (() => {
  const WHITE = [0.97, 0.97, 0.95], STRIPE = [0.12, 0.13, 0.14], BOTTOM = [0.16, 0.2, 0.26];
  const SAGE = [0.66, 0.73, 0.65], CREAM = [0.92, 0.9, 0.82], GLASS = [0.62, 0.66, 0.68], CURTAIN = [0.97, 0.97, 0.95];
  const ALU = [0.6, 0.63, 0.66], STEEL = [0.84, 0.86, 0.88], TEAK = [0.55, 0.3, 0.16], CANVAS = [0.86, 0.86, 0.82];
  const SEAT = [0.34, 0.36, 0.38], BLUE = [0.1, 0.25, 0.75], DARK = [0.25, 0.26, 0.28];

  // ---- hull lines: z, half beam at sheer, sheer y, chine half width, chine y, keel y ----
  const ST = [
    [-4.6, 1.52, 1.05, 1.38, -0.12, -0.55], [-3.0, 1.58, 1.08, 1.42, -0.12, -0.6], [-1.0, 1.6, 1.14, 1.42, -0.08, -0.62],
    [1.0, 1.58, 1.23, 1.34, 0.0, -0.6], [2.6, 1.5, 1.36, 1.12, 0.14, -0.48], [3.8, 1.27, 1.5, 0.78, 0.36, -0.26],
    [4.7, 0.84, 1.62, 0.38, 0.62, 0.12], [5.3, 0.06, 1.7, 0.04, 1.0, 0.95],
  ];
  function lines(z) {
    if (z <= ST[0][0]) return ST[0].slice(1);
    for (let i = 0; i < ST.length - 1; i++) {
      const a = ST[i], b = ST[i + 1];
      if (z <= b[0]) {
        const t = (z - a[0]) / (b[0] - a[0]);
        const p0 = ST[Math.max(0, i - 1)], p3 = ST[Math.min(ST.length - 1, i + 2)];
        const out = [];
        for (let k = 1; k < 6; k++) {   // Catmull-Rom for smooth, fair lines
          const P0 = p0[k], P1 = a[k], P2 = b[k], P3 = p3[k];
          out.push(0.5 * (2 * P1 + (-P0 + P2) * t + (2 * P0 - 5 * P1 + 4 * P2 - P3) * t * t + (-P0 + 3 * P1 - 3 * P2 + P3) * t * t * t));
        }
        return out;
      }
    }
    return ST[ST.length - 1].slice(1);
  }
  const hbAt = z => lines(z)[0], sheerAt = z => lines(z)[1];

  // ---- helpers ----
  function triO(g, a, b, c, col, na, nb, nc, ref) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    if (fx * ref[0] + fy * ref[1] + fz * ref[2] >= 0) g.tri(a, b, c, col, na ? [na, nb, nc] : null);
    else g.tri(a, c, b, col, na ? [na, nc, nb] : null);
  }
  function quadO(g, a, b, c, d, col, ref) { triO(g, a, b, c, col, null, null, null, ref); triO(g, a, c, d, col, null, null, null, ref); }
  // smooth surface over a grid P[i][j] with per-strip colours; normals from the grid, oriented by refFn(p)
  function surface(g, P, colFn, refFn) {
    const ni = P.length, nj = P[0].length, N = [];
    for (let i = 0; i < ni; i++) {
      N.push([]);
      for (let j = 0; j < nj; j++) {
        const a = P[Math.min(ni - 1, i + 1)][j], b = P[Math.max(0, i - 1)][j], c = P[i][Math.min(nj - 1, j + 1)], d = P[i][Math.max(0, j - 1)];
        const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
        let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const r = refFn(P[i][j]);
        if (n[0] * r[0] + n[1] * r[1] + n[2] * r[2] < 0) n = n.map(x => -x);
        const l = Math.hypot(...n) || 1;
        N[i].push(n.map(x => x / l));
      }
    }
    for (let i = 0; i < ni - 1; i++) for (let j = 0; j < nj - 1; j++) {
      const col = colFn(i, j), r = refFn(P[i][j]);
      triO(g, P[i][j], P[i + 1][j], P[i + 1][j + 1], col, N[i][j], N[i + 1][j], N[i + 1][j + 1], r);
      triO(g, P[i][j], P[i + 1][j + 1], P[i][j + 1], col, N[i][j], N[i + 1][j + 1], N[i][j + 1], r);
    }
  }
  function tube(g, a, b, r, col) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz);
    const yaw = Math.atan2(dx, dz), pit = -Math.atan2(dy, Math.hypot(dx, dz));
    g.box(M4.ch(M4.T((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), M4.RY(yaw), M4.RX(pit)), r * 2, r * 2, L + r, col);
  }

  // ---- hull (glossy: drawn in the gelcoat shader mode) ----
  function hullGeo() {
    const g = new Geo();
    const NZ = 40, zs = [];
    for (let i = 0; i <= NZ; i++) { const t = i / NZ; zs.push(-4.6 + (5.3 - -4.6) * (1 - Math.pow(1 - t, 1.25))); }
    for (const s of [1, -1]) {
      // bottom: keel -> chine (slightly convex V)
      const B = zs.map(z => { const [hb, sh, cw, cy, ky] = lines(z); return [0, 0.33, 0.66, 1].map(f => [s * cw * f, ky + (cy - ky) * (f * 0.88 + f * f * 0.12) - Math.sin(f * Math.PI) * 0.03, z]); });
      surface(g, B, () => BOTTOM, p => [s * 0.6, -1, 0]);
      // chine lip (black boot line) and topsides with flare, dark sheer stripe at the top
      const T = zs.map(z => {
        const [hb, sh, cw, cy] = lines(z);
        const fl = Math.min(1, Math.max(0, (z - 1.5) / 3.2));
        return [[cw, cy], [cw + 0.05, cy + 0.03], [cw + 0.07, cy + 0.11], [hb - 0.02 + 0.06 * (1 - fl), cy + (sh - cy) * 0.45], [hb, sh - 0.085], [hb, sh - 0.075], [hb + 0.012, sh - 0.01]]
          .map(([x, y]) => [s * x, y, z]);
      });
      surface(g, T, (i, j) => (j <= 1 ? STRIPE : j >= 4 && j !== 4 ? STRIPE : WHITE), p => [s, 0.15, 0]);
    }
    // transom
    const [hb, sh, cw, cy, ky] = lines(-4.6), z = -4.6;
    const tp = [[0, ky], [cw * 0.5, ky + (cy - ky) * 0.45], [cw, cy], [cw + 0.07, cy + 0.11], [hb, sh - 0.085], [hb, sh]];
    for (let k = 0; k < tp.length - 1; k++) {
      const col = k >= 4 ? STRIPE : k < 2 ? BOTTOM : WHITE;
      quadO(g, [tp[k][0], tp[k][1], z], [tp[k + 1][0], tp[k + 1][1], z], [-tp[k + 1][0], tp[k + 1][1], z], [-tp[k][0], tp[k][1], z], col, [0, 0, -1]);
    }
    return g;
  }

  // ---- deck, cabin, flybridge, fittings ----
  const CAB0 = -1.75, CAB1 = 2.9, CABF = 3.85, ROOF = 2.32;
  const cabW = z => Math.max(0.35, hbAt(z) - 0.34);
  function bodyGeo() {
    const g = new Geo();
    const deckY = z => sheerAt(z) + 0.005;
    // foredeck, side decks, aft coamings (sage), cockpit floor + inner walls
    const zs = [];
    for (let z = -4.6; z <= 5.2; z += 0.25) zs.push(Math.min(5.2, z));
    for (let i = 0; i < zs.length - 1; i++) {
      const z0 = zs[i], z1 = zs[i + 1], h0 = hbAt(z0), h1 = hbAt(z1), y0 = deckY(z0), y1 = deckY(z1);
      const inCab = zc => zc > CAB0 && zc < CABF - 0.15, inPit = zc => zc < CAB0;
      const zm = (z0 + z1) / 2;
      let w0, w1;
      if (inCab(zm)) { w0 = cabW(z0); w1 = cabW(z1); }
      else if (inPit(zm)) { w0 = h0 - 0.26; w1 = h1 - 0.26; }
      else { w0 = 0; w1 = 0; }
      for (const s of [1, -1]) {
        quadO(g, [s * w0, y0 + 0.02, z0], [s * h0, y0, z0], [s * h1, y1, z1], [s * w1, y1 + 0.02, z1], SAGE, [0, 1, 0]);
        if (inPit(zm)) {   // cockpit inner wall down to the floor
          quadO(g, [s * w0, y0 + 0.02, z0], [s * w1, y1 + 0.02, z1], [s * w1, 0.5, z1], [s * w0, 0.5, z0], WHITE, [-s, 0, 0]);
        }
      }
      if (inPit(zm)) quadO(g, [-w0, 0.5, z0], [w0, 0.5, z0], [w1, 0.5, z1], [-w1, 0.5, z1], [0.62, 0.64, 0.6], [0, 1, 0]);
    }
    // transom top (aft deck lip) and cockpit front wall (cabin aft bulkhead) with a door
    const ha = hbAt(-4.6) - 0.26;
    quadO(g, [-ha, 0.5, -4.55], [ha, 0.5, -4.55], [ha, deckY(-4.6), -4.55], [-ha, deckY(-4.6), -4.55], WHITE, [0, 0, 1]);
    // ---- cabin ----
    const czs = [];
    for (let z = CAB0; z < CABF; z += 0.15) czs.push(z);
    czs.push(CABF);
    const topY = z => z <= CAB1 ? ROOF + (z - CAB0) * 0.012 : ROOF + (CAB1 - CAB0) * 0.012 - (z - CAB1) / (CABF - CAB1) * (ROOF + 0.06 - deckY(CABF) - 0.25);
    for (let i = 0; i < czs.length - 1; i++) {
      const z0 = czs[i], z1 = czs[i + 1];
      for (const s of [1, -1]) {
        const w0 = cabW(z0), w1 = cabW(z1), b0 = deckY(z0), b1 = deckY(z1), t0 = topY(z0), t1 = topY(z1);
        // cream side with a slight tumblehome; sage band under the roof edge
        const in0 = 0.07, mid0 = t0 - 0.2, mid1 = t1 - 0.2;
        quadO(g, [s * w0, b0, z0], [s * w1, b1, z1], [s * (w1 - in0 * 0.7), Math.max(b1, mid1), z1], [s * (w0 - in0 * 0.7), Math.max(b0, mid0), z0], CREAM, [s, 0.1, 0]);
        quadO(g, [s * (w0 - in0 * 0.7), Math.max(b0, mid0), z0], [s * (w1 - in0 * 0.7), Math.max(b1, mid1), z1], [s * (w1 - in0), t1, z1], [s * (w0 - in0), t0, z0], SAGE, [s, 0.3, 0]);
        // roof (overhangs a little), cambered
        const r0 = w0 + 0.02, r1 = w1 + 0.02;
        quadO(g, [s * r0, t0 + 0.02, z0], [s * r1, t1 + 0.02, z1], [s * r1 * 0.5, t1 + 0.07, z1], [s * r0 * 0.5, t0 + 0.07, z0], SAGE, [0, 1, 0]);
        quadO(g, [s * r0 * 0.5, t0 + 0.07, z0], [s * r1 * 0.5, t1 + 0.07, z1], [0, t1 + 0.085, z1], [0, t0 + 0.085, z0], SAGE, [0, 1, 0]);
        quadO(g, [s * r0, t0 + 0.02, z0], [s * r1, t1 + 0.02, z1], [s * (w1 - in0), t1 - 0.01, z1], [s * (w0 - in0), t0 - 0.01, z0], SAGE, [s, -0.4, 0]);
      }
    }
    // cabin aft bulkhead (cream) with a dark door
    {
      const w = cabW(CAB0) - 0.07, b = deckY(CAB0), t = topY(CAB0);
      quadO(g, [-w, 0.5, CAB0], [w, 0.5, CAB0], [w, t, CAB0], [-w, t, CAB0], CREAM, [0, 0, -1]);
      g.box(M4.T(0.35, (0.5 + t - 0.15) / 2, CAB0 - 0.02), 0.62, t - 0.65, 0.03, [0.42, 0.44, 0.42]);
      g.box(M4.T(0.35, (0.5 + t - 0.15) / 2 + 0.2, CAB0 - 0.03), 0.46, 0.5, 0.02, GLASS);
    }
    // windows: aft pair, two big, forward raked pair (each: aluminium frame, curtains behind tinted glass)
    const win = (za, zb, ya, yb, s, rakeTop) => {
      const x0 = cabW(za) + 0.006, x1 = cabW(zb) + 0.006;
      const yb2 = rakeTop ? yb - (zb - za) * 0.33 : yb;
      quadO(g, [s * x0, ya - 0.035, za - 0.035], [s * x1, ya - 0.035, zb + 0.035], [s * x1, yb2 + 0.035, zb + 0.035], [s * x0, yb + 0.035, za - 0.035], ALU, [s, 0, 0]);
      quadO(g, [s * (x0 + 0.004), ya, za], [s * (x1 + 0.004), ya, zb], [s * (x1 + 0.004), yb2, zb], [s * (x0 + 0.004), yb, za], CURTAIN, [s, 0, 0]);
      for (let k = 1; k < 4; k++) {   // curtain folds
        const f = k / 4, zz = za + (zb - za) * f, xx = x0 + (x1 - x0) * f + 0.008;
        quadO(g, [s * xx, ya, zz - 0.01], [s * xx, ya, zz + 0.01], [s * xx, yb + (yb2 - yb) * f, zz + 0.01], [s * xx, yb + (yb2 - yb) * f, zz - 0.01], [0.74, 0.75, 0.74], [s, 0, 0]);
      }
    };
    for (const s of [1, -1]) {
      const by = z => deckY(z);
      win(-1.5, -0.85, by(-1.2) + 0.33, by(-1.2) + 0.7, s);
      win(-0.75, -0.1, by(-0.4) + 0.33, by(-0.4) + 0.7, s);
      win(0.25, 1.35, by(0.8) + 0.3, by(0.8) + 0.74, s);
      win(1.45, 2.5, by(2) + 0.3, by(2) + 0.74, s);
      win(2.6, 3.4, by(3) + 0.32, by(3) + 0.72, s, true);
    }
    // raked front windows
    {
      const zA = CAB1 + 0.15, zB = CABF - 0.2, yA = topY(zA) - 0.12, yB = deckY(zB) + 0.42;
      for (const [xa, xb] of [[-0.95, -0.35], [-0.3, 0.3], [0.35, 0.95]]) {
        const fa = Math.min(1, cabW(zB) / 1.05);
        quadO(g, [xa * fa, yB, zB + 0.03], [xb * fa, yB, zB + 0.03], [xb, yA, zA + 0.03], [xa, yA, zA + 0.03], [0.32, 0.38, 0.42], [0, 0.6, 1]);
      }
    }
    // cabin top: grab rails, hatch, flybridge helm with windscreen, folded bimini, seats, radar arch, dome, antennas
    for (const s of [1, -1]) {
      const pts = [];
      for (let z = -1.3; z <= 2.4; z += 0.6) pts.push([s * (cabW(z) - 0.2), topY(z) + 0.2, z]);
      for (let k = 0; k < pts.length - 1; k++) tube(g, pts[k], pts[k + 1], 0.016, STEEL);
      for (const p of pts) tube(g, p, [p[0], p[1] - 0.12, p[2]], 0.014, STEEL);
    }
    g.box(M4.T(0, topY(2.45) + 0.12, 2.45), 0.62, 0.08, 0.55, SAGE);
    g.box(M4.T(0, topY(2.45) + 0.165, 2.45), 0.5, 0.012, 0.44, [0.3, 0.34, 0.36]);
    const RY0 = topY(0.5) + 0.08;
    // windscreen: aluminium frame, glass, raked back
    const wsZ = 1.15, wsH = 0.62, rake = 0.3;
    for (const [xa, xb] of [[-0.95, -0.32], [-0.32, 0.32], [0.32, 0.95]]) {
      quadO(g, [xa, RY0, wsZ], [xb, RY0, wsZ], [xb * 0.95, RY0 + wsH, wsZ - rake], [xa * 0.95, RY0 + wsH, wsZ - rake], [0.5, 0.58, 0.62], [0, 0.3, 1]);
      tube(g, [xa, RY0, wsZ], [xa * 0.95, RY0 + wsH, wsZ - rake], 0.02, ALU);
    }
    tube(g, [0.95, RY0, wsZ], [0.9, RY0 + wsH, wsZ - rake], 0.02, ALU);
    tube(g, [-0.95 * 0.95, RY0 + wsH, wsZ - rake], [0.95 * 0.95, RY0 + wsH, wsZ - rake], 0.02, ALU);
    for (const s of [1, -1]) {   // side screens
      quadO(g, [s * 0.95, RY0, wsZ], [s * 0.9, RY0 + wsH, wsZ - rake], [s * 0.92, RY0 + wsH * 0.8, -0.2], [s * 0.95, RY0, -0.35], [0.5, 0.58, 0.62], [s, 0, 0]);
      tube(g, [s * 0.9, RY0 + wsH, wsZ - rake], [s * 0.92, RY0 + wsH * 0.8, -0.2], 0.018, ALU);
      tube(g, [s * 0.95, RY0 + 0.02, -0.35], [s * 0.95, RY0 + 0.02, wsZ], 0.03, SAGE);
    }
    // folded bimini canvas on its frame behind the screen top, and the frame bows
    g.box(M4.ch(M4.T(0, RY0 + wsH + 0.1, wsZ - rake - 0.25), M4.RX(0.3)), 1.9, 0.14, 0.35, CANVAS);
    for (const s of [1, -1]) tube(g, [s * 0.92, RY0, -1.0], [s * 0.9, RY0 + wsH + 0.12, wsZ - rake - 0.3], 0.016, STEEL);
    // console + seats
    g.box(M4.T(0, RY0 + 0.32, 0.85), 1.5, 0.64, 0.36, [0.82, 0.83, 0.8]);
    g.box(M4.T(0, RY0 + 0.66, 0.85), 1.4, 0.05, 0.3, [0.18, 0.2, 0.22]);
    for (const s of [1, -1]) {
      g.box(M4.T(s * 0.62, RY0 + 0.22, -0.35), 0.46, 0.44, 0.46, SEAT);
      g.box(M4.ch(M4.T(s * 0.62, RY0 + 0.58, -0.58), M4.RX(-0.15)), 0.46, 0.4, 0.09, SEAT);
    }
    // radar arch: aluminium tubes from the roof forward of the helm, leaning aft to the dome platform
    const RF = topY(1.95) + 0.08, RT = RY0 + 2.0;
    for (const s of [1, -1]) {
      tube(g, [s * 0.32, RF, 1.95], [s * 0.14, RT, 0.55], 0.06, ALU);
      tube(g, [s * 0.32, RF, 1.95], [s * 0.36, RF - 0.02, 2.15], 0.06, ALU);
    }
    g.box(M4.T(0, RT + 0.03, 0.55), 0.5, 0.05, 0.42, ALU);
    g.cyl(M4.T(0, RT + 0.06, 0.55), 0.33, 0.33, 0.22, 20, [0.95, 0.95, 0.94]);
    g.sph(M4.ch(M4.T(0, RT + 0.28, 0.55), M4.S(1, 0.22, 1)), 0.33, 20, 6, [0.95, 0.95, 0.94]);
    g.box(M4.T(0, RT + 0.17, 0.885), 0.3, 0.07, 0.01, [0.2, 0.2, 0.22]);   // logo strip
    tube(g, [0.55, RY0, -0.8], [0.6, RY0 + 2.3, -0.95], 0.012, [0.95, 0.95, 0.95]);
    tube(g, [-0.62, topY(2.2), 2.2], [-0.66, topY(2.2) + 1.6, 1.85], 0.012, [0.95, 0.95, 0.95]);
    g.box(M4.T(0, RT + 0.4, 0.25), 0.06, 0.12, 0.06, [0.95, 0.95, 0.9]);   // masthead light
    // cockpit: white seat-back frames at the aft corners, teak bench along the transom
    for (const s of [1, -1]) {
      const x = s * (hbAt(-4.2) - 0.45);
      g.box(M4.T(x, 0.75, -3.95), 0.55, 0.5, 0.5, WHITE);
      g.box(M4.ch(M4.T(x, 1.28, -4.15), M4.RX(-0.25)), 0.55, 0.7, 0.09, WHITE);
      g.box(M4.ch(M4.T(x + s * 0.3, 1.45, -3.9), M4.RX(0)), 0.08, 0.08, 0.7, WHITE);
      g.box(M4.T(x, 1.02, -3.95), 0.5, 0.06, 0.46, [0.16, 0.2, 0.32]);
    }
    g.box(M4.T(0, 1.08, -4.3), 1.2, 0.06, 0.28, TEAK);
    g.box(M4.T(0, 0.8, -4.3), 0.1, 0.5, 0.1, TEAK);
    // guard rails along the side decks with stanchions, bow pulpit, stern rail
    for (const s of [1, -1]) {
      const sp = [];
      for (let z = -4.3; z <= 3.7; z += 0.85) sp.push([s * (hbAt(z) - 0.06), deckY(z), z]);
      for (const p of sp) tube(g, p, [p[0], p[1] + 0.62, p[2]], 0.014, STEEL);
      for (let k = 0; k < sp.length - 1; k++) {
        tube(g, [sp[k][0], sp[k][1] + 0.62, sp[k][2]], [sp[k + 1][0], sp[k + 1][1] + 0.62, sp[k + 1][2]], 0.016, STEEL);
        tube(g, [sp[k][0], sp[k][1] + 0.32, sp[k][2]], [sp[k + 1][0], sp[k + 1][1] + 0.32, sp[k + 1][2]], 0.007, STEEL);
      }
      // pulpit: around the bow
      const pp = [];
      for (let z = 3.7; z <= 5.05; z += 0.27) pp.push([s * Math.max(0.05, hbAt(z) - 0.08), deckY(z) + 0.7, z]);
      pp.push([0, deckY(5.1) + 0.7, 5.15]);
      for (let k = 0; k < pp.length - 1; k++) tube(g, pp[k], pp[k + 1], 0.017, STEEL);
      for (let k = 0; k < pp.length - 1; k += 2) tube(g, pp[k], [pp[k][0], deckY(pp[k][2]), pp[k][2]], 0.015, STEEL);
    }
    // anchor roller and cleats, bow ladder hanging over the stem
    g.box(M4.T(0, deckY(5.1) + 0.06, 5.15), 0.12, 0.1, 0.4, STEEL);
    for (const s of [1, -1]) {
      g.box(M4.T(s * 0.25, deckY(4.4) + 0.04, 4.4), 0.04, 0.05, 0.2, STEEL);
      g.box(M4.T(s * (hbAt(-4.2) - 0.08), deckY(-4.2) + 0.04, -4.2), 0.04, 0.05, 0.2, STEEL);
      tube(g, [s * 0.16, deckY(5.2) + 0.65, 5.3], [s * 0.16, -0.6, 5.5], 0.015, STEEL);
    }
    for (let k = 0; k < 5; k++) { const y = 0.95 - k * 0.32; g.box(M4.T(0, y, 5.3 + (0.95 - y) * 0.11), 0.3, 0.025, 0.07, TEAK); }
    // fenders stowed upright on the foredeck (white, blue caps) and a life ring
    const fz = [[0.62, 4.0], [0.25, 4.25], [-0.2, 4.25], [-0.58, 4.0]];
    fz.forEach(([x, z], k) => {
      const y = deckY(z) + 0.36 + (k % 2) * 0.12;
      g.cyl(M4.T(x, y, z), 0.13, 0.13, 0.55, 12, [0.92, 0.92, 0.9]);
      g.sph(M4.ch(M4.T(x, y + 0.29, z), M4.S(1, 0.7, 1)), 0.13, 12, 5, BLUE);
      g.sph(M4.ch(M4.T(x, y - 0.29, z), M4.S(1, 0.7, 1)), 0.13, 12, 5, BLUE);
    });
    for (let k = 0; k < 16; k++) {
      const a0 = k / 16 * Math.PI * 2, a1 = (k + 1) / 16 * Math.PI * 2, R = 0.3;
      tube(g, [0.95 + Math.cos(a0) * R * 0.2, deckY(3.7) + 0.55 + Math.sin(a0) * R, 3.7 + Math.cos(a0) * R],
        [0.95 + Math.cos(a1) * R * 0.2, deckY(3.7) + 0.55 + Math.sin(a1) * R, 3.7 + Math.cos(a1) * R], 0.05, [0.95, 0.95, 0.93]);
    }
    // twin outdrives under the transom, exhaust outlets on the hull sides near the stern
    for (const s of [1, -1]) {
      g.box(M4.T(s * 0.55, 0.0, -4.75), 0.3, 0.32, 0.35, DARK);
      g.box(M4.ch(M4.T(s * 0.55, -0.45, -4.85), M4.RX(0.08)), 0.12, 0.7, 0.22, DARK);
      g.cyl(M4.ch(M4.T(s * 0.55, -0.72, -5.02), M4.RX(Math.PI / 2)), 0.05, 0.05, 0.1, 8, [0.6, 0.55, 0.3]);
      for (const z of [-3.35, -2.6]) for (const dy of [-0.05, 0.05]) {
        g.cyl(M4.ch(M4.T(s * (hbAt(z) + 0.004), 0.62 + dy * 0, z + dy * 1.4), M4.RZ(Math.PI / 2)), 0.06, 0.06, 0.02, 10, [0.15, 0.15, 0.16]);
      }
    }
    return g;
  }

  // steering wheel (its own mesh so it can turn): local axis = z
  function wheelGeo() {
    const g = new Geo();
    for (let k = 0; k < 18; k++) {
      const a0 = k / 18 * Math.PI * 2, a1 = (k + 1) / 18 * Math.PI * 2, R = 0.2;
      tube(g, [Math.cos(a0) * R, Math.sin(a0) * R, 0], [Math.cos(a1) * R, Math.sin(a1) * R, 0], 0.016, [0.12, 0.12, 0.13]);
    }
    for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2 + Math.PI / 2; tube(g, [0, 0, 0], [Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0], 0.012, STEEL); }
    g.cyl(M4.ch(M4.T(0, 0, -0.05), M4.RX(Math.PI / 2)), 0.035, 0.035, 0.1, 8, STEEL);
    return g;
  }

  // throttle levers (one per engine) on the console: local pivot at the base
  function leverGeo() {
    const g = new Geo();
    tube(g, [0, 0, 0], [0, 0.16, 0], 0.012, STEEL);
    g.sph(M4.T(0, 0.17, 0), 0.025, 8, 5, [0.1, 0.1, 0.1]);
    return g;
  }

  // "Cheri" on the cabin side, "Coronet" on the topsides near the stern: canvas textures
  function nameTex(ENG) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = `rgb(${CREAM.map(v => Math.round(v * 255)).join(',')})`; x.fillRect(0, 0, 512, 128);
    x.fillStyle = '#1c2230'; x.font = 'italic 600 96px "Brush Script MT", "Segoe Script", cursive, Georgia'; x.textBaseline = 'middle';
    x.fillText('Cheri', 120, 66);
    x.fillStyle = `rgb(${WHITE.map(v => Math.round(v * 255)).join(',')})`; x.fillRect(0, 128, 512, 128);
    x.fillStyle = '#2a2f38'; x.font = 'italic 500 70px "Brush Script MT", "Segoe Script", cursive, Georgia';
    x.fillText('Coronet', 100, 194);
    return ENG.modelTex(c);
  }
  function nameGeo() {
    const g = new Geo();
    const deckY = z => sheerAt(z) + 0.005;
    // text reads bow->stern on starboard, stern->bow on port; v0/v1 pick the half of the texture
    const label = (x, za, zb, ya, yb, s, v0, v1) => {
      const P = [[x, ya, za], [x, ya, zb], [x, yb, zb], [x, yb, za]];
      if (s > 0) g.quad(P[3], P[2], P[1], P[0], [1, 1, 1], [[1, v0], [0, v0], [0, v1], [1, v1]]);
      else g.quad(P[0], P[1], P[2], P[3], [1, 1, 1], [[0, v1], [1, v1], [1, v0], [0, v0]]);
    };
    for (const s of [1, -1]) {
      const ya = deckY(-1) + 0.74;
      label(s * (cabW(-0.9) + 0.012), -1.6, -0.2, ya, ya + 0.2, s, 0, 0.5);
      label(s * (hbAt(-4) + 0.075), -4.35, -3.6, 0.6, 0.78, s, 0.5, 1);
    }
    return g;
  }

  let cache = null;
  function build(ENG) {
    if (cache) return cache;
    cache = {
      hull: ENG.mesh(hullGeo()), body: ENG.mesh(bodyGeo()), wheel: ENG.mesh(wheelGeo()), lever: ENG.mesh(leverGeo()),
      name: ENG.mesh(nameGeo()), nameTex: nameTex(ENG),
      helm: { wheel: [0, topY0() + 0.08 + 0.78, 0.72], seat: [0, topY0() + 0.08, -0.2], levers: [[0.42, topY0() + 0.08 + 0.69, 0.82], [0.52, topY0() + 0.08 + 0.69, 0.82]] },
    };
    return cache;
  }
  function topY0() { return ROOF + (0.5 - CAB0) * 0.012; }
  // draw at world matrix M; wheel turn in radians, throttles -0.4..1
  function draw(ENG, B, M, wheel = 0, thrL = 0, thrR = 0) {
    ENG.draw(B.hull, M, 7);
    ENG.draw(B.body, M, 7);
    ENG.draw(B.wheel, M4.ch(M, M4.T(...B.helm.wheel), M4.RX(-0.5), M4.RZ(-wheel)), 0);
    ENG.draw(B.lever, M4.ch(M, M4.T(...B.helm.levers[0]), M4.RX(thrL * 0.8)), 0);
    ENG.draw(B.lever, M4.ch(M, M4.T(...B.helm.levers[1]), M4.RX(thrR * 0.8)), 0);
    ENG.bindModelTex(B.nameTex);
    ENG.draw(B.name, M, 6);
  }
  return { build, draw, hbAt, sheerAt, LEN: 9.85, BEAM: 3.2 };
})();
