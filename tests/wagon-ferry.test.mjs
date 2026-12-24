// Getting on and off the farmers' hay wagons and the Bolmsöleden ferry the way a player does it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

let g;
before(async () => { g = await openGame(); await g.start(); await g.seconds(0.5); });
after(async () => { if (g) await g.close(); await shutdown(); });

// Put the elk beside or on the first wagon. u is across the wagon (right is negative), v is along it.
const atWagon = (u, v, { onBed = false, turn = 0 } = {}) => g.page.evaluate(([u, v, onBed, turn]) => {
  const t = window.__farm.tractors[0], c = Math.cos(t.wh), s = Math.sin(t.wh);
  for (const o of window.__farm.tractors) { o.boardCd = 0; o.left = false; o.rider = false; o.greeted = false; o.hold = 0; o.wait = 0; o.holdCd = 99; }
  if (!onBed) t.wait = 20;
  window.__test.teleport(t.wx + u * c + v * s, t.wz - u * s + v * c, t.wh + turn);
  if (onBed) window.__elk.y = Math.max(window.__hAt(t.wx, t.wz), 0) + 1.3;
}, [u, v, onBed, turn]);
const riding = () => g.page.evaluate(() => window.__farm.tractors.some(t => t.rider));

test('wagon: jumping gets the elk off a moving wagon', async () => {
  await atWagon(0, -1.6, { onBed: true });
  await g.seconds(0.5);
  assert.ok(await riding(), 'the elk rides along first');
  await g.press('Space');
  await g.seconds(1.5);
  assert.equal(await riding(), false, 'the elk is off after a jump');
});

test('wagon: the elk stays aboard when it walks up from the front, W still held', async () => {
  await atWagon(-1.9, 2.2, { turn: Math.PI });
  const slips = await g.page.evaluate(() => {
    const t = window.__farm.tractors[0], e = window.__elk, along = () => (e.x - t.wx) * Math.sin(t.wh) + (e.z - t.wz) * Math.cos(t.wh);
    for (const code of ['AltLeft', 'KeyW']) window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
    let aboard = false, slips = 0, last = 0;
    for (let i = 0; i < 180; i++) {
      window.__test.step(1);
      if (aboard && (!t.rider || Math.abs(along() - last) > 0.5)) slips++;   // off, or snapped back into place
      aboard ||= !!t.rider; last = along();
      if (i === 60) t.wait = 0;                                              // and off we go
    }
    for (const code of ['AltLeft', 'KeyW']) window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
    return aboard ? slips : 'never aboard';
  });
  assert.equal(slips, 0);
});

test('wagon: galloping past a stopped wagon does not pull the elk aboard', async () => {
  await atWagon(-3, -14);
  await g.page.keyboard.down('ShiftLeft'); await g.page.keyboard.down('KeyW');
  let pulled = false;
  for (let i = 0; i < 24; i++) { await g.step(5); pulled ||= await riding(); }
  await g.page.keyboard.up('KeyW'); await g.page.keyboard.up('ShiftLeft');
  assert.equal(pulled, false);
});

test('wagon: after jumping off, the elk stays off until it has been away or jumps on again', async () => {
  await atWagon(0, -1.6, { onBed: true });
  await g.page.evaluate(() => { window.__farm.tractors[0].wait = 30; });
  await g.seconds(0.3);
  await g.press('Space');
  await g.seconds(5);
  assert.equal(await riding(), false, 'not pulled back while it stands beside the wagon');
  await g.press('Space');
  await g.seconds(1);
  assert.ok(await riding(), 'a new jump takes it aboard');
});

test('wagon: a stopped wagon is solid for an elk that gallops into its side', async () => {
  await atWagon(-9, 0.5, { turn: Math.PI / 2 });
  await g.call('face', (await g.state()).elk.h);
  await g.hold(['ShiftLeft', 'KeyW'], 1);
  const u = await g.page.evaluate(() => { const t = window.__farm.tractors[0], e = window.__elk; return (e.x - t.wx) * Math.cos(t.wh) - (e.z - t.wz) * Math.sin(t.wh); });
  assert.ok(u < -1.3, `stopped at the side (${u.toFixed(1)} m from the middle)`);
});

test('wagon: when it starts, it leaves an elk behind that stands in its way', async () => {
  // beside the drawbar, in front of the bed, and out in the road in front of the tractor
  for (const [u, v] of [[-0.6, 3.3], [0.9, 2.9], [0.2, 11]]) {
    await atWagon(u, v);
    const moved = await g.page.evaluate(() => {
      const t = window.__farm.tractors[0], e = window.__elk, x = e.x, z = e.z;
      t.wait = 0; t.hold = 0; t.boardCd = 9;
      const from = [t.wx, t.wz];
      window.__test.step(180);
      return { elk: Math.hypot(e.x - x, e.z - z), wagon: Math.hypot(t.wx - from[0], t.wz - from[1]) };
    });
    assert.ok(moved.wagon > 20, 'the wagon drives on');
    assert.ok(moved.elk < 3, `${u}, ${v}: the elk is moved ${moved.elk.toFixed(1)} m`);
  }
});

test('wagon: on the Tannåker bridge it stands on the roadway and is solid', async () => {
  const r = await g.page.evaluate(() => {
    const F = window.__farm, t = F.tractors[0], d = F.decks[Math.floor(F.decks.length / 4)], T = window.__test;
    const x = d.startX, z = d.startZ;
    let best = Infinity, at = 0;
    for (let m = 0; m < F.total; m += 2) { const [a, b] = F.roadAhead({ d: m, dir: 1 }, 0), q = Math.hypot(a - x, b - z); if (q < best) { best = q; at = m; } }
    for (const o of F.tractors) { o.boardCd = 9; o.holdCd = 99; o.hold = 0; o.wait = 60; }
    Object.assign(t, { d: at, dir: 1 });
    T.step(1);
    const bed = F.deckAt(t.wx, t.wz, 9), roadway = d.yStart;
    const [px, pz] = F.pushOut(t.wx + 0.5, t.wz, roadway);
    return { best, bed: bed.y - roadway, out: Math.hypot(px - t.wx, pz - t.wz) };
  });
  assert.ok(r.best < 3, 'the tractor is on the bridge');
  assert.ok(Math.abs(r.bed - 1.3) < 0.35, `the bed is ${r.bed.toFixed(2)} m above the roadway`);
  assert.ok(r.out > 1.4, 'the wagon is solid');
});

test('wagon: at both ends of the route the farmer drives round in a loop, with the elk still aboard', async () => {
  for (const end of [0, 1]) {
    const r = await g.page.evaluate(end => {
      const t = window.__farm.tractors[0], e = window.__elk, T = window.__test;
      for (const o of window.__farm.tractors) { o.hold = 0; o.holdCd = 99; o.rider = false; o.boardCd = 99; }
      Object.assign(t, { dir: end ? 1 : -1, d: end ? window.__farm.total - 40 : 40, wait: 0, boardCd: 0, left: false });
      T.step(1);
      T.teleport(t.wx - 1.6 * Math.sin(t.wh), t.wz - 1.6 * Math.cos(t.wh), t.wh);
      e.y = Math.max(window.__hAt(t.wx, t.wz), 0) + 1.3;
      const out = { jump: 0, turn: 0, apart: [99, 0], hits: 0, rode: 0, from: [t.x, t.z] };
      const wrap = a => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
      for (let i = 0, was = null; i < 22 * 30; i++) {
        T.step(1); t.holdCd = 99;
        const now = [e.x, e.z, t.wh], d = Math.hypot(t.x - t.wx, t.z - t.wz);
        if (was) { out.jump = Math.max(out.jump, Math.hypot(now[0] - was[0], now[1] - was[1])); out.turn = Math.max(out.turn, wrap(now[2] - was[2])); }
        out.apart = [Math.min(out.apart[0], d), Math.max(out.apart[1], d)];
        for (const [x, z] of [[t.x, t.z], [t.wx, t.wz]]) for (const b of T.buildings(x, z, 30)) {
          const dx = x - b.x, dz = z - b.z;
          if (Math.abs(dx * b.c + dz * b.s) < b.hw + 0.4 && Math.abs(dz * b.c - dx * b.s) < b.hd + 0.4) out.hits++;
        }
        if (t.rider) out.rode++;
        was = now;
      }
      out.left = Math.hypot(t.x - out.from[0], t.z - out.from[1]);
      return out;
    }, end);
    assert.ok(r.jump < 0.7, `the elk moves ${r.jump.toFixed(1)} m in one frame`);
    assert.ok(r.turn < 0.1, `the wagon turns ${r.turn.toFixed(2)} rad in one frame`);
    assert.ok(r.apart[0] > 3.5 && r.apart[1] < 6.5, `tractor and wagon are ${r.apart} m apart`);
    assert.equal(r.hits, 0, 'clear of the houses');
    assert.ok(r.rode > 600, 'the elk rides along all the time');
  }
});

test("Urban's tractor stops at trees and at the farmers' wagons, and does not count as a wagon ride", async () => {
  const r = await g.page.evaluate(() => {
    const tr = window.__barn.tractor, t = window.__farm.tractors[0], e = window.__elk;
    t.wait = 60; t.rider = false;
    // from (x, z) towards the target 12 m ahead: how close does the tractor come?
    const drive = (x, z, at) => {
      const h = Math.atan2(at[0] - x, at[1] - z);
      Object.assign(tr, { x, z, h, v: 0, steer: 0 });
      let near = 99;
      for (let i = 0; i < 90; i++) { window.__barn.drive(1 / 30, 1, 0, false); near = Math.min(near, Math.hypot(tr.x - at[0], tr.z - at[1])); }
      return near;
    };
    // a tree standing free on level ground near the elk
    const near = (x, z) => window.__str.treesNear(x, z);
    let tree = null;
    for (let r = 20; r < 90 && !tree; r += 6) for (let a = 0; a < 6.2 && !tree; a += 0.3) {
      tree = near(e.x + r * Math.cos(a), e.z + r * Math.sin(a)).find(([x, z]) => near(x, z - 6).filter(t => Math.abs(t[0] - x) < 2.5 && t[1] < z).length === 0 &&
        near(x, z - 12).filter(t => Math.abs(t[0] - x) < 2.5).length === 0);
    }
    const nearTree = drive(tree[0], tree[1] - 12, tree);
    const c = Math.cos(t.wh), s = Math.sin(t.wh);
    const nearWagon = drive(t.wx - 9 * c, t.wz + 9 * s, [t.wx, t.wz]);
    // aboard Urban's tractor, right on top of the wagon bed
    window.__barn.tractor.aboard = true;
    Object.assign(tr, { x: t.wx - 1.6 * s, z: t.wz - 1.6 * c, h: t.wh, v: 0 });
    window.__test.step(3);
    const rider = !!t.rider;
    window.__barn.leave(e); window.__barn.toBarn?.();
    return { nearTree, nearWagon, rider };
  });
  assert.ok(r.nearTree > 1.5, `the trunk stops it (${r.nearTree.toFixed(1)} m)`);
  assert.ok(r.nearWagon > 2, `the wagon stops it (${r.nearWagon.toFixed(1)} m)`);
  assert.equal(r.rider, false);
});

for (const [side, dock, landing] of [['Bolmsö', 'a', 'landingA'], ['Sunnaryd', 'b', 'landingB']]) {
  test(`ferry: the elk trots from the road in ${side} out on the pier without jumping, and sees the hint`, async () => {
    const h = await g.page.evaluate(([dock, landing]) => {
      const F = window.__ferryRun.F, [lx, lz] = F[landing], [dx, dz] = F[dock];
      const h = Math.atan2(dx - lx, dz - lz);
      window.__test.teleport(lx - Math.sin(h) * 25, lz - Math.cos(h) * 25, h);
      return h;
    }, [dock, landing]);
    await g.page.evaluate(b => Object.assign(window.__ferryRun.st, { s: b ? window.__ferryRun.LEN : 0, dir: b ? -1 : 1, v: 0, wait: 60 }), dock === 'b');
    await g.call('face', h);
    let hint = '', swam = false;
    await g.page.keyboard.down('KeyW');
    for (let i = 0; i < 26; i++) {
      await g.step(15);
      swam ||= (await g.state()).elk.swim;
      hint ||= (await g.call('guide')).prox;
    }
    await g.page.keyboard.up('KeyW');
    assert.equal(swam, false, 'the elk never swims');
    assert.ok((await g.state()).elk.y > 0.7, 'the elk stands on the pier');
    assert.match(hint, side === 'Bolmsö' ? /Färjeläget.*Sunnaryd/ : /Färjeläget.*Bolmsö$/);
  });
}

test('ferry: without the ferry the pier says so, with a red light instead of the green one', async () => {
  const at = away => g.page.evaluate(away => {
    const f = window.__ferryRun, F = f.F, [x, z] = F.waitA;
    Object.assign(f.st, { s: away ? f.LEN : 0, dir: away ? -1 : 1, v: 0, wait: 60 });
    window.__test.teleport(x, z, F.ry); window.__elk.y = 0.9;
    window.__test.step(15);
    return { hint: window.__test.guide().prox, light: f.light(F.a) };
  }, away);
  const there = await at(false), away = await at(true);
  assert.match(there.hint, /Gå ut på bildäcket till Sunnaryd/); assert.equal(there.light, 'green');
  assert.match(away.hint, /Färjan är ute/); assert.equal(away.light, 'red');
});

test("ferry: the elk can walk neither through the cabin nor through the ship's sides", async () => {
  const cross = (lat, side) => g.page.evaluate(async ([lat, side]) => {
    const f = window.__ferryRun, F = f.F, s = Math.sin(F.ry), c = Math.cos(F.ry), e = window.__elk;
    Object.assign(f.st, { s: 0, dir: 1, v: 0, wait: 60 });
    window.__test.step(1);
    window.__test.teleport(f.st.x + lat * c, f.st.z - lat * s, F.ry + side * Math.PI / 2);
    e.y = F.deckY;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', bubbles: true }));
    window.__test.step(90);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', bubbles: true }));
    return { lat: (e.x - f.st.x) * c - (e.z - f.st.z) * s, y: e.y - F.deckY };
  }, [lat, side]);
  const cabin = await cross(-2, 1), rail = await cross(0, -1);
  assert.ok(cabin.lat < 2.4 && Math.abs(cabin.y) < 0.2, `the cabin stops it (${cabin.lat.toFixed(1)} m)`);
  assert.ok(rail.lat > -4.7 && Math.abs(rail.y) < 0.2, `the side stops it (${rail.lat.toFixed(1)} m)`);
});

test("ferry: the elk's head stays out of the cabin, and an elk that swims goes round the hull and the pier", async () => {
  const r = await g.page.evaluate(() => {
    const f = window.__ferryRun, F = f.F, T = window.__test, e = window.__elk, s = Math.sin(F.ry), c = Math.cos(F.ry);
    const key = down => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code: 'KeyW', bubbles: true }));
    const lat = () => (e.x - f.st.x) * c - (e.z - f.st.z) * s, along = () => (e.x - f.st.x) * s + (e.z - f.st.z) * c;
    // from (across, along) in the ferry's frame, facing heading h: the elk's middle after n frames with W held
    const go = (u, v, h, y, n) => {
      Object.assign(f.st, { s: 0, dir: 1, v: 0, wait: 60 }); T.step(1);
      T.teleport(f.st.x + u * c + v * s, f.st.z - u * s + v * c, h); if (y != null) e.y = y;
      key(true); let least = 99;
      for (let i = 0; i < n; i++) { T.step(1); least = Math.min(least, Math.abs(lat())); }
      key(false);
      return { lat: lat(), along: along(), least, swim: e.swim };
    };
    const cabin = go(-2, 0, F.ry + Math.PI / 2, F.deckY, 90);
    const hull = go(-14, 0, F.ry + Math.PI / 2, null, 360);
    const [lx, lz] = F.landingA, [dx, dz] = F.a, L = Math.hypot(dx - lx, dz - lz), P = [lx + (dx - lx) / L * 26, lz + (dz - lz) / L * 26];
    const pierAlong = (P[0] - f.st.x) * s + (P[1] - f.st.z) * c;
    const pier = go(-13, pierAlong, F.ry + Math.PI / 2, null, 360);
    return { cabin, hull, pier };
  });
  assert.ok(r.cabin.lat + 1.9 < 2.75, `the head stops at the cabin wall (${(r.cabin.lat + 1.9).toFixed(1)} m)`);
  assert.ok(r.hull.swim && r.hull.least > 5.2, `the hull stops a swimming elk (${r.hull.least.toFixed(1)} m from the middle)`);
  assert.ok(r.pier.swim && r.pier.least > 4.1, `so does the pier (${r.pier.least.toFixed(1)} m from the middle)`);
});

test('ferry: the camera keeps the elk in view beside the cabin, and Titanic is pushed aside', async () => {
  const r = await g.page.evaluate(() => {
    const f = window.__ferryRun, F = f.F, T = window.__test, s = Math.sin(F.ry), c = Math.cos(F.ry);
    Object.assign(f.st, { s: 0, dir: 1, v: 0, wait: 60 }); T.step(1);
    T.teleport(f.st.x - 3 * c, f.st.z + 3 * s, F.ry - Math.PI / 2); window.__elk.y = F.deckY;   // by the port side, looking out
    T.step(60);
    const eye = T.eye(), lat = (eye[0] - f.st.x) * c - (eye[2] - f.st.z) * s;
    const b = window.__boat.state;
    window.__boat.reset(); b.tied = false; b.x = f.st.x; b.z = f.st.z;
    T.step(5);
    const boat = Math.max(Math.abs((b.x - f.st.x) * c - (b.z - f.st.z) * s) - 5.3, Math.abs((b.x - f.st.x) * s + (b.z - f.st.z) * c) - 14);
    window.__boat.reset();
    return { lat, boat };
  });
  assert.ok(r.lat < 2.5, `the camera is in front of the cabin wall (${r.lat.toFixed(1)} m)`);
  assert.ok(r.boat > 0.9, `Titanic is beside the hull (${r.boat.toFixed(1)} m)`);
});
