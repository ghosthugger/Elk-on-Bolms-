// The family's three cars: Åsa and Oskar's red Ford Kuga, Gösta's Volvo XC90 (2006, Ocean Race blue) and
// Urban and Lisa's black Kia EV6. Everything is computed when the game loads, so nothing is downloaded.
//   Each half of a body is two smooth surfaces, the lower body and the cabin. Windows, lamps, grilles, wheel arches and
//   door gaps are cut out of those surfaces, so their edges stay sharp however close the elk comes, then it is mirrored.
//   Every vertex says what it is made of (UV.x = MAT below); the engine's draw mode 11 gives each its own shine.
// Local frame: +z forward, +x the car's left, y = 0 on the ground, z = 0 halfway along the car.
const FAMILY_CARS = (() => {
  const TAU = Math.PI * 2, MODE = 11;
  const MAT = { PAINT: 0, GLASS: 1, METAL: 2, MATTE: 3, LAMP: 4, RED: 5, GLOSS: 6 };
  const NEAR = typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches ? 14 : 38;   // metres: beyond this the simple version of a car is drawn (sooner on phones)
  const COL = { glass: [0.03, 0.037, 0.042], gap: [0.012, 0.012, 0.014], plastic: [0.05, 0.052, 0.055], black: [0.014, 0.014, 0.016],
    chrome: [0.86, 0.87, 0.89], alu: [0.68, 0.69, 0.72], lamp: [0.4, 0.43, 0.48], led: [1, 1, 1], red: [0.5, 0.012, 0.015],
    redLit: [0.95, 0.05, 0.04], amber: [0.95, 0.42, 0.06], tyre: [0.032, 0.032, 0.034], white: [0.9, 0.9, 0.88] };

  // ---------- curves ----------
  const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  // smooth curve y(x) through points sorted by rising x, without overshoot
  function through(pts) {
    const n = pts.length, s = [], m = [];
    for (let i = 0; i < n - 1; i++) s.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
    for (let i = 0; i < n; i++) m.push(i === 0 ? s[0] : i === n - 1 ? s[n - 2] : s[i - 1] * s[i] <= 0 ? 0 : 2 * s[i - 1] * s[i] / (s[i - 1] + s[i]));
    return x => {
      if (x <= pts[0][0]) return pts[0][1];
      if (x >= pts[n - 1][0]) return pts[n - 1][1];
      let i = 0; while (x > pts[i + 1][0]) i++;
      const h = pts[i + 1][0] - pts[i][0], t = (x - pts[i][0]) / h, t2 = t * t, t3 = t2 * t;
      return pts[i][1] * (2 * t3 - 3 * t2 + 1) + m[i] * h * (t3 - 2 * t2 + t) + pts[i + 1][1] * (3 * t2 - 2 * t3) + m[i + 1] * h * (t3 - t2);
    };
  }
  // B-spline that starts and ends at the first and last point and rounds off the ones between (t = 0..1)
  function bspline(pts) {
    const P = [pts[0], pts[0], ...pts, pts[pts.length - 1], pts[pts.length - 1]], n = P.length - 3;
    return t => {
      const q = clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(q)), f = q - i, g = 1 - f;
      const a = g * g * g / 6, b = (3 * f * f * f - 6 * f * f + 4) / 6, c = (3 * g * g * g - 6 * g * g + 4) / 6, d = f * f * f / 6;
      return [0, 1].map(k => P[i][k] * a + P[i + 1][k] * b + P[i + 2][k] * c + P[i + 3][k] * d);
    };
  }

  // ---------- the two surfaces of a body ----------
  // Lower body: a plan outline (front centre, round the corner, along the side, rear centre) that is pulled in by the
  // section of the nose, the side or the tail, and closed by the bonnet. a = metres along the outline, b = 0..1 upwards.
  const EDGE = 0.72;   // b where the wall ends and the bonnet (or roof) begins
  function lowerBody(S) {
    const out = bspline(S.plan), N = 400, tab = [0], top = through(S.top), bot = through(S.bottom);
    let q = out(0);
    for (let i = 1; i <= N; i++) { const p = out(i / N); tab.push(tab[i - 1] + Math.hypot(p[0] - q[0], p[1] - q[1])); q = p; }
    const len = tab[N], plan = s => { let lo = 0, hi = N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tab[m] <= s) lo = m; else hi = m; } return out((lo + (s - tab[lo]) / (tab[hi] - tab[lo])) / N); };
    const sec = [S.nose, S.side, S.tail].map(bspline);
    const pos = (s, b) => {
      const p = plan(s), a0 = plan(Math.max(0, s - 0.01)), a1 = plan(Math.min(len, s + 0.01));
      let tx = a1[0] - a0[0], tz = a1[1] - a0[1]; const l = Math.hypot(tx, tz) || 1;
      const nx = -tz / l, nz = tx / l, v = Math.min(1, b / EDGE);
      const wf = nz > 0 ? nz * nz : 0, wr = nz < 0 ? nz * nz : 0, ws = 1 - wf - wr;
      const F = sec[0](v), D = sec[1](v), R = sec[2](v);
      let d = F[0] * wf + D[0] * ws + R[0] * wr;
      const h = F[1] * wf + D[1] * ws + R[1] * wr, y0 = bot(p[1]), y1 = top(p[1]);
      let y = lerp(y0, y1, h);
      if (ws > 0.01) for (const [z, y2, w, tall, amt] of S.bulges) d -= ws * amt * Math.exp(-(((p[1] - z) / w) ** 2) - (((y - y2) / tall) ** 2));
      let x = Math.max(0, p[0] - nx * d), z = p[1] - nz * d;
      if (b > EDGE) {
        const k = 1 - (b - EDGE) / (1 - EDGE);
        y += S.crown * (1 - k * k) * smooth(0, 0.75, p[0]); x *= k;
        if (S.bonnet) y += S.bonnet(x, z) * smooth(0, 0.25, 1 - k) * smooth(S.L / 2 - 0.12, S.L / 2 - 0.5, z);
      }
      return [x, y, z];
    };
    return { pos, len, nrm: normalOf(pos, len) };
  }
  // Cabin: an outline at the waistline and one at the roof edge, with the roof on top. a = 0..1 front to rear.
  function cabin(S) {
    const lo = bspline(S.waist), hi = bspline(S.roofEdge), yb = through(S.top), yr = through(S.roof);
    const sec = bspline([[0, 0], [0.24, 0.27], [0.52, 0.57], [0.78, 0.82], [0.93, 0.94], [1.03, 0.985], [1.16, 1]]);
    const pos = (a, b) => {
      const p = lo(a), q = hi(a), [t, h] = sec(Math.min(1, b / EDGE));
      let x = Math.max(0, lerp(p[0], q[0], t)), z = lerp(p[1], q[1], t), y = lerp(yb(p[1]) - 0.05, yr(q[1]), h);
      if (b > EDGE) { const k = 1 - (b - EDGE) / (1 - EDGE); x *= k; y += 0.035 * (1 - k * k) * smooth(0, 0.5, q[0]); }
      return [x, y, z];
    };
    return { pos, len: 1, nrm: normalOf(pos, 1) };
  }
  function normalOf(pos, len) {
    const ea = len * 0.002, eb = 0.004;
    return (a, b) => {
      a = clamp(a, ea * 2, len - ea * 2); b = Math.min(b, 1 - eb * 2);
      const p = pos(a - ea, b), q = pos(a + ea, b), r = pos(a, Math.max(0, b - eb)), s = pos(a, b + eb);
      const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = s[0] - r[0], vy = s[1] - r[1], vz = s[2] - r[2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
      return [x / l, y / l, z / l];
    };
  }

  // ---------- cutting ----------
  // A vertex is [x, y, z, nx, ny, nz, a, b]; a piece is { v: its corners (convex), m: material, c: colour }.
  function tessellate(surf, na, nb, bTop, m, c) {
    const V = [], out = [];
    for (let i = 0; i <= na; i++) { V.push([]); for (let j = 0; j <= nb; j++) { const a = surf.len * i / na, b = bTop * j / nb; V[i].push([...surf.pos(a, b), ...surf.nrm(a, b), a, b]); } }
    for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) {
      const A = V[i][j], B = V[i + 1][j], C = V[i + 1][j + 1], D = V[i][j + 1];
      out.push({ v: [A, B, C], m, c }, { v: [A, C, D], m, c });
    }
    return out;
  }
  const mid = (p, q, t) => p.map((x, i) => x + (q[i] - x) * t);
  // split a convex piece where f changes sign: [the part with f < 0, the part with f >= 0], null when there is none
  function split(v, f) {
    const d = v.map(f), neg = [], posi = [];
    if (d.every(x => x < 1e-6)) return [v, null];
    if (d.every(x => x > -1e-6)) return [null, v];
    for (let i = 0; i < v.length; i++) {
      const j = (i + 1) % v.length;
      (d[i] < 0 ? neg : posi).push(v[i]);
      if ((d[i] < 0) !== (d[j] < 0)) { const e = mid(v[i], v[j], d[i] / (d[i] - d[j])); neg.push(e); posi.push(e); }
    }
    return [neg.length > 2 ? neg : null, posi.length > 2 ? posi : null];
  }
  // give the part of the pieces inside every f a new material (or cut it away, m = null)
  function cut(pieces, where, fs, m, c) {
    const out = [];
    for (const t of pieces) {
      let inside = where(t.v) && !fs.some(f => t.v.every(v => f(v) >= 0)) ? t.v : null;
      for (const f of fs) if (inside) inside = split(inside, f)[0];
      if (!inside) { out.push(t); continue; }
      // slice off only along the edges that really bound the part inside, to keep the number of pieces down
      let v = t.v;
      for (const f of fs) if (v && (fs.length === 1 || inside.filter(p => Math.abs(f(p)) < 1e-5).length > 1)) { const [a, b] = split(v, f); v = a; if (b) out.push({ v: b, m: t.m, c: t.c }); }
      if (m !== null && v) out.push({ v, m, c });
    }
    return out;
  }
  // a convex polygon with rounded corners as half-planes; pick reads its two coordinates from a vertex
  function poly(pick, pts, r = 0) {
    let P = pts;
    if (r) {
      P = [];
      pts.forEach((p, i) => {
        const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length];
        const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
        const A = mid(p, a, Math.min(0.45, r / la)), B = mid(p, b, Math.min(0.45, r / lb));
        for (const t of [0, 0.33, 0.67, 1]) P.push(mid(mid(A, p, t), mid(p, B, t), t));
      });
    }
    let area = 0;
    P.forEach((p, i) => { const q = P[(i + 1) % P.length]; area += p[0] * q[1] - q[0] * p[1]; });
    const s = area > 0 ? 1 : -1;
    return P.map((p, i) => {
      const q = P[(i + 1) % P.length], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
      return v => { const w = pick(v); return s * ((w[0] - p[0]) * dy - (w[1] - p[1]) * dx) / l; };
    });
  }
  const line = (pick, a, b, w) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), nx = -dy / l * w / 2, ny = dx / l * w / 2;
    return poly(pick, [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]]);
  };
  const SIDE = v => [v[2], v[1]], WRAP = v => [v[6], v[1]], PARAM = v => [v[6], v[7]];
  const isSide = v => v[0][3] + v[1][3] + v[2][3] > 1.5, isWall = v => v[0][7] <= EDGE + 0.02, any = () => true;

  // ---------- loose parts ----------
  function put(g, a, b, c, na, nb, nc, m, col, both) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    if (fx * fx + fy * fy + fz * fz < 1e-14) return;
    const uv = [[m, 0], [m, 0], [m, 0]];
    const flip = fx * (na[0] + nb[0] + nc[0]) + fy * (na[1] + nb[1] + nc[1]) + fz * (na[2] + nb[2] + nc[2]) < 0;
    if (flip) g.tri(a, c, b, col, [na, nc, nb], uv); else g.tri(a, b, c, col, [na, nb, nc], uv);
    if (both) {
      const X = p => [-p[0], p[1], p[2]];
      if (flip) g.tri(X(a), X(b), X(c), col, [X(na), X(nb), X(nc)], uv); else g.tri(X(a), X(c), X(b), col, [X(na), X(nc), X(nb)], uv);
    }
  }
  const unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
  const dirOf = (M, n) => unit([M[0] * n[0] + M[4] * n[1] + M[8] * n[2], M[1] * n[0] + M[5] * n[1] + M[9] * n[2], M[2] * n[0] + M[6] * n[1] + M[10] * n[2]]);
  // a rounded block (e = 1 is an ellipsoid, small e nearly a box), sizes as for Geo.box
  function pebble(g, M, sx, sy, sz, m, col, both = true, e = 0.35, seg = 14, ring = 8) {
    const pw = (x, k) => Math.sign(x) * Math.abs(x) ** k, P = [], N = [];
    for (let j = 0; j <= ring; j++) { P.push([]); N.push([]); for (let i = 0; i <= seg; i++) {
      const t = j / ring * Math.PI, a = i / seg * TAU, st = Math.sin(t), ct = Math.cos(t), sa = Math.sin(a), ca = Math.cos(a);
      P[j].push(tp(M, [pw(st, e) * pw(ca, e) * sx / 2, pw(ct, e) * sy / 2, pw(st, e) * pw(sa, e) * sz / 2]));
      N[j].push(dirOf(M, [pw(st, 2 - e) * pw(ca, 2 - e) / sx, pw(ct, 2 - e) / sy, pw(st, 2 - e) * pw(sa, 2 - e) / sz]));
    } }
    for (let j = 0; j < ring; j++) for (let i = 0; i < seg; i++) {
      put(g, P[j][i], P[j + 1][i], P[j + 1][i + 1], N[j][i], N[j + 1][i], N[j + 1][i + 1], m, col, both);
      put(g, P[j][i], P[j + 1][i + 1], P[j][i + 1], N[j][i], N[j + 1][i + 1], N[j][i + 1], m, col, both);
    }
  }
  function slab(g, M, sx, sy, sz, m, col, both = false) {
    for (let k = 0; k < 3; k++) for (const s of [1, -1]) {
      const n = [0, 0, 0]; n[k] = s;
      const c = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([p, q]) => { const v = [0, 0, 0]; v[k] = s; v[(k + 1) % 3] = p; v[(k + 2) % 3] = q; return tp(M, [v[0] * sx / 2, v[1] * sy / 2, v[2] * sz / 2]); });
      const w = dirOf(M, n);
      put(g, c[0], c[1], c[2], w, w, w, m, col, both); put(g, c[0], c[2], c[3], w, w, w, m, col, both);
    }
  }
  function rod(g, pts, r, m, col, both = true, seg = 6) {
    const rings = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], d = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      const s = unit(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [d[2], 0, -d[0]]), u = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]];
      return Array.from({ length: seg + 1 }, (_, k) => { const t = k / seg * TAU, n = [0, 1, 2].map(q => s[q] * Math.cos(t) + u[q] * Math.sin(t)); return [[0, 1, 2].map(q => p[q] + n[q] * r), n]; });
    });
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < seg; k++) {
      const [A, B, C, D] = [rings[i][k], rings[i + 1][k], rings[i + 1][k + 1], rings[i][k + 1]];
      put(g, A[0], B[0], C[0], A[1], B[1], C[1], m, col, both); put(g, A[0], C[0], D[0], A[1], C[1], D[1], m, col, both);
    }
  }
  // letters for badges and number plates, as strokes on a 2 x 4 grid
  const FONT = { A: '0024 2440 1232', B: '0004 0424 2422 0222 2220 2000', C: '2404 0400 0020', E: '2404 0400 0020 0212', F: '2404 0400 0212', G: '2404 0400 0020 2022 2212', I: '1014',
    K: '0004 0224 0220', L: '0400 0020', M: '0004 0412 1224 2420', N: '0004 0420 2024', O: '0004 0424 2420 2000', R: '0004 0424 2422 2202 1220', S: '2404 0402 0222 2220 2000', T: '0424 1410', U: '0400 0020 2024', V: '0410 1024', Y: '0412 2412 1210' };
  // text on the plane of M (x to the reader's right, y up, z towards the reader)
  function letters(g, M, text, h, gap, w, m, col) {
    const cw = h * 0.5, all = text.length * cw + (text.length - 1) * gap;
    [...text].forEach((ch, i) => {
      const x0 = -all / 2 + i * (cw + gap);
      for (const s of (FONT[ch] || '').split(' ')) {
        if (!s) continue;
        const A = ch === 'A' && s === '0024' ? [0, 0, 1, 4] : ch === 'A' && s === '2440' ? [1, 4, 2, 0] : ch === 'A' ? [0.35, 1.4, 1.65, 1.4] : [...s].map(Number);
        const ax = x0 + A[0] * cw / 2, ay = (A[1] / 4 - 0.5) * h, bx = x0 + A[2] * cw / 2, by = (A[3] / 4 - 0.5) * h;
        slab(g, M4.ch(M, M4.T((ax + bx) / 2, (ay + by) / 2, 0), M4.RZ(Math.atan2(by - ay, bx - ax))), Math.hypot(bx - ax, by - ay) + w, w, 0.004, m, col);
      }
    });
  }
  function plate(g, M, text, fine) {
    slab(g, M, 0.53, 0.122, 0.014, MAT.MATTE, COL.black);
    slab(g, M4.ch(M, M4.T(0, 0, 0.005)), 0.515, 0.107, 0.012, MAT.MATTE, COL.white);
    slab(g, M4.ch(M, M4.T(-0.237, 0, 0.006)), 0.04, 0.107, 0.012, MAT.MATTE, [0.03, 0.12, 0.5]);
    if (fine) letters(g, M4.ch(M, M4.T(0.02, 0, 0.0125)), text, 0.07, 0.019, 0.011, MAT.MATTE, COL.black);
  }

  // ---------- wheels ----------
  // Axis along x with the outside at +x, centred on the hub.
  function lathe(g, prof, seg, m, col) {
    const nr = prof.map((p, i) => { const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)]; return unit([-(b[1] - a[1]), b[0] - a[0], 0]); });
    for (let k = 0; k < seg; k++) {
      const c0 = Math.cos(k / seg * TAU), s0 = Math.sin(k / seg * TAU), c1 = Math.cos((k + 1) / seg * TAU), s1 = Math.sin((k + 1) / seg * TAU);
      for (let i = 0; i < prof.length - 1; i++) {
        const P = (q, c, s) => [q[0], q[1] * c, q[1] * s], p = prof[i], q = prof[i + 1], n = nr[i], o = nr[i + 1], cc = typeof col === 'function' ? col(i, k) : col;
        put(g, P(p, c0, s0), P(q, c0, s0), P(q, c1, s1), P(n, c0, s0), P(o, c0, s0), P(o, c1, s1), m, cc);
        put(g, P(p, c0, s0), P(q, c1, s1), P(p, c1, s1), P(n, c0, s0), P(o, c1, s1), P(n, c1, s1), m, cc);
      }
    }
  }
  function wheelGeo(W, fine) {
    const g = new Geo(), { R, rim, w } = W, h = w / 2, seg = fine ? 48 : 16;
    // tyre from the inner bead round the tread to the outer bead, with three grooves and lugs on the shoulders
    const tread = fine ? [-0.62, -0.56, -0.54, -0.24, -0.22, -0.16, -0.14, 0.14, 0.16, 0.22, 0.24, 0.54, 0.56, 0.62].map((x, i) => [x * h, R - ([2, 1][i % 4 - 1] && (i === 1 || i === 2 || i === 4 || i === 5 || i === 8 || i === 9 || i === 11 || i === 12) ? 0.007 : 0)]) : [[-0.6 * h, R], [0.6 * h, R]];
    lathe(g, [[-h * 0.8, rim], [-h, rim + (R - rim) * 0.45], [-h * 0.93, R - 0.03], [-h * 0.8, R - 0.008], ...tread,
      [h * 0.8, R - 0.008], [h * 0.93, R - 0.03], [h, rim + (R - rim) * 0.45], [h * 0.93, rim + 0.018], [h * 0.8, rim]], seg, MAT.MATTE,
      (i, k) => fine && (i === 2 || i === 3 || i === tread.length + 3 || i === tread.length + 4) && k % 2 ? [0.022, 0.022, 0.024] : COL.tyre);
    // rim: polished lip, dark barrel, brake disc behind the spokes
    lathe(g, [[h * 0.8, rim + 0.004], [h * 0.88, rim], [h * 0.86, rim - 0.012], [h * 0.7, rim - 0.02]], seg, MAT.METAL, W.lip || COL.chrome);
    lathe(g, [[h * 0.7, rim - 0.02], [-h * 0.5, rim - 0.03], [-h * 0.55, 0.02]], seg, MAT.MATTE, [0.045, 0.046, 0.05]);
    if (fine) {
      lathe(g, [[-0.004, 0.155], [0.004, 0.15], [0.006, 0.09]], 30, MAT.METAL, [0.42, 0.42, 0.44]);
      for (let k = 0; k < 3; k++) slab(g, M4.ch(M4.RX(2.6 + k * 0.22), M4.T(0.015, 0.15, 0)), 0.05, 0.05, 0.045, MAT.MATTE, [0.2, 0.2, 0.21]);
    }
    // aluminium spokes: tapered bars with a bevelled edge that bow out from the hub
    const x0 = h * W.dish, x1 = h * 0.78, steps = fine ? 5 : 2;
    for (const sp of W.spokes) for (let k = 0; k < W.count; k++) {
      const sect = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, r = lerp(0.035, rim - 0.012, t), a = k / W.count * TAU + sp.at + (sp.turn || 0) * t, hw = lerp(sp.w0, sp.w1, t) / 2, x = lerp(x0, x1, t) + Math.sin(t * Math.PI) * 0.012;
        const ry = Math.cos(a), rz = Math.sin(a), Q = (dx, s) => [x + dx, ry * r - rz * s, rz * r + ry * s];
        sect.push([Q(-0.035, -hw * 0.9), Q(-0.007, -hw), Q(0, -hw * 0.62), Q(0, hw * 0.62), Q(-0.007, hw), Q(-0.035, hw * 0.9)].map((p, j) => [p, j]));
        sect[i].dir = s => [0, -rz * s, ry * s];
      }
      const NX = [[0.1, -1], [0.55, -0.83], [0.98, -0.2], [0.98, 0.2], [0.55, 0.83], [0.1, 1]];
      const n = (i, j) => { const d = sect[i].dir(NX[j][1]); return [NX[j][0], d[1], d[2]]; };
      for (let i = 0; i < steps; i++) for (let j = 0; j < 5; j++) {
        const col = sp.dark || ((j === 0 || j === 4) ? W.side || [0.42, 0.43, 0.46] : COL.alu), m = sp.dark ? MAT.GLOSS : MAT.METAL;
        const A = sect[i][j][0], B = sect[i + 1][j][0], C = sect[i + 1][j + 1][0], D = sect[i][j + 1][0];
        put(g, A, B, C, n(i, j), n(i + 1, j), n(i + 1, j + 1), m, col); put(g, A, C, D, n(i, j), n(i + 1, j + 1), n(i, j + 1), m, col);
      }
    }
    lathe(g, [[x0 - 0.02, 0.075], [x0 + 0.004, 0.068], [x0 + 0.008, 0.036]], fine ? 24 : 10, MAT.METAL, COL.alu);
    lathe(g, [[x0 + 0.004, 0.036], [x0 + 0.013, 0.03], [x0 + 0.015, 0.0001]], fine ? 18 : 8, MAT.GLOSS, COL.black);
    if (fine) for (let k = 0; k < 5; k++) slab(g, M4.ch(M4.RX((k + 0.5) / 5 * TAU), M4.T(x0 + 0.004, 0.052, 0)), 0.014, 0.014, 0.014, MAT.METAL, [0.3, 0.3, 0.32]);
    return g;
  }
  // winter tyres: aluminium studs in the tread, only put on in Christmas mode
  function studGeo(W) {
    const g = new Geo();
    for (let k = 0; k < 60; k++) slab(g, M4.ch(M4.RX(k / 60 * TAU), M4.T([-0.42, 0.36, -0.7, 0.68, 0.02][k * 2 % 5] * W.w / 2, W.R - (k * 2 % 5 === 2 || k * 2 % 5 === 3 ? 0.002 : 0), 0)), 0.009, 0.009, 0.009, MAT.METAL, COL.chrome);
    return g;
  }

  // ---------- the three cars (metres) ----------
  // plan: the outline seen from above; nose, side, tail: [how far in, 0..1 of the height] from the sill to the edge of the
  // bonnet; top and bottom: that edge and the sill along z; waist, roofEdge, roof: the cabin; bulges: haunches [z, y, length, height, out].
  const { PAINT, GLASS, METAL, MATTE, LAMP, RED, GLOSS } = MAT;
  // what all three have: mirrors, handles, wipers and the dark rubber round the screens
  function common(d, o) {
    const { g, fine, sideAt, PAINT: col } = d;
    const my = o.mirror[1], mz = o.mirror[0], q = sideAt(mz, my - 0.09).p;
    pebble(g, M4.ch(M4.T(q[0] + 0.1, my + 0.03, mz), M4.RY(-0.12)), 0.23, 0.16, 0.13, PAINT, col, true, 0.6, fine ? 16 : 8, fine ? 10 : 6);
    pebble(g, M4.ch(M4.T(q[0] + 0.1, my + 0.03, mz - 0.05), M4.RY(-0.12)), 0.19, 0.125, 0.045, METAL, [0.55, 0.58, 0.62], true, 0.4, 10, 6);
    pebble(g, M4.T(q[0] - 0.02, my - 0.05, mz + 0.01), 0.18, 0.045, 0.07, GLOSS, COL.black, true, 0.6, 8, 5);
    if (!fine) return;
    for (const [z, y] of o.handles) {
      const { p, n } = sideAt(z, y);
      pebble(g, M4.ch(M4.T(p[0] + n[0] * (o.flush ? 0.001 : 0.022), y, z), M4.RX(o.handleTilt || 0)), o.flush ? 0.012 : 0.026, 0.03, 0.21, PAINT, col, true, 0.45, 12, 6);
      if (!o.flush) pebble(g, M4.T(p[0] - 0.012, y, z + 0.01), 0.03, 0.055, 0.12, MATTE, COL.black, true, 0.8, 10, 6);
    }
    // wipers lying at the foot of the windscreen
    for (const [a0, a1] of [[[0.05, o.wiper], [0.62, o.wiper - 0.09]], [[-0.62, o.wiper - 0.075], [-0.02, o.wiper + 0.015]]]) {
      const P = [0, 0.5, 1].map(t => { const x = lerp(a0[0], a1[0], t), z = lerp(a0[1], a1[1], t); return [x, o.wiperY(x, z), z]; });
      rod(g, P, 0.009, MATTE, COL.black, false, 5);
    }
  }
  const SPECS = {
    kia: {   // Kia EV6: 4.68 x 1.88 x 1.55 m, wheelbase 2.90 m
      L: 4.68, W: 1.88, floor: 0.17, col: [0.012, 0.013, 0.017], axles: [1.495, -1.405], arch: 0.4, lip: [0.05, GLOSS, COL.black],
      plan: [[0, 2.34], [0.3, 2.335], [0.56, 2.29], [0.78, 2.17], [0.91, 1.96], [0.935, 1.6], [0.935, 1.0], [0.935, 0.3], [0.935, -0.4], [0.94, -1.0], [0.945, -1.5], [0.92, -1.92], [0.82, -2.18], [0.58, -2.3], [0.3, -2.335], [0, -2.34]],
      nose: [[0.1, 0], [0.03, 0.1], [0, 0.27], [0.01, 0.48], [0.035, 0.68], [0.065, 0.86], [0.12, 0.97], [0.22, 1]],
      side: [[0.07, 0], [0.012, 0.07], [0.004, 0.2], [0.03, 0.4], [0.012, 0.62], [0.012, 0.78], [0.045, 0.93], [0.12, 1]],
      tail: [[0.14, 0], [0.05, 0.13], [0.02, 0.3], [0.07, 0.48], [0.08, 0.66], [0.035, 0.83], [0, 0.97], [0.09, 1]],
      top: [[-2.34, 1.05], [-1.8, 1.06], [-1.0, 1.0], [0, 0.985], [0.95, 0.985], [1.5, 0.935], [2.05, 0.86], [2.34, 0.79]],
      bottom: [[-2.34, 0.3], [-1.9, 0.22], [1.9, 0.19], [2.34, 0.2]], crown: 0.05,
      bonnet: (x, z) => z > 0.9 ? 0.022 * smooth(0.62, 0.46, x) * smooth(0.1, 0.34, x) : 0,
      bulges: [[-1.42, 0.86, 0.5, 0.17, 0.035], [1.5, 0.8, 0.42, 0.15, 0.022]],
      waist: [[0, 1.2], [0.3, 1.185], [0.58, 1.12], [0.78, 0.96], [0.845, 0.62], [0.855, 0.1], [0.855, -0.5], [0.845, -1.1], [0.82, -1.65], [0.73, -2.0], [0.4, -2.17], [0, -2.2]],
      roofEdge: [[0, 0.3], [0.25, 0.29], [0.45, 0.25], [0.57, 0.14], [0.625, -0.05], [0.64, -0.3], [0.635, -0.65], [0.615, -1.05], [0.59, -1.4], [0.53, -1.62], [0.28, -1.72], [0, -1.735]],
      roof: [[-1.75, 1.36], [-1.4, 1.415], [-0.9, 1.475], [-0.4, 1.51], [-0.05, 1.515], [0.3, 1.475]],
      wheel: { R: 0.368, rim: 0.262, w: 0.245, dish: 0.62, count: 5, side: [0.3, 0.31, 0.33],
        spokes: [{ at: -0.17, w0: 0.05, w1: 0.05, turn: -0.12 }, { at: 0.17, w0: 0.05, w1: 0.05, turn: 0.12 }, { at: Math.PI / 5, w0: 0.03, w1: 0.17, dark: COL.black }] },
      blinkers: [[0.86, 0.71], [-0.86, 0.85]],
      details(d) {
        const { g, fine, low, wrap, wrapRear, side, window, windowRim, screen, gap, gapWrap, gapTop, frame, at, cab } = d;
        // nose: the thin "tiger nose" slot between slanted lamps, a wide intake low down
        wrap([[0, 0.665], [0, 0.692], [0.52, 0.71], [0.52, 0.672]], GLOSS, COL.black);
        wrap([[0.5, 0.655], [0.5, 0.715], [0.78, 0.765], [1.1, 0.79], [1.16, 0.77], [0.98, 0.685], [0.8, 0.655]], GLOSS, COL.black, 0.02);
        wrap([[0.53, 0.695], [0.53, 0.71], [0.79, 0.757], [1.09, 0.782], [1.1, 0.77], [0.8, 0.738]], LAMP, COL.led);
        for (const a of [0.6, 0.69, 0.78, 0.87]) wrap([[a, 0.672], [a + 0.012, 0.708 + (a - 0.6) * 0.08], [a + 0.068, 0.712 + (a - 0.6) * 0.08], [a + 0.056, 0.674]], LAMP, COL.lamp, 0.012);
        wrap([[0, 0.27], [0, 0.43], [0.6, 0.46], [0.9, 0.5], [0.96, 0.44], [0.78, 0.27]], GLOSS, COL.black, 0.03);
        for (const y of [0.31, 0.35, 0.39]) wrap([[0, y], [0, y + 0.012], [0.68, y + 0.018], [0.68, y + 0.006]], MATTE, [0.1, 0.1, 0.11]);
        wrap([[0, 0.2], [0, 0.245], [0.72, 0.25], [0.92, 0.3], [0.95, 0.2]], METAL, [0.3, 0.31, 0.33]);
        // tail: one red bar from side to side, a dark lower half
        wrapRear([[0, 0.28], [0, 0.56], [0.5, 0.56], [0.86, 0.47], [1.0, 0.28]], GLOSS, COL.black, 0.04);
        wrapRear([[0, 0.885], [0, 0.925], [0.5, 0.925], [0.5, 0.88]], RED, COL.red);
        wrapRear([[0.5, 0.88], [0.5, 0.925], [0.9, 0.905], [1.2, 0.86], [1.35, 0.8], [1.3, 0.775], [1.0, 0.83], [0.8, 0.865]], RED, COL.red);
        wrapRear([[0, 0.9], [0, 0.912], [0.5, 0.91], [0.5, 0.898]], RED, COL.redLit);
        wrapRear([[0.5, 0.898], [0.5, 0.91], [0.9, 0.89], [1.24, 0.832], [1.24, 0.82], [0.9, 0.876]], RED, COL.redLit);
        side([[-1.0, 0.3], [-1.0, 0.24], [1.1, 0.215], [1.1, 0.262]], METAL, COL.chrome);
        side([[-1.02, 0.24], [-1.02, 0.1], [1.1, 0.1], [1.1, 0.215]], GLOSS, COL.black);
        // windows: one long, low arch of glass
        windowRim([[0.86, 1.01], [0.5, 1.245], [0.1, 1.415], [-0.35, 1.447], [-0.9, 1.415], [-1.4, 1.31], [-1.88, 1.13], [-1.8, 1.09], [-0.6, 1.02]], GLOSS, COL.black, 0.04);
        window([[0.72, 1.035], [0.44, 1.235], [0.08, 1.39], [-0.27, 1.418], [-0.29, 1.035]], 0.03);
        window([[-0.38, 1.035], [-0.38, 1.418], [-0.85, 1.392], [-1.18, 1.325], [-1.2, 1.075]], 0.03);
        window([[-1.26, 1.085], [-1.25, 1.305], [-1.45, 1.262], [-1.74, 1.14], [-1.7, 1.105]], 0.02);
        screen(0, 0.305, 0.05, 0.665); screen(0.8, 1, 0.12, 0.6);
        gap([[0.93, 0.27], [0.99, 0.6], [0.95, 0.97]]); gap([[-0.33, 0.27], [-0.33, 1.0]]); gap([[-0.93, 0.3], [-1.02, 0.55], [-1.17, 0.8], [-1.22, 1.03]]); gap([[0.94, 0.3], [-0.93, 0.32]]);
        gap([[0.95, 0.955], [2.0, 0.83]], 0.006);
        gapWrap([[0, 0.775], [0.55, 0.785]], false); gapWrap([[0, 0.6], [0.72, 0.62], [0.8, 0.87]], true);
        common(d, { mirror: [0.72, 1.03], handles: [[-0.18, 0.86], [-1.0, 0.89]], flush: true, wiper: 1.23, wiperY: (x, z) => 1.03 - x * x * 0.05 });
        // spoiler lip over the rear screen, shark fin, badges, plates
        for (const s of fine ? [1, -1] : []) pebble(g, M4.ch(M4.T(s * 0.27, 1.352, -1.7), M4.RX(-0.2), M4.RY(s * 0.1)), 0.46, 0.035, 0.22, GLOSS, COL.black, false, 0.6, 14, 6);
        pebble(g, M4.ch(M4.T(0, 1.475, -1.4), M4.RX(-0.3)), 0.045, 0.09, 0.2, PAINT, d.PAINT, false, 0.9, 10, 6);
        if (fine) {
          letters(g, frame(0, 0.745, 0.004), 'KIA', 0.04, 0.012, 0.007, METAL, COL.chrome);
          letters(g, frame(-0, 0.8, 0.004), 'KIA', 0.05, 0.016, 0.008, METAL, COL.chrome);
        }
        plate(g, frame(0, 0.5, 0.012, 0.3), 'ELBIL', fine); plate(g, frame(-0, 0.66, 0.012, 0.3), 'ELBIL', fine);
      },
    },
    ford: {   // Ford Kuga (2020 onwards): 4.61 x 1.88 x 1.66 m, wheelbase 2.71 m
      L: 4.614, W: 1.88, floor: 0.2, col: [0.56, 0.012, 0.018], axles: [1.417, -1.293], arch: 0.4, lip: [0.045, MATTE, COL.plastic],
      plan: [[0, 2.307], [0.3, 2.3], [0.55, 2.25], [0.76, 2.12], [0.89, 1.9], [0.93, 1.55], [0.935, 1.0], [0.935, 0.3], [0.935, -0.4], [0.935, -1.0], [0.94, -1.45], [0.915, -1.85], [0.83, -2.12], [0.6, -2.26], [0.3, -2.3], [0, -2.307]],
      nose: [[0.12, 0], [0.04, 0.1], [0, 0.24], [0.01, 0.45], [0.02, 0.66], [0.045, 0.84], [0.1, 0.96], [0.22, 1]],
      side: [[0.07, 0], [0.012, 0.07], [0.0, 0.2], [0.028, 0.4], [0.016, 0.6], [0.008, 0.76], [0.045, 0.93], [0.11, 1]],
      tail: [[0.12, 0], [0.03, 0.1], [0, 0.26], [0.03, 0.44], [0.055, 0.6], [0.045, 0.78], [0.06, 0.94], [0.12, 1]],
      top: [[-2.307, 1.09], [-1.8, 1.09], [-1.0, 1.06], [0, 1.03], [0.95, 1.035], [1.5, 1.0], [2.0, 0.93], [2.307, 0.865]],
      bottom: [[-2.307, 0.33], [-1.8, 0.24], [1.8, 0.22], [2.307, 0.24]], crown: 0.055,
      bonnet: (x, z) => z > 0.9 ? 0.02 * smooth(0.7, 0.54, x) * smooth(0.12, 0.4, x) : 0,
      bulges: [[-1.3, 0.9, 0.5, 0.15, 0.025], [1.42, 0.86, 0.42, 0.15, 0.02]],
      waist: [[0, 1.16], [0.3, 1.145], [0.58, 1.09], [0.78, 0.94], [0.865, 0.62], [0.875, 0.1], [0.875, -0.5], [0.87, -1.1], [0.855, -1.6], [0.78, -2.02], [0.42, -2.18], [0, -2.2]],
      roofEdge: [[0, 0.32], [0.26, 0.31], [0.47, 0.27], [0.6, 0.15], [0.655, -0.05], [0.67, -0.35], [0.67, -0.75], [0.655, -1.15], [0.64, -1.5], [0.58, -1.75], [0.3, -1.86], [0, -1.87]],
      roof: [[-1.9, 1.54], [-1.4, 1.59], [-0.8, 1.62], [-0.2, 1.625], [0.32, 1.575]],
      wheel: { R: 0.362, rim: 0.243, w: 0.23, dish: 0.62, count: 5, spokes: [{ at: -0.13, w0: 0.045, w1: 0.05, turn: -0.11 }, { at: 0.13, w0: 0.045, w1: 0.05, turn: 0.11 }] },
      blinkers: [[0.84, 0.8], [-0.86, 0.93]],
      details(d) {
        const { g, fine, wrap, wrapRear, side, window, windowRim, screen, gap, gapWrap, frame, at, PAINT: col } = d;
        // nose: the wide six-sided grille in a chrome frame, slim lamps that reach back over the wings
        wrap([[0, 0.525], [0, 0.8], [0.46, 0.8], [0.6, 0.73], [0.47, 0.525]], METAL, COL.chrome, 0.05);
        wrap([[0, 0.54], [0, 0.785], [0.45, 0.785], [0.58, 0.727], [0.46, 0.54]], GLOSS, COL.black, 0.05);
        if (fine) for (let k = 0; k < 5; k++) { const y = 0.565 + k * 0.044; wrap([[0, y], [0, y + 0.013], [0.47 + k * 0.012, y + 0.013], [0.47 + k * 0.012, y]], METAL, [0.2, 0.2, 0.22]); }
        wrap([[0.6, 0.735], [0.56, 0.8], [0.8, 0.86], [1.14, 0.9], [1.2, 0.88], [0.98, 0.765], [0.8, 0.735]], GLOSS, COL.black, 0.025);
        wrap([[0.62, 0.747], [0.595, 0.79], [0.8, 0.845], [1.12, 0.885], [1.13, 0.872], [0.95, 0.775], [0.8, 0.748]], LAMP, COL.lamp, 0.02);
        wrap([[0.61, 0.745], [0.612, 0.759], [0.8, 0.762], [0.96, 0.79], [1.1, 0.866], [1.13, 0.872], [0.97, 0.772], [0.8, 0.746]], LAMP, COL.led);
        wrap([[0.7, 0.772], [0.7, 0.806], [0.78, 0.82], [0.78, 0.774]], GLOSS, COL.black, 0.016); wrap([[0.82, 0.78], [0.82, 0.83], [0.9, 0.842], [0.9, 0.792]], GLOSS, COL.black, 0.016);
        wrap([[0, 0.33], [0, 0.45], [0.52, 0.45], [0.6, 0.33]], MATTE, COL.black, 0.03);
        wrap([[0.72, 0.4], [0.68, 0.52], [0.92, 0.59], [0.98, 0.42]], MATTE, COL.black, 0.03);
        wrap([[0.76, 0.43], [0.76, 0.47], [0.88, 0.48], [0.88, 0.44]], LAMP, COL.led, 0.012);
        wrap([[0, 0.2], [0, 0.31], [0.5, 0.31], [0.62, 0.2]], METAL, COL.alu, 0.02);
        wrap([[0.62, 0.2], [0.5, 0.31], [0.72, 0.36], [1.3, 0.38], [1.3, 0.2]], MATTE, COL.plastic);
        // tail: lamps split by the tailgate, black bumper with a silver plate and two exhausts
        wrapRear([[0, 0.2], [0, 0.55], [0.7, 0.55], [1.02, 0.5], [1.3, 0.4], [1.3, 0.2]], MATTE, COL.plastic);
        wrapRear([[0, 0.3], [0, 0.41], [0.5, 0.41], [0.62, 0.3]], METAL, COL.alu, 0.02);
        wrapRear([[0.45, 0.875], [0.46, 1.0], [0.78, 1.022], [1.13, 1.017], [1.26, 0.987], [1.11, 0.9], [0.86, 0.86]], GLOSS, COL.black, 0.03);
        wrapRear([[0.465, 0.888], [0.475, 0.99], [0.78, 1.01], [1.12, 1.006], [1.22, 0.984], [1.09, 0.913], [0.86, 0.874]], RED, [0.3, 0.006, 0.01], 0.03);
        wrapRear([[0.5, 0.925], [0.5, 0.943], [0.8, 0.945], [1.12, 0.972], [1.12, 0.955], [0.82, 0.92]], RED, COL.redLit);
        wrapRear([[0.52, 0.895], [0.52, 0.915], [0.72, 0.908], [0.72, 0.886]], LAMP, COL.lamp, 0.01);
        side([[-0.98, 0.35], [-0.98, 0.1], [1.05, 0.1], [1.05, 0.33]], MATTE, COL.plastic);
        side([[-0.85, 0.375], [-0.85, 0.363], [0.92, 0.342], [0.92, 0.354]], METAL, COL.chrome);
        windowRim([[0.84, 1.06], [0.5, 1.31], [0.12, 1.5], [-0.3, 1.545], [-1.1, 1.52], [-1.62, 1.4], [-1.86, 1.2], [-1.8, 1.14], [-0.6, 1.07]], GLOSS, COL.black, 0.05);
        window([[0.7, 1.085], [0.42, 1.305], [0.08, 1.475], [-0.26, 1.51], [-0.28, 1.085]], 0.03);
        window([[-0.37, 1.085], [-0.37, 1.512], [-1.06, 1.488], [-1.2, 1.3], [-1.15, 1.115]], 0.035);
        window([[-1.23, 1.13], [-1.27, 1.3], [-1.14, 1.475], [-1.55, 1.38], [-1.74, 1.21], [-1.7, 1.165]], 0.03);
        screen(0, 0.3, 0.05, 0.665); screen(0.805, 1, 0.12, 0.6);
        gap([[0.9, 0.34], [0.94, 0.65], [0.9, 1.02]]); gap([[-0.33, 0.35], [-0.33, 1.04]]); gap([[-0.86, 0.36], [-0.93, 0.58], [-1.1, 0.8], [-1.2, 1.06]]);
        gap([[0.9, 1.0], [2.0, 0.9]], 0.006);
        gapWrap([[0, 0.815], [0.5, 0.815]], false); gapWrap([[0, 0.57], [0.7, 0.57], [0.8, 0.8], [0.8, 1.08]], true);
        common(d, { mirror: [0.7, 1.1], handles: [[-0.17, 0.93], [-1.0, 0.955]], wiper: 1.19, wiperY: (x, z) => 1.085 - x * x * 0.05 });
        rod(g, [[0.655, 1.555, 0.02], [0.665, 1.615, -0.1], [0.67, 1.65, -0.7], [0.655, 1.625, -1.35], [0.64, 1.565, -1.5]], 0.016, METAL, COL.alu, true, fine ? 8 : 4);
        pebble(g, M4.ch(M4.T(0, 1.532, -1.86), M4.RX(-0.16)), 1.18, 0.06, 0.26, PAINT, col, false, 0.4, fine ? 20 : 10, 6);
        pebble(g, M4.ch(M4.T(0, 1.655, -1.4), M4.RX(-0.2)), 0.045, 0.09, 0.18, PAINT, col, false, 0.9, 10, 6);
        const e = at(-0.62, 0.36).p; rod(g, [[e[0], 0.34, e[2] + 0.12], [e[0], 0.34, e[2] - 0.025]], 0.042, METAL, COL.chrome, true, fine ? 14 : 6);
        for (const w of [0, -0]) pebble(g, frame(w, Object.is(w, 0) ? 0.665 : 0.955, 0.012), 0.15, 0.062, 0.02, METAL, [0.03, 0.1, 0.36], false, 0.95, 18, 6);
        if (fine) { for (const w of [0, -0]) pebble(g, frame(w, Object.is(w, 0) ? 0.665 : 0.955, 0.009), 0.165, 0.074, 0.018, METAL, COL.chrome, false, 0.95, 18, 6); letters(g, frame(-0, 0.86, 0.004), 'KUGA', 0.045, 0.07, 0.009, METAL, COL.chrome); }
        plate(g, frame(0, 0.485, 0.014, 0.3), 'KUGA', fine); plate(g, frame(-0, 0.73, 0.014, 0.3), 'KUGA', fine);
      },
    },
    volvo: {   // Volvo XC90, 2006: 4.80 x 1.90 x 1.78 m with its rails, wheelbase 2.86 m
      L: 4.798, W: 1.898, floor: 0.22, col: [0.035, 0.15, 0.31], axles: [1.479, -1.378], arch: 0.41, lip: [0.05, MATTE, [0.07, 0.074, 0.08]],
      plan: [[0, 2.399], [0.32, 2.385], [0.58, 2.33], [0.79, 2.19], [0.9, 1.96], [0.935, 1.6], [0.94, 1.0], [0.94, 0.3], [0.94, -0.4], [0.94, -1.0], [0.94, -1.5], [0.925, -1.98], [0.87, -2.25], [0.64, -2.37], [0.32, -2.395], [0, -2.399]],
      nose: [[0.1, 0], [0.02, 0.09], [0, 0.22], [0.015, 0.4], [0.055, 0.6], [0.07, 0.82], [0.105, 0.96], [0.2, 1]],
      side: [[0.07, 0], [0.012, 0.07], [0.004, 0.2], [0.018, 0.4], [0.02, 0.6], [0.002, 0.8], [0.03, 0.94], [0.1, 1]],
      tail: [[0.1, 0], [0.02, 0.09], [0, 0.22], [0.045, 0.4], [0.06, 0.6], [0.06, 0.8], [0.075, 0.95], [0.11, 1]],
      top: [[-2.399, 1.13], [-1.0, 1.12], [0, 1.09], [0.95, 1.08], [1.5, 1.045], [2.05, 0.985], [2.399, 0.93]],
      bottom: [[-2.399, 0.34], [-1.9, 0.27], [1.9, 0.25], [2.399, 0.27]], crown: 0.05,
      bonnet: (x, z) => z > 0.9 ? 0.03 * smooth(0.12, 0, x - lerp(0.66, 0.24, clamp((z - 1) / 1.35, 0, 1))) : 0,   // the raised V from the grille to the windscreen
      bulges: [[-1.4, 1.0, 0.9, 0.09, 0.012]],
      waist: [[0, 1.13], [0.3, 1.115], [0.58, 1.06], [0.79, 0.93], [0.84, 0.62], [0.85, 0.1], [0.85, -0.5], [0.85, -1.1], [0.85, -1.7], [0.81, -2.17], [0.45, -2.31], [0, -2.33]],
      roofEdge: [[0, 0.4], [0.27, 0.39], [0.48, 0.35], [0.62, 0.23], [0.68, 0.0], [0.695, -0.4], [0.7, -0.9], [0.695, -1.4], [0.685, -1.8], [0.63, -2.05], [0.33, -2.13], [0, -2.14]],
      roof: [[-2.2, 1.655], [-1.6, 1.69], [-0.8, 1.71], [-0.1, 1.705], [0.4, 1.66]],
      wheel: { R: 0.369, rim: 0.235, w: 0.235, dish: 0.66, count: 5, spokes: [{ at: 0, w0: 0.06, w1: 0.115 }] },
      blinkers: [[0.86, 0.79], [-0.92, 0.98]],
      details(d) {
        const { g, fine, low, wrap, wrapRear, side, window, windowRim, screen, gap, gapWrap, frame, at, PAINT: col } = d;
        const dark = [0.07, 0.074, 0.08];
        // nose: the upright grille with its diagonal bar, big square lamps, dark bumper with a silver plate
        wrap([[0, 0.605], [0, 0.895], [0.385, 0.895], [0.36, 0.7], [0.29, 0.605]], METAL, COL.chrome, 0.03);
        wrap([[0, 0.625], [0, 0.877], [0.365, 0.877], [0.342, 0.71], [0.28, 0.625]], GLOSS, COL.black, 0.03);
        if (fine) for (let k = 0; k < 7; k++) { const y = 0.645 + k * 0.032; wrap([[0, y], [0, y + 0.009], [0.29 + k * 0.01, y + 0.009], [0.29 + k * 0.01, y]], METAL, [0.17, 0.17, 0.19]); }
        wrap([[0.43, 0.7], [0.455, 0.88], [0.8, 0.915], [1.16, 0.95], [1.2, 0.9], [1.0, 0.735], [0.84, 0.695]], GLOSS, COL.black, 0.04);
        wrap([[0.443, 0.71], [0.468, 0.868], [0.8, 0.902], [0.98, 0.918], [0.93, 0.74], [0.82, 0.707]], LAMP, COL.lamp, 0.035);
        wrap([[0.955, 0.742], [1.0, 0.918], [1.14, 0.934], [1.17, 0.898], [1.0, 0.752]], LAMP, COL.amber, 0.02);
        for (const [a, r] of [[0.58, 0.06], [0.77, 0.066]]) for (const [q, m, c] of [[r, GLOSS, [0.1, 0.1, 0.11]], [r * 0.72, LAMP, COL.led]])
          wrap(Array.from({ length: 12 }, (_, i) => [a + Math.cos(i / 12 * TAU) * q, 0.795 + (a - 0.58) * 0.1 + Math.sin(i / 12 * TAU) * q]), m, c);
        wrap([[0, 0.2], [0, 0.5], [0.62, 0.52], [1.4, 0.52], [1.4, 0.2]], MATTE, dark);
        wrap([[0, 0.36], [0, 0.47], [0.42, 0.47], [0.5, 0.36]], MATTE, COL.black, 0.02);
        wrap([[0, 0.2], [0, 0.335], [0.4, 0.335], [0.52, 0.2]], METAL, COL.alu, 0.02);
        wrap(Array.from({ length: 12 }, (_, i) => [0.72 + Math.cos(i / 12 * TAU) * 0.062, 0.42 + Math.sin(i / 12 * TAU) * 0.055]), LAMP, COL.lamp);
        // tail: lamps that climb the corners beside the window
        wrapRear([[0, 0.2], [0, 0.56], [0.7, 0.56], [1.5, 0.54], [1.5, 0.2]], MATTE, dark);
        wrapRear([[0, 0.3], [0, 0.4], [0.45, 0.4], [0.55, 0.3]], METAL, COL.alu, 0.02);
        wrapRear([[0.7, 0.8], [0.74, 1.13], [1.14, 1.2], [1.12, 0.95], [1.0, 0.78]], RED, COL.red, 0.03);
        wrapRear([[0.735, 0.9], [0.745, 0.95], [1.11, 0.985], [1.1, 0.935]], LAMP, COL.lamp); wrapRear([[0.731, 0.872], [0.735, 0.896], [1.1, 0.931], [1.09, 0.905]], RED, [0.8, 0.3, 0.03]);
        screen(0.775, 0.832, 0, 0.6, RED, COL.red);
        side([[-1.0, 0.44], [-1.0, 0.1], [1.05, 0.1], [1.05, 0.42]], MATTE, dark);
        side([[-0.9, 0.62], [-0.9, 0.57], [0.95, 0.555], [0.95, 0.605]], MATTE, dark, 0.012);
        side([[-0.88, 0.602], [-0.88, 0.59], [0.93, 0.575], [0.93, 0.587]], METAL, COL.chrome);
        windowRim([[0.84, 1.11], [0.5, 1.37], [0.16, 1.585], [-0.3, 1.62], [-1.75, 1.6], [-1.97, 1.5], [-2.08, 1.2], [-2.03, 1.165]], GLOSS, COL.black, 0.04);
        window([[0.7, 1.135], [0.42, 1.365], [0.12, 1.555], [-0.26, 1.587], [-0.28, 1.145]], 0.03);
        window([[-0.37, 1.145], [-0.37, 1.588], [-1.2, 1.578], [-1.24, 1.165]], 0.035);
        window([[-1.32, 1.17], [-1.28, 1.577], [-1.72, 1.565], [-1.9, 1.48], [-1.99, 1.21], [-1.96, 1.19]], 0.04);
        screen(0, 0.3, 0.05, 0.665); screen(0.846, 1, 0.14, 0.62);
        gap([[0.9, 0.44], [0.93, 0.7], [0.9, 1.07]]); gap([[-0.33, 0.44], [-0.33, 1.1]]); gap([[-0.88, 0.45], [-0.96, 0.62], [-1.16, 0.84], [-1.27, 1.12]]); gap([[0.9, 0.45], [-0.88, 0.45]]);
        gap([[0.9, 1.05], [2.0, 0.965]], 0.006);
        side([[-1.62, 0.83], [-1.62, 0.99], [-1.8, 0.99], [-1.8, 0.83]], MATTE, COL.gap, 0.05); side([[-1.627, 0.837], [-1.627, 0.983], [-1.793, 0.983], [-1.793, 0.837]], PAINT, col, 0.045);
        gapWrap([[0, 0.915], [0.42, 0.915]], false); gapWrap([[0, 0.565], [0.68, 0.565], [0.68, 1.12]], true); gapWrap([[0, 0.76], [0.68, 0.76]], true);
        common(d, { mirror: [0.68, 1.15], handles: [[-0.17, 0.96], [-1.05, 0.975]], wiper: 1.16, wiperY: (x, z) => 1.125 - x * x * 0.05 });
        rod(g, [[0.685, 1.65, 0.0], [0.69, 1.725, -0.12], [0.695, 1.757, -0.8], [0.69, 1.735, -1.75], [0.685, 1.64, -1.95]], 0.019, METAL, COL.alu, true, fine ? 8 : 4);
        pebble(g, M4.ch(M4.T(0, 1.645, -2.1), M4.RX(-0.14)), 1.22, 0.06, 0.24, PAINT, col, false, 0.4, fine ? 20 : 10, 6);
        // tow bar, exhaust, the iron mark on its diagonal bar, names
        rod(g, [[0, 0.36, -2.3], [0, 0.36, -2.47], [0, 0.44, -2.5]], 0.018, METAL, [0.3, 0.3, 0.32], false); pebble(g, M4.T(0, 0.465, -2.5), 0.05, 0.05, 0.05, METAL, COL.chrome, false, 1, 10, 6);
        const e = at(-0.6, 0.36).p; rod(g, [[-e[0], 0.31, e[2] + 0.2], [-e[0], 0.3, e[2] - 0.02]], 0.035, METAL, COL.chrome, false, fine ? 12 : 6);
        const F = frame(0, 0.752, 0.006, 0.8); slab(g, M4.ch(F, M4.RZ(0.66)), 0.41, 0.026, 0.02, METAL, COL.chrome);
        if (fine) {
          for (let k = 0; k < 20; k++) slab(g, M4.ch(F, M4.RZ(k / 20 * TAU), M4.T(0.053, 0, 0.012)), 0.013, 0.018, 0.016, METAL, COL.chrome);
          pebble(g, M4.ch(F, M4.T(0, 0, 0.012)), 0.095, 0.095, 0.02, METAL, [0.04, 0.09, 0.25], false, 0.95, 16, 6);
          letters(g, M4.ch(F, M4.T(0, 0, 0.0235)), 'VOLVO', 0.015, 0.003, 0.003, METAL, COL.chrome);
          rod(g, [[0.053, 0.053, 0.012], [0.078, 0.078, 0.012]].map(p => tp(F, p)), 0.006, METAL, COL.chrome, false);
          letters(g, frame(-0, 0.81, 0.004), 'VOLVO', 0.05, 0.05, 0.009, METAL, COL.chrome);
        }
        plate(g, frame(0, 0.545, 0.014, 0.2), 'BOLMEN', fine); plate(g, frame(-0, 0.665, 0.014, 0.3), 'BOLMEN', fine);
      },
    },
  };

  // ---------- putting a car together ----------
  function bodyGeo(S, fine) {
    const g = new Geo(), low = lowerBody(S), cab = cabin(S);
    const ctx = { S, g, fine, low, cab, PAINT: S.col };
    // point and normal on the lower body, w metres along the outline from the front centre (or, w < 0, from the rear centre) at height y
    ctx.at = (w, y) => { const a = w < 0 || Object.is(w, -0) ? low.len + w : w; let lo = 0, hi = EDGE; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (low.pos(a, m)[1] < y) lo = m; else hi = m; } return { p: low.pos(a, lo), n: low.nrm(a, lo) }; };
    // the same on the car's side at a given z
    ctx.sideAt = (z, y) => { let lo = low.len * 0.12, hi = low.len * 0.88; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (low.pos(m, 0.35)[2] > z) lo = m; else hi = m; } return ctx.at(lo, y); };
    // frame for a badge or a plate at a point of the nose or the tail
    ctx.frame = (w, y, out = 0.004, upright = 0.5) => { const { p, n } = ctx.at(w, y), q = unit([n[0], n[1] * upright, n[2]]); return M4.ch(M4.T(p[0] + q[0] * out, p[1] + q[1] * out, p[2] + q[2] * out), M4.RY(Math.atan2(q[0], q[2])), M4.RX(-Math.asin(q[1]))); };
    let L = tessellate(low, fine ? 84 : 34, fine ? 25 : 11, 1, MAT.PAINT, S.col);
    let C = tessellate(cab, fine ? 52 : 26, fine ? 17 : 9, 1, MAT.PAINT, S.col);
    // nothing of the bonnet surface is needed inside the cabin
    const [z1, z0] = [S.waist[0][1] - 0.35, S.waist[S.waist.length - 1][1] + 0.25];
    L = L.filter(t => !(t.v.every(v => v[7] > EDGE && v[2] < z1 && v[2] > z0 && v[0] < 0.6)));
    // wheel arches: cut out, with a lip of the car's cladding round them
    for (const z of S.axles) {
      const ring = r => v => Math.hypot(v[2] - z, v[1] - S.wheel.R) - r, outer = v => v[0][0] + v[1][0] + v[2][0] > 1.6;
      if (S.lip) L = cut(L, outer, [ring(S.arch + S.lip[0])], S.lip[1], S.lip[2]);
      L = cut(L, outer, [ring(S.arch)], null);
    }
    const over = p => p[0] ? p : [-0.15, p[1]];   // shapes that start at the centre line reach past it, so their corners are not rounded there
    const api = {
      low: (where, fs, m, c) => { L = cut(L, where, fs, m, c); }, cab: (where, fs, m, c) => { C = cut(C, where, fs, m, c); },
      wrap: (pts, m, c, r) => { L = cut(L, isWall, poly(WRAP, pts.map(over), fine ? r : 0), m, c); },
      // the same with the outline measured from the rear centre
      wrapRear: (pts, m, c, r) => { L = cut(L, isWall, poly(WRAP, pts.map(over).map(p => [low.len - p[0], p[1]]), fine ? r : 0), m, c); },
      side: (pts, m, c, r) => { L = cut(L, isSide, poly(SIDE, pts, fine ? r : 0), m, c); },
      window: (pts, r) => { C = cut(C, isSide, poly(SIDE, pts, fine ? r : 0), MAT.GLASS, COL.glass); },
      windowRim: (pts, m, c, r) => { C = cut(C, isSide, poly(SIDE, pts, fine ? r : 0), m, c); },
      screen: (a0, a1, b0, b1, m = MAT.GLASS, c = COL.glass) => { C = cut(C, any, poly(PARAM, [[a0, b0], [a1, b0], [a1, b1], [a0, b1]]), m, c); },
      gap: (pts, w = 0.007) => { if (!fine) return; for (let i = 0; i < pts.length - 1; i++) { const f = line(SIDE, pts[i], pts[i + 1], w); L = cut(L, v => isSide(v) && v[0][7] <= EDGE + 0.05, f, MAT.MATTE, COL.gap); } },
      gapWrap: (pts, rear, w = 0.007) => { if (!fine) return; for (let i = 0; i < pts.length - 1; i++) L = cut(L, isWall, line(WRAP, ...[pts[i], pts[i + 1]].map(p => rear ? [low.len - p[0], p[1]] : p), w), MAT.MATTE, COL.gap); },
      gapTop: (pts, w = 0.007) => { if (!fine) return; for (let i = 0; i < pts.length - 1; i++) L = cut(L, v => v[0][4] > 0.5, line(v => [v[0], v[2]], pts[i], pts[i + 1], w), MAT.MATTE, COL.gap); },
    };
    S.details({ ...ctx, ...api });
    for (const t of [...L, ...C]) {
      const n = v => unit([v[0] < 0.002 ? 0 : v[3], v[4], v[5]]);
      for (let i = 1; i < t.v.length - 1; i++) { const [a, b, c] = [t.v[0], t.v[i], t.v[i + 1]]; put(g, a, b, c, n(a), n(b), n(c), t.m, t.c, true); }
    }
    // inside the arches and under the floor
    for (const z of S.axles) {
      const r = S.arch + 0.012, k = fine ? 18 : 9, xo = S.W / 2 - 0.045, xi = 0.5;
      for (let i = 0; i < k; i++) {
        const P = (j, x) => { const a = -0.1 + j / k * (Math.PI + 0.2); return [x, S.wheel.R + Math.sin(a) * r, z + Math.cos(a) * r]; };
        const N = j => { const a = -0.1 + j / k * (Math.PI + 0.2); return [0, -Math.sin(a), -Math.cos(a)]; };
        put(g, P(i, xo), P(i + 1, xo), P(i + 1, xi), N(i), N(i + 1), N(i + 1), MAT.MATTE, COL.black, true);
        put(g, P(i, xo), P(i + 1, xi), P(i, xi), N(i), N(i + 1), N(i), MAT.MATTE, COL.black, true);
        const o = [1, 0, 0]; put(g, [xi, S.wheel.R, z], P(i, xi), P(i + 1, xi), o, o, o, MAT.MATTE, COL.black, true);
      }
    }
    slab(g, M4.T(0, S.floor + 0.1, 0), S.W * 0.62, 0.1, S.L * 0.86, MAT.MATTE, COL.black);
    slab(g, M4.T(S.W * 0.3, S.floor + 0.07, (S.axles[0] + S.axles[1]) / 2), S.W * 0.32, 0.1, S.axles[0] - S.axles[1] - S.arch * 2, MAT.MATTE, COL.black, true);
    // a dark core, so that nothing bright shows through the hairline joints of the shell
    slab(g, M4.T(0, 0.62, 0), 0.9, 0.5, S.L * 0.84, MAT.MATTE, COL.black);
    slab(g, M4.T(0, 0.62, (S.axles[0] + S.axles[1]) / 2), S.W * 0.86, 0.5, S.axles[0] - S.axles[1] - S.arch * 2.1, MAT.MATTE, COL.black);
    slab(g, M4.T(0, 1.12, -0.6), 1.1, 0.5, 1.5, MAT.MATTE, COL.black);
    return g;
  }

  const cache = {};
  function build(ENG, kind) {
    if (cache[kind]) return cache[kind];
    const S = SPECS[kind], lamps = new Geo(), low = lowerBody(S);
    // the four blinkers of the hazard lights
    for (const [w, y] of S.blinkers) { const p = low.pos(w < 0 ? low.len + w : w, EDGE * 0.6); pebble(lamps, M4.T(p[0], y, p[2]), 0.1, 0.05, 0.1, 0, [1, 1, 1], true, 0.8, 8, 5); }
    const shade = new Geo(), x = S.W * 0.62, z = S.L * 0.56;
    shade.quad([-x, 0, z], [x, 0, z], [x, 0, -z], [-x, 0, -z], [1, 1, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    return cache[kind] = { S, near: ENG.mesh(bodyGeo(S, true)), far: ENG.mesh(bodyGeo(S, false)), wheel: ENG.mesh(wheelGeo(S.wheel, true)), wheelFar: ENG.mesh(wheelGeo(S.wheel, false)),
      studs: ENG.mesh(studGeo(S.wheel)), hazard: ENG.mesh(lamps), shade: ENG.mesh(shade) };
  }
  // draw a car at world matrix M; roll = metres driven, eye = the camera, shadow = drawing the shadow map
  function draw(ENG, car, M, eye, roll = 0, shadow = false) {
    const { S } = car, d = Math.hypot(eye[0] - M[12], eye[1] - M[13], eye[2] - M[14]), near = !shadow && d < NEAR;
    ENG.draw(near ? car.near : car.far, M, MODE);
    for (const z of S.axles) for (const s of [1, -1]) {
      const W = M4.ch(M, M4.T(s * (S.W / 2 - S.wheel.w / 2 - 0.022), S.wheel.R, z), M4.RY(s > 0 ? 0 : Math.PI), M4.RX(s * roll / S.wheel.R));
      ENG.draw(near ? car.wheel : car.wheelFar, W, MODE);
      if (near && ENG.xmas) ENG.draw(car.studs, W, MODE);
    }
    if (!shadow && d < 90) {   // soft shade on the ground under the car
      ENG.setBlend(true, false, false);
      ENG.draw(car.shade, M4.ch(M, M4.T(0, 0.05, 0)), 4, 0.6);
      ENG.setBlend(false);
    }
  }
  // the tools the cars are made with, also used by src/barn-tractor.js
  const parts = { MODE, NEAR, COL, EDGE, lowerBody, tessellate, split, cut, poly, put, slab, pebble, rod, lathe, letters, unit, dirOf, isSide, isWall, SIDE, WRAP };
  return { parts, build, draw, MAT, SPECS, bodyGeo: (kind, fine) => bodyGeo(SPECS[kind], fine), wheelGeo: (kind, fine) => wheelGeo(SPECS[kind].wheel, fine) };
})();
