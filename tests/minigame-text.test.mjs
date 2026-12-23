// The minigames' own text: the race's arrow stays behind the speech bubble,
// the bird contest's score line has no orphan separator and its messages are
// readable over the binocular mask, and the casino invitation says "om".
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
  await g.press('Digit1');
  await g.until(s => s.minigame === 'race', 'the race to start');
  await g.step(10, 1 / 60, true);
}

test('minigame text: casino copy, birds score line & z-order, and race arrow z-order', async () => {
  const g = await openGame();
  try {
    await g.start();
    await g.seconds(2);

    // 1. Casino invitation says "spela om Treebux", not "spela med"
    const d = await g.call('casinoDoor');
    await g.call('teleport', d.x - 7 * d.ux, d.z - 7 * d.uz, d.h);
    await g.step(2);
    await g.call('teleport', d.x - 3.2 * d.ux, d.z - 3.2 * d.uz, d.h);
    await g.step(2);
    await g.hold(['KeyW'], 0.45);
    assert.equal((await g.state()).asking, true, 'the invitation card is up');
    const card = await g.page.evaluate(() => document.body.textContent.includes('spela om Treebux'));
    assert.ok(card, 'the invitation card says "spela om Treebux"');
    await g.press('Escape');
    await g.step(2);

    // 2. Birds: no orphan separator before round 1, clean separator in round 1, messages above mask
    await g.page.evaluate(() => window.__birds.showRoom());
    await g.step(2, 1 / 60, true);
    await g.page.evaluate(() => { [...document.querySelectorAll('button')].find(b => /altanen/i.test(b.textContent))?.click(); });
    // Before round 1 starts (#bd-round is empty), there must be no leading orphan "·"
    const headBefore = await g.page.evaluate(() => document.getElementById('bd-round').parentElement.textContent.trim());
    assert.ok(!/^\s*·/.test(headBefore), `the score line starts with an orphan separator before round 1: ${JSON.stringify(headBefore)}`);
    assert.equal(headBefore, 'Älgen 0 – 0 Urban', `clean score line before round 1: ${JSON.stringify(headBefore)}`);
    const zBirds = await g.page.evaluate(() => ({
      warn: +getComputedStyle(document.getElementById('warn-stack')).zIndex,
      birds: +getComputedStyle(document.getElementById('birds')).zIndex,
    }));
    // Urban's line stands in the contest's own row, clear of the bird; the game's own messages would cover it on a phone
    const line = await g.page.evaluate(() => ({ own: document.getElementById('bd-msg').textContent, msg: document.getElementById('msg').classList.contains('on') && document.getElementById('msg').textContent }));
    assert.match(line.own, /Ut på altanen/); assert.ok(!/Ut på altanen/.test(line.msg));
    assert.ok(zBirds.warn > zBirds.birds, `the message stack (z ${zBirds.warn}) must paint above the birds view (z ${zBirds.birds})`);
    await g.page.waitForFunction(() => document.getElementById('bd-round') && document.getElementById('bd-round').textContent, null, { timeout: 20000 });
    const headRound1 = await g.page.evaluate(() => document.getElementById('bd-round').parentElement.textContent.trim());
    assert.match(headRound1, /^Fågel 1 av \d+ · Älgen 0 – 0 Urban$/, `the score line reads well in round 1: ${JSON.stringify(headRound1)}`);
    // Answer reveal stays visible instead of being wiped synchronously, and HUD stays isolated on Tab/resize
    await g.step(1, 1 / 60, true);
    const correctIdx = await g.page.evaluate(() => window.__birds.st.opts.indexOf(window.__birds.st.bird.sp));
    await g.page.keyboard.press(`Digit${correctIdx + 1}`);
    const reveal = await g.page.evaluate(() => {
      const btns = [...document.querySelectorAll('#bd-opts button')];
      const { st } = window.__birds;
      return {
        count: btns.length,
        disabled: btns.every(b => b.disabled),
        correct: btns.filter(b => getComputedStyle(b).backgroundColor === 'rgb(63, 138, 74)').length,
        score: st.me,
        answered: st.answered,
        birdVisible: !!document.querySelector('#bd-view > *'),
      };
    });
    assert.equal(reveal.count, 4, 'all 4 answer buttons stay visible during reveal');
    assert.equal(reveal.disabled, true, 'answer buttons are disabled during reveal');
    assert.equal(reveal.correct, 1, 'correct answer is highlighted green');
    assert.equal(reveal.score, 1, 'score incremented');
    assert.equal(reveal.answered, true, 'round marked answered during reveal');
    assert.equal(reveal.birdVisible, true, 'bird stays visible during reveal');
    for (let i = 0; i < 4; i++) {
      await g.page.keyboard.press('Tab');
      const islandFocus = await g.page.evaluate(() => !!document.activeElement.closest('.hud-left,.hud-right,#touch-ui'));
      assert.equal(islandFocus, false, 'Tab cannot reach hidden island HUD during Birds contest');
    }
    const origVp = g.page.viewportSize();
    for (const vp of [{ width: 390, height: 760 }, { width: 320, height: 568 }]) {
      await g.page.setViewportSize(vp);
      await g.page.waitForFunction(w => window.__birds.st.cx === w / 2, vp.width);
      const lay = await g.page.evaluate(() => {
        const rect = s => document.querySelector(s).getBoundingClientRect();
        const quit = rect('#bd-quit'), score = document.getElementById('bd-round').parentElement.getBoundingClientRect();
        const timer = rect('#bd-time'), opts = rect('#bd-opts');
        return {
          headerOverlap: quit.left < score.right && quit.right > score.left && quit.top < score.bottom && quit.bottom > score.top,
          timerOverlap: timer.bottom > opts.top + 0.5,
          quitHeight: quit.height,
          cx: window.__birds.st.cx,
          cy: window.__birds.st.cy,
          minimapVisible: document.getElementById('mm').getClientRects().length > 0,
        };
      });
      assert.equal(lay.headerOverlap, false, `${vp.width}x${vp.height}: quit and score overlap`);
      assert.equal(lay.timerOverlap, false, `${vp.width}x${vp.height}: timer overlaps options`);
      assert.ok(lay.quitHeight >= 44, `${vp.width}x${vp.height}: quit button >= 44px (${lay.quitHeight})`);
      assert.equal(lay.cx, vp.width / 2, `${vp.width}x${vp.height}: mask recenters on resize`);
      assert.ok(Math.abs(lay.cy - vp.height * 0.42) < 1, `${vp.width}x${vp.height}: mask cy updates on resize`);
      assert.equal(lay.minimapVisible, false, `${vp.width}x${vp.height}: minimap hidden during contest`);
    }
    for (const vp of [{ width: 390, height: 760 }, { width: 740, height: 360 }]) {
      await g.page.setViewportSize(vp);
      await g.page.waitForFunction(w => window.__birds.st.cx === w / 2, vp.width);
      const free = await g.page.evaluate(() => {
        const m = document.getElementById('bd-msg'), was = [m.style.display, m.innerHTML], { st } = window.__birds;
        m.style.display = 'block'; m.innerHTML = 'Urban: "Ut på altanen med handkikaren! Först att säga rätt art får poängen."';
        const gap = st.cy - m.getBoundingClientRect().bottom;
        [m.style.display, m.innerHTML] = was;
        return gap / st.viewR;
      });
      assert.ok(free > 0.45, `${vp.width}x${vp.height}: the message reaches down to ${free.toFixed(2)} of the view`);
    }
    await g.page.setViewportSize(origVp);
    await g.page.evaluate(() => document.getElementById('bd-quit')?.click());
    await g.step(2);

    // 3. Race: guiding arrow stays behind the speech bubble
    await startRace(g);
    const zRace = await g.page.evaluate(() => ({
      warn: +getComputedStyle(document.getElementById('warn-stack')).zIndex,
      race: +getComputedStyle(document.getElementById('race-hud')).zIndex,
    }));
    assert.ok(zRace.warn > zRace.race, `the message stack (z ${zRace.warn}) must paint above the race HUD (z ${zRace.race})`);
    // the message hides after 6 real seconds, which a slow machine can use up before it gets here; the text stays
    assert.match(await g.page.textContent('#msg'), /Följ bojarna/, 'the race intro message was shown');
    // At the finish the card has the news, and no message covers the time on it
    const goal = await g.page.evaluate(() => {
      const r = window.__race, [x, z] = r.GATES[0];
      Object.assign(r.race, { started: true, gate: 0, time: 200 }); Object.assign(r.state, { x, z });
      window.__test.step(2, 1 / 60, true);
      return { panel: document.getElementById('rh-panel').innerText, msg: document.getElementById('msg').textContent };
    });
    assert.match(goal.panel, /Målgång![\s\S]*Tid 3:20/); assert.ok(!/Målgång/.test(goal.msg));
    assert.deepEqual(g.errors, [], 'JavaScript errors');
  } finally { await g.close(); }
});
