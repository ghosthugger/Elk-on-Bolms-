// The game loads, starts and can be played, on a desktop and on a phone (constitution rule 10)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

after(shutdown);

for (const phone of [false, true]) {
  test(phone ? 'phone: loads, starts and the elk runs' : 'desktop: loads, starts and the elk runs', async () => {
    const g = await openGame({ phone });
    try {
      const p = g.page;
      assert.equal(await p.textContent('#err'), '', 'the page shows an error');
      assert.equal(await p.textContent('#tot'), '25', 'the HUD apple goal');
      assert.ok(await p.isVisible('#go'), 'the start button is visible');
      await g.shot(phone ? 'phone-start-screen' : 'desktop-start-screen');

      await g.start();
      await g.seconds(1);
      const s0 = await g.state();
      assert.equal(s0.started, true);
      assert.equal(s0.got, 0);
      assert.equal(s0.police.stars, 0);

      if (phone) {
        for (const id of ['#bash', '#bellow', '#jump', '#pause-btn']) assert.ok(await p.isVisible(id), id + ' touch button is visible');
        assert.ok(!(await p.isVisible('#keys-bar')), 'the keyboard help is hidden on a phone');
        const y0 = s0.elk.y;
        await p.tap('#jump');
        await g.step(12);
        assert.ok((await g.state()).elk.y > y0 + 0.3, 'tapping Hoppa makes the elk jump');
      } else {
        await g.hold(['KeyW'], 3);
        const s1 = await g.state();
        const moved = Math.hypot(s1.elk.x - s0.elk.x, s1.elk.z - s0.elk.z);
        assert.ok(moved > 10, `the elk trotted ${moved.toFixed(1)} m in 3 s`);
      }
      await g.shot(phone ? 'phone-playing' : 'desktop-playing');
      assert.deepEqual(g.errors, [], 'JavaScript errors');
    } finally { await g.close(); }
  });
}
