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

test('the film has music that keeps playing, and stops with the film', async () => {
  const g = await openGame();
  const p = g.page;
  // counts the notes that are started
  await p.evaluate(() => {
    window.__notes = 0;
    for (const C of [OscillatorNode, AudioBufferSourceNode]) {
      const start = C.prototype.start;
      C.prototype.start = function (...a) { window.__notes++; return start.apply(this, a); };
    }
  });
  const bars = n => p.waitForFunction(n => { __test.step(1, 0); return __test.film.state().bars >= n; }, n, { polling: 100, timeout: 20000 });
  try {
    await p.click('#film-btn');
    await bars(1);
    const early = await p.evaluate(() => window.__notes);
    await bars(6);   // past the introduction
    assert.ok(await p.evaluate(() => window.__notes) > early + 50, 'more notes come as the film goes on');
    await p.keyboard.press('KeyW');
    assert.equal(await film(p), null);
    const left = await p.evaluate(() => window.__notes);
    await step(g, 20);
    await p.waitForTimeout(1200);
    assert.ok(await p.evaluate(() => window.__notes) <= left + 1, 'no new notes after the film');
    await p.click('#film-btn');
    await bars(1);
    assert.ok((await film(p)).bars < 4, 'the next showing starts the tune from the beginning');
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

test('the camera flies clear of walls, trees and roofs', async () => {
  const g = await openGame();
  try {
    await g.page.click('#film-btn');
    const r = await g.page.evaluate(() => {
      const F = __test.film, D = F.barn.door, HL = F.barn.halfLength;
      const bad = [];
      // the long barn: only in and out through the open tractor door (3.9 m wide, 3.8 m high)
      const ways = { in: 0, out: 0 }; let was = false;
      for (const [id, from, to] of [['barn', 0, 13], ['casinodoor', 0, 7]]) for (let t = from; t < to; t += 0.05) {
        F.seek(id, t);
        const { eye } = F.update(0, 0), dx = eye[0] - D.x, dz = eye[2] - D.z, u = dx * D.ux + dz * D.uz, v = dx * D.uz - dz * D.ux, y = eye[1] - __test.ground(D.x, D.z);
        const inside = u < 0 && u > -2 * HL && Math.abs(v) < F.barn.halfWidth && y < 8;
        if (inside !== was) ways[inside ? 'in' : 'out']++;
        was = inside;
        // half a metre is kept to the posts, the ends and the long sides
        if (Math.abs(u) < 0.6 && y < 9 && Math.abs(v) < F.barn.halfWidth + 0.6 && !(Math.abs(v) < 1.4 && y < 3.4)) bad.push(`${id} ${t.toFixed(2)} s: ${v.toFixed(1)} m beside the middle of the door`);
        else if (id === 'casinodoor' && u < 0.6 && u > -2 * HL && Math.abs(v) < F.barn.halfWidth + 0.5 && y < 9) bad.push(`${id} ${t.toFixed(2)} s: in the wall`);
      }
      return { bad, ways };
    });
    assert.deepEqual(r.bad, []);
    assert.deepEqual(r.ways, { in: 1, out: 1 });

    // the hay wagon can be anywhere along the road when its shot starts
    const w = await g.page.evaluate(() => {
      const F = __test.film, bad = [];
      let n = 0;
      for (let k = 0; k < 12; k++) {
        F.wagons().forEach((t, i) => { t.d = 300 + ((k * 971 + i * 2310) % 11000); t.dir = (k + i) % 2 ? 1 : -1; t.wait = 0; });
        F.stop(); F.start({ download: false }); F.seek('wagon');
        for (let s = 0; s < 14; s++) {
          __test.step(5, 0.1);
          const { eye, tgt } = F.update(0, 0);
          n++;
          for (const f of [0, 0.25, 0.5]) if (!F.clear(eye[0] + (tgt[0] - eye[0]) * f, eye[2] + (tgt[2] - eye[2]) * f, f ? 0.8 : 1.5)) { bad.push(`start ${k}, ${(s / 2).toFixed(1)} s`); break; }
        }
      }
      // and never through another tractor: take the first start again, with one coming towards the tractor that was filmed
      const T = F.wagons();
      let close = Infinity;
      for (const away of [60, 130, 200]) {
        T.forEach((t, i) => { t.d = 300 + ((i * 2310) % 11000); t.dir = i % 2 ? 1 : -1; t.wait = t.lane = 0; });
        F.stop(); F.start({ download: false }); F.seek('wagon');
        const { tgt } = F.update(0, 0), v = T.reduce((a, b) => Math.hypot(a.x - tgt[0], a.z - tgt[2]) < Math.hypot(b.x - tgt[0], b.z - tgt[2]) ? a : b);
        const o = T.find(t => t !== v);
        F.stop();
        Object.assign(o, { d: v.d + v.dir * away, dir: -v.dir });
        F.start({ download: false }); F.seek('wagon');
        for (let s = 0; s < 135; s++) {
          __test.step(1, 0.05);
          const { eye } = F.update(0, 0);
          for (const t of T) for (const [x, z] of [[t.x, t.z], [t.wx, t.wz]]) close = Math.min(close, Math.hypot(x - eye[0], z - eye[2]));
        }
      }
      F.stop();
      return { bad, n, close };
    });
    assert.ok(w.bad.length < w.n * 0.02, `something is in the way in ${w.bad.length} of ${w.n} pictures of the hay wagon, for example ${w.bad.slice(0, 5)}`);
    assert.ok(w.close > 3, `the camera comes ${w.close.toFixed(1)} m from the middle of a tractor or wagon`);
    assert.deepEqual(real(g.errors), []);
  } finally { await g.close(); }
});
