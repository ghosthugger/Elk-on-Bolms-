// Ultra graphics: only offered on computers, draws the island without errors, finds a level the computer manages,
// and leaves nothing behind when it is switched off.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { openGame, openPage, shutdown, waitForGame } from './harness.mjs';

after(shutdown);
const src = file => readFileSync(new URL(`../src/${file}.js`, import.meta.url), 'utf8');
const { createUltraPace, LEVELS } = runInNewContext(`${src('ultra')}\n({ createUltraPace, LEVELS: ULTRA_LEVELS.length })`);
const play = (pace, fps, seconds) => { for (let t = 0; t < seconds; t += 1 / fps) pace.frame(1 / fps); };

test('the level goes down when it is choppy, and up again only to what has not been too much', () => {
  const p = createUltraPace();
  const start = p.level;
  play(p, 30, 6);
  assert.equal(p.level, start - 1);
  play(p, 60, 120);
  assert.equal(p.level, start - 1, 'it does not go back to the level that was too much');

  const strong = createUltraPace();
  play(strong, 60, 60);
  assert.equal(strong.level, LEVELS - 1);
  for (let i = 0; i < 20; i++) strong.frame(3);   // the tab was in the background
  play(strong, 144, 10);
  assert.equal(strong.level, LEVELS - 1);
});

test('a short dip only softens the picture for a while, and not again and again', () => {
  const p = createUltraPace();
  play(p, 60, 4);
  assert.equal(p.sharpness, 1);
  play(p, 45, 1);
  assert.ok(p.sharpness < 1);
  assert.equal(p.level, 2, 'the level stays');
  play(p, 60, 12);
  assert.equal(p.sharpness, 1, 'sharp again after the forest');
  // a place where only the softer picture is smooth
  let changes = 0, last = p.sharpness;
  for (let t = 0; t < 120; t += 1 / 60) {
    p.frame(p.sharpness === 1 ? 1 / 45 : 1 / 60);
    if (p.sharpness !== last) { changes++; last = p.sharpness; }
  }
  assert.ok(changes <= 14, `the picture changed ${changes} times in two minutes`);
});

test('a computer that cannot even manage the lowest level gives up, but a slow half minute is not enough on a fair one', () => {
  const weak = createUltraPace();
  play(weak, 10, 60);
  assert.equal(weak.level, 0);
  assert.ok(weak.gaveUp);
  const fair = createUltraPace();
  play(fair, 30, 120);
  assert.equal(fair.level, 0);
  assert.equal(fair.gaveUp, false);
});

test('every piece of Ultra shader has a place in the engine, and every place has a piece', () => {
  const parts = runInNewContext(`${src('ultra-shaders')}\nObject.keys(ULTRA_SHADERS.PARTS)`);
  const marks = [...src('engine').matchAll(/\/\*ULTRA:(\w+)\*\//g)].map(m => m[1]);
  assert.deepEqual([...parts].sort(), [...new Set(marks)].sort());
});

test('computer: Ultra draws the shore, and everything it made is freed when it is switched off', async () => {
  const g = await openGame();
  const p = g.page;
  try {
    // count what lies on the graphics card
    await p.evaluate(() => {
      const gl = document.getElementById('c').getContext('webgl2'), live = window.__live = {};
      for (const kind of ['Texture', 'Framebuffer', 'Renderbuffer', 'Program', 'Buffer', 'VertexArray']) {
        const make = gl['create' + kind], drop = gl['delete' + kind], all = new Set();
        gl['create' + kind] = () => { const x = make.call(gl); all.add(x); return x; };
        gl['delete' + kind] = x => { all.delete(x); drop.call(gl, x); };
        Object.defineProperty(live, kind, { enumerable: true, get: () => all.size });
      }
      while (gl.getError());
    });
    const live = () => p.evaluate(() => ({ ...window.__live }));
    const glError = () => p.evaluate(() => document.getElementById('c').getContext('webgl2').getError());
    assert.ok(await p.isVisible('#gfxUltra'));
    await p.evaluate(() => window.__test.ultra.pin(0));
    await p.click('#gfxHigh');
    await g.start();
    await g.call('teleport', -26, -26, 4);
    await g.seconds(1);
    const before = await live();

    await p.evaluate(() => document.getElementById('gfxUltra').click());
    assert.equal(await p.evaluate(() => window.__test.ultra.on), true, await p.textContent('#gfxNote'));
    assert.ok(await p.evaluate(() => document.getElementById('gfxUltra').classList.contains('on')));
    await g.step(2);
    await g.shot('ultra-shore');
    assert.equal(await glError(), 0);
    const { tiles, patches } = await p.evaluate(() => window.__test.ultra.stats());
    assert.ok(tiles > 4 && patches > 4, 'there are trees and grass');
    // another level, with everything on
    await p.evaluate(() => window.__test.ultra.pin(1));
    await g.shot('ultra-shore-1');
    assert.equal(await glError(), 0);
    // a dip: the world is drawn smaller, the page stays as it was
    await p.evaluate(() => {
      const u = window.__test.ultra;
      u.pin(null);
      for (let i = 0; i < 170; i++) u.pace(1 / 45);
    });
    await g.shot('ultra-shore-dip');
    assert.equal(await glError(), 0);
    const [drawn, page] = await p.evaluate(() => [parseInt(window.__test.ultra.stats().size), document.getElementById('c').width]);
    assert.ok(drawn < page, `${drawn} of ${page} pixels`);

    await p.evaluate(() => document.getElementById('gfxHigh').click());
    assert.equal(await p.evaluate(() => window.__test.ultra.on), false);
    assert.deepEqual(await live(), before);
    await g.step(1, 1 / 60, true);
    assert.equal(await glError(), 0);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('phone: Ultra is not offered, even if it was chosen before', async () => {
  const { page: p, errors, base, close } = await openPage({ phone: true });
  try {
    await p.addInitScript(() => localStorage.setItem('elkGfx', 'ultra'));
    await p.goto(`${base}game.html?test=1&mp=off`, { waitUntil: 'domcontentloaded' });
    await waitForGame(p);
    assert.equal(await p.isVisible('#gfxUltra'), false);
    assert.equal(await p.evaluate(() => window.__test.ultra), null);
    assert.ok(await p.evaluate(() => document.getElementById('gfxHigh').classList.contains('on')));
    assert.deepEqual(errors, []);
  } finally { await close(); }
});
