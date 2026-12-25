// What the small boats on the island (boat.js, ryds.js) have in common on the water: what stops the hull, how it
// moves, how the elk gets in and out, and how it drifts back to its mooring.
const HULL = (() => {
  // b: the boat's state { x, z, h, v, w, armed, roll }. bow, beam: how far forward and to the side the hull reaches.
  // edge: points round the hull [to the side, towards the bow]. blocked(x, z): where no boat can go.
  function create(b, { bow, beam, edge, blocked, bump }) {
    // A point in the boat's own frame: u to the side, v towards the bow
    const inBoat = (x, z) => {
      const dx = x - b.x, dz = z - b.z, c = Math.cos(b.h), s = Math.sin(b.h);
      return [dx * c - dz * s, dx * s + dz * c];
    };
    // Which way the parts of the hull lie that would be in something she can't go through, if she lay at (x, z) heading h
    const touching = (x, z, h) => {
      const c = Math.cos(h), s = Math.sin(h);
      return edge.map(([u, v]) => [u * c + v * s, v * c - u * s]).filter(([dx, dz]) => blocked(x + dx, z + dz));
    };
    // Does the hull lie at (x, z)?
    const covers = (x, z, pad = 0) => {
      const [u, v] = inBoat(x, z);
      return Math.abs(u) < beam + pad && Math.abs(v) < bow + pad;
    };
    // She keeps an elk in the water outside her
    function pushOut(x, z, y) {
      const out = [x, z];
      if (y < 0.6) SOLID.pushYawBox(b.x, b.z, beam + 0.48, bow + 0.5, b.h, x, z, out);
      return out;
    }
    // Is the elk close enough to climb in? Having climbed out it must first go a couple of strokes away.
    function inReach(elk, r) {
      const d = Math.hypot(elk.x - b.x, elk.z - b.z);
      if (d > 3.5) b.armed = true;
      const [u, v] = inBoat(elk.x, elk.z), atEnd = Math.abs(u) < beam + 0.48 && Math.abs(v) < bow + 0.9;
      return b.armed && (d <= r || atEnd) && elk.y <= 2.2;
    }
    // Hop out over the side that's nearer to land, if any
    function hopOut(elk) {
      const sx = Math.cos(b.h), sz = -Math.sin(b.h);
      const rightLand = blocked(b.x + sx * 6, b.z + sz * 6), leftLand = blocked(b.x - sx * 6, b.z - sz * 6);
      const s = rightLand || !leftLand ? 1 : -1;
      elk.x = b.x + sx * 2.0 * s; elk.z = b.z + sz * 2.0 * s;
      elk.y = 0.7; elk.vy = 3.5;
    }
    // One step ahead at speed b.v, turning dh. stop(): something else that would stop her where she is now.
    function step(dt, dh, stop) {
      const ox = b.x, oz = b.z, oh = b.h;
      const nx = ox + Math.sin(oh + dh) * b.v * dt, nz = oz + Math.cos(oh + dh) * b.v * dt;
      const now = touching(ox, oz, oh), next = touching(nx, nz, oh);
      // if she already touches something, she can still go away from it
      const away = now.length && next.length <= now.length && now.every(([dx, dz]) => dx * (nx - ox) + dz * (nz - oz) <= 0);
      if (!next.length || away) { b.x = nx; b.z = nz; }
      const stopped = !!stop?.();
      if (stopped) { b.x = ox; b.z = oz; }
      if ((next.length && !away) || stopped) {
        if (Math.abs(b.v) > 1.2 && bump) bump();
        b.v = -b.v * 0.15;
      }
      const turned = touching(b.x, b.z, oh + dh).length;
      if (!turned || turned < touching(b.x, b.z, oh).length) b.h = oh + dh;
      else b.w = 0;
    }
    // Nobody aboard: she glides to a stop
    function glide(dt) {
      b.v *= Math.exp(-0.8 * dt);
      if (Math.abs(b.v) <= 0.01) return;
      const nx = b.x + Math.sin(b.h) * b.v * dt, nz = b.z + Math.cos(b.h) * b.v * dt;
      if (!blocked(nx, nz)) { b.x = nx; b.z = nz; } else b.v = 0;
    }
    // Drift gently back into the mooring; true when she is there
    function driftTo(home, dt) {
      const f = Math.min(1, dt * 0.8), dh = home.h - b.h;
      b.x += (home.x - b.x) * f; b.z += (home.z - b.z) * f;
      b.h += Math.atan2(Math.sin(dh), Math.cos(dh)) * f;
      return Math.hypot(home.x - b.x, home.z - b.z) < 0.05;
    }
    return { inBoat, touching, covers, pushOut, inReach, hopOut, step, glide, driftTo };
  }
  return { create };
})();
