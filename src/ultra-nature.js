// Trees and ground cover of Ultra graphics (src/ultra.js). The trees stand exactly where the game has them, so running
// into one and hiding behind it work as before: near the camera each is a model with branches of leaves or needles, further
// off a flat picture taken of that same model. Grass, ferns and bilberry grow in small tiles round the camera.
// The textures are drawn here, so nothing is downloaded.
const ULTRA_NATURE = (() => {
  const TAU = Math.PI * 2;
  const BARK_UV = -1;

  // Fixed random numbers, apart from the game's own: looks only, the same every time
  function dice(seed) {
    let s = seed >>> 0;
    return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // ---------- one texture with eight pictures: twigs, needles, fern, bilberry and birch bark ----------
  const TILE = { BIRCH: 0, SPRUCE: 1, PINE: 2, BROAD: 3, FERN: 4, BERRY: 5, BARK: 6, FLOWER: 7 };
  function drawLeaves(size) {
    const c = document.createElement('canvas');
    c.width = size * 4; c.height = size * 2;
    const x = c.getContext('2d', { willReadFrequently: true }), r = dice(71);
    const grey = (v, warm = 0) => `rgb(${Math.round(255 * Math.min(1, v * (1 + warm)))},${Math.round(255 * Math.min(1, v))},${Math.round(255 * Math.min(1, v * (1 - warm)))})`;
    const line = (x0, y0, x1, y1, w, col) => { x.strokeStyle = col; x.lineWidth = w; x.lineCap = 'round'; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); };
    // a leaf from its stalk outwards, light along the middle and on one half
    function leafAt(px, py, ang, len, wide, v, tip = 0.35) {
      x.save(); x.translate(px, py); x.rotate(ang);
      const shape = side => { x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(len * tip, side * wide * 1.25, len * 0.75, side * wide * 0.8, len, 0); x.closePath(); };
      x.fillStyle = grey(v * 0.86); shape(1); x.fill();
      x.fillStyle = grey(v); shape(-1); x.fill();
      line(0, 0, len * 0.85, 0, len * 0.035, grey(v * 1.25));
      x.restore();
    }
    function tile(n, draw) {
      x.save(); x.beginPath(); x.rect((n % 4) * size, Math.floor(n / 4) * size, size, size); x.clip();
      x.translate((n % 4) * size, Math.floor(n / 4) * size); x.scale(size / 256, size / 256);
      draw(); x.restore();
    }
    const wood = 'rgb(92,70,56)';
    // every twig starts in the middle of the top edge and hangs down
    const twig = (leaves, spread, len, wide) => {
      for (const [bx, lean, from] of [[0, 0, 4], [-1, -0.45, 20], [1, 0.4, 30], [-1, -0.9, 50], [1, 0.95, 62], [-1, -1.0, 100], [1, 1.0, 112], [-1, -0.8, 145], [1, 0.8, 152]]) {
        const start = from, L = bx ? Math.min(170, 240 - from) * (1 - Math.abs(lean) * 0.25) * (0.6 + r() * 0.45) : 236;
        let px = 128, py = start, a = Math.PI / 2 - lean;
        const n = Math.round(leaves * L / 226), seg = L / n;
        for (let i = 0; i < n; i++) {
          const qx = px + Math.cos(a) * seg, qy = py + Math.sin(a) * seg;
          line(px, py, qx, qy, 3.4 * (1 - i / n) + 1, wood);
          for (const side of i === n - 1 ? [0] : [-1, 1]) {
            const k = 0.75 + r() * 0.5;
            leafAt(qx, qy, a + side * (spread + r() * 0.5) + (r() - 0.5) * 0.3, len * k, wide * k, 0.52 + r() * 0.36);
          }
          px = qx; py = qy; a += (Math.PI / 2 - a) * 0.10 + (r() - 0.5) * 0.12;
        }
      }
    };
    tile(TILE.BIRCH, () => twig(19, 0.8, 17, 6.4));
    tile(TILE.BROAD, () => twig(13, 0.75, 27, 11));
    tile(TILE.SPRUCE, () => {
      const spray = (px, py, a, len, w) => {
        const n = Math.round(len / 1.7);
        for (let i = 0; i < n; i++) {
          const k = i / n, qx = px + Math.cos(a) * len * k, qy = py + Math.sin(a) * len * k;
          for (const s of [-1, 1]) { const na = a + s * (0.75 + r() * 0.35), l = w * (1.05 - k * 0.55) * (0.8 + r() * 0.4); line(qx, qy, qx + Math.cos(na) * l, qy + Math.sin(na) * l, 1.9, grey(0.36 + r() * 0.34 + k * 0.16)); }
        }
        line(px, py, px + Math.cos(a) * len * 0.9, py + Math.sin(a) * len * 0.9, 2.2, wood);
      };
      for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
        const y = 14 + i * 23, len = (104 - i * 8.5) * (0.85 + r() * 0.2);
        spray(128, y, Math.PI / 2 - s * (0.98 - i * 0.03), len, 11);
      }
      spray(128, 6, Math.PI / 2, 236, 12);
    });
    tile(TILE.PINE, () => {
      const tuft = (cx, cy, R, n) => { for (let i = 0; i < n; i++) { const a = r() * TAU, l = R * (0.6 + r() * 0.4); line(cx, cy, cx + Math.cos(a) * l, cy + Math.sin(a) * l, 1.9, grey(0.36 + r() * 0.42)); } };
      line(128, 2, 128, 180, 5, wood);
      for (const [tx, ty] of [[70, 92], [186, 96], [98, 156], [160, 158]]) line(128, ty - 45, tx, ty, 3.5, wood);
      for (const [tx, ty, R] of [[70, 92, 58], [186, 96, 58], [98, 158, 60], [160, 160, 60], [128, 192, 60], [128, 60, 50]]) tuft(tx, ty, R, 150);
    });
    tile(TILE.FERN, () => {
      line(128, 2, 128, 250, 4, 'rgb(120,130,80)');
      for (let i = 0; i < 27; i++) for (const s of [-1, 1]) {
        const y = 12 + i * 8.8, len = 112 * Math.sin(Math.min(1, (i + 3) / 11) * Math.PI / 2) * (1 - i / 28), a = Math.PI / 2 - s * 1.22, n = Math.max(2, Math.round(len / 6));
        for (let k = 0; k < n; k++) { const q = (k + 0.5) / n; leafAt(128 + Math.cos(a) * len * q, y + Math.sin(a) * len * q, a - s * 0.1, 11 * (1.2 - q * 0.6), 4.8 * (1.2 - q * 0.7), 0.5 + r() * 0.3); }
      }
    });
    tile(TILE.BERRY, () => {
      for (let b = 0; b < 15; b++) {
        let px = 128 + (b - 7) * 5, py = 254, a = -Math.PI / 2 + (b - 7) * 0.10;
        for (let i = 0, n = 6 + r() * 9; i < n; i++) {
          const qx = px + Math.cos(a) * 17, qy = py + Math.sin(a) * 17;
          line(px, py, qx, qy, 2.4, 'rgb(110,120,70)');
          if (i > 1) for (const s of [-1, 1]) leafAt(qx, qy, a + s * (0.8 + r() * 0.5), 13, 6, 0.45 + r() * 0.4);
          px = qx; py = qy; a += (r() - 0.5) * 0.35;
          if (px < 20 || px > 236) break;
        }
      }
    });
    tile(TILE.FLOWER, () => {   // meadow grass gone to seed
      for (let b = 0; b < 11; b++) {
        const x0 = 100 + r() * 56, tx = 24 + r() * 208, h = 30 + r() * 90;
        x.strokeStyle = grey(0.55 + r() * 0.25, 0.08); x.lineWidth = 1.5; x.beginPath(); x.moveTo(x0, 256); x.quadraticCurveTo(x0, 130, tx, h); x.stroke();
        for (let i = 0; i < 9; i++) leafAt(tx + (x0 - tx) * i * 0.02, h + i * 6, -Math.PI / 2 + (i % 2 ? 0.3 : -0.3), 11, 1.8, 0.75 + r() * 0.2);
      }
    });
    tile(TILE.BARK, () => {
      x.fillStyle = grey(0.86, 0.02); x.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '255,252,244' : '150,140,128'},${0.05 + r() * 0.10})`; x.fillRect(r() * 256, r() * 256, 10 + r() * 50, 1 + r() * 2); }
      for (let i = 0; i < 70; i++) { x.fillStyle = `rgba(38,34,31,${0.55 + r() * 0.4})`; const w = 8 + r() * r() * 90; x.beginPath(); x.ellipse(r() * 256, r() * 256, w / 2, 1 + r() * 2.2, 0, 0, TAU); x.fill(); }
      for (let i = 0; i < 5; i++) { x.fillStyle = 'rgba(30,27,25,.92)'; const bx = 30 + r() * 196, by = 30 + r() * 196; x.beginPath(); x.moveTo(bx - 26, by + 9); x.quadraticCurveTo(bx, by - 26, bx + 26, by + 9); x.quadraticCurveTo(bx, by + 1, bx - 26, by + 9); x.fill(); }
    });
    // Transparent pixels get the picture's own average colour, or every leaf far away would have a black edge
    const im = x.getImageData(0, 0, c.width, c.height), d = im.data;
    for (let n = 0; n < 8; n++) {
      const x0 = (n % 4) * size, y0 = Math.floor(n / 4) * size;
      const sum = [0, 0, 0]; let k = 0;
      const each = fn => { for (let j = y0; j < y0 + size; j++) for (let i = x0; i < x0 + size; i++) fn((j * c.width + i) * 4); };
      each(o => { if (d[o + 3] > 200) { sum[0] += d[o]; sum[1] += d[o + 1]; sum[2] += d[o + 2]; k++; } });
      each(o => { if (d[o + 3] < 40) for (let q = 0; q < 3; q++) d[o + q] = sum[q] / Math.max(1, k); });
    }
    return { w: c.width, h: c.height, data: new Uint8Array(d.buffer) };
  }

  // ---------- models ----------
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const norm = v => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

  class Plant extends Geo {
    // A flat picture hanging from p along dir (its length included); side is its half width. nrm is the light's normal.
    card(tile, p, dir, side, nrm, col, col2 = col, v0 = 0, v1 = 1) {
      const u = 20 + tile % 4, row = Math.floor(tile / 4), m = 0.012;
      const a = add(p, side, -1), b = add(p, side), c = add(b, dir), d = add(a, dir);
      const A = v => row + Math.min(1 - m, Math.max(m, v));
      const push = (q, uu, v, cl) => this.d.push(...q, ...nrm, ...cl, u + uu, A(v));
      push(a, m, v0, col); push(b, 1 - m, v0, col); push(c, 1 - m, v1, col2);
      push(a, m, v0, col); push(c, 1 - m, v1, col2); push(d, m, v1, col2);
    }
    // A trunk or branch through points [x, y, z, radius]; birch: with the picture of birch bark round it
    limb(pts, seg, col, birch = false) {
      const ring = pts.map((p, i) => {
        const q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)], ax = norm([q[0] - o[0], q[1] - o[1], q[2] - o[2]]);
        const s = norm(cross(ax, Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), t = cross(ax, s);
        return Array.from({ length: seg + 1 }, (_, k) => { const a = k / seg * TAU, n = norm(add(s.map(v => v * Math.cos(a)), t, Math.sin(a))); return { p: add(p, n, p[3]), n }; });
      });
      for (let i = 0; i + 1 < ring.length; i++) for (let k = 0; k < seg; k++) {
        const V = (r, q, v) => {
          const e = ring[r][q], uv = birch ? [22.03 + q / seg * 0.94, 1.03 + v * 0.94] : [this.mat, BARK_UV];
          this.d.push(...e.p, ...e.n, ...(typeof col === 'function' ? col(e.p) : col), ...uv);
        };
        const f = i % 2, g = 1 - f;
        V(i, k, f); V(i, k + 1, f); V(i + 1, k + 1, g);
        V(i, k, f); V(i + 1, k + 1, g); V(i + 1, k, g);
      }
    }
  }
  const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

  function spruce() {
    const g = new Plant(), r = dice(11);
    g.mat = ENG.MAT.BARK;
    g.limb([[0, -0.3, 0, 0.42], [0, 0.5, 0, 0.26], [0.03, 4, 0, 0.19], [-0.02, 8, 0.02, 0.10], [0, 11.6, 0, 0.02]], 8, [0.30, 0.23, 0.18]);
    const H = 11.8, whorls = 44;
    for (let w = 0; w < whorls; w++) {
      const y = 0.75 + (H - 1.0) * (w / whorls), k = 1 - y / H, R = 2.75 * Math.pow(k, 0.80) + 0.10, n = w > 38 ? 4 : 6, turn = r() * TAU;
      for (let i = 0; i < n; i++) {
        const a = turn + i / n * TAU + (r() - 0.5) * 0.5, L = R * (0.78 + r() * 0.36), out = [Math.cos(a), 0, Math.sin(a)], sd = [-out[2], 0, out[0]];
        const drop = 0.10 + 0.34 * k + r() * 0.08, half = Math.max(0.16, L * 0.40), p0 = [0, y, 0];
        const d1 = [out[0] * L * 0.55, -drop * L * 0.62, out[2] * L * 0.55], p1 = add(p0, d1), d2 = [out[0] * L * 0.48, -drop * L * 0.18, out[2] * L * 0.48];
        const nr = norm([out[0] * 0.8, 0.75, out[2] * 0.8]), v = 0.80 + r() * 0.4, green = [0.115 * v, 0.215 * v, 0.110 * v], tip = [0.185 * v, 0.33 * v, 0.145 * v];
        const lean = (r() - 0.5) * 0.7, s = [sd[0] * half, lean * half, sd[2] * half];
        g.card(TILE.SPRUCE, p0, d1, s, nr, mul(green, 0.42), green, 0.0, 0.52);
        g.card(TILE.SPRUCE, p1, d2, s, nr, green, tip, 0.52, 1);
        // the curtain of small twigs that hangs from the branch
        if (k > 0.12) g.card(TILE.SPRUCE, add(p0, d1, 0.62), [out[0] * 0.10, -0.62 * (0.4 + k), out[2] * 0.10], [out[0] * L * 0.42, -drop * L * 0.2, out[2] * L * 0.42], nr, green, mul(green, 0.62));
      }
    }
    g.card(TILE.SPRUCE, [0, H + 0.25, 0], [0, -1.5, 0], [0.28, 0, 0], [0, 1, 0], [0.17, 0.30, 0.14]);
    g.card(TILE.SPRUCE, [0, H + 0.25, 0], [0, -1.5, 0], [0, 0, 0.28], [0, 1, 0], [0.17, 0.30, 0.14]);
    return g;
  }

  // Leafy twigs scattered through a crown of round clouds, and the light's normals pointing out of it
  function crown(g, r, tile, balls, n, size, col, hang) {
    const vol = balls.map(b => b[3] * b[3]), total = vol.reduce((a, b) => a + b, 0);
    const middle = balls.reduce((m, b) => add(m, b, 1 / balls.length), [0, 0, 0]);
    balls.forEach((b, bi) => {
      for (let i = 0; i < n * vol[bi] / total; i++) {
        const t = Math.acos(1 - 2 * r()), a = r() * TAU, deep = Math.pow(r(), 0.45), dir = [Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a)];
        const p = [b[0] + dir[0] * b[3] * deep, b[1] + dir[1] * b[3] * 0.82 * deep, b[2] + dir[2] * b[3] * deep];
        const L = size * (0.7 + r() * 0.6), way = norm([dir[0] * (1 - hang) + (r() - 0.5) * 0.9, -hang * 1.6 + dir[1] * (1 - hang) * 0.7 + (r() - 0.5) * 0.5, dir[2] * (1 - hang) + (r() - 0.5) * 0.9]);
        const q = r() * TAU, s = norm(cross(way, [Math.cos(q), 0.3, Math.sin(q)])), start = add(p, way, -L * 0.45);
        const out = norm([p[0] - middle[0], (p[1] - middle[1]) * 0.8 + 0.7, p[2] - middle[2]]), nr = norm(add(out, dir, 0.6));
        const shade = (0.45 + 0.55 * deep) * (0.72 + 0.28 * Math.min(1, Math.max(0, (p[1] - middle[1]) / 3 + 0.6))) * (0.84 + r() * 0.32);
        g.card(tile, start, way.map(v => v * L), s.map(v => v * L * 0.5), nr, col(shade, r()));
      }
    });
  }

  function birch() {
    const g = new Plant(), r = dice(23);
    const trunk = [[0, -0.3, 0, 0.24], [0.02, 0.5, 0.01, 0.18], [-0.07, 2.4, -0.03, 0.155], [-0.05, 4.2, 0.03, 0.125], [0.05, 6.0, 0.0, 0.085], [0.02, 7.8, 0.03, 0.045], [0, 9.0, 0, 0.012]];
    g.limb(trunk, 9, p => p[1] < 0.5 ? [0.34, 0.31, 0.29] : p[1] > 6.5 ? [0.55, 0.47, 0.42] : [1, 0.98, 0.94], true);
    const balls = [[0, 7.9, 0, 1.05]];
    for (let i = 0; i < 15; i++) {
      const y = 2.9 + i * 0.36, a = i * 2.4 + r() * 0.6, L = 2.15 - Math.abs(i - 4) * 0.10 + r() * 0.35, up = 0.75 + r() * 0.35;
      const e = [Math.cos(a) * L * 0.86, y + L * up, Math.sin(a) * L * 0.86];
      g.limb([[0, y, 0, 0.055], [e[0] * 0.5, y + L * up * 0.62, e[2] * 0.5, 0.032], [...e, 0.010]], 4, [0.62, 0.56, 0.52], true);
      balls.push([e[0] * 0.92, e[1] - 0.25, e[2] * 0.92, 0.92 + r() * 0.3], [e[0] * 0.55, y + L * up * 0.62, e[2] * 0.55, 0.62]);
    }
    crown(g, r, TILE.BIRCH, balls, 1900, 0.66, (s, v) => [0.27 * s * (0.85 + v * 0.35), 0.46 * s, 0.145 * s], 0.72);
    return g;
  }

  function broadleaf() {
    const g = new Plant(), r = dice(37), bark = [0.34, 0.30, 0.26];
    g.mat = ENG.MAT.BARK;
    g.limb([[0, -0.3, 0, 0.52], [0, 0.4, 0, 0.36], [0.06, 1.6, 0.03, 0.29], [0, 3.0, 0.02, 0.24], [0.05, 4.8, 0, 0.13], [0, 6.6, 0, 0.03]], 10, bark);
    const balls = [[0, 6.6, 0, 1.55], [0, 5.0, 0, 1.6]];
    for (let i = 0; i < 13; i++) {
      const y = 2.3 + i * 0.27, a = i * 2.4 + r() * 0.5, L = 2.55 - i * 0.085 + r() * 0.3, up = 0.42 + i * 0.035;
      const e = [Math.cos(a) * L, y + L * up, Math.sin(a) * L];
      g.limb([[0, y, 0, 0.13], [e[0] * 0.5, y + L * up * 0.62, e[2] * 0.5, 0.075], [...e, 0.02]], 5, bark);
      balls.push([e[0], e[1], e[2], 1.05 + r() * 0.35]);
    }
    crown(g, r, TILE.BROAD, balls, 1900, 0.74, (s, v) => [0.195 * s * (0.9 + v * 0.3), 0.355 * s, 0.105 * s], 0.32);
    return g;
  }

  function pine() {
    const g = new Plant(), r = dice(53);
    const bark = p => { const k = Math.min(1, Math.max(0, (p[1] - 3.2) / 3.5)); return [0.33 + 0.33 * k, 0.27 + 0.09 * k, 0.23 - 0.03 * k]; };
    g.mat = ENG.MAT.BARK;
    g.limb([[0, -0.3, 0, 0.46], [0, 0.5, 0, 0.31], [-0.08, 3.2, -0.03, 0.25], [-0.02, 5.6, 0.04, 0.20], [-0.12, 8.0, 0, 0.14], [-0.04, 10.2, 0, 0.07], [0, 11.3, 0, 0.02]], 9, bark);
    // dead stubs on the bare trunk
    for (let i = 0; i < 7; i++) { const y = 3 + i * 0.55, a = r() * TAU, l = 0.3 + r() * 0.5; g.limb([[0, y, 0, 0.03], [Math.cos(a) * l, y + 0.05, Math.sin(a) * l, 0.008]], 3, [0.36, 0.30, 0.26]); }
    for (let i = 0; i < 17; i++) {
      const y = 6.6 + i * 0.27, a = i * 2.4 + r() * 0.6, L = (2.35 - Math.max(0, i - 5) * 0.13) * (0.8 + r() * 0.35), up = 0.22 + i * 0.035;
      const at = k => [Math.cos(a) * L * k - 0.06, y + L * up * k * (1.3 - 0.3 * k), Math.sin(a) * L * k];
      g.limb([[...at(0), 0.075], [...at(0.5), 0.045], [...at(1), 0.015]], 4, [0.60, 0.35, 0.21]);
      for (let k = 0; k < 24; k++) {
        const q = 0.42 + r() * 0.62, p = add(at(q), [(r() - 0.5) * 1.15, r() * 0.45 - 0.05, (r() - 0.5) * 1.15]), s = 0.40 + r() * 0.22;
        const way = norm([Math.cos(a) * 0.5 + (r() - 0.5) * 1.4, 0.35 + r() * 0.8, Math.sin(a) * 0.5 + (r() - 0.5) * 1.4]), sd = norm(cross(way, [r() - 0.5, 0.2, r() - 0.5])), v = (0.72 + r() * 0.45) * (0.7 + 0.3 * q);
        g.card(TILE.PINE, add(p, way, -s * 0.8), way.map(c => c * s * 1.7), sd.map(c => c * s * 0.95), norm([p[0], 1.6, p[2]]), [0.155 * v, 0.255 * v, 0.135 * v]);
      }
    }
    return g;
  }

  // ground cover, about as big as it is in the game when its size is 1
  function grass(r, blades, tall) {
    const g = new Geo();
    for (let i = 0; i < blades; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * 0.23, x = Math.cos(a) * d, z = Math.sin(a) * d, yaw = r() * TAU, h = tall * (0.55 + r() * 0.6), lean = h * (0.15 + r() * 0.55), w = 0.0055 + r() * 0.0035;
      const s = [Math.cos(yaw) * w, 0, Math.sin(yaw) * w], f = [-Math.sin(yaw), 0, Math.cos(yaw)], n = norm([f[0], 0.45, f[2]]), v = 0.82 + r() * 0.36, c = [v * (0.95 + r() * 0.2), v, v * 0.95];
      const P = [[x, 0, z], [x + f[0] * lean * 0.22, h * 0.5, z + f[2] * lean * 0.22], [x + f[0] * lean, h, z + f[2] * lean]];
      const V = (p, side, k) => g.d.push(p[0] + s[0] * side, p[1], p[2] + s[2] * side, ...n, ...c, 13, -1 - k);
      V(P[0], -1, 0); V(P[0], 1, 0); V(P[1], 0.8, 0.5);
      V(P[0], -1, 0); V(P[1], 0.8, 0.5); V(P[1], -0.8, 0.5);
      V(P[1], -0.8, 0.5); V(P[1], 0.8, 0.5); V(P[2], 0, 1);
    }
    return g;
  }
  function fern(r) {
    const g = new Plant();
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * TAU + r() * 0.4, o = [Math.cos(a), 0, Math.sin(a)], L = 0.62 * (0.75 + r() * 0.4), sd = [-o[2] * L * 0.27, 0, o[0] * L * 0.27], v = 0.85 + r() * 0.3, c = [0.27 * v, 0.44 * v, 0.13 * v];
      const d1 = [o[0] * L * 0.38, L * 0.62, o[2] * L * 0.38], d2 = [o[0] * L * 0.62, -L * 0.08, o[2] * L * 0.62], n = norm([o[0] * 0.4, 1, o[2] * 0.4]);
      g.card(TILE.FERN, [0, 0, 0], d1, sd, n, mul(c, 0.45), c, 0, 0.5);
      g.card(TILE.FERN, d1, d2, sd, n, c, mul(c, 1.1), 0.5, 1);
    }
    return g;
  }
  function upright(r, tile, n, h, w, col) {
    const g = new Plant();
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, d = r() * w * 0.5, p = [Math.cos(a) * d, h, Math.sin(a) * d], y = r() * Math.PI, v = 0.8 + r() * 0.4;
      g.card(tile, p, [(r() - 0.5) * 0.12, -h, (r() - 0.5) * 0.12], [Math.cos(y) * w * 0.5, 0, Math.sin(y) * w * 0.5], [0, 1, 0], mul(col, v), mul(col, v * 0.5));
    }
    return g;
  }

  // ---------- the colour of the ground, as the terrain shader makes it, so that the grass blends in ----------
  const cellHash = (x, y) => { const q = Math.imul(x, 1597334673) ^ Math.imul(y, 3812015801), n = Math.imul(q, 1597334673) >>> 0; return (n >>> 8) / 16777216; };
  function vnoise(x, y) {
    const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
    const a = cellHash(i, j), b = cellHash(i + 1, j), c = cellHash(i, j + 1), d = cellHash(i + 1, j + 1);
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }
  function fbm(x, y) {
    let v = 0, a = 0.5;
    for (let i = 0; i < 3; i++) { v += a * vnoise(x, y); [x, y] = [(0.8 * x - 0.6 * y) * 2.03 + 17.1, (0.6 * x + 0.8 * y) * 2.03 + 31.7]; a *= 0.5; }
    return v;
  }

  // ---------- the living part: what stands round the camera ----------
  const CELL = 32, TILE_C = 128, PATCH = 16;
  function create(ENG, { stream, hAt, covered }) {
    const treeMs = [birch(), spruce(), pine(), broadleaf()].map(g => ENG.mesh(g));
    const r = dice(5);
    const coverMs = {
      grass: ENG.mesh(grass(r, 13, 0.44)),
      seed: ENG.mesh(upright(r, TILE.FLOWER, 2, 0.74, 0.46, [0.30, 0.27, 0.15])),
      fern: ENG.mesh(fern(r)),
      berry: ENG.mesh(upright(r, TILE.BERRY, 5, 0.27, 0.34, [0.215, 0.36, 0.115])),
    };
    // A flat picture for each kind of tree; aP: across and up, aN: rounded like the crown
    const SIZE = [[3.4, 10.1], [3.4, 12.2], [3.6, 12.6], [4.6, 8.6]];   // half the width and the height of the pictures, in metres
    const flatMs = SIZE.map(([w, h], k) => {
      const g = new Geo(), N = 4, P = (i, j) => { const x = i / N * 2 - 1, y = j / N, n = norm([x * 0.9, (y - 0.45) * 0.9 + 0.35, Math.sqrt(Math.max(0.05, 1 - x * x)) * 0.8]); return [x * w, y * h, 0, ...n, 1, 1, 1, 30 + k + (i / N * 0.98 + 0.01), 0.004 + y * 0.992]; };
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) g.d.push(...P(i, j), ...P(i + 1, j), ...P(i + 1, j + 1), ...P(i, j), ...P(i + 1, j + 1), ...P(i, j + 1));
      return ENG.mesh(g);
    });

    const tiles = new Map(), patches = new Map(), key = (i, j) => i + ',' + j;
    const free = o => o && ENG.freeInstanced(o);
    const freeCells = t => { for (const c of t.cells) { if (c.near) c.near.forEach(free); c.near = null; } };
    const freeTile = t => { t.flat.forEach(free); freeCells(t); };
    const freePatch = p => Object.values(p.sets).forEach(free);

    function buildTile(i, j) {
      const { per } = stream.placeTrees({ i, j });
      const cells = new Map();
      per.forEach((list, sp) => { for (const e of list) {
        const a = Math.floor(e[0] / CELL), b = Math.floor(e[2] / CELL), k = key(a, b);
        if (!cells.has(k)) cells.set(k, { cx: (a + 0.5) * CELL, cz: (b + 0.5) * CELL, per: [[], [], [], []], near: null });
        cells.get(k).per[sp].push(e);
      } });
      for (const c of cells.values()) c.count = c.per.reduce((n, l) => n + l.length, 0);
      return { cx: (i + 0.5) * TILE_C, cz: (j + 0.5) * TILE_C, flat: per.map((list, sp) => ENG.instancedFrom(flatMs[sp], list)), cells: [...cells.values()] };
    }

    // One 16 m square of ground: which kind of ground each square metre is, then plants in random places on it
    function buildPatch(i, j, thick) {
      const rnd = dice(Math.imul(i, 73856093) ^ Math.imul(j, 19349663)), x0 = i * PATCH, z0 = j * PATCH, n = PATCH;
      const ground = new Array(n * n).fill(null);
      for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
        const x = x0 + a + 0.5, z = z0 + b + 0.5, bm = stream.biomeAt(x, z);
        if (!bm || hAt(x, z) < 0.34 || bm[2] > 0.3 || SOLID.inside(stream.colliders, x, z, 0.75) || stream.onRoad(x, z, 0.7) || covered(x, z)) continue;
        const sx = stream.terrainAt(x + 0.5, z) - stream.terrainAt(x - 0.5, z), sz = stream.terrainAt(x, z + 0.5) - stream.terrainAt(x, z - 0.5);
        if (Math.hypot(sx, sz) > 0.55) continue;   // bare rock
        const macro = fbm(x * 0.065, z * 0.065), med = fbm(x * 0.31, z * 0.31), k = macro * 0.65 + med * 0.35, lawn = bm[3];
        const forest = bm[1] > 0.5;
        let c = forest ? [0.17, 0.29, 0.10] : [0.18 + 0.17 * k, 0.37 + 0.15 * k, 0.12 + 0.06 * k];
        if (!forest && lawn > 0.55) c = c.map((v, q) => v + ([0.28, 0.50, 0.17][q] - v) * 0.42);
        ground[b * n + a] = { forest, lawn: !forest && lawn > 0.5, c, med, macro, dark: forest && bm[0] <= 0.15 };
      }
      const sets = { grass: [], seed: [], fern: [], berry: [] };
      const put = (kind, per, fn) => {
        for (let q = Math.round(per * n * n * thick); q > 0; q--) {
          const x = rnd() * n, z = rnd() * n, g = ground[Math.floor(z) * n + Math.floor(x)], roll = rnd(), size = rnd();
          if (!g) continue;
          const o = fn(g, roll, size);
          if (o) sets[kind].push([x0 + x, stream.terrainAt(x0 + x, z0 + z) - 0.02, z0 + z, o[0], o[1], o[2], o[3], rnd() * TAU]);
        }
      };
      put('grass', 13, (g, roll, s) => {
        const v = 0.86 + s * 0.24, c = g.c.map(q => q * v);
        if (g.forest) return roll < (g.dark ? 0.10 : 0.34) * (0.4 + g.med) ? [0.6 + s * 0.6, ...c] : null;
        return g.lawn ? [0.24 + s * 0.13, ...c] : [0.60 + s * 0.55 + g.macro * 0.35, c[0] * (1 + g.med * 0.12), c[1], c[2]];
      });
      put('seed', 0.8, (g, roll, s) => g.forest || g.lawn || roll > g.macro * 1.1 ? null : [0.8 + s * 0.5, 1, 1, 1]);
      put('fern', 0.5, (g, roll, s) => g.forest && roll < Math.max(0, g.med - 0.36) * 1.9 ? [0.7 + s * 0.7, 0.9 + s * 0.2, 1, 0.9] : null);
      put('berry', 6, (g, roll, s) => g.forest && roll < Math.max(0, g.macro * 0.6 + g.med * 0.5 - 0.30) * 2.0 ? [0.75 + s * 0.6, 0.9 + s * 0.25, 1, 0.9] : null);
      const out = {};
      for (const k in sets) out[k] = sets[k].length ? ENG.instancedFrom(coverMs[k], sets[k]) : null;
      return { cx: x0 + n / 2, cz: z0 + n / 2, thick, sets: out };
    }

    let changes = 0;   // counts new tiles, for whoever keeps a picture of them
    let warm = 3;   // everything at once in the first frames, then a little at a time
    const REACH = 330 + TILE_C;
    let modelsTo = 1e9, missing = 0, last = null, rush = false;
    function update(x, z, lv) {
      if (!stream.biomeAt(x, z)) return;
      const all = warm > 0; if (all) warm--;
      // after a jump across the island, as when the intro film cuts: as much as fits in 20 ms a frame until all is there
      if (last && Math.hypot(x - last[0], z - last[1]) > 100) rush = true;
      last = [x, z]; missing = 0;
      const t0 = rush ? performance.now() : 0, hurry = () => all || (rush && performance.now() - t0 < 20);
      const want = (step, R, map, build) => {
        const list = [], ci = Math.floor(x / step), cj = Math.floor(z / step), n = Math.ceil(R / step);
        for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
          const d = Math.hypot((i + 0.5) * step - x, (j + 0.5) * step - z);
          if (d < R && (!map.has(key(i, j)) || map.get(key(i, j)).thick !== undefined && map.get(key(i, j)).thick !== lv.thick)) list.push([d, i, j]);
        }
        list.sort((a, b) => a[0] - b[0]);
        // hurry when there is a hole right where the camera is, as after a jump across the island
        const hole = list.length && list[0][0] < step && !map.has(key(list[0][1], list[0][2]));
        let done = 0;
        for (const [, i, j] of list) {
          if (done >= (hole ? 4 : 1) && !hurry()) break;
          done++;
          const old = map.get(key(i, j));
          if (old) freePatch(old);   // as thick as another level had it
          map.set(key(i, j), build(i, j)); changes++;
        }
        missing += list.length - done;
      };
      want(TILE_C, REACH, tiles, buildTile);
      want(PATCH, lv.grass + PATCH, patches, (i, j) => buildPatch(i, j, lv.thick));
      for (const [k, t] of tiles) if (Math.hypot(t.cx - x, t.cz - z) > REACH + TILE_C) { freeTile(t); tiles.delete(k); }
      for (const [k, p] of patches) if (Math.hypot(p.cx - x, p.cz - z) > lv.grass + PATCH * 3) { freePatch(p); patches.delete(k); }
      // In dense forest the models stop closer to the camera, so that there are never more than lv.many of them
      const near = [];
      for (const t of tiles.values()) for (const c of t.cells) { c.d = Math.hypot(c.cx - x, c.cz - z); if (c.d < lv.trees + CELL) near.push(c); }
      near.sort((a, b) => a.d - b.d);
      let trees = 0, goal = lv.trees;
      for (const c of near) { trees += c.count; if (trees > lv.many) { goal = Math.max(24, Math.min(goal, c.d)); break; } }
      modelsTo = all || rush || modelsTo > lv.trees ? goal : modelsTo + Math.max(-0.4, Math.min(0.4, goal - modelsTo));
      let made = 0;
      for (const t of tiles.values()) for (const c of t.cells) {
        const d = c.d;
        if (d < modelsTo + CELL && !c.near && (d < CELL || made++ < 1 || hurry())) c.near = c.per.map((list, sp) => ENG.instancedFrom(treeMs[sp], list));
        else if (d > lv.trees + CELL * 3 && c.near) { c.near.forEach(free); c.near = null; }
        if (d < modelsTo + CELL && !c.near) missing++;
      }
      if (!missing) rush = false;
    }

    // near: draw models up to this distance; 0 draws only the flat pictures. lod(kind, distance) sets the shader's choice.
    function drawTrees(eye, fx, fz, near, reach, sway, fade, lod) {
      if (near > 0) {
        lod(1, near);
        // the closest first: they hide what is behind them, which then costs nothing to colour
        const list = [];
        for (const t of tiles.values()) {
          if (Math.hypot(t.cx - eye[0], t.cz - eye[2]) > near + TILE_C) continue;
          for (const c of t.cells) if (c.near) { const d = Math.hypot(c.cx - eye[0], c.cz - eye[2]); if (d < near + CELL) list.push([d, c]); }
        }
        list.sort((a, b) => a[0] - b[0]);
        for (const [, c] of list) for (const o of c.near) if (o) ENG.drawInstanced(o, eye, fx, fz, near + CELL, sway, fade);
      }
      lod(2, near);
      for (const t of tiles.values()) {
        const d = Math.hypot(t.cx - eye[0], t.cz - eye[2]);
        if (d > reach + TILE_C || d < near - TILE_C) continue;
        for (const o of t.flat) if (o) ENG.drawInstanced(o, eye, fx, fz, reach + TILE_C, 0, fade);
      }
      lod(0, 0);
    }
    function drawCover(eye, fx, fz, lv, lod) {
      lod(3, lv.grass);
      for (const p of patches.values()) {
        const dx = p.cx - eye[0], dz = p.cz - eye[2], d = Math.hypot(dx, dz);
        if (d > lv.grass + PATCH || (d > PATCH * 1.5 && (dx * fx + dz * fz) / d < 0.35)) continue;
        for (const k in p.sets) {
          const o = p.sets[k];
          if (!o) continue;
          // further off some of the plants are left out: they lie in random order
          const c = o.list[0], all = c.n;
          c.n = Math.ceil(all * Math.min(1, Math.max(0.3, 1.25 - d / lv.grass)));
          ENG.drawInstanced(o, eye, fx, fz, 1e9, k === 'grass' || k === 'seed' ? 0.55 : 0.2, false);
          c.n = all;
        }
      }
      lod(0, 0);
    }

    return {
      update, drawTrees, drawCover, treeMs, SIZE,
      get count() { return { tiles: tiles.size, patches: patches.size }; },
      get modelsTo() { return modelsTo; },
      get changes() { return changes; },
      get missing() { return rush ? missing : 0; },   // still to be built after a jump
      free() {
        tiles.forEach(freeTile); patches.forEach(freePatch); tiles.clear(); patches.clear();
        [...treeMs, ...flatMs, ...Object.values(coverMs)].forEach(ENG.freeMesh);
      },
    };
  }

  return { create, drawLeaves, trees: { birch, spruce, pine, broadleaf } };
})();
