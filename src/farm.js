// Real Bolmsö extras for the whole-island map:
//  - the two short Tannåker bridges (walkable decks with railings), from OpenStreetMap
//  - farmers driving tractors with hay wagons on the real roads: Bolmsö kyrka -> Tannåker shop -> Bakarebo and back.
//    The elk can jump onto a wagon and ride along.
const FARM = (() => {
  'use strict';

  function create(ENG, Wd, hAt) {
    // ---------- bridges ----------
    const decks = [], rails = [];
    const bg = new Geo();
    const concrete = [0.62, 0.62, 0.60], rail = [0.78, 0.79, 0.80], asphalt = [0.30, 0.31, 0.33];
    for (const b of (Wd.realBridges || [])) {
      let [ax, az] = b.a, [bx, bz] = b.b;
      let dx = bx - ax, dz = bz - az;
      const L0 = Math.hypot(dx, dz) || 1;
      dx /= L0; dz /= L0;
      ax -= dx * 6; az -= dz * 6; bx += dx * 6; bz += dz * 6;   // reach a little onto land at both ends
      const L = L0 + 12;
      const ya = Math.max(hAt(ax, az), 0.4) + 0.12, yb = Math.max(hAt(bx, bz), 0.4) + 0.12;
      const half = (b.w || 7) / 2;
      const ry = Math.atan2(dx, dz);
      const yAt = t => {
        const lin = ya + (yb - ya) * (t / L);
        return Math.max(lin, 1.25 * Math.sin(Math.PI * Math.min(1, Math.max(0, t / L))) + Math.min(ya, yb));
      };
      const seg = Math.max(2, Math.ceil(L / 4));
      for (let k = 0; k < seg; k++) {
        const t0 = (k / seg) * L, t1 = ((k + 1) / seg) * L, tm = (t0 + t1) / 2;
        const y0 = yAt(t0), y1 = yAt(t1);
        const cx = ax + dx * tm, cz = az + dz * tm, cy = (y0 + y1) / 2;
        const tilt = Math.atan2(y1 - y0, t1 - t0);
        const M = M4.ch(M4.T(cx, cy, cz), M4.RY(ry), M4.RX(-tilt));
        bg.mat = ENG.MAT.ASPHALT;
        bg.box(M4.mul(M, M4.T(0, -0.05, 0)), half * 2, 0.1, t1 - t0 + 0.05, asphalt);
        bg.mat = ENG.MAT.ROCK;
        bg.box(M4.mul(M, M4.T(0, -0.45, 0)), half * 2 + 0.6, 0.7, t1 - t0 + 0.05, concrete);
        bg.mat = -1;
        for (const sd of [-1, 1]) {
          bg.box(M4.mul(M, M4.T(sd * (half + 0.15), 0.55, 0)), 0.12, 0.12, t1 - t0 + 0.05, rail);
          bg.box(M4.mul(M, M4.T(sd * (half + 0.15), 0.28, 0)), 0.1, 0.56, 0.12, rail);
        }
      }
      // piers down into the water
      for (let t = L * 0.25; t < L; t += L * 0.25) {
        const x = ax + dx * t, z = az + dz * t;
        bg.mat = ENG.MAT.ROCK;
        bg.box(M4.ch(M4.T(x, yAt(t) - 2.6, z), M4.RY(ry)), half * 2 - 1, 4.0, 1.4, concrete);
        bg.mat = -1;
      }
      // walkable deck pieces (piecewise linear) for the elk
      for (let k = 0; k < seg; k++) {
        const t0 = (k / seg) * L, t1 = ((k + 1) / seg) * L;
        decks.push({ name: 'Tannåkerbron', surface: 'asphalt', startX: ax + dx * t0, startZ: az + dz * t0, dirX: dx, dirZ: dz,
                     len: t1 - t0, halfW: half + 0.1, yStart: yAt(t0), yEnd: yAt(t1) });
        for (const sd of [-1, 1]) {
          const ex = sd * (half + 0.15) * dz, ez = -sd * (half + 0.15) * dx;
          rails.push([ax + dx * (t0 - 0.05) + ex, az + dz * (t0 - 0.05) + ez, ax + dx * (t1 + 0.05) + ex, az + dz * (t1 + 0.05) + ez, Math.min(yAt(t0), yAt(t1)), 0.65 + Math.abs(yAt(t1) - yAt(t0)), 0.55, 3.4]);   // the elk is 2.3 m high and the roadway 0.8 m thick: it fits under none of the bridges
        }
      }
    }
    // The height of the road at (x, z): the roadway on a bridge, the ground elsewhere
    function roadY(x, z) {
      const ground = Math.max(hAt(x, z), 0);
      for (const d of decks) {
        const dx = x - d.startX, dz = z - d.startZ, t = dx * d.dirX + dz * d.dirZ;
        if (t >= 0 && t <= d.len && Math.abs(dx * d.dirZ - dz * d.dirX) < d.halfW) return Math.max(ground, d.yStart + (d.yEnd - d.yStart) * t / d.len);
      }
      return ground;
    }
    const bridgeMesh = bg.d.length ? ENG.mesh(bg) : null;
    const bridgeBox = (Wd.realBridges || []).map(b => [Math.min(b.a[0], b.b[0]) - 40, Math.min(b.a[1], b.b[1]) - 40, Math.max(b.a[0], b.b[0]) + 40, Math.max(b.a[1], b.b[1]) + 40]);

    // ---------- tractor + hay wagon models ----------
    const green = [0.16, 0.42, 0.18], greenDk = [0.10, 0.28, 0.12], black = [0.07, 0.07, 0.08], yellow = [0.92, 0.74, 0.16];
    const glass = [0.55, 0.68, 0.74], wood = [0.52, 0.38, 0.24], woodDk = [0.38, 0.27, 0.17], hay = [0.86, 0.74, 0.38], hayDk = [0.74, 0.62, 0.30];
    const skin = [0.93, 0.76, 0.62], shirt = [0.70, 0.18, 0.15], jeans = [0.20, 0.27, 0.45], cap = [0.18, 0.30, 0.55];
    function wheel(g, x, y, z, r, w) {
      g.cyl(M4.ch(M4.T(x - w / 2, y, z), M4.RZ(-Math.PI / 2)), r, r, w, 14, black, 'both');
      g.cyl(M4.ch(M4.T(x - w / 2 - 0.01, y, z), M4.RZ(-Math.PI / 2)), r * 0.55, r * 0.55, w + 0.02, 10, yellow, 'both');
    }
    const tg = new Geo();   // tractor, +z forward, ground at y=0
    tg.box(M4.T(0, 1.05, 0.9), 1.0, 0.9, 2.0, green);               // engine hood
    tg.box(M4.T(0, 1.55, 1.85), 0.7, 0.12, 0.1, black);             // grille top
    tg.box(M4.T(0, 1.08, 1.92), 0.86, 0.7, 0.08, greenDk);          // grille
    tg.box(M4.T(0, 0.9, -0.6), 1.3, 0.6, 1.4, greenDk);             // chassis under cab
    tg.box(M4.T(0, 1.55, -0.65), 1.35, 0.12, 1.3, green);           // cab floor
    for (const sx of [-0.62, 0.62]) for (const sz of [-1.25, -0.05]) tg.box(M4.T(sx, 2.25, sz), 0.08, 1.4, 0.08, black);
    tg.box(M4.T(0, 2.98, -0.65), 1.5, 0.12, 1.45, green);           // cab roof
    tg.box(M4.T(0, 2.3, -0.02), 1.2, 1.0, 0.04, glass);             // windscreen
    tg.cyl(M4.T(0.35, 1.5, 1.5), 0.06, 0.06, 1.2, 6, black);        // exhaust
    wheel(tg, 0.82, 0.48, 1.25, 0.48, 0.32); wheel(tg, -0.5, 0.48, 1.25, 0.48, 0.32);
    wheel(tg, 0.95, 0.82, -0.75, 0.82, 0.48); wheel(tg, -0.47, 0.82, -0.75, 0.82, 0.48);
    // farmer in the cab
    tg.box(M4.T(0, 2.0, -0.7), 0.42, 0.55, 0.3, shirt);
    tg.box(M4.T(0, 1.68, -0.5), 0.4, 0.2, 0.55, jeans);
    tg.box(M4.T(0, 2.42, -0.7), 0.26, 0.28, 0.26, skin);
    tg.box(M4.T(0, 2.6, -0.66), 0.3, 0.09, 0.36, cap);
    const tractorMs = ENG.mesh(tg);

    const WAG_L = 5.2, WAG_W = 2.3, DECK = 1.3;
    const wg = new Geo();   // wagon, +z forward (towards tractor), ground at y=0
    wg.mat = ENG.MAT.WOOD;
    wg.box(M4.T(0, DECK - 0.1, 0), WAG_W, 0.2, WAG_L, wood);
    for (const sx of [-1, 1]) wg.box(M4.T(sx * (WAG_W / 2 - 0.05), DECK + 0.25, 0), 0.1, 0.5, WAG_L, woodDk);
    wg.box(M4.T(0, DECK + 0.25, -WAG_L / 2 + 0.05), WAG_W, 0.5, 0.1, woodDk);
    wg.mat = -1;
    wg.box(M4.T(0, DECK - 0.35, 0), 0.25, 0.25, WAG_L, black);
    wg.box(M4.T(0, 0.8, WAG_L / 2 + 0.9), 0.12, 0.12, 1.9, black);   // drawbar
    wheel(wg, WAG_W / 2 + 0.05, 0.5, 1.6, 0.5, 0.28); wheel(wg, -WAG_W / 2 + 0.23, 0.5, 1.6, 0.5, 0.28);
    wheel(wg, WAG_W / 2 + 0.05, 0.5, -1.6, 0.5, 0.28); wheel(wg, -WAG_W / 2 + 0.23, 0.5, -1.6, 0.5, 0.28);
    // a few hay bales at the front, leaving room for an elk at the back
    for (const [x, z] of [[-0.55, 1.8], [0.55, 1.8], [0, 1.1]]) {
      wg.box(M4.T(x, DECK + 0.4, z), 1.0, 0.8, 0.7, hay);
      wg.box(M4.T(x, DECK + 0.4, z), 1.02, 0.12, 0.72, hayDk);
    }
    const wagonMs = ENG.mesh(wg);

    // ---------- route ----------
    const R = Wd.tractor;
    const path = R ? R.path : [];
    const cum = [0];
    for (let k = 1; k < path.length; k++) cum.push(cum[k - 1] + Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]));
    const total = cum[cum.length - 1] || 1;
    const stopD = R ? R.stops.map(s => ({ d: cum[s.i], name: s.name })) : [];
    const speed = 15.5; // ~56 km/h
    const WAIT = (R && R.wait) || 14;

    function at(d) {
      d = Math.max(0, Math.min(total, d));
      let lo = 0, hi = cum.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
      const a = path[lo], b = path[hi] || a;
      const seg = (cum[hi] - cum[lo]) || 1, f = (d - cum[lo]) / seg;
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }

    // The place on the road's centre line m metres in front of a tractor, now or in s seconds
    const roadAhead = (t, m, s = 0) => at(t.d + t.dir * (m + (s && speed * Math.max(0, s - Math.max(t.wait, t.hold)))));

    // At both ends of the route the rig drives round in a loop on the open ground beyond the road while it waits.
    // The loop starts and ends at the end of the road, and bends to the left of it (12 m on, 8 m to the side).
    const LOOP = 24, TURN = [10, 2];   // pieces; seconds of waiting left when the turn starts and ends
    const loop = Array.from({ length: LOOP + 1 }, (_, k) => {
      const s = Math.sin(Math.PI * k / LOOP), c = Math.cos(Math.PI * k / LOOP);
      return [12 * s, s * s * (8 * c - 6), 0];   // [m onwards, m to the right, m driven so far]
    });
    for (let k = 1; k <= LOOP; k++) loop[k][2] = loop[k - 1][2] + Math.hypot(loop[k][0] - loop[k - 1][0], loop[k][1] - loop[k - 1][1]);
    const loopLen = loop[LOOP][2];

    // The centre line m metres in front of a tractor (behind it if m < 0), round the loop it last turned in
    function onWay(t, m) {
      const end = t.dir < 0 ? total : 0, gone = Math.abs(t.d - end);
      const f = gone < 0.01 && t.wait > 0 ? Math.max(0, Math.min(1, (TURN[0] - t.wait) / (TURN[0] - TURN[1]))) : 1;
      const s = loopLen * f * f * (3 - 2 * f) + gone + m;
      if (s >= loopLen) return at(end + t.dir * (s - loopLen));
      if (s <= 0) return at(end - t.dir * s);
      let k = 1; while (loop[k][2] < s) k++;
      const a = loop[k - 1], b = loop[k], g = (s - a[2]) / (b[2] - a[2]);
      const on = a[0] + (b[0] - a[0]) * g, right = a[1] + (b[1] - a[1]) * g;
      const [ex, ez] = at(end), [bx, bz] = at(end + t.dir * 2.5), l = Math.hypot(ex - bx, ez - bz), fx = (ex - bx) / l, fz = (ez - bz) / l;
      return [ex + fx * on - fz * right, ez + fz * on + fx * right];
    }

    // two tractors: one starting at the church, one at Bakarebo
    // Start both tractors where the route passes closest to the elk's home (the main road east of Bollstad),
    // one heading for Tannåker/Bakarebo and one heading for the church, so a ride comes by within a minute or two
    let homeD = 0, best = Infinity;
    for (let k = 0; k < path.length; k++) {
      const dd = Math.hypot(path[k][0], path[k][1]);
      if (dd < best) { best = dd; homeD = cum[k]; }
    }
    // Ten tractors spread evenly over the whole back-and-forth loop, so one is never far away.
    // The first two start on the main road east of Bollstad, close to the elk's home.
    const NAMES = ['Sven', 'Karin', 'Olle', 'Britt', 'Gunnar', 'Maj', 'Nils', 'Inga', 'Bosse', 'Elsa'];
    const tractors = [];
    if (R) {
      const loop = total * 2;
      for (let k = 0; k < NAMES.length; k++) {
        let u = ((homeD - 600) + (k * loop) / NAMES.length) % loop;
        if (u < 0) u += loop;
        const fwd = u < total;
        tractors.push({ d: fwd ? u : loop - u, dir: fwd ? 1 : -1, wait: 1 + k * 0.3, name: 'Bonden ' + NAMES[k], hold: 0, holdCd: 0, boardCd: 0 });
      }
    }
    for (const t of tractors) {
      t.x = 0; t.z = 0; t.h = 0; t.wx = 0; t.wz = 0; t.wh = 0;
      t.lastStop = null;
      place(t);
    }

    function place(t) {
      const [x, z] = onWay(t, 0);
      const [x2, z2] = onWay(t, 2.5);
      t.cx = x; t.cz = z;                                     // centre line (traffic rules work from here)
      t.h = Math.atan2(x2 - x, z2 - z);
      // keep right: tractor and wagon sit t.lane metres right of the road's centre line
      const L = t.lane || 0;
      t.x = x - Math.cos(t.h) * L; t.z = z + Math.sin(t.h) * L;
      // the wagon follows ~5.6 m behind; the drawbar is as long in the outside of the loop at the ends as on the road
      const turning = Math.abs(t.d - (t.dir < 0 ? total : 0)) < 12;
      for (let k = turning ? 4 : 1, m = 5.6; k > 0; k--) {
        const [wx, wz] = onWay(t, -m), [wx2, wz2] = onWay(t, 2.6 - m);
        t.wh = Math.atan2(wx2 - wx, wz2 - wz);
        t.wx = wx - Math.cos(t.wh) * L; t.wz = wz + Math.sin(t.wh) * L;
        m *= 5.6 / Math.hypot(t.x - t.wx, t.z - t.wz);
      }
    }

    // Express stops in seconds along one round trip. Endpoints occur only once.
    const stops = [];
    for (const { d, name } of stopD) {
      stops.push({ u: d, name });
      if (d > 0 && d < total) stops.push({ u: 2 * total - d, name });
    }
    stops.sort((a, b) => a.u - b.u);
    const period = 2 * total / speed + WAIT * stops.length;
    let scheduled = false;
    function syncToClock(seconds, dt) {
      scheduled = true;
      tractors.forEach((t, i) => {
        const target = (seconds + i * period / tractors.length) % period;
        // Hold the timetable while the farmer waits for the elk. Catch up along the
        // road (including waits), never by cutting straight across a bend.
        if (t.phase == null) t.phase = target;
        else if (t.hold <= 0) {
          const lag = (target - t.phase + period * 1.5) % period - period / 2;
          if (Math.abs(lag) > 30 && !t.rider) t.phase = target;
          else t.phase = (t.phase + Math.max(0, Math.min(1.35 * dt, lag))) % period;
        }
      });
    }
    function followSchedule(t, say) {
      let seconds = t.phase;
      const waiting = t.wait > 0;
      t.wait = 0;
      for (const stop of stops) {
        const elapsed = seconds - stop.u / speed;
        if (elapsed < 0) break;
        if (elapsed < WAIT) {
          t.wait = WAIT - elapsed;
          seconds = stop.u / speed;
          if (!waiting && say && t.rider) announceStop(t, stop, say);
          break;
        }
        seconds -= WAIT;
      }
      const u = seconds * speed;
      t.dir = u < total ? 1 : -1;
      t.d = t.dir > 0 ? u : 2 * total - u;
    }
    function announceStop(t, s, say) {
      say(`${t.name}: "Då är vi framme vid ${s.name === 'Tannåker shop' ? 'ICA To Go i Tannåker' : s.name}!"`, 2600);
    }
    function update(dt, say, elk) {
      const moves = [];
      for (const t of tractors) {
        const before = { x: t.wx, z: t.wz, h: t.wh };
        t.holdCd = Math.max(0, t.holdCd - dt);
        t.boardCd = Math.max(0, t.boardCd - dt);
        // a farmer who sees an elk waiting nearby stops for up to 8 s so it can hop on
        const near = elk && !t.rider && Math.hypot(elk.x - t.wx, elk.z - t.wz) < 30;
        if (near && t.hold <= 0 && t.holdCd <= 0 && t.wait <= 0) { t.hold = 8; t.holdCd = 20; }
        if (t.hold > 0) { t.hold -= dt; if (t.rider) t.hold = 0; }
        // traffic: keep right, and squeeze past oncoming traffic slowly (lane eases to the verge at the stops)
        const adv = TRAFFIC.advise('tr' + t.name, t.cx, t.cz, t.h, 'tractor', true);
        const stopping = t.wait > 0 || t.hold > 0;
        t.lane = TRAFFIC.ease(t.lane || 0, adv.off + (stopping ? 0.8 : 0), dt, 1.2);
        TRAFFIC.report('tr' + t.name, t.cx, t.cz, t.h, stopping ? 0 : speed * adv.slow, 'tractor');
        if (!scheduled) t.phase = null;
        if (scheduled) {
          if (t.hold <= 0) followSchedule(t, say);
        } else if (t.wait > 0) {
          t.wait -= dt;
        } else if (t.hold > 0) {
          // stopped for the elk
        } else {
          const prevD = t.d;
          t.d += t.dir * speed * adv.slow * dt;
          for (const s of stopD) {
            if ((prevD - s.d) * (t.d - s.d) <= 0 && t.lastStop !== s.name) {
              t.d = s.d; t.wait = WAIT; t.lastStop = s.name;
              if (say && t.rider) announceStop(t, s, say);
            }
          }
          if (t.d >= total) { t.d = total; t.dir = -1; }
          if (t.d <= 0) { t.d = 0; t.dir = 1; }
        }
        place(t);
        moves.push({ t, dx: t.wx - before.x, dz: t.wz - before.z, dh: t.wh - before.h, ox: before.x, oz: before.z });
      }
      scheduled = false;
      return moves;
    }

    // Where on the bed an elk can stand: inside the side boards, behind the hay bales
    const BED = { u: WAG_W / 2 - 0.15, v0: -WAG_L / 2 + 0.2, v1: 0.6 };
    // The boards round the bed stop a riding elk that walks into them. The elk has not been carried along
    // yet, so it is measured against where the wagon stood before this frame's move.
    // Returns the bed as a deck, or null when the elk is no longer on it.
    function keepOnBed(t, elk, move) {
      if (!move || Math.abs(elk.y - roadY(move.ox, move.oz) - DECK) > 0.6) return null;
      const dx = elk.x - move.ox, dz = elk.z - move.oz, h = t.wh - move.dh;
      const c = Math.cos(h), s = Math.sin(h), pad = 0.05;
      const u = dx * c - dz * s, v = dx * s + dz * c;
      if (Math.abs(u) > BED.u + 0.6 || v < BED.v0 - 0.6 || v > BED.v1 + 0.6) return null;   // moved away some other way
      const ku = Math.max(-BED.u + pad, Math.min(BED.u - pad, u)), kv = Math.max(BED.v0 + pad, Math.min(BED.v1 - pad, v));
      if (ku !== u || kv !== v) {
        elk.x = move.ox + ku * c + kv * s;
        elk.z = move.oz - ku * s + kv * c;
        elk.sp = 0;
      }
      return { y: roadY(t.wx, t.wz) + DECK, surf: 'wood', tractor: t };
    }
    // Carry a jumping elk out over the side of the wagon (the verge side from the middle). True while it is still over it.
    function hopOff(t, elk, dt) {
      const dx = elk.x - t.wx, dz = elk.z - t.wz;
      const c = Math.cos(t.wh), s = Math.sin(t.wh);
      const u = dx * c - dz * s, v = dx * s + dz * c;
      if (Math.abs(u) > WAG_W / 2 + 0.7 || Math.abs(v) > WAG_L / 2 + 0.7) return false;
      const step = (u > 0.3 ? 5.5 : -5.5) * dt;
      elk.x += step * c;
      elk.z -= step * s;
      return true;
    }

    // wagon bed as a walkable deck (local frame: u across, v along)
    function deckAt(x, z, curY) {
      for (const t of tractors) {
        const dx = x - t.wx, dz = z - t.wz;
        const c = Math.cos(t.wh), s = Math.sin(t.wh);
        const u = dx * c - dz * s, v = dx * s + dz * c;
        if (Math.abs(u) < BED.u && v > BED.v0 && v < BED.v1) {
          const y = roadY(t.wx, t.wz) + DECK;
          if (curY >= y - 1.0) return { y, surf: 'wood', tractor: t };
        }
      }
      return null;
    }

    // Easy boarding: an elk jumping near a wagon (or walking up to a stopped one) lands on the bed
    function tryBoard(elk) {
      for (const t of tractors) {
        if (t.boardCd > 0) continue;
        const dx = elk.x - t.wx, dz = elk.z - t.wz;
        const c = Math.cos(t.wh), s = Math.sin(t.wh);
        const u = dx * c - dz * s, v = dx * s + dz * c;
        const deckY = roadY(t.wx, t.wz) + DECK;
        const airborne = elk.y > elk.gy + 0.25;
        const stopped = t.wait > 0 || t.hold > 0;
        if (Math.hypot(dx, dz) > 7) t.left = false;
        if (t.left && !airborne) continue;   // it has just jumped off: wait until it has been away, or jumps on again
        const reach = airborne ? 4.5 : (stopped && elk.sp < 4.5 ? 2.6 : 0);   // trotting or galloping past isn't walking up to it
        if (reach && Math.abs(u) < WAG_W / 2 + reach && v > -WAG_L / 2 - reach && v < WAG_L / 2 + 0.5 && elk.y > deckY - 2.2) {
          const bv = -1.6;               // back of the bed, behind the hay bales
          elk.x = t.wx + bv * s;
          elk.z = t.wz + bv * c;
          elk.y = deckY;
          elk.vy = 0;
          elk.sp = 0;                    // or it would run straight off the back
          return t;
        }
      }
      return null;
    }

    function nearest(x, z) {
      let best = null, bd = Infinity;
      for (const t of tractors) { const d = Math.hypot(t.wx - x, t.wz - z); if (d < bd) { bd = d; best = t; } }
      return [best, bd];
    }

    // keep the elk (or Urban's tractor) out of the tractor body, and out of the wagon and its drawbar unless it stands on the bed.
    // Always out to the side or the back: in front of the wagon it would be shoved along the road.
    function pushOut(x, z, y = 0) {
      for (const t of tractors) {
        if (Math.hypot(x - t.wx, z - t.wz) < 6 && y < roadY(t.wx, t.wz) + DECK - 0.3) {
          const dx = x - t.wx, dz = z - t.wz, c = Math.cos(t.wh), s = Math.sin(t.wh);
          let u = dx * c - dz * s, v = dx * s + dz * c;
          const side = WAG_W / 2 + 0.4 - Math.abs(u), back = v + WAG_L / 2 + 0.5;
          if (side > 0 && back > 0 && v < WAG_L / 2 + 1.8) {
            if (back < side) v -= back; else u += side * (u < 0 ? -1 : 1);
            x = t.wx + u * c + v * s;
            z = t.wz - u * s + v * c;
          }
        }
        const dx = x - t.x, dz = z - t.z;
        const c = Math.cos(t.h), s = Math.sin(t.h);
        const u = dx * c - dz * s, v = dx * s + dz * c;
        if (Math.abs(u) < 1.3 && v > -1.6 && v < 2.3) {
          const pu = 1.3 - Math.abs(u);
          const nu = u + Math.sign(u || 1) * pu;
          x = t.x + nu * c + v * s;
          z = t.z - nu * s + v * c;
        }
      }
      return [x, z];
    }

    function draw(eye, shadow) {
      if (bridgeMesh) {
        for (const bb of bridgeBox) {
          const d = Math.hypot(Math.max(bb[0] - eye[0], 0, eye[0] - bb[2]), Math.max(bb[1] - eye[2], 0, eye[2] - bb[3]));
          if (d < (shadow ? 120 : 600)) { ENG.draw(bridgeMesh, M4.id(), 0); break; }
        }
      }
      for (const t of tractors) {
        if (Math.hypot(t.x - eye[0], t.z - eye[2]) > (shadow ? 130 : 520)) continue;
        const y = roadY(t.x, t.z), wy = roadY(t.wx, t.wz);
        ENG.draw(tractorMs, M4.ch(M4.T(t.x, y, t.z), M4.RY(t.h)));
        ENG.draw(wagonMs, M4.ch(M4.T(t.wx, wy, t.wz), M4.RY(t.wh)));
      }
    }

    function minimap(P, mx, big, W, H, ex, ez, k = 1, round) {   // k = canvas pixels per screen pixel; round: label round (src/map-labels.js)
      // arrow at the map edge towards the nearest tractor when none is on the map
      if (!GUIDE.getWaypoint()) {
        const [near, nd] = nearest(ex, ez);
        if (near) {
          const [x, y] = P(near.x, near.z);
          if (x < 0 || y < 0 || x > W || y > H) {
            const label = 'Traktor ' + (nd / 1000).toFixed(1).replace('.', ',') + ' km';
            GUIDE.edgeArrow(mx, W, H, k, x, y, label, '#2f8f3a', round);
          }
        }
      }
      for (const t of tractors) {
        const [x, y] = P(t.x, t.z);
        mx.fillStyle = '#2f8f3a';
        mx.strokeStyle = '#fff';
        mx.lineWidth = 1.5;
        const r = (big ? 4 : 3.5) * k;
        if (round) MAP_LABELS.marker(round, x, y, r + 1.5);   // keep labels off the tractors
        mx.lineWidth = 1.5 * k;
        mx.fillRect(x - r, y - r, r * 2, r * 2);
        mx.strokeRect(x - r, y - r, r * 2, r * 2);
      }
    }

    return { roadAhead, decks, rails, deckAt, syncToClock, update, draw, pushOut, minimap, tractors, total, tryBoard, keepOnBed, hopOff, nearest };
  }

  return { create };
})();
