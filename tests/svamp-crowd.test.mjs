// Kantarell picking: when the elk stands still in the middle of a cluster with Lisa and Åsa all around it, they may
// nudge each other, but never so that one of them ends up even partly inside the elk.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

after(shutdown);

test('svamp: a still elk in a crowded cluster keeps Lisa and Åsa out of it', async () => {
  const g = await openGame();
  try {
    await g.start();
    await g.seconds(1);
    const r = await g.page.evaluate(() => {
      const sv = window.__svamp, st = sv.st, s = sv.START;
      window.__test.teleport(s.x, s.z, 0);
      sv.start();
      window.__test.step(2);
      // fixed sequence of placements, so the test plays out the same every time
      let seed = 7;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      let closest = 99, rounds = 0;
      for (let round = 0; round < 25; round++) {
        const left = st.C.filter(c => c.left > 3);
        if (!left.length) break;
        const c = left[Math.floor(rnd() * left.length)];
        const h = rnd() * Math.PI * 2, off = (rnd() - 0.5) * 3;
        window.__test.teleport(c.x + Math.cos(h) * off, c.z - Math.sin(h) * off, h);
        // both pickers squeezed in round the elk, in the same cluster
        for (const p of st.pickers) { p.x = c.x + (rnd() - 0.5) * 4; p.z = c.z + (rnd() - 0.5) * 4; p.tgt = null; }
        rounds++;
        // the elk stands still for 10 s; skip the first frames while they step out of where they were dropped
        for (let i = 0; i < 600; i++) {
          window.__test.step(1);
          if (i < 5) continue;
          const elk = window.__test.state().elk;
          for (const p of st.pickers) closest = Math.min(closest, sv.elkDist(elk, p.x, p.z));
        }
      }
      return { closest, rounds, clear: sv.ELK_CLEAR };
    });
    assert.ok(r.rounds >= 10, `enough crowded clusters tried (${r.rounds})`);
    assert.ok(r.closest > r.clear - 0.01, `nobody is pushed into the elk (closest ${r.closest.toFixed(3)} m, should be ${r.clear} m)`);
    assert.deepEqual(g.errors, [], 'JavaScript errors');
  } finally { await g.close(); }
});
