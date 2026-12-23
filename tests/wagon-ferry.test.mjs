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
  for (const o of window.__farm.tractors) { o.boardCd = 0; o.rider = false; o.greeted = false; o.hold = 0; o.wait = 0; o.holdCd = 99; }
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
