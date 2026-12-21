// Svamp (mushroom picking) HUD layout across desktop, phone and landscape viewports,
// plus result-card quote visibility and touch target sizes.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

after(shutdown);

test('svamp: HUD clears world UI across viewports and result card shows quote with 44px buttons', async () => {
  const g = await openGame({ phone: true });
  try {
    await g.start();
    await g.seconds(1);
    await g.page.evaluate(() => {
      const s = window.__svamp.START;
      window.__test.teleport(s.x, s.z, 0);
      window.__svamp.start();
    });
    await g.step(2, 1 / 60, true);

    for (const vp of [
      { width: 960, height: 600 },
      { width: 390, height: 760 },
      { width: 320, height: 568 },
      { width: 667, height: 375 },
      { width: 640, height: 480 },
      { width: 741, height: 375 },
    ]) {
      await g.page.setViewportSize(vp);
      await g.step(2, 1 / 60, true);
      const r = await g.page.evaluate(() => {
        const box = el => {
          if (!el || getComputedStyle(el).display === 'none' || el.hidden) return null;
          const b = el.getBoundingClientRect();
          return b.width > 0 && b.height > 0 ? { x: b.x, y: b.y, w: b.width, h: b.height } : null;
        };
        const hits = (a, b) => a && b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        const back = box(document.getElementById('svamp-back'));
        const hud = box(document.getElementById('svamp-hud'));
        const pills = box(document.querySelector('.hud-left .pill-row'));
        const bars = box(document.querySelector('.hud-left .bars'));
        const stars = box(document.getElementById('stars'));
        const mm = box(document.getElementById('mm'));
        const msg = box(document.getElementById('msg'));
        const hudEl = document.getElementById('svamp-hud');
        return {
          vp: { w: innerWidth, h: innerHeight },
          back, hud,
          hudOverflow: hudEl.scrollWidth - hudEl.clientWidth,
          backHud: hits(back, hud),
          backPills: hits(back, pills),
          hudBars: hits(hud, bars),
          hudStars: hits(hud, stars),
          hudMm: hits(hud, mm),
          hudMsg: hits(hud, msg),
        };
      });
      const tag = `${vp.width}x${vp.height}`;
      const inside = b => b && b.x >= -0.5 && b.y >= -0.5 && b.x + b.w <= r.vp.w + 0.5 && b.y + b.h <= r.vp.h + 0.5;
      assert.ok(inside(r.back), `${tag}: back button inside viewport: ${JSON.stringify(r.back)}`);
      assert.ok(inside(r.hud), `${tag}: svamp HUD inside viewport: ${JSON.stringify(r.hud)}`);
      assert.ok(r.back.h >= 44, `${tag}: back button at least 44px tall (${r.back.h})`);
      assert.ok(r.hudOverflow <= 1, `${tag}: svamp HUD horizontal overflow (${r.hudOverflow})`);
      assert.ok(!r.backHud, `${tag}: back button overlaps svamp HUD`);
      assert.ok(!r.backPills, `${tag}: back button overlaps apple pill row`);
      assert.ok(!r.hudBars, `${tag}: svamp HUD overlaps health/stamina bars`);
      assert.ok(!r.hudStars, `${tag}: svamp HUD overlaps wanted stars`);
      assert.ok(!r.hudMm, `${tag}: svamp HUD overlaps minimap`);
      assert.ok(!r.hudMsg, `${tag}: svamp HUD overlaps opening message`);
    }

    // Back button exits cleanly and restores pill-row
    await g.page.setViewportSize({ width: 390, height: 760 });
    await g.page.tap('#svamp-back');
    assert.equal(await g.page.isVisible('#svamp-hud'), false);
    assert.equal(await g.page.isVisible('.pill-row'), true);

    // Finish shows visible quote inside result card and 44px buttons
    await g.page.evaluate(() => { window.__svamp.start(); window.__svamp.st.t = 421; });
    await g.step(2);
    assert.ok(await g.page.isVisible('#svamp-end'));
    assert.ok(await g.page.isVisible('#sv-quote'));
    assert.ok((await g.page.textContent('#sv-quote')).trim().length > 0);
    for (const sel of ['#sv-again', '#sv-done']) {
      const box = await g.page.locator(sel).boundingBox();
      assert.ok(box && box.height >= 44, `${sel} at least 44px tall`);
    }
    await g.page.tap('#sv-again');
    assert.equal(await g.page.isVisible('#svamp-hud'), true);
    await g.page.evaluate(() => window.__svamp.reset());
    assert.equal(await g.page.isVisible('#svamp-hud'), false);
    assert.deepEqual(g.errors, [], 'JavaScript errors');
  } finally { await g.close(); }
});
