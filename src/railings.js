// Low things the elk can't walk through but can jump over: bridge guardrails, the terrace and porch railings,
// garden tables, petrol pumps. Buildings have their own full-height colliders (SOLID in src/engine.js).
function createRailings() {
  const EPS = 0.05;

  // Everything is filed under the 16 m squares it touches: there are railings on the porches of all the houses
  const CELL = 16, cells = new Map(), NONE = { rails: [], boxes: [] };
  function file(kind, item, x0, z0, x1, z1) {
    const n = v => Math.floor(v / CELL), M = 4;
    for (let i = n(Math.min(x0, x1) - M); i <= n(Math.max(x0, x1) + M); i++) for (let j = n(Math.min(z0, z1) - M); j <= n(Math.max(z0, z1) + M); j++) {
      const key = i + ',' + j;
      if (!cells.has(key)) cells.set(key, { rails: [], boxes: [] });
      cells.get(key)[kind].push(item);
    }
  }
  const near = (x, z) => cells.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)) || NONE;

  // A rail from (ax, az) to (bx, bz) standing on a floor at height base. pad is how close the elk's middle gets.
  // It also stops an elk up to below metres under the floor: on a bridge, where the elk doesn't fit underneath.
  function rail(ax, az, bx, bz, base, height, pad = 0.55, below = 1.2) {
    const L = Math.hypot(bx - ax, bz - az);
    if (L > 0.01) file('rails', { ax, az, dx: (bx - ax) / L, dz: (bz - az) / L, L, base, top: base + height, pad, below }, ax, az, bx, bz);
  }
  // A box with half-sizes hw and hd; u runs along (c, s), v along (-s, c), as for buildings
  function box(x, z, hw, hd, c, s, base, height) {
    const R = Math.max(0, Math.hypot(hw, hd) - 2);
    file('boxes', { x, z, hw, hd, c, s, base, top: base + height, below: 1.2 }, x - R, z - R, x + R, z + R);
  }
  // A deck over water: an elk that swims or wades deeper than it can step up can't go in under it
  function deck(d) {
    const top = Math.min(d.yStart, d.yEnd) - (d.step ?? 1.15), k = d.len / 2;
    box(d.startX + d.dirX * k, d.startZ + d.dirZ * k, k, d.halfW, d.dirX, d.dirZ, -2, top + 2);
  }
  // Only what is level with the elk is in the way: not a rail it has jumped above, nor a bridge it fits under
  const level = (r, y) => y < r.top - EPS && y > r.base - r.below;

  // How far in front of its middle the elk reaches: the front legs meet a railing or a table, the head only what is taller
  const LEGS = 1.15, HEAD = 1.9, GAP = 0.08;
  const reachTo = (r, y) => r.top - y > 1.3 ? HEAD : LEGS;

  // Moving from (px, pz) to (x, z) in dt seconds with the hooves at height y, facing h: returns where the elk ends up.
  // The front comes first and the middle last, so that the front is never moved out by pushing the middle through another rail.
  // moving: boxes that are not in one place, such as the ferry's.
  function pushOut(x, z, px, pz, y, h, dt, moving = []) {
    const { rails, boxes } = near(x, z), fx = Math.sin(h), fz = Math.cos(h);
    // The front is held back as far as the elk just walked. If it swings in from the side, the elk glides out instead of leaping.
    const mx = x - px, mz = z - pz, glide = 5 * dt;
    const moveFront = (d, nx, nz) => { d = Math.min(d, glide + Math.max(0, -(mx * nx + mz * nz))); x += d * nx; z += d * nz; };
    // Which side of a rail the elk came from: it is kept there, even if a slow frame would have carried it across
    const sideOf = (r, x, z) => (x - r.ax) * r.dz - (z - r.az) * r.dx;
    const along = (r, x, z) => (x - r.ax) * r.dx + (z - r.az) * r.dz;
    const inWay = rails.filter(r => level(r, y) && Math.abs(sideOf(r, x, z)) <= 3), around = boxes.concat(moving).filter(b => level(b, y));
    for (const r of inWay) {
      const from = sideOf(r, px, pz) >= 0 ? 1 : -1, out = sideOf(r, x, z) * from;   // metres out from the rail on that side
      const R = reachTo(r, y), front = out + from * R * (fx * r.dz - fz * r.dx);
      if (out <= GAP || front >= GAP) continue;
      const cross = along(r, x, z) + (out - GAP) / (out - front) * R * (fx * r.dx + fz * r.dz);
      if (cross >= 0 && cross <= r.L) moveFront(GAP - front, from * r.dz, -from * r.dx);
    }
    for (const b of around) {
      const dx = x - b.x, dz = z - b.z, R = reachTo(b, y);
      // the middle and the front of the elk in the box's own frame, and where the line between them goes in
      const at = [dx * b.c + dz * b.s, dz * b.c - dx * b.s], to = [at[0] + R * (fx * b.c + fz * b.s), at[1] + R * (fz * b.c - fx * b.s)];
      const half = [b.hw + GAP, b.hd + GAP];
      for (const k of [0, 1]) {
        const o = 1 - k, sg = at[k] >= 0 ? 1 : -1, out = at[k] * sg, front = to[k] * sg;
        if (out <= half[k] || front >= half[k]) continue;
        if (Math.abs(at[o] + (to[o] - at[o]) * (out - half[k]) / (out - front)) > half[o]) continue;
        moveFront(half[k] - front, sg * (k ? -b.s : b.c), sg * (k ? b.c : b.s));
        break;
      }
    }
    for (const r of inWay) {
      const from = sideOf(r, px, pz) >= 0 ? 1 : -1, t = along(r, x, z), d = r.pad - sideOf(r, x, z) * from;
      if (t >= 0 && t <= r.L && d > 0) { x += d * from * r.dz; z -= d * from * r.dx; }
    }
    return SOLID.pushOut(around, x, z, 0.4);
  }
  return { rail, box, deck, pushOut };
}
