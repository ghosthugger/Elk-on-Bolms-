// The start screen can be reached from the pause menu, and the run is still there afterwards.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

after(shutdown);

for (const phone of [false, true]) {
  test(`${phone ? 'phone' : 'desktop'}: pause, open the start screen, switch graphics and play on`, async () => {
    const g = await openGame({ phone, testSave: true });
    const p = g.page;
    const press = sel => phone ? p.tap(sel) : p.click(sel);
    const pause = async () => {
      if (phone) await p.tap('#pause-btn');
      else {
        // Without a mouse lock Esc pauses by itself; with one, the browser's unlock does it
        await p.evaluate(() => document.pointerLockElement && document.exitPointerLock());
        await p.waitForFunction(() => !document.pointerLockElement);
        if (!(await g.state()).paused) await p.keyboard.press('Escape');
      }
      await p.waitForSelector('#pause.on');
    };
    try {
      await g.start();
      const a = (await g.call('apples'))[0];
      await g.call('teleport', a.x, a.z);
      await g.step(5);
      const before = await g.state();
      assert.equal(before.got, 1);

      await pause();
      await g.shot(`start-screen-pause-${phone ? 'phone' : 'desktop'}`);
      await press('#to-start');
      assert.ok(await p.isVisible('#intro'));
      assert.equal(await p.isVisible('#pause'), false);
      assert.equal(await p.textContent('#go'), 'Fortsätt spela');
      assert.match(await p.textContent('#save-resume-text'), /pausad med 1 av 25/);
      await g.shot(`start-screen-${phone ? 'phone' : 'desktop'}`);

      const other = await p.evaluate(() => document.getElementById('gfxHigh').classList.contains('on') ? 'gfxLow' : 'gfxHigh');
      await press('#' + other);
      assert.ok(await p.evaluate(id => document.getElementById(id).classList.contains('on'), other));

      // The game's own keys do nothing here, and the run stands still
      for (const key of ['KeyG', 'KeyM', 'KeyW']) await p.keyboard.press(key);
      await g.seconds(1);
      const still = await g.state();
      assert.ok(still.paused);
      assert.equal(still.runT, before.runT);
      assert.ok(await p.isVisible('#intro'));

      // Esc goes back to the pause menu, not straight into the game
      await p.keyboard.press('Escape');
      assert.ok(await p.isVisible('#pause'));
      assert.equal(await p.isVisible('#intro'), false);
      assert.ok((await g.state()).paused);

      await press('#to-start');
      await press('#go');
      const on = await g.state();
      assert.equal(on.paused, false);
      assert.equal(on.got, 1);
      assert.ok(Math.hypot(on.elk.x - before.elk.x, on.elk.z - before.elk.z) < 0.02, 'the elk stands where it was');
      assert.equal(await p.isVisible('#intro'), false);
      await g.seconds(1);
      assert.ok((await g.state()).runT > before.runT, 'the clock runs again');

      // A new round from here starts at once, from zero
      await pause();
      await press('#to-start');
      await press('#save-new');
      const fresh = await g.state();
      assert.equal(fresh.paused, false);
      assert.equal(fresh.got, 0);
      assert.equal(await p.isVisible('#intro'), false);
      assert.deepEqual(g.errors, []);
    } finally { await g.close(); }
  });
}
