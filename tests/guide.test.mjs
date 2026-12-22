import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown, waitForGame } from './harness.mjs';

after(shutdown);

for (const phone of [false, true]) test((phone ? 'phone' : 'desktop') + ': family tips, checklist, map and saved discoveries', async () => {
  const g = await openGame({ phone, testSave: true });
  const p = g.page;
  const guide = () => g.call('guide');
  const tap = selector => phone ? p.tap(selector) : p.click(selector);
  const playing = async () => {
    assert.equal((await guide()).open, false);
    assert.equal((await g.state()).paused, false);
    assert.equal(await p.isVisible('#pause'), false);
  };
  p.setDefaultTimeout(15000);
  try {
    assert.equal(await p.locator('#intro li:not(.hs li)').count(), 3);
    await g.start();
    const lisa = (await g.call('family')).find(a => a.name === 'Lisa');
    await g.call('teleport', lisa.x - 2, lisa.z);
    await g.step(2);
    assert.equal((await guide()).tips.svamp, 'Lisa');
    assert.ok(await p.isVisible('#guide-btn.news'));
    await tap('#guide-btn');
    assert.equal((await guide()).count, 12);
    assert.equal(await p.locator('#guide-panel article').count(), 12);
    assert.match(await p.textContent('[data-id="svamp"]'), /Tips från Lisa/);
    assert.equal(await p.isVisible('#guide-btn.news'), false);
    assert.ok(await p.locator('#guide-panel').evaluate(el => el.scrollWidth <= el.clientWidth));
    await g.press('Escape');
    await playing();
    await g.press('KeyG');
    assert.ok((await guide()).open);
    await g.press('KeyG');
    await playing();
    if (!phone) {
      await p.click('#c', { position: { x: 470, y: 330 } });
      await p.waitForFunction(() => !!document.pointerLockElement);
      await p.evaluate(() => {
        for (const code of ['KeyG', 'Escape']) window.dispatchEvent(new KeyboardEvent('keydown', { code }));
      });
      await p.waitForFunction(() => !document.pointerLockElement);
      await playing();
      await g.press('Escape');
    } else await tap('#pause-btn');
    assert.ok(await p.isVisible('#pause'));
    await tap('#guide-pause-btn');
    await tap('#guide-close');
    assert.ok(await p.isVisible('#pause'), 'the guide leads back to the pause menu');
    await tap('#resume');
    await playing();

    await g.press('KeyG');
    await tap('[data-id="race"] button:first-child');
    assert.equal((await guide()).waypoint, 'race');
    assert.match(await p.textContent('#guide-wp'), /Coronetracet · \d+ m N /);
    await g.step(1, 1 / 60, true);
    await tap('#guide-wp');
    assert.equal((await guide()).waypoint, null);
    assert.equal(await p.isVisible('#guide-wp'), false);
    await g.press('KeyG');
    await tap('[data-id="casino"] button:last-child');
    assert.ok(await p.isVisible('#mm.big'));
    assert.equal((await guide()).waypoint, 'casino');
    assert.ok(await p.isVisible('#guide-wp'));
    await g.step(1, 1 / 60, true);
    await tap('#mm');
    assert.equal((await guide()).mapTip, 'casino');
    assert.match(await p.textContent('#guide-map-tip'), /Ladcasinot/);
    await g.press('Escape');
    assert.ok(await p.isVisible('#mm.big'));
    assert.equal(await p.isVisible('#guide-map-tip'), false);
    await tap('#mm');
    await tap('#guide-route');
    assert.equal(await p.isVisible('#mm.big'), false);
    assert.equal((await guide()).waypoint, 'casino');
    await playing();

    await g.press('KeyM');
    const empty = { position: { x: 20, y: 25 } };
    if (phone) await p.tap('#mm', empty); else await p.click('#mm', empty);
    assert.equal(await p.isVisible('#mm.big'), false);
    const d = await g.call('casinoDoor');
    await g.call('teleport', d.x - 12 * d.ux, d.z - 12 * d.uz, d.h);
    await g.hold(['KeyW'], 0.3);
    assert.equal((await guide()).waypoint, null);
    assert.match((await guide()).prox, /Dörren mot vägen/);
    assert.ok(await p.isVisible('#guide-prox'));
    await tap('#guide-btn');
    assert.equal(await p.isVisible('#guide-prox'), false);
    await tap('#guide-close');
    await g.call('teleport', d.x - 2 * d.ux, d.z - 2 * d.uz, d.h);
    await g.step(2);
    assert.equal((await g.state()).asking, true);
    assert.equal((await guide()).prox, '');
    await g.press('Digit1');
    assert.ok((await guide()).done.includes('casino'));
    await g.press('Escape');
    const boat = await g.call('boat');
    await g.call('teleport', boat.x, boat.z);
    await g.step(4);
    assert.ok((await guide()).done.includes('boat'));
    assert.equal((await guide()).prox, '');
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 240000 });
    await waitForGame(p);
    await g.start();
    await g.press('KeyG');
    assert.match(await p.textContent('[data-id="boat"]'), /Klart ✓/);
    assert.match(await p.textContent('[data-id="casino"]'), /Klart ✓/);
    assert.equal(await p.textContent('#guide-count'), '2/12');
    await g.press('Escape');
    // Decline Oskar so canInvite() is false, then greet Åsa (regression: tips[a.name] is an object, not an array)
    const fam = await g.call('family');
    const oskar = fam.find(a => a.name === 'Oskar');
    const asa = fam.find(a => a.name === 'Åsa');
    if (oskar && asa) {
      await g.call('teleport', oskar.x - 2, oskar.z);
      await g.step(2);
      if ((await g.state()).asking) await g.press('Digit2');
      await g.seconds(9);   // let family global talk cooldown expire
      const asaNow = (await g.call('family')).find(a => a.name === 'Åsa');
      await g.call('teleport', asaNow.x - 2, asaNow.z);
      await g.step(4);
      assert.equal(await p.textContent('#err'), '', 'no runtime error when greeting Åsa during Oskar cooldown');
    }
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
