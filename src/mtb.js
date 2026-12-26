// Minigame: mountain biking with Oskar at Borgen Outdoor in Värnamo (Alandsryd).
// Oskar loves mountain biking, and his favourite place is Borgen Outdoor, about an hour's drive from Bolmsö.
// He asks the elk along, picks it up by the barn up at Hjärtstorp in the red Ford with his fat bike on the rack,
// and the two of them drive off towards Värnamo (a short ride, seen from the back seat). At Borgen there are two tracks:
//  - Svarta SM-banan, the black SM track: a technical single track through the spruce forest with roots, a rock garden,
//    berms, a boardwalk over the bog and kickers. The elk runs it, and jumping on a kicker makes the elk do a backflip.
//  - The pump track: the elk rides a big skateboard with fat-bike tyres and gets speed by pumping, pushing down on the
//    backsides of the rollers and through the berms, exactly as you do with a bike.
// Both are races against Oskar on his fat bike, which is really hard to win, even for an elk.
const MTB = (() => {
  function create(ENG, o) {
    const timers = createActivityTimers();
    const { skyMesh, models, say, K } = o;
    const G = 9.81, TAU = Math.PI * 2;

    // ---------- helpers ----------
    const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
    function vnoise(x, y) {
      const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
      return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
    }
    const fbm = (x, y) => vnoise(x, y) * 0.55 + vnoise(x * 2.1 + 5, y * 2.1 + 9) * 0.3 + vnoise(x * 4.3 + 1, y * 4.3 + 3) * 0.15;
    const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
    const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
    let seed = 7771;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const $ = id => document.getElementById(id);
    const fmtT = window.fmt;
    const lsGet = k => { try { return +(localStorage.getItem(k) || 0) || 0; } catch (e) { return 0; } };   // private browsing can throw
    const best = { trail: lsGet('mtbBestTrail'), pump: lsGet('mtbBestPump3') };
    function saveBest(k, t) { if (!best[k] || t < best[k]) { best[k] = t; try { localStorage.setItem(k === 'trail' ? 'mtbBestTrail' : 'mtbBestPump3', t.toFixed(2)); } catch (e) {} return true; } return false; }

    // A cylinder from point a to point b (radius r1 at a, r2 at b)
    function tube(g, a, b, r1, r2, seg, col) {
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(d[0], d[1], d[2]) || 1e-6;
      const Y = d.map(v => v / L), ref = Math.abs(Y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      let X = [Y[1] * ref[2] - Y[2] * ref[1], Y[2] * ref[0] - Y[0] * ref[2], Y[0] * ref[1] - Y[1] * ref[0]];
      const xl = Math.hypot(X[0], X[1], X[2]); X = X.map(v => v / xl);
      const Z = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]];
      const M = new Float32Array([X[0], X[1], X[2], 0, Y[0], Y[1], Y[2], 0, Z[0], Z[1], Z[2], 0, a[0], a[1], a[2], 1]);
      g.cyl(M, r1, r2, L, seg, col);
    }
    // A torus around the local x axis (wheels): major radius R, tube radius r
    function torus(g, M, R, r, seg, ring, col) {
      const P = (i, j) => { const a = i / seg * TAU, b = j / ring * TAU, rr = R + Math.cos(b) * r; return [Math.sin(b) * r, Math.cos(a) * rr, Math.sin(a) * rr]; };
      const N = (i, j) => { const a = i / seg * TAU, b = j / ring * TAU; return [Math.sin(b), Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b)]; };
      const tn = n => { const v = [M[0] * n[0] + M[4] * n[1] + M[8] * n[2], M[1] * n[0] + M[5] * n[1] + M[9] * n[2], M[2] * n[0] + M[6] * n[1] + M[10] * n[2]]; const l = Math.hypot(v[0], v[1], v[2]) || 1; return v.map(x => x / l); };
      for (let i = 0; i < seg; i++) for (let j = 0; j < ring; j++) {
        const a = tp(M, P(i, j)), b = tp(M, P(i + 1, j)), c = tp(M, P(i + 1, j + 1)), d = tp(M, P(i, j + 1));
        const na = tn(N(i, j)), nb = tn(N(i + 1, j)), nc = tn(N(i + 1, j + 1)), nd = tn(N(i, j + 1));
        g.tri(a, c, b, col, [na, nc, nb]); g.tri(a, d, c, col, [na, nd, nc]);
      }
    }
    function quadN(g, a, b, c, d, na, nb, nc, nd, col) { g.tri(a, b, c, col, [na, nb, nc]); g.tri(a, c, d, col, [na, nc, nd]); }

    // ---------- paths: Catmull-Rom through control points, resampled at even arc length ----------
    function makePath(ctrl, closed, step) {
      const n = ctrl.length, dense = [];
      const P = i => closed ? ctrl[((i % n) + n) % n] : ctrl[clamp(i, 0, n - 1)];
      const segs = closed ? n : n - 1;
      for (let i = 0; i < segs; i++) {
        const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
        for (let k = 0; k < 24; k++) {
          const t = k / 24, t2 = t * t, t3 = t2 * t;
          dense.push([0, 1].map(c => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)));
        }
      }
      dense.push(closed ? dense[0].slice() : ctrl[n - 1].slice());
      const cum = [0];
      for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
      const Lt = cum[cum.length - 1], N = Math.max(2, Math.round(Lt / step)), ds = Lt / N, cnt = closed ? N : N + 1;
      const X = new Float32Array(cnt), Z = new Float32Array(cnt), H = new Float32Array(cnt), Kc = new Float32Array(cnt);
      let j = 1;
      for (let i = 0; i < cnt; i++) {
        const s = i * ds;
        while (j < cum.length - 1 && cum[j] < s) j++;
        const f = (s - cum[j - 1]) / ((cum[j] - cum[j - 1]) || 1);
        X[i] = dense[j - 1][0] + (dense[j][0] - dense[j - 1][0]) * f;
        Z[i] = dense[j - 1][1] + (dense[j][1] - dense[j - 1][1]) * f;
      }
      const idx = i => closed ? ((i % cnt) + cnt) % cnt : clamp(i, 0, cnt - 1);
      for (let i = 0; i < cnt; i++) { const a = idx(i - 1), b = idx(i + 1); H[i] = Math.atan2(X[b] - X[a], Z[b] - Z[a]); }
      const w = Math.max(1, Math.round(1.5 / ds));
      for (let i = 0; i < cnt; i++) { const a = idx(i - w), b = idx(i + w); Kc[i] = wrapA(H[b] - H[a]) / (((closed ? 2 * w : b - a) || 1) * ds); }
      return { X, Z, H, K: Kc, n: cnt, L: closed ? Lt : N * ds, ds, closed, idx };
    }
    function arrAt(p, A, s) {
      let u = s / p.ds;
      if (p.closed) u = ((u % p.n) + p.n) % p.n; else u = clamp(u, 0, p.n - 1);
      const i = Math.floor(u), f = u - i, j = p.closed ? (i + 1) % p.n : Math.min(p.n - 1, i + 1);
      return A[i] + (A[j] - A[i]) * f;
    }
    function at(p, s) {
      let u = s / p.ds;
      if (p.closed) u = ((u % p.n) + p.n) % p.n; else u = clamp(u, 0, p.n - 1);
      const i = Math.floor(u), f = u - i, j = p.closed ? (i + 1) % p.n : Math.min(p.n - 1, i + 1);
      return { x: p.X[i] + (p.X[j] - p.X[i]) * f, z: p.Z[i] + (p.Z[j] - p.Z[i]) * f, h: p.H[i] + wrapA(p.H[j] - p.H[i]) * f, k: p.K[i] + (p.K[j] - p.K[i]) * f, i };
    }
    // point at arc length s, lat metres to the left (lat > 0 is the path's left side, n = (cos h, -sin h))
    function off(p, s, lat) { const a = at(p, s); return [a.x + Math.cos(a.h) * lat, a.z - Math.sin(a.h) * lat, a.h]; }
    function locate(p, x, z, hint, win) {
      let bi = -1, bd = 1e18;
      for (let k = -win; k <= win; k++) {
        let i = hint + k;
        if (p.closed) i = ((i % p.n) + p.n) % p.n; else if (i < 0 || i >= p.n) continue;
        const dx = x - p.X[i], dz = z - p.Z[i], d = dx * dx + dz * dz;
        if (d < bd) { bd = d; bi = i; }
      }
      const tx = Math.sin(p.H[bi]), tz = Math.cos(p.H[bi]), dx = x - p.X[bi], dz = z - p.Z[bi];
      let s = bi * p.ds + dx * tx + dz * tz;
      if (p.closed) s = ((s % p.L) + p.L) % p.L;
      return { i: bi, s, lat: dx * tz - dz * tx, end: !p.closed && (s < 0 || s > p.L) };
    }
    // spatial hash of path samples, for meshes and scattering (finds the nearest point within about 12 m)
    function pathHash(p) {
      const C = 12, M = new Map();
      for (let i = 0; i < p.n; i += 2) { const k = Math.floor(p.X[i] / C) + ',' + Math.floor(p.Z[i] / C); if (!M.has(k)) M.set(k, []); M.get(k).push(i); }
      return (x, z) => {
        const cx = Math.floor(x / C), cz = Math.floor(z / C);
        let bi = -1, bd = 1e18;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
          const L = M.get((cx + a) + ',' + (cz + b)); if (!L) continue;
          for (const i of L) { const dx = x - p.X[i], dz = z - p.Z[i], d = dx * dx + dz * dz; if (d < bd) { bd = d; bi = i; } }
        }
        if (bi < 0) return null;
        const q = locate(p, x, z, bi, 3);
        if (q.end) { const e = q.s < 0 ? 0 : p.n - 1; q.lat = Math.hypot(x - p.X[e], z - p.Z[e]); }
        return q;
      };
    }
    // coarse distance-to-path raster (for what to build where)
    function distRaster(p, x0, z0, x1, z1, cell) {
      const nx = Math.ceil((x1 - x0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1, D = new Float32Array(nx * nz).fill(1e9);
      const pts = []; for (let i = 0; i < p.n; i += Math.max(1, Math.round(4 / p.ds))) pts.push([p.X[i], p.Z[i]]);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const x = x0 + i * cell, z = z0 + j * cell; let d = 1e18;
        for (const q of pts) { const dx = x - q[0], dz = z - q[1], e = dx * dx + dz * dz; if (e < d) d = e; }
        D[j * nx + i] = Math.sqrt(d);
      }
      return (x, z) => {
        const fx = clamp((x - x0) / cell, 0, nx - 1.001), fz = clamp((z - z0) / cell, 0, nz - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
        return (D[j * nx + i] * (1 - u) + D[j * nx + i + 1] * u) * (1 - v) + (D[(j + 1) * nx + i] * (1 - u) + D[(j + 1) * nx + i + 1] * u) * v;
      };
    }
    function smoothArr(A, r, closed) {
      const n = A.length, B = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let s = 0, w = 0;
        for (let k = -r; k <= r; k++) { let j = i + k; if (closed) j = ((j % n) + n) % n; else j = clamp(j, 0, n - 1); const ww = 1 - Math.abs(k) / (r + 1); s += A[j] * ww; w += ww; }
        B[i] = s / w;
      }
      return B;
    }
    // smooth height-field terrain: quads where keep(x, z) says so, vertex normals from the height function
    function terrainGeo(g, x0, z0, x1, z1, cell, hf, keep, colMat) {
      const nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell);
      const Hc = new Float32Array((nx + 1) * (nz + 1));
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) Hc[j * (nx + 1) + i] = hf(x0 + i * cell, z0 + j * cell);
      const Hg = (i, j) => Hc[clamp(j, 0, nz) * (nx + 1) + clamp(i, 0, nx)];
      const P = (i, j) => [x0 + i * cell, Hg(i, j), z0 + j * cell];
      const Nn = (i, j) => { const dx = Hg(i + 1, j) - Hg(i - 1, j), dz = Hg(i, j + 1) - Hg(i, j - 1), l = Math.hypot(dx, 2 * cell, dz); return [-dx / l, 2 * cell / l, -dz / l]; };
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const cx = x0 + (i + 0.5) * cell, cz = z0 + (j + 0.5) * cell;
        if (!keep(cx, cz)) continue;
        const cm = colMat(cx, cz, (Hg(i, j) + Hg(i + 1, j + 1)) / 2, Math.abs(Hg(i + 1, j + 1) - Hg(i, j)) / cell);
        g.mat = cm[1];
        quadN(g, P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), Nn(i, j), Nn(i, j + 1), Nn(i + 1, j + 1), Nn(i + 1, j), cm[0]);
      }
      g.mat = -1;
    }
    // ribbon along a path: lats (increasing), yf(i, lat) height, band(k) -> [col, mat] for the strip between lats k and k+1
    function ribbonGeo(g, p, i0, i1, lats, yf, band, colJit) {
      const pt = (i, lat) => { const ii = p.idx(i), c = Math.cos(p.H[ii]), s = Math.sin(p.H[ii]); return [p.X[ii] + c * lat, yf(ii, lat), p.Z[ii] - s * lat]; };
      const nrm = (i, lat) => {
        const a = pt(i + 1, lat), b = pt(i - 1, lat), c = pt(i, lat + 0.15), d = pt(i, lat - 0.15);
        const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
        let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        if (n[1] < 0) n = n.map(x => -x);
        const l = Math.hypot(n[0], n[1], n[2]) || 1; return n.map(x => x / l);
      };
      for (let i = i0; i < i1; i++) {
        for (let k = 0; k < lats.length - 1; k++) {
          const [col, mat] = band(k, i);
          g.mat = mat;
          const j = colJit ? colJit(i, k) : 1, cc = [col[0] * j, col[1] * j, col[2] * j];
          quadN(g, pt(i, lats[k]), pt(i + 1, lats[k]), pt(i + 1, lats[k + 1]), pt(i, lats[k + 1]),
            nrm(i, lats[k]), nrm(i + 1, lats[k]), nrm(i + 1, lats[k + 1]), nrm(i, lats[k + 1]), cc);
        }
      }
      g.mat = -1;
    }

    // ---------- sign texture atlas (8 rows), drawn with the textured-model shader ----------
    const SIGNS = ['START · SVARTA SM-BANAN', 'MÅL', 'HOPP!', 'STENPARTI', 'BORGEN OUTDOOR', 'PUMPTRACK', 'Värnamo 42', 'Borgenstugan'];
    const SIGN_COL = [['#141414', '#ffffff'], ['#ffffff', '#111111'], ['#f39a1e', '#111111'], ['#ffd23a', '#111111'], ['#1f4d2b', '#ffffff'], ['#1d5fa8', '#ffffff'], ['#1d5fa8', '#ffffff'], ['#5a3a22', '#ffffff']];
    let signTex = null;
    function signTexture() {
      if (signTex) return signTex;
      const c = document.createElement('canvas'); c.width = 1024; c.height = 1024;
      const x = c.getContext('2d');
      SIGNS.forEach((t, r) => {
        const [bg, fg] = SIGN_COL[r], y0 = r * 128;
        x.fillStyle = bg; x.fillRect(0, y0, 1024, 128);
        if (r === 1) { for (let k = 0; k < 32; k++) for (let q = 0; q < 4; q++) { if ((k + q) % 2) { x.fillStyle = '#111'; x.fillRect(k * 32, y0 + q * 32, 32, 32); } } x.fillStyle = 'rgba(255,255,255,.92)'; x.fillRect(352, y0 + 14, 320, 100); }
        x.strokeStyle = fg; x.lineWidth = 8; x.strokeRect(8, y0 + 8, 1008, 112);
        x.fillStyle = r === 1 ? '#111' : fg; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.font = '900 ' + (t.length > 14 ? 64 : 84) + 'px system-ui,-apple-system,Segoe UI,sans-serif';
        x.fillText(t, 512, y0 + 68);
      });
      signTex = ENG.modelTex(c);
      return signTex;
    }
    // a flat sign panel facing local +z, w × h, bottom at y = 0, showing atlas row r (front only; a dark back panel)
    function signGeo(g, M, w, h, r) {
      const v0 = r / 8 + 0.002, v1 = (r + 1) / 8 - 0.002;
      const P = [[-w / 2, 0, 0.03], [w / 2, 0, 0.03], [w / 2, h, 0.03], [-w / 2, h, 0.03]].map(q => tp(M, q));
      g.quad(P[0], P[1], P[2], P[3], [1, 1, 1], [[0, v1], [1, v1], [1, v0], [0, v0]]);
    }
    function signBack(g, M, w, h) { g.box(M4.ch(M, M4.T(0, h / 2, 0)), w + 0.04, h + 0.04, 0.05, [0.2, 0.2, 0.2]); }

    // ---------- Oskar's fat bike (orange frame, 4.5" tyres) ----------
    const ORANGE = [0.95, 0.42, 0.07], BLK = [0.05, 0.05, 0.055], RUB = [0.075, 0.072, 0.07], ALU = [0.7, 0.71, 0.73];
    const WHEEL_R = 0.365;
    const wheelMs = (() => {
      const g = new Geo();
      torus(g, M4.id(), 0.3, 0.065, 30, 8, RUB);                                  // fat tyre
      for (let k = 0; k < 30; k++) {                                              // knobs
        const a = k / 30 * TAU;
        for (const sx of [-0.035, 0.035]) g.box(M4.ch(M4.RX(-a), M4.T(sx, 0.362, 0)), 0.03, 0.014, 0.035, RUB);
      }
      torus(g, M4.id(), 0.255, 0.03, 26, 6, BLK);                                 // wide rim
      g.cyl(M4.ch(M4.RZ(Math.PI / 2), M4.T(0, -0.06, 0)), 0.035, 0.035, 0.12, 10, ALU);   // hub
      for (let k = 0; k < 16; k++) { const a = k / 16 * TAU, sx = k % 2 ? 0.045 : -0.045; tube(g, [sx, Math.cos(a) * 0.03, Math.sin(a) * 0.03], [sx * 0.3, Math.cos(a + 0.4) * 0.24, Math.sin(a + 0.4) * 0.24], 0.004, 0.004, 3, ALU); }
      return ENG.mesh(g);
    })();
    const frameMs = (() => {
      const g = new Geo();
      const RA = [0, WHEEL_R, -0.56], BB = [0, 0.33, -0.1], SC = [0, 0.8, -0.27], HT = [0, 0.88, 0.37], HB = [0, 0.73, 0.43], FA = [0, WHEEL_R, 0.6];
      tube(g, SC, HT, 0.026, 0.026, 8, ORANGE); tube(g, BB, HB, 0.033, 0.03, 8, ORANGE); tube(g, BB, SC, 0.026, 0.026, 8, ORANGE);
      tube(g, HB, HT, 0.03, 0.03, 8, ORANGE);
      for (const sx of [-1, 1]) {
        tube(g, [sx * 0.03, BB[1], BB[2]], [sx * 0.085, RA[1], RA[2]], 0.014, 0.012, 6, ORANGE);
        tube(g, [sx * 0.02, SC[1] - 0.02, SC[2]], [sx * 0.085, RA[1], RA[2]], 0.012, 0.011, 6, ORANGE);
        tube(g, [sx * 0.05, HB[1], HB[2]], [sx * 0.085, FA[1], FA[2]], 0.018, 0.014, 6, ORANGE);
      }
      tube(g, SC, [0, 0.9, -0.31], 0.015, 0.015, 6, BLK);
      g.box(M4.ch(M4.T(0, 0.915, -0.32), M4.RX(0.05)), 0.14, 0.05, 0.27, BLK);   // saddle
      tube(g, HT, [0, 0.95, 0.45], 0.018, 0.018, 6, BLK);                       // stem
      tube(g, [-0.37, 0.965, 0.47], [0.37, 0.965, 0.47], 0.012, 0.012, 6, BLK); // bar
      for (const sx of [-1, 1]) tube(g, [sx * 0.37, 0.965, 0.47], [sx * 0.28, 0.965, 0.47], 0.02, 0.02, 6, [0.15, 0.15, 0.15]);
      return ENG.mesh(g);
    })();
    const crankMs = (() => {
      const g = new Geo();
      g.cyl(M4.ch(M4.RZ(Math.PI / 2), M4.T(0, -0.1, 0)), 0.1, 0.1, 0.012, 18, [0.25, 0.25, 0.27]);   // chainring (right side)
      for (const s of [-1, 1]) {
        g.box(M4.T(s * 0.11, -s * 0.085, 0), 0.02, 0.17, 0.03, BLK);
        g.box(M4.T(s * 0.16, -s * 0.17, 0), 0.1, 0.02, 0.09, BLK);
      }
      return ENG.mesh(g);
    })();
    function drawBike(M, wheelA, crankA, eye) {
      ENG.draw(frameMs, M, 7);
      ENG.draw(wheelMs, M4.ch(M, M4.T(0, WHEEL_R, -0.56), M4.RX(wheelA)));
      ENG.draw(wheelMs, M4.ch(M, M4.T(0, WHEEL_R, 0.6), M4.RX(wheelA)));
      ENG.draw(crankMs, M4.ch(M, M4.T(0, 0.33, -0.1), M4.RX(crankA)));
    }
    // ---------- the elk's big skateboard with fat-bike wheels ----------
    const BOARD_Y = 0.5;   // deck top above the ground
    const boardMs = (() => {
      const g = new Geo(), WD = [0.62, 0.43, 0.24];
      g.mat = ENG.MAT.WOOD;
      g.box(M4.T(0, 0.45, 0), 0.62, 0.05, 1.9, WD);
      for (const s of [-1, 1]) g.box(M4.ch(M4.T(0, 0.45, s * 0.95), M4.RX(s * -0.3), M4.T(0, 0.04, s * 0.18)), 0.6, 0.05, 0.4, WD);
      g.mat = -1;
      g.box(M4.T(0, 0.478, 0), 0.6, 0.008, 1.86, [0.07, 0.07, 0.075]);                          // grip tape
      for (const s of [-1, 1]) {
        g.box(M4.T(0, 0.37, s * 0.72), 0.16, 0.1, 0.12, ALU);                                    // trucks
        g.box(M4.T(0, 0.3, s * 0.72), 0.78, 0.04, 0.05, ALU);
      }
      return ENG.mesh(g);
    })();
    function drawBoard(M, wheelA) {
      ENG.draw(boardMs, M, 0);
      for (const sx of [-0.46, 0.46]) for (const sz of [-0.72, 0.72]) ENG.draw(wheelMs, M4.ch(M, M4.T(sx, 0.3, sz), M4.RX(wheelA), M4.S(0.82, 0.82, 0.82)));
    }

    // ---------- people: Oskar ----------
    const OSK = o.oskar || { c: { shirt: [0.95, 0.5, 0.1], trousers: [0.1, 0.1, 0.12], hair: [0.3, 0.22, 0.15], hairStyle: 'short', helmet: [0.95, 0.95, 0.95], sleeves: 'short' }, s: 1.03 };
    let oskBike, oskCar;
    function drawOskarOnBike(r, eye, shadow) {
      oskBike ??= HUMAN.make(OSK.c);
      // r: {x, y, z, h, pitch, roll, wheel, crank, stand, lean}
      const B = M4.ch(M4.T(r.x, r.y, r.z), M4.RY(r.h), M4.RX(-r.pitch), M4.RZ(r.roll || 0));
      drawBike(B, r.wheel, r.crank, eye);
      const s = OSK.s, stand = r.stand || 0;
      // seated on the saddle (top at 0.94 m, 0.32 m behind the middle), rising off it when standing on the pedals,
      // feet on the pedals (bottom bracket and cranks as in crankMs)
      const bike = { seat: [0.94 + stand * 0.16, -0.32 - stand * 0.05], bb: [0.33, -0.1], r: 0.17, s };
      if (!shadow) HUMAN.update(oskBike, { dt: r.dt || 0.016, clip: 'sit', fn: (P, J) => HUMAN.ride(P, J, { h: oskBike, bar: 'flat', crank: r.crank, stand, lean: ((r.lean || 0.45) - 0.45) * 0.5, bike }) });
      HUMAN.draw(oskBike, M4.ch(B, HUMAN.seatAt(bike.seat[0], bike.seat[1], s), M4.S(s, s, s)), Math.hypot(eye[0] - r.x, eye[2] - r.z), shadow);
    }

    // the elk: the game's own skinned elk, posed for running, flying through a backflip, or standing on the board
    let elkSkinned = false;
    function drawElkAt(M, st) { o.drawElk(M, st, !elkSkinned); elkSkinned = true; }

    // ================================================================================================
    // Car ride: the red Ford with the fat bike on the rack, from Bolmsö towards Värnamo
    // ================================================================================================
    let DRV = null;
    function buildDrive() {
      const p = makePath([[0, -60], [0, 0], [12, 90], [-8, 180], [6, 270], [30, 360], [24, 470], [-5, 560], [0, 660]], false, 1);
      const nat = (x, z) => (fbm(x * 0.006 + 2, z * 0.006) - 0.5) * 18;
      const ph = pathHash(p);
      const road = new Float32Array(p.n);
      for (let i = 0; i < p.n; i++) road[i] = nat(p.X[i], p.Z[i]);
      const roadY = smoothArr(smoothArr(road, 30, false), 30, false);
      const field = (x, z) => fbm(x * 0.008 + 11, z * 0.008 + 4) > 0.56;
      const ground = (x, z) => {
        const q = ph(x, z), n0 = nat(x, z);
        if (!q) return n0;
        const ry = arrAt(p, roadY, clamp(q.s, 0, p.L));
        return ry + (n0 - ry) * sstep(5, 16, Math.abs(q.lat)) - 0.15 * (1 - sstep(3.4, 5, Math.abs(q.lat)));
      };
      const g = new Geo();
      const dist = distRaster(p, -260, -300, 300, 920, 8);
      terrainGeo(g, -260, -300, 300, 920, 4, ground, (x, z) => dist(x, z) < 240, (x, z, y) => {
        if (field(x, z) && dist(x, z) > 7) { const n = fbm(x * 0.05, z * 0.05); return [[0.62 + n * 0.1, 0.56 + n * 0.08, 0.3], ENG.MAT.FIELD]; }
        const n = fbm(x * 0.07, z * 0.07);
        return dist(x, z) < 9 ? [[0.36 + n * 0.08, 0.48 + n * 0.08, 0.22], ENG.MAT.GRASS] : [[0.34 + n * 0.08, 0.32 + n * 0.06, 0.2], ENG.MAT.FOREST];
      });
      // asphalt with white edge lines and a dashed centre line
      const yR = (i, lat) => roadY[i] + 0.04 - Math.abs(lat) * 0.012;
      ribbonGeo(g, p, 0, p.n - 1, [-4.6, -3.4, -3.2, -3.05, -0.06, 0.06, 3.05, 3.2, 3.4, 4.6], yR, (k, i) => {
        if (k === 0 || k === 8) return [[0.42, 0.4, 0.33], ENG.MAT.GRAVEL];
        if (k === 1 || k === 7) return [[0.86, 0.86, 0.84], -1];
        if (k === 4) return Math.floor(i / 3) % 3 === 0 ? [[0.86, 0.86, 0.84], -1] : [[0.27, 0.27, 0.28], ENG.MAT.ASPHALT];
        return [[0.27, 0.27, 0.28], ENG.MAT.ASPHALT];
      });
      // a few red farmhouses and barns out in the fields, and the road sign
      for (let k = 0; k < 9; k++) {
        const s = 40 + k * 70, side = k % 2 ? 1 : -1, [x, z, h] = off(p, s, side * (28 + hash(k, 3) * 30));
        if (!field(x, z)) continue;
        const y = ground(x, z), M = M4.ch(M4.T(x, y - 0.2, z), M4.RY(h + (hash(k, 4) - 0.5)));
        const barn = hash(k, 5) > 0.5, w = barn ? 14 : 9, d = barn ? 7 : 6.5, hh = barn ? 4.2 : 4.6;
        g.mat = ENG.MAT.WOOD; g.box(M4.ch(M, M4.T(0, hh / 2, 0)), w, hh, d, [0.55, 0.12, 0.09]); g.mat = ENG.MAT.ROOF;
        g.roof(M4.ch(M, M4.T(0, hh, 0)), w + 0.5, d + 0.6, barn ? 2.6 : 2.4, barn ? [0.25, 0.24, 0.23] : [0.18, 0.18, 0.2]); g.mat = -1;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(M4.ch(M, M4.T(sx * w / 2, hh / 2, sz * d / 2)), 0.2, hh, 0.2, [0.93, 0.92, 0.88]);
        if (!barn) for (const sx of [-0.28, 0.28]) { g.box(M4.ch(M, M4.T(sx * w, hh * 0.5, d / 2 + 0.02)), 1.1, 1.2, 0.06, [0.93, 0.92, 0.88]); g.box(M4.ch(M, M4.T(sx * w, hh * 0.5, d / 2 + 0.05)), 0.9, 1.0, 0.04, [0.15, 0.2, 0.25]); }
      }
      const [sx0, sz0, sh0] = off(p, 232, -5.6);
      const SM = M4.ch(M4.T(sx0, arrAt(p, roadY, 232), sz0), M4.RY(sh0 + Math.PI));
      for (const px of [-0.9, 0.9]) g.cyl(M4.ch(SM, M4.T(px, 0, -0.05)), 0.05, 0.05, 2.4, 6, [0.6, 0.6, 0.62]);
      signBack(g, M4.ch(SM, M4.T(0, 1.6, -0.1)), 2.6, 0.75);
      const mesh = ENG.mesh(g);
      const sg = new Geo(); signGeo(sg, M4.ch(SM, M4.T(0, 1.6, -0.1)), 2.6, 0.75, 6);
      const signMs = ENG.mesh(sg);
      // the forest along the road (spruce, pine and birch), with gaps for the fields
      const inst = [[], [], []];
      for (let z = -280; z < 900; z += 5) for (let x = -250; x < 290; x += 5) {
        const jx = x + (hash(x, z) - 0.5) * 4.5, jz = z + (hash(z, x) - 0.5) * 4.5, d = dist(jx, jz);
        if (d < 7.5 || d > 230 || field(jx, jz) || hash(jx * 0.7, jz) > (d < 60 ? 0.62 : 0.4)) continue;
        const r = hash(jx, jz * 1.3), sp = r < 0.55 ? 0 : r < 0.8 ? 1 : 2, v = 0.85 + hash(jz, jx) * 0.25;
        inst[sp].push([jx, ground(jx, jz) - 0.15, jz, 0.85 + hash(x * 1.1, z) * 0.6, v, v, v, hash(x, z * 0.3) * TAU]);
      }
      const trees = [ENG.buildInstanced(models.trees.spruce, inst[0], 60), ENG.buildInstanced(models.trees.pine, inst[1], 60), ENG.buildInstanced(models.trees.birch, inst[2], 60)];
      DRV = { p, roadY, ground, mesh, signMs, trees };
    }
    // the inside of the Ford: dashboard, seats, pillars and roof with an open sunroof (an elk needs room for its antlers)
    const cabinMs = (() => {
      const g = new Geo(), DK = [0.11, 0.11, 0.12], GR = [0.32, 0.32, 0.34], HL = [0.62, 0.6, 0.56], RED = [0.68, 0.07, 0.06];
      g.box(M4.T(0, 0.92, 1.28), 1.66, 0.3, 0.5, DK);                                 // dashboard
      g.box(M4.ch(M4.T(0, 1.08, 1.22), M4.RX(-0.25)), 1.6, 0.04, 0.42, [0.08, 0.08, 0.09]);
      g.box(M4.T(0.37, 1.1, 1.08), 0.3, 0.12, 0.05, [0.03, 0.05, 0.06]);               // instrument cluster
      g.box(M4.T(0, 0.62, 0.55), 0.24, 0.3, 1.0, DK);                                 // centre console
      g.box(M4.ch(M4.T(0, 1.0, 1.46), M4.RX(0)), 1.7, 0.06, 0.1, DK);                 // scuttle
      g.box(M4.T(0, 0.78, 2.05), 1.76, 0.12, 1.1, RED);                                // bonnet
      for (const s of [-1, 1]) {
        tube(g, [s * 0.78, 1.0, 1.46], [s * 0.7, 1.6, 0.7], 0.045, 0.04, 6, DK);      // A-pillars
        g.box(M4.T(s * 0.8, 1.27, -0.15), 0.08, 0.7, 0.12, DK);                        // B-pillars
        g.box(M4.T(s * 0.84, 0.66, 0.3), 0.06, 0.6, 2.4, GR);                          // door panels
        g.box(M4.T(s * 0.82, 0.94, 0.3), 0.1, 0.05, 2.4, DK);                          // window sills
        // front seats (backrest leaning back a little) and the driver's headrest
        g.box(M4.ch(M4.T(s * 0.37, 0.8, -0.02), M4.RX(-0.16)), 0.52, 0.6, 0.12, [0.18, 0.18, 0.2]);
        g.box(M4.T(s * 0.37, 0.48, 0.25), 0.52, 0.14, 0.52, [0.18, 0.18, 0.2]);
      }
      // roof: headliner with a hole above the passenger seat
      g.box(M4.T(0.4, 1.62, -0.25), 0.8, 0.05, 1.9, HL);
      g.box(M4.T(-0.4, 1.62, 0.64), 0.8, 0.05, 0.12, HL);
      g.box(M4.T(-0.4, 1.62, -0.9), 0.8, 0.05, 0.6, HL);
      g.box(M4.T(-0.77, 1.62, 0.0), 0.06, 0.05, 1.2, HL);
      g.box(M4.T(0.4, 1.65, -0.25), 0.84, 0.03, 1.95, RED);
      g.box(M4.T(0, 1.5, 0.68), 0.22, 0.07, 0.03, DK);                                 // rear-view mirror
      // steering wheel
      const W = M4.ch(M4.T(0.37, 1.02, 0.92), M4.RX(-1.1));
      for (let k = 0; k < 18; k++) { const a = k / 18 * TAU, b = (k + 1) / 18 * TAU; tube(g, tp(W, [Math.cos(a) * 0.19, 0, Math.sin(a) * 0.19]), tp(W, [Math.cos(b) * 0.19, 0, Math.sin(b) * 0.19]), 0.02, 0.02, 5, [0.06, 0.06, 0.06]); }
      tube(g, tp(W, [0, 0, 0]), [0.37, 0.95, 1.12], 0.03, 0.03, 6, DK);
      return ENG.mesh(g);
    })();
    // bike rack on the tow bar and the bike on it (also drawn on Bolmsö)
    const rackMs = (() => {
      const g = new Geo();
      g.box(M4.T(0, 0.42, -2.45), 0.08, 0.08, 0.5, BLK);
      g.box(M4.T(0, 0.46, -2.72), 1.5, 0.05, 0.16, BLK);
      g.box(M4.T(0, 0.85, -2.72), 0.05, 0.8, 0.05, BLK);
      return ENG.mesh(g);
    })();
    function drawFord(M, bike, eye, shadow = false, roll = 0) {
      if (o.ford) FAMILY_CARS.draw(ENG, o.ford, M, eye, roll, shadow);
      ENG.draw(rackMs, M);
      if (bike) drawBike(M4.ch(M, M4.T(0, 0.47, -2.72), M4.RY(Math.PI / 2)), 0, 0.7, eye);
    }
    const drv = { t: 0, dur: 12 };
    function driveFrame(dt, w, h, T) {
      if (!DRV) buildDrive();
      oskCar ??= HUMAN.make({ ...OSK.c, helmet: null });
      drv.t += dt;
      const p = DRV.p, t = drv.t;
      const s = 30 + t * 23, A = at(p, s), cx = A.x + Math.cos(A.h) * -1.6, cz = A.z - Math.sin(A.h) * -1.6;   // keep right
      const cy = arrAt(p, DRV.roadY, s) + 0.04, bump = Math.sin(t * 9) * 0.006 + Math.sin(t * 23) * 0.003;
      const pitch = Math.atan2(arrAt(p, DRV.roadY, s + 2) - arrAt(p, DRV.roadY, s - 2), 4);
      const CM = M4.ch(M4.T(cx, cy + bump, cz), M4.RY(A.h), M4.RX(-pitch), M4.RZ(-A.k * 3));
      let eye, tgt, inside = t > 3.2;
      if (!inside) {   // first a look from the verge as the Ford drives by, the bike on the back and antlers out of the sunroof
        const [ex, ez] = off(p, 108, -6.5);
        eye = [ex, DRV.ground(ex, ez) + 1.5, ez]; tgt = [cx, cy + 1.1, cz];
      } else {
        eye = tp(CM, [0.02, 1.4, -1.0]); tgt = tp(CM, [0.0, 1.22, 6]);
        if (window.__mtbCarCam) { eye = tp(CM, window.__mtbCarCam[0]); tgt = tp(CM, window.__mtbCarCam[1]); }   // test hook
      }
      elkSkinned = false;
      const scene = shadow => {
        ENG.draw(DRV.mesh, M4.id(), 0);
        if (!inside) drawFord(CM, true, eye, shadow, s); else ENG.draw(cabinMs, CM);
        // Oskar driving, on the left; the elk in the passenger seat with its head up through the sunroof
        // (from outside he sits lower and the elk higher and further back, to fit under the Kuga's roof and in its sunroof)
        HUMAN.draw(oskCar, M4.ch(CM, inside ? M4.mul(M4.T(0.37, 0, 0), HUMAN.seatAt(0.56, 0.2, OSK.s)) : M4.T(0.37, 0.3 - 0.5 * OSK.s, 0.08), M4.S(OSK.s, OSK.s, OSK.s)), 2, shadow);
        o.drawElkSeated(M4.ch(CM, M4.T(-0.36, inside ? 0.5 : 0.72, inside ? 0 : -0.62), M4.S(0.74, 0.74, 0.74)), 0, !elkSkinned); elkSkinned = true;
      };
      HUMAN.update(oskCar, { dt, clip: 'sit', fn: (P, J) => { for (const [sd, sg] of [['l', 1], ['r', -1]]) { HUMAN.rx(P, J['upperarm_' + sd], 1.4); HUMAN.rz(P, J['upperarm_' + sd], sg * 0.2); HUMAN.rx(P, J['lowerarm_' + sd], -0.95); }   // hands on the wheel
         HUMAN.ry(P, J.head || J.neck_01, Math.sin(t * 0.7) * 0.25 - 0.1); } });
      if (ENG.shadowsEnabled() && ENG.beginShadow([cx, cy, cz])) { scene(true); for (const tb of DRV.trees) ENG.drawInstanced(tb, eye, 0, 1, 200, 0, false); ENG.endShadow(); }
      ENG.beginFrame(w, h, eye, tgt, T, { elkPos: [cx, cy + 1, cz], spotOn: 0, fogNear: 160, fogFar: 900, fov: inside ? 1.2 : 0.75 });
      ENG.setBlend(false, false, false); ENG.setCull(false); ENG.draw(skyMesh, M4.T(eye[0], 0, eye[2]), 3); ENG.setCull(true); ENG.setBlend(false, false, true);
      scene(false);
      ENG.bindModelTex(signTexture()); ENG.draw(DRV.signMs, M4.id(), 6);
      const fl = Math.hypot(tgt[0] - eye[0], tgt[2] - eye[2]) || 1, f = [(tgt[0] - eye[0]) / fl, (tgt[2] - eye[2]) / fl];
      for (const tb of DRV.trees) ENG.drawInstanced(tb, eye, f[0], f[1], 700, 0.4, false);
      if (ENG.xmas && window.__drawSnow) window.__drawSnow(eye);
      ENG.flushGlow();
      const cap = t < 3.2 ? 'Oskar och älgen kör iväg från Bolmsö, med fatbiken på cykelhållaren…'
        : t < 7.6 ? 'Oskar: "Spänn fast dig, älgen! Det är ungefär en timme till Värnamo."'
        : 'Oskar: "Borgen Outdoor i Alandsryd. Där har de grymma stigar, och en pumptrack!"';
      const ce = $('mh-cap'); ce.style.display = 'block'; ce.innerHTML = cap + '<small>' + (document.body.classList.contains('pad') ? 'Tryck A' : 'Tryck mellanslag eller tryck på skärmen') + ' för att hoppa fram</small>';
      // skipping needs a fresh press: the jump that got the elk into the car (or its key repeat) must not skip the drive
      const skipDown = K.Space || K.Enter || TB.skip;
      if (!skipDown) drv.armed = true;
      if (drv.armed && skipDown && t > 1.5) drv.t = Math.max(drv.t, drv.dur);
      if (t > drv.dur && !st.leaving) { ce.style.display = 'none'; toVarnamo(); }
    }

    // ================================================================================================
    // Svarta SM-banan: the technical single track through the spruce forest
    // ================================================================================================
    let TR = null;
    const TW = 1.5;   // trail tread width
    function buildTrail() {
      if (window.__mtbTune) { ELK_GRIP = window.__mtbTune.g; OSK_TRAIL.vmax = window.__mtbTune.ov; OSK_TRAIL.grip = window.__mtbTune.og; }   // test hook
      const ctrl = [[0, 0], [5, 28], [-8, 58], [-28, 76], [-27, 104], [-2, 122], [27, 134], [41, 162], [28, 192], [2, 207], [-19, 232], [-17, 266],
        [8, 290], [38, 300], [60, 324], [54, 358], [26, 377], [3, 405], [-6, 440], [10, 474], [38, 488], [56, 516], [44, 550], [16, 565], [-14, 580],
        [-33, 608], [-29, 642], [-5, 666], [24, 676], [44, 704], [40, 738], [16, 762], [2, 790], [6, 826], [14, 860]];
      const p = makePath(ctrl, false, 0.6), n = p.n, L = p.L;
      const nat = (x, z) => 64 - z * 0.052 + (fbm(x * 0.011 + 3, z * 0.011) - 0.5) * 16 + (vnoise(x * 0.07, z * 0.07) - 0.5) * 1.3;
      const raw = new Float32Array(n);
      for (let i = 0; i < n; i++) raw[i] = nat(p.X[i], p.Z[i]);
      const base = smoothArr(smoothArr(raw, 22, false), 22, false);
      const sOf = i => i * p.ds, iOf = s => clamp(Math.round(s / p.ds), 0, n - 1);
      const maxK = (s0, s1) => { let m = 0; for (let i = iOf(s0); i <= iOf(s1); i++) m = Math.max(m, Math.abs(p.K[i])); return m; };
      // features along the trail: kickers on the straighter bits, two rock gardens and a boardwalk over a bog
      const kicks = [], rocks = [], bridge = [];
      for (let s = 70; s < L - 60; s += 2) {
        if (kicks.length && s - kicks[kicks.length - 1] < 80) continue;
        if (maxK(s - 14, s + 22) < 1 / 30) kicks.push(s);
      }
      const freeAt = (s, len) => kicks.every(k => s + len < k - 22 || s > k + 40);
      for (const f of [0.3, 0.64]) { for (let s = L * f; s < L - 40; s += 3) if (maxK(s, s + 10) < 1 / 22 && freeAt(s, 10)) { rocks.push([s, s + 10]); break; } }
      for (let s = L * 0.46; s < L - 40; s += 3) if (maxK(s, s + 26) < 1 / 26 && freeAt(s, 26) && rocks.every(r => s + 26 < r[0] - 10 || s > r[1] + 10)) { bridge.push(s, s + 26); break; }
      const inR = (s, R) => R.some(r => s >= r[0] && s <= r[1]);
      const onBridge = s => bridge.length && s >= bridge[0] && s <= bridge[1];
      const prof = new Float32Array(n), bankA = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const s = sOf(i); let y = base[i];
        for (const k of kicks) {
          if (s > k - 4.6 && s <= k) y += 1.1 * Math.pow((s - (k - 4.6)) / 4.6, 1.6);
          else if (s > k && s < k + 0.9) y += 1.1 * (1 - (s - k) / 0.9);
          if (s > k && s < k + 14) y -= 0.95 * Math.sin(Math.PI * (s - k) / 14);
        }
        if (onBridge(s)) y += 0.55 * sstep(bridge[0], bridge[0] + 2, s) * (1 - sstep(bridge[1] - 2, bridge[1], s));
        prof[i] = y;
        bankA[i] = clamp((Math.abs(p.K[i]) - 1 / 22) * 9, 0, 0.72);
      }
      const bank = smoothArr(bankA, 8, false);
      const sgnK = i => p.K[i] >= 0 ? 1 : -1;
      // trail surface height at (s, lat): the profile, tilted up towards the outside of the berms
      const trailY = (s, lat) => {
        const i = iOf(s), b = arrAt(p, bank, s), oo = -sgnK(i) * lat;
        let y = arrAt(p, prof, s) + b * Math.max(-0.35, oo + TW / 2);
        if (inR(s, rocks) && Math.abs(lat) < 1.1) y += (vnoise(s * 1.9, lat * 2.6) - 0.5) * 0.28;
        return y;
      };
      const bog = (x, z, q) => arrAt(p, base, q.s) - 0.35 + (vnoise(x * 0.3, z * 0.3) - 0.5) * 0.15;
      const ground = (x, z, q) => {
        const n0 = nat(x, z);
        if (!q) return n0;
        const ad = Math.abs(q.lat), s = clamp(q.s, 0, L);
        if (onBridge(s) && ad > 0.88) { const b = bog(x, z, q); return b + (n0 - b) * sstep(6, 16, ad); }
        const ty = trailY(s, q.lat);
        return ty + (n0 - ty) * sstep(1.1, 6.5, ad);
      };
      const ph = pathHash(p);
      const groundXZ = (x, z) => ground(x, z, ph(x, z));
      // ---- meshes ----
      const g = new Geo();
      const bb = [1e9, 1e9, -1e9, -1e9];
      for (let i = 0; i < n; i++) { bb[0] = Math.min(bb[0], p.X[i]); bb[1] = Math.min(bb[1], p.Z[i]); bb[2] = Math.max(bb[2], p.X[i]); bb[3] = Math.max(bb[3], p.Z[i]); }
      const X0 = bb[0] - 270, Z0 = bb[1] - 270, X1 = bb[2] + 270, Z1 = bb[3] + 270;
      const dist = distRaster(p, X0, Z0, X1, Z1, 8);
      const forestCol = (x, z, y, sl) => {
        const n1 = fbm(x * 0.045 + 1, z * 0.045), n2 = vnoise(x * 0.3, z * 0.3);
        if (sl > 0.75) return [[0.5, 0.47, 0.43], ENG.MAT.ROCK];
        if (n1 > 0.56) return [[0.3 + n2 * 0.05, 0.4 + n2 * 0.06, 0.17], ENG.MAT.MOSS];
        return [[0.38 + n2 * 0.06, 0.33 + n2 * 0.05, 0.22], ENG.MAT.FOREST];
      };
      // near the trail: fine grid, sunk a little right under the tread so the trail ribbon always covers it
      terrainGeo(g, X0 + 240, Z0 + 240, X1 - 240, Z1 - 240, 2.5, (x, z) => {
        const q = ph(x, z), y = ground(x, z, q);
        return q && !(onBridge(clamp(q.s, 0, L)) && Math.abs(q.lat) > 0.88) ? y - 0.32 * (1 - sstep(1.2, 3.3, Math.abs(q.lat))) : y;
      }, (x, z) => dist(x, z) < 58, (x, z, y, sl) => {
        const q = ph(x, z);
        if (q && onBridge(clamp(q.s, 0, L)) && Math.abs(q.lat) < 9) return [[0.24, 0.27, 0.15], ENG.MAT.MOSS];
        return forestCol(x, z, y, sl);
      });
      // further out: coarse grid under the trees, a little lower so the seam never shows
      terrainGeo(g, X0, Z0, X1, Z1, 12, (x, z) => nat(x, z) - (dist(x, z) < 62 ? 0.6 : 0), (x, z) => dist(x, z) > 50 && dist(x, z) < 265, forestCol);
      // the tread: packed brown dirt in the middle, worn edges, needles at the sides
      const DIRT = [0.43, 0.32, 0.22], EDGE = [0.36, 0.29, 0.2];
      const yT = (i, lat) => {
        const s = sOf(i), al = Math.abs(lat);
        if (al <= 1.25) return trailY(s, lat) + 0.035;
        const X = p.X[i] + Math.cos(p.H[i]) * lat, Z = p.Z[i] - Math.sin(p.H[i]) * lat;
        return ground(X, Z, { s, lat, i }) + (al > 2.6 ? -0.015 : 0.02);
      };
      const segs = [];
      { let a = 0; const br = bridge.length ? [iOf(bridge[0]) - 1, iOf(bridge[1]) + 1] : null; if (br) { segs.push([0, br[0]], [br[1], n - 1]); } else segs.push([0, n - 1]); }
      for (const [i0, i1] of segs) ribbonGeo(g, p, i0, i1, [-2.8, -1.25, -0.75, -0.25, 0.25, 0.75, 1.25, 2.8], yT, k => k === 0 || k === 6 ? [[0.36, 0.31, 0.21], ENG.MAT.FOREST] : k === 1 || k === 5 ? [EDGE, ENG.MAT.SHORE] : [DIRT, ENG.MAT.SHORE],
        (i, k) => 0.9 + vnoise(i * 0.21, k * 3.1) * 0.22);
      // roots across the tread, fallen logs, the boardwalk over the bog and some bare rock slabs
      g.mat = ENG.MAT.BARK;
      for (let s = 18; s < L - 10; s += 9 + hash(s, 2) * 14) {
        if (kicks.some(k => Math.abs(s - k) < 6) || onBridge(s)) continue;
        const a = (hash(s, 7) - 0.5) * 1.2, [x, z, h] = off(p, s, 0), y = trailY(s, 0);
        const d = [Math.cos(h + a) * 1.6, Math.sin(h + a) * -1.6];
        tube(g, [x - d[0], y - 0.06, z - d[1]], [x + d[0], y - 0.02, z + d[1]], 0.06, 0.04, 6, [0.33, 0.25, 0.17]);
      }
      for (let k = 0; k < 70; k++) {
        const s = hash(k, 31) * L, side = hash(k, 32) > 0.5 ? 1 : -1, lat = side * (4 + hash(k, 33) * 22), [x, z] = off(p, s, lat);
        const a = hash(k, 34) * TAU, len = 3 + hash(k, 35) * 6, y = groundXZ(x, z);
        tube(g, [x - Math.cos(a) * len / 2, y + 0.18, z - Math.sin(a) * len / 2], [x + Math.cos(a) * len / 2, groundXZ(x + Math.cos(a) * len / 2, z + Math.sin(a) * len / 2) + 0.15, z + Math.sin(a) * len / 2], 0.2, 0.15, 8, [0.4, 0.33, 0.25]);
      }
      g.mat = -1;
      if (bridge.length) {
        g.mat = ENG.MAT.WOOD;
        for (let s = bridge[0]; s < bridge[1]; s += 0.24) {
          const [x, z, h] = off(p, s, 0), y = trailY(s, 0);
          const v = 0.8 + hash(s, 9) * 0.25;
          g.box(M4.ch(M4.T(x, y - 0.03, z), M4.RY(h + (hash(s, 3) - 0.5) * 0.04)), 1.8, 0.06, 0.2, [0.55 * v, 0.45 * v, 0.33 * v]);
        }
        for (const lat of [-0.7, 0.7]) for (let s = bridge[0]; s < bridge[1] - 0.1; s += 2) {
          const a = off(p, s, lat), b = off(p, s + 2, lat);
          tube(g, [a[0], trailY(s, 0) - 0.12, a[1]], [b[0], trailY(s + 2, 0) - 0.12, b[1]], 0.06, 0.06, 5, [0.4, 0.33, 0.25]);
          g.box(M4.T(a[0], trailY(s, 0) - 0.5, a[1]), 0.12, 0.8, 0.12, [0.35, 0.29, 0.22]);
        }
        g.mat = -1;
      }
      // Borgenstugan at the top, the start arch and the finish arch with the Ford parked beside it
      const cab = (() => { const [x, z, h] = off(p, 6, 14); return { x, z, h }; })();
      {
        const y = groundXZ(cab.x, cab.z), M = M4.ch(M4.T(cab.x, y - 0.3, cab.z), M4.RY(cab.h - Math.PI / 2));
        g.mat = ENG.MAT.WOOD; g.box(M4.ch(M, M4.T(0, 1.7, 0)), 12, 3.4, 7, [0.52, 0.12, 0.09]); g.mat = ENG.MAT.ROOF;
        g.roof(M4.ch(M, M4.T(0, 3.4, 0)), 12.8, 7.8, 2.6, [0.16, 0.16, 0.17]); g.mat = -1;
        for (const sx of [-6, 6]) for (const sz of [-3.5, 3.5]) g.box(M4.ch(M, M4.T(sx, 1.7, sz)), 0.2, 3.4, 0.2, [0.93, 0.92, 0.88]);
        for (const sx of [-3.6, -1.2, 1.2, 3.6]) { g.box(M4.ch(M, M4.T(sx, 1.9, 3.52)), 1.2, 1.3, 0.06, [0.93, 0.92, 0.88]); g.box(M4.ch(M, M4.T(sx, 1.9, 3.55)), 1.0, 1.1, 0.04, [0.16, 0.2, 0.26]); }
        g.box(M4.ch(M, M4.T(5, 1.2, 3.52)), 1.0, 2.2, 0.06, [0.93, 0.92, 0.88]);
        g.mat = ENG.MAT.WOOD; g.box(M4.ch(M, M4.T(0, 0.15, 5)), 10, 0.3, 3, [0.5, 0.42, 0.32]); g.mat = -1;
      }
      const arches = [];
      for (const [s, r] of [[5, 0], [L - 8, 1]]) {
        const [x, z, h] = off(p, s, 0), y = trailY(s, 0), M = M4.ch(M4.T(x, y, z), M4.RY(h + Math.PI));
        for (const sx of [-2.2, 2.2]) g.box(M4.ch(M, M4.T(sx, 1.6, 0)), 0.18, 3.6, 0.18, [0.15, 0.15, 0.16]);
        signBack(g, M4.ch(M, M4.T(0, 2.75, 0)), 4.4, 0.75);
        arches.push([M4.ch(M, M4.T(0, 2.75, 0)), 4.4, 0.75, r]);
        arches.push([M4.ch(M, M4.RY(Math.PI), M4.T(0, 2.75, 0)), 4.4, 0.75, r]);
      }
      for (const k of kicks) {
        const s = k - 26, [x, z, h] = off(p, s, -1.8), y = groundXZ(x, z), M = M4.ch(M4.T(x, y, z), M4.RY(h + Math.PI));
        g.cyl(M, 0.04, 0.04, 1.3, 5, [0.5, 0.42, 0.32]); signBack(g, M4.ch(M, M4.T(0, 1.0, -0.05)), 1.0, 0.36); arches.push([M4.ch(M, M4.T(0, 1.0, -0.05)), 1.0, 0.36, 2]);
      }
      for (const r of rocks) {
        const s = r[0] - 22, [x, z, h] = off(p, s, -1.8), y = groundXZ(x, z), M = M4.ch(M4.T(x, y, z), M4.RY(h + Math.PI));
        g.cyl(M, 0.04, 0.04, 1.3, 5, [0.5, 0.42, 0.32]); signBack(g, M4.ch(M, M4.T(0, 1.0, -0.05)), 1.2, 0.36); arches.push([M4.ch(M, M4.T(0, 1.0, -0.05)), 1.2, 0.36, 3]);
      }
      { const [x, z, h] = off(p, 2, -5), y = groundXZ(x, z), M = M4.ch(M4.T(x, y, z), M4.RY(h + Math.PI + 0.5));
        for (const sx of [-0.8, 0.8]) g.cyl(M4.ch(M, M4.T(sx, 0, 0)), 0.06, 0.06, 2.2, 6, [0.5, 0.42, 0.32]);
        signBack(g, M4.ch(M, M4.T(0, 1.3, -0.07)), 2.2, 0.5); arches.push([M4.ch(M, M4.T(0, 1.3, -0.07)), 2.2, 0.5, 4]); }
      const mesh = ENG.mesh(g);
      const sg = new Geo(); for (const a of arches) signGeo(sg, a[0], a[1], a[2], a[3]);
      const signMs = ENG.mesh(sg);
      const fordAt = (() => { const [x, z, h] = off(p, L - 4, 7); return { x, z, h: h + 1.2, y: groundXZ(x, z) }; })();
      // the bog water around the boardwalk (glossy, dark)
      let bogMs = null;
      if (bridge.length) {
        const bg = new Geo();
        for (let s = bridge[0] - 3; s < bridge[1] + 3; s += 1) for (const [l0, l1] of [[-9, -0.9], [0.9, 9]]) {
          const a0 = off(p, s, l0), a1 = off(p, s, l1), b0 = off(p, s + 1, l0), b1 = off(p, s + 1, l1), y = arrAt(p, base, s) - 0.27;
          bg.quad([a0[0], y, a0[1]], [b0[0], y, b0[1]], [b1[0], y, b1[1]], [a1[0], y, a1[1]], [0.1, 0.11, 0.07]);
        }
        bogMs = ENG.mesh(bg);
      }
      // ---- the forest: spruce, pine and birch (birches by the bog), undergrowth along the trail ----
      const inst = [[], [], []], trunks = new Map(), fol = { fern: [], bush: [], grass: [], rock: [] };
      const addTrunk = (x, z, r) => { const k = Math.floor(x / 6) + ',' + Math.floor(z / 6); if (!trunks.has(k)) trunks.set(k, []); trunks.get(k).push([x, z, r]); };
      for (let z = Z0 + 20; z < Z1 - 20; z += 3.6) for (let x = X0 + 20; x < X1 - 20; x += 3.6) {
        const jx = x + (hash(x, z) - 0.5) * 3.4, jz = z + (hash(z, x) - 0.5) * 3.4, d = dist(jx, jz);
        if (d > 250) continue;
        const q = d < 14 ? ph(jx, jz) : null, ad = q ? Math.abs(q.lat) : d;
        if (ad < 2.4 || (q && q.s < 18 && ad < 22) || (q && q.s > L - 18 && ad < 16)) continue;
        if (hash(jx * 0.37, jz * 1.7) > (d < 55 ? 0.58 : 0.33) - (ad < 5 ? 0.25 : 0)) continue;
        const wet = q && onBridge(clamp(q.s, 0, L));
        const r = hash(jx, jz * 1.3), sp = wet ? (r < 0.7 ? 2 : 1) : r < 0.66 ? 0 : r < 0.86 ? 1 : 2, v = 0.82 + hash(jz, jx) * 0.28;
        const sc = 0.8 + hash(x * 1.1, z) * 0.65 + (d > 60 ? 0.2 : 0);
        const y = d < 60 ? groundXZ(jx, jz) : nat(jx, jz);
        inst[sp].push([jx, y - 0.15, jz, sc, v, v * (0.94 + hash(x, z * 2) * 0.1), v, hash(x, z * 0.3) * TAU]);
        if (d < 14) addTrunk(jx, jz, 0.26 * sc + 0.1);
      }
      for (let s = 2; s < L; s += 0.9) for (const side of [-1, 1]) {
        const k = s * 3.7 + side, r = hash(k, 5);
        const lat = side * (1.45 + Math.pow(hash(k, 6), 1.6) * 14), [x, z] = off(p, s, lat), y = groundXZ(x, z);
        if (onBridge(s) && Math.abs(lat) < 3) continue;
        const v = 0.85 + hash(k, 7) * 0.3, rot = hash(k, 8) * TAU;
        if (r < 0.32) fol.fern.push([x, y - 0.03, z, 0.7 + hash(k, 9) * 0.6, v, v, v, rot]);
        else if (r < 0.6) fol.bush.push([x, y - 0.05, z, 0.45 + hash(k, 9) * 0.4, v * 0.8, v, v * 0.75, rot]);
        else if (r < 0.82) fol.grass.push([x, y - 0.02, z, 0.6 + hash(k, 9) * 0.5, v, v, v * 0.8, rot]);
        else if (r < 0.9 && Math.abs(lat) > 2.5) fol.rock.push([x, y - 0.25, z, 0.6 + hash(k, 9) * 1.6, v * 0.9, v, v * 0.82, rot]);
      }
      for (const rg of rocks) for (let s = rg[0]; s < rg[1]; s += 0.45) {
        const lat = (hash(s, 1) - 0.5) * 2.1, [x, z] = off(p, s, lat);
        fol.rock.push([x, trailY(s, lat) - 0.12, z, 0.35 + hash(s, 2) * 0.35, 0.9, 0.9, 0.86, hash(s, 3) * TAU]);
      }
      for (const k of kicks) for (const side of [-1, 1]) for (let q = 0; q < 3; q++) {
        const s = k - 3 + q * 1.4, [x, z] = off(p, s, side * (1.3 + q * 0.2));
        fol.rock.push([x, groundXZ(x, z) - 0.2, z, 0.5 + hash(s, side) * 0.3, 0.85, 0.85, 0.8, hash(s, q) * TAU]);
      }
      const trees = [ENG.buildInstanced(models.trees.spruce, inst[0], 50), ENG.buildInstanced(models.trees.pine, inst[1], 50), ENG.buildInstanced(models.trees.birch, inst[2], 50)];
      const folB = [
        { b: ENG.buildInstanced(models.foliage.fern, fol.fern, 30), d: 70, sw: 0.3 },
        { b: ENG.buildInstanced(models.foliage.bush, fol.bush, 30), d: 80, sw: 0.15 },
        { b: ENG.buildInstanced(models.foliage.grass, fol.grass, 30), d: 55, sw: 0.5 },
        { b: ENG.buildInstanced(models.foliage.rock, fol.rock, 36), d: 140, sw: 0 },
      ];
      // ---- Oskar's line: a speed profile along the trail, and the elk's best possible for comparison ----
      const prof2 = (vmax0, grip, rock, start) => {
        const v = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          const s = sOf(i), sl = (arrAt(p, prof, s + 1.5) - arrAt(p, prof, s - 1.5)) / 3;
          let vm = vmax0 + clamp(-sl * 25, -3, 2.4);
          vm = Math.min(vm, Math.sqrt((grip + bank[i] * 16) / Math.max(1e-3, Math.abs(p.K[i]))));
          if (inR(s, rocks)) vm = Math.min(vm, rock);
          if (onBridge(s)) vm = Math.min(vm, 10);
          v[i] = vm;
        }
        for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * 8 * p.ds));
        v[0] = Math.min(v[0], start);
        for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] * v[i - 1] + 2 * 3.2 * p.ds));
        const t = new Float32Array(n);
        for (let i = 1; i < n; i++) t[i] = t[i - 1] + p.ds / Math.max(0.5, (v[i] + v[i - 1]) / 2);
        return { v, t };
      };
      const OSKP = prof2(OSK_TRAIL.vmax, OSK_TRAIL.grip, 8.5, 0.5);
      const ELKP = prof2(12.2, ELK_GRIP, 6.5, 0.5);
      TR = { p, L, n, nat, prof, bank, base, kicks, rocks, bridge, trailY, ground, groundXZ, ph, inR, onBridge, mesh, signMs, bogMs, trees, folB, trunks, cab, fordAt, OSKP,
        finishS: L - 8, idealElk: ELKP.t[iOf(L - 8)] - ELKP.t[iOf(4)], oskarT: OSKP.t[iOf(L - 8)] - OSKP.t[iOf(4)] };
      window.__mtbTrail = TR;
    }
    let ELK_GRIP = 8;
    const OSK_TRAIL = { vmax: 12.6, grip: 11.5 };

    // ================================================================================================
    // The pump track at Borgen
    // ================================================================================================
    let PT = null;
    const PW = 2.5;   // asphalt width
    const FIELD = 1;  // height of the field: snow only lies well above y = 0, which is the water level on the island
    function buildPump() {
      const ctrl = [[0, 0], [12, -0.5], [24, 0], [33, 4], [36.5, 12], [32, 19.5], [23, 20.5], [16, 16.5], [8, 13.5], [0, 15.5], [-8, 20.5], [-17.5, 19.5], [-22.5, 12], [-19.5, 4], [-10, 0]];
      const p = makePath(ctrl, true, 0.25), n = p.n, L = p.L;
      const lam = L / Math.round(L / 5.4), A = 0.33;
      const absK = new Float32Array(n); for (let i = 0; i < n; i++) absK[i] = Math.abs(p.K[i]);
      const kS = smoothArr(absK, 10, true);
      const maskA = new Float32Array(n), bankA = new Float32Array(n);
      for (let i = 0; i < n; i++) { maskA[i] = 1 - sstep(1 / 22, 1 / 11, kS[i]); bankA[i] = sstep(1 / 18, 1 / 6.5, kS[i]) * 0.78; }
      const mask = smoothArr(maskA, 14, true), bank = smoothArr(bankA, 10, true);
      const base = new Float32Array(n), slope = new Float32Array(n);
      for (let i = 0; i < n; i++) base[i] = FIELD + 0.6 + A * mask[i] * Math.sin(TAU * i * p.ds / lam);
      for (let i = 0; i < n; i++) slope[i] = (base[p.idx(i + 1)] - base[p.idx(i - 1)]) / (2 * p.ds);
      const sgn = i => p.K[i] >= 0 ? 1 : -1;
      const topY = (s, lat) => { const i = p.idx(Math.round(s / p.ds)), oo = -sgn(i) * lat; return arrAt(p, base, s) + arrAt(p, bank, s) * clamp(oo + PW / 2, 0, PW + 0.4); };
      const ph = pathHash(p), dist = distRaster(p, -260, -230, 290, 260, 6);
      const field = (x, z) => { const d = dist(x, z); let y = FIELD; if (d > 55) y += (d - 55) * 0.06; if (z > 70) y += (z - 70) * 0.28 * sstep(70, 110, z); return y + (fbm(x * 0.02, z * 0.02) - 0.5) * 1.2 * sstep(30, 70, d); };
      const g = new Geo();
      terrainGeo(g, -260, -230, 290, 260, 4, field, (x, z) => dist(x, z) < 250, (x, z, y, sl) => {   // on under the track too, so no gap opens beside it
        const n1 = fbm(x * 0.06, z * 0.06), d = dist(x, z);
        if (d < 45 || (x > -28 && x < 18 && z > 60)) return [[0.36 + n1 * 0.08, 0.5 + n1 * 0.08, 0.22], ENG.MAT.GRASS];
        return [[0.36 + n1 * 0.06, 0.33 + n1 * 0.05, 0.22], ENG.MAT.FOREST];
      });
      // the track itself: asphalt top, grassy sides down to the field
      ribbonGeo(g, p, 0, n, [-PW / 2 - 2.4, -PW / 2 - 0.25, -PW / 2, -PW / 4, 0, PW / 4, PW / 2, PW / 2 + 0.25, PW / 2 + 2.4], (i, lat) => {
        const s = i * p.ds, al = Math.abs(lat);
        if (al <= PW / 2) return topY(s, lat);
        const edge = topY(s, Math.sign(lat) * PW / 2);
        if (al <= PW / 2 + 0.26) return edge - 0.06;
        const X = p.X[i] + Math.cos(p.H[i]) * lat, Z = p.Z[i] - Math.sin(p.H[i]) * lat;
        return field(X, Z) - 0.05;
      }, k => k === 0 || k === 7 ? [[0.36, 0.5, 0.22], ENG.MAT.GRASS] : k === 1 || k === 6 ? [[0.3, 0.3, 0.31], ENG.MAT.ASPHALT] : [[0.23, 0.23, 0.24], ENG.MAT.ASPHALT], (i, k) => 0.95 + vnoise(i * 0.05, k) * 0.1);
      // a white start/finish line, and painted edge lines
      for (let q = 0; q < 6; q++) for (let r = 0; r < 2; r++) {
        if ((q + r) % 2) continue;
        const lat = -PW / 2 + (q + 0.5) * PW / 6, [x, z, h] = off(p, r * 0.4, lat);
        g.box(M4.ch(M4.T(x, topY(r * 0.4, lat) + 0.012, z), M4.RY(h)), PW / 6, 0.012, 0.4, [0.95, 0.95, 0.93]);
      }
      // Borgenstugan, the parking with the Ford, benches, the Alandsryd ski slope with its button lift, signs
      const signs = [];
      const box = (M, x, y, z, w, h, d, col, mat) => { g.mat = mat === undefined ? -1 : mat; g.box(M4.ch(M, M4.T(x, y, z)), w, h, d, col); g.mat = -1; };
      {
        const M = M4.ch(M4.T(-34, field(-34, -26) - 0.2, -26), M4.RY(0.2));
        box(M, 0, 1.8, 0, 14, 3.6, 8, [0.52, 0.12, 0.09], ENG.MAT.WOOD);
        g.mat = ENG.MAT.ROOF; g.roof(M4.ch(M, M4.T(0, 3.6, 0)), 14.8, 8.8, 2.8, [0.16, 0.16, 0.17]); g.mat = -1;
        for (const sx of [-7, 7]) for (const sz of [-4, 4]) box(M, sx, 1.8, sz, 0.22, 3.6, 0.22, [0.93, 0.92, 0.88]);
        for (const sx of [-4.5, -1.5, 1.5, 4.5]) { box(M, sx, 2, 4.02, 1.3, 1.4, 0.06, [0.93, 0.92, 0.88]); box(M, sx, 2, 4.06, 1.1, 1.2, 0.04, [0.16, 0.2, 0.26]); }
        box(M, 0, 0.15, 6, 12, 0.3, 3.4, [0.5, 0.42, 0.32], ENG.MAT.WOOD);
        signBack(g, M4.ch(M, M4.T(0, 2.9, 4.1)), 3.6, 0.65); signs.push([M4.ch(M, M4.T(0, 2.9, 4.12)), 3.6, 0.65, 7]);
      }
      for (const [x, z, h] of [[6, -9, 0.1], [-6, -9, -0.1], [40, 26, 2.6]]) {
        const M = M4.ch(M4.T(x, field(x, z), z), M4.RY(h));
        box(M, 0, 0.45, 0, 1.8, 0.06, 0.45, [0.55, 0.42, 0.28], ENG.MAT.WOOD); box(M, 0, 0.75, -0.22, 1.8, 0.4, 0.06, [0.55, 0.42, 0.28], ENG.MAT.WOOD);
        for (const sx of [-0.8, 0.8]) box(M, sx, 0.22, 0, 0.08, 0.44, 0.4, [0.2, 0.2, 0.2]);
      }
      { const M = M4.ch(M4.T(2, field(2, -12), -12), M4.RY(Math.PI));
        for (const sx of [-1.2, 1.2]) g.cyl(M4.ch(M, M4.T(sx, 0, 0)), 0.06, 0.06, 2.4, 6, [0.4, 0.4, 0.42]);
        signBack(g, M4.ch(M, M4.T(0, 1.5, -0.07)), 2.8, 0.55); signs.push([M4.ch(M, M4.T(0, 1.5, -0.07)), 2.8, 0.55, 5]);
        signBack(g, M4.ch(M, M4.T(0, 0.85, -0.07)), 2.8, 0.55); signs.push([M4.ch(M, M4.T(0, 0.85, -0.07)), 2.8, 0.55, 4]); }
      for (let k = 0; k < 9; k++) {   // button lift up the slope
        const z = 80 + k * 22, x = -2, y = field(x, z);
        g.cyl(M4.T(x, y, z), 0.12, 0.1, 6.5, 8, [0.75, 0.75, 0.7]);
        box(M4.id(), x, y + 6.3, z, 1.6, 0.12, 0.12, [0.75, 0.75, 0.7]);
      }
      g.box(M4.ch(M4.T(14, field(14, -26) + 0.02, -26)), 22, 0.04, 12, [0.48, 0.46, 0.42]);
      const mesh = ENG.mesh(g);
      const sg = new Geo(); for (const a of signs) signGeo(sg, a[0], a[1], a[2], a[3]);
      const signMs = ENG.mesh(sg);
      const inst = [[], [], []];
      for (let z = -220; z < 250; z += 4.2) for (let x = -250; x < 280; x += 4.2) {
        const jx = x + (hash(x, z) - 0.5) * 3.8, jz = z + (hash(z, x) - 0.5) * 3.8, d = dist(jx, jz);
        if (d < 48 || d > 245 || (jx > -30 && jx < 20 && jz > 58)) continue;
        if (jx > -60 && jx < 50 && jz < -10 && jz > -45) continue;
        if (hash(jx * 0.37, jz * 1.7) > (d < 70 ? 0.7 : 0.45)) continue;
        const r = hash(jx, jz * 1.3), sp = r < 0.55 ? 0 : r < 0.78 ? 1 : 2, v = 0.85 + hash(jz, jx) * 0.25;
        inst[sp].push([jx, field(jx, jz) - 0.15, jz, 0.85 + hash(x * 1.1, z) * 0.6, v, v, v, hash(x, z * 0.3) * TAU]);
      }
      for (const [x, z] of [[-12, -14], [26, -12], [44, 8], [-30, 30], [10, 34], [-44, 4]]) inst[2].push([x, field(x, z) - 0.1, z, 1.1, 1, 1, 1, hash(x, z) * TAU]);
      const trees = [ENG.buildInstanced(models.trees.spruce, inst[0], 50), ENG.buildInstanced(models.trees.pine, inst[1], 50), ENG.buildInstanced(models.trees.birch, inst[2], 50)];
      const fol = [];
      for (let k = 0; k < 900; k++) { const a = hash(k, 1) * TAU, r = 6 + hash(k, 2) * 40, x = 7 + Math.cos(a) * r * 1.3, z = 10 + Math.sin(a) * r; if (dist(x, z) < 4) continue; fol.push([x, field(x, z) - 0.02, z, 0.6 + hash(k, 3) * 0.5, 1, 1, 0.85, hash(k, 4) * TAU]); }
      const grass = ENG.buildInstanced(models.foliage.grass, fol, 30);
      PT = { p, L, n, ground: FIELD, base, bank, slope, mask, topY, field, mesh, signMs, trees, grass, lam, fordAt: { x: 16, z: -27, h: 1.6, y: field(16, -27) } };
      window.__mtbPump = PT;
    }
    // pump physics along the track: gravity is conserved over a roller; pushing down on the backside (downslope)
    // and through the berms adds speed, pushing on the upslope costs speed; rolling resistance and drag take some
    const PUMP = { KP: 6.5, KB: 0.6, CR: 0.16, CA: 0.0042, UP: 1.0 };
    function pumpStep(r, push, eff, dt) {
      const sl = arrAt(PT.p, PT.slope, r.s), k = Math.abs(arrAt(PT.p, PT.p.K, r.s)), bk = arrAt(PT.p, PT.bank, r.s);
      r.p += (push - r.p) * Math.min(1, dt * 18);
      let a = -G * sl - PUMP.CR - PUMP.CA * r.v * r.v;
      a += PUMP.KP * eff * r.p * (sl < 0 ? -sl : -Math.max(0, sl - 0.07) * PUMP.UP);   // pushing near the crest costs little; on the steep way up it brakes
      a += PUMP.KB * eff * r.p * k * r.v * (0.4 + bk);
      if (r.v < 1.6) a += 2.2;   // a kick with a hoof (or a pedal stroke) to get going again
      r.v = Math.max(0.3, r.v + a * dt);
      r.s += r.v * dt;
      r.gain = PUMP.KP * r.p * -sl;
      return sl;
    }

    // ================================================================================================
    // HUD
    // ================================================================================================
    const hud = document.createElement('div');
    hud.id = 'mtb-hud';
    hud.innerHTML = `
<style>
#mtb-hud{position:fixed;inset:0;pointer-events:none;z-index:40;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#fff;display:none;user-select:none;-webkit-user-select:none}
#mtb-hud .top{position:absolute;top:10px;left:50%;transform:translateX(-50%);background:rgba(18,30,20,.74);padding:8px 16px;border-radius:12px;font-weight:700;font-size:16px;text-align:center;white-space:nowrap}
#mtb-hud .top small{display:block;font-weight:500;font-size:12px;opacity:.88}
#mtb-hud .spd{position:absolute;right:16px;top:10px;background:rgba(18,30,20,.74);padding:8px 12px;border-radius:12px;font-size:22px;font-weight:800;text-align:right}
#mtb-hud .spd small{font-size:11px;font-weight:600;opacity:.85;display:block}
#mtb-hud .home{position:absolute;left:12px;top:10px;pointer-events:auto;background:#2f4d2a;color:#fff;border:0;border-radius:10px;padding:9px 12px;font-weight:700;font-size:13px}
#mtb-hud .prog{position:absolute;left:50%;top:78px;transform:translateX(-50%);width:min(60vw,420px);height:8px;border-radius:4px;background:rgba(0,0,0,.45)}
#mtb-hud .prog i{position:absolute;top:-5px;width:18px;height:18px;margin-left:-9px;border-radius:50%;border:2px solid #fff}
#mtb-hud .warn{position:absolute;top:100px;left:50%;transform:translateX(-50%);background:#c62;color:#fff;padding:6px 14px;border-radius:10px;font-weight:900;font-size:clamp(14px,4.6vw,18px);white-space:nowrap;display:none}
#mtb-hud .big{position:absolute;top:48%;left:50%;transform:translate(-50%,-50%);font-size:64px;font-weight:900;text-shadow:0 4px 18px rgba(0,0,0,.6);white-space:nowrap;text-align:center}
#mtb-hud .big.count{top:max(48%,292px)} /* below what Oskar says meanwhile */
#mtb-hud .big small{display:block;font-size:22px;font-weight:700}
#mtb-hud .keys{position:absolute;left:50%;bottom:8px;transform:translateX(-50%);background:rgba(18,30,20,.62);padding:5px 10px;border-radius:9px;font-size:12px;width:max-content;max-width:calc(100vw - 16px);white-space:normal;text-align:center}
#mtb-hud .meter{position:absolute;left:50%;bottom:34px;transform:translateX(-50%);width:300px;height:78px;background:rgba(18,30,20,.62);border-radius:12px;display:none}
#mtb-hud .tb{position:absolute;bottom:22px;width:78px;height:78px;border-radius:50%;background:rgba(18,30,20,.55);border:3px solid rgba(255,255,255,.75);pointer-events:auto;touch-action:none;font-weight:900;font-size:15px;display:none;align-items:center;justify-content:center;color:#fff}
#mtb-hud .tb.on{background:rgba(255,210,58,.75);color:#222}
#mtb-hud .panel{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);background:rgba(18,30,20,.92);padding:20px 24px;border-radius:16px;text-align:center;pointer-events:auto;display:none;width:min(88vw,430px);max-height:calc(100dvh - 16px);overflow-y:auto;box-sizing:border-box}
#mtb-hud .panel h2{margin:0 0 4px;font-size:22px}
#mtb-hud .panel p{margin:6px 0 10px;font-size:14px;line-height:1.35;opacity:.92}
#mtb-hud .panel button{display:block;width:100%;margin:8px 0 0;border:0;border-radius:10px;padding:11px 14px;font-weight:700;font-size:15px;background:#ffd23a;color:#222;text-align:left}
#mtb-hud .panel button small{display:block;font-weight:500;font-size:12px;opacity:.8}
#mtb-hud .panel button.sec{background:#2f4d2a;color:#fff}
#mtb-hud .cap{position:absolute;left:50%;bottom:26px;transform:translateX(-50%);background:rgba(0,0,0,.62);padding:10px 16px;border-radius:12px;font-size:17px;font-weight:600;text-align:center;width:min(88vw,620px);box-sizing:border-box;display:none}
#mtb-hud .cap small{display:block;font-size:12px;font-weight:500;opacity:.75;margin-top:4px}
#mtb-fade{position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity .6s;z-index:60;color:#fff;display:flex;align-items:center;justify-content:center;font:700 26px system-ui,sans-serif}
#mtb-ask{position:fixed;left:50%;bottom:92px;transform:translateX(-50%);z-index:45;background:rgba(18,30,20,.92);color:#fff;padding:14px 18px;border-radius:14px;font-family:system-ui,-apple-system,Segoe UI,sans-serif;width:min(90vw,440px);box-sizing:border-box;display:none;text-align:center}
#mtb-ask p{margin:0 0 10px;font-size:15px;line-height:1.35}
#mtb-ask button{border:0;border-radius:10px;padding:10px 20px;margin:0 6px;font-weight:800;font-size:15px;background:#ffd23a;color:#222}
#mtb-ask button.sec{background:#2f4d2a;color:#fff}
body:is(.touch,.pad) #mtb-ask .ck-tip{display:none}
body.touch #mtb-ask{bottom:calc(env(safe-area-inset-bottom) + 164px)}   /* above the touch buttons */
@media(max-height:600px) and (orientation:landscape){
  body.touch #mtb-ask{bottom:calc(env(safe-area-inset-bottom) + 98px);left:calc(env(safe-area-inset-left) + 12px);transform:none;width:min(440px,calc(100vw - 150px))}   /* and beside the map */
}
@media(max-width:389px){
  #mtb-hud .tb{width:66px;height:66px;font-size:13px}
  #mtb-hud #mh-l{left:8px!important}#mtb-hud #mh-r{left:80px!important}#mtb-hud #mh-b{right:80px!important}#mtb-hud #mh-j{right:8px!important}
}
#mtb-ask small{display:block;margin-top:8px;opacity:.75;font-size:12px}
body.mtb-on #warn-stack{top:142px} /* below HOPP! and BROMSA! */
body.mtb-on #mp-chat{display:none!important}
body.touch #mtb-hud .keys{display:none}
body.touch #mtb-hud .tb{display:flex}
body.touch #mtb-hud .meter{bottom:112px}
@media (max-width:640px){
  body:not(.touch) #mtb-hud .meter{bottom:76px}
}
@media (max-width:620px){
  #mtb-hud .home{left:8px;top:8px;padding:8px 10px}
  #mtb-hud .spd{right:8px;top:8px;font-size:18px;padding:6px 9px}
  #mtb-hud .top{top:64px;font-size:14px;padding:6px 12px}
  #mtb-hud .prog{top:120px}
  #mtb-hud .warn{top:140px}
  body.mtb-on #warn-stack{top:184px}
  body.mtb-on #msg{padding:6px 8px;max-width:92vw} /* few lines, clear of 3, 2, 1 also in a wide font */
  #mtb-hud .big.count{top:max(48%,336px);font-size:48px}
  body.touch #mtb-hud .meter{bottom:154px}
}
@media (max-height:500px){
  body.mtb-on #warn-stack{width:92vw} /* long texts in few lines, clear of 3, 2, 1 */
}
@media (max-width:620px) and (max-height:500px){
  #mtb-hud .big.count{top:auto;bottom:4px;transform:translateX(-50%);font-size:36px;line-height:1.2}
}
</style>
<button class="home" id="mh-home">⟵ Tillbaka till Bolmsö</button>
<div class="top" id="mh-top"><span id="mh-title">Svarta SM-banan</span> · <span id="mh-time">0:00,0</span><small id="mh-sub"></small></div>
<div class="spd"><span id="mh-kmh">0</span> km/h<small id="mh-gap"></small></div>
<div class="prog" id="mh-prog"><i id="mh-po" style="background:#ff8a1e"></i><i id="mh-pe" style="background:#8b5a2b"></i></div>
<div class="warn" id="mh-warn">BROMSA!</div>
<canvas class="meter" id="mh-meter" width="600" height="156"></canvas>
<div class="big" id="mh-big"></div>
<div class="keys" id="mh-keys"></div>
<div class="tb" id="mh-l" style="left:18px">◀</div>
<div class="tb" id="mh-r" style="left:110px">▶</div>
<div class="tb" id="mh-b" style="right:110px">BROMS</div>
<div class="tb" id="mh-j" style="right:18px">HOPPA</div>
<div class="tb" id="mh-p" style="right:18px;width:120px;height:120px;font-size:20px">PUMPA</div>
<div class="panel" id="mh-panel"></div>
<div class="cap" id="mh-cap"></div>`;
    document.body.appendChild(hud);
    const fade = document.createElement('div'); fade.id = 'mtb-fade'; document.body.appendChild(fade);
    const ask = document.createElement('div'); ask.id = 'mtb-ask'; document.body.appendChild(ask);
    const TB = { l: 0, r: 0, b: 0, j: 0, p: 0 };
    for (const k of ['l', 'r', 'b', 'j', 'p']) {
      const el = $('mh-' + k);
      const on = e => { TB[k] = 1; el.classList.add('on'); if (k === 'j') jumpPressed = true; e.preventDefault(); };
      const offF = e => { TB[k] = 0; el.classList.remove('on'); e.preventDefault(); };
      el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); on(e); });
      el.addEventListener('pointerup', offF); el.addEventListener('pointercancel', offF);
    }
    $('mh-home').addEventListener('click', () => exit());
    addEventListener('pointerdown', e => { if (st.active && st.mode === 'drive') { TB.skip = 1; timers.after(() => { TB.skip = 0; }, 200); } });
    let jumpPressed = false, spaceWas = false;
    function showButtons(mode) {
      if (mode !== 'none') $('mh-cap').style.display = 'none';
      $('mh-warn').style.display = 'none';
      const t = mode === 'trail', p = mode === 'pump';
      for (const k of ['l', 'r', 'b', 'j']) $('mh-' + k).style.visibility = t ? 'visible' : 'hidden';
      $('mh-p').style.visibility = p ? 'visible' : 'hidden';
      $('mh-meter').style.display = p ? 'block' : 'none';
      $('mh-prog').style.display = t ? 'block' : 'none';
      for (const id of ['mh-home', 'mh-top', 'mh-keys']) $(id).style.display = t || p ? '' : 'none';
      document.querySelector('#mtb-hud .spd').style.display = t || p ? '' : 'none';
      $('mh-keys').textContent = t ? 'A/D eller ←/→ styr · S/↓ bromsar · Mellanslag hoppar (i hoppen blir det backflip!) · Esc hem'
        : 'Håll mellanslag (eller ↓) för att trycka ner i nedförslutet och i doseringarna, släpp i uppförslutet · Esc hem';
    }
    const big = (t, ms) => { const el = $('mh-big'); el.innerHTML = t; el.classList.toggle('count', /^\d$/.test(t)); clearTimeout(big.tm); if (ms) big.tm = setTimeout(() => { el.innerHTML = ''; }, ms); };

    // ================================================================================================
    // state, start / exit
    // ================================================================================================
    const st = { active: false, mode: 'none', phase: '', leaving: false, onExit: null, t: 0 };
    let cam = null;
    function hideWorldUI(hide) {
      for (const id of ['mm', 'touch-ui', 'keys-bar', 'stars', 'chase-status', 'siren-edge', 'vignette']) {
        const el = $(id); if (!el) continue;
        if (hide) { el.dataset.mtbHide = el.style.display; el.style.display = 'none'; } else if (el.dataset.mtbHide !== undefined) el.style.display = el.dataset.mtbHide;
      }
      document.querySelectorAll('.hud-left, #stop').forEach(el => { if (hide) { el.dataset.mtbHide = el.style.display; el.style.display = 'none'; } else if (el.dataset.mtbHide !== undefined) el.style.display = el.dataset.mtbHide; });
    }
    function fadeTo(fn, text) {
      fade.textContent = text || ''; fade.style.opacity = 1;
      timers.after(() => { fn(); timers.after(() => { fade.style.opacity = 0; }, text ? 900 : 60); }, 650);
    }
    const go = fn => { $('mh-panel').style.display = 'none'; fadeTo(fn); };   // a choice on a panel: hide it, then fade to the next part
    function start(onExit) {
      timers.clear();
      st.onExit = onExit; st.leaving = false; st.starting = true;   // set before the mouse is released, so the game doesn't open its pause menu
      if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
      fadeTo(() => {
        st.active = true; st.starting = false; st.mode = 'drive'; drv.t = 0; drv.armed = false; hud.style.display = 'block'; hideWorldUI(true); showButtons('none'); document.body.classList.add('mtb-on');
        $('mh-panel').style.display = 'none';
      });
    }
    function toVarnamo() {
      st.leaving = true;
      fadeTo(() => { st.leaving = false; showMenu(true); }, 'En timme senare… Borgen Outdoor, Värnamo');
    }
    function showMenu(first) {
      st.mode = 'menu'; st.phase = ''; cam = null; showButtons('none'); $('mh-cap').style.display = 'none';
      if (!PT) buildPump();
      const b = (k, t) => best[k] ? ' · ditt rekord ' + fmtT(best[k]) : '';
      const P = $('mh-panel');
      P.innerHTML = `<h2>Borgen Outdoor, Värnamo</h2><p>${first ? 'Oskar lyfter ner fatbiken från bilen. "Här är det! Vad vill du köra först? Jag slår dig ändå, haha."' : 'Oskar: "En gång till? Vilken bana?"'}</p>
<button id="mh-go-trail">Svarta SM-banan<small>Teknisk singeltrack genom granskogen: rötter, stenparti, doseringar, spång och hopp. Hoppa i hoppen för backflip!${b('trail')}</small></button>
<button id="mh-go-pump">Pumptracken<small>Du står på en stor skateboard med fatbike-hjul. Pumpa fart i vallarna och doseringarna, tre varv mot Oskar.${b('pump')}</small></button>
<button class="sec" id="mh-go-home">Tillbaka till Bolmsö<small>Oskar kör tillbaka till ladan på Hjärtstorp.</small></button>`;
      P.style.display = 'block'; CHOICES.mark(P);
      $('mh-go-trail').onclick = () => go(startTrail);
      $('mh-go-pump').onclick = () => go(startPump);
      $('mh-go-home').onclick = () => exit();
    }
    function reset() {
      timers.clear(); cancelInvite();
      fade.style.opacity = 0;
      if (st.active) hideWorldUI(false);
      st.active = st.starting = st.leaving = false; st.mode = 'none'; st.onExit = null;
      hud.style.display = 'none'; document.body.classList.remove('mtb-on');
      $('mh-panel').style.display = 'none'; $('mh-warn').style.display = 'none'; big('');
      jumpPressed = spaceWas = false;
      for (const k in TB) TB[k] = 0;
    }
    function exit() {
      if ((!st.active && !st.starting) || st.leaving) return;
      const onExit = st.onExit;
      if (st.starting) { reset(); onExit?.(); return; }
      timers.clear();
      st.leaving = true;
      fadeTo(() => {
        reset(); fade.style.opacity = 1;
        onExit?.();
      }, 'Tillbaka på Bolmsö');
    }
    function input() {
      const steer = ((K.KeyD || K.ArrowRight || TB.r) ? 1 : 0) - ((K.KeyA || K.ArrowLeft || TB.l) ? 1 : 0);
      const sp = !!K.Space;
      if (sp && !spaceWas) jumpPressed = true;
      spaceWas = sp;
      const j = jumpPressed; jumpPressed = false;
      return { steer, brake: !!(K.KeyS || K.ArrowDown || TB.b), jump: j, push: !!(K.Space || K.ArrowDown || K.KeyS || K.ArrowUp || K.KeyW || TB.p) };
    }

    // ================================================================================================
    // the single-track race
    // ================================================================================================
    const E = {}, OS = {};
    function startTrail() {
      if (!TR) buildTrail();
      st.mode = 'trail'; st.phase = 'count'; st.t = 0; st.count = 3.4; cam = null;
      $('mh-panel').style.display = 'none'; showButtons('trail'); $('mh-title').textContent = 'Svarta SM-banan';
      const [x, z, h] = off(TR.p, 4, -0.45);
      Object.assign(E, { x, z, h, y: TR.trailY(4, -0.45), vy: 0, v: 0, i: Math.round(4 / TR.p.ds), s: 4, lat: -0.45, air: false, airT: 0, flip: 0, flipW: 0, flipping: false, ph: 0, boostT: 0,
        stumble: 0, flips: 0, crashes: 0, offT: 0, rockN: 0, treeN: 0, finished: false, time: 0, lastG: null, rockHit: false, offSaid: 0, treeCd: 0, kickAir: -1, pitch: 0, msgCd: 0, wasAhead: false });
      Object.assign(OS, { s: 4, y: TR.trailY(4, 0.45), vy: 0, air: false, wheel: 0, crank: 0, pitch: 0, finished: false, lastG: null, t: 0, said: 0 });
      jumpPressed = false;
      say('Oskar: "Svarta SM-banan! Den är teknisk, så bromsa före de skarpa kurvorna. Och hoppa i hoppen, då får vi se om älgar kan göra backflip!"', 6000);
    }
    function kickNear(s, a, b) { for (const k of TR.kicks) if (s >= k - a && s <= k + b) return k; return null; }
    function predictLanding(x, z, h, v, y, vy, i) {
      for (let t = 0, k = 0; t < 2.6; t += 1 / 60, k++) {
        vy -= G / 60; y += vy / 60; x += Math.sin(h) * v / 60; z += Math.cos(h) * v / 60;
        const q = locate(TR.p, x, z, i, 20); i = q.i;
        if (t > 0.05 && y <= TR.ground(x, z, q)) return t;
      }
      return 2.6;
    }
    function trailStep(dt) {
      const inp = input(), p = TR.p;
      if (st.phase === 'count') {
        st.count -= dt;
        const c = Math.ceil(st.count - 0.4);
        big(c > 0 ? String(c) : 'KÖR!');
        if (st.count <= 0.4) { st.phase = 'run'; big('KÖR!', 800); }
      }
      const racing = st.phase === 'run';
      if (racing && !E.finished) E.time += dt;
      // ---- the elk ----
      const q = locate(p, E.x, E.z, E.i, 30); E.i = q.i; E.s = clamp(q.s, 0, TR.L); E.lat = q.lat;
      const bridgeHere = TR.onBridge(E.s), half = bridgeHere ? 0.9 : 1.3, onTrail = Math.abs(q.lat) < half;
      const bk = arrAt(p, TR.bank, E.s);
      E.boostT = Math.max(0, E.boostT - dt); E.stumble = Math.max(0, E.stumble - dt); E.treeCd = Math.max(0, E.treeCd - dt); E.msgCd = Math.max(0, E.msgCd - dt);
      if (racing && !E.air) {
        const sl = (arrAt(p, TR.prof, E.s + 1.5) - arrAt(p, TR.prof, E.s - 1.5)) / 3;
        let vT = E.finished ? 3 : 12.2 + clamp(-sl * 25, -3, 2.4);
        if (E.boostT > 0) vT += 3.2;
        if (inp.brake) vT = 3.5;
        if (!onTrail) vT = Math.min(vT, bridgeHere ? 3.4 : 4.6);
        if (E.stumble > 0) vT = Math.min(vT, 3.2);
        const acc = E.v < vT ? 3.4 : inp.brake ? 11 : !onTrail ? 8 : 2.5;
        E.v += clamp(vT - E.v, -acc * dt, acc * dt);
        // steering: the elk follows the trail by itself; you can steer too, but the grip decides how tight it can turn
        const grip = ELK_GRIP + bk * 16, maxYaw = Math.min(3.4, grip / Math.max(E.v, 2.5));
        const P = at(p, E.s + clamp(E.v * 0.55, 2.5, 7));
        const err = wrapA(Math.atan2(P.x - E.x, P.z - E.z) - E.h);
        const yaw = clamp(err * 3.4 * (inp.steer ? 0.3 : 1) - inp.steer * 2.6, -maxYaw, maxYaw);
        E.h += yaw * dt;
        E.lean = clamp(yaw * E.v * 0.02, -0.35, 0.35);
        if (!onTrail) E.offT = (E.offT || 0) + dt;
        if (!onTrail && !E.wasOff && E.v > 6.5 && !bridgeHere) { E.stumble = Math.max(E.stumble, 0.7); ENG.particles.burst(E.x, E.y + 0.4, E.z, 14, [0.3, 0.42, 0.2], 3, 0.16, 0.6, 9); }
        E.wasOff = !onTrail;
        if (!onTrail && E.v > 5 && E.offSaid <= 0) { E.offSaid = 4; if (!bridgeHere) say(Math.abs(p.K[q.i]) > 1 / 30 ? 'Oj, för fort in i kurvan! Rakt ut i blåbärsriset. Bromsa före de skarpa kurvorna.' : 'Ut i blåbärsriset! Tillbaka upp på stigen.', 2600); }
        if (bridgeHere && !onTrail && E.offSaid <= 0) { E.offSaid = 4; say('Plask! Ner i myren bredvid spången. Upp igen!', 2400); ENG.particles.burst(E.x, E.y + 0.1, E.z, 18, [0.32, 0.3, 0.2], 3.5, 0.18, 0.7, 10); }
        // the rock garden: rough going unless you hop over it or take it slowly
        if (TR.inR(E.s, TR.rocks) && Math.abs(q.lat) < 1.2) {
          if (!E.rockHit && E.v > 6.8) { E.rockHit = true; E.rockN = (E.rockN || 0) + 1; E.v = Math.max(4, E.v * 0.55); E.stumble = 0.5; say('Stenpartiet! Du snubblade på stenarna. Hoppa över dem nästa gång, eller ta det lugnt.', 2800); AUDIO.land('gravel'); }
        } else E.rockHit = false;
      }
      E.offSaid = Math.max(0, (E.offSaid || 0) - dt);
      if (racing && E.air) {   // a little air control: the elk lines itself up with the trail before it lands
        const P = at(p, E.s + clamp(E.v * 0.7, 3, 9)), err = wrapA(Math.atan2(P.x - E.x, P.z - E.z) - E.h);
        E.h += clamp(err * 2.2 - inp.steer * 1.2, -1.2, 1.2) * dt;
      }
      if (!racing) E.v = 0;
      E.x += Math.sin(E.h) * E.v * dt; E.z += Math.cos(E.h) * E.v * dt;
      // trees beside the trail
      if (E.treeCd <= 0) {
        const kx = Math.floor(E.x / 6), kz = Math.floor(E.z / 6);
        for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) {
          const Lt = TR.trunks.get((kx + a) + ',' + (kz + c)); if (!Lt) continue;
          for (const t of Lt) {
            const dx = E.x - t[0], dz = E.z - t[1], d = Math.hypot(dx, dz), r = t[2] + 0.45;
            if (d < r && d > 1e-3) { E.x = t[0] + dx / d * r; E.z = t[1] + dz / d * r; if (E.v > 3) { E.v = 2; E.treeCd = 1; E.treeN = (E.treeN || 0) + 1; say('Bonk! Rakt in i en gran.', 1800); AUDIO.land('grass'); } }
          }
        }
      }
      const q2 = locate(p, E.x, E.z, E.i, 6);
      if (Math.abs(q2.lat) > 14) { E.x -= Math.cos(p.H[q2.i]) * Math.sign(q2.lat) * 0.4; E.z += Math.sin(p.H[q2.i]) * Math.sign(q2.lat) * 0.4; }
      // vertical: ride the ground, and fly off the kickers
      const gnd = TR.ground(E.x, E.z, q2);
      if (E.lastG === null) { E.lastG = gnd; E.y = gnd; }
      if (racing && inp.jump) {
        if (!E.air) {
          const k = kickNear(E.s, 6, 0.8);
          E.vy = Math.max(E.vy, 0) + (k !== null ? 3.0 : 4.4); E.air = true; E.airT = 0; E.y += 0.02;
          AUDIO.jump();
          if (k !== null) startFlip();
        } else if (!E.flipping && E.kickAir >= 0 && E.airT < 0.45) startFlip();
      }
      E.vy -= G * dt; E.y += E.vy * dt;
      if (E.y <= gnd) {
        if (E.air && E.airT > 0.12) land();
        E.air = false; E.airT = 0; E.kickAir = -1;
        const dy = gnd - E.lastG;   // a step up (onto the boardwalk, out of the bog) is climbed, not a launch
        E.vy = Math.abs(dy) > 0.3 ? 0 : clamp(dy / Math.max(dt, 1e-3), -12, 12); E.y = gnd;
      } else if (E.y > gnd + 0.06) {
        if (!E.air) { E.air = true; E.airT = 0; E.kickAir = kickNear(E.s, 1.5, 1.5) !== null ? 0 : -1; }
      }
      if (E.air) { E.airT += dt; if (E.flipping) E.flip = Math.min(TAU, E.flip + E.flipW * dt); }
      E.lastG = gnd;
      const slA = Math.atan((TR.ground(E.x + Math.sin(E.h), E.z + Math.cos(E.h), null) - TR.ground(E.x - Math.sin(E.h), E.z - Math.cos(E.h), null)) / 2);
      E.pitch += ((E.air ? clamp(E.vy * 0.05, -0.3, 0.3) : clamp(slA, -0.5, 0.5)) - E.pitch) * Math.min(1, dt * 8);
      E.ph += dt * (E.v < 5 ? E.v * 2.1 : 6.2 + E.v * 0.78);
      if (!E.air && E.v > 7 && Math.random() < dt * 6) ENG.particles.burst(E.x - Math.sin(E.h) * 0.9, E.y + 0.1, E.z - Math.cos(E.h) * 0.9, 2, [0.42, 0.33, 0.22], 1.8, 0.12, 0.4, 8);
      if (!E.air && E.v > 1) { E.stepAcc = (E.stepAcc || 0) + dt * (6.2 + E.v * 0.78); if (E.stepAcc > 2.8) { E.stepAcc = 0; AUDIO.step('gravel', E.v > 7.5); } }
      if (racing && !E.finished && E.s >= TR.finishS) finishTrail();
      // ---- Oskar ----
      if (racing) OS.t += dt;
      const OP = TR.OSKP, tStart = OP.t[Math.round(4 / p.ds)];
      const tq = tStart + OS.t;
      let lo = 0, hi = TR.n - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (OP.t[m] < tq) lo = m; else hi = m; }
      const f = clamp((tq - OP.t[lo]) / ((OP.t[hi] - OP.t[lo]) || 1), 0, 1), sO = Math.min(TR.L - 2, (lo + f) * p.ds), vO = racing ? OP.v[lo] : 0;
      OS.s = sO; OS.v = vO;
      const [ox, oz, oh] = off(p, sO, 0.45);
      const og = TR.trailY(sO, 0.45);
      if (OS.lastG === null) { OS.lastG = og; OS.y = og; }
      OS.vy -= G * dt; OS.y += OS.vy * dt;
      if (OS.y <= og) { OS.y = og; OS.vy = Math.abs(og - OS.lastG) > 0.3 ? 0 : clamp((og - OS.lastG) / Math.max(dt, 1e-3), -12, 12); OS.air = false; } else if (OS.y > og + 0.06) OS.air = true;
      OS.lastG = og; OS.x = ox; OS.z = oz; OS.h = oh;
      OS.wheel += vO * dt / WHEEL_R; OS.crank += vO * dt * 1.6;
      const so = Math.atan((TR.trailY(sO + 0.6, 0.45) - TR.trailY(sO - 0.6, 0.45)) / 1.2);
      OS.pitch += ((OS.air ? -0.15 : so) - OS.pitch) * Math.min(1, dt * 10);
      if (racing && !OS.finished && sO >= TR.finishS - 0.5) { OS.finished = true; OS.time = TR.oskarT; if (!E.finished) say('Oskar: "Mål! Var är du, älgen?"', 2400); }
      // Oskar calls out now and then
      if (racing && !E.finished) {
        const ahead = E.s > OS.s + 1;
        if (ahead && !E.wasAhead && E.time > 3 && E.msgCd <= 0) { E.msgCd = 8; say('Oskar: "Va?! En älg som kör om mig!"', 2200); }
        if (!ahead && E.wasAhead && E.msgCd <= 0) { E.msgCd = 8; say('Oskar: "Haha, tack för det! Fatbiken rullar."', 2200); }
        E.wasAhead = ahead;
      }
      hudTrail(q);
    }
    function startFlip() {
      const tl = predictLanding(E.x, E.z, E.h, E.v, E.y, E.vy, E.i);
      E.flipping = true; E.flip = 0; E.flipW = TAU / Math.max(0.42, tl * 0.92);
    }
    function land() {
      if (E.flipping) {
        if (E.flip > TAU - 0.55) {
          E.flips++; E.boostT = 2.4; E.v = Math.min(16.5, E.v + 2.4);
          big(E.flips > 1 ? 'BACKFLIP! <small>' + E.flips + ' st · extra fart</small>' : 'BACKFLIP! <small>extra fart</small>', 1300);
          AUDIO.land('grass');
          if (E.flips === 1) timers.after(() => say('Oskar: "Vad i... En älg som gör backflip?! Det har jag aldrig sett!"', 2600), 700);
        } else {
          E.crashes++; E.v = 1.5; E.stumble = 1.2;
          big('PLUMS!', 1100); say('Älgen landade på rumpan. Hoppa tidigare, på väg upp för hoppet, så hinner den runt.', 3000);
          ENG.particles.burst(E.x, E.y + 0.3, E.z, 16, [0.42, 0.33, 0.22], 4, 0.2, 0.7, 10); AUDIO.slam(0.6);
        }
      } else if (E.airT > 0.35) AUDIO.land('grass');
      E.flipping = false; E.flip = 0;
    }
    function finishTrail() {
      E.finished = true; st.phase = 'done';
      o.onComplete?.();
      const oT = TR.oskarT, won = E.time < oT, rec = saveBest('trail', E.time);
      AUDIO.victory();
      big(won ? 'DU VANN!' : 'MÅL!', 2200);
      const P = $('mh-panel');
      const line = won ? (E.flips ? 'Oskar: "Slagen av en älg! Och de där backflipsen... helt sjukt."' : 'Oskar: "Va?! Slagen av en älg. Jag måste träna mer."')
        : oT - E.time > -4 ? 'Oskar: "Så nära! Bromsa lite senare och flippa i alla hopp, så tar du mig nästa gång."' : 'Oskar: "Haha, bra kört för en älg! Men fatbiken är snabbare i kurvorna."';
      timers.after(() => {
        P.innerHTML = `<h2>${won ? 'Du slog Oskar!' : 'Oskar vann'}</h2><p>Du: <b>${fmtT(E.time)}</b> · Oskar: <b>${fmtT(oT)}</b> (${fmtDiff(E.time, oT)})<br>${E.flips} backflip${E.flips === 1 ? '' : 's'}${E.crashes ? ', ' + E.crashes + ' plums' : ''}${rec ? ' · nytt rekord!' : best.trail ? ' · rekord ' + fmtT(best.trail) : ''}</p><p>${line}</p>
<button id="mh-again">Kör igen<small>Samma bana, ny chans mot Oskar.</small></button><button id="mh-menu">Byt bana<small>Till pumptracken eller hem.</small></button><button class="sec" id="mh-home2">Tillbaka till Bolmsö</button>`;
        P.style.display = 'block'; CHOICES.mark(P);
        $('mh-again').onclick = () => go(startTrail); $('mh-menu').onclick = () => go(() => showMenu(false)); $('mh-home2').onclick = () => exit();
      }, 1800);
    }
    function hudTrail(q) {
      $('mh-time').textContent = fmtT(E.time);
      $('mh-kmh').textContent = Math.round(E.v * 3.6);
      const tE = E.s, tO = OS.s, L = TR.finishS;
      $('mh-pe').style.left = clamp(tE / L, 0, 1) * 100 + '%'; $('mh-po').style.left = clamp(tO / L, 0, 1) * 100 + '%';
      // time gap: how long ago Oskar was where the elk is now
      if (st.phase === 'run') {
        const OP = TR.OSKP, i = clamp(Math.round(tE / TR.p.ds), 0, TR.n - 1), i4 = Math.round(4 / TR.p.ds), gap = E.time - (OP.t[i] - OP.t[i4]);
        $('mh-gap').textContent = 'Oskar ' + (gap > 0 ? 'före ' : 'efter ') + Math.abs(gap).toFixed(1).replace('.', ',') + ' s';
      } else $('mh-gap').textContent = '';
      $('mh-sub').textContent = E.flips ? E.flips + ' backflip' + (E.flips === 1 ? '' : 's') : (best.trail ? 'Rekord ' + fmtT(best.trail) : 'Slå Oskar!');
      // corner warning: going faster than the grip allows a bit ahead
      let need = 99;
      if (!E.air && st.phase === 'run') for (let s = E.s + 2; s < E.s + Math.max(8, E.v * 1.25); s += 1) { const i = clamp(Math.round(s / TR.p.ds), 0, TR.n - 1); need = Math.min(need, Math.sqrt((ELK_GRIP + TR.bank[i] * 16) * 1.5 / Math.max(1e-3, Math.abs(TR.p.K[i])))); }
      const w = $('mh-warn');
      const kk = kickNear(E.s, 16, -5);
      if (E.v > need + 0.8) { w.textContent = 'BROMSA!'; w.style.background = '#c62'; w.style.display = 'block'; }
      else if (kk !== null && !E.air && st.phase === 'run') { w.textContent = 'HOPP! Tryck hoppa på väg upp'; w.style.background = '#e08a12'; w.style.display = 'block'; }
      else w.style.display = 'none';
    }
    function trailFrame(dt, w, h, T) {
      trailStep(dt);
      const p = TR.p;
      // chase camera
      const f = [Math.sin(E.h), Math.cos(E.h)];
      const want = [E.x - f[0] * 6.4, E.y + 2.7, E.z - f[1] * 6.4];
      if (!cam) cam = want.slice();
      const k = Math.min(1, dt * 4.5);
      for (let i = 0; i < 3; i++) cam[i] += (want[i] - cam[i]) * k;
      cam[1] = Math.max(cam[1], TR.groundXZ(cam[0], cam[2]) + 1.0);
      const eye = cam.slice(), tgt = [E.x + f[0] * 4, E.y + 1.3, E.z + f[1] * 4];
      if (window.__mtbCam) { eye.splice(0, 3, ...window.__mtbCam.eye); tgt.splice(0, 3, ...window.__mtbCam.tgt); }
      elkSkinned = false;
      const elkSt = { sp: E.air ? 0 : Math.max(E.v, 0), ph: E.ph, swim: false, wasAirborne: E.air && E.airT > 0.08, idle: E.v < 0.3 ? 4 : 0, ramT: 0, drivePose: null };
      const piv = 1.25;
      const EM = M4.ch(M4.T(E.x, E.y + (E.air ? 0 : Math.abs(Math.sin(E.ph)) * 0.1 * (E.v > 7.6 ? 1 : 0)), E.z), M4.RY(E.h), M4.RX(-E.pitch), M4.RZ(E.lean || 0),
        M4.T(0, piv, 0), M4.RX(-E.flip), M4.T(0, -piv, 0), M4.RX(E.stumble > 0 ? Math.sin(E.stumble * 18) * 0.08 : 0));
      const scene = shadow => {
        ENG.draw(TR.mesh, M4.id(), 0);
        if (o.ford) drawFord(M4.ch(M4.T(TR.fordAt.x, TR.fordAt.y, TR.fordAt.z), M4.RY(TR.fordAt.h)), false, eye, shadow);
        drawElkAt(EM, elkSt);
        drawOskarOnBike({ x: OS.x, y: OS.y, z: OS.z, h: OS.h, pitch: OS.pitch, wheel: OS.wheel, crank: OS.crank, lean: 0.5, stand: OS.air ? 0.8 : 0.35, dt }, eye, shadow);
      };
      if (ENG.shadowsEnabled() && ENG.beginShadow([E.x, E.y, E.z])) {
        scene(true);
        for (const tb of TR.trees) ENG.drawInstanced(tb, eye, f[0], f[1], 200, 0, false);
        ENG.drawInstanced(TR.folB[3].b, eye, f[0], f[1], 60, 0, false);
        ENG.endShadow();
      }
      ENG.beginFrame(w, h, eye, tgt, T, { elkPos: [E.x, E.y + 1, E.z], spotOn: 0, fogNear: 45, fogFar: 330, fogColor: [0.66, 0.74, 0.76], fov: 1.02 + Math.min(0.18, E.v * 0.01) });
      ENG.setBlend(false, false, false); ENG.setCull(false); ENG.draw(skyMesh, M4.T(eye[0], 0, eye[2]), 3); ENG.setCull(true); ENG.setBlend(false, false, true);
      scene(false);
      if (TR.bogMs) ENG.draw(TR.bogMs, M4.id(), 7);
      ENG.bindModelTex(signTexture()); ENG.draw(TR.signMs, M4.id(), 6);
      for (const tb of TR.trees) ENG.drawInstanced(tb, eye, f[0], f[1], 330, 0.35, true);
      for (const fb of TR.folB) ENG.drawInstanced(fb.b, eye, f[0], f[1], fb.d, fb.sw, false);
      ENG.particles.update(dt); ENG.particles.draw();
      if (ENG.xmas && window.__drawSnow) window.__drawSnow(eye);
      ENG.flushGlow();
      AUDIO.update(dt, { speed: E.v, swim: false, nearestSirenDist: 999, sirenActive: false, heliDist: 999, heliActive: false, inForest: true });
    }

    // ================================================================================================
    // the pump-track race: 3 laps against Oskar
    // ================================================================================================
    const PE = {}, PO = {};
    const LAPS = 3;
    function startPump() {
      if (!PT) buildPump();
      st.mode = 'pump'; st.phase = 'count'; st.t = 0; st.count = 3.4; cam = null;
      $('mh-panel').style.display = 'none'; showButtons('pump'); $('mh-title').textContent = 'Pumptracken';
      Object.assign(PE, { s: PT.L - 3, v: 0, p: 0, lap: -1, time: 0, lapT: 0, laps: [], finished: false, wheel: 0, good: 0, bad: 0, lastS: PT.L - 3, msgCd: 0, praise: 0 });
      Object.assign(PO, { s: PT.L - 3, v: 0, p: 0, lap: -1, time: 0, finished: false, wheel: 0, crank: 0, lastS: PT.L - 3 });
      say('Oskar: "På pumptracken trampar man inte. Tryck ner i nedförslutet efter varje vall och i doseringarna, och släpp upp i uppförslutet. Tre varv!"', 6500);
    }
    function lapCross(r, prevS) { return prevS > PT.L - 4 && r.s >= PT.L ? true : (prevS < 4 && prevS > r.s); }
    function pumpStepAll(dt) {
      const inp = input();
      if (st.phase === 'count') {
        st.count -= dt; const c = Math.ceil(st.count - 0.4);
        big(c > 0 ? String(c) : 'KÖR!');
        if (st.count <= 0.4) { st.phase = 'run'; big('KÖR!', 800); PE.v = 3.4; PO.v = 3.4; }
        return;
      }
      const N = 4, h = dt / N;
      for (let k = 0; k < N; k++) {
        // the elk
        if (!PE.finished) {
          const prev = PE.s;
          const sl = pumpStep(PE, inp.push ? 1 : 0, 1.0, h);
          PE.time += h;
          if (PE.s >= PT.L) {
            PE.s -= PT.L; PE.lap++;
            if (PE.lap > 0) {
              PE.laps.push(PE.time - PE.lapT);
              if (PE.lap >= LAPS) finishPump();
              else big('VARV ' + (PE.lap + 1) + ' / ' + LAPS + '<small>' + fmtT(PE.laps[PE.laps.length - 1]) + '</small>', 1200);
            }
            PE.lapT = PE.time;
          }
          if (inp.push && Math.abs(sl) > 0.08) { if (sl < 0) PE.good += h; else PE.bad += h; }
        } else { pumpStep(PE, 0, 1, h); if (PE.s >= PT.L) PE.s -= PT.L; PE.v *= 1 - h * 0.6; }
        // Oskar: he has the rhythm in his body
        if (!PO.finished || true) {
          const sAhead = PO.s + PO.v * 0.05, slA = arrAt(PT.p, PT.slope, sAhead), kA = Math.abs(arrAt(PT.p, PT.p.K, sAhead));
          pumpStep(PO, slA < -0.02 || kA > 1 / 10 ? 1 : 0, OSK_PUMP.eff, h);
          if (!PO.finished) PO.time += h;
          if (PO.s >= PT.L) { PO.s -= PT.L; PO.lap++; if (PO.lap >= LAPS && !PO.finished) { PO.finished = true; if (!PE.finished) say('Oskar: "I mål! Kom igen, älgen, pumpa!"', 2200); } }
        }
      }
      // feedback on the timing
      PE.msgCd = Math.max(0, PE.msgCd - dt);
      if (PE.bad > 1.2 && PE.msgCd <= 0) { PE.msgCd = 7; PE.bad = 0; PE.good = 0; say('Du trycker i uppförslutet, då bromsar du! Släpp på väg upp, tryck på väg ner.', 2800); }
      if (PE.good > 4 && PE.msgCd <= 0) { PE.msgCd = 9; PE.good = 0; PE.bad = 0; say(PE.v > 7 ? 'Oskar: "Snyggt pumpat, älgen! Nu flyger du!"' : 'Bra! Fortsätt trycka ner i nedförslutet.', 2200); }
      PE.wheel += PE.v * dt / 0.3; PO.wheel += PO.v * dt / WHEEL_R; PO.crank += dt * 0.6;
    }
    const OSK_PUMP = { eff: 0.93 };
    function finishPump() {
      PE.finished = true; st.phase = 'done';
      o.onComplete?.();
      // if Oskar is still riding, he finishes his laps at the speed he has
      let oT = PO.time;
      if (!PO.finished) { const r = Object.assign({}, PO); let t = PO.time; while (r.lap < LAPS && t < PO.time + 200) { const sl = arrAt(PT.p, PT.slope, r.s + r.v * 0.05), kk = Math.abs(arrAt(PT.p, PT.p.K, r.s)); pumpStep(r, sl < -0.02 || kk > 0.1 ? 1 : 0, OSK_PUMP.eff, 1 / 120); t += 1 / 120; if (r.s >= PT.L) { r.s -= PT.L; r.lap++; } } oT = t; }
      PO.finalT = oT;
      const won = PE.time < oT, rec = saveBest('pump', PE.time), bl = Math.min(...PE.laps);
      AUDIO.victory();
      big(won ? 'DU VANN!' : 'MÅL!', 2200);
      const line = won ? 'Oskar: "Slagen på pumptracken av en älg på skateboard. Det här berättar vi inte för Åsa."'
        : 'Oskar: "' + (oT - PE.time > -3 ? 'Nästan! Tryck lite tidigare i nedförslutet, och pumpa ur doseringarna.' : 'Pumpa i takt med vallarna: ner, upp, ner, upp. Det sitter i kroppen efter ett tag!') + '"';
      timers.after(() => {
        const P = $('mh-panel');
        P.innerHTML = `<h2>${won ? 'Du slog Oskar!' : 'Oskar vann'}</h2><p>Du: <b>${fmtT(PE.time)}</b> · Oskar: <b>${fmtT(oT)}</b> (${fmtDiff(PE.time, oT)})<br>Bästa varv ${fmtT(bl)}${rec ? ' · nytt rekord!' : best.pump ? ' · rekord ' + fmtT(best.pump) : ''}</p><p>${line}</p>
<button id="mh-again">Kör igen<small>Tre nya varv mot Oskar.</small></button><button id="mh-menu">Byt bana<small>Till svarta SM-banan eller hem.</small></button><button class="sec" id="mh-home2">Tillbaka till Bolmsö</button>`;
        P.style.display = 'block'; CHOICES.mark(P);
        $('mh-again').onclick = () => go(startPump); $('mh-menu').onclick = () => go(() => showMenu(false)); $('mh-home2').onclick = () => exit();
      }, 1800);
    }
    const meter = $('mh-meter'), mctx = meter.getContext('2d');
    function hudPump() {
      $('mh-time').textContent = fmtT(PE.time);
      $('mh-kmh').textContent = Math.round(PE.v * 3.6);
      $('mh-sub').textContent = 'Varv ' + clamp(PE.lap + 1, 1, LAPS) + ' / ' + LAPS + (best.pump ? ' · rekord ' + fmtT(best.pump) : '');
      if (st.phase === 'run' || st.phase === 'done') {
        const dE = PE.lap * PT.L + PE.s, dO = PO.lap * PT.L + PO.s, gap = (dO - dE) / Math.max(2, PO.v);
        $('mh-gap').textContent = 'Oskar ' + (gap > 0 ? 'före ' : 'efter ') + Math.abs(gap).toFixed(1).replace('.', ',') + ' s';
      } else $('mh-gap').textContent = '';
      // the pump meter: the track's profile just ahead; green where you should push, red where you should let up
      const W = meter.width, H = meter.height, c = mctx;
      c.clearRect(0, 0, W, H);
      const s0 = PE.s - 2, s1 = PE.s + 11, X = s => (s - s0) / (s1 - s0) * W, Y = y => H - 26 - (y - PT.ground - 0.15) * 95;
      for (let s = s0; s < s1; s += 0.2) {
        const sl = arrAt(PT.p, PT.slope, s), kk = Math.abs(arrAt(PT.p, PT.p.K, s)), push = sl < -0.035 || (Math.abs(sl) < 0.035 && kk > 1 / 10);
        c.strokeStyle = push ? '#5fd35f' : sl > 0.035 ? '#e0533d' : '#bbb'; c.lineWidth = 7;
        c.beginPath(); c.moveTo(X(s), Y(arrAt(PT.p, PT.base, s))); c.lineTo(X(s + 0.2), Y(arrAt(PT.p, PT.base, s + 0.2))); c.stroke();
      }
      const ex = X(PE.s), ey = Y(arrAt(PT.p, PT.base, PE.s));
      c.fillStyle = '#ffd23a'; c.beginPath(); c.arc(ex, ey - 9, 9, 0, 7); c.fill();
      const sl = arrAt(PT.p, PT.slope, PE.s + PE.v * 0.06), kk = Math.abs(arrAt(PT.p, PT.p.K, PE.s));
      c.font = '800 24px system-ui,sans-serif'; c.textAlign = 'left'; c.fillStyle = '#fff';
      c.fillText(sl < -0.035 ? 'TRYCK NER!' : sl > 0.035 ? 'SLÄPP UPP' : kk > 1 / 10 ? 'TRYCK I DOSERINGEN!' : '', 14, H - 6);
      c.textAlign = 'right'; c.fillStyle = PE.p > 0.5 ? '#ffd23a' : '#9ab'; c.fillText(PE.p > 0.5 ? '▼ trycker' : '▲ lättar', W - 12, H - 6);
    }
    function pumpPose(r, lat) {
      const A = at(PT.p, r.s), x = A.x + Math.cos(A.h) * lat, z = A.z - Math.sin(A.h) * lat, y = PT.topY(r.s, lat);
      const pitch = Math.atan(arrAt(PT.p, PT.slope, r.s));
      const i = Math.round(r.s / PT.p.ds), sg = PT.p.K[PT.p.idx(i)] >= 0 ? 1 : -1, roll = -Math.atan(arrAt(PT.p, PT.bank, r.s)) * sg;   // topY rises towards the outside of the curve
      return { x, y, z, h: A.h, pitch, roll };
    }
    function pumpFrame(dt, w, h, T) {
      pumpStepAll(dt);
      const e = pumpPose(PE, -0.55), q = pumpPose(PO, 0.55);
      const f = [Math.sin(e.h), Math.cos(e.h)];
      const want = [e.x - f[0] * 6.2, e.y + 3.4, e.z - f[1] * 6.2];
      if (!cam) cam = want.slice();
      const k = Math.min(1, dt * 3.5);
      for (let i = 0; i < 3; i++) cam[i] += (want[i] - cam[i]) * k;
      cam[1] = Math.max(cam[1], PT.field(cam[0], cam[2]) + 1.6);
      const eye = cam.slice(), tgt = [e.x + f[0] * 3, e.y + 1.0, e.z + f[1] * 3];
      if (window.__mtbCam) { eye.splice(0, 3, ...window.__mtbCam.eye); tgt.splice(0, 3, ...window.__mtbCam.tgt); }
      elkSkinned = false;
      const crouch = 1 - PE.p;
      const elkSt = { sp: 0, ph: 0, swim: false, wasAirborne: false, idle: 0, ramT: 0, drivePose: null, board: { crouch } };
      const BM = M4.ch(M4.T(e.x, e.y, e.z), M4.RY(e.h), M4.RX(-e.pitch), M4.RZ(e.roll));
      const scene = shadow => {
        ENG.draw(PT.mesh, M4.id(), 0);
        if (o.ford) drawFord(M4.ch(M4.T(PT.fordAt.x, PT.fordAt.y, PT.fordAt.z), M4.RY(PT.fordAt.h)), false, eye, shadow);
        drawBoard(BM, PE.wheel);
        drawElkAt(M4.ch(BM, M4.T(0, BOARD_Y - crouch * 0.22, -0.05)), elkSt);
        drawOskarOnBike({ x: q.x, y: q.y, z: q.z, h: q.h, pitch: q.pitch, roll: q.roll, wheel: PO.wheel, crank: 0.4, lean: 0.55, stand: 0.6 + PO.p * 0.4, dt }, eye, shadow);
      };
      if (ENG.shadowsEnabled() && ENG.beginShadow([e.x, e.y, e.z])) { scene(true); for (const tb of PT.trees) ENG.drawInstanced(tb, eye, f[0], f[1], 200, 0, false); ENG.endShadow(); }
      ENG.beginFrame(w, h, eye, tgt, T, { elkPos: [e.x, e.y + 1, e.z], spotOn: 0, fogNear: 120, fogFar: 700 });
      ENG.setBlend(false, false, false); ENG.setCull(false); ENG.draw(skyMesh, M4.T(eye[0], 0, eye[2]), 3); ENG.setCull(true); ENG.setBlend(false, false, true);
      scene(false);
      ENG.bindModelTex(signTexture()); ENG.draw(PT.signMs, M4.id(), 6);
      for (const tb of PT.trees) ENG.drawInstanced(tb, eye, f[0], f[1], 600, 0.35, false);
      ENG.drawInstanced(PT.grass, eye, f[0], f[1], 60, 0.5, false);
      ENG.particles.update(dt); ENG.particles.draw();
      if (ENG.xmas && window.__drawSnow) window.__drawSnow(eye);
      ENG.flushGlow();
      hudPump();
      AUDIO.update(dt, { speed: PE.v, swim: false, nearestSirenDist: 999, sirenActive: false, heliDist: 999, heliActive: false, inForest: false });
    }
    // the arrival / menu view: a slow look around the pump track
    function menuFrame(dt, w, h, T) {
      st.t += dt;
      const a = st.t * 0.08 + 0.6, eye = [7 + Math.cos(a) * 46, 13, 10 + Math.sin(a) * 40], tgt = [7, 1, 10];
      elkSkinned = false;
      ENG.beginFrame(w, h, eye, tgt, T, { elkPos: tgt, spotOn: 0, fogNear: 120, fogFar: 700 });
      ENG.setBlend(false, false, false); ENG.setCull(false); ENG.draw(skyMesh, M4.T(eye[0], 0, eye[2]), 3); ENG.setCull(true); ENG.setBlend(false, false, true);
      ENG.draw(PT.mesh, M4.id(), 0);
      if (o.ford) drawFord(M4.ch(M4.T(PT.fordAt.x, PT.fordAt.y, PT.fordAt.z), M4.RY(PT.fordAt.h)), true, eye);
      ENG.bindModelTex(signTexture()); ENG.draw(PT.signMs, M4.id(), 6);
      const f = [tgt[0] - eye[0], tgt[2] - eye[2]], fl = Math.hypot(f[0], f[1]);
      for (const tb of PT.trees) ENG.drawInstanced(tb, eye, f[0] / fl, f[1] / fl, 600, 0.35, false);
      ENG.drawInstanced(PT.grass, eye, f[0] / fl, f[1] / fl, 70, 0.5, false);
      if (ENG.xmas && window.__drawSnow) window.__drawSnow(eye);
      ENG.flushGlow();
      AUDIO.update(dt, { speed: 0, swim: false, nearestSirenDist: 999, sirenActive: false, heliDist: 999, heliActive: false, inForest: false });
    }
    function frame(dt, w, h, T) {
      if (window.__mtbDt) dt = window.__mtbDt;   // test hook: fixed time step
      if (st.mode === 'drive') driveFrame(dt, w, h, T);
      else if (st.mode === 'trail') trailFrame(dt, w, h, T);
      else if (st.mode === 'pump') pumpFrame(dt, w, h, T);
      else menuFrame(dt, w, h, T);
    }

    // ================================================================================================
    // Oskar's question on Bolmsö: a little card with Ja / Nej
    // ================================================================================================
    // keyboard shortcuts for the choice panels: on a computer the mouse may be locked to the game
    // the panels and Oskar's question are marked with CHOICES (src/choices.js): number keys and Enter pick their buttons
    const inviteTimers = createActivityTimers();
    let askCb = null;
    function invite(cb, tip) {
      askCb = cb;
      ask.innerHTML = `<p><b>Oskar:</b> "Tjena älgen! Vill du hänga med till Värnamo och cykla? På Borgen har de en fantastisk stig jag vill visa dig, och en pumptrack!"</p><button id="mtb-yes">Ja, gärna!</button><button class="sec" id="mtb-no">Nej tack</button><small class="ck-tip">Tryck 1 eller Enter för ja, 2 eller Esc för nej</small>`;
      if (tip) ask.querySelector('p').textContent = 'Oskar: "' + tip + '"';
      ask.style.display = 'block'; CHOICES.mark(ask, { esc: true });
      $('mtb-yes').onclick = () => answer(true); $('mtb-no').onclick = () => answer(false);
      inviteTimers.after(() => answer(false, true), 16000);
    }
    function cancelInvite() {
      askCb = null; inviteTimers.clear();
      ask.style.display = 'none';
    }
    function answer(yes, timeout) {
      if (!askCb) return;
      const cb = askCb;
      cancelInvite();
      cb(!!yes, !!timeout);
    }

    return {
      start, exit, reset, frame, invite, answer, cancelInvite,
      get active() { return st.active; }, get starting() { return !!st.starting; }, get inviteOpen() { return !!askCb; }, get mode() { return st.mode; },
      // test hooks
      _go: m => { if (m === 'trail') startTrail(); else if (m === 'pump') startPump(); else if (m === 'menu') showMenu(true); else { st.mode = 'drive'; drv.t = 0; drv.armed = false; } },
      _trailStep: dt => trailStep(dt), _rebuildTrail: () => { TR = null; }, _pumpStep: dt => pumpStepAll(dt), _K: K, _TB: TB, _st: st, _E: E, _OS: OS, _arr: (A, s) => arrAt(PT.p, A, s), _snapCam: () => { cam = null; }, _PE: PE, _PO: PO, _PUMP: PUMP, _OSK_PUMP: OSK_PUMP, _OSK_TRAIL: OSK_TRAIL, _drv: drv, _build: () => { if (!TR) buildTrail(); if (!PT) buildPump(); if (!DRV) buildDrive(); return { TR, PT, DRV }; },
      drawRack: (M, eye) => { ENG.draw(rackMs, M); drawBike(M4.ch(M, M4.T(0, 0.47, -2.72), M4.RY(Math.PI / 2)), 0, 0.7, eye); },
    };
  }
  return { create };
})();
