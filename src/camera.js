function createCamera({ elk, hAt, SOLID, buildings, landmarks, trees }) {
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
      let hitSolid = SOLID.hit(buildings, px, pz, 0.45, b => py < hAt(b.x, b.z) + (b.h || 4) + 2.5) >= 0 ||
        SOLID.hit(landmarks, px, pz, 0.45, b => (b.h || 0) >= 2.5 && py < hAt(b.x, b.z) + b.h + 2.0) >= 0;
      if (hitSolid) maxD = Math.min(maxD, Math.max(3.0, d - 0.9));
      if (hitSolid) break;

      // Tree trunk spring-arm pull-in (trees STAY visible, camera gently pulls closer if directly blocked by a trunk!)
      const kx = Math.floor(px / 6), kz = Math.floor(pz / 6);
      for (let a = -1; a <= 1 && !hitSolid; a++) {
        for (let c = -1; c <= 1 && !hitSolid; c++) {
          const L = trees.get((kx + a) + ',' + (kz + c));
          if (!L) continue;
          for (let i = 0; i < L.length; i++) {
            const t = L[i];
            if (Math.hypot(px - t[0], pz - t[1]) < 0.85) {
              maxD = Math.min(maxD, Math.max(3.6, d - 0.8));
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

    const eye = [
      tgt[0] + dirX * arm,
      Math.max(tgt[1] + dirY * arm, Math.max(hAt(tgt[0] + dirX * arm, tgt[2] + dirZ * arm), 0) + 0.75),
      tgt[2] + dirZ * arm,
    ];
    if (override) return { tgt: override.tgt.slice(), eye: override.eye.slice() };
    return { tgt, eye };
  }

  return {
    get yaw() { return yaw; },
    reset, set, compute, look, follow,
    rotate(delta) { yaw += delta; },
    face(heading) { yaw = heading + Math.PI; },
    zoom(delta) { dist = Math.max(4.5, Math.min(24, dist * (1 + delta * 0.001))); },
    cycleZoom() { dist = dist > 13 ? 7 : (dist > 8.5 ? 16 : 10.5); },
  };
}
