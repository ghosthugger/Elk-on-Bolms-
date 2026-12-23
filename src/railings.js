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
    file('boxes', { x, z, hw, hd, c, s, base, top: base + height, below: 1.2 }, x, z, x, z);
  }
  // Only what is level with the elk is in the way: not a rail it has jumped above, nor a bridge it fits under
  const level = (r, y) => y < r.top - EPS && y > r.base - r.below;

  // How far in front of its middle the elk reaches: the front legs meet a railing or a table, the head only what is taller
  const LEGS = 1.15, HEAD = 1.9, GAP = 0.08;
  const reachTo = (r, y) => r.top - y > 1.3 ? HEAD : LEGS;

  // Moving from (px, pz) to (x, z) with the hooves at height y, facing h: returns where the elk ends up.
  function pushOut(x, z, px, pz, y, h) {
    const { rails, boxes } = near(x, z), fx = Math.sin(h), fz = Math.cos(h);
    for (const r of rails) {
      const rx = x - r.ax, rz = z - r.az, t = rx * r.dx + rz * r.dz;
      if (!level(r, y)) continue;
      const side = rx * r.dz - rz * r.dx;
      if (Math.abs(side) > 3) continue;
      // Keep to the side it came from, even if a slow frame would have carried it across
      const from = (px - r.ax) * r.dz - (pz - r.az) * r.dx >= 0 ? 1 : -1;
      const out = side * from;   // metres out from the rail on that side
      let d = t < 0 || t > r.L ? 0 : Math.max(0, r.pad - out);
      const R = reachTo(r, y), front = out + from * R * (fx * r.dz - fz * r.dx);
      if (out > GAP && front < GAP) {
        const cross = t + (out - GAP) / (out - front) * R * (fx * r.dx + fz * r.dz);
        if (cross >= 0 && cross <= r.L) d = Math.max(d, GAP - front);
      }
      x += d * from * r.dz; z -= d * from * r.dx;
    }
    const around = boxes.filter(b => level(b, y));
    [x, z] = SOLID.pushOut(around, x, z, 0.4);
    for (const b of around) {
      const dx = x - b.x, dz = z - b.z, R = reachTo(b, y);
      // the middle and the front of the elk in the box's own frame, and where the line between them goes in
      const at = [dx * b.c + dz * b.s, dz * b.c - dx * b.s], to = [at[0] + R * (fx * b.c + fz * b.s), at[1] + R * (fz * b.c - fx * b.s)];
      const half = [b.hw + GAP, b.hd + GAP];
      for (const k of [0, 1]) {
        const o = 1 - k, sg = at[k] >= 0 ? 1 : -1, out = at[k] * sg, front = to[k] * sg;
        if (out <= half[k] || front >= half[k]) continue;
        if (Math.abs(at[o] + (to[o] - at[o]) * (out - half[k]) / (out - front)) > half[o]) continue;
        const d = (half[k] - front) * sg;
        x += d * (k ? -b.s : b.c); z += d * (k ? b.c : b.s);
        break;
      }
    }
    return [x, z];
  }
  return { rail, box, pushOut };
}
