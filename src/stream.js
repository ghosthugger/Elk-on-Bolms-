// Streaming world for the whole of Bolmsö (1:1, ~18 km): terrain, forest and ground cover are built in
// tiles around the elk and freed behind it; buildings and roads are grouped in 512 m tiles and culled by distance.
// Used only when WORLD.stream is set (the real whole-island map).
const STREAM = (() => {
  'use strict';

  function create(ENG, Wd, hAt, models, MODELS, opts = {}) {
    const C = (Wd.stream && Wd.stream.chunk) || 128;      // terrain / forest tile size (m)
    const SUB = (Wd.stream && Wd.stream.sub) || 4;        // terrain vertex spacing inside a tile (m)
    const TERRAIN_R = opts.terrainR || 420;
    const TREE_R = opts.treeR || 330;
    const FOL_R = opts.folR || 120;
    const ox = Wd.ox, oz = Wd.oz, WM = Wd.W, HM = Wd.H;

    // ---------- biome map on the CPU (forest / meadow / roads / lawn) for placing trees and ground cover ----------
    let bio = null, bw = 0, bh = 0;
    function decodeBiome(img) {
      const c = document.createElement('canvas');
      c.width = bw = img.naturalWidth || img.width;
      c.height = bh = img.naturalHeight || img.height;
      const cx = c.getContext('2d', { willReadFrequently: true });
      cx.drawImage(img, 0, 0);
      bio = cx.getImageData(0, 0, bw, bh).data;
    }
    function biomeAt(x, z) {
      if (!bio) return null;
      const u = Math.max(0, Math.min(bw - 1, Math.floor(((x - ox) / WM) * bw)));
      const v = Math.max(0, Math.min(bh - 1, Math.floor(((z - oz) / HM) * bh)));
      const k = (v * bw + u) * 4;
      return [bio[k] / 255, bio[k + 1] / 255, bio[k + 2] / 255, Math.max(0, bio[k + 3] / 255 - 0.5) * 2]; // alpha 0.5..1 = lawn 0..1
    }

    // ---------- deterministic per-tile random numbers ----------
    function rng(seed) {
      let s = seed >>> 0 || 1;
      return () => {
        s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0;
        return s / 4294967296;
      };
    }
    const tileSeed = (i, j, salt) => (Math.imul(i + 7919, 73856093) ^ Math.imul(j + 104729, 19349663) ^ salt) >>> 0;

    // ---------- buildings and roads in 512 m groups ----------
    const G = 512;
    const colliders = [];
    const staticTiles = [], roadPieces = [];
    {
      const groups = new Map();
      const add = (key, kind, item) => {
        if (!groups.has(key)) groups.set(key, { bld: [], roads: [] });
        groups.get(key)[kind].push(item);
      };
      for (const b of (Wd.bld || [])) add(Math.floor(b.p[0] / G) + ',' + Math.floor(b.p[1] / G), 'bld', b);
      for (const r of (Wd.roads || [])) {
        // long roads are split into pieces so each piece lands in one group
        let piece = [r.p[0]], len = 0;
        for (let k = 1; k < r.p.length; k++) {
          piece.push(r.p[k]);
          len += Math.hypot(r.p[k][0] - r.p[k - 1][0], r.p[k][1] - r.p[k - 1][1]);
          if (len > 380 || k === r.p.length - 1) {
            const mid = piece[Math.floor(piece.length / 2)];
            add(Math.floor(mid[0] / G) + ',' + Math.floor(mid[1] / G), 'roads', Object.assign({}, r, { p: piece }));
            piece = [r.p[k]]; len = 0;
          }
        }
      }
      for (const g of groups.values()) {
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        const grow = (x, z) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); };
        g.bld.forEach(b => grow(b.p[0], b.p[1]));
        g.roads.forEach(r => r.p.forEach(p => grow(p[0], p[1])));
        const sub = Object.assign({}, Wd, { bld: g.bld, roads: g.roads });
        let bMesh = null, rMesh = null;
        if (g.bld.length) {
          const res = MODELS.buildBuildings(sub, hAt);
          bMesh = ENG.mesh(res.geo);
          colliders.push(...res.colliders);
        }
        if (g.roads.length) {
          roadPieces.push(...g.roads);
          rMesh = ENG.mesh(MODELS.buildRoadsGeo(sub, hAt));
        }
        staticTiles.push({ x0: x0 - 30, z0: z0 - 30, x1: x1 + 30, z1: z1 + 30, bMesh, rMesh });
      }
    }
    const tileDist = (t, x, z) => Math.hypot(Math.max(t.x0 - x, 0, x - t.x1), Math.max(t.z0 - z, 0, z - t.z1));

    // keeping trees out of houses
    const inBuilding = (x, z, pad) => SOLID.inside(colliders, x, z, pad);

    // exact road / track lookup so no tree or bush ever stands on a road (the 6 m biome map is too coarse for that)
    const RC = 32, RH = new Map();
    for (const r of (Wd.roads || []).concat(Wd.trails || [])) {
      const half = (r.w || 4) / 2;
      for (let k = 0; k < r.p.length - 1; k++) {
        const [x1, z1] = r.p[k], [x2, z2] = r.p[k + 1];
        const seg = [x1, z1, x2, z2, half];
        const a0 = Math.floor((Math.min(x1, x2) - half - 4) / RC), a1 = Math.floor((Math.max(x1, x2) + half + 4) / RC);
        const c0 = Math.floor((Math.min(z1, z2) - half - 4) / RC), c1 = Math.floor((Math.max(z1, z2) + half + 4) / RC);
        for (let a = a0; a <= a1; a++) for (let c = c0; c <= c1; c++) {
          const k2 = a + ',' + c;
          if (!RH.has(k2)) RH.set(k2, []);
          RH.get(k2).push(seg);
        }
      }
    }
    function onRoad(x, z, pad) {
      const L = RH.get(Math.floor(x / RC) + ',' + Math.floor(z / RC));
      if (!L) return false;
      for (const [x1, z1, x2, z2, half] of L) {
        const vx = x2 - x1, vz = z2 - z1, l2 = vx * vx + vz * vz || 1;
        const t = Math.max(0, Math.min(1, ((x - x1) * vx + (z - z1) * vz) / l2));
        if (Math.hypot(x - (x1 + t * vx), z - (z1 + t * vz)) < half + pad) return true;
      }
      return false;
    }

    // ---------- shared model buffers for instancing ----------
    const treeMs = [ENG.mesh(models.trees.birch), ENG.mesh(models.trees.spruce), ENG.mesh(models.trees.pine), ENG.mesh(models.trees.broadleaf || models.trees.birch)]; // species 0..3
    const F = models.foliage;
    const folMs = {
      grass: ENG.mesh(F.grass), flower: ENG.mesh(F.flower), fern: ENG.mesh(F.fern),
      bush: ENG.mesh(F.bush), rock: ENG.mesh(F.rock), reed: ENG.mesh(F.reed)
    };
    const FLOWER_COLS = [[1.05, 0.95, 0.45], [1.05, 1.05, 1.02], [0.85, 0.65, 1.08], [1.05, 0.72, 0.82]];

    // ---------- tiles ----------
    const tiles = new Map(); // key -> { i, j, cx, cz, terrain, trees: [inst x3], treeList, fol: {...} }
    const TH = new Map();    // 6 m cells -> trees, for trunk collision and the camera (same layout the game already uses)
    const thKey = (x, z) => Math.floor(x / 6) + ',' + Math.floor(z / 6);
    const key = (i, j) => i + ',' + j;

    // The rendered grid splits each square along (0,0) to (1,1), unlike the bilinear height map.
    function terrainAt(x, z) {
      const x0 = Math.floor(x / SUB) * SUB, z0 = Math.floor(z / SUB) * SUB;
      const u = (x - x0) / SUB, v = (z - z0) / SUB;
      const side = u > v ? hAt(x0 + SUB, z0) : hAt(x0, z0 + SUB);
      return hAt(x0, z0) * (1 - Math.max(u, v)) + side * Math.abs(u - v) +
        hAt(x0 + SUB, z0 + SUB) * Math.min(u, v);
    }

    function buildTerrain(t) {
      const g = new Geo();
      const n = C / SUB;
      const x0 = t.i * C, z0 = t.j * C;
      const H = [];
      for (let j = -1; j <= n + 1; j++) {
        const row = [];
        for (let i = -1; i <= n + 1; i++) row.push(hAt(x0 + i * SUB, z0 + j * SUB));
        H.push(row);
      }
      const h = (i, j) => H[j + 1][i + 1];
      const nrm = (i, j) => {
        const dx = h(i + 1, j) - h(i - 1, j), dz = h(i, j + 1) - h(i, j - 1);
        const l = Math.hypot(dx, 2 * SUB, dz) || 1;
        return [-dx / l, (2 * SUB) / l, -dz / l];
      };
      const P = (i, j) => [x0 + i * SUB, h(i, j), z0 + j * SUB];
      const UV = (i, j) => [((x0 + i * SUB) - ox) / WM, ((z0 + j * SUB) - oz) / HM];
      const W1 = [1, 1, 1];
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          g.tri(P(i, j), P(i, j + 1), P(i + 1, j + 1), W1, [nrm(i, j), nrm(i, j + 1), nrm(i + 1, j + 1)], [UV(i, j), UV(i, j + 1), UV(i + 1, j + 1)]);
          g.tri(P(i, j), P(i + 1, j + 1), P(i + 1, j), W1, [nrm(i, j), nrm(i + 1, j + 1), nrm(i + 1, j)], [UV(i, j), UV(i + 1, j + 1), UV(i + 1, j)]);
        }
      }
      // skirts hide hairline cracks between tiles
      const skirt = (a, b, na, nb, ua, ub) => {
        const a2 = [a[0], a[1] - 2.5, a[2]], b2 = [b[0], b[1] - 2.5, b[2]];
        g.tri(a, a2, b2, W1, [na, na, nb], [ua, ua, ub]);
        g.tri(a, b2, b, W1, [na, nb, nb], [ua, ub, ub]);
        g.tri(b, b2, a2, W1, [nb, nb, na], [ub, ub, ua]);
        g.tri(b, a2, a, W1, [nb, na, na], [ub, ua, ua]);
      };
      for (let k = 0; k < n; k++) {
        skirt(P(k, 0), P(k + 1, 0), nrm(k, 0), nrm(k + 1, 0), UV(k, 0), UV(k + 1, 0));
        skirt(P(k, n), P(k + 1, n), nrm(k, n), nrm(k + 1, n), UV(k, n), UV(k + 1, n));
        skirt(P(0, k), P(0, k + 1), nrm(0, k), nrm(0, k + 1), UV(0, k), UV(0, k + 1));
        skirt(P(n, k), P(n, k + 1), nrm(n, k), nrm(n, k + 1), UV(n, k), UV(n, k + 1));
      }
      t.terrain = ENG.mesh(g);
    }

    // Where the trees of a tile stand: instances by species, and the same trees as [x, z, species, size]
    function placeTrees(t) {
      const r = rng(tileSeed(t.i, t.j, 0x51ed));
      const per = [[], [], [], []];
      const list = [];
      // individually placed trees (big solitary trees seen on Street View)
      for (const e of (Wd.extraTrees || [])) {
        if (e[0] < t.i * C || e[0] >= (t.i + 1) * C || e[1] < t.j * C || e[1] >= (t.j + 1) * C) continue;
        const y = hAt(e[0], e[1]);
        per[e[2]].push([e[0], y - 0.12, e[1], e[3], 1, 1, 1, r() * Math.PI * 2]);
        list.push([e[0], e[1], e[2], e[3]]);
      }
      const step = 7.6;
      for (let z = t.j * C + step / 2; z < (t.j + 1) * C; z += step) {
        for (let x = t.i * C + step / 2; x < (t.i + 1) * C; x += step) {
          const px = x + (r() - 0.5) * step * 0.85, pz = z + (r() - 0.5) * step * 0.85;
          const b = biomeAt(px, pz);
          const roll = r(), roll2 = r(), sc = 0.78 + r() * 0.54;
          if (!b) continue;
          const y = hAt(px, pz);
          if (y < 0.45 || b[2] > 0.25) continue;
          let sp = -1, s = sc;
          if (b[1] > 0.5) {                                  // forest
            if (roll > b[1] * 0.93) continue;
            const decid = b[0] > 0.15;                       // deciduous forest is encoded with a little meadow
            // broad-leaved forest: mostly birch and other deciduous trees, the odd spruce
            sp = decid ? (roll2 < 0.55 ? 0 : (roll2 < 0.9 ? 3 : 1)) : (roll2 < 0.58 ? 1 : (roll2 < 0.86 ? 2 : 0));
          } else if (b[1] > 0.25 && roll < 0.2) {           // wetland edge: sparse birch / pine
            sp = roll2 < 0.6 ? 0 : 2; s *= 0.7;
          } else if (b[3] > 0.5 && roll < 0.05) {           // garden trees
            sp = 0; s *= 0.8;
          } else continue;
          if (inBuilding(px, pz, 3.5) || onRoad(px, pz, 2.6)) continue;
          const v = 0.86 + r() * 0.28, gv = 0.92 + r() * 0.18;
          per[sp].push([px, y - 0.12, pz, s, v, v * gv, v, r() * Math.PI * 2]);
          list.push([px, pz, sp, s]);
        }
      }
      return { per, list };
    }

    function buildTrees(t) {
      const { per, list } = placeTrees(t);
      t.trees = per.map((arr, k) => arr.length ? ENG.instancedFrom(treeMs[k], arr) : null);
      t.treeList = list;
      for (const tr of list) {
        const k = thKey(tr[0], tr[1]);
        if (!TH.has(k)) TH.set(k, []);
        TH.get(k).push(tr);
      }
    }

    function buildFoliage(t) {
      const r = rng(tileSeed(t.i, t.j, 0xf011));
      const sets = { grass: [], flower: [], fern: [], bush: [], rock: [], reed: [] };
      const tries = 170;
      for (let k = 0; k < tries; k++) {
        const x = t.i * C + r() * C, z = t.j * C + r() * C;
        const b = biomeAt(x, z);
        const roll = r(), s = 0.7 + r() * 0.55;
        if (!b) continue;
        const y = hAt(x, z);
        if (y < -0.15 && y > -0.9) { if (roll < 0.5) sets.reed.push([x, y - 0.04, z, s, 0.95, 1, 0.9, r() * 6.28]); continue; }
        if (y < 0.3 || b[2] > 0.3 || inBuilding(x, z, 0.6) || onRoad(x, z, 0.8)) continue;
        if (b[1] > 0.5) {
          if (roll < 0.42) sets.fern.push([x, y - 0.04, z, s, 0.92, 1, 0.9, r() * 6.28]);
          else if (roll < 0.52) sets.bush.push([x, y - 0.04, z, s, 0.95, 1, 0.92, r() * 6.28]);
          else if (roll < 0.56) { const v = 0.85 + r() * 0.3; sets.rock.push([x, y - 0.04, z, 0.7 + r() * 1.3, v, v, v, r() * 6.28]); }
        } else if (b[0] > 0.4 || b[3] > 0.4) {
          if (roll < 0.62) sets.grass.push([x, y - 0.04, z, s, 0.92, 1, 0.9, r() * 6.28]);
          else if (roll < 0.8 && b[3] < 0.5) { const c = FLOWER_COLS[Math.floor(r() * 4)]; sets.flower.push([x, y - 0.04, z, s, c[0], c[1], c[2], r() * 6.28]); }
          else if (roll < 0.86) sets.bush.push([x, y - 0.04, z, s * 0.9, 0.95, 1, 0.92, r() * 6.28]);
        }
      }
      t.fol = {};
      for (const k in sets) t.fol[k] = sets[k].length ? ENG.instancedFrom(folMs[k], sets[k]) : null;
    }

    function freeTrees(t) {
      if (t.trees) t.trees.forEach(o => o && ENG.freeInstanced(o));
      if (t.treeList) for (const tr of t.treeList) {
        const k = thKey(tr[0], tr[1]);
        const L = TH.get(k);
        if (L) { const i = L.indexOf(tr); if (i >= 0) L.splice(i, 1); if (!L.length) TH.delete(k); }
      }
      t.trees = null; t.treeList = null;
    }
    function freeFol(t) { if (t.fol) Object.values(t.fol).forEach(o => o && ENG.freeInstanced(o)); t.fol = null; }

    // ---------- per-frame streaming ----------
    let warm = 120; // build generously during the first frames
    let missing = 0;   // tiles within sight still waiting to be built
    function update(cx, cz) {
      const R = TERRAIN_R + C;
      const ci = Math.floor(cx / C), cj = Math.floor(cz / C);
      const rr = Math.ceil(R / C);
      const want = [];
      for (let j = cj - rr; j <= cj + rr; j++) {
        for (let i = ci - rr; i <= ci + rr; i++) {
          const tx = (i + 0.5) * C, tz = (j + 0.5) * C;
          if (tx < ox - C || tz < oz - C || tx > ox + WM + C || tz > oz + HM + C) continue;
          const d = Math.hypot(tx - cx, tz - cz);
          if (d < R) want.push([d, i, j]);
        }
      }
      want.sort((a, b) => a[0] - b[0]);
      // build everything close by at once (start, teleports), then a few tiles per frame
      let urgent = 0;
      for (const w of want) { if (w[0] > 200) break; const tt = tiles.get(key(w[1], w[2])); if (!tt || !tt.terrain || (bio && !tt.trees)) urgent++; }
      let budget = warm > 0 ? 40 : Math.max(3, urgent), tBudget = warm > 0 ? 30 : Math.max(2, urgent), fBudget = warm > 0 ? 30 : 2;
      if (warm > 0) warm--;
      for (const [d, i, j] of want) {
        const k = key(i, j);
        let t = tiles.get(k);
        if (!t) { t = { i, j, cx: (i + 0.5) * C, cz: (j + 0.5) * C }; tiles.set(k, t); }
        if (!t.terrain && budget > 0) { buildTerrain(t); budget--; }
        if (bio && !t.trees && d < TREE_R + C && tBudget > 0) { buildTrees(t); tBudget--; }
        if (bio && !t.fol && d < FOL_R + C && fBudget > 0) { buildFoliage(t); fBudget--; }
      }
      missing = want.reduce((n, [d, i, j]) => { const t = tiles.get(key(i, j)); return n + (d < 380 && (!t.terrain || (bio && d < TREE_R && !t.trees)) ? 1 : 0); }, 0);
      for (const [k, t] of tiles) {
        const d = Math.hypot(t.cx - cx, t.cz - cz);
        if (t.fol && d > FOL_R + C * 2) freeFol(t);
        if (t.trees && d > TREE_R + C * 2) freeTrees(t);
        if (d > TERRAIN_R + C * 3) {
          if (t.terrain) ENG.freeMesh(t.terrain);
          freeTrees(t); freeFol(t);
          tiles.delete(k);
        }
      }
    }

    // ---------- drawing ----------
    function drawTerrain(eye, shadow, center) {
      const px = shadow ? center[0] : eye[0], pz = shadow ? center[2] : eye[2];
      const R = shadow ? 110 : TERRAIN_R + C * 0.7;
      for (const t of tiles.values()) {
        if (!t.terrain) continue;
        if (Math.hypot(t.cx - px, t.cz - pz) > R) continue;
        ENG.draw(t.terrain, M4.id(), 1);
      }
    }
    function drawTrees(eye, fwdX, fwdZ, sway, fade) {
      for (const t of tiles.values()) {
        if (!t.trees) continue;
        if (Math.hypot(t.cx - eye[0], t.cz - eye[2]) > TREE_R + C) continue;
        for (const o of t.trees) if (o) ENG.drawInstanced(o, eye, fwdX, fwdZ, TREE_R, sway, fade);
      }
    }
    const FOL_DIST = { grass: [78, 0.55], flower: [72, 0.45], fern: [82, 0.28], bush: [92, 0.16], rock: [120, 0], reed: [100, 0.55] };
    // skip: kinds that something else draws (src/ultra-nature.js)
    function drawFoliage(eye, fwdX, fwdZ, skip = '') {
      for (const t of tiles.values()) {
        if (!t.fol) continue;
        if (Math.hypot(t.cx - eye[0], t.cz - eye[2]) > FOL_R + C) continue;
        for (const k in t.fol) if (t.fol[k] && !skip.includes(k)) ENG.drawInstanced(t.fol[k], eye, fwdX, fwdZ, FOL_DIST[k][0], FOL_DIST[k][1], false);
      }
    }
    function drawStatic(eye, shadow, center, seeThrough = false) {
      const px = shadow ? center[0] : eye[0], pz = shadow ? center[2] : eye[2];
      const R = shadow ? 120 : 520;
      for (const t of staticTiles) {
        if (tileDist(t, px, pz) > R) continue;
        if (t.rMesh && !shadow) ENG.draw(t.rMesh, M4.id(), 0);
        ENG.setSeeThrough(seeThrough);
        if (t.bMesh) ENG.draw(t.bMesh, M4.id(), 0);
        ENG.setSeeThrough(false);
      }
    }

    // trees around a point, for collision and the camera
    function treesNear(x, z) {
      const out = [];
      const ci = Math.floor(x / C), cj = Math.floor(z / C);
      for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
        const t = tiles.get(key(i, j));
        if (t && t.treeList) for (const tr of t.treeList) if (Math.abs(tr[0] - x) < 8 && Math.abs(tr[1] - z) < 8) out.push(tr);
      }
      return out;
    }

    return { update, get missing() { return missing; }, drawTerrain, drawTrees, drawFoliage, drawStatic, treesNear, placeTrees, onRoad, colliders, decodeBiome, biomeAt, TH,
             terrainAt, roadTopAt: MODELS.createRoadHeight(roadPieces, hAt),
             stats: () => ({ tiles: tiles.size, withTrees: [...tiles.values()].filter(t => t.trees).length }) };
  }

  return { create };
})();
