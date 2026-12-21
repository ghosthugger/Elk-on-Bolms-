// The minigames' own text: the race's arrow stays behind the speech bubble,
// the bird contest's score line has no orphan separator and its messages are
// readable over the binocular mask, and the casino invitation says "om".
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

after(shutdown);

async function startRace(g) {
  const c = await g.call('coronet');
  await g.call('teleport', c.x + 20, c.z, -Math.PI / 2);
  await g.seconds(0.5);
  await g.call('teleport', c.x + 5, c.z, -Math.PI / 2);
  await g.seconds(0.5);
  assert.equal((await g.state()).asking, true, 'the start card is up');
  await g.press('Digit1');
  await g.until(s => s.minigame === 'race', 'the race to start');
  await g.step(10, 1 / 60, true);
}

test('minigame text: casino copy, birds score line & z-order, and race arrow z-order', async () => {
  const g = await openGame();
  try {
    await g.start();
    await g.seconds(2);

    // 1. Casino invitation says "spela om Treebux", not "spela med"
    const d = await g.call('casinoDoor');
    await g.call('teleport', d.x - 7 * d.ux, d.z - 7 * d.uz, d.h);
    await g.step(2);
    await g.call('teleport', d.x - 3.2 * d.ux, d.z - 3.2 * d.uz, d.h);
    await g.step(2);
    await g.hold(['KeyW'], 0.45);
    assert.equal((await g.state()).asking, true, 'the invitation card is up');
    const card = await g.page.evaluate(() => document.body.textContent.includes('spela om Treebux'));
    assert.ok(card, 'the invitation card says "spela om Treebux"');
    await g.press('Escape');
    await g.step(2);

    // 2. Birds: no orphan separator before round 1, clean separator in round 1, messages above mask
    await g.page.evaluate(() => window.__birds.showRoom());
    await g.step(2, 1 / 60, true);
    await g.page.evaluate(() => { [...document.querySelectorAll('button')].find(b => /altanen/i.test(b.textContent))?.click(); });
    // Before round 1 starts (#bd-round is empty), there must be no leading orphan "·"
    const headBefore = await g.page.evaluate(() => document.getElementById('bd-round').parentElement.textContent.trim());
    assert.ok(!/^\s*·/.test(headBefore), `the score line starts with an orphan separator before round 1: ${JSON.stringify(headBefore)}`);
    assert.equal(headBefore, 'Älgen 0 – 0 Urban', `clean score line before round 1: ${JSON.stringify(headBefore)}`);
    const zBirds = await g.page.evaluate(() => ({
      warn: +getComputedStyle(document.getElementById('warn-stack')).zIndex,
      birds: +getComputedStyle(document.getElementById('birds')).zIndex,
    }));
    assert.ok(zBirds.warn > zBirds.birds, `the message stack (z ${zBirds.warn}) must paint above the birds view (z ${zBirds.birds})`);
    await g.page.waitForFunction(() => document.getElementById('bd-round') && document.getElementById('bd-round').textContent, null, { timeout: 20000 });
    const headRound1 = await g.page.evaluate(() => document.getElementById('bd-round').parentElement.textContent.trim());
    assert.match(headRound1, /^Fågel 1 av \d+ · Älgen 0 – 0 Urban$/, `the score line reads well in round 1: ${JSON.stringify(headRound1)}`);
    await g.page.evaluate(() => document.getElementById('bd-quit')?.click());
    await g.step(2);

    // 3. Race: guiding arrow stays behind the speech bubble
    await startRace(g);
    const zRace = await g.page.evaluate(() => ({
      warn: +getComputedStyle(document.getElementById('warn-stack')).zIndex,
      race: +getComputedStyle(document.getElementById('race-hud')).zIndex,
    }));
    assert.ok(zRace.warn > zRace.race, `the message stack (z ${zRace.warn}) must paint above the race HUD (z ${zRace.race})`);
    const msg = await g.page.evaluate(() => document.getElementById('msg').classList.contains('on') ? document.getElementById('msg').textContent : '');
    assert.match(msg, /skärgård/, 'the race intro message is showing');
    assert.deepEqual(g.errors, [], 'JavaScript errors');
  } finally { await g.close(); }
});
