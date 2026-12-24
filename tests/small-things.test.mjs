// Small glitches from the playtests, all in one loaded game: texts, buttons that cover each other, and things the elk or
// the tractor went through.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

let g;
const run = (fn, arg) => g.page.evaluate(fn, arg);
const message = () => run(() => document.getElementById('msg').textContent);
before(async () => { g = await openGame(); await g.start(); await g.seconds(0.5); });
after(async () => { if (g) await g.close(); await shutdown(); });

test('texts: a farmer called Nils, a mailbox that nobody calls the police for, and the keys told about once', async () => {
  await run(() => {
    const F = __farm, t = F.tractors.find(t => /Nils/.test(t.name));
    for (const o of F.tractors) { o.holdCd = 99; o.hold = 0; o.wait = 60; o.promptShown = o !== t; }
    __test.teleport(t.wx + 8 * Math.cos(t.wh), t.wz - 8 * Math.sin(t.wh), 0);
    __test.step(2);
  });
  assert.equal(await message(), 'Hoppa upp på Bonden Nils hövagn!');

  // a mailbox that stands well away from houses and other mailboxes, so nothing else is hit
  const boxes = await g.call('props', 'mailbox');
  const mb = boxes[await run(boxes => {
    const free = boxes.map(m => Math.min(...__bld.concat(boxes.filter(b => b !== m)).map(b => Math.hypot(b.x - m.x, b.z - m.z))));
    return free.indexOf(Math.max(...free));
  }, boxes)];
  await g.call('teleport', mb.x - 2.2, mb.z, Math.PI / 2);
  await g.press('KeyF');
  await g.seconds(0.2);
  const s = await g.state();
  assert.equal(s.police.smashed, 1);
  assert.equal(s.police.stars, 0);
  assert.doesNotMatch(await message(), /Efterlyst/);

  // the family walk about the yard and may pass by: only Urban speaks here
  await run(() => { const u = __barn.urban; for (const a of __fam.people) a.talkCd = 99; u.talkCd = 0; __test.teleport(u.x + 3, u.z, 0); __test.step(3); });
  assert.match(await message(), /ladnycklarna/);
  assert.equal((await message()).match(/norra gaveln/g).length, 1);
});

test('results: the difference on the pump track is the one between the two times shown', async () => {
  assert.equal(await run(() => fmt(64.26)), '1:04,3');
  const shown = await run(() => fmtDiff(64.26, 60.34));   // 1:04,3 and 1:00,3
  assert.equal(shown, '+4,0 s');
});

test('kantareller: Esc in the pause menu closes the menu, not the contest', async () => {
  await run(() => { __test.teleport(__svamp.START.x, __svamp.START.z, 0); __svamp.start(); __test.step(2); });
  await run(() => document.getElementById('pause-btn').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
  assert.equal((await g.state()).paused, true);
  await g.press('Escape');
  assert.equal((await g.state()).paused, false);
  assert.equal((await g.state()).minigame, 'svamp');
  await g.press('Escape');
  assert.equal((await g.state()).minigame, null);
});

test('Skip-Bo: everybody has five cards from the start, and the elk stands on the ground when it comes out', async () => {
  const r = await run(() => {
    const e = __elk, H = __test.skipboHouse(), x = H.door.x - 4 * H.s, z = H.door.z + 4 * H.c;
    e.y = __hAt(x, z) + 0.9;   // as on the porch
    __skipbo.start([x, z]);
    document.querySelector('#sb-overbox [data-n="10"]').click();
    const hands = [...document.querySelectorAll('#skipbo .opp .who span')].map(s => parseInt(s.textContent));
    __skipbo.exit();
    return { hands, above: e.y - __hAt(e.x, e.z) };
  });
  assert.deepEqual(r.hands, [5, 5]);
  assert.ok(r.above < 0.1, `${r.above.toFixed(2)} m up in the air`);
});

test("the family's parked cars stop the elk and Urban's tractor", async () => {
  const r = await run(() => {
    const e = __elk, tr = __barn.tractor, out = {};
    const across = (c, x, z) => (x - c.x) * Math.cos(c.h) - (z - c.z) * Math.sin(c.h);
    for (const c of __fam.cars) {
      const at = u => [c.x + u * Math.cos(c.h), c.z - u * Math.sin(c.h)], keep = { x: tr.x, z: tr.z, h: tr.h };
      let elk = Infinity, tractor = Infinity;
      for (const side of [-1, 1]) {
        const h = Math.atan2(-side * Math.cos(c.h), side * Math.sin(c.h));
        __test.teleport(...at(side * 2.6), h); __test.face(h);
        for (const code of ['AltLeft', 'KeyW']) dispatchEvent(new KeyboardEvent('keydown', { code }));
        for (let i = 0; i < 90; i++) { __test.step(1); elk = Math.min(elk, side * across(c, e.x, e.z)); }
        for (const code of ['AltLeft', 'KeyW']) dispatchEvent(new KeyboardEvent('keyup', { code }));
        const [x, z] = at(side * 4);
        Object.assign(tr, { x, z, h, v: 0, steer: 0 });
        for (let i = 0; i < 60; i++) { __barn.drive(1 / 30, 1, 0, false); tractor = Math.min(tractor, side * across(c, tr.x, tr.z)); }
      }
      Object.assign(tr, keep, { v: 0 });
      out[c.kind] = [elk, tractor];
    }
    return out;
  });
  for (const [kind, [elk, tractor]] of Object.entries(r)) {
    assert.ok(elk > 1.2 && elk < 2, `${kind}: the elk gets to ${elk.toFixed(1)} m from its middle`);
    assert.ok(tractor > 1.2, `${kind}: the tractor gets to ${tractor.toFixed(1)} m from its middle`);
  }
});

test('the posts with string lights at Qstar are solid, and the guardrails reach above the steepest roadway', async () => {
  const r = await run(() => {
    const T = __tann, [ax, az] = T.boxes[0], F = __farm;
    return { posts: T.posts?.map(([x, z]) => T.boxes.some(b => Math.hypot(b[0] - x, b[1] - z) < 0.1)),
      low: Math.min(...F.rails.map((r, k) => { const d = F.decks[k >> 1]; return r[4] + r[5] - Math.max(d.yStart, d.yEnd); })) };
  });
  assert.deepEqual(r.posts, [true, true]);
  assert.ok(r.low > 0.6, `a guardrail reaches ${r.low.toFixed(2)} m above the roadway`);
});

test('screen: the key bar on one line, readable buttons, a police warning on top of a place card', async () => {
  await g.page.setViewportSize({ width: 1440, height: 800 });
  assert.ok((await g.page.locator('#keys-bar').boundingBox()).height < 45, 'the key bar has one line at 1440 px');
  const buttons = await run(() => ['go', 'resume', 'play-again'].map(id => { const c = getComputedStyle(document.getElementById(id)); return c.fontSize + ' ' + c.fontWeight; }));
  assert.deepEqual(buttons, Array(3).fill('17px 700'));

  await g.press('KeyG');
  const close = await run(() => {
    const b = document.getElementById('guide-close'), r = b.getBoundingClientRect(), range = document.createRange();
    range.selectNodeContents(b);
    const t = range.getBoundingClientRect();
    return [t.left + t.width / 2 - r.left - r.width / 2, t.top + t.height / 2 - r.top - r.height / 2].map(Math.abs);
  });
  assert.ok(Math.max(...close) < 1.5, `the cross is ${close.map(v => v.toFixed(1))} px from the middle of its button`);
  await g.press('Escape');

  await run(() => document.body.classList.add('touch'));
  // an upright phone where the browser's own bars take height: the prompt at an entrance covers no button and no hint
  for (const [width, height] of [[390, 600], [360, 560], [412, 590]]) {
    await g.page.setViewportSize({ width, height });
    const covered = await run(() => {
      const prox = document.getElementById('guide-prox'), box = s => document.querySelector(s).getBoundingClientRect();
      prox.hidden = false; prox.textContent = 'Altandörren — Gå in i Urbans fågelrum';
      const p = box('#guide-prox'), over = ['#touch-hint', '#zoom', '#bash', '#jump', '#bellow', '#pause-btn'].filter(s => { const b = box(s); return p.left < b.right && b.left < p.right && p.top < b.bottom && b.top < p.bottom; });
      prox.hidden = true;
      return over;
    });
    assert.deepEqual(covered, [], `${width}x${height}`);
  }
  await g.page.setViewportSize({ width: 667, height: 375 });
  await g.press('KeyM');
  const top = await run(() => {
    const tip = document.getElementById('guide-map-tip'), box = document.getElementById('arrest-box'), hidden = tip.hidden;
    tip.hidden = false; box.classList.add('on');
    const z = s => +getComputedStyle(document.querySelector(s)).zIndex, out = z('#warn-stack') > z('#guide-map-tip');
    tip.hidden = hidden; box.classList.remove('on');
    return out;
  });
  assert.ok(top, '"POLISEN GRIPER DIG!" is above the card');
  await run(() => document.body.classList.remove('touch'));
  await g.press('Escape');
  await g.page.setViewportSize({ width: 960, height: 600 });
});

test('big map: the tap that opens a card or closes the map does not press the button that lies under it', async () => {
  await g.press('KeyM');
  await g.step(2, 1 / 60, true);
  const r = await run(async () => {
    const mm = document.getElementById('mm'), b = mm.getBoundingClientRect();
    const tap = target => {
      for (const type of ['pointerdown', 'pointerup']) mm.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', clientX: b.left + 8, clientY: b.top + 60 }));
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));   // the browser aims the click at what is there now
    };
    const button = document.getElementById('guide-btn');
    tap(button);
    const first = document.getElementById('guide-panel').open;
    await new Promise(r => setTimeout(r, 450));
    button.click();
    return { closed: !mm.classList.contains('big'), first, second: document.getElementById('guide-panel').open };
  });
  assert.deepEqual(r, { closed: true, first: false, second: true });
  await g.press('Escape');
});

test('casino: two buttons hit at once open one game, and it goes on', async () => {
  const tab = await run(() => {
    __test.restart();
    const d = __test.casinoDoor(), press = label => [...document.querySelectorAll('#casino button')].find(b => b.textContent.endsWith(label)).click();
    __test.teleport(d.x - d.ux, d.z - d.uz, d.h); __test.step(3);
    document.getElementById('ck-ask-y').click();
    press('Råna casinot!'); press('Kortbordet');   // two fingers, before the next picture
    __test.step(3);
    const { tab } = __test.state().casino;
    press('Tillbaka till Bolmsö');
    return tab;
  });
  assert.equal(tab, 'heist');
});

test('the Coronet race starts when the browser refuses to store anything', async () => {
  await run(() => {
    __test.restart();
    window.__storage = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('denied', 'SecurityError'); } });
    const c = __test.coronet();
    __test.teleport(c.x + 20, c.z); __test.step(30); __test.teleport(c.x + 5, c.z); __test.step(9);
    document.getElementById('ck-ask-y').click();
  });
  try { await g.until(s => s.minigame === 'race', 'the race to start'); } finally {
    await run(() => Object.defineProperty(window, 'localStorage', window.__storage));
  }
  assert.deepEqual(g.errors, []);
  await g.press('Escape');
});

test('an error in one frame does not freeze the game', async () => {
  const frames = await run(async () => {
    __test.restart();
    const update = __barn.update;
    let n = 0;
    __barn.update = (...args) => { if (++n === 1) throw new Error('one bad frame'); return update(...args); };
    __test.resume();
    for (let i = 0; i < 300 && n < 3; i++) await new Promise(done => setTimeout(done, 100));
    __test.step(0);
    __barn.update = update;
    return n;
  });
  assert.ok(frames >= 3, `${frames} frame(s) after the error`);
  assert.equal(g.errors.filter(e => /one bad frame/.test(e)).length, g.errors.length);
  await run(() => { document.getElementById('err').textContent = ''; });
  g.errors.length = 0;
});

test('bird room: dragging looks round at a calm pace, the way the finger pulls', async () => {
  await run(() => __birds.showRoom());
  await g.step(1, 1 / 60, true);
  const drag = async (dx, dy) => {
    const at = () => run(() => ({ yaw: __room.st.yaw, pitch: __room.st.pitch })), a = await at();
    await g.page.mouse.move(480, 200);
    await g.page.mouse.down();
    await g.page.mouse.move(480 + dx, 200 + dy, { steps: 5 });
    await g.page.mouse.up();
    const b = await at();
    return { yaw: b.yaw - a.yaw, pitch: b.pitch - a.pitch };
  };
  // 100 px is a fair bit of the screen: it should turn the head some 10 to 60 degrees, not spin the room round
  const right = await drag(100, 0), left = await drag(-100, 0), down = await drag(0, 50);
  assert.ok(right.yaw > 0.17 && right.yaw < 1.05, `100 px to the right turns ${right.yaw.toFixed(2)} rad`);
  assert.ok(Math.abs(right.yaw + left.yaw) < 1e-6, 'and back again');
  assert.ok(down.pitch > 0.05 && down.pitch < 0.6 && Math.abs(down.yaw) < 1e-6, `50 px down tilts ${down.pitch.toFixed(2)} rad`);
  await g.page.click('#br-leave');
  assert.equal((await g.state()).minigame, null);
  assert.deepEqual(g.errors, []);
});
