// What the minigames look like: measured on the models and matrices that are drawn, all in one page load.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

let g;
const run = (fn, arg) => g.page.evaluate(fn, arg);

before(async () => {
  g = await openGame();
  // keep the triangles of every mesh that is built from here on, to measure them
  await run(() => {
    const mesh = ENG.mesh;
    ENG.mesh = geo => { const ms = mesh(geo); if (geo.d.length > 11) ms.d = Float32Array.from(geo.d); return ms; };
  });
  await g.start();
});
after(async () => { await g?.close(); await shutdown(); });

test('bird contest: the head of every bird is inside the eyepiece, with all three kinds of gear', async () => {
  // where the head is in each photo (part of the width, part of the height)
  const heads = { 'Knölsvan': [0.68, 0.2], 'Sångsvan': [0.35, 0.22], 'Gräsand': [0.68, 0.36], 'Knipa': [0.67, 0.42], 'Storskrake': [0.72, 0.36],
    'Storlom': [0.7, 0.18], 'Skäggdopping': [0.42, 0.38], 'Sothöna': [0.7, 0.22], 'Kanadagås': [0.72, 0.62], 'Gråhäger': [0.25, 0.15],
    'Strandskata': [0.36, 0.24], 'Tofsvipa': [0.34, 0.33], 'Trana': [0.28, 0.17], 'Fiskgjuse': [0.28, 0.22], 'Havsörn': [0.45, 0.55],
    'Fiskmås': [0.29, 0.26], 'Ladusvala': [0.24, 0.25] };
  await run(() => __birds.showRoom());
  await g.step(2, 1 / 60, true);
  await run(() => [...document.querySelectorAll('button')].find(b => /altanen/i.test(b.textContent)).click());
  await g.page.waitForFunction(() => document.getElementById('bd-round')?.textContent && __birds.st.bird);
  const seen = await run(async heads => {
    const st = __birds.st, out = [], zoom = { bino: 1, scope: 1.75, cam: 1.4 }, shake = { bino: 1, scope: 0.25, cam: 0.6 };
    for (const shape of ['bino', 'scope', 'cam']) {
      st.gear = { ...st.gear, shape, zoom: zoom[shape], shake: shake[shape] };
      dispatchEvent(new Event('resize'));   // draws the eyepiece again
      for (const n in heads) {
        st.bird = { ...st.bird, sp: __birds.SP.find(s => s.n === n), dist: 1.2 }; st.t = 0;
        let im = null;
        for (let i = 0; i < 60 && !im; i++) { __birds.frame(0.001); im = document.getElementById('bd-img'); if (!im) await new Promise(r => setTimeout(r, 50)); }
        const v = k => +im.getAttribute(k), W = v('width'), H = v('height');
        const x = v('x') + heads[n][0] * W - st.cx, y = v('y') + heads[n][1] * H - st.cy, r = st.holeH / 2;
        // how far out it is, as a part of the way to the edge
        const o = shape === 'cam' ? Math.max(Math.abs(x) / (st.holeW / 2), Math.abs(y) / r) : Math.hypot(shape === 'bino' ? Math.max(0, Math.abs(x) - r * 0.62) : x, y) / r;
        const covered = v('x') <= st.cx - st.holeW / 2 && v('x') + W >= st.cx + st.holeW / 2 && v('y') <= st.cy - r && v('y') + H >= st.cy + r;
        out.push([n, shape, +o.toFixed(2), covered]);
      }
    }
    __birds.exit();
    return out;
  }, heads);
  assert.equal(seen.length, 51);
  assert.deepEqual(seen.filter(s => s[2] > 0.85), [], 'heads outside the eyepiece, or right at its edge');
  assert.deepEqual(seen.filter(s => !s[3]), [], 'photos whose edge shows');
});

test('mountain biking: Oskar fits in the car, the messages keep apart, the pump track has no holes and riders lean into the curves', async () => {
  await run(() => { __mtb.start(); });
  await g.until(s => s.minigame === 'mtb', 'the drive to start');
  // 1. in the car: head under the roof, hands by the wheel (in the car's own space)
  const car = await run(() => {
    __mtb._drv.t = 5;
    const draw = HUMAN.draw; let got = null;
    HUMAN.draw = (h, M, d, shadow) => { draw(h, M, d, shadow); if (!shadow) got = { M: M4.mul(M, SKIN.jointMat(h.inst, h.J.head)), l: HUMAN.handMat(h, M, 'l'), r: HUMAN.handMat(h, M, 'r'), M0: M }; };
    __test.step(2, 1 / 60, true); __test.step(1, 1 / 60, true);
    HUMAN.draw = draw;
    // heights over the car's floor: Oskar sits 0.37 m to the left of its middle line
    const top = [0, 1.8, 0], y = (m, p) => m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
    const eye = __mtbCarEye(); return { head: y(got.M, top) - eye, l: got.l[13] - eye, r: got.r[13] - eye };
    function __mtbCarEye() { const D = __mtb._build().DRV, p = D.p, s = 30 + __mtb._drv.t * 23, i = p.idx(Math.round(s / p.ds)); return D.roadY[i] + 0.04; }
  });
  assert.ok(car.head > 1.3 && car.head < 1.61, `the top of the head is ${car.head.toFixed(2)} m up, the roof at 1.6`);
  for (const k of ['l', 'r']) assert.ok(car[k] > 0.85 && car[k] < 1.25, `the ${k} hand is ${car[k].toFixed(2)} m up, the wheel at 1.02`);

  // 2. HOPP! and BROMSA! over the message
  await run(() => __mtb._go('trail'));
  await g.step(1, 1 / 60, true);
  const size = g.page.viewportSize();
  for (const width of [960, 390, 320]) {
    await g.page.setViewportSize({ width, height: 600 });
    const gap = await run(() => {
      const w = document.querySelector('#mtb-hud .warn'), m = document.getElementById('msg'), was = w.style.display;
      w.style.display = 'block'; w.textContent = 'BROMSA!'; m.textContent = 'Oskar: "Kom igen, älgen!"'; m.classList.add('on');
      const r = document.getElementById('warn-stack').getBoundingClientRect().top - w.getBoundingClientRect().bottom;
      w.textContent = 'HOPP! Tryck hoppa på väg upp';
      const hopp = document.getElementById('warn-stack').getBoundingClientRect().top - w.getBoundingClientRect().bottom;
      w.style.display = was; m.classList.remove('on');
      return Math.min(r, hopp);
    });
    assert.ok(gap >= 2, `${width} px: ${gap.toFixed(0)} px between them`);
  }
  await g.page.setViewportSize(size);
  const left = await run(() => {
    const w = document.querySelector('#mtb-hud .warn');
    w.style.display = 'block'; __mtb._go('pump');
    return w.style.display;
  });
  assert.equal(left, 'none', 'HOPP! is gone when the trail is over');

  // 3. the pump track: ground everywhere beside the asphalt, and the boards tilt as the banked curves do
  await run(() => __mtb._go('pump'));
  await g.step(1, 1 / 60, true);
  // the meter's curve and the dot on it stay inside its box
  const meter = await run(() => {
    const c = document.getElementById('mh-meter').getContext('2d'), ys = [], { moveTo, arc } = c;
    c.moveTo = (x, y) => { ys.push(y); moveTo.call(c, x, y); };
    c.arc = (x, y, ...a) => { ys.push(y); arc.call(c, x, y, ...a); };
    try { __test.step(1, 1 / 60, true); } finally { delete c.moveTo; delete c.arc; }
    return { from: Math.min(...ys), to: Math.max(...ys), h: c.canvas.height };
  });
  const pump = await run(() => {
    const T = __mtbPump, p = T.p, d = T.mesh.d, holes = [], cells = new Map();
    for (let i = 0; i < d.length; i += 33) {
      const x = [d[i], d[i + 11], d[i + 22]], z = [d[i + 2], d[i + 13], d[i + 24]];
      if (Math.min(...x) > 50 || Math.max(...x) < -40 || Math.min(...z) > 40 || Math.max(...z) < -20) continue;
      for (let a = Math.floor(Math.min(...x) / 4); a <= Math.floor(Math.max(...x) / 4); a++) for (let b = Math.floor(Math.min(...z) / 4); b <= Math.floor(Math.max(...z) / 4); b++) {
        const k = a + ',' + b; if (!cells.has(k)) cells.set(k, []); cells.get(k).push([x, z]);
      }
    }
    const covered = (x, z) => (cells.get(Math.floor(x / 4) + ',' + Math.floor(z / 4)) || []).some(([X, Z]) => {
      const s = (i, j) => (X[j] - X[i]) * (z - Z[i]) - (Z[j] - Z[i]) * (x - X[i]), a = s(0, 1), b = s(1, 2), c = s(2, 0);
      return (a >= -1e-4 && b >= -1e-4 && c >= -1e-4) || (a <= 1e-4 && b <= 1e-4 && c <= 1e-4);
    });
    let n = 0;
    for (let i = 0; i < p.n; i += 3) for (let lat = -7; lat <= 7; lat += 0.7) {
      const x = p.X[i] + Math.cos(p.H[i]) * lat, z = p.Z[i] - Math.sin(p.H[i]) * lat; n++;
      if (!covered(x, z)) holes.push([+x.toFixed(1), +z.toFixed(1)]);
    }
    // the elk's board in a banked curve to each side: its sideways axis against the slope of the asphalt under it
    const lean = [], E = __mtb._PE, draw = ENG.draw;
    for (const sg of [1, -1]) {
      let i = 0; for (let k = 0; k < p.n; k++) if (T.bank[k] * (p.K[k] * sg > 0) > T.bank[i] * (p.K[i] * sg > 0)) i = k;
      const s = i * p.ds; E.s = s; E.v = 0;
      const slope = Math.atan((T.topY(s, -0.15) - T.topY(s, -0.95)) / 0.8);
      const tilt = [];
      ENG.draw = (ms, M, ...a) => { const y = T.topY(E.s, -0.55), x = p.X[i] - Math.cos(p.H[i]) * 0.55, z = p.Z[i] + Math.sin(p.H[i]) * 0.55;
        if (M && Math.hypot(M[12] - x, M[14] - z) < 0.12 && Math.abs(M[13] - y) < 0.25) tilt.push(Math.atan2(M[1], Math.hypot(M[0], M[2]))); return draw(ms, M, ...a); };
      __test.step(1, 0, true);
      lean.push({ slope, tilt: tilt[0] });
    }
    ENG.draw = draw;
    return { n, holes: holes.length, some: holes.slice(0, 4), lean };
  });
  assert.ok(meter.from > 5 && meter.to < meter.h - 5, `the pump meter draws between ${meter.from.toFixed(0)} and ${meter.to.toFixed(0)} in a box ${meter.h} high`);
  assert.equal(pump.holes, 0, `${pump.holes} of ${pump.n} places have no ground, for example ${JSON.stringify(pump.some)}`);
  for (const l of pump.lean) assert.ok(Math.abs(l.slope) > 0.2 && Math.abs(l.tilt - l.slope) < 0.12, `the curve slopes ${l.slope.toFixed(2)}, the board ${l.tilt?.toFixed(2)}`);
  await run(() => __mtb.exit());
  await g.until(s => !s.minigame, 'the drive home');
});

test('Christmas: snow on the field round the pump track, and a dark lake outside the bird room', async () => {
  const wasOn = await run(() => { const on = ENG.xmas; if (!on) document.getElementById('xmas-btn').click(); return on; });
  await run(() => __mtb.start());
  await g.until(s => s.minigame === 'mtb', 'the drive to start');
  await run(() => __mtb._go('pump'));
  await g.step(1);
  // straight down at the grass inside the track, without the elk: snow in moonlight is blue, grass is green
  const [r, gr, b] = await run(() => {
    const y = __mtbPump.field(8, 5), gl = document.getElementById('c').getContext('webgl2'), a = new Uint8Array(40 * 40 * 4);
    window.__mtbCam = { eye: [8, y + 5, 5.5], tgt: [8, y, 5] };
    __test.step(1, 1 / 60, true);
    gl.readPixels((gl.drawingBufferWidth >> 1) - 20, (gl.drawingBufferHeight >> 1) - 20, 40, 40, gl.RGBA, gl.UNSIGNED_BYTE, a);
    window.__mtbCam = null; __mtb.exit();
    return [0, 1, 2].map(k => a.reduce((s, v, i) => i % 4 === k ? s + v : s, 0) / 1600);
  });
  assert.ok(b > gr, `the field is ${[r, gr, b].map(Math.round)} (red, green, blue)`);

  await g.until(s => !s.minigame, 'the drive home');
  await run(() => __birds.showRoom());
  await g.step(2);
  const view = await run(() => {
    const draw = ENG.draw, L = [];
    ENG.draw = (ms, M, md, ...a) => { if (md === 5 && ms.d) L.push(ms.d); return draw(ms, M, md, ...a); };
    __test.step(1, 1 / 60, true); ENG.draw = draw;
    let area = 0, light = 0;   // the brightness of everything behind the window, by size
    for (const d of L) for (let i = 0; i < d.length; i += 33) if (Math.abs(d[i] - 4000) < 2 && Math.abs(d[i + 2] - 3997.4) < 0.1) {
      const A = Math.abs((d[i + 11] - d[i]) * (d[i + 23] - d[i + 1]) - (d[i + 22] - d[i]) * (d[i + 12] - d[i + 1])) / 2;
      area += A; light += A * (d[i + 6] + d[i + 7] + d[i + 8]) / 3;
    }
    __birds.exit();
    return { area, mean: light / area };
  });
  assert.ok(view.area > 3 && view.mean < 0.3, `the view is ${view.mean.toFixed(2)} bright`);
  if (!wasOn) await run(() => document.getElementById('xmas-btn').click());
});

test('Coronet race: red buoys to port, no old wake in a new race, and a Santa belt clear of the lettering', async () => {
  const c = await g.call('coronet');
  await g.call('teleport', c.x + 20, c.z, -Math.PI / 2); await g.seconds(0.5);
  await g.call('teleport', c.x + 5, c.z, -Math.PI / 2); await g.seconds(0.5);
  await g.press('Digit1');
  await g.until(s => s.minigame === 'race', 'the race to start');
  const race = await run(() => {
    const R = __race, G = R.GATES, draw = ENG.draw;
    const colour = ms => { const d = ms.d; return d && [d[6], d[7], d[8]]; };
    const seen = { buoys: [], ferry: [] };
    // one frame seen from the boat, with everything drawn written down
    const look = () => { const L = []; ENG.draw = (ms, M, md, ...a) => { L.push([ms, M, md]); return draw(ms, M, md, ...a); }; __test.step(1, 0, true); ENG.draw = draw; return L; };
    ENG.xmas || document.getElementById('xmas-btn').click();
    const b = R.state, h = b.h, f = [Math.sin(h), Math.cos(h)], port = [f[1], -f[0]];   // looking along f with y up, port is here
    for (const [ms, M, md] of look()) {
      if (md) continue;   // the beams of light over the next gate
      const x = M[12] - G[0][0], z = M[14] - G[0][1];
      if (Math.abs(Math.hypot(x, z) - 22) < 0.1 && colour(ms)) seen.buoys.push({ side: x * port[0] + z * port[1] > 0 ? 'port' : 'starboard', c: colour(ms) });
    }
    // the ferry: anything on the hull side that lies in front of the lettering?
    const F = R.FERRIES[0]; F.x = b.x + 300; F.z = b.z + 300;
    const L = look(), at = L.findIndex(([ms, M, md]) => md === 6 && ms.d && ms.n === 12 && Math.abs(M[12] - F.x) < 30 && Math.abs(M[14] - F.z) < 30);
    const text = L[at][0].d, ship = L.slice(0, at).reverse().find(l => l[0].n > 1000)[0].d;
    const box = (d, i, n, k) => { let a = 1e9, z = -1e9; for (let j = 0; j < n; j++) { a = Math.min(a, d[(i + j) * 11 + k]); z = Math.max(z, d[(i + j) * 11 + k]); } return [a, z]; };
    const X = text[0], ty = box(text, 0, 6, 1), tz = box(text, 0, 6, 2); let over = 0;
    for (let i = 0; i < ship.length / 11; i += 3) {
      const x = box(ship, i, 3, 0), y = box(ship, i, 3, 1), z = box(ship, i, 3, 2);
      if (x[1] > X && y[0] < ty[1] - 0.05 && y[1] > ty[0] + 0.05 && z[0] < tz[1] && z[1] > tz[0]) over++;
    }
    return { ...seen, over, text: [ty, tz] };
  });
  assert.equal(race.buoys.length, 2);
  for (const { side, c } of race.buoys) assert.equal(c[0] > c[1] ? 'port' : 'starboard', side, `the ${c[0] > c[1] ? 'red' : 'green'} buoy is to ${side}`);
  assert.equal(race.over, 0, `${race.over} pieces of the ship cover the lettering`);
  const left = await run(() => { const ms = ENG.dynMesh(6), a = new Float32Array(66); ENG.updateMesh(ms, a, 6); ENG.updateMesh(ms, a, 0); return ms.n; });
  assert.equal(left, 0, 'an empty wake draws nothing');
  assert.deepEqual(g.errors, [], 'JavaScript errors');
});
