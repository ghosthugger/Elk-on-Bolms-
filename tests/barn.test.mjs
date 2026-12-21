import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

after(shutdown);

test('Urban’s tractor is visible through the open gable and drives out without crossing a wall', async () => {
  const g = await openGame();
  try {
    await g.start();
    const { x, z, ux, uz, h } = await g.page.evaluate(() => {
      document.getElementById('xmasOff').click();
      return __barn.door;
    });
    const urban = await g.page.evaluate(() => [__barn.urban.x, __barn.urban.z]);
    await g.call('teleport', ...urban);
    await g.step(5);
    assert.ok((await g.call('barn')).keys);
    await g.call('teleport', x + ux * 6, z + uz * 6, h + Math.PI);
    await g.seconds(2);
    assert.ok((await g.call('barn')).open);
    await g.shot('barn-open');
    // Compare the actual doorway pixels against the same view with the tractor out of sight.
    const visible = await g.page.evaluate(() => {
      const gl = document.getElementById('c').getContext('webgl2');
      const w = Math.floor(gl.drawingBufferWidth / 8), h = Math.floor(gl.drawingBufferHeight / 8);
      function doorway() {
        __test.step(1, 0, true);
        const rgba = new Uint8Array(w * h * 4);
        gl.readPixels(Math.floor(3.5 * w), Math.floor(3.5 * h), w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
        return rgba;
      }
      const tr = __barn.tractor, draw = __barn.draw;
      const full = doorway();
      // Keep the shadow pass and simulation unchanged: a shadow alone must not pass.
      __barn.draw = (eye, shadow) => {
        if (shadow) return draw(eye, shadow);
        const parked = tr.x;
        tr.x = eye[0] + 1000;
        try { draw(eye, shadow); } finally { tr.x = parked; }
      };
      const empty = doorway();
      __barn.draw = draw;
      let changed = 0;
      for (let i = 0; i < full.length; i += 4) {
        if (Math.abs(full[i] - empty[i]) + Math.abs(full[i + 1] - empty[i + 1]) +
            Math.abs(full[i + 2] - empty[i + 2]) > 60) changed++;
      }
      return changed / (w * h);
    });
    assert.ok(visible > 0.02, `tractor visible in ${(visible * 100).toFixed(2)}% of the doorway crop`);
    await g.page.keyboard.down('KeyW');
    await g.until(s => (s.elk.x - x) * ux + (s.elk.z - z) * uz < 0, 'the elk to cross the threshold');
    assert.equal((await g.call('barn')).aboard, false, 'entered on foot before boarding');
    await g.shot('barn-enter');
    await g.step(12);
    await g.page.keyboard.up('KeyW');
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
