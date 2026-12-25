import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

after(shutdown);

const KNOT = 0.5144;
const ryds = g => g.call('ryds');
const msg = g => g.page.textContent('#msg');
async function board(g) {
  const b = await ryds(g);
  await g.call('teleport', b.x, b.z);
  await g.step(3);
  assert.ok((await ryds(g)).aboard, 'the elk climbs in');
  return b;
}
// Put the boat, with the elk in it, somewhere else
const put = (g, at) => g.page.evaluate(at => { Object.assign(__ryds.state, { v: 0, w: 0, landT: 0, ...at }); }, at);
const pull = async g => { await g.press('KeyF'); await g.seconds(2.7); };

test('the Ryds 460: row out, pull the starting rope and drive in 20 knots', async () => {
  const g = await openGame();
  try {
    await g.start();
    await g.page.evaluate(() => document.getElementById('xmasOff').click());
    const start = await board(g);
    assert.ok(Math.hypot(start.x, start.z) < 60, 'it lies in front of the start house');
    assert.match(await msg(g), /Ryds 460/);
    assert.ok((await g.call('guide')).done.includes('ryds'));
    assert.match(await g.page.innerText('#keys-bar'), /startsnöret/);

    // By the shore the rope does nothing
    for (let i = 0; i < 4; i++) await pull(g);
    let b = await ryds(g);
    assert.equal(b.engine, false);
    assert.equal(b.pulls, 0);
    assert.match(await msg(g), /För grunt.*\d+ meter/);

    // Rowing straight out from the mooring, slowly, for about 50 metres
    let rowed = 0, top = 0;
    await g.page.keyboard.down('KeyW');
    for (let s = 0; s < 60 && (await ryds(g)).land < 50; s++) { await g.seconds(1); top = Math.max(top, (await ryds(g)).v); }
    await g.page.keyboard.up('KeyW');
    b = await ryds(g);
    rowed = Math.hypot(b.x - start.x, b.z - start.z);
    assert.ok(rowed > 40 && rowed < 60, `rowed ${rowed.toFixed(0)} m`);
    assert.ok(top < 5 * KNOT, `rowing at ${(top / KNOT).toFixed(1)} knots`);
    assert.match(await msg(g), /djupt nog/);

    // A cold motor needs three pulls
    await pull(g); await pull(g);
    assert.equal((await ryds(g)).engine, false);
    assert.equal((await ryds(g)).pulls, 2);
    await g.press('KeyF'); await g.step(28);
    await g.shot('ryds-starting-rope');
    await g.seconds(2);
    assert.equal((await ryds(g)).engine, true);

    await g.hold(['KeyW'], 8);
    b = await ryds(g);
    assert.ok(Math.abs(b.v / KNOT - 20) < 0.5, `${(b.v / KNOT).toFixed(1)} knots`);
    await g.page.keyboard.down('KeyW');
    const h = b.h;
    await g.hold(['KeyD'], 1);
    b = await ryds(g);
    assert.ok(h - b.h > 0.3, 'D turns to starboard');
    await g.shot('ryds-20-knots');

    // Straight towards the shore: the motor stops in the shallows, and the land stops the boat
    await put(g, { x: -120, z: 6.3, h: 98 * Math.PI / 180, v: 10 });
    await g.seconds(30);
    await g.page.keyboard.up('KeyW');
    b = await ryds(g);
    assert.equal(b.engine, false);
    assert.ok(await g.page.evaluate(() => __hAt(__ryds.state.x, __ryds.state.z)) < 0, 'afloat');

    // Out of it at the mooring, it ties up again
    await put(g, { x: start.x - 4, z: start.z, h: start.h });
    await g.press('Space');
    assert.equal((await ryds(g)).aboard, false);
    await g.seconds(15);
    assert.equal((await ryds(g)).tied, true);

    // A warm motor starts on the first pull
    await g.call('teleport', start.x + 12, start.z);
    await g.seconds(1);
    await board(g);
    await put(g, { x: -120, z: 0 });
    await g.step(20);
    await pull(g);
    assert.equal((await ryds(g)).engine, true);

    // Left out on the lake for an hour, Gösta takes it home when the elk is somewhere else
    await g.press('Space');
    await g.call('teleport', 0, 20);
    await g.step(5);
    assert.equal((await ryds(g)).tied, false);
    await g.page.evaluate(() => { __ryds.state.left -= 3600; });
    await g.step(2);
    assert.equal((await ryds(g)).tied, true);
    const s = await g.state();
    assert.equal(s.police.heat, 0, 'a boat trip is no mischief');
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('on a phone the ram button pulls the starting rope', async () => {
  const g = await openGame({ phone: true });
  try {
    await g.start();
    assert.equal(await g.page.textContent('#bash'), 'Stånga');
    await board(g);
    await g.step(2);
    assert.equal(await g.page.textContent('#bash'), 'Starta');
    await put(g, { x: -120, z: 0 });
    await g.step(20);
    for (let i = 0; i < 3; i++) { await g.page.tap('#bash'); await g.seconds(2.7); }
    assert.equal((await ryds(g)).engine, true);
    assert.equal(await g.page.textContent('#bash'), 'Stånga');
    await g.shot('ryds-phone');
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
