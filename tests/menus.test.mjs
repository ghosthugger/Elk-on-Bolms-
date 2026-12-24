// Instructions, the pause menu and the end cards: they fit what the player is doing and lead back where they came from.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

let g;
const message = () => g.page.textContent('#msg');
const keys = () => g.page.evaluate(() => document.getElementById('keys-bar').innerText.replace(/\s+/g, ' '));
async function boardBoat() {
  const b = await g.page.evaluate(() => ({ x: __boat.state.x, z: __boat.state.z }));
  await g.step(5);   // away from the boat first: it takes the elk aboard once per visit
  await g.call('teleport', b.x, b.z, 0);
  await g.step(5);
  assert.equal(await g.page.evaluate(() => __boat.aboard), true, 'the elk is in the boat');
}

before(async () => {
  g = await openGame();
  // No mouse lock here: these tests click buttons, and a lock that the browser grants or lets go of late would pause the game
  await g.page.evaluate(() => { document.getElementById('c').requestPointerLock = async () => {}; });
  await g.start();
});
beforeEach(() => g.call('restart'));
after(async () => { await g?.close(); await shutdown(); });

test('the key bar shows what the keys do on the tractor and in the boat', async () => {
  await g.step(2);
  assert.match(await keys(), /WASD Trava/);
  await g.page.evaluate(() => { __barn.tractor.aboard = true; });
  await g.step(2);
  assert.match(await keys(), /W\/S Kör.*A\/D Styr.*Kliv av/);
  assert.doesNotMatch(await keys(), /Trava|Galopp|Stånga/);
  await g.press('Space');
  await g.step(2);
  assert.match(await keys(), /Trava/, 'and walking again after hopping off');
  await boardBoat();
  await g.step(2);
  assert.match(await keys(), /W\/S Ro.*A\/D Styr.*Kliv ur/);
});

test('"Att göra" opened from the pause menu leads back to the pause menu, and a choice in it to the game', async () => {
  await g.page.evaluate(() => document.getElementById('pause-btn').click());   // opens the guide in the running game
  await g.page.evaluate(() => document.getElementById('guide-close').click());
  assert.equal((await g.state()).paused, false, 'opened while playing: back to playing');

  const openFromPause = async () => {
    if (!(await g.state()).paused) await g.press('Escape');
    assert.ok(await g.page.isVisible('#pause'));
    await g.page.click('#guide-pause-btn');
    assert.ok(await g.page.isVisible('#guide-panel'));
  };
  await openFromPause();
  await g.page.click('#guide-close');
  assert.ok(await g.page.isVisible('#pause'), 'back in the pause menu');
  assert.equal((await g.state()).paused, true, 'and the game is still paused');
  await openFromPause();
  await g.page.click('[data-id="race"] button:first-child');
  assert.equal(await g.page.isVisible('#pause'), false, '"Följ" goes on with the game');
  assert.equal((await g.state()).paused, false);
});

test('the world stands still behind the result card of the kantarell contest', async () => {
  const s = await g.page.evaluate(() => __svamp.START);
  await g.call('teleport', s.x, s.z, 0);
  await g.page.evaluate(() => { __svamp.start(); __svamp.st.t = 421; });
  await g.step(2);
  assert.ok(await g.page.isVisible('#svamp-end'));
  const a = (await g.state()).elk;
  await g.hold(['KeyW'], 1);
  const b = (await g.state()).elk;
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.05, 'the elk stays where it is');
  assert.equal(await g.page.isVisible('#pause'), false, 'without the pause menu on top');
  await g.press('KeyG');
  assert.equal(await g.page.isVisible('#guide-panel'), false, 'G does not open "Att göra" on top of the card');
  await g.press('Escape');
  assert.equal(await g.page.isVisible('#svamp-end'), false, 'Esc closes the card');
  await g.hold(['KeyW'], 1);
  const c = (await g.state()).elk;
  assert.ok(Math.hypot(c.x - b.x, c.z - b.z) > 1, 'and the elk runs again');
});

test('while picking kantareller the key bar tells that Esc ends the contest, and "Att göra" is not offered', async () => {
  const s = await g.page.evaluate(() => __svamp.START);
  await g.call('teleport', s.x, s.z, 0);
  await g.page.evaluate(() => __svamp.start());
  await g.step(2);
  assert.match(await keys(), /WASD Trava.*Esc Avsluta tävlingen/);
  assert.doesNotMatch(await keys(), /Att göra|Paus/);
  assert.equal(await g.page.isVisible('#guide-btn'), false);
  await g.page.evaluate(() => document.getElementById('pause').classList.add('on'));   // the phone's pause button
  assert.equal(await g.page.isVisible('#guide-pause-btn'), false);
  await g.page.evaluate(() => document.getElementById('pause').classList.remove('on'));
  await g.press('Escape');
  await g.step(2);
  assert.match(await keys(), /Att göra.*Paus/);
  assert.ok(await g.page.isVisible('#guide-btn'));
});

test('"Spela igen" on the score card starts a new run without reloading the page', async () => {
  await g.page.evaluate(() => { window.__samePage = true; showWin(60, 5, false); });
  await g.page.click('#again');
  await g.page.waitForTimeout(300);
  assert.equal(await g.page.evaluate(() => window.__samePage), true, 'the page was not reloaded');
  assert.equal(await g.page.isVisible('#win'), false);
  assert.equal((await g.state()).started, true);
});

test('phone: the boat tells how to steer by touch', async () => {
  await g.page.evaluate(() => document.getElementById('c').dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true, clientX: 50, clientY: 300 })));
  await boardBoat();
  assert.doesNotMatch(await message(), /W\/S|A\/D|Shift/);
  assert.match(await message(), /Dra .* Hoppa/);
});

test('the sound button in the pause menu turns the sound off and on, and says which', async () => {
  const sound = () => g.page.evaluate(() => ({ muted: AUDIO.isMuted(), label: document.getElementById('mute-btn').textContent }));
  await g.press('Escape');
  assert.deepEqual(await sound(), { muted: false, label: 'Ljud: PÅ' });
  await g.page.click('#mute-btn');
  assert.deepEqual(await sound(), { muted: true, label: 'Ljud: AV' });
  await g.page.click('#mute-btn');
  assert.deepEqual(await sound(), { muted: false, label: 'Ljud: PÅ' });
});
