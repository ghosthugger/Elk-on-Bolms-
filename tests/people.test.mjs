// The family and Urban go round the houses, never through them, and Gösta gets into the boat without vanishing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

let g;
before(async () => { g = await openGame(); await g.start(); });
after(async () => { if (g) await g.close(); await shutdown(); });

test('Gösta swims out to the boat before he sits in it, and swims ashore again', async () => {
  const far = await g.page.evaluate(() => {
    const T = window.__test, a = window.__fam.people.find(p => p.name === 'Gösta'), home = window.__boat.npcHome();
    T.restart(); T.step(5); T.teleport(120, 60, 0);
    [a.x, a.z] = [-20, -14];   // on the shore
    let seen = false, x = a.x, z = a.z, far = 0;
    for (let s = 0; s < 6000 && !(seen && a.act !== 'boat'); s++) {
      if (!seen && !a.q.some(s => s.t === 'boat')) a.q = [];   // until he plans a trip with the boat
      T.step(12);
      if (a.act === 'boat' && !seen) { seen = true; far = Math.hypot(a.x - x, a.z - z); }
      x = a.x; z = a.z;
    }
    const left = Math.hypot(a.x - home.x, a.z - home.z);
    return { seen, far, left };
  });
  assert.ok(far.seen, 'he takes the boat out');
  assert.ok(far.far < 3, `he was ${far.far.toFixed(1)} m from the boat when he got in`);
  assert.ok(far.left < 6, `he is by the boat when he gets out (${far.left.toFixed(1)} m)`);
});

test('the family and Urban walk and bike round the houses, and nobody jumps from one place to another', async () => {
  const r = await g.page.evaluate(() => {
    const T = window.__test, U = window.__barn.urban, P = window.__fam.people, inside = {}, jumps = [];
    T.teleport(120, 60, 0);   // out of the way
    // metres inside the walls (the colliders reach 0.75 m further out)
    const depth = (x, z) => Math.max(...T.buildings(x, z, 15).map(b => {
      const dx = x - b.x, dz = z - b.z;
      return Math.min(b.hw - Math.abs(dx * b.c + dz * b.s), b.hd - Math.abs(dz * b.c - dx * b.s)) - 0.75;
    }));
    const was = new Map();
    for (let s = 0; s < 800 * 2; s++) {
      T.step(30);
      for (const a of [U, ...P]) {
        const out = a.inCar || a.state === 'incar' || a.state === 'tractor', p = was.get(a);
        was.set(a, out ? null : [a.x, a.z]);
        if (out) continue;
        const d = depth(a.x, a.z);
        if (d > 0.1) inside[a.name] = `${d.toFixed(1)} m at ${a.x.toFixed(1)}, ${a.z.toFixed(1)}`;
        if (p && Math.hypot(a.x - p[0], a.z - p[1]) > 5 && a.act !== 'boat') jumps.push([a.name, a.state || a.act, ...p, a.x, a.z].map(v => typeof v === 'number' ? Math.round(v) : v).join(' '));
      }
    }
    return { inside, jumps };
  });
  assert.deepEqual(r.inside, {}, 'inside a wall');
  assert.deepEqual(r.jumps, []);
});
