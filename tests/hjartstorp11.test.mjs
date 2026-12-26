import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

after(shutdown);

// Lantmäteriet's data leaves these out, so they are placed by hand (assets/lm/traced/missing_buildings.json)
test('Hjärtstorp 11: the house and its two outbuildings stand there, and the elk runs into their walls', async () => {
  const g = await openGame();
  try {
    await g.start();
    await g.page.evaluate(() => document.getElementById('xmasOff').click());
    for (const [name, x, z, type, view] of [['house', -117, 278.6, 'house', 26], ['long-outbuilding', -65.9, 296.6, 'barn', 20], ['garage', -55.9, 290.8, 'shed', 18]]) {
      const b = await g.page.evaluate(([x, z]) => WORLD.bld.find(b => Math.hypot(b.p[0] - x, b.p[1] - z) < 3), [x, z]);
      assert.equal(b?.type, type, name);
      const c = Math.cos(b.r), s = Math.sin(b.r);
      // run at the front wall, a third of the way along it so that no porch is in the way
      const at = (u, v) => [b.p[0] + u * c - v * s, b.p[1] + u * s + v * c], from = b.d / 2 + 7;
      await g.call('teleport', ...at(-b.w * 0.3, b.d / 2 + view), Math.atan2(s, -c));
      await g.seconds(1);
      await g.shot('hjartstorp11-' + name);
      await g.call('teleport', ...at(-b.w * 0.3, from), Math.atan2(s, -c));
      let nearest = from;
      for (let k = 0; k < 12; k++) {
        await g.hold(['KeyW'], 0.25);
        const { elk } = await g.state();
        const dx = elk.x - b.p[0], dz = elk.z - b.p[1], u = dx * c + dz * s, v = -dx * s + dz * c;
        assert.ok(Math.abs(u) > b.w / 2 || Math.abs(v) > b.d / 2, `the elk is inside the ${name} at ${u}, ${v}`);
        nearest = Math.min(nearest, v - b.d / 2);
      }
      assert.ok(nearest < 3, `the elk reached the wall of the ${name}, got ${nearest}`);
    }
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
