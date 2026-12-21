// People on bikes sit on the saddle with their hands on the handlebar and their feet on the pedals: the seat of their
// trousers in the 'sit' clip is where HUMAN.SEAT says it is, HUMAN.ride puts the hands on the grips and the balls of
// the feet on the pedals all the way round, and the family really do get on their bikes and ride (screenshot of a
// rider in tests/output/).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

after(shutdown);

test('riders: people sit on the saddle, hold the handlebar and keep their feet on the pedals', async () => {
  const g = await openGame();
  try {
    const seats = await g.page.evaluate(() => {
      const out = {};
      for (const female of [false, true]) {
        const h = HUMAN.make({ shirt: [1, 0, 0], trousers: [0, 0, 1], hair: [0, 0, 0], hairStyle: 'short', female });
        HUMAN.update(h, { dt: 2, clip: 'sit' });
        HUMAN.draw(h, M4.id(), 0, false);
        // the lowest point of the trousers under the bottom (not the knees, which stick out forward)
        const R = h.R, sp = h.inst.sp;
        let back = 9; for (let v = 0; v < R.nV; v++) if (R.reg[v] === 3) back = Math.min(back, sp[v * 3 + 2]);
        let y = 9, z = 0;
        for (let v = 0; v < R.nV; v++) if (R.reg[v] === 3 && Math.abs(sp[v * 3]) < 0.12 && sp[v * 3 + 2] < back + 0.25 && sp[v * 3 + 1] < y) { y = sp[v * 3 + 1]; z = sp[v * 3 + 2]; }
        out[female ? 'woman' : 'man'] = { y, z };
      }
      // hands on the grips, relative to the seat on the saddle (src/family.js bikeGeo, src/mtb.js Oskar's fat bike)
      const grips = { city: [0.24, 0.085, 0.62], flat: [0.3, 0.045, 0.8] };
      const reach = {};
      for (const female of [false, true]) for (const bar of ['city', 'flat']) {
        const h = HUMAN.make({ shirt: [1, 0, 0], trousers: [0, 0, 1], hair: [0, 0, 0], hairStyle: 'short', female });
        HUMAN.update(h, { dt: 2, clip: 'sit', fn: (P, J) => HUMAN.ride(P, J, { bar, pedal: 1 }) });
        HUMAN.draw(h, M4.id(), 0, false);
        const G = grips[bar];
        reach[(female ? 'woman' : 'man') + ' ' + bar] = Math.max(...['l', 'r'].map(s => {
          const M = HUMAN.handMat(h, M4.id(), s);
          return Math.hypot(Math.abs(M[12]) - G[0], M[13] - HUMAN.SEAT.y - G[1], M[14] - HUMAN.SEAT.z - G[2]);
        }));
      }
      // feet on the pedals, all the way round: the bikes in src/family.js (city) and src/mtb.js (Oskar's fat bike)
      const bikes = { city: { seat: [0.885, -0.3], bb: [0.31, -0.1], r: 0.16 }, flat: { seat: [0.94, -0.32], bb: [0.33, -0.1], r: 0.17 } };
      const feet = {};
      for (const female of [false, true]) for (const [bar, b] of Object.entries(bikes)) for (const sc of [0.95, 1.03]) {
        const h = HUMAN.make({ shirt: [1, 0, 0], trousers: [0, 0, 1], hair: [0, 0, 0], hairStyle: 'short', female });
        const bike = Object.assign({ s: sc }, b);
        let worst = 0;
        for (let k = 0; k < 8; k++) {
          const crank = k / 8 * Math.PI * 2;
          h.skinT = -1e9;
          HUMAN.update(h, { dt: 2, clip: 'sit', fn: (P, J) => HUMAN.ride(P, J, { h, bar, crank, bike }) });
          HUMAN.draw(h, M4.id(), 0, false);
          for (const [s, ph] of [['l', 0], ['r', Math.PI]]) {
            // the lowest point of the shoe near the ball of the foot, in bike space, against the top of the pedal
            const j = h.R.ji['ball_' + s], W = h.inst.W, bz = W[j * 16 + 14], sp = h.inst.sp, R = h.R;
            let y = 9;
            for (let v = 0; v < R.nV; v++) if (R.reg[v] === 4 && (sp[v * 3] > 0) === (s === 'l') && Math.abs(sp[v * 3 + 2] - bz) < 0.04) y = Math.min(y, sp[v * 3 + 1]);
            const toBike = (yy, zz) => [b.seat[0] + (yy - HUMAN.SEAT.y) * sc, b.seat[1] + (zz - HUMAN.SEAT.z) * sc];
            const [fy, fz] = toBike(y, bz), p = HUMAN.pedalAt(crank + ph, b.r);
            worst = Math.max(worst, Math.hypot(fy - (b.bb[0] + p[0] + 0.012), fz - (b.bb[1] + p[1])));
          }
        }
        feet[`${female ? 'woman' : 'man'} ${bar} size ${sc}`] = worst;
      }
      return { out, SEAT: HUMAN.SEAT, reach, feet };
    });
    for (const [rig, p] of Object.entries(seats.out)) {
      assert.ok(Math.abs(p.y - seats.SEAT.y) < 0.02, `${rig}: seat at ${p.y.toFixed(3)} m, HUMAN.SEAT.y is ${seats.SEAT.y}`);
      assert.ok(Math.abs(p.z - seats.SEAT.z) < 0.05, `${rig}: seat ${p.z.toFixed(3)} m forward, HUMAN.SEAT.z is ${seats.SEAT.z}`);
    }

    for (const [who, d] of Object.entries(seats.reach)) assert.ok(d < 0.13, `${who}: a hand is ${d.toFixed(2)} m from the grip`);
    console.log('# feet from the pedals (m):', JSON.stringify(Object.fromEntries(Object.entries(seats.feet).map(([k, v]) => [k, +v.toFixed(3)]))));
    for (const [who, d] of Object.entries(seats.feet)) assert.ok(d < 0.05, `${who}: a foot is ${d.toFixed(2)} m from its pedal`);

    await g.start();
    let rider = null;
    for (let i = 0; i < 120 && !rider; i++) {
      await g.seconds(2);
      rider = (await g.call('family')).find(a => a.act === 'move' && (a.mode === 'bike' || a.mode === 'mtb'));
    }
    assert.ok(rider, 'someone in the family gets on a bike within four minutes');
    // look at the rider from the side
    // look at the rider from the side: the elk just beyond them, the camera on this side
    const rx = Math.cos(rider.h), rz = -Math.sin(rider.h);
    await g.call('teleport', rider.x - rx * 5, rider.z - rz * 5, Math.atan2(-rx, -rz));
    await g.page.evaluate(() => window.__cam({ pitch: 0.05, dist: 10.5 }));
    await g.step(1, 1 / 60, true);
    await g.shot('family-rider');
    assert.deepEqual(g.errors, [], 'JavaScript errors');
  } finally { await g.close(); }
});

test('riders: Urban sits on the saddle of his own bike, hands on the grips', async () => {
  const g = await openGame();
  try {
    await g.start();
    const ur = await g.call('urbanBike', true);
    assert.ok(ur, 'Urban is in the game');
    await g.seconds(3);
    const at = await g.call('urbanBike');
    // look at him from the side, the elk far enough away that he keeps riding
    const sx = Math.cos(at.h), sz = -Math.sin(at.h), ex = at.x - sx * 9, ez = at.z - sz * 9;
    const toUrban = Math.atan2(at.x - ex, at.z - ez);
    await g.call('teleport', ex, ez, toUrban);
    await g.page.evaluate(yaw => window.__cam({ yaw, pitch: 0.12, dist: 4 }), toUrban + Math.PI + 0.4);   // past the antlers
    // draw frames until he has blended into the riding pose (the blend follows the real clock)
    let r = null;
    for (let i = 0, prev = null; i < 30; i++) {
      await g.step(3, 1 / 60, true);
      r = await g.call('urbanBike');
      const k = JSON.stringify(r.hands && r.hands.map(h => h.map(v => v.toFixed(2))));
      if (k === prev) break;
      prev = k;
    }
    console.log('# Urban on his bike, hands (m, bike space):', JSON.stringify(r.hands.map(h => h.map(v => +v.toFixed(3)))));
    assert.equal(r.state, 'bike', 'Urban is on his bike');
    assert.ok(r.origin, 'Urban was drawn on his bike');
    const { SADDLE } = r.frame;
    // the seat of his trousers on the top of the saddle: the rig's origin sits HUMAN.SEAT below and behind it
    const SEAT = await g.page.evaluate(() => HUMAN.SEAT);
    const seat = [r.origin[0], r.origin[1] + SEAT.y, r.origin[2] + SEAT.z];
    assert.ok(Math.abs(seat[0]) < 0.01 && Math.abs(seat[1] - SADDLE.y) < 0.01 && Math.abs(seat[2] - SADDLE.z) < 0.01,
      `seat at ${seat.map(v => v.toFixed(2))}, saddle top at (0, ${SADDLE.y}, ${SADDLE.z})`);
    // hands on the swept-back grips (x ±0.245, y 0.96, z 0.31..0.51)
    for (const [i, h] of r.hands.entries()) {
      const d = Math.hypot(Math.abs(h[0]) - 0.24, h[1] - (SADDLE.y + 0.085), h[2] - (SADDLE.z + 0.62));
      assert.ok(d < 0.13, `Urban's ${i ? 'right' : 'left'} hand is ${d.toFixed(2)} m from the grip`);
    }
    await g.shot('urban-rider');
    assert.deepEqual(g.errors, [], 'JavaScript errors');
  } finally { await g.close(); }
});

test('riders: bikes and their riders stand on top of the road surface, not sunk into it', async () => {
  const g = await openGame();
  try {
    await g.start();
    const roadTopAt = () => g.page.evaluate(() =>
      window.__roadTopAt = window.__roadTopAt || MODELS.createRoadHeight(WORLD.roads || [], window.__hAt));
    await roadTopAt();
    const roadTop = (x, z) => g.page.evaluate(([x, z]) => window.__roadTopAt(x, z), [x, z]);

    // Urban rides his bike along the road between the houses
    await g.call('urbanBike', true);
    let urban = 0;
    for (let i = 0; i < 5 && urban < 2; i++) {
      await g.seconds(2);
      await g.step(1, 1 / 60, true);   // a drawn frame, so ur.drawn is fresh
      const at = await g.call('urbanBike');
      const bikeY = await g.page.evaluate(() => window.__barn && window.__barn.urban.drawn ? window.__barn.urban.drawn.Bm[13] : null);
      const top = await roadTop(at.x, at.z);
      if (bikeY !== null && top !== null) {
        assert.ok(bikeY + 0.02 >= top,
          `Urban's bike is ${(top - bikeY).toFixed(2)} m below the road surface at (${at.x.toFixed(0)}, ${at.z.toFixed(0)})`);
        urban++;
      }
    }
    assert.ok(urban >= 2, `Urban was drawn on the road ${urban} times (route left the road?)`);

    // someone in the family out on their bike
    let family = 0;
    for (let i = 0; i < 8 && !family; i++) {
      const fam = await g.call('family');
      const rider = fam.find(f => f.mode === 'bike' && f.gy !== undefined);
      if (rider) {
        await g.call('teleport', rider.x + 8, rider.z + 8, Math.atan2(-8, -8));
        await g.step(2, 1 / 60, true);
        const fam2 = await g.call('family');
        const r2 = fam2.find(f => f.name === rider.name);
        const top = await roadTop(r2.x, r2.z);
        if (top !== null) {
          assert.ok(r2.gy + 0.02 >= top,
            `${rider.name} rides ${(top - r2.gy).toFixed(2)} m below the road surface at (${r2.x.toFixed(0)}, ${r2.z.toFixed(0)})`);
          family++;
        }
      }
      if (!family) await g.seconds(2);
    }
    assert.ok(family >= 1, 'a family rider was checked on the road');
    assert.deepEqual(g.errors, [], 'JavaScript errors');
  } finally { await g.close(); }
});
