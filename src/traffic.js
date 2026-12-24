// Shared traffic rules: everyone on Bolmsö keeps right.
// Every road user (tractors, family cars, police cars, bikes, walkers, villagers and the elk) reports where it is and
// which way it is heading each frame. Users that follow a road drive in the right-hand half of it all the time; when two
// users meet (oncoming, or a faster one closing in from behind), both move further right so they pass each other, and
// vehicles slow down while they squeeze past. Free walkers (crossing a yard, not following a road) only step right
// when they meet someone.
//
// World coordinates: x = east, z = south (−z is north). For a heading h (direction (sin h, cos h)) the right-hand
// side is (−cos h, sin h).
const TRAFFIC = (() => {
  const users = new Map();   // id -> { x, z, h, sp, kind, t }
  let now = 0;

  // Half-widths (m) and the lane each kind keeps when following a road (offset right of the centre line)
  const KIND = {
    tractor: { w: 1.25, lane: 1.45, big: true },
    urban:   { w: 1.25, lane: 1.45, big: true, around: true },   // his grey tractor, which the elk may leave anywhere
    car:     { w: 1.0,  lane: 1.3,  big: true },
    police:  { w: 1.0,  lane: 1.3,  big: true },
    bike:    { w: 0.4,  lane: 1.8 },
    ped:     { w: 0.35, lane: 2.0 },
    elk:     { w: 0.8,  lane: 0 }
  };

  function tick(dt) {
    now += dt;
    for (const [id, u] of users) if (now - u.t > 0.6) users.delete(id);
  }

  function report(id, x, z, h, sp, kind) {
    let u = users.get(id);
    if (!u) { u = {}; users.set(id, u); }
    u.x = x; u.z = z; u.h = h; u.sp = sp; u.kind = kind; u.t = now;
  }

  // How a road user should place itself right now.
  //   x, z: where it is (its centre line position for road followers), h: heading of travel, kind: see KIND
  //   onRoad: true for users following a road (they keep their lane even when alone)
  // Returns { off: metres to the right of the centre line / straight path, slow: 0..1 speed factor }
  function advise(id, x, z, h, kind, onRoad) {
    const me = KIND[kind] || KIND.ped;
    const fx = Math.sin(h), fz = Math.cos(h), rx = -fz, rz = fx;
    let off = onRoad ? me.lane : 0, slow = 1;
    let meet = 0, overtake = false, around = Infinity, queue = 1;
    for (const [oid, u] of users) {
      if (oid === id) continue;
      const o = KIND[u.kind] || KIND.ped;
      const dx = u.x - x, dz = u.z - z;
      const d2 = dx * dx + dz * dz;
      const R = me.big || o.big ? 40 : 12;
      if (d2 > R * R) continue;
      const along = dx * fx + dz * fz, lat = dx * rx + dz * rz;
      const same = Math.sin(u.h) * fx + Math.cos(u.h) * fz;   // >0: same direction
      const corridor = me.w + o.w + 2.6;
      if (Math.abs(lat) > corridor + 2) continue;
      const dist = Math.sqrt(d2);
      if (me.big && o.around && (u.sp < 0.5 || (same > 0.3 && Math.abs(lat - me.lane) > me.w + o.w + 0.6))) {
        // left standing, or driving beside the road: nothing to wait for, but steer round it if it is in the way
        if (along > -10 && dist < 32 && Math.abs(lat - me.lane) < me.w + o.w + 0.6) { around = Math.min(around, lat - me.w - o.w - 0.6); if (along > 0) queue = Math.min(queue, Math.max(0, (dist - 9) / 7)); }
      } else if (along > -7 && same < 0.3) {
        // oncoming (or crossing in front): both keep well right
        const k = 1 - Math.max(0, dist - 8) / (R - 8);
        const want = (o.big ? 1.0 : 0.6) + (me.big ? 0.15 : 0.5);
        meet = Math.max(meet, want * Math.max(0, Math.min(1, k)));
        if (me.big && o.big && dist < 30) slow = Math.min(slow, 0.55 + 0.45 * Math.max(0, (dist - 8) / 22));
        if (!me.big && o.big && dist < 14 && Math.abs(lat) < corridor) slow = Math.min(slow, 0.35);   // walkers wait on the verge
      } else if (along < 0 && same > 0.3 && o.big && !me.big && dist < 18 && u.sp > 0.5) {
        // a vehicle coming up from behind: walkers and bikes move over
        meet = Math.max(meet, 0.9 * (1 - dist / 18));
      } else if (along > 0 && same > 0.3 && dist < 22) {
        // someone ahead going the same way
        if (me.big && !o.big) overtake = true;
        else if (me.big && o.big && dist < 16 && u.sp < 0.8 * (users.get(id) || { sp: 99 }).sp) slow = Math.min(slow, Math.max(0, (dist - 9) / 7));
      }
    }
    // overtaking a walker or bike: pass nearer the middle (if nobody is coming)
    if (overtake && meet < 0.1 && onRoad) off = Math.min(off, 0.5);
    if (around < off && onRoad) {
      if (meet < 0.1) return { off: around, slow };
      slow = Math.min(slow, queue);   // somebody is coming: wait behind it
    }
    off += meet;
    return { off, slow };
  }

  // Ease an agent's current lateral offset towards the advised one (no jumps)
  function ease(cur, target, dt, rate) {
    return cur + (target - cur) * Math.min(1, dt * (rate || 1.6));
  }

  return { tick, report, advise, ease, users };
})();
window.__traffic = TRAFFIC;
