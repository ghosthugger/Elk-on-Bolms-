// The family's three parked cars (gamedescription.md, "The family's cars"): the size of the real ones, light enough for a phone,
// and drawn standing on the ground by the first house
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { openGame, shutdown } from './harness.mjs';

after(shutdown);

const source = ['engine', 'family-cars'].map(f => readFileSync(new URL(`../src/${f}.js`, import.meta.url), 'utf8')).join('\n');
const CARS = runInNewContext(`${source}\nFAMILY_CARS`, {});
// length, width without mirrors and height in metres, from the makers' data sheets
const REAL = { kia: [4.68, 1.88, 1.55], ford: [4.61, 1.88, 1.68], volvo: [4.8, 1.9, 1.78] };

for (const [kind, [length, width, height]] of Object.entries(REAL)) {
  test(`${kind}: has the size of the real car and stays light`, () => {
    for (const fine of [true, false]) {
      const { d } = CARS.bodyGeo(kind, fine), size = [0, 1, 2].map(() => [Infinity, -Infinity]), used = new Set();
      let paintW = 0;
      for (let i = 0; i < d.length; i += 11) {
        for (let k = 0; k < 11; k++) if (!Number.isFinite(d[i + k])) assert.fail('a vertex is not a number');
        for (let k = 0; k < 3; k++) { size[k][0] = Math.min(size[k][0], d[i + k]); size[k][1] = Math.max(size[k][1], d[i + k]); }
        assert.ok(Math.abs(Math.hypot(d[i + 3], d[i + 4], d[i + 5]) - 1) < 0.02, 'normals have length 1');
        used.add(d[i + 9]);
        if (d[i + 9] === CARS.MAT.PAINT && d[i + 1] < 0.9) paintW = Math.max(paintW, d[i] * 2);   // below the mirrors
      }
      const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) < tol, `${what} ${a.toFixed(2)} m, the real car has ${b} m`);
      near(size[2][1] - size[2][0], length, 0.2, 'length');   // the Volvo's tow bar sticks out
      near(paintW, width, 0.08, 'width');
      near(size[1][1], height, 0.08, 'height');
      assert.ok(size[1][0] > 0.1, 'the body is clear of the ground');
      for (const m of ['PAINT', 'GLASS', 'METAL', 'LAMP', 'RED']) assert.ok(used.has(CARS.MAT[m]), `it has ${m}`);
      const triangles = d.length / 33 + 4 * CARS.wheelGeo(kind, fine).d.length / 33;
      assert.ok(triangles < (fine ? 45000 : 11000), `${Math.round(triangles)} triangles`);
    }
  });
}

test('all three are drawn by the first house with their wheels on the ground', async () => {
  const g = await openGame();
  try {
    await g.start();
    await g.call('teleport', 36, -6, -2.2);
    await g.seconds(1);
    await g.page.evaluate(() => {
      window.__cars = {};
      const draw = FAMILY_CARS.draw;
      FAMILY_CARS.draw = (ENG, car, M, ...rest) => {
        const gaps = [];
        for (const z of car.S.axles) for (const x of [-0.8, 0.8]) { const p = tp(M, [x, 0, z]); gaps.push(p[1] - window.__test.ground(p[0], p[2])); }
        window.__cars[car.S.L] = gaps;
        draw(ENG, car, M, ...rest);
      };
    });
    await g.shot('family-cars');
    const cars = Object.values(await g.page.evaluate(() => window.__cars));
    assert.equal(cars.length, 3);
    for (const gaps of cars) for (const gap of gaps) assert.ok(Math.abs(gap) < 0.12, `a wheel is ${gap.toFixed(2)} m off the ground`);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
