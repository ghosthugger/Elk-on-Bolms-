import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

after(shutdown);

test('Urban’s tractor is visible through the open gable and drives out without crossing a wall', async () => {
  const g = await openGame();
  try {
    await g.start();
    const { x, z, ux, uz, h } = await g.page.evaluate(() => {
      const { ux, uz, h } = __barn.casinoDoor;
      __barn.setSaveState(true, false);
      return { ...__barn.door, ux, uz, h };
    });
    await g.call('teleport', x + ux * 6, z + uz * 6, h + Math.PI);
    await g.seconds(2);
    assert.ok((await g.call('barn')).open);
    await g.shot('barn-open');
    await g.call('teleport', x + ux * 2, z + uz * 2, h + Math.PI);
    await g.step(3);
    assert.ok((await g.call('barn')).aboard);
    const view = await g.page.evaluate(() => __barn.doorView());
    assert.ok(view.eye[1] < (await g.page.evaluate(([x, z]) => __hAt(x, z), [x, z])) + 3.8);
    await g.shot('barn-aboard');
    await g.hold(['KeyW'], 1.5);
    const tr = await g.call('barn');
    assert.ok((tr.x - x) * ux + (tr.z - z) * uz > 3.5);
    assert.equal(await g.page.evaluate(() => __barn.doorView()), null);
    await g.shot('barn-outside');

    // At 20 fps the nose would jump from 0.9 m inside to 0.9 m outside in one frame.
    const impact = await g.page.evaluate(({ x, z, ux, uz, h }) => {
      Object.assign(__barn.tractor, { x: x - ux * 2.8 - uz * 3, z: z - uz * 2.8 + ux * 3, h, v: 36 });
      __barn.drive(0.05, 1, 0, true);
      return __barn.getSyncState();
    }, { x, z, ux, uz, h });
    assert.ok(impact.v < 0 && (impact.x - x) * ux + (impact.z - z) * uz < -1.9);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
