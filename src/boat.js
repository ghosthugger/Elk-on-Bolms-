// Titanic, the little wooden boat off Bollstad: a light, varnished yellow rowing boat for two or three people with
// two oars and a small electric outboard. It lies tied to a pole in the water between the shore and the
// innermost rock. The elk can climb in and row (default) or use the motor (Shift / push the stick far).
// Just for fun: no score or mission attached.
const BOAT = (() => {
  function create(ENG, opts) {
    const { blocked, pole } = opts;      // blocked(x, z) -> true where the boat can't go (land, rocks, shallows)

    // ---------- model (local: +z bow, +x starboard, y = 0 at the waterline) ----------
    const ZS = [-1.95, -1.4, -0.6, 0.2, 1.0, 1.6, 2.02, 2.28];
    const WG = [0.56, 0.66, 0.72, 0.72, 0.64, 0.46, 0.22, 0.03];    // half beam at the gunwale
    const YS = [0.50, 0.48, 0.47, 0.48, 0.52, 0.58, 0.64, 0.70];    // sheer (gunwale height)
    const YB = [-0.10, -0.16, -0.18, -0.18, -0.16, -0.08, 0.06, 0.26]; // bottom
    const CH = 0.62;                                                  // chine width as a share of the beam
    const FLOOR = 0.12, BILGE = [0.52, 0.42, 0.28];
    const YEL = [0.93, 0.66, 0.16], BAND = [0.70, 0.38, 0.08], TAR = [0.24, 0.17, 0.11];
    const WOODIN = [0.86, 0.73, 0.50], RAIL = [0.62, 0.40, 0.16], SEAT = [0.80, 0.66, 0.44];
    const BLACK = [0.08, 0.08, 0.09], GREY = [0.35, 0.36, 0.38];

    function face(g, a, b, c, d, col, ref) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      if (n[0] * ref[0] + n[1] * ref[1] + n[2] * ref[2] >= 0) g.quad(a, b, c, d, col);
      else g.quad(a, d, c, b, col);
    }

    function hullGeo() {
      const g = new Geo();
      g.mat = ENG.MAT.WOOD;
      const n = ZS.length;
      for (const s of [1, -1]) {
        for (let i = 0; i < n - 1; i++) {
          const P = (k, f, y) => [s * WG[k] * f, y, ZS[k]];
          const yb0 = YB[i], yb1 = YB[i + 1], ys0 = YS[i], ys1 = YS[i + 1];
          const band0 = ys0 - 0.09, band1 = ys1 - 0.09;
          const out = [s, -0.2, 0];
          // outside: varnished yellow strakes with an amber band under the rail
          face(g, P(i, CH, yb0), P(i + 1, CH, yb1), P(i + 1, 0.97, band1), P(i, 0.97, band0), YEL, out);
          face(g, P(i, 0.97, band0), P(i + 1, 0.97, band1), P(i + 1, 1, ys1), P(i, 1, ys0), BAND, out);
          // inside: bare light wood
          const inn = [-s, 0.3, 0];
          face(g, P(i, CH - 0.04, yb0 + 0.03), P(i + 1, CH - 0.04, yb1 + 0.03), P(i + 1, 0.95, ys1 - 0.01), P(i, 0.95, ys0 - 0.01), WOODIN, inn);
          // rail along the top
          const a = P(i, 1, ys0), b = P(i + 1, 1, ys1);
          const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
          const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]), pit = -Math.atan2(b[1] - a[1], Math.hypot(b[0] - a[0], b[2] - a[2]));
          g.box(M4.ch(M4.T((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.02, (a[2] + b[2]) / 2), M4.RY(yaw), M4.RX(pit)), 0.07, 0.06, L + 0.04, RAIL);
        }
      }
      for (let i = 0; i < n - 1; i++) {
        const a = [WG[i] * CH, YB[i], ZS[i]], b = [WG[i + 1] * CH, YB[i + 1], ZS[i + 1]];
        const c = [-b[0], b[1], b[2]], d = [-a[0], a[1], a[2]];
        face(g, a, b, c, d, TAR, [0, -1, 0]);                                         // bottom
        face(g, [a[0] * 0.95, a[1] + 0.03, a[2]], [b[0] * 0.95, b[1] + 0.03, b[2]], [c[0] * 0.95, c[1] + 0.03, c[2]], [d[0] * 0.95, d[1] + 0.03, d[2]], WOODIN, [0, 1, 0]);
        // the floor lies above the waterline, or the lake would be drawn inside her: as wide as the planks are at that height
        const at = k => {
          const y0 = YB[k] + 0.03, y1 = YS[k] - 0.01, f = Math.max(0, (FLOOR - y0) / (y1 - y0));
          return [WG[k] * (CH - 0.04 + (0.99 - CH) * f) + 0.01, Math.max(FLOOR, y0), ZS[k]];
        };
        const p = at(i), q = at(i + 1);
        face(g, p, q, [-q[0], q[1], q[2]], [-p[0], p[1], p[2]], BILGE, [0, 1, 0]);
      }
      // transom
      const t = [[WG[0] * CH, YB[0], ZS[0]], [WG[0], YS[0], ZS[0]], [-WG[0], YS[0], ZS[0]], [-WG[0] * CH, YB[0], ZS[0]]];
      face(g, t[0], t[1], t[2], t[3], YEL, [0, 0, -1]);
      face(g, ...t.map(p => [p[0] * 0.95, p[1], p[2] + 0.03]), WOODIN, [0, 0, 1]);
      // stem post
      g.box(M4.ch(M4.T(0, 0.45, 2.27), M4.RX(-0.35)), 0.07, 0.6, 0.07, RAIL);
      // thwarts, floorboards, knees
      const beam = z => {
        for (let i = 0; i < n - 1; i++) if (z >= ZS[i] && z <= ZS[i + 1]) {
          const f = (z - ZS[i]) / (ZS[i + 1] - ZS[i]);
          return [WG[i] + (WG[i + 1] - WG[i]) * f, YS[i] + (YS[i + 1] - YS[i]) * f];
        }
        return [0.5, 0.5];
      };
      for (const z of [-1.55, -0.05, 1.25]) {
        const [w] = beam(z);
        g.box(M4.T(0, 0.27, z), w * (z > 1 ? 1.4 : 1.7), 0.035, 0.24, SEAT);
        g.box(M4.T(0, 0.08, z), 0.05, 0.34, 0.05, SEAT);
      }
      g.box(M4.T(0, FLOOR + 0.02, -0.1), 0.62, 0.025, 2.7, SEAT);
      for (const z of [-0.9, 0.6]) for (const s of [1, -1]) {
        const [w, ys] = beam(z);
        // frames, leaning outwards along the inside of the planks
        const x0 = w * CH - 0.05, x1 = w * 0.95 - 0.04, y0 = -0.12, y1 = ys - 0.02;
        g.box(M4.ch(M4.T(s * (x0 + x1) / 2, (y0 + y1) / 2, z), M4.RZ(-s * Math.atan2(x1 - x0, y1 - y0))), 0.04, Math.hypot(x1 - x0, y1 - y0), 0.05, SEAT);
      }
      // oarlocks
      for (const s of [1, -1]) {
        const [w, ys] = beam(0.35);
        g.box(M4.T(s * w, ys + 0.09, 0.35), 0.03, 0.14, 0.03, GREY);
      }
      g.mat = -1;
      // electric outboard on the transom, battery inside by the stern seat
      g.box(M4.T(0, YS[0] - 0.02, ZS[0] - 0.06), 0.16, 0.16, 0.1, BLACK);                // clamp
      g.box(M4.T(0, YS[0] + 0.18, ZS[0] - 0.16), 0.2, 0.26, 0.24, BLACK);                // head
      g.cyl(M4.T(0, -0.55, ZS[0] - 0.16), 0.035, 0.035, 0.85, 6, GREY);                // shaft
      g.sph(M4.ch(M4.T(0, -0.58, ZS[0] - 0.13), M4.S(0.07, 0.07, 0.2)), 1, 8, 5, BLACK); // pod
      g.box(M4.ch(M4.T(0, YS[0] + 0.24, ZS[0] + 0.25), M4.RX(0.25)), 0.05, 0.05, 0.62, BLACK); // tiller
      g.box(M4.T(0.22, FLOOR + 0.1, -1.15), 0.3, 0.2, 0.2, BLACK);                          // battery
      return g;
    }
    // Her name on a painted board on each side of the bow, flat against the planks
    function nameTex() {
      const c = document.createElement('canvas'); c.width = 512; c.height = 128;
      const x = c.getContext('2d');
      x.fillStyle = '#f6f1e2'; x.fillRect(0, 0, 512, 128);
      x.strokeStyle = '#1f3557'; x.lineWidth = 8; x.strokeRect(8, 8, 496, 112);
      x.fillStyle = '#1f3557'; x.font = '700 84px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('TITANIC', 256, 68, 460);
      return ENG.modelTex(c);
    }
    function nameGeo() {
      const g = new Geo(), W = [1, 1, 1], i = 3;   // the strake between ZS[3] and ZS[4]
      // a point on the outside planks: u along the boat, t from the chine up to the amber band
      const at = (s, u, t) => {
        const mix = A => A[i] + (A[i + 1] - A[i]) * u, yb = mix(YB);
        return [s * (mix(WG) * (CH + (0.97 - CH) * t) + 0.012), yb + (mix(YS) - 0.09 - yb) * t, mix(ZS)];
      };
      for (const s of [1, -1]) {
        const [a, b] = s > 0 ? [0.97, 0.03] : [0.03, 0.97];   // the text starts at the bow on port, at the stern on starboard
        g.quad(at(s, a, 0.55), at(s, b, 0.55), at(s, b, 0.93), at(s, a, 0.93), W, [[0, 1], [1, 1], [1, 0], [0, 0]]);
      }
      return g;
    }
    function oarGeo() {
      // along +x from the oarlock: handle inside (-0.75), blade outside (1.15..1.6)
      const g = new Geo();
      g.mat = ENG.MAT.WOOD;
      g.box(M4.T(0.42, 0, 0), 2.35, 0.05, 0.05, SEAT);
      g.box(M4.T(1.42, 0, 0), 0.5, 0.02, 0.14, SEAT);
      g.mat = -1;
      return g;
    }
    function propGeo() {
      const g = new Geo();
      g.box(M4.T(0, 0, 0), 0.24, 0.04, 0.02, BLACK);
      g.box(M4.T(0, 0, 0), 0.04, 0.24, 0.02, BLACK);
      return g;
    }
    function poleGeo() {
      const g = new Geo();
      g.mat = ENG.MAT.BARK;
      g.cyl(M4.T(0, 0, 0), 0.09, 0.08, 1, 8, [0.32, 0.25, 0.18]);
      g.mat = -1;
      return g;
    }
    const hull = ENG.mesh(hullGeo()), oar = ENG.mesh(oarGeo()), prop = ENG.mesh(propGeo()), poleM = ENG.mesh(poleGeo());
    const nameM = ENG.mesh(nameGeo()), nameT = nameTex();
    const ropeG = new Geo();
    ropeG.box(M4.T(0, 0, 0.5), 0.025, 0.025, 1, [0.78, 0.72, 0.58]);
    const rope = ENG.mesh(ropeG);

    // ---------- state ----------
    const home = { x: pole.x + 2.75 * Math.sin(pole.h + Math.PI), z: pole.z + 2.75 * Math.cos(pole.h + Math.PI), h: pole.h };
    const b = { x: home.x, z: home.z, h: home.h, v: 0, w: 0, tied: true, aboard: false, passenger: false, remoteDriver: null, motor: false,
      oarPh: 0, propA: 0, armed: true, t: 0, roll: 0 };

    function reset() {
      Object.assign(b, { x: home.x, z: home.z, h: home.h, v: 0, w: 0, tied: true, aboard: false, passenger: false, remoteDriver: null, motor: false, armed: true, npc: false, tieBack: false });
    }
    function near(x, z, r) { return Math.hypot(x - b.x, z - b.z) < r; }

    function getSyncState() {
      const { x, z, h, v, motor, oarPh, tied } = b;
      return { x, z, h, v, motor, oarPh, tied };
    }
    function applyRemote(st, dt) {
      b.remoteDriver = st.driver || null;
      if (b.remoteDriver) {
        b.npc = false;
        if (b.aboard) b.passenger = true;
      }
      if (!Number.isFinite(st.x) || !Number.isFinite(st.z) || b.npc) return;
      MPSYNC.follow(b, st, dt);
      b.motor = st.motor; b.oarPh = st.oarPh; b.tied = st.tied; b.tieBack = false;
      if (b.motor) b.propA += dt * 30;
      if (b.passenger && !b.remoteDriver) {
        // The relay released the helm. Let the remaining elk request it
        // through the normal claim path, including arbitration with other riders.
        b.passenger = b.tied = false;
        b.v = b.w = 0;
      }
    }

    // A point in the boat's own frame: u to the side, v towards the bow
    const inBoat = (x, z) => {
      const dx = x - b.x, dz = z - b.z, c = Math.cos(b.h), s = Math.sin(b.h);
      return [dx * c - dz * s, dx * s + dz * c];
    };
    const BOW = ZS[ZS.length - 1];
    // Which way the parts of the hull lie that would be in something she can't go through, if she lay at (x, z) heading h
    const EDGE = [[0, 2.2], [0, -1.9], ...[[0.2, 1.95], [0.35, 1.6], [0.45, 0.8], [0.5, 0], [0.5, -0.45], [0.5, -0.9], [0.48, -1.4], [0.45, -1.9], [0.22, -1.9]].flatMap(([u, v]) => [[u, v], [-u, v]])];
    const touching = (x, z, h) => {
      const c = Math.cos(h), s = Math.sin(h);
      return EDGE.map(([u, v]) => [u * c + v * s, v * c - u * s]).filter(([dx, dz]) => blocked(x + dx, z + dz));
    };
    // She keeps an elk in the water outside her
    function pushOut(x, z, y) {
      const out = [x, z];
      if (!b.aboard && y < 0.6) SOLID.pushYawBox(b.x, b.z, 1.2, BOW + 0.5, b.h, x, z, out);
      return out;
    }

    // Climb in when the elk walks / wades / swims up to it
    function tryBoard(elk) {
      if (b.aboard || b.npc) return false;
      const d = Math.hypot(elk.x - b.x, elk.z - b.z);
      if (d > 3.5) b.armed = true;   // a couple of strokes away is enough to turn round and climb back in
      const [u, v] = inBoat(elk.x, elk.z), atEnd = Math.abs(u) < 1.2 && Math.abs(v) < BOW + 0.9;
      if (!b.armed || (d > (b.remoteDriver ? 2.8 : 2.3) && !atEnd) || elk.y > 2.2) return false;
      b.aboard = true; b.armed = false; b.passenger = !!b.remoteDriver;
      if (!b.passenger) { b.tied = b.tieBack = false; b.v = 0; }
      return true;
    }
    function leave(elk) {
      if (!b.aboard) return;
      b.aboard = false;
      // hop out over the side that's nearer to land, if any
      const sx = Math.cos(b.h), sz = -Math.sin(b.h);
      const rightLand = blocked(b.x + sx * 6, b.z + sz * 6), leftLand = blocked(b.x - sx * 6, b.z - sz * 6);
      const s = rightLand || !leftLand ? 1 : -1;
      elk.x = b.x + sx * 2.0 * s; elk.z = b.z + sz * 2.0 * s;
      elk.y = 0.7; elk.vy = 3.5;
      if (b.passenger) { b.passenger = false; return; }
      // back at the pole? tie up
      if (Math.hypot(b.x - home.x, b.z - home.z) < 9) b.tieBack = true;
      b.v = 0; b.w = 0;
    }

    // The mooring pole slides along the side of the boat: the wider the hull is there, the further it is pushed aside
    function poleInHull() {
      const [u, v] = inBoat(pole.x, pole.z);
      if (v < ZS[0] - 0.1 || v > BOW + 0.1) return [0, u];
      let i = 1;
      while (i < ZS.length - 1 && ZS[i] < v) i++;
      const f = Math.max(0, Math.min(1, (v - ZS[i - 1]) / (ZS[i] - ZS[i - 1])));
      return [Math.max(0, WG[i - 1] + (WG[i] - WG[i - 1]) * f + 0.14 - Math.abs(u)), u];
    }
    function glideRoundPole() {
      const [push, u] = poleInHull(), c = Math.cos(b.h), s = Math.sin(b.h);
      if (push <= 0) return;
      const side = u >= 0 ? -1 : 1;
      if (blocked(b.x + side * push * c, b.z - side * push * s)) return;
      b.x += side * push * c; b.z -= side * push * s;
    }

    // Drive: fwd -1..1 (W/S or stick up/down), turn -1..1, motor true = electric outboard
    function drive(dt, fwd, turn, motor) {
      if (b.passenger) return { dx: 0, dz: 0, dh: 0 };
      b.motor = motor;
      const vmax = motor ? 4.2 : 2.1, acc = motor ? 1.6 : 1.0;
      const target = fwd * vmax * (fwd < 0 ? 0.5 : 1);
      b.v += Math.max(-acc * dt, Math.min(acc * dt, target - b.v));
      if (Math.abs(fwd) < 0.05) b.v *= Math.exp(-0.45 * dt);
      const wT = -turn * (motor ? 0.25 + 0.55 * Math.min(1, Math.abs(b.v) / 2) : 0.65);
      b.w += (wT - b.w) * Math.min(1, dt * 3);
      const dh = b.w * dt;
      const nx = b.x + Math.sin(b.h + dh) * b.v * dt, nz = b.z + Math.cos(b.h + dh) * b.v * dt;
      const ox = b.x, oz = b.z, oh = b.h;
      const now = touching(ox, oz, oh), next = touching(nx, nz, oh);
      // if she already touches something, she can still go away from it
      const away = now.length && next.length <= now.length && now.every(([dx, dz]) => dx * (nx - ox) + dz * (nz - oz) <= 0);
      const inPole = poleInHull()[0];
      if (!next.length || away) { b.x = nx; b.z = nz; }
      // straight onto the mooring pole she stops; if it is nearer her side she glides round it
      const ontoPole = poleInHull()[0] > Math.max(inPole, 0.3);
      if (ontoPole) { b.x = ox; b.z = oz; }
      if ((next.length && !away) || ontoPole) {
        if (Math.abs(b.v) > 1.2 && opts.bump) opts.bump();
        b.v = -b.v * 0.15;
      }
      const turned = touching(b.x, b.z, oh + dh).length;
      if (!turned || turned < touching(b.x, b.z, oh).length) b.h = oh + dh;
      else b.w = 0;
      glideRoundPole();
      b.oarPh += dt * (motor ? 0 : (0.6 + Math.abs(fwd) * 1.6 + Math.abs(turn) * 1.1));
      b.propA += dt * (motor ? 40 * Math.max(0.3, Math.abs(fwd)) : 0);
      b.roll += ((-b.w * Math.abs(b.v) * 0.05) - b.roll) * Math.min(1, dt * 2);
      return { dx: b.x - ox, dz: b.z - oz, dh: b.h - oh };
    }

    function update(dt) {
      b.t += dt;
      if (!b.remoteDriver && !b.aboard && !b.npc) {
        b.v *= Math.exp(-0.8 * dt);
        if (b.tieBack) {   // drift gently back into its mooring
          const f = Math.min(1, dt * 0.8);
          b.x += (home.x - b.x) * f; b.z += (home.z - b.z) * f;
          let dh = home.h - b.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); b.h += dh * f;
          if (Math.hypot(home.x - b.x, home.z - b.z) < 0.05) { b.tieBack = false; b.tied = true; }
        } else if (Math.abs(b.v) > 0.01) {
          const nx = b.x + Math.sin(b.h) * b.v * dt, nz = b.z + Math.cos(b.h) * b.v * dt;
          if (!blocked(nx, nz)) { b.x = nx; b.z = nz; } else b.v = 0;
        }
        if (b.tied) {   // swing a little on the rope
          b.h = home.h + Math.sin(b.t * 0.23) * 0.12;
          b.x = pole.x - 2.75 * Math.sin(b.h); b.z = pole.z - 2.75 * Math.cos(b.h);
        }
      }
    }

    function bobY() { return Math.sin(b.t * 1.4) * 0.03 + Math.sin(b.t * 0.7 + 1) * 0.02; }
    function matrix() {
      return M4.ch(M4.T(b.x, bobY(), b.z), M4.RY(b.h), M4.RZ(b.roll + Math.sin(b.t * 1.1) * 0.02), M4.RX(Math.sin(b.t * 0.9) * 0.012 - b.v * 0.006));
    }
    function draw(eye, shadow) {
      if (eye && Math.hypot(eye[0] - b.x, eye[2] - b.z) > 600) return;
      const B = matrix();
      ENG.draw(hull, B);
      if (!shadow) { ENG.bindModelTex(nameT); ENG.draw(nameM, B, 6); }
      // oars: shipped along the boat when idle or motoring, sweeping when rowing
      const rowing = (b.aboard || b.remoteDriver) && !b.motor;
      for (const s of [1, -1]) {
        let O;
        if (rowing) {
          const p = b.oarPh * Math.PI * 2;
          const sweep = Math.sin(p) * 0.55, dip = (Math.cos(p) > 0 ? -0.22 : 0.12);
          // starboard oar points +x; the port oar is the same turned half a circle, mirrored sweep
          O = s > 0 ? M4.ch(B, M4.T(0.68, 0.58, 0.35), M4.RY(-sweep), M4.RZ(dip))
                    : M4.ch(B, M4.T(-0.68, 0.58, 0.35), M4.RY(Math.PI + sweep), M4.RZ(dip));
        } else {
          O = M4.ch(B, M4.T(s * 0.42, 0.33, -0.55), M4.RY(-Math.PI / 2 + s * 0.04));
        }
        ENG.draw(oar, O);
      }
      ENG.draw(prop, M4.ch(B, M4.T(0, -0.58, -2.39), M4.RZ(b.propA)));
      // the mooring pole, and the rope while tied
      const py = opts.bed(pole.x, pole.z);
      ENG.draw(poleM, M4.ch(M4.T(pole.x, py, pole.z), M4.S(1, 1.3 - py, 1)));
      if (b.tied || b.tieBack) {
        const bx = b.x + Math.sin(b.h) * 2.25, bz = b.z + Math.cos(b.h) * 2.25, by = bobY() + 0.62;
        const dx = pole.x - bx, dz = pole.z - bz, dy = 0.95 - by, L = Math.hypot(dx, dy, dz);
        ENG.draw(rope, M4.ch(M4.T(bx, by, bz), M4.RY(Math.atan2(dx, dz)), M4.RX(-Math.atan2(dy, Math.hypot(dx, dz))), M4.S(1, 1, L)));
      }
    }
    // elk stands on the floorboards amidships
    function seat() {
      const offset = b.passenger ? 0.85 : 0;
      return { x: b.x + Math.sin(b.h) * offset, z: b.z + Math.cos(b.h) * offset, y: bobY() - 0.06, h: b.h };
    }

    // ---- someone from the family (Gösta) taking the boat out ----
    function npcAvailable() { return !b.remoteDriver && !b.aboard && !b.npc && (b.tied || b.tieBack) && Math.hypot(b.x - home.x, b.z - home.z) < 3; }
    function npcBoard() { b.npc = true; b.tied = false; b.tieBack = false; b.v = 0; b.npcT = 0; b.npcCheck = null; }
    function npcDrive(dt, tx, tz) {
      b.npcT += dt;
      const want = Math.atan2(tx - b.x, tz - b.z);
      let dh = want - b.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      const d = Math.hypot(tx - b.x, tz - b.z);
      // stuck against something for a while: back off and turn away first
      if (b.npcT - (b.npcCheck?.t ?? -9) > 3) {
        const c = b.npcCheck;
        if (c && b.npcT > c.back && Math.hypot(b.x - c.x, b.z - c.z) < 0.5) c.back = b.npcT + 4;
        b.npcCheck = { t: b.npcT, x: b.x, z: b.z, back: c?.back ?? 0 };
      }
      if (b.npcT < b.npcCheck.back) drive(dt, -1, dh > 0 ? 0.6 : -0.6, true);
      else drive(dt, Math.abs(dh) > 1.2 ? 0.25 : (d < 12 ? 0.45 : 0.8), Math.max(-1, Math.min(1, -dh * 2)), true);
      b.t += 0;
      return d;
    }
    function npcHome() { return home; }
    // At its pole, or drifting back into the mooring
    function atHome() { return b.tied || b.tieBack; }
    function npcLeave(teleport) {
      b.npc = false; b.v = 0;
      if (teleport) { b.x = home.x; b.z = home.z; b.h = home.h; b.tied = true; b.tieBack = false; }
      else b.tieBack = true;
    }
    function npcSeat() {   // the stern seat, by the motor
      const y = bobY();
      return { x: b.x - Math.sin(b.h) * 1.55, z: b.z - Math.cos(b.h) * 1.55, y: y + 0.12, h: b.h };
    }
    function blockedAt(x, z) { return blocked(x, z); }
    const api = { state: b, getSyncState, applyRemote, reset, tryBoard, pushOut, leave, drive, update, draw, seat, near, npcAvailable, npcBoard, npcDrive, npcLeave, npcHome, npcSeat, blockedAt,
      home: atHome, sentHome: null, get aboard() { return b.aboard; }, get npc() { return !!b.npc; } };
    return api;
  }
  return { create };
})();
