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
