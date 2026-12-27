// Urban's grey tractor (gamedescription.md, "Urban, the barn and the tractor"): the size of a real Ferguson TE20, light enough
// for a phone, standing on its wheels, which roll and steer when it is driven
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { openGame, shutdown } from './harness.mjs';

after(shutdown);

const source = ['engine', 'family-cars', 'barn-tractor'].map(f => readFileSync(new URL(`../src/${f}.js`, import.meta.url), 'utf8')).join('\n');
const { T, MAT } = runInNewContext(`${source}\n({ T: BARN_TRACTOR, MAT: FAMILY_CARS.MAT })`, {});

test('it has the size of a real Ferguson TE20 and stays light', () => {
  for (const fine of [true, false]) {
    const parts = [[T.bodyGeo(fine).d, 0, 0, 0], [T.rearGeo(fine).d, 0, T.REAR.R, T.REAR.z], [T.frontGeo(fine).d, T.FRONT.x, T.FRONT.R, T.FRONT.z], [T.steeringGeo(fine).d, 0, 1.27, 0]];
    const size = [0, 1, 2].map(() => [Infinity, -Infinity]), used = new Set();
    for (const [d, ...at] of parts) for (let i = 0; i < d.length; i += 11) {
      for (let k = 0; k < 11; k++) if (!Number.isFinite(d[i + k])) assert.fail('a vertex is not a number');
      for (let k = 0; k < 3; k++) { size[k][0] = Math.min(size[k][0], d[i + k] + at[k]); size[k][1] = Math.max(size[k][1], d[i + k] + at[k]); }
      assert.ok(Math.abs(Math.hypot(d[i + 3], d[i + 4], d[i + 5]) - 1) < 0.02, 'normals have length 1');
      used.add(d[i + 9]);
    }
    // from https://tractordata.com/farm-tractors/001/0/8/1082-ferguson-te-20-dimensions.html
    const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) < tol, `${what} ${a.toFixed(2)} m, the real one has ${b} m`);
    near(size[2][1] - size[2][0], 2.92, 0.08, 'length');
    near(size[0][1] - size[0][0], 1.61, 0.05, 'width');
    near(size[1][1], 1.32, 0.12, 'height');
    near(T.FRONT.z - T.REAR.z, 1.77, 0.02, 'wheelbase');
    assert.ok(Math.abs(size[1][0]) < 0.02, 'the wheels reach the ground and no deeper');
    for (const m of ['PAINT', 'METAL', 'MATTE', 'LAMP', 'RED']) assert.ok(used.has(MAT[m]), `it has ${m}`);
    const triangles = (parts.reduce((n, [d]) => n + d.length, 0) + parts[2][0].length) / 33;
    assert.ok(triangles < (fine ? 45000 : 11000), `${Math.round(triangles)} triangles`);
  }
});

test('its wheels roll and steer as it is driven, and the steering wheel comes out to the elk', async () => {
  const g = await openGame();
  try {
    await g.start();
    const r = await g.page.evaluate(() => {
      const { x, z, ux, uz, h } = __barn.door, tr = __barn.tractor, draw = BARN_TRACTOR.draw;
      let seen;
      BARN_TRACTOR.draw = (ENG, m, M, eye, o) => { if (!o.shadow) seen = { ...o }; draw(ENG, m, M, eye, o); };
      Object.assign(__barn.state, { keys: true, open: true });
      __test.teleport(x + ux * 14, z + uz * 14, h);
      Object.assign(tr, { x: x + ux * 24, z: z + uz * 24, h, v: 0, armed: false });
      __test.step(1, 1 / 60, true);
      const parked = seen, from = [tr.x, tr.z];
      tr.aboard = true;
      for (let i = 0; i < 30; i++) __barn.drive(1 / 60, 1, 1, false, true);
      __test.step(1, 0, true);
      return { parked, driven: seen, metres: Math.hypot(tr.x - from[0], tr.z - from[1]), turned: Math.sin(tr.h - h) };
    });
    assert.equal(r.parked.elk, false);
    assert.equal(r.driven.elk, true);
    assert.ok(r.metres > 0.5, 'it drove');
    assert.ok(Math.abs(r.driven.roll - r.parked.roll - r.metres) < 0.1, `rolled ${(r.driven.roll - r.parked.roll).toFixed(2)} m in ${r.metres.toFixed(2)} m`);
    assert.ok(Math.abs(r.driven.steer) > 0.1 && Math.sign(r.driven.steer) === Math.sign(r.turned), 'the front wheels point the way it turns');
    await g.shot('barn-tractor');
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
