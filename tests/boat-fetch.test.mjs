import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

after(shutdown);

const home = g => g.page.evaluate(() => __boat.home());
const gosta = g => g.page.evaluate(() => {
  const a = __fam.people.find(p => p.name === 'Gösta');
  return { x: a.x, z: a.z, act: a.act, fetching: !!a.fetching };
});
// Leave the boat untied out in the bay, 40 m south of its pole (open water all the way back).
const leaveOut = g => g.page.evaluate(() => {
  const hm = __boat.npcHome();
  Object.assign(__boat.state, { x: hm.x, z: hm.z - 40, h: 0, v: 0, w: 0, tied: false, tieBack: false });
  return [__boat.state.x, __boat.state.z];
});

test('Gösta takes the wooden boat back to its pole when it has been left out for an hour', async () => {
  const g = await openGame();
  try {
    await g.start();
    const out = await leaveOut(g);
    await g.call('teleport', out[0] + 8, out[1]);
    await g.step(1);
    assert.equal(await home(g), false);
    await g.page.evaluate(() => { __boatFetch.state.idle = __boatFetch.WAIT - 1; });
    await g.seconds(0.5);
    assert.equal((await gosta(g)).fetching, false, 'not before the hour is up');
    await g.seconds(1);
    const inBoat = await gosta(g);
    assert.ok(inBoat.fetching && inBoat.act === 'boat', 'Gösta is in the boat');
    assert.ok(await g.page.evaluate(() => __boat.npc));
    assert.match(await g.page.textContent('#msg'), /Gösta/);
    const b = await g.call('boat');
    assert.ok(Math.hypot(inBoat.x - b.x, inBoat.z - b.z) < 3, 'sitting in the stern');
    // The elk cannot take the boat from him.
    await g.call('teleport', b.x, b.z);
    await g.step(2);
    assert.equal((await g.call('boat')).aboard, false);
    await g.shot('gosta-fetches-boat');
    for (let i = 0; i < 120 && !(await home(g)); i++) await g.seconds(1);
    assert.ok(await home(g), 'Gösta moored the boat at the pole');
    const after = await gosta(g);
    assert.equal(after.fetching, false, 'Gösta is ashore again');
    assert.notEqual(after.act, 'boat');

    // Far from the elk the boat is simply back at its pole the next time you look.
    await g.seconds(8);
    await leaveOut(g);
    await g.call('teleport', out[0] + 300, out[1] + 300);
    await g.page.evaluate(() => { __boatFetch.state.idle = __boatFetch.WAIT; });
    await g.step(2);
    assert.ok(await g.page.evaluate(() => __boat.state.tied));
    assert.equal((await gosta(g)).fetching, false);
    assert.match(await g.page.textContent('#msg'), /förtöjt den vid pålen/);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
