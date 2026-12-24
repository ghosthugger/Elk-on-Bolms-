// The whole game with nothing but a gamepad, on a screen the size of a Steam Deck's.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

const A = 0, B = 1, X = 2, Y = 3, L1 = 4, L2 = 6, R2 = 7, VIEW = 8, MENU = 9, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;
let g;
const set = (axes = [0, 0, 0, 0], buttons = []) => g.page.evaluate(([axes, buttons]) => {
  __pad.axes = axes;
  __pad.buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: buttons.includes(i), touched: buttons.includes(i), value: +buttons.includes(i) }));
}, [axes, buttons]);
async function tap(...buttons) {
  await g.step(20);   // a card that has just come up doesn't listen for the first third of a second
  await set(undefined, buttons); await g.step(2);
  await set(); await g.step(2);
}
async function push(axes, buttons, s) { await set(axes, buttons); await g.seconds(s); }
const visible = sel => g.page.isVisible(sel);
const bar = () => g.page.evaluate(() => document.getElementById('pad-bar').innerText.replace(/\s+/g, ' '));
// the button inside the yellow frame
const framed = () => g.page.evaluate(() => {
  const r = document.getElementById('pad-ring').getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  let best = null, bd = 6;
  for (const el of document.querySelectorAll('button,input,select,.sbc,#br-labels div')) {
    const q = el.getBoundingClientRect(), d = Math.hypot(q.left + q.width / 2 - x, q.top + q.height / 2 - y);
    if (q.width && d < bd) { bd = d; best = el; }
  }
  return best && (best.id || best.textContent);
});
async function frameOn(want, ...ways) {
  for (let i = 0; i < 24; i++) {
    if (want.test(await framed() || '')) return;
    await tap(ways[i % ways.length]);
  }
  assert.fail(`the frame never reached ${want}, it is at ${await framed()}`);
}

before(async () => {
  g = await openGame();
  await g.page.setViewportSize({ width: 1280, height: 800 });
  await g.page.evaluate(() => {
    window.__pad = { id: 'Steam Deck', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: [] };
    navigator.getGamepads = () => [__pad, null, null, null];
  });
});
beforeEach(async () => { await set(); await g.step(2); });
after(async () => { assert.deepEqual(g?.errors, []); await g?.close(); await shutdown(); });

test('A starts the run from the start screen, and Menu pauses it', async () => {
  assert.equal(await g.page.evaluate(() => document.body.classList.contains('pad')), false, 'a gamepad nobody touches changes nothing');
  await g.page.waitForFunction(() => !document.getElementById('go').disabled);
  await tap(DOWN);
  await g.page.evaluate(() => document.querySelector('#intro .card').scrollTop = 0);
  await frameOn(/^go$/, UP);
  await g.shot('gamepad-start');
  await tap(A);
  assert.equal((await g.state()).started, true);
  assert.equal(await visible('#intro'), false);
  assert.equal(await visible('#keys-bar'), false);
  assert.match(await bar(), /Vänster spak Spring.*A Hoppa/);
  await g.shot('gamepad-walk');

  await tap(MENU);
  assert.equal((await g.state()).paused, true);
  assert.equal(await framed(), 'resume');
  await frameOn(/^sens$/, UP);
  const before = await g.page.inputValue('#sens');
  await tap(RIGHT);
  assert.ok(Number(await g.page.inputValue('#sens')) > Number(before), 'left and right change the camera speed');
  await g.shot('gamepad-pause');
  await tap(B);
  assert.equal((await g.state()).paused, false, 'B goes back to the game');
  assert.equal(await visible('#pause'), false);
});

test('the left stick runs where it points, R2 gallops, the right stick turns the camera', async () => {
  await g.call('restart');
  const spot = (await g.state()).elk;
  await g.call('teleport', spot.x, spot.z, 0);
  await push([0, -0.45, 0, 0], [], 1);
  const walk = (await g.state()).elk;
  assert.ok(walk.sp > 0.8 && walk.sp < 5, `a light push walks, ${walk.sp}`);
  await push([0, -1, 0, 0], [], 0.7);
  const trot = (await g.state()).elk;
  assert.ok(trot.sp > 5 && trot.sp < 9, `a full push trots, ${trot.sp}`);
  assert.ok(trot.z > spot.z + 1, 'forward is away from the camera');
  await push([0, -1, 0, 0], [R2], 0.7);
  assert.ok((await g.state()).elk.sp > 10, 'R2 gallops');

  await set(); await g.seconds(1.5);
  await g.call('teleport', spot.x, spot.z, 0);
  await push([1, 0, 0, 0], [], 0.5);
  assert.ok((await g.state()).elk.x < spot.x - 0.5, 'right on the stick is right on the screen');   // facing +z, right is -x
  await set(); await g.seconds(1);
  await g.call('teleport', spot.x, spot.z, 0);
  await push([0, 0, 1, 0], [], 0.6);
  await push([0, -1, 0, 0], [], 0.6);
  assert.ok((await g.state()).elk.x < spot.x - 0.5, 'after looking right, forward leads to the right');
});

test('A jumps, X rams and B bellows', async () => {
  await g.call('restart');
  const y = (await g.state()).elk.y;
  await set(undefined, [A]); await g.step(12); await set();
  assert.ok((await g.state()).elk.y > y + 0.4);
  await g.seconds(1.5);
  await tap(X);
  assert.ok(await g.page.evaluate(() => __elk.ramT > 0));
  await g.seconds(1);
  await tap(B);
  assert.ok(await g.page.evaluate(() => __elk.bellowCd > 0));
});

test('the map and "Att göra" are used with the sticks and buttons', async () => {
  await g.call('restart');
  await tap(VIEW);
  assert.ok(await g.page.evaluate(() => document.getElementById('mm').classList.contains('big')));
  const at = (await g.state()).elk;
  await push([1, 0, 0, 0], [], 0.5); await set();
  await tap(X);   // back to the elk
  await push([0, 0, 0, 0], [R2], 1.2); await set();
  assert.ok(Math.hypot((await g.state()).elk.x - at.x, (await g.state()).elk.z - at.z) < 0.5, 'the elk stands still meanwhile');
  await g.shot('gamepad-map');
  await tap(B);
  assert.equal(await g.page.evaluate(() => document.getElementById('mm').classList.contains('big')), false);

  await tap(Y);
  assert.ok(await visible('#guide-panel'));
  await frameOn(/^Visa på kartan$/, RIGHT);
  await g.shot('gamepad-guide');
  await tap(A);
  assert.equal(await visible('#guide-panel'), false);
  assert.ok(await g.page.evaluate(() => document.getElementById('mm').classList.contains('big')), 'the place is shown on the map');
  await g.step(1, 1 / 60, true);
  await tap(A);
  assert.equal((await g.call('guide')).mapTip, 'race', 'A tells about the place in the middle');
  await tap(B); await tap(B);
  assert.equal((await g.state()).paused, false);
});

test('driving Titanic: the stick rows, R2 runs the motor and A gets out', async () => {
  await g.call('restart');
  const b = await g.page.evaluate(() => ({ x: __boat.state.x, z: __boat.state.z }));
  await g.step(5);
  await g.call('teleport', b.x, b.z, 0);
  await g.step(5);
  assert.equal((await g.call('boat')).aboard, true);
  assert.match(await g.page.textContent('#msg'), /vänster spak.*R2/);
  await push([0, 0, 0, 0], [R2], 2); await set();
  const c = await g.call('boat');
  assert.ok(Math.hypot(c.x - b.x, c.z - b.z) > 1, 'the boat moves');
  assert.match(await bar(), /Elmotor/);
  await tap(A);
  assert.equal((await g.call('boat')).aboard, false);
});

test('the Coronet race: a jump does not answer the start card, then wheel and levers', async () => {
  await g.call('restart');
  const c = await g.call('coronet');
  await g.call('teleport', c.x + 7, c.z, 0);
  await g.step(2);
  assert.equal((await g.state()).asking, true);
  await set(undefined, [A]); await g.step(2); await set(); await g.step(2);
  assert.equal((await g.state()).asking, true, 'a press just as the card comes up is not an answer');
  assert.equal(await framed(), 'ck-ask-y');
  await g.shot('gamepad-card');
  await tap(A);
  await g.until(s => s.minigame === 'race', 'the race');
  await push([0.8, 0, 0, 0], [R2], 0.6);
  let b = await g.page.evaluate(() => ({ L: __race.state.thrL, R: __race.state.thrR, w: __race.state.wheel }));
  assert.ok(b.L > 0.4 && Math.abs(b.L - b.R) < 0.01 && b.w > 0.6, JSON.stringify(b));
  await push([0, 0, 0, 0], [L2, L1], 0.4);
  b = await g.page.evaluate(() => ({ L: __race.state.thrL, R: __race.state.thrR }));
  assert.ok(b.L < b.R - 0.2, 'with L1 only the port lever moves');
  await tap(X);
  assert.equal(await g.page.evaluate(() => __race.state.thrL), 0, 'X is neutral');
  await g.shot('gamepad-race');
  await tap(B);
  assert.equal((await g.state()).minigame, 'race', 'B does not leave a race by mistake');
  await tap(MENU);
  await g.until(s => !s.minigame, 'Bolmsö');
});

test('cycling with Oskar: the menu, jumping, steering, braking and pumping', async () => {
  await g.call('restart');
  await g.page.evaluate(() => __mtb.start(() => {}));
  await g.until(s => s.minigame === 'mtb', 'the drive');
  await g.page.evaluate(() => __mtb._go('menu'));
  await g.step(3);
  assert.equal(await framed(), 'mh-go-trail');
  await g.shot('gamepad-mtb-menu');
  await tap(A);
  await g.until(() => true, 'the fade');
  for (let i = 0; i < 40 && await g.page.evaluate(() => __mtb.mode) !== 'trail'; i++) await g.page.waitForTimeout(50);
  await g.seconds(5);
  await set([-1, 0, 0, 0], [B]); await g.step(2);
  assert.deepEqual(await g.page.evaluate(() => [__mtb._K.ArrowLeft, __mtb._K.ArrowDown]), [1, 1]);
  await set(); await g.step(2);
  assert.deepEqual(await g.page.evaluate(() => [__mtb._K.ArrowLeft, __mtb._K.ArrowDown]), [0, 0]);
  await g.seconds(1);
  await set(undefined, [A]); await g.step(3);
  assert.equal(await g.page.evaluate(() => __mtb._E.air), true, 'A jumps');
  await set();
  await g.shot('gamepad-trail');
  await tap(MENU);
  await g.until(s => !s.minigame, 'Bolmsö');
});

test('Skip-Bo: choose the game, pick a card, discard it', async () => {
  await g.call('restart');
  await g.page.evaluate(() => __skipbo.start([0, 0]));
  await g.step(3);
  await tap(A);
  await g.step(3);
  assert.equal(await visible('#sb-over'), false);
  await frameOn(/^h/, DOWN).catch(() => {});
  const onHand = () => g.page.evaluate(() => {
    const r = document.getElementById('pad-ring').getBoundingClientRect(), y = r.top + r.height / 2, h = document.querySelector('#skipbo .hand').getBoundingClientRect();
    return y > h.top && y < h.bottom;
  });
  assert.ok(await onHand(), 'down leads to the hand');
  await tap(A);
  assert.equal(await g.page.locator('#skipbo .sbc.sel').count(), 1);
  await g.shot('gamepad-skipbo');
  await tap(B);
  assert.equal(await g.page.evaluate(() => __skipbo.active), true, 'B does not throw the game away');
  await tap(UP); await tap(A);
  assert.equal(await g.page.locator('#skipbo .hand .sbc').count(), 4, 'the card lies on a discard pile');
  await tap(MENU);
  assert.equal(await g.page.evaluate(() => __skipbo.active), false);
});

test('Ladcasinot: play darts, step back to the aisle, look around and leave', async () => {
  await g.call('restart');
  const d = await g.call('casinoDoor');
  await g.call('teleport', d.x - 1.3 * d.ux, d.z - 1.3 * d.uz, d.h);
  await g.step(2);
  await tap(A);
  const casino = async () => (await g.state()).casino;
  assert.equal((await casino()).tab, 'lobby');
  await g.shot('gamepad-casino');
  await frameOn(/Pilkastning/, RIGHT, DOWN, LEFT);
  await tap(A); await tap(A);
  for (let i = 0; i < 3; i++) await tap(A);
  assert.equal((await casino()).darts.count, 3, 'three darts');
  await tap(B);
  assert.equal((await casino()).tab, 'lobby', 'B goes back to the aisle');
  const yaw = await g.page.evaluate(() => JSON.stringify(__test.state().casino.stable));
  await push([0, 0, 1, 0], [], 0.5); await set(); await g.step(2);
  await g.shot('gamepad-casino-look');
  assert.ok(yaw);
  await tap(B);
  assert.equal((await casino()).tab, null);
});

test('bird watching: choose the telescope by its label, go out and answer', async () => {
  await g.call('restart');
  await g.page.evaluate(() => __birds.showRoom());
  await g.step(3, 1 / 60, true);
  await g.step(3);
  assert.equal(await framed(), 'br-go');
  const yaw = await g.page.evaluate(() => __room.st.yaw);
  await push([0, 0, 0.6, 0], [], 0.3); await set(); await g.step(1, 1 / 60, true);
  assert.ok(await g.page.evaluate(() => __room.st.yaw) < yaw, 'the right stick looks right');
  await push([0, 0, -0.6, 0], [], 0.3); await set(); await g.step(1, 1 / 60, true);
  await frameOn(/Tubkikare|Kikare|Kamera/, UP, LEFT, RIGHT);
  await g.shot('gamepad-birdroom');
  const want = await framed();
  await tap(A);
  assert.ok(want.includes({ kikare: 'Kikare', tub: 'Tubkikare', kamera: 'Kamera' }[await g.page.evaluate(() => __room.st.sel)]));
  await frameOn(/^br-go$/, DOWN);
  await tap(A);
  for (let i = 0; i < 60 && !await g.page.evaluate(() => __birds.st.bird); i++) { await g.page.waitForTimeout(100); await g.step(1); }
  await tap(RIGHT);
  await g.shot('gamepad-birds');
  await tap(A);
  assert.ok(await g.page.evaluate(() => __birds.st.answered || __birds.st.myWrong), 'A answers');
  await tap(B);
  assert.equal(await g.page.evaluate(() => __birds.active), true);
  await tap(MENU);
  assert.equal(await g.page.evaluate(() => __birds.active), false);
});

test('Oskar\'s question leaves A free only for the answer, and the elk runs on', async () => {
  await g.call('restart');
  await g.page.evaluate(() => { window.__yes = null; __mtb.invite(yes => { window.__yes = yes; }); });
  const a = (await g.state()).elk;
  await push([0, -1, 0, 0], [], 1); await set();
  const b = (await g.state()).elk;
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 1);
  await tap(RIGHT); await tap(A);
  assert.equal(await g.page.evaluate(() => window.__yes), false, 'the second button says no');
});

test('started from the Steam library, the start screen tells what to do until the controls are heard from', async () => {
  const d = await openGame({ query: '&deck' });
  try {
    assert.ok(await d.page.isVisible('#deck-note'));
    await d.page.evaluate(() => { navigator.getGamepads = () => [{ connected: true, mapping: 'standard', axes: [0, 1, 0, 0], buttons: [] }]; });
    await d.step(2);
    assert.equal(await d.page.isVisible('#deck-note'), false);
  } finally { await d.close(); }
  assert.equal(await visible('#deck-note'), false, 'never in an ordinary browser');
});

test('the end screen, and the keyboard takes over again', async () => {
  await g.call('restart');
  await g.page.evaluate(() => document.getElementById('end').classList.add('on'));
  await g.step(3);
  assert.equal(await framed(), 'play-again');
  await tap(A);
  assert.equal(await visible('#end'), false);
  await g.press('KeyW');
  assert.equal(await g.page.evaluate(() => document.body.classList.contains('pad')), false);
  assert.ok(await visible('#keys-bar'));
  assert.equal(await visible('#pad-bar'), false);
});
