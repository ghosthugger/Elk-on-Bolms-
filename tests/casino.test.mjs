import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

let desktop;
after(shutdown);
async function visit(phone, play) {
  const g = phone ? await openGame({ phone, manual: true }) : desktop ??= await openGame({ seed: 382, manual: true });
  try {
    await g.step(1);
    if ((await g.state()).started) await g.call('restart'); else await g.start();
    const d = await g.call('casinoDoor');
    async function place(distance, side = 0, heading = d.h) {
      await g.call('teleport', d.x - distance * d.ux - side * d.uz, d.z - distance * d.uz + side * d.ux, heading);
      await g.step(2);
    }
    async function knock() {
      await place(7);
      await place(3.2);
      await g.hold(['KeyW'], 0.45);
      const s = await g.state();
      assert.equal(s.asking, true, JSON.stringify(s));
      // Let the browser finish releasing pointer lock before answering the card.
      if (!phone) await g.page.waitForFunction(() => !document.pointerLockElement);
    }
    async function outside() {
      const s = await g.state();
      assert.equal(s.minigame, null); assert.equal(s.paused, false);
      assert.ok(Math.cos(s.elk.h - d.h) < -0.9);
      assert.ok(Math.abs(Math.hypot(s.elk.x - d.x, s.elk.z - d.z) - 3) < 0.1);
    }
    await play(g, { place, knock, outside, d, state: async () => (await g.state()).casino });
    assert.deepEqual(g.errors, []);
  } finally { if (phone) await g.close(); }
}

test('southern door requires facing, rearms after declining, and returns the elk to the yard', () =>
  visit(false, async (g, { place, knock, outside, d }) => {
    await place(1.7, 3);
    assert.equal((await g.state()).asking, false);
    await place(1.7, 0, d.h + Math.PI / 2);
    assert.equal((await g.state()).asking, false);
    for (const key of ['Escape', 'Digit2']) {
      await knock(); await g.press(key); await place(1.7);
      assert.equal((await g.state()).asking, false);
      assert.equal((await g.state()).minigame, null);
    }
    // Hold back the card's unlock notification until after Escape. The browser
    // can also decline the request to lock the mouse again during Escape.
    await g.page.waitForSelector('#reticle.on', { state: 'attached' });
    await g.page.evaluate(() => {
      document.addEventListener('pointerlockchange', e => e.stopImmediatePropagation(), { capture: true, once: true });
    });
    await knock(); await g.press('Digit1');
    assert.equal((await g.state()).minigame, 'casino');
    await g.page.evaluate(() => {
      const request = Element.prototype.requestPointerLock;
      Element.prototype.requestPointerLock = () => Promise.reject(new Error('Escape'));
      window.deliverUnlock = () => {
        Element.prototype.requestPointerLock = request;
        document.dispatchEvent(new Event('pointerlockchange'));
      };
    });
    await g.press('Escape');
    await g.page.evaluate(() => window.deliverUnlock());
    await outside();
    await knock(); await g.press('Enter');
    await g.page.locator('#casino .menu [data-ck="3"]').focus();
    await g.press('Enter');
    assert.equal((await g.state()).casino.tab, 'poker');
    await g.page.locator('#casino header button').focus();
    await g.press('Enter');
    await outside();
    await knock(); await g.press('Enter');
    const recoveryVisible = await g.page.evaluate(() => {
      const overlay = document.getElementById('gl-lost');
      const reload = document.getElementById('gl-reload');
      overlay.classList.add('on');
      try {
        const r = reload.getBoundingClientRect();
        return reload.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      } finally { overlay.classList.remove('on'); }
    });
    assert.ok(recoveryVisible, 'graphics recovery button sits above Casino');
    await g.press('Digit1'); await g.press('Digit3'); await g.press('Digit8');
    await g.page.locator('#casino select').focus();
    await g.page.keyboard.press('Escape');
    assert.ok(await g.page.evaluate(() => !document.activeElement.closest('#casino')));
    await outside();
    const beforeMove = (await g.state()).elk;
    await g.hold(['KeyW'], 0.25);
    const afterMove = (await g.state()).elk;
    assert.ok(Math.hypot(afterMove.x - beforeMove.x, afterMove.z - beforeMove.z) > 0.1);
    await knock(); await g.press('Enter');
    await g.page.locator('#casino header button').click(); await outside();
  }));

test('peaceful games pay from the same purse, then a successful raid and a failed raid summon police', () =>
  visit(false, async (g, { knock, outside, state }) => {
    await knock(); await g.press('Enter');
    const before = await g.state();
    assert.equal(before.casino.treebux, 500);
    assert.equal(await g.page.textContent('#casino header strong'), '500 Treebux');
    await g.press('Digit1'); await g.press('Enter');
    assert.equal((await state()).spinning, true);
    await g.seconds(2);
    const r = await state();
    const reds = [1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36];
    assert.ok(r.last >= 0 && r.last <= 36);
    assert.equal(r.treebux, reds.includes(r.last) ? 525 : 475);
    await g.press('Digit3'); await g.press('Digit8');
    await g.page.locator('#casino select').selectOption('36');
    await g.press('Enter'); await g.seconds(2);
    const exact = await state();
    assert.equal(exact.treebux, r.treebux - 25 + (exact.last === 36 ? 900 : 0));
    await g.press('Digit4'); await g.press('Digit2'); await g.press('Enter');
    for (let i = 1; i <= 3; i++) {
      await g.press('Space');
      assert.equal((await state()).darts.count, i);
    }
    const d = await state(), points = d.darts.total;
    assert.equal(points, d.darts.hits.reduce((a, b) => a + b));
    assert.equal(d.treebux, exact.treebux - 25 + Math.floor(25 * (points >= 120 ? 4 : points >= 90 ? 2.5 : points >= 60 ? 1.5 : 0)));
    await g.press('Digit3'); await g.press('Digit3'); await g.press('Enter');
    for (const count of [0,3,4,5]) {
      assert.equal((await state()).poker.count, count);
      const visible = await g.page.evaluate(() => {
        const buttons = [...document.querySelectorAll('#casino nav button:enabled')];
        return buttons.length > 0 && buttons.every(b => {
          const r = b.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight;
        });
      });
      assert.ok(visible, `poker actions visible at board count ${count}`);
      await g.press('Enter');
    }
    const p = await state();
    assert.ok(p.poker.result);
    assert.equal(p.treebux, d.treebux - p.poker.paid + p.poker.prize);
    await g.press('Enter'); await g.press('Digit4');
    assert.equal((await state()).treebux, p.treebux - 10);
    await g.press('Enter'); await g.press('Digit2');
    if (!(await state()).poker.result) await g.press('Digit3');
    assert.ok((await state()).poker.result);
    const after = await g.state();
    assert.equal(after.runT, before.runT);
    assert.equal(after.police.heat, 0); assert.equal(after.police.stars, 0);
    assert.deepEqual(after.why, []);
    if (!after.casino.treebux) {
      await g.press('Digit2');
      assert.equal((await state()).treebux, 100);
    } else await g.press('Digit2');
    const purse = (await state()).treebux;
    await g.press('Digit4');
    for (const frames of [28,22,18]) { await g.step(frames); await g.press('Enter'); }
    await outside();
    const raid = await g.state();
    assert.equal(raid.casino.robbed, 1);
    assert.ok(raid.casino.treebux >= purse + 600 && raid.casino.treebux <= purse + 900);
    assert.ok(raid.police.stars >= 1 && raid.police.heat > 0);
    assert.ok(raid.why.includes('Rånade ladcasinot i Hjärtstorp!'));
    await knock(); await g.press('Enter'); await g.press('Digit4');
    assert.equal((await state()).tab, 'lobby');
    await g.press('Escape'); await g.call('restart');
    await knock(); await g.press('Digit1'); await g.press('Digit4'); await g.press('Enter');
    await outside();
    const failed = await g.state();
    assert.equal(failed.casino.treebux, 500); assert.equal(failed.casino.robbed, 0);
    assert.ok(failed.police.stars && failed.police.heat > 0);
    assert.ok(failed.why.includes('Försökte råna ladcasinot i Hjärtstorp!'));
  }));

test('phone touch controls, three darts and both exits', () =>
  visit(true, async (g, { knock, outside, state }) => {
    const tap = selector => g.page.locator(selector).tap();
    await knock(); await tap('#ck-ask-y');
    assert.equal((await g.state()).minigame, 'casino');
    for (const n of [1,3,2]) {
      await tap('#casino [data-ck="' + n + '"]');
      assert.ok(await g.page.locator('#casino').evaluate(el => el.scrollWidth <= el.clientWidth));
      if (n !== 2) await tap('#casino .back');
    }
    await tap('#casino [data-ck="1"]');
    for (let i = 0; i < 3; i++) await tap('#casino canvas');
    assert.equal((await state()).darts.count, 3);
    assert.ok((await state()).darts.total >= 75);
    await tap('#casino header button'); await outside();
    await knock(); await tap('#ck-ask-y'); await g.press('Escape'); await outside();
    assert.equal((await g.state()).police.heat, 0);
  }));

// Exercise the actual seed script and table modules without loading the island or
// consuming random numbers for villagers, weather and sound between bets.
test('seeded casino replay, empty purse, board boundaries and hand rankings', async () => {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  try {
    async function replay() {
      const page = await browser.newPage();
      await page.goto(new URL('../src/shell.html?test=382', import.meta.url).href);
      for (const name of ['choices', 'cards', 'casino']) {
        await page.addScriptTag({ url: new URL('../src/' + name + '.js', import.meta.url).href });
      }
      const result = await page.evaluate(() => {
        const casino = CASINO.create({ x: 0, z: 0, ux: 0, uz: 1, h: 0 }, o => o.onYes(), () => {});
        casino.approach({ x: 0, z: -2, h: 0 }, 0);
        const pick = i => document.querySelector('#casino [data-ck="' + i + '"]').click();
        pick(1); pick(2); pick(2); pick(2); // 25 → 50 → 100 → all-in
        pick(3); pick(7); pick(1); // green zero
        casino.frame(2);
        const spin = casino.state();
        const stakeBtn = document.querySelector('#casino [data-ck="2"]');
        const emptyStake = { disabled: stakeBtn.disabled, label: stakeBtn.lastChild.textContent };
        pick(4);
        const refill = casino.state();
        pick(2); pick(1);
        for (let i = 0; i < 3; i++) { casino.frame(0.25); pick(1); }
        const darts = casino.state().darts;
        const deals = [];
        let split;
        for (let i = 0; i < 500 && !split; i++) {
          const table = HOLDEM.deal(500);
          while (!table.result) table.act('call');
          if (i < 3) deals.push([table.board, table.result]);
          if (table.seats.filter(s => s.win).length > 1)
            split = [table.pot(), table.seats.reduce((sum, s) => sum + (s.win || 0), 0)];
        }
        const scores = [
          [12,0,1,2,16,20,24], // ace-low straight
          [0,1,2,3,17,20,24],
          [0,1,2,3,5,20,24],
          [0,13,26,1,14,27,24], // two triples
          [0,13,26,39,14,27,24],
          [0,1,2,3,4,20,24],
          [8,9,10,11,12,20,24],
        ].map(cards => HOLDEM.best(cards));
        return { spin, emptyStake, refill, darts, deals, split, scores,
          hits: [0, 10, 70, 103, 166, 171].map(r => CASINO.hit(0, -r).points),
          zero: Array.from({ length: 8 }, (_, i) => CASINO.payout(0, i, 0)) };
      });
      await page.close();
      return result;
    }
    const a = await replay();
    assert.deepEqual(a, await replay());
    assert.equal(a.spin.treebux, 0); assert.equal(a.refill.treebux, 100);
    assert.deepEqual(a.emptyStake, { disabled: true, label: 'Insats: 0 TB' });
    assert.deepEqual(a.hits, [50,25,20,60,40,0]);
    assert.deepEqual(a.zero, [0,0,0,0,0,0,36,36]);
    assert.equal(a.split[0], a.split[1]);
    assert.deepEqual(a.scores.map(s => s.name), ['Stege','Stege','Färg','Kåk','Fyrtal','Färgstege','Royal flush']);
    for (let i = 1; i < a.scores.length; i++) assert.ok(a.scores[i].score > a.scores[i-1].score);
  } finally { await browser.close(); }
});
