// The phone screens: the Coronet race HUD fits a phone, and the pause menu
// speaks touch instead of talking about a mouse that isn't there.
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
  await g.page.evaluate(() => { [...document.querySelectorAll('button')].find(b => /kasta/i.test(b.textContent))?.click(); });
  await g.until(s => s.minigame === 'race', 'the race to start');
  await g.step(20, 1 / 60, true);
}

test('phone: the Coronet race screen fits the screen and speaks touch', async () => {
  const g = await openGame({ phone: true });
  try {
    await g.start();
    await g.seconds(2);
    await startRace(g);
    const hud = await g.page.evaluate(() => {
      const vp = { w: innerWidth, h: innerHeight };
      const box = el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, text: el.textContent }; };
      const q = s => document.querySelector(s);
      const hits = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      const home = box(q('#race-hud .home')), top = box(q('#race-hud .top')), spd = box(q('#race-hud .spd'));
      return {
        vp, home, top, spd, keys: box(q('#race-hud .keys')),
        labels: [...document.querySelectorAll('#race-hud .lev b')].map(box),
        homeTop: hits(home, top), topSpd: hits(top, spd), homeSpd: hits(home, spd),
      };
    });
    const inside = b => b.x >= -0.5 && b.y >= -0.5 && b.x + b.w <= hud.vp.w + 0.5 && b.y + b.h <= hud.vp.h + 0.5;
    // the help bar fits the screen and describes the touch controls, not the keyboard
    assert.ok(inside(hud.keys), `the help bar is cut off the screen: ${JSON.stringify(hud.keys)}`);
    assert.ok(!/Q\/Z|W\/S/.test(hud.keys.text), `keyboard hints on a touch screen: ${hud.keys.text}`);
    assert.match(hud.keys.text, /ratt|reglag/i, 'the touch help says how to steer');
    // the back button, the start-line banner and the speed panel do not sit on each other
    assert.ok(!hud.homeTop, 'the back button and the start banner overlap');
    assert.ok(!hud.topSpd, 'the speed panel and the start banner overlap');
    assert.ok(!hud.homeSpd, 'the back button and the speed panel overlap');
    // the throttle labels are on the screen
    for (const l of hud.labels) assert.ok(inside(l), `the ${l.text} label is cut off the screen: ${JSON.stringify(l)}`);
    assert.deepEqual(g.errors, [], 'JavaScript errors');
  } finally { await g.close(); }
});

test('phone: the pause menu speaks touch, not mouse', async () => {
  const g = await openGame({ phone: true });
  try {
    await g.start();
    await g.seconds(2);
    await g.page.evaluate(() => document.getElementById('pause-btn').click());
    await g.page.waitForTimeout(500);
    const t = await g.page.evaluate(() => ({
      note: document.getElementById('pause-note').textContent,
      sens: document.getElementById('sens-label').textContent,
    }));
    assert.ok(!/mus/i.test(t.note), `the pause note mentions a mouse on a touch screen: ${t.note}`);
    assert.ok(!/klicka/i.test(t.note), `the pause note says "click" on a touch screen: ${t.note}`);
    assert.match(t.note, /Fortsätt/, 'the pause note still points at the continue button');
    assert.notEqual(t.sens, 'Muskänslighet', 'the sensitivity row is labelled for touch');
    await g.page.evaluate(() => [...document.querySelectorAll('#pause button')].find(b => /Fortsätt/i.test(b.textContent)).click());
    assert.deepEqual(g.errors, [], 'JavaScript errors');
  } finally { await g.close(); }
});

test('desktop: the pause menu still mentions the mouse pointer', async () => {
  const g = await openGame();
  try {
    await g.start();
    await g.seconds(2);
    await g.press('Escape');
    await g.page.waitForTimeout(500);
    const t = await g.page.evaluate(() => ({
      note: document.getElementById('pause-note').textContent,
      sens: document.getElementById('sens-label').textContent,
    }));
    assert.match(t.note, /Muspekaren/, 'the desktop note still explains the freed mouse pointer');
    assert.equal(t.sens, 'Muskänslighet', 'the desktop row is still called mouse sensitivity');
    assert.deepEqual(g.errors, [], 'JavaScript errors');
  } finally { await g.close(); }
});
