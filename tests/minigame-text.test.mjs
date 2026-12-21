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

test('race: the guiding arrow stays behind the speech bubble', async () => {
  const g = await openGame();
  try {
    await g.start();
    await g.seconds(2);
    await startRace(g);
    const z = await g.page.evaluate(() => ({
      warn: +getComputedStyle(document.getElementById('warn-stack')).zIndex,
      race: +getComputedStyle(document.getElementById('race-hud')).zIndex,
    }));
    assert.ok(z.warn > z.race, `the message stack (z ${z.warn}) must paint above the race HUD (z ${z.race})`);
    // the intro message really is up, and it must be readable
    const msg = await g.page.evaluate(() => document.getElementById('msg').classList.contains('on') ? document.getElementById('msg').textContent : '');
    assert.match(msg, /skärgård/, 'the race intro message is showing');
    assert.deepEqual(g.errors, [], 'JavaScript errors');
  } finally { await g.close(); }
});

test('birds: the score line has no orphan separator and messages sit above the mask', async () => {
  const g = await openGame();
  try {
    await g.start();
    await g.seconds(2);
    await g.page.evaluate(() => window.__birds.showRoom());
    await g.step(2, 1 / 60, true);
    await g.page.evaluate(() => { [...document.querySelectorAll('button')].find(b => /altanen/i.test(b.textContent))?.click(); });
    await g.page.waitForFunction(() => document.getElementById('bd-round') && document.getElementById('bd-round').textContent, null, { timeout: 20000 });
    const head = await g.page.evaluate(() => document.getElementById('bd-round').parentElement.textContent.trim());
    assert.ok(!/^\s*·/.test(head), `the score line starts with an orphan separator: ${JSON.stringify(head)}`);
    assert.match(head, /^Fågel 1 av \d+ · Älgen 0 – 0 Urban$/, `the score line reads well: ${JSON.stringify(head)}`);
    const z = await g.page.evaluate(() => ({
      warn: +getComputedStyle(document.getElementById('warn-stack')).zIndex,
      birds: +getComputedStyle(document.getElementById('birds')).zIndex,
    }));
    assert.ok(z.warn > z.birds, `the message stack (z ${z.warn}) must paint above the birds view (z ${z.birds})`);
    assert.deepEqual(g.errors, [], 'JavaScript errors');
  } finally { await g.close(); }
});

test('casino: the invitation says "spela om Treebux", not "spela med"', async () => {
  const g = await openGame();
  try {
    await g.start();
    await g.seconds(2);
    const d = await g.call('casinoDoor');
    await g.call('teleport', d.x - 7 * d.ux, d.z - 7 * d.uz, d.h);
    await g.step(2);
    await g.call('teleport', d.x - 3.2 * d.ux, d.z - 3.2 * d.uz, d.h);
    await g.step(2);
    await g.hold(['KeyW'], 0.45);
    assert.equal((await g.state()).asking, true, 'the invitation card is up');
    const card = await g.page.evaluate(() => document.body.textContent.includes('spela om Treebux'));
    assert.ok(card, 'the invitation card says "spela om Treebux"');
    assert.deepEqual(g.errors, [], 'JavaScript errors');
  } finally { await g.close(); }
});
