// moving: gives boxes that are not in one place, with their top as a height (the ferry's cabin)
function createCamera({ elk, hAt, SOLID, buildings, landmarks, trees, moving = () => [] }) {
  const TRUNK_MIN = 4.5, WALL_MIN = 4.5;   // metres from the elk
  let yaw, pitch, dist, arm, lastManualLook = 0;
  reset();

  function set(view) {
    yaw = view.yaw ?? yaw;
    pitch = view.pitch ?? pitch;
    dist = view.dist ?? dist;
    arm = dist;
  }

  function reset() {
    set({ yaw: elk.h + Math.PI, pitch: 0.28, dist: 10.5 });
  }

  function look(dx, dy, sensitivity, touch, now) {
    yaw -= dx * (touch ? 0.0075 : 0.0024) * sensitivity;
    pitch = Math.max(touch ? -0.04 : -0.08, Math.min(1.18, pitch + dy * (touch ? 0.005 : 0.002) * sensitivity));
    lastManualLook = now;
  }

  function follow(dt, now) {
    if (now - lastManualLook <= 1800 || elk.sp <= 1.5) return;
    const d = elk.h + Math.PI - yaw;
    yaw += Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, dt * 1.4);
  }

  // How high a building reaches at (x, z): the roof slopes down on both sides of a ridge along the building
  function topAt(b, x, z) {
    if (b.rh == null) return hAt(b.x, b.z) + (b.h || 4) + 2.5;
    const across = Math.abs((z - b.z) * b.c - (x - b.x) * b.s);
    return b.eave + b.rh * Math.max(0, 1 - across / (b.d / 2 + 0.48)) + 0.6;
  }
  const blocked = (x, y, z, pad = 0.45) => SOLID.hit(buildings, x, z, pad, b => y < topAt(b, x, z)) >= 0 ||
    SOLID.hit(landmarks, x, z, pad, b => (b.h || 0) >= 2.5 && y < hAt(b.x, b.z) + b.h + 2.0) >= 0 ||
    moving().some(b => y < b.top && SOLID.inBox(b, x, z, pad));

  // The roof over a porch, which sticks out from the building's box (measures from src/models.js)
  const porchRoof = (x, y, z) => SOLID.hit(buildings, x, z, 1, b => {
    if (!b.porch) return false;
    const dx = x - b.x, dz = z - b.z, up = y - b.porch.floor;
    const u = dx * b.c + dz * b.s - b.porch.u, v = dz * b.c - dx * b.s - b.d / 2;
    return Math.abs(u) < 1.4 && v > 0 && v < 1.75 && up > 2.2 && up < 3;
  }) >= 0;

  // ---------- Spring-Arm Camera Collision (No Disappearing Trees!) ----------
  function compute(dt, override) {
    const tgt = [elk.x, elk.y + 2.35, elk.z];
    const dirX = Math.sin(yaw) * Math.cos(pitch);
    const dirY = Math.sin(pitch);
    const dirZ = Math.cos(yaw) * Math.cos(pitch);

    let maxD = dist;
    // Ray-march 14 samples along camera arm against buildings, tree trunks, and ground!
    const steps = 14;
    for (let s = 2; s <= steps; s++) {
      const d = (s / steps) * dist;
      const px = tgt[0] + dirX * d;
      const py = tgt[1] + dirY * d;
      const pz = tgt[2] + dirZ * d;

      // Ground clearance check
      const gh = Math.max(hAt(px, pz), 0) + 0.65;
      if (py < gh) {
        maxD = Math.min(maxD, Math.max(3.2, d - 0.8));
        break;
      }

      // Building & tall landmark OBB check
      let hitSolid = blocked(px, py, pz);
      if (hitSolid) {
        // find the wall itself between the last two samples, and stop in front of it
        let free = d - dist / steps, wall = d;
        for (let i = 0; i < 5; i++) {
          const m = (free + wall) / 2;
          if (blocked(tgt[0] + dirX * m, tgt[1] + dirY * m, tgt[2] + dirZ * m)) wall = m; else free = m;
        }
        maxD = Math.max(WALL_MIN, free - 0.3);
        break;
      }

      // Tree trunk spring-arm pull-in, but never right on top of the elk: the engine makes trees see-through there
      const kx = Math.floor(px / 6), kz = Math.floor(pz / 6);
      for (let a = -1; a <= 1 && !hitSolid; a++) {
        for (let c = -1; c <= 1 && !hitSolid; c++) {
          const L = trees.get((kx + a) + ',' + (kz + c));
          if (!L) continue;
          for (let i = 0; i < L.length; i++) {
            const t = L[i];
            if (Math.hypot(px - t[0], pz - t[1]) < 0.85) {
              maxD = Math.min(maxD, Math.max(TRUNK_MIN, d - 0.8));
              hitSolid = true;
              break;
            }
          }
        }
      }
      if (hitSolid) break;
    }

    const rate = maxD < arm ? 14.0 : 4.5;
    arm += (maxD - arm) * Math.min(1, dt * rate);

    const up = dirY * arm;
    const eye = [
      tgt[0] + dirX * arm,
      Math.max(tgt[1] + up, Math.max(hAt(tgt[0] + dirX * arm, tgt[2] + dirZ * arm), 0) + 0.75),
      tgt[2] + dirZ * arm,
    ];
    if (override) return { tgt: override.tgt.slice(), eye: override.eye.slice() };
    return { tgt, eye };
  }

  return {
    get yaw() { return yaw; },
    reset, set, compute, look, follow,
    // Is the camera at eye inside a house, or a wall or roof between it and the elk's head or back? (colliders are 0.75 m outside the walls)
    hides(eye) {
      if (blocked(...eye)) return true;
      return [2.35, 1].some(up => {
        const at = [elk.x, elk.y + up, elk.z], n = Math.ceil(Math.hypot(...eye.map((v, i) => v - at[i])) / 0.4);
        for (let i = 1; i < n; i++) {
          const p = at.map((v, k) => v + (eye[k] - v) * i / n);
          if (blocked(...p, -0.25) || (up === 1 && porchRoof(...p))) return true;
        }
        return false;
      });
    },
    rotate(delta) { yaw += delta; },
    face(heading) { yaw = heading + Math.PI; },
    zoom(delta) { dist = Math.max(4.5, Math.min(24, dist * (1 + delta * 0.001))); },
    cycleZoom() { dist = dist > 13 ? 7 : (dist > 8.5 ? 16 : 10.5); },
  };
}
