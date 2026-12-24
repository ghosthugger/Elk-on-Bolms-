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

test('Gösta steers clear of the islets and stones on his boat trips', async () => {
  const r = await g.page.evaluate(() => {
    const T = window.__test, a = window.__fam.people.find(p => p.name === 'Gösta'), B = window.__boat, bad = [];
    T.restart(); T.teleport(120, 60, 0);
    for (let k = 0; k < 40; k++) {
      B.reset(); Object.assign(a, { x: -26, z: -22, inCar: null, waitElk: 0, q: [{ t: 'boat' }] });
      T.step(1);
      const pts = [[B.npcHome().x, B.npcHome().z], ...a.q[0].pts];
      for (let i = 1; i < pts.length; i++) {
        const [p, q] = [pts[i - 1], pts[i]], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
        // the pole and the jetty by the start house are close to where the trip begins and ends
        for (let m = 12; m < L - 12; m++) if (B.blockedAt(p[0] + (q[0] - p[0]) * m / L, p[1] + (q[1] - p[1]) * m / L)) { bad.push([k, i, Math.round(p[0] + (q[0] - p[0]) * m / L), Math.round(p[1] + (q[1] - p[1]) * m / L)].join(' ')); break; }
      }
    }
    B.reset(); a.q = []; a.act = 'stand';
    return bad;
  });
  assert.deepEqual(r, [], 'something lies in his way (trip, leg, x, z)');
});

test('no villager begins inside a building, the shop in Tannåker included', async () => {
  const inside = await g.page.evaluate(() => {
    const T = window.__test;
    T.restart(); T.step(1);
    return T.villagers().filter(v => T.buildings(v.x, v.z, 40).some(b => {
      const dx = v.x - b.x, dz = v.z - b.z;
      return Math.abs(dx * b.c + dz * b.s) < b.hw - 0.75 && Math.abs(dz * b.c - dx * b.s) < b.hd - 0.75;   // the walls; the colliders reach 0.75 m further out
    })).map(v => [v.x, v.z]);
  });
  assert.deepEqual(inside, []);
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

test('Urban bikes to his other house, gets off there, and bikes home again', async () => {
  await g.call('restart');
  await g.call('teleport', 120, 60, 0);   // out of the way
  const rides = await g.page.evaluate(() => {
    const T = window.__test, U = window.__barn.urban, out = [];
    // run the game until Urban's state is the one asked for, and tell how many seconds it took
    const until = state => { let s = 0; for (; s < 600 && U.state !== state; s++) T.step(60); return s; };
    until('idle');   // he may be on his way already
    for (let ride = 0; ride < 2; ride++) {
      U.t = 0;       // time to go: he walks to his bike and sets off
      until('bike');
      const from = U.home, x = U.x, z = U.z, s = until('idle');
      out.push({ from, to: U.home, state: U.state, s, moved: Math.hypot(U.x - x, U.z - z) });
    }
    return out;
  });
  for (const r of rides) {
    assert.equal(r.state, 'idle', `he gets off the bike (still riding after ${r.s} s)`);
    assert.notEqual(r.to, r.from, 'at the other house');
    assert.ok(r.moved > 50, `and has gone there (${r.moved.toFixed(0)} m)`);
  }
});
