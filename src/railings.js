// Low things the elk can't walk through but can jump over: bridge guardrails, the terrace and porch railings,
// garden tables, petrol pumps. Buildings have their own full-height colliders (SOLID in src/engine.js).
function createRailings() {
  const rails = [], boxes = [];
  const EPS = 0.05;

  // A rail from (ax, az) to (bx, bz) standing on a floor at height base. pad is how close the elk's middle gets.
  // It also stops an elk up to below metres under the floor: on a bridge, where the elk doesn't fit underneath.
  function rail(ax, az, bx, bz, base, height, pad = 0.55, below = 1.2) {
    const L = Math.hypot(bx - ax, bz - az);
    if (L > 0.01) rails.push({ ax, az, dx: (bx - ax) / L, dz: (bz - az) / L, L, base, top: base + height, pad, below });
  }
  // A box with half-sizes hw and hd; u runs along (c, s), v along (-s, c), as for buildings
  function box(x, z, hw, hd, c, s, base, height) {
    boxes.push({ x, z, hw, hd, c, s, base, top: base + height, below: 1.2 });
  }
  // Only what is level with the elk is in the way: not a rail it has jumped above, nor a bridge it fits under
  const level = (r, y) => y < r.top - EPS && y > r.base - r.below;

  // Moving from (px, pz) to (x, z) with the hooves at height y: returns where the elk ends up.
  function pushOut(x, z, px, pz, y) {
    for (const r of rails) {
      const rx = x - r.ax, rz = z - r.az, t = rx * r.dx + rz * r.dz;
      if (t < 0 || t > r.L || !level(r, y)) continue;
      const side = rx * r.dz - rz * r.dx;
      if (Math.abs(side) > 3) continue;
      // Keep to the side it came from, even if a slow frame would have carried it across
      const from = (px - r.ax) * r.dz - (pz - r.az) * r.dx >= 0 ? 1 : -1;
      if (side * from >= r.pad) continue;
      const d = r.pad * from - side;
      x += d * r.dz; z -= d * r.dx;
    }
    return SOLID.pushOut(boxes.filter(b => Math.abs(b.x - x) < 4 && Math.abs(b.z - z) < 4 && level(b, y)), x, z, 0.4);
  }
  return { rail, box, pushOut };
}
