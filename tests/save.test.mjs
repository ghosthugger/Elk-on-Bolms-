import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown, waitForGame } from './harness.mjs';

after(shutdown);

test('phone: offline apples, Urban’s keys, manual save, resume and restart', async () => {
  const g = await openGame({ manual: true, phone: true, testSave: true });
  const p = g.page;
  const reload = async () => { await p.reload({ waitUntil: 'domcontentloaded' }); await waitForGame(p); };
  try {
    assert.equal(await p.isVisible('#mp-row'), false);
    assert.equal(await p.isVisible('#save-resume-row'), false);
    await g.start();
    for (const a of (await g.call('apples')).slice(0, 2)) {
      await g.call('teleport', a.x, a.z);
      await g.step(5);
    }
    assert.equal((await g.state()).got, 2);
    const urban = await p.evaluate(() => ({ x: __barn.urban.x, z: __barn.urban.z }));
    await g.call('teleport', urban.x + 2, urban.z);
    await g.step(3);
    assert.ok((await g.call('barn')).keys);
    await g.call('teleport', -5, 9.5, 1.2);
    await g.hold(['KeyW'], 1.2);
    await g.seconds(0.5);
    const before = await g.state();
    await p.tap('#pause-btn');
    assert.ok((await g.state()).paused);
    const stamp = (await g.call('saveState')).localSavedAt;
    await p.tap('#save-now');
    assert.ok((await g.call('saveState')).localSavedAt > stamp);
    const saved = JSON.parse((await g.call('saveState')).lastSavedJson);
    assert.ok(Math.hypot(saved.x - before.elk.x, saved.z - before.elk.z) < 0.02, JSON.stringify({ saved, before }));
    assert.match(await p.textContent('#pause-save-status'), /Sparad på denna enhet/);
    await reload();
    assert.equal(await p.isVisible('#mp-row'), false);
    assert.equal(await p.isVisible('#save-resume-row'), true);
    assert.match(await p.textContent('#save-resume-text'), /2 av 25/);
    await p.tap('#go');
    const resumed = await g.state();
    assert.equal(resumed.got, 2);
    assert.equal(resumed.runT, Math.round(before.runT));
    assert.ok(Math.hypot(resumed.elk.x - before.elk.x, resumed.elk.z - before.elk.z) < 0.02);
    assert.ok((await g.call('apples')).slice(0, 2).every(a => a.got));
    assert.ok((await g.call('barn')).keys);
    assert.ok(await p.isVisible('#stop'));
    await p.tap('#pause-btn');
    await p.tap('#restart-p');
    assert.equal((await g.call('saveState')).status, 'idle');
    await g.step(3);
    await reload();
    assert.equal(await p.isVisible('#save-resume-row'), false);
    await g.start();
    assert.equal((await g.state()).got, 0);
    assert.equal((await g.call('barn')).keys, false);
    const a = (await g.call('apples'))[0];
    await g.call('teleport', a.x, a.z);
    await g.step(2);
    await reload();
    await p.tap('#save-new');
    assert.equal(await p.isVisible('#save-resume-row'), false);
    await g.start();
    assert.equal((await g.state()).got, 0);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
