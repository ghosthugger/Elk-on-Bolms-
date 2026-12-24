// Kantarell picking on a computer: M opens the big map (and Esc closes it without leaving the minigame),
// and Lisa and Åsa never walk through the elk or pick right under it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

after(shutdown);

test('svamp: M opens the big map while picking, Esc closes it first', async () => {
  const g = await openGame();
  try {
    await g.start();
    await g.seconds(1);
    await g.page.evaluate(() => {
      const s = window.__svamp.START;
      window.__test.teleport(s.x, s.z, 0);
      window.__svamp.start();
    });
    await g.step(2);
    assert.equal((await g.state()).minigame, 'svamp');

    await g.press('KeyM');
    await g.step(10);
    assert.ok(await g.page.isVisible('#mm.big'), 'M opens the big map while picking');
    assert.equal((await g.state()).minigame, 'svamp');

    await g.press('Escape');
    assert.equal(await g.page.isVisible('#mm.big'), false, 'Esc closes the map');
    assert.equal((await g.state()).minigame, 'svamp', 'Esc on the map does not leave the minigame');

    await g.press('KeyM');
    assert.ok(await g.page.isVisible('#mm.big'));
    await g.press('KeyM');
    assert.equal(await g.page.isVisible('#mm.big'), false, 'M closes the map again');

    await g.press('Escape');
    assert.equal((await g.state()).minigame, null, 'Esc with the map closed leaves the minigame');
    assert.deepEqual(g.errors, [], 'JavaScript errors');
  } finally { await g.close(); }
});

test('svamp: Lisa and Åsa keep clear of the elk and of each other', async () => {
  const g = await openGame();
  try {
    await g.start();
    await g.seconds(1);
    await g.page.evaluate(() => {
      const s = window.__svamp.START;
      window.__test.teleport(s.x, s.z, 0);
      window.__svamp.start();
    });
    await g.step(2);
    // Stand the elk on one cluster after another, right where the pickers are heading, and let them pick around it
    const worst = await g.page.evaluate(() => {
      const sv = window.__svamp, st = sv.st;
      let elkGap = 99, apart = 99, underNose = 0;
      for (let round = 0; round < 6; round++) {
        const p = st.pickers[round % st.pickers.length];
        const m = p.tgt || st.M.find(q => !q.gone);
        if (!m) break;
        // the elk's mouth on the mushroom the picker wants
        const h = Math.atan2(p.x - m.x, p.z - m.z) + Math.PI;
        window.__test.teleport(m.x - Math.sin(h) * 1.6, m.z - Math.cos(h) * 1.6, h);
        for (let i = 0; i < 360; i++) {
          window.__test.step(1);
          const elk = window.__test.state().elk;
          for (const q of st.pickers) {
            elkGap = Math.min(elkGap, sv.elkDist(elk, q.x, q.z));
            if (q.tgt && !q.moving && sv.elkDist(elk, q.tgt.x, q.tgt.z) < 1.0) underNose++;
          }
          const [a, b] = st.pickers;
          if (a && b) apart = Math.min(apart, Math.hypot(a.x - b.x, a.z - b.z));
        }
      }
      // Every move above sends the pickers off to new mushrooms, so how many they finish meanwhile is down to chance.
      // Let the elk stand still for another 30 s before counting.
      window.__test.step(1800);
      const picked = st.pickers.reduce((s, q) => s + q.n, 0);
      return { elkGap, apart, underNose, picked };
    });
    assert.ok(worst.elkGap > 1.1, `pickers never walk into the elk (closest ${worst.elkGap.toFixed(2)} m)`);
    assert.ok(worst.apart > 0.6, `Lisa and Åsa never stand inside each other (closest ${worst.apart.toFixed(2)} m)`);
    assert.equal(worst.underNose, 0, 'nobody crouches to pick under the elk');
    assert.ok(worst.picked > 3, `Lisa and Åsa still pick around the elk (${worst.picked})`);
    assert.deepEqual(g.errors, [], 'JavaScript errors');
  } finally { await g.close(); }
});

test('svamp: the result card names the one who picked the most', async () => {
  const g = await openGame();
  try {
    await g.start();
    await g.seconds(1);
    // Everyone gets a basket (ml), and the time runs out
    const result = async (elk, lisa, asa) => {
      await g.page.evaluate(ml => {
        const sv = window.__svamp;
        window.__test.teleport(sv.START.x, sv.START.z, 0);
        sv.start();
        sv.st.elk.ml = ml.elk;
        for (const p of sv.st.pickers) p.ml = ml[p.name];
        sv.st.t = 421;
      }, { elk, Lisa: lisa, 'Åsa': asa });
      await g.step(1);
      assert.ok(await g.page.isVisible('#svamp-end'));
      const card = await g.page.evaluate(() => ['title', 'res', 'quote'].map(id => document.getElementById('sv-' + id).innerText));
      await g.page.click('#sv-done');
      return { title: card[0], first: card[1].split('\n')[0], quote: card[2] };
    };
    const elk = await result(9000, 5000, 1000);
    assert.equal(elk.title, 'Älgen vann kantarelltävlingen!');
    assert.match(elk.first, /Älgen.*9,00 l/);
    assert.match(elk.quote, /Älgen plockade mest/);
    const lisa = await result(1000, 9000, 5000);
    assert.equal(lisa.title, 'Lisa vann kantarelltävlingen!');
    assert.match(lisa.first, /Lisa.*9,00 l/);
    assert.match(lisa.quote, /^Lisa: /);
    assert.equal((await result(5000, 1000, 9000)).title, 'Åsa vann kantarelltävlingen!');
    assert.deepEqual(g.errors, [], 'JavaScript errors');
  } finally { await g.close(); }
});
