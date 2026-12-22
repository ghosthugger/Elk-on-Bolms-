// The bay by the start house (Hjärtstorpsviken): the stone piers and their decks, the small beaches, the flat rock,
// the stones that lie just under the surface, the moored boats, the hedge and the flagpole, and the villagers who
// come down the small road to swim at the public beach. Where everything is comes from
// assets/lm/traced/hjartsvik_bay.json, by way of tools/build_island_world.py (WORLD.bay).
const BAY = (() => {
  'use strict';
  const STONE_TOP = 0.62, DECK_TOP = 0.78;
  const GRANITE = [[0.52, 0.50, 0.48], [0.44, 0.43, 0.42], [0.58, 0.54, 0.50], [0.40, 0.39, 0.40], [0.50, 0.46, 0.43]];

  function inPoly(P, x, z) {
    let c = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const [ax, az] = P[i], [bx, bz] = P[j];
      if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) c = !c;
    }
    return c;
  }
  // The point on the line a-b nearest to (x, z)
  function onSeg(a, b, x, z) {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1e-9)));
    return [a[0] + dx * t, a[1] + dz * t];
  }
  function nearestEdge(P, x, z) {
    let best = null, bd = Infinity;
    for (let i = 0; i < P.length; i++) {
      const q = onSeg(P[i], P[(i + 1) % P.length], x, z), d = Math.hypot(q[0] - x, q[1] - z);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }

  // o: { hAt, groundAt (the drawn ground), footAt (roads included), rocks (WORLD.lakeRocks), say }
  function create(ENG, B, o) {
    const { hAt, groundAt } = o;
    let seed = 20261222;   // the scenery is the same every time
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const between = (a, b) => a + (b - a) * rnd();

    // ---------- where things are ----------
    const reef = B.reef.map(([x, z, s]) => ({ x, z, r: s * 0.5 }));
    for (let i = 0; i < B.reefField.n; i++) {
      const F = B.reefField, a = rnd() * 6.283, k = Math.sqrt(rnd());
      reef.push({ x: F.x + Math.cos(a) * F.rx * k, z: F.z + Math.sin(a) * F.rz * k, r: between(0.45, 1.0) });
    }
    const deckAt = (x, z) => B.decks.some(d => inPoly(d.p, x, z));
    // Height of the pier or deck at (x, z), or null: flat along the middle, sloping down to the water at the sides
    function topAt(x, z) {
      if (deckAt(x, z)) return DECK_TOP;
      let best = null;
      for (const p of B.piers) for (let i = 1; i < p.p.length; i++) {
        const q = onSeg(p.p[i - 1], p.p[i], x, z), f = Math.hypot(q[0] - x, q[1] - z) / (p.w / 2);
        if (f < 1) best = Math.max(best ?? 0, STONE_TOP * Math.min(1, (1 - f) * 2.5));
      }
      return best;
    }
    const reefAt = (x, z, pad = 0.35) => reef.some(s => Math.hypot(s.x - x, s.z - z) < s.r + pad);
    const boatAt = (x, z) => B.boats.some(b => Math.hypot(b[0] - x, b[1] - z) < b[3] * 0.45);
    const hedges = B.hedge.slice(1).map((b, i) => {
      const a = B.hedge[i];
      return { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, len: Math.hypot(b[0] - a[0], b[1] - a[1]), h: Math.atan2(b[0] - a[0], b[1] - a[1]) };
    });
    const HEDGE_W = 1.1, HEDGE_H = 1.25;

    // Keep the elk out of the hedge, the flagpole and the moored boats (it can jump the hedge)
    function pushOut(x, z, y) {
      const P = [x, z];
      for (const e of hedges) if (y < hAt(e.x, e.z) + HEDGE_H * 0.8) SOLID.pushYawBox(e.x, e.z, HEDGE_W / 2 + 0.5, e.len / 2 + 0.5, e.h, P[0], P[1], P);
      SOLID.pushCircle(B.flagpole[0], B.flagpole[1], 0.6, P[0], P[1], P);
      for (const b of B.boats) SOLID.pushCircle(b[0], b[1], b[3] * 0.42, P[0], P[1], P);
      return P;
    }

    // ---------- the scenery, one mesh ----------
    function build() {
      const g = new Geo();
      const stone = (x, y, z, r, flat = 0.75) => {
        g.mat = ENG.MAT.ROCK;
        g.sph(M4.ch(M4.T(x, y, z), M4.RY(rnd() * 6.28), M4.S(r * between(0.9, 1.25), r * flat, r * between(0.8, 1.05))), 1, 7, 4, GRANITE[Math.floor(rnd() * GRANITE.length)]);
        g.mat = -1;
      };
      // A patch of sand or flat rock lying on the ground; its rim is moved in to the outline so it isn't jagged
      const drape = (P, col, mat, lift, bumps) => {
        const S = 1, x0 = Math.min(...P.map(p => p[0])), x1 = Math.max(...P.map(p => p[0])), z0 = Math.min(...P.map(p => p[1])), z1 = Math.max(...P.map(p => p[1]));
        g.mat = mat;
        const at = new Map();
        const V = (i, j) => {
          const k = i + ',' + j;
          if (!at.has(k)) {
            let x = x0 + i * S, z = z0 + j * S;
            const inside = inPoly(P, x, z);
            if (!inside) [x, z] = nearestEdge(P, x, z);
            const f = bumps * rnd();
            at.set(k, { inside, p: [x, groundAt(x, z) + (inside ? lift + f : 0.02), z], c: col.map(c => c * between(0.94, 1.06)) });
          }
          return at.get(k);
        };
        for (let i = 0; x0 + i * S < x1; i++) for (let j = 0; z0 + j * S < z1; j++) {
          const a = V(i, j), b = V(i, j + 1), c = V(i + 1, j + 1), d = V(i + 1, j);
          if (a.inside || b.inside || c.inside) g.tri(a.p, b.p, c.p, a.c);
          if (a.inside || c.inside || d.inside) g.tri(a.p, c.p, d.p, c.c);
        }
        g.mat = -1;
      };
      for (const p of B.sand) drape(p, [0.86, 0.77, 0.60], -1, 0.07, 0.02);
      for (const p of B.slabs) drape(p, [0.62, 0.60, 0.57], ENG.MAT.ROCK, 0.12, 0.16);

      // piers: boulders piled along the line, the biggest at the sides
      for (const p of B.piers) for (let i = 1; i < p.p.length; i++) {
        const a = p.p[i - 1], b = p.p[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
        for (let t = 0; t < L; t += 0.85) for (let s = -p.w / 2; s <= p.w / 2; s += 0.8) {
          const f = Math.abs(s) / (p.w / 2), r = between(0.42, 0.62) + 0.16 * f, k = t + between(-0.25, 0.25), side = s + between(-0.2, 0.2);
          const top = STONE_TOP * Math.min(1, (1 - f) * 2.5) + 0.05;
          stone(a[0] + ux * k - uz * side, top - r * 0.75, a[1] + uz * k + ux * side, r);
        }
      }
      // decks: a slab on dark posts, with planks drawn across the wooden ones
      for (const d of B.decks) {
        const col = d.m === 'wood' ? [0.72, 0.68, 0.60] : [0.70, 0.69, 0.66];
        const Q = d.p, cx = Q.reduce((s, q) => s + q[0], 0) / Q.length, cz = Q.reduce((s, q) => s + q[1], 0) / Q.length;
        g.mat = d.m === 'wood' ? ENG.MAT.WOOD : -1;
        for (const [a, b, c] of ears(Q)) g.triDouble([a[0], DECK_TOP, a[1]], [b[0], DECK_TOP, b[1]], [c[0], DECK_TOP, c[1]], col);
        for (let i = 0; i < Q.length; i++) {
          const a = Q[i], b = Q[(i + 1) % Q.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
          g.box(M4.ch(M4.T((a[0] + b[0]) / 2, DECK_TOP - 0.17, (a[1] + b[1]) / 2), M4.RY(Math.atan2(b[0] - a[0], b[1] - a[1]))), 0.12, 0.34, L, col.map(c => c * 0.8));
          g.cyl(M4.T(a[0] + (cx - a[0]) * 0.06, -2.2, a[1] + (cz - a[1]) * 0.06), 0.13, 0.13, 2.7, 7, [0.3, 0.26, 0.22], true);
        }
        g.mat = -1;
      }
      // the lake rocks get broken stones round their foot; the reef stones only just reach the surface
      for (const k of o.rocks) {
        const c = Math.cos(k.r), s = Math.sin(k.r), n = Math.round((k.l + k.w) * 1.6);
        for (let i = 0; i < n; i++) {
          const a = i / n * 6.283 + rnd() * 0.3, lx = Math.cos(a) * k.w * 0.5, lz = Math.sin(a) * k.l * 0.5, r = between(0.3, 0.75);
          stone(k.x + lx * c + lz * s, between(-0.25, 0.1), k.z - lx * s + lz * c, r);
        }
      }
      for (const q of reef) stone(q.x, 0.05 - q.r * 0.5, q.z, q.r, 0.5);

      // reeds in the shallow, overgrown corner to the north
      {
        const P = B.reeds, xs = P.map(p => p[0]), zs = P.map(p => p[1]);
        for (let i = 0; i < 900; i++) {
          const x = between(Math.min(...xs), Math.max(...xs)), z = between(Math.min(...zs), Math.max(...zs));
          if (!inPoly(P, x, z)) continue;
          const y = hAt(x, z);
          if (y > 0.9 || y < -1.6) continue;
          const col = [between(0.42, 0.55), between(0.50, 0.60), 0.28];
          for (let k = 0; k < 3; k++) {
            const a = rnd() * 6.28, bx = x + Math.cos(a) * 0.35, bz = z + Math.sin(a) * 0.35, h = Math.max(0, y) + between(1.0, 1.7);
            g.triDouble([bx - 0.05, y, bz], [bx + 0.05, y, bz + 0.03], [bx + Math.cos(a) * 0.2, h, bz + Math.sin(a) * 0.2], col);
          }
        }
      }

      // moored boats: open plastic boats with an outboard motor
      for (const [x, z, deg, L, kind] of B.boats) {
        const M = M4.ch(M4.T(x, 0, z), M4.RY(deg * Math.PI / 180)), w = L * 0.38;
        const hull = kind === 'b' ? [0.16, 0.30, 0.58] : [0.93, 0.93, 0.90], inside = [0.74, 0.74, 0.70];
        const ring = (y, k) => [[-0.5, -0.5], [-0.5, 0.2], [0, 0.5], [0.5, 0.2], [0.5, -0.5]].map(([u, v]) => tp(M, [u * w * k, y, v * L * k]));
        const lo = ring(-0.15, 0.8), hi = ring(0.45, 1), rim = ring(0.45, 0.86), fl = ring(0.12, 0.8);
        for (let i = 0; i < 5; i++) {
          const j = (i + 1) % 5;
          for (const [p, q, c] of [[lo, hi, hull], [hi, rim, hull], [rim, fl, inside]]) { g.triDouble(p[i], p[j], q[j], c); g.triDouble(p[i], q[j], q[i], c); }
        }
        for (let i = 1; i < 4; i++) g.triDouble(fl[0], fl[i], fl[i + 1], inside);
        for (const v of [-0.22, 0.12]) g.box(M4.mul(M, M4.T(0, 0.33, v * L)), w * 0.82, 0.05, 0.3, [0.62, 0.50, 0.36]);
        g.box(M4.mul(M, M4.T(0, 0.55, -0.53 * L)), 0.26, 0.42, 0.3, [0.12, 0.12, 0.14]);
      }

      // the hedge: clipped, a little uneven
      for (const e of hedges) for (let t = -e.len / 2 + 0.4; t < e.len / 2; t += 0.62) {
        const x = e.x + Math.sin(e.h) * t, z = e.z + Math.cos(e.h) * t, y = groundAt(x, z);
        g.mat = ENG.MAT.LEAVES;
        g.box(M4.ch(M4.T(x, y + HEDGE_H / 2 - 0.05, z), M4.RY(e.h + between(-0.06, 0.06))), HEDGE_W * between(0.9, 1.08), HEDGE_H * between(0.95, 1.06), 0.7, [0.15 * between(0.9, 1.1), 0.29 * between(0.9, 1.1), 0.10]);
        g.mat = -1;
      }

      // the flagpole, with the Swedish flag
      const [fx, fz] = B.flagpole, fy = groundAt(fx, fz), white = [0.95, 0.95, 0.93];
      g.cyl(M4.T(fx, fy - 0.1, fz), 0.09, 0.05, 9.1, 10, white, true);
      g.sph(M4.T(fx, fy + 9.05, fz), 0.12, 8, 6, [0.90, 0.72, 0.20]);
      const BLUE = [0.02, 0.32, 0.60], YELLOW = [0.99, 0.80, 0.05], F = M4.ch(M4.T(fx, fy + 8.0, fz), M4.RY(-0.5));
      for (const [x0, x1, y0, y1, c] of [[0, 1, 0.2, 0.8, BLUE], [1.4, 3.2, 0.2, 0.8, BLUE], [0, 1, -0.8, -0.2, BLUE], [1.4, 3.2, -0.8, -0.2, BLUE], [1, 1.4, -0.8, 0.8, YELLOW], [0, 1, -0.2, 0.2, YELLOW], [1.4, 3.2, -0.2, 0.2, YELLOW]])
        g.box(M4.mul(F, M4.T(0.08 + (x0 + x1) / 2, (y0 + y1) / 2, 0)), x1 - x0, y1 - y0, 0.03, c);
      return ENG.mesh(g);
    }
    // Cut a simple polygon into triangles
    function ears(P) {
      const Q = P.slice(), out = [];
      const area = Q.reduce((s, q, i) => { const n = Q[(i + 1) % Q.length]; return s + q[0] * n[1] - n[0] * q[1]; }, 0);
      if (area < 0) Q.reverse();
      const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      for (let guard = 0; Q.length > 3 && guard < 100; guard++) {
        for (let i = 0; i < Q.length; i++) {
          const a = Q[(i + Q.length - 1) % Q.length], b = Q[i], c = Q[(i + 1) % Q.length];
          if (cross(a, b, c) <= 0 || Q.some(q => q !== a && q !== b && q !== c && cross(a, b, q) >= 0 && cross(b, c, q) >= 0 && cross(c, a, q) >= 0)) continue;
          out.push([a, b, c]); Q.splice(i, 1); break;
        }
      }
      out.push(Q);
      return out;
    }
    const mesh = build();

    // ---------- the villagers who swim at the public beach ----------
    const SKIN_C = [0.90, 0.72, 0.60], WALK = 1.25, SWIM = 0.85, NEAR = 170;
    const LOOKS = [
      { s: 1.0, look: { shirt: SKIN_C, trousers: [0.16, 0.34, 0.62], shorts: true, skin: SKIN_C, shoes: SKIN_C, hair: [0.42, 0.30, 0.20], hairStyle: 'short' } },
      { s: 0.95, look: { female: true, shirt: [0.72, 0.16, 0.30], sleeves: 'short', trousers: [0.72, 0.16, 0.30], shorts: true, skin: SKIN_C, shoes: SKIN_C, hair: [0.78, 0.62, 0.36], hairStyle: 'pony' } },
      { s: 0.98, look: { shirt: SKIN_C, trousers: [0.80, 0.50, 0.14], shorts: true, skin: SKIN_C, shoes: SKIN_C, hair: [0.72, 0.71, 0.69], hairStyle: 'short' } },
    ];
    const swimmers = LOOKS.map((l, i) => ({ ...l, i, hm: null }));
    let elkNow = null, greeted = false;
    function reset() {
      greeted = false;
      swimmers.forEach((p, i) => {
        const at = B.bathers.beach[i];
        Object.assign(p, { x: at[0], z: at[1], h: -1.2, here: true, mode: 'stand', wait: 4 + i * 9, path: [], dips: 1 + i });
      });
    }
    reset();
    const walkTo = (p, pts, then) => { p.path = pts.map(q => [q[0], q[1]]); p.mode = 'move'; p.then = then; };
    function next(p) {
      const spot = B.bathers.beach[p.i], road = B.bathers.arrive;
      if (!p.here) { Object.assign(p, { here: true, x: road[0], z: road[1], dips: 1 + Math.floor(Math.random() * 3) }); walkTo(p, [...ROAD, spot], 'rest'); }
      else if (p.dips-- > 0) walkTo(p, [...B.bathers.swim, spot], 'rest');
      else walkTo(p, [...ROAD].reverse().concat([road]), 'leave');
    }
    const ROAD = B.bathers.road || [B.bathers.arrive];
    function updateSwimmer(p, dt, elk) {
      if (p.mode !== 'move') {
        p.wait -= dt;
        // they come and go at the end of the small road, never right in front of the elk
        if (p.wait <= 0 && (p.here || Math.hypot(elk.x - B.bathers.arrive[0], elk.z - B.bathers.arrive[1]) > 25)) next(p);
        return;
      }
      const q = p.path[0], dx = q[0] - p.x, dz = q[1] - p.z, d = Math.hypot(dx, dz);
      const step = (hAt(p.x, p.z) < -0.4 ? SWIM : WALK) * dt;
      const want = Math.atan2(dx, dz);
      p.h += Math.atan2(Math.sin(want - p.h), Math.cos(want - p.h)) * Math.min(1, dt * 5);
      if (d > step) { p.x += dx / d * step; p.z += dz / d * step; return; }
      p.x = q[0]; p.z = q[1]; p.path.shift();
      if (p.path.length) return;
      p.mode = 'stand';
      if (p.then === 'leave') { p.here = false; p.wait = 60 + Math.random() * 120; }
      else p.wait = 10 + Math.random() * 25;
    }
    function update(dt, elk, playing) {
      elkNow = elk;
      for (const p of swimmers) updateSwimmer(p, dt, elk);
      if (playing && !greeted && Math.hypot(elk.x - B.bathers.beach[0][0], elk.z - B.bathers.beach[0][1]) < 9) {
        greeted = true;
        o.say('Badplatsen i Hjärtstorpsviken. Hit kommer byborna för att bada.', 3600);
      }
    }
    const swims = p => p.mode === 'move' && hAt(p.x, p.z) < -0.95;
    function drawSwimmer(p, eye, shadow) {
      const dist = Math.hypot(eye[0] - p.x, eye[2] - p.z);
      if (!p.here || dist > (shadow ? 60 : NEAR)) return;
      p.hm ??= HUMAN.make(p.look);
      const now = performance.now() / 1000, swim = swims(p);
      if (!shadow) {
        const dt = Math.min(0.1, now - (p.lastAnim || now)); p.lastAnim = now;
        const st = swim ? { clip: 'swim', speed: 0.9 } : p.mode === 'move' ? { clip: p.look.female ? 'walkF' : 'walk', speed: 1.1 }
          : { clip: 'idle', fn: HUMAN.life(p.hm, { x: p.x, z: p.z, h: p.h, ex: elkNow?.x, ez: elkNow?.z, now, seed: p.i * 17 + 3 }).fn };
        HUMAN.update(p.hm, { dt, ...st });
      }
      const y = swim ? -1.02 * p.s : o.footAt(p.x, p.z) + (hAt(p.x, p.z) > 0 ? 0.07 : 0);
      HUMAN.draw(p.hm, M4.ch(M4.T(p.x, y, p.z), M4.RY(p.h), M4.S(p.s, p.s, p.s)), dist, shadow);
    }
    function draw(eye, shadow) {
      if (Math.hypot(eye[0] + 70, eye[2] - 10) > 900) return;
      ENG.draw(mesh, M4.id(), 0);
      for (const p of swimmers) drawSwimmer(p, eye, shadow);
    }

    return { topAt, deckAt, reefAt, pushOut, update, draw, reset, swimmers, swims, reef,
      // where the rowing boat can't go
      blocked: (x, z) => reefAt(x, z) || boatAt(x, z) || topAt(x, z) !== null };
  }
  return { create };
})();
