// Menu surfaces: the checklist's close button gets a designed focus ring, and
// Skip-Bo doesn't show its empty game board behind the invitation card.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

after(shutdown);

test('guide: the checklist close button shows its own focus ring, not the browser default', async () => {
  const g = await openGame();
  try {
    await g.start();
    await g.seconds(2);
    await g.press('KeyG');
    await g.page.waitForTimeout(400);
    // focus the close button by keyboard, as a player tabbing through the panel would
    const st = await g.page.evaluate(() => {
      const el = document.getElementById('guide-close');
      el.focus();
      const cs = getComputedStyle(el);
      return { fv: el.matches(':focus-visible'), active: document.activeElement.id, style: cs.outlineStyle, color: cs.outlineColor, width: cs.outlineWidth };
    });
    assert.equal(st.active, 'guide-close', 'the close button has focus');
    assert.ok(st.fv, 'the close button is keyboard-focused');
    assert.equal(st.style, 'solid', `a plain outline instead of the browser ring (style ${st.style})`);
    assert.equal(st.color, 'rgb(255, 227, 148)', `the game's gold focus colour, not the browser cyan (color ${st.color})`);
    assert.ok(parseFloat(st.width) >= 1.5, `the ring is clearly visible (width ${st.width})`);
    assert.deepEqual(g.errors, [], 'JavaScript errors');
  } finally { await g.close(); }
});

test('skipbo: the empty board is not shown behind the invitation card', async () => {
  const g = await openGame();
  try {
    await g.start();
    await g.seconds(2);
    const H = await g.call('skipboHouse');
    const at = (u, v) => ({ x: H.x + u * H.c - v * H.s, z: H.z + u * H.s + v * H.c });
    const heading = (f, t) => Math.atan2(t.x - f.x, t.z - f.z);
    const from = at(H.door.u, H.door.v + 8), door = { x: H.door.x, z: H.door.z };
    await g.call('teleport', from.x, from.z, heading(from, door));
    await g.hold(['AltLeft', 'KeyW'], 6);
    await g.seconds(0.3); await g.page.waitForTimeout(1200); await g.step(2);
    assert.equal((await g.state()).minigame, 'skipbo', 'the invitation is up');
    const choosing = await g.page.evaluate(() => ['sb-opps', 'sb-mid', 'sb-me'].map(id => getComputedStyle(document.getElementById(id)).visibility));
    assert.ok(choosing.every(v => v === 'hidden'), `the empty board shows behind the invitation: ${JSON.stringify(choosing)}`);
    await g.press('Digit1');   // Kort (10)
    await g.page.waitForTimeout(800);
    await g.step(5, 1 / 60, true);
    const playing = await g.page.evaluate(() => ['sb-opps', 'sb-mid', 'sb-me'].map(id => getComputedStyle(document.getElementById(id)).visibility));
    assert.ok(playing.every(v => v === 'visible'), `the board appears once the game starts: ${JSON.stringify(playing)}`);
    assert.deepEqual(g.errors, [], 'JavaScript errors');
  } finally { await g.close(); }
});
