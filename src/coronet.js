// Coronet 32 Oceanfarer ("Cheri"): the owner's Fusion design (exported STL, baked by tools/bake_coronet.py into
// src/coronetdata.js) painted like the real boat in the owner's photo, plus the details the CAD leaves out:
// radar dome on the arch, fenders and life ring on the foredeck, bow ladder, antennas, the name and a wheel that turns.
// Local frame: +z bow, +x port, y = 0 at the waterline.
const CORONET = (() => {
  const WHITE = [0.97, 0.97, 0.95], STRIPE = [0.12, 0.13, 0.14], BOTTOM = [0.16, 0.2, 0.26];
  const SAGE = [0.66, 0.73, 0.65], CREAM = [0.92, 0.9, 0.82], GLASS = [0.62, 0.66, 0.68], CURTAIN = [0.97, 0.97, 0.95];
  const ALU = [0.6, 0.63, 0.66], STEEL = [0.84, 0.86, 0.88], TEAK = [0.55, 0.3, 0.16], CANVAS = [0.86, 0.86, 0.82];
  const SEAT = [0.34, 0.36, 0.38], BLUE = [0.1, 0.25, 0.75], DARK = [0.25, 0.26, 0.28];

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
    // text reads bow->stern on the port side (+x), stern->bow on starboard; v0/v1 pick the half of the texture
    const label = (x, za, zb, ya, yb, s, v0, v1) => {
      const P = [[x, ya, za], [x, ya, zb], [x, yb, zb], [x, yb, za]];
      if (s > 0) g.quad(P[3], P[2], P[1], P[0], [1, 1, 1], [[1, v0], [0, v0], [0, v1], [1, v1]]);
      else g.quad(P[0], P[1], P[2], P[3], [1, 1, 1], [[0, v1], [1, v1], [1, v0], [0, v0]]);
    };
    for (const s of [1, -1]) {
      label(s * 1.362, -1.75, -0.45, 1.63, 1.81, s, 0, 0.5);          // "Cheri" on the cabin side above the aft windows
      label(s * (DECK(-3.9)[1] + 0.01), -4.3, -3.55, 0.55, 0.73, s, 0.5, 1);   // Coronet logo near the stern
    }
    return g;
  }

  function cadMesh(ENG, D) {
    const dec = (b64, T) => { const bs = atob(b64), u = new Uint8Array(bs.length); for (let i = 0; i < bs.length; i++) u[i] = bs.charCodeAt(i); return new T(u.buffer); };
    const P = dec(D.pos, Int16Array), Nn = dec(D.nrm, Int8Array), C = dec(D.col, Uint8Array), I = dec(D.idx, D.i32 ? Uint32Array : Uint16Array);
    const pal = CORDATA.pal, d = new Float32Array(I.length * 11);
    for (let k = 0; k < I.length; k++) {
      const v = I[k], o = k * 11, c = pal[C[v]];
      d[o] = P[v * 3] / 1000; d[o + 1] = P[v * 3 + 1] / 1000; d[o + 2] = P[v * 3 + 2] / 1000;
      d[o + 3] = Nn[v * 3] / 127; d[o + 4] = Nn[v * 3 + 1] / 127; d[o + 5] = Nn[v * 3 + 2] / 127;
      d[o + 6] = c[0]; d[o + 7] = c[1]; d[o + 8] = c[2]; d[o + 9] = 0; d[o + 10] = 0;
    }
    return ENG.mesh({ d });
  }
  const DECK = z => { const S = CORDATA.sheer; for (let i = 0; i < S.length - 1; i++) if (z <= S[i + 1][0]) { const t = (z - S[i][0]) / (S[i + 1][0] - S[i][0]); return [S[i][1] + (S[i + 1][1] - S[i][1]) * t, S[i][2] + (S[i + 1][2] - S[i][2]) * t]; } return [S[S.length - 1][1], 0.1]; };
  // details the CAD model leaves out (game frame)
  function extrasGeo() {
    const g = new Geo();
    // dark rub rail just under the sheer and the black boot line at the waterline, as clean bands along the hull
    const S = CORDATA.sheer.map(r => r.slice()), BT = CORDATA.boot.map(b => b.slice());
    for (let k = 0; k < 3; k++) for (let i = 1; i < S.length - 1; i++) if (S[i][1] < (S[i - 1][1] + S[i + 1][1]) / 2 - 0.03) S[i][1] = (S[i - 1][1] + S[i + 1][1]) / 2;
    for (let i = 1; i < BT.length - 1; i++) if (BT[i][1] < 0.05 && BT[i - 1][1] > 0.05 && BT[i + 1][1] > 0.05) BT[i][1] = (BT[i - 1][1] + BT[i + 1][1]) / 2;
    if (BT[0][1] < 0.05) BT[0][1] = BT[1][1];
    for (const s of [1, -1]) for (let i = 0; i < S.length - 1; i++) {
      const [z0, y0, h0] = S[i], [z1, y1, h1] = S[i + 1];
      quadO(g, [s * (h0 + 0.012), y0 - 0.11, z0], [s * (h1 + 0.012), y1 - 0.11, z1], [s * (h1 + 0.012), y1 - 0.025, z1], [s * (h0 + 0.012), y0 - 0.025, z0], STRIPE, [s, 0, 0]);
      const b0 = BT[i][1], b1 = BT[i + 1][1];
      if (b0 > 0.05 && b1 > 0.05) quadO(g, [s * (b0 + 0.02), -0.03, z0], [s * (b1 + 0.02), -0.03, z1], [s * (b1 + 0.03), 0.06, z1], [s * (b0 + 0.03), 0.06, z0], STRIPE, [s, 0, 0]);
    }
    // Garmin radar dome on top of the arch
    g.box(M4.T(0, 2.86, 0.67), 0.3, 0.04, 0.3, ALU);
    g.cyl(M4.T(0, 2.99, 0.67), 0.33, 0.33, 0.22, 22, [0.96, 0.96, 0.95]);
    g.sph(M4.ch(M4.T(0, 3.1, 0.67), M4.S(1, 0.22, 1)), 0.33, 22, 6, [0.96, 0.96, 0.95]);
    g.box(M4.T(0, 3.0, 0.335), 0.3, 0.07, 0.01, [0.2, 0.2, 0.22]);
    // antennas
    tube(g, [-0.62, 1.86, -1.0], [-0.66, 4.0, -1.15], 0.012, [0.96, 0.96, 0.96]);
    tube(g, [0.55, 1.86, 1.6], [0.6, 3.4, 1.3], 0.012, [0.96, 0.96, 0.96]);
    // fenders stowed upright on the foredeck (white, blue caps) and a life ring on the pulpit
    [[0.62, 3.45], [0.22, 3.75], [-0.2, 3.75], [-0.6, 3.45]].forEach(([x, z], k) => {
      const y = DECK(z)[0] + 0.36 + (k % 2) * 0.12;
      g.cyl(M4.T(x, y, z), 0.13, 0.13, 0.55, 12, [0.94, 0.94, 0.92]);
      for (const s of [1, -1]) g.sph(M4.ch(M4.T(x, y + s * 0.29, z), M4.S(1, 0.7, 1)), 0.13, 12, 5, BLUE);
    });
    for (let k = 0; k < 16; k++) {
      const a0 = k / 16 * Math.PI * 2, a1 = (k + 1) / 16 * Math.PI * 2, R = 0.3, z0 = 3.0, x0 = -1.05, y0 = DECK(z0)[0] + 0.55;
      tube(g, [x0, y0 + Math.sin(a0) * R, z0 + Math.cos(a0) * R], [x0, y0 + Math.sin(a1) * R, z0 + Math.cos(a1) * R], 0.05, [0.95, 0.95, 0.93]);
    }
    // bow boarding ladder hanging over the stem (stainless with teak steps)
    for (const s of [1, -1]) tube(g, [s * 0.16, DECK(5.1)[0] + 0.55, 5.2], [s * 0.16, -0.6, 5.45], 0.015, STEEL);
    for (let k = 0; k < 5; k++) { const y = DECK(5.1)[0] - 0.05 - k * 0.32; g.box(M4.T(0, y, 5.2 + (DECK(5.1)[0] + 0.55 - y) * 0.1), 0.3, 0.025, 0.07, TEAK); }
    return g;
  }

  let cache = null;
  function build(ENG) {
    if (cache) return cache;
    cache = {
      gloss: cadMesh(ENG, CORDATA.gloss), matte: cadMesh(ENG, CORDATA.matte), extras: ENG.mesh(extrasGeo()),
      wheel: ENG.mesh(wheelGeo()), lever: ENG.mesh(leverGeo()), name: ENG.mesh(nameGeo()), nameTex: nameTex(ENG),
      // the flybridge helm is on the port side: seat, wheel and the two throttle levers on the console
      helm: { seat: [0.6, 1.95, -0.6], wheel: [0.6, 1.98, -0.06], levers: [[0.22, 2.25, 0.2], [0.32, 2.25, 0.2]] },
    };
    return cache;
  }
  // draw at world matrix M; wheel turn in radians, throttles -0.4..1
  function draw(ENG, B, M, wheel = 0, thrL = 0, thrR = 0) {
    ENG.draw(B.gloss, M, 7);
    ENG.draw(B.matte, M, 0);
    ENG.draw(B.extras, M, 7);
    ENG.draw(B.wheel, M4.ch(M, M4.T(...B.helm.wheel), M4.RX(-0.25), M4.RZ(-wheel)), 0);
    ENG.draw(B.lever, M4.ch(M, M4.T(...B.helm.levers[0]), M4.RX(thrL * 0.8)), 0);
    ENG.draw(B.lever, M4.ch(M, M4.T(...B.helm.levers[1]), M4.RX(thrR * 0.8)), 0);
    ENG.bindModelTex(B.nameTex);
    ENG.draw(B.name, M, 6);
  }
  return { build, draw, LEN: 9.75, BEAM: 3.26 };
})();
