// The intro film (src/flyover.js): when it starts by itself, the button on the start screen, the flight through every
// shot, and that nothing is left behind afterwards.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, openPage, shutdown, waitForGame } from './harness.mjs';

after(shutdown);

// leaving the film stops its downloads
const real = errors => errors.filter(e => !/ERR_ABORTED .*textures\/film/.test(e));
const film = page => page.evaluate(() => __test.film.state());
const step = (g, n, dt = 1 / 20) => g.step(n, dt);
const setNet = (page, c) => page.evaluate(c => Object.defineProperty(navigator, 'connection', { value: c, configurable: true }), c);

test('the film plays from the button, through every shot, and frees everything', async () => {
  const g = await openGame();
  const p = g.page;
  try {
    const before = await g.state();
    await p.click('#film-btn');
    const first = await film(p);
    assert.equal(first.shot, 'lake');
    assert.ok(first.downloading, 'the film runs while its files are still coming');
    assert.equal(await p.locator('#go').isVisible(), false, 'the start card is hidden');

    const seen = new Set(), rooms = new Set();
    let most = 0;
    for (let i = 0; i < 400; i++) {
      await step(g, 10);
      const s = await film(p);
      if (!s) break;
      seen.add(s.shot); s.rooms.forEach(r => rooms.add(r)); most = Math.max(most, s.rooms.length);
      if (seen.size < 3) await p.waitForTimeout(50);
    }
    assert.equal(await film(p), null, 'the film ends by itself');
    assert.deepEqual([...seen], first.shots, 'every shot is shown, in order');
    assert.deepEqual([...rooms].sort(), ['birds', 'casino'], 'it flies into both rooms');
    assert.equal(most, 1, 'only one room is kept at a time');
    assert.equal(await p.locator('#go').isVisible(), true, 'the start screen is back');
    const now = await g.state();
    assert.deepEqual([now.elk.x, now.elk.z, now.runT], [before.elk.x, before.elk.z, before.runT], 'the elk has not moved');

    // every shot and every scanned object can be drawn, and all of it is given back to the graphics card
    await p.click('#film-btn');
    await p.waitForFunction(() => { __test.step(1, 0); const s = __test.film.state(); return s.assets + s.failed >= s.wanted; }, null, { polling: 200, timeout: 60000 });
    const full = await film(p);
    assert.equal(full.failed, 0);
    for (const id of ['lake', 'birds', 'barn', 'casino', 'forest']) {
      await p.evaluate(id => __test.film.seek(id, 2.5), id);
      await g.shot(`film-${id}`);
    }
    const left = await p.evaluate(() => {
      const made = __test.film.engine();
      __test.film.stop();
      return made.alive;
    });
    assert.equal(left, 0, 'textures and models are freed');
    assert.deepEqual(real(g.errors), []);
  } finally { await g.close(); }
});

test('a key, a tap and "Spela" leave the film', async () => {
  const g = await openGame({ phone: true });
  const p = g.page;
  try {
    const box = await p.locator('#film-btn').boundingBox();
    assert.ok(box.height >= 40, 'the button is big enough for a thumb');
    await p.locator('#film-btn').tap();
    assert.ok(await film(p));
    await p.keyboard.press('KeyW');
    assert.equal(await film(p), null, 'any key goes back');
    await p.locator('#film-btn').tap();
    await p.touchscreen.tap(190, 300);
    assert.equal(await film(p), null, 'a tap on the picture goes back');
    assert.equal(await p.locator('#go').isVisible(), true);
    await p.locator('#film-btn').tap();
    await p.locator('#film-play').tap();
    await g.until(s => s.started, 'the game to start');
    assert.equal(await film(p), null);
    assert.equal(await p.locator('#go').isVisible(), false, '"Spela" starts the game');
    assert.deepEqual(real(g.errors), []);
  } finally { await g.close(); }
});

test('the film leaves a paused run exactly as it was', async () => {
  const g = await openGame({ query: '&film' });   // the film may start by itself, as it does for players
  const p = g.page;
  try {
    await g.start();
    await g.hold(['KeyW'], 2);
    await p.keyboard.press('Escape');
    await g.step(2);
    assert.ok((await g.state()).paused);
    const keep = s => JSON.stringify([s.elk.x, s.elk.z, s.elk.h, s.runT, s.got, s.police]);
    const before = keep(await g.state());
    await p.click('#to-start');
    await step(g, 600);
    assert.equal(await film(p), null, 'the film does not start by itself during a run');
    await p.click('#film-btn');
    for (const id of ['barn', 'casino', 'elk']) {
      await p.evaluate(id => __test.film.seek(id), id);
      await step(g, 60);
      assert.equal((await film(p)).shot, id);
    }
    await p.keyboard.press('Escape');
    assert.equal(await film(p), null);
    await step(g, 60);
    assert.equal(keep(await g.state()), before, 'the run waits');
    assert.ok((await g.state()).paused);
    assert.equal(await p.locator('#go').textContent(), 'Fortsätt spela', 'back on the start screen, not in the pause menu');
    // "Spela" in the film goes on with the same run
    await p.click('#film-btn');
    await p.click('#film-play');
    assert.equal(await film(p), null);
    const on = await g.state();
    assert.equal(keep(on), before, 'the same run goes on');
    assert.ok(!on.paused);
    assert.deepEqual(real(g.errors), []);
  } finally { await g.close(); }
});

test('the film starts by itself only on Wi-Fi, once, before the game has started', async () => {
  const { page: p, errors, base, close } = await openPage({ phone: true });
  try {
    await p.addInitScript(() => document.addEventListener('DOMContentLoaded', () => window.__test.step(0)));
    await p.goto(`${base}game.html?test=1&film&mp=off`, { waitUntil: 'domcontentloaded' });
    await waitForGame(p);
    await p.waitForFunction(() => !document.getElementById('film-btn').disabled);
    const wait = s => p.evaluate(s => { __test.step(s * 20, 1 / 20); return !!__test.film.state(); }, s);

    await setNet(p, { type: 'cellular' });
    assert.equal(await wait(30), false, 'not on mobile data');
    await setNet(p, undefined);
    assert.equal(await wait(30), false, 'not on a phone that does not tell');
    await setNet(p, { type: 'wifi', saveData: true });
    assert.equal(await wait(30), false, 'not when the player saves data');
    await setNet(p, { type: 'wifi' });
    await p.keyboard.press('ShiftLeft');
    assert.equal(await wait(5), false, 'not while somebody is there');
    assert.equal(await wait(10), true, 'on Wi-Fi, when the start screen is left alone');
    await p.keyboard.press('Escape');
    assert.equal(await wait(40), false, 'only once per visit');

    await setNet(p, { type: 'cellular' });
    await p.locator('#film-btn').tap();
    assert.equal((await film(p)).downloading, false, 'on mobile data the button plays it without the extra files');
    assert.deepEqual(real(errors), []);
  } finally { await close(); }
});

test('the film still plays when its files cannot be fetched', async () => {
  const g = await openGame();
  try {
    await g.page.route('**/textures/film/**', r => r.abort());
    await g.page.click('#film-btn');
    await g.page.waitForFunction(() => { __test.step(1, 0); const s = __test.film.state(); return s.failed >= s.wanted; }, null, { polling: 200, timeout: 60000 });
    await step(g, 60);
    assert.equal((await film(g.page)).shot, 'lake');
    await g.step(1, 1 / 60, true);
    assert.deepEqual(g.errors.filter(e => !/textures\/film/.test(e)), []);
  } finally { await g.close(); }
});
