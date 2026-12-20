// Opaque and transparent passes share the same camera and simulation snapshot.
const drawPolice = (() => {
  'use strict';
  const { clamp, dist2 } = WORLD_SERVICES;
  const I = () => M4.id();
  const WHITE = [1, 1, 1];
  // Wheel local offsets for police cruisers (matches MODELS.police.carBody & wheel)
  const WHEEL_OFFSETS = [
    [-0.94, 0.36, 1.42, true],
    [0.94, 0.36, 1.42, true],
    [-0.94, 0.36, -1.42, false],
    [0.94, 0.36, -1.42, false],
  ];

  function drawHumanoid(E, bodyM, headM, limbM, u, T, bodyTint, isPanicking) {
    const bob = Math.abs(Math.sin(u.ph)) * (u.sp > 0.5 ? 0.065 : 0);
    const stunTilt = u.stunT > 0 ? Math.min(1, u.stunT * 2.4) * 1.35 : 0;
    const lean = u.stunT > 0 ? -stunTilt : clamp(u.sp * 0.022, 0, 0.18);
    const base = M4.ch(
      M4.T(u.x, u.y + bob, u.z),
      M4.RY(u.h),
      M4.RX(lean)
    );

    if (bodyM) E.draw(bodyM, base, 0, 1, bodyTint || WHITE);
    if (headM) {
      const headLook = Math.sin(T * 1.7 + u.id * 1.3) * 0.12;
      E.draw(headM, M4.ch(base, M4.T(0, 1.55, 0), M4.RY(headLook)), 0, 1, WHITE);
    }
    if (limbM) {
      const amp = u.stunT > 0 ? 0.25 : Math.min(0.88, u.sp * 0.115);
      const swing = Math.sin(u.ph) * amp;
      // Legs (pelvis at y=0.87, limb length 0.75 -> scale Y 1.16 reaches ground y=0)
      E.draw(limbM, M4.ch(base, M4.T(-0.13, 0.87, 0), M4.RX(swing), M4.S(1, 1.16, 1)), 0, 1, WHITE);
      E.draw(limbM, M4.ch(base, M4.T(0.13, 0.87, 0), M4.RX(-swing), M4.S(1, 1.16, 1)), 0, 1, WHITE);
      // Arms (shoulders at y=1.48)
      let armL = -swing * 0.85;
      let armR = swing * 0.85;
      if (isPanicking) {
        const wave = Math.sin(u.ph * 1.6) * 0.32;
        armL = Math.PI * 0.86 + wave;
        armR = Math.PI * 0.86 - wave;
      } else if (u.aimT > 0) {
        armR = -1.42;
      }
      E.draw(limbM, M4.ch(base, M4.T(-0.30, 1.48, 0), M4.RX(armL), M4.S(0.76, 0.82, 0.76)), 0, 1, bodyTint || WHITE);
      E.draw(limbM, M4.ch(base, M4.T(0.30, 1.48, 0), M4.RX(armR), M4.S(0.76, 0.82, 0.76)), 0, 1, bodyTint || WHITE);
    }
  }

  return function draw(renderer, M, tNow, camEye, safeH, entities) {
    const { props, villagers, cruisers, officers, darts, heli } = entities;
    const ex = camEye[0];
    const ez = camEye[2];
    const PM = M.props || {};
    const PL = M.police || {};
    const VL = M.villager || {};
    const blob = M.blob;

    // 1. Dynamic props & parked cars
    const smallCull2 = 180 * 180;
    const carCull2 = 250 * 250;
    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      const d2 = dist2(p.x, p.z, ex, ez);
      if (d2 > (p.spec.isCar ? carCull2 : smallCull2)) continue;

      let mesh = p.spec.isCar
        ? (p.state === 'damaged' ? (PM.carDamaged || PM.car) : PM.car)
        : PM[p.t];
      if (!mesh) continue;

      let mat;
      if (p.state === 'flying' || p.state === 'settled') {
        const cy = p.spec.comY;
        mat = M4.ch(
          M4.T(p.x, p.y + cy, p.z),
          M4.RY(p.ry),
          M4.RX(p.rx),
          M4.RZ(p.rz),
          M4.T(0, -cy, 0)
        );
      } else if (p.spec.isCar && p.state === 'damaged' && !PM.carDamaged) {
        mat = M4.ch(M4.T(p.x, p.y, p.z), M4.RY(p.ry), M4.RZ(p.dmgTilt));
      } else {
        mat = M4.ch(M4.T(p.x, p.y, p.z), M4.RY(p.ry));
      }
      renderer.draw(mesh, mat, 0, 1, p.col || WHITE);
    }

    // 2. Villagers
    const npcCull2 = 190 * 190;
    for (let i = 0; i < villagers.length; i++) {
      const v = villagers[i];
      if (dist2(v.x, v.z, ex, ez) > npcCull2) continue;
      drawHumanoid(renderer, VL.body, VL.head, VL.limb, v, tNow, v.tint, v.state === 'panic');
    }

    // 3. Police cruisers
    const idMat = I();
    for (let i = 0; i < cruisers.length; i++) {
      const c = cruisers[i];
      if (dist2(c.x, c.z, ex, ez) > 270 * 270) continue;

      const sf = Math.sin(c.h) * 1.5;
      const cf = Math.cos(c.h) * 1.5;
      const hF = safeH(c.x + sf, c.z + cf);
      const hB = safeH(c.x - sf, c.z - cf);
      const pitch = clamp(Math.atan2(hB - hF, 3.0), -0.25, 0.25);

      const carM = M4.ch(M4.T(c.x, c.y, c.z), M4.RY(c.h), M4.RX(pitch), M4.RZ(c.roll));
      if (PL.carBody) renderer.draw(PL.carBody, carM, 0, 1, WHITE);

      if (PL.wheel) {
        for (let w = 0; w < WHEEL_OFFSETS.length; w++) {
          const [wx, wy, wz, isFront] = WHEEL_OFFSETS[w];
          const wm = M4.ch(
            carM,
            M4.T(wx, wy, wz),
            isFront ? M4.RY(c.steer) : idMat,
            M4.RX(c.wheelPh)
          );
          renderer.draw(PL.wheel, wm, 0, 1, WHITE);
        }
      }

      // Alternating Swedish Polis strobe lightbar on roof rack (y=1.74, z=0.10, x=±0.40)
      const phase = ((tNow * 6.5) + c.id * 0.37) % 1;
      const redOn = !c.leaving && (phase < 0.18 || (phase > 0.24 && phase < 0.42));
      const blueOn = !c.leaving && ((phase > 0.50 && phase < 0.68) || (phase > 0.74 && phase < 0.92));
      if (PL.lightRed) {
        renderer.draw(
          PL.lightRed,
          M4.mul(carM, M4.T(-0.40, 1.74, 0.10)),
          redOn ? 5 : 0,
          1,
          redOn ? [1.7, 1.2, 1.2] : [0.35, 0.35, 0.35]
        );
      }
      if (PL.lightBlue) {
        renderer.draw(
          PL.lightBlue,
          M4.mul(carM, M4.T(0.40, 1.74, 0.10)),
          blueOn ? 5 : 0,
          1,
          blueOn ? [1.2, 1.4, 1.9] : [0.35, 0.35, 0.35]
        );
      }
    }

    // 4. Police officers & Forest rangers
    for (let i = 0; i < officers.length; i++) {
      const o = officers[i];
      if (dist2(o.x, o.z, ex, ez) > npcCull2) continue;
      const bMesh = o.ranger ? (PL.rangerBody || PL.officerBody) : PL.officerBody;
      const hMesh = o.ranger ? (PL.rangerHead || PL.officerHead) : PL.officerHead;
      drawHumanoid(renderer, bMesh, hMesh, PL.officerLimb, o, tNow, WHITE, false);
    }

    // 5. Tranquilizer darts (emissive mode 5)
    if (PL.dart && darts.length > 0) {
      for (let i = 0; i < darts.length; i++) {
        const d = darts[i];
        const yaw = Math.atan2(d.vx, d.vz);
        const horiz = Math.hypot(d.vx, d.vz) || 0.001;
        const pitch = Math.atan2(-d.vy, horiz);
        const dm = M4.ch(M4.T(d.x, d.y, d.z), M4.RY(yaw), M4.RX(pitch));
        renderer.draw(PL.dart, dm, 5, 1, [1.25, 1.25, 1.25]);
      }
    }

    // 6. Police Helicopter opaque body + spinning rotors (matches MODELS.police.heliBody mast & tail)
    if (heli) {
      const heliM = M4.ch(
        M4.T(heli.x, heli.y, heli.z),
        M4.RY(heli.yaw),
        M4.RX(heli.pitch),
        M4.RZ(heli.roll)
      );
      if (PL.heliBody) renderer.draw(PL.heliBody, heliM, 0, 1, WHITE);
      if (PL.heliRotor) {
        renderer.draw(PL.heliRotor, M4.ch(heliM, M4.T(0, 1.42, 0.12), M4.RY(heli.rotor)), 0, 1, WHITE);
      }
      if (PL.heliTailRotor) {
        renderer.draw(PL.heliTailRotor, M4.ch(heliM, M4.T(0.16, 0.55, -3.38), M4.RX(heli.tailRotor)), 0, 1, WHITE);
      }
    }

    // 7. Transparent pass: blob shadows + helicopter additive searchlight cone
    if (blob && renderer.setBlend) {
      renderer.setBlend(true, false, false);
      if (renderer.setCull) renderer.setCull(false);

      // Cruiser shadows
      for (let i = 0; i < cruisers.length; i++) {
        const c = cruisers[i];
        if (dist2(c.x, c.z, ex, ez) > 190 * 190) continue;
        renderer.draw(blob, M4.ch(M4.T(c.x, c.y + 0.11, c.z), M4.RY(c.h), M4.S(1.4, 1, 2.7)), 4, 0.48);
      }
      // Officer & ranger shadows
      for (let i = 0; i < officers.length; i++) {
        const o = officers[i];
        if (o.y < -0.15 || dist2(o.x, o.z, ex, ez) > 140 * 140) continue;
        renderer.draw(blob, M4.ch(M4.T(o.x, o.y + 0.09, o.z), M4.S(0.65, 1, 0.65)), 4, 0.42);
      }
      // Villager shadows
      for (let i = 0; i < villagers.length; i++) {
        const v = villagers[i];
        if (v.y < -0.15 || dist2(v.x, v.z, ex, ez) > 140 * 140) continue;
        renderer.draw(blob, M4.ch(M4.T(v.x, v.y + 0.09, v.z), M4.S(0.62, 1, 0.62)), 4, 0.38);
      }
      // Helicopter ground shadow
      if (heli) {
        const hgy = Math.max(0, safeH(heli.x, heli.z));
        renderer.draw(blob, M4.ch(M4.T(heli.x, hgy + 0.14, heli.z), M4.RY(heli.yaw), M4.S(3.2, 1, 5.2)), 4, 0.28);
      }

      if (renderer.setCull) renderer.setCull(true);
      renderer.setBlend(false, false, true);
    }

    // Helicopter additive searchlight cone (unit height 0..-1, radius 0.35 -> scaled by beam length)
    if (heli && !heli.leaving && PL.searchCone && renderer.setBlend) {
      const sx = heli.x + Math.sin(heli.yaw) * 1.76;
      const sy = heli.y - 0.66;
      const sz = heli.z + Math.cos(heli.yaw) * 1.76;
      const dx = heli.spotX - sx;
      const dy = heli.spotY - sy;
      const dz = heli.spotZ - sz;
      const len = Math.hypot(dx, dy, dz) || 1;
      const horiz = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz);
      const tilt = Math.atan2(horiz, Math.max(0.1, -dy));

      const coneM = M4.ch(
        M4.T(sx, sy, sz),
        M4.RY(yaw),
        M4.RX(-tilt),
        M4.S(len * 0.95, len, len * 0.95)
      );
      renderer.setBlend(true, true, false);
      if (renderer.setCull) renderer.setCull(false);
      renderer.draw(PL.searchCone, coneM, 5, 0.16, [0.95, 1.0, 1.12]);
      if (renderer.setCull) renderer.setCull(true);
      renderer.setBlend(false, false, true);
    }
  };
})();
