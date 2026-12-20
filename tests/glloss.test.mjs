// Phones can take the 3D graphics away (WebGL context loss). The game must freeze, say so, and continue the
// same run after the reload (constitution rule 10: it keeps working on a phone).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown, waitForGame } from './harness.mjs';

after(shutdown);

test('phone: losing the 3D graphics keeps the run and continues it after a reload', async () => {
  const g = await openGame({ phone: true });
  try {
    const p = g.page;
    await g.start();
    await g.seconds(0.5);
    const apple = (await g.call('apples'))[0];
    await g.call('teleport', apple.x, apple.z);
    await g.seconds(0.5);
    await g.call('teleport', apple.x + 6, apple.z + 4);
    await g.seconds(0.5);
    const before = await g.state();
    assert.equal(before.got, 1, 'ate one apple first');

    // Take the GPU away, the way a phone does
    const lost = await p.evaluate(() => {
      const ext = document.getElementById('c').getContext('webgl2').getExtension('WEBGL_lose_context');
      if (!ext) return false;
      window.__loseCtx = ext;
      ext.loseContext();
      return true;
    });
    assert.ok(lost, 'the browser can simulate a lost context');
    await p.waitForSelector('#gl-lost.on');
    await g.seconds(1);
    const frozen = await g.state();
    assert.equal(frozen.elk.x, before.elk.x, 'the world is frozen while the graphics are gone');
    assert.ok(await p.evaluate(() => !!sessionStorage.getItem('elkGlResume')), 'the run is kept on this device');

    // Tap the card: the page reloads, and starting again continues the same run
    await Promise.all([p.waitForEvent('load'), p.tap('#gl-reload')]);
    await waitForGame(p);
    await g.start();
    await g.seconds(0.5);
    const after = await g.state();
    assert.equal(after.got, 1, 'the eaten apple is kept');
    assert.ok(Math.hypot(after.elk.x - before.elk.x, after.elk.z - before.elk.z) < 0.5, 'the elk is back where it was');
    assert.ok(!(await p.isVisible('#gl-lost')), 'the card is gone');
    assert.deepEqual(g.errors, [], 'JavaScript errors');
  } finally { await g.close(); }
});
