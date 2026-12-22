import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

after(shutdown);

// Put the boat (with the elk in it) somewhere, hold the forward key for a while and say how far it got
async function row(g, x, z, h, secs) {
  await g.page.evaluate(([x, z, h]) => Object.assign(__boat.state, { x, z, h, v: 0, w: 0, tied: false }), [x, z, h]);
  await g.page.keyboard.down('KeyW');
  await g.seconds(secs);
  await g.page.keyboard.up('KeyW');
  return g.page.evaluate(([x, z]) => Math.hypot(__boat.state.x - x, __boat.state.z - z), [x, z]);
}

test('the bay by the start house: piers, hidden stones, hedge and the public beach', async () => {
  const g = await openGame();
  try {
    await g.start();
    await g.page.evaluate(() => document.getElementById('xmasOff').click());
    const elk = () => g.page.evaluate(() => __test.state().elk);

    // The start house has a red tile roof
    const roof = await g.page.evaluate(() => WORLD.bld.find(b => b.type === 'house' && Math.hypot(b.p[0], b.p[1]) < 12).roof);
    assert.ok(roof[0] > 1.8 * roof[1], `red roof, got ${roof}`);

    // Trees hide the public beach from the start house: every line of sight passes through at least two spruces
    const open = await g.page.evaluate(() => {
      const spruces = WORLD.extraTrees.filter(t => t[2] === 1), out = [];
      for (const [ax, az] of [[-10, 4], [-9, -3], [-4, 10]]) for (const [bx, bz] of WORLD.bay.bathers.beach) {
        const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
        const n = spruces.filter(([x, z]) => {
          const along = (x - ax) * ux + (z - az) * uz;
          return along > 0 && along < L && Math.abs((x - ax) * uz - (z - az) * ux) < 1.5;
        }).length;
        if (n < 2) out.push([ax, az, bx, bz, n]);
      }
      return out;
    });
    assert.deepEqual(open, [], 'the beach can be seen from the house');

    // The elk stands on the stone pier and on the platform beyond the other one, above the water
    for (const [x, z] of [[-70, 18.1], [-92, 35]]) {
      await g.call('teleport', x, z);
      await g.seconds(1);
      const e = await elk();
      assert.ok(e.y > 0.4, `dry at ${x}, ${z}: y = ${e.y}`);
    }
    await g.shot('bay-pier');

    // The hedge and the flagpole are solid
    const push = await g.page.evaluate(() => {
      const [fx, fz] = WORLD.bay.flagpole, [a, b] = WORLD.bay.hedge, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      const moved = (x, z, y) => { const p = __bay.pushOut(x, z, y); return Math.hypot(p[0] - x, p[1] - z); };
      return { flag: moved(fx + 0.1, fz, 0), hedge: moved(mx, mz, -50), jumped: moved(mx, mz, 50) };
    });
    assert.ok(push.flag > 0.3 && push.hedge > 0.3, JSON.stringify(push));
    assert.equal(push.jumped, 0, 'the hedge can be jumped');

    // A boat goes freely from its pole, but runs onto the stones just under the surface
    assert.equal(await g.page.evaluate(() => { const h = __boat.npcHome(); return __bay.blocked(h.x, h.z); }), false);
    const pole = await g.call('boat');
    await g.call('teleport', pole.x, pole.z);
    await g.step(2);
    assert.ok((await g.call('boat')).aboard);
    assert.match(await g.page.textContent('#msg'), /Titanic/);
    const free = await row(g, -120, 0, Math.PI, 6);
    assert.ok(free > 6, `open water: ${free} m`);
    // No shoals out in the bay: the bottom is deep everywhere well away from land (a hidden bar once lay across it at z = -64)
    const shoals = await g.page.evaluate(() => {
      const out = [];
      for (let x = -250; x <= -45; x += 3) for (let z = -90; z <= 30; z += 1) if (x < -75 || z < -45) if (__hAt(x, z) > -0.9) out.push([x, z]);
      return out;
    });
    assert.deepEqual(shoals, []);
    const across = await row(g, -120, -55, Math.PI, 12);
    assert.ok(across > 15, `out over the old bar: ${across} m`);
    const hit = await row(g, -70.5, -7, Math.PI, 6);
    assert.ok(hit < 5, `stopped by the stone: ${hit} m`);
    assert.match(await g.page.textContent('#msg'), /sten/);
    await g.shot('bay-hidden-stone');
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('villagers walk down to the public beach, swim and go home, and a calm elk is left alone', async () => {
  const g = await openGame();
  try {
    await g.start();
    await g.page.evaluate(() => document.getElementById('xmasOff').click());
    await g.call('teleport', -40, 34);
    await g.seconds(1);
    await g.shot('bay-beach');
    const seen = await g.page.evaluate(() => {
      const r = { swam: false, left: false, back: false, jump: 0 };
      const elk = { x: -40, z: 34 };
      for (let i = 0; i < 20 * 900; i++) {
        const was = __bay.swimmers.map(p => [p.here, p.x, p.z]);
        __bay.update(0.05, elk, true);
        __bay.swimmers.forEach((p, k) => {
          if (p.here && __bay.swims(p)) r.swam = true;
          if (was[k][0] && !p.here) r.left = true;
          if (was[k][0] && p.here) r.jump = Math.max(r.jump, Math.hypot(p.x - was[k][1], p.z - was[k][2]));
        });
        if (r.left) { elk.x = 200; elk.z = 200; }
        if (r.left && __bay.swimmers.every(p => !p.here)) r.empty = true;
        if (r.left && __bay.swimmers.some((p, k) => !was[k][0] && p.here)) r.back = true;
      }
      return r;
    });
    assert.ok(seen.swam && seen.left && seen.back, JSON.stringify(seen));
    assert.ok(seen.jump < 0.2, 'they walk and swim, never jump');
    await g.seconds(5);
    const s = await g.page.evaluate(() => __test.state());
    assert.equal(s.police.heat, 0);
    assert.equal(s.police.stars, 0);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
