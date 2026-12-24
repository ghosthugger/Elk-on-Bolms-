// Gameplay rules from CONSTITUTION.md and gamedescription.md, checked by playing short scripted scenes
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

let g;
before(async () => { g = await openGame(); });
after(async () => { if (g) await g.close(); await shutdown(); });   // must not throw, or the browser keeps the run alive

// A fresh run for each test, with the elk at the start. Reloading the page takes a minute on a CI runner,
// so the run is restarted the way the "Spela igen" button does it.
let first = true;
async function freshRun() {
  if (first) { first = false; await g.start(); } else await g.call('restart');
  await g.seconds(0.5);
  const s = await g.state();
  assert.equal(s.got, 0); assert.equal(s.police.heat, 0); assert.equal(s.ended, false);
}

const heading = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);

test('rule 7: an elk that only runs past villagers gets no police', async () => {
  await freshRun();
  const props = await g.call('props');
  const clear = (a, b) => props.every(p => distToSegment(p, a, b) > 8);
  let passed = 0;
  for (const v of await g.call('villagers')) {
    // Gallop past 3 m to the side of the villager, on a line with nothing to smash (galloping into things is mischief)
    const from = { x: v.x - 30, z: v.z + 3 }, to = { x: v.x + 30, z: v.z + 3 };
    if (!clear(from, to)) continue;
    await g.call('teleport', from.x, from.z, heading(from, to));
    await g.hold(['ShiftLeft', 'KeyW'], 6);
    await g.seconds(15);   // time for anyone who panicked to call 112
    if (++passed === 5) break;
  }
  assert.ok(passed >= 3, `galloped past ${passed} villagers`);
  const s = await g.state();
  assert.ok(s.police.spooked >= 1, 'at least one villager was startled, so the test means something');
  assert.deepEqual(s.why, [], 'reasons for police heat');
  assert.equal(s.police.stars, 0, 'police stars');
});

function distToSegment(p, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(p.x - a.x - t * dx, p.z - a.z - t * dz);
}

test('mischief: ramming a mailbox smashes it and makes the neighbours watch out', async () => {
  await freshRun();
  const mb = (await g.call('props', 'mailbox'))[0];
  await g.call('teleport', mb.x - 2.2, mb.z, Math.PI / 2);   // facing +x, towards the mailbox
  await g.press('KeyF');
  await g.seconds(1);
  const s = await g.state();
  assert.equal(s.police.smashed, 1, 'smashed things');
  assert.ok(s.police.heat > 0, 'police heat goes up');
});

test('apples: eating one counts up, and the run ends at 25', async () => {
  await freshRun();
  const apples = await g.call('apples');
  assert.equal(apples.length, 30, 'apples on the map');
  await g.call('teleport', apples[0].x, apples[0].z);
  await g.seconds(0.5);
  assert.equal((await g.state()).got, 1);
  assert.equal(await g.page.textContent('#cnt'), '1');
  for (const a of apples.slice(1, 25)) {
    await g.call('teleport', a.x, a.z);
    await g.seconds(0.3);
  }
  const s = await g.state();
  assert.equal(s.got, 25);
  assert.equal(s.ended, true, 'the run is over');
  assert.ok(await g.page.isVisible('#win'), 'the end screen shows');
  assert.ok(!(await g.page.isVisible('#saveBox')), 'test mode cannot save a high score');
});

test('minigame: the Coronet asks first, then starts and leaves back to Bolmsö', async () => {
  await freshRun();
  assert.equal(await g.page.locator('#race-hud').count(), 0);
  const c = await g.call('coronet');
  async function approach() {
    // Let the island see the elk outside the buoy's rearm radius before approaching.
    await g.call('teleport', c.x + 20, c.z, -Math.PI / 2);
    await g.seconds(0.5);
    await g.call('teleport', c.x + 5, c.z, -Math.PI / 2);
    await g.seconds(0.5);
    assert.equal((await g.state()).asking, true, 'the start card is up');
  }
  await approach();
  assert.equal(await g.page.evaluate(() => !!window.__race), false, 'an invitation does not build the course');
  await g.page.evaluate(() => {
    document.getElementById('siren-edge').classList.add('on');
    document.getElementById('vignette').classList.add('on');
  });
  await g.press('Digit1');
  await g.until(s => s.minigame === 'race', 'the race to start');   // it fades in on a real-time timer
  await g.step(1, 1 / 60, true);
  assert.equal(await g.page.textContent('#rh-big'), '3', 'countdown starts at 3, not 4');
  const overlaysHidden = await g.page.evaluate(() =>
    ['siren-edge', 'vignette'].every(id => document.getElementById(id).style.display === 'none'));
  assert.ok(overlaysHidden, 'siren and vignette overlays are hidden during the race');
  const rollovers = await g.page.evaluate(() => {
    const r = window.__race.race, saved = r.time;
    const out = [];
    for (const t of [59.96, 599.96]) { r.time = t; window.__test.step(1); out.push(document.getElementById('rh-time').textContent); }
    r.time = saved;
    return out;
  });
  assert.deepEqual(rollovers, ['1:00,0', '10:00,0'], 'race timer formats minute rollovers without :60.0');
  await g.step(30, 1 / 60, true);
  await g.shot('coronet-race');
  const course = await g.page.evaluateHandle(() => window.__race);
  await g.press('Escape');
  const s = await g.until(s => s.minigame === null, 'the elk to be back on Bolmsö');
  assert.equal(s.ended, false);
  const overlaysRestored = await g.page.evaluate(() => {
    const ok = ['siren-edge', 'vignette'].every(id => document.getElementById(id).style.display !== 'none');
    document.getElementById('siren-edge').classList.remove('on');
    document.getElementById('vignette').classList.remove('on');
    return ok;
  });
  assert.ok(overlaysRestored, 'siren and vignette overlays are restored on exit');
  await approach();
  await g.press('Digit1');
  await g.until(s => s.minigame === 'race', 'second race');
  assert.ok(await course.evaluate(first => first && first === window.__race));
  await course.dispose();
  await g.press('Escape');
  await g.until(s => s.minigame === null, 'second return');
  assert.deepEqual(g.errors, [], 'JavaScript errors');
});

test('bird room is built on entry and reused after restarting', async () => {
  await freshRun();
  assert.equal(await g.page.locator('#birdroom').count(), 0);
  assert.equal(await g.page.evaluate(() => performance.getEntriesByType('resource').some(r => r.name.includes('/assets/birds/'))), false);
  await g.page.evaluate(() => window.__birds.showRoom());
  await g.step(1, 1 / 60, true);
  assert.ok(await g.page.isVisible('#birdroom'));
  const roomIsolated = await g.page.evaluate(() =>
    ['siren-edge', 'vignette', 'arrest-box', 'wolf-warn'].every(id => {
      const el = document.getElementById(id);
      return getComputedStyle(el).visibility === 'hidden' || el.getClientRects().length === 0;
    }));
  assert.ok(roomIsolated, 'island warning/siren/vignette overlays are hidden in the bird room');
  await g.call('restart');
  assert.ok(await g.page.isHidden('#birdroom'));
  assert.equal(await g.page.evaluate(() => document.body.classList.contains('br-hide')), false, 'br-hide cleared on restart');
  await g.page.evaluate(() => window.__birds.showRoom());
  assert.equal(await g.page.locator('#birdroom').count(), 1);
  await g.page.click('#br-leave');
  assert.equal((await g.state()).minigame, null);
  assert.deepEqual(g.errors, []);
});

test('MTB renders the driver and rider on first use', async () => {
  await freshRun();
  await g.page.evaluate(() => {
    document.getElementById('siren-edge').classList.add('on');
    document.getElementById('vignette').classList.add('on');
    window.__mtb.start();
  });
  await g.until(s => s.minigame === 'mtb', 'drive to start');
  await g.step(1, 1 / 60, true);
  assert.ok(await g.page.evaluate(() => ['siren-edge', 'vignette'].every(id => document.getElementById(id).style.display === 'none')), 'siren and vignette hidden during MTB');
  await g.page.evaluate(() => window.__mtb._go('trail'));
  await g.step(1, 1 / 60, true);
  // Pump track counts 3 full laps after the 3m rollout crossing, not 2 laps + 3m
  const crossings = await g.page.evaluate(() => {
    const m = window.__mtb;
    m._go('pump');
    const e = m._PE, o = m._PO, len = e.s + 3, dt = 1 / 60;
    for (let i = 0; i < 240 && m._st.phase === 'count'; i++) m._pumpStep(dt);
    const out = [];
    for (let i = 0; i < 4; i++) {
      e.s = o.s = len - 0.001; e.v = o.v = 6;
      m._pumpStep(dt);
      out.push({ lap: e.lap, laps: e.laps.length, finished: e.finished, oskarLap: o.lap, oskarFinished: o.finished });
    }
    return out;
  });
  assert.deepEqual(crossings, [
    { lap: 0, laps: 0, finished: false, oskarLap: 0, oskarFinished: false },
    { lap: 1, laps: 1, finished: false, oskarLap: 1, oskarFinished: false },
    { lap: 2, laps: 2, finished: false, oskarLap: 2, oskarFinished: false },
    { lap: 3, laps: 3, finished: true, oskarLap: 3, oskarFinished: true },
  ]);
  // Narrow HUD layout checks (no extra browser boot)
  const origVp = g.page.viewportSize();
  await g.page.setViewportSize({ width: 390, height: 760 });
  const hudCheck = await g.page.evaluate(() => {
    const hits = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const rect = s => document.querySelector(s).getBoundingClientRect();
    window.__mtb._go('menu');
    const menuHomeHidden = getComputedStyle(document.getElementById('mh-home')).display === 'none';
    window.__mtb._go('trail');
    document.getElementById('mh-gap').textContent = 'Oskar före 12,3 s';
    const trail = {
      homeTop: hits(rect('#mh-home'), rect('#mh-top')),
      topSpd: hits(rect('#mh-top'), rect('#mtb-hud .spd')),
      spdProg: hits(rect('#mtb-hud .spd'), rect('#mh-prog')),
    };
    window.__mtb._go('pump');
    const keys = rect('#mh-keys'), meter = rect('#mh-meter');
    const desktopKeysFit = keys.left >= 0 && keys.right <= innerWidth && !hits(keys, meter);
    document.body.classList.add('touch');
    const touchPumpClear = !hits(rect('#mh-meter'), rect('#mh-p'));
    document.body.classList.remove('touch');
    return { menuHomeHidden, trail, desktopKeysFit, touchPumpClear };
  });
  await g.page.setViewportSize(origVp);
  assert.equal(hudCheck.menuHomeHidden, true, 'duplicate Home button hidden on arrival menu');
  assert.equal(hudCheck.trail.homeTop, false, '390px trail: Home clears Top');
  assert.equal(hudCheck.trail.topSpd, false, '390px trail: Top clears Speed');
  assert.equal(hudCheck.trail.spdProg, false, '390px trail: Speed clears Progress bar');
  assert.equal(hudCheck.desktopKeysFit, true, '390px desktop pump: keys bar fits and clears meter');
  assert.equal(hudCheck.touchPumpClear, true, '390px touch pump: PUMPA clears meter');
  await g.call('restart');
  assert.ok(await g.page.evaluate(() => {
    const ok = ['siren-edge', 'vignette'].every(id => document.getElementById(id).style.display !== 'none');
    document.getElementById('siren-edge').classList.remove('on');
    document.getElementById('vignette').classList.remove('on');
    return ok;
  }), 'siren and vignette restored after MTB restart');
  assert.deepEqual(g.errors, []);
});

test("minigame: Skip-Bo starts at the door of Åsa and Oskar's house, not by brushing a wall", async () => {
  await freshRun();
  const H = await g.call('skipboHouse');
  // a point in the house's frame: u along the long wall, v out through the front door's wall
  const at = (u, v) => ({ x: H.x + u * H.c - v * H.s, z: H.z + u * H.s + v * H.c });
  const openSoon = async () => { await g.seconds(0.3); await g.page.waitForTimeout(1200); await g.step(2); return (await g.state()).minigame; };

  // Trot along the back wall, 1 m out: nothing happens
  const a = at(-H.hw - 12, -H.hd - 1), b = at(H.hw + 12, -H.hd - 1);
  await g.call('teleport', a.x, a.z, heading(a, b));
  await g.hold(['KeyW'], 5);
  assert.equal(await openSoon(), null, 'trotting past the back wall starts Skip-Bo');

  // Trot along the front, past the door, 1 m out: still nothing (the elk is not facing the door)
  const c = at(-H.hw - 12, H.hd + 1), d = at(H.hw + 12, H.hd + 1);
  await g.call('teleport', c.x, c.z, heading(c, d));
  await g.hold(['KeyW'], 5);
  assert.equal(await openSoon(), null, 'trotting past the front door starts Skip-Bo');

  // Walk up the porch steps to the door: Alva and Jonathan ask which game to play
  const from = at(H.door.u, H.door.v + 8), door = { x: H.door.x, z: H.door.z };
  await g.call('teleport', from.x, from.z, heading(from, door));
  await g.hold(['AltLeft', 'KeyW'], 6);
  assert.equal(await openSoon(), 'skipbo', 'walking up to the door starts Skip-Bo');
  await g.press('Escape');
  const s = await g.state();
  assert.equal(s.minigame, null, 'Esc leaves Skip-Bo');
  assert.equal(s.ended, false);
  assert.deepEqual(g.errors, [], 'JavaScript errors');
});
