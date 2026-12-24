// Railings, furniture and floors that look solid are solid: the elk stands on the porch, the terrace and the
// forecourt instead of wading through them, and railings stop it. It may still jump over a low rail.
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

let g;
before(async () => { g = await openGame(); await g.start(); await g.seconds(0.5); });
beforeEach(async () => { await g.call('restart'); await g.step(5); });   // out of any minigame a test walked into
after(async () => { if (g) await g.close(); await shutdown(); });
const elk = async () => (await g.state()).elk;
const put = async (x, z, h, y) => { await g.call('teleport', x, z, h); if (y != null) await g.page.evaluate(y => { window.__elk.y = y; }, y); await g.step(3); };

// Holds the keys for n frames and follows the elk frame by frame: the longest step in one frame, and all positions
const follow = (keys, n) => g.page.evaluate(([keys, n]) => {
  const key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }));
  const e = window.__elk, path = [];
  let leap = 0, px = e.x, pz = e.z;
  for (const k of keys) key(k, true);
  for (let i = 0; i < n; i++) { window.__test.step(1); leap = Math.max(leap, Math.hypot(e.x - px, e.z - pz)); px = e.x; pz = e.z; path.push([px, pz, e.y]); }
  for (const k of keys) key(k, false);
  return { leap, path };
}, [keys, n]);

test('bridge: the guardrail keeps the elk on the bridge, on both sides', async () => {
  const d = await g.page.evaluate(() => { const D = window.__farm.decks; return D[Math.floor(D.length / 4)]; });
  for (const side of [1, -1]) {
    const h = Math.atan2(side * d.dirZ, -side * d.dirX), x = d.startX + d.dirX * 2, z = d.startZ + d.dirZ * 2;
    await put(x, z, h, d.yStart);
    await g.hold(['ShiftLeft', 'KeyW'], 2);
    const e = await elk(), off = (e.x - x) * Math.sin(h) + (e.z - z) * Math.cos(h);
    assert.ok(off > 1.5 && off < d.halfW + 0.2, `stopped by the rail (${off.toFixed(1)} m from the middle)`);
    assert.equal(e.swim, false);
  }
});

test('bridge: the elk cannot walk in under a bridge that is lower than the elk', async () => {
  for (const i of [7, 16, 17]) {   // the first bridge, and the middle of the second, where the lake is deepest
    const d = await g.page.evaluate(i => window.__farm.decks[i], i);
    for (const side of [1, -1]) {
      const x = d.startX + d.dirX * 2 + side * d.dirZ * 9, z = d.startZ + d.dirZ * 2 - side * d.dirX * 9;
      await put(x, z, Math.atan2(-side * d.dirZ, side * d.dirX));
      await g.hold(['KeyW'], 3);
      const e = await elk(), off = side * ((e.x - d.startX) * d.dirZ - (e.z - d.startZ) * d.dirX);
      assert.ok(off > d.halfW, `stays on its side (${off.toFixed(1)} m from the middle, ${(d.yStart - e.y).toFixed(1)} m below the road)`);
    }
  }
});

test('terrace: the elk stays on the lawn outside the railing', async () => {
  for (const [from, to] of [[[-9.5, -1.1], [-6, -1.1]], [[-7, 4.5], [-7, 0]]]) {
    const [a, b] = await g.page.evaluate(p => p, [from, to]);
    await put(...a, Math.atan2(b[0] - a[0], b[1] - a[1]));
    let most = 0;
    await g.page.keyboard.down('KeyW');
    for (let i = 0; i < 20; i++) { await g.step(5); const e = await elk(); most = Math.max(most, e.y - await g.call('ground', e.x, e.z)); }
    await g.page.keyboard.up('KeyW');
    assert.ok(most < 0.3, `floats ${most.toFixed(2)} m up`);
  }
});

test('terrace: the railing and the table stop the elk, but the stairs are open', async () => {
  const at = (x, z) => g.page.evaluate(([x, z]) => window.__terrace.W(x, z), [x, z]);
  const { floor, wall } = await g.page.evaluate(() => { const t = window.__terrace.info(); return { floor: t.y, wall: t.wallZ }; });
  const heading = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]);
  const run = async (from, to, y) => { const a = await at(...from), b = await at(...to); await put(...a, heading(a, b), y); await g.hold(['KeyW'], 2); return elk(); };
  const outward = await run([0.5, wall - 2], [0.5, wall - 9], floor);
  assert.ok(Math.abs(outward.y - floor) < 0.1, 'still on the terrace after walking into the railing');
  const legs = await g.page.evaluate(() => { const i = window.__terrace.info(), e = window.__elk, x = e.x + Math.sin(e.h), z = e.z + Math.cos(e.h); return -(x - i.hx) * i.sr + (z - i.hz) * i.cr - i.wallZ; });
  assert.ok(legs > -3.8, `the front legs are inside it too (${legs.toFixed(1)} m out from the wall, the railing at -3.7)`);
  const table = await at(-1.8, wall - 2.1);
  const e = await run([1.2, wall - 2.1], [-1.8, wall - 2.1], floor);
  assert.ok(Math.hypot(e.x - table[0], e.z - table[1]) > 2.2, 'the elk stops with its legs at the chairs by the table');
  const up = await run([2.9, wall - 7.5], [2.9, wall - 2], null);
  assert.ok(Math.abs(up.y - floor) < 0.1, 'walks up the stairs onto the terrace');
});

test('terrace: going askew down the stairs does not throw the elk through the handrail', async () => {
  const T = await g.page.evaluate(() => window.__terrace.info());
  const at = (u, out) => [T.hx + u * T.cr - (T.wallZ - out) * T.sr, T.hz + u * T.sr + (T.wallZ - out) * T.cr];
  for (const [u, out, turn] of [[0.5, 1.8, 45], [1.2, 1.2, 45], [2.9, 4.6, 90], [2.9, 4.6, -90]]) {
    const a = at(u, out), b = at(u + Math.sin(turn * Math.PI / 180), out + Math.cos(turn * Math.PI / 180));
    await put(...a, Math.atan2(b[0] - a[0], b[1] - a[1]), T.y - Math.max(0, out - 3.7) * 0.64);
    const { leap, path } = await follow(['KeyW'], 60);
    assert.ok(leap < 0.3, `from ${u}, ${out} at ${turn} degrees: thrown ${leap.toFixed(2)} m in one frame`);
    const through = path.map(([x, z]) => [(x - T.hx) * T.cr + (z - T.hz) * T.sr, T.wallZ + (x - T.hx) * T.sr - (z - T.hz) * T.cr]).find(([u, out]) => out > 3.8 && out < 5.5 && (u < 2.2 || u > 3.6));
    assert.equal(through, undefined, `from ${u}, ${out} at ${turn} degrees: ends up beside the stairs`);
  }
});

test('terrace: the elk neither wades in under the floor nor shakes at its edge', async () => {
  const T = await g.page.evaluate(() => window.__terrace.info());
  const at = (u, out) => [T.hx + u * T.cr - (T.wallZ - out) * T.sr, T.hz + u * T.sr + (T.wallZ - out) * T.cr];
  for (const [from, to] of [[[4.4, 8], [4.4, 0]], [[1, 8], [1, 0]], [[-2, 8], [-2, 0]], [[9, 3], [0, 3]], [[9, 1.5], [0, 1.5]], [[8, 7], [2, 1]]]) {
    const a = at(...from), b = at(...to);
    await put(...a, Math.atan2(b[0] - a[0], b[1] - a[1]));
    const { leap, path } = await follow(['KeyW'], 180);
    assert.ok(leap < 0.3, `from ${from}: jerks ${leap.toFixed(2)} m in one frame`);
    const [x, z] = path.at(-1), u = (x - T.hx) * T.cr + (z - T.hz) * T.sr, out = T.wallZ + (x - T.hx) * T.sr - (z - T.hz) * T.cr;
    assert.ok(Math.abs(u) > 4.6 || out > 3.7, `from ${from}: stands under the floor (${u.toFixed(1)}, ${out.toFixed(1)})`);
  }
});

test("porch: the elk stands on Åsa and Oskar's porch floor at the door", async () => {
  const H = await g.call('skipboHouse');
  const at = (u, v) => [H.x + u * H.c - v * H.s, H.z + u * H.s + v * H.c];
  const into = Math.atan2(H.s, -H.c);
  const ground = await g.call('ground', ...at(H.door.u, H.door.v + 1));
  await put(...at(H.door.u, H.door.v + 6), into);
  await g.hold(['AltLeft', 'KeyW'], 3.2);
  const e = await elk();
  const v = -(e.x - H.x) * H.s + (e.z - H.z) * H.c - H.door.v;
  assert.ok(v < 1.6, `reached the porch (${v.toFixed(2)} m out)`);
  assert.ok(e.y > ground + 0.15, `stands on the floor (${(e.y - ground).toFixed(2)} m up)`);
});

test('Qstar: the elk stands on the tarmac, and the petrol pump stops it', async () => {
  const p = await g.page.evaluate(() => {
    const [x, z] = window.__tann.at, b = window.__tann.colliders[0], W = (u, v) => [x + b.c * u - b.s * v, z + b.s * u + b.c * v];
    return { free: W(0, 9.6), side: W(2, 7.8), pump: W(6.5, 7.8) };
  });
  await put(...p.free);
  const e = await elk();
  const drawn = await g.page.evaluate(() => window.__tann.decks[0].yStart);
  assert.ok(Math.abs(e.y - drawn) < 0.02, `hooves on the tarmac (${(e.y - drawn).toFixed(2)} m)`);
  await put(...p.side, Math.atan2(p.pump[0] - p.side[0], p.pump[1] - p.side[1]));
  await g.hold(['KeyW'], 2);
  const s = await elk();
  assert.ok(Math.hypot(s.x - p.pump[0], s.z - p.pump[1]) > 2.3, 'stopped with its head at the pump');
  // turning towards the pump while passing it moves the elk aside gently
  for (const side of [1, -1]) {
    const h = 0.8, c = Math.cos(h), n = Math.sin(h);
    await put(p.pump[0] - n * 6 + c * 1.5 * side, p.pump[1] - c * 6 - n * 1.5 * side, h);
    const pass = await follow(['KeyW'], 45), turn = await follow([side > 0 ? 'KeyD' : 'KeyA'], 60);
    const leap = Math.max(pass.leap, turn.leap);
    assert.ok(leap < 0.35, `the pump throws the elk ${leap.toFixed(2)} m in one frame`);
  }
});

test('porches: every house with a porch has a floor to stand on and railings that stop the elk', async () => {
  for (const [hx, hz] of [[68, 186], [433, 159], [33, 134]]) {
    const H = await g.page.evaluate(([x, z]) => {
      const b = window.__test.buildings(x, z, 25).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
      // the door is at the middle window bay of the front (src/models.js); the collider is 0.75 m bigger than the walls
      const w = (b.hw - 0.75) * 2, n = Math.max(1, Math.floor(w / 3.2));
      return { ...b, u: ((Math.floor(n / 2) + 0.5) / n) * w - w / 2, v: b.hd - 0.75 };
    }, [hx, hz]);
    const at = (u, v) => [H.x + (H.u + u) * H.c - (H.v + v) * H.s, H.z + (H.u + u) * H.s + (H.v + v) * H.c];
    const ground = await g.call('ground', ...at(0, 1));
    await put(...at(0, 5), Math.atan2(H.s, -H.c));
    await g.hold(['AltLeft', 'KeyW'], 2.6);
    const e = await elk(), up = e.y - ground;
    assert.ok(up > 0.2 && up < 1.3, `(${hx}, ${hz}): stands ${up.toFixed(2)} m up on the porch`);
    await put(...at(-3.4, 0.95), Math.atan2(H.c, H.s));
    await g.hold(['KeyW'], 1.5);
    const f = await elk(), across = (f.x - H.x) * H.c + (f.z - H.z) * H.s - H.u;
    assert.ok(across < -1.9 && across > -3.4, `(${hx}, ${hz}): the railing stops it from the side (${across.toFixed(2)} m)`);
  }
});

test('porches: where the ground falls away, steps lead from the ground up to the door', async () => {
  for (const [hx, hz] of [[-17, 83], [623, -7159], [2211, 683], [3866, -5915]]) {
    const H = await g.page.evaluate(([x, z]) => {
      const T = window.__test, b = T.buildings(x, z, 25).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
      const w = (b.hw - 0.75) * 2, d = (b.hd - 0.75) * 2, n = Math.max(1, Math.floor(w / 3.2));
      // the floor is 0.37 m above the highest corner of the house (src/models.js)
      const corner = (u, v) => T.ground(b.x + u * w / 2 * b.c - v * d / 2 * b.s, b.z + u * w / 2 * b.s + v * d / 2 * b.c);
      return { ...b, u: ((Math.floor(n / 2) + 0.5) / n) * w - w / 2, v: d / 2, floor: Math.max(corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)) + 0.37 };
    }, [hx, hz]);
    const at = (u, v) => [H.x + (H.u + u) * H.c - (H.v + v) * H.s, H.z + (H.u + u) * H.s + (H.v + v) * H.c];
    await put(...at(0, 9), Math.atan2(H.s, -H.c));
    assert.ok(H.floor - (await elk()).y > 1.5, 'it starts well below the porch');
    const { path } = await follow(['KeyW'], 240);
    const [x, z, y] = path.at(-1), out = -(x - H.x) * H.s + (z - H.z) * H.c - H.v;
    assert.ok(out < 1.4 && Math.abs(y - H.floor) < 0.1, `(${hx}, ${hz}): ${out.toFixed(1)} m from the door, ${(H.floor - y).toFixed(2)} m under the floor`);
    const rise = Math.max(...path.slice(1).map((p, i) => p[2] - path[i][2]));
    assert.ok(rise < 0.4, `up the steps without a leap (${rise.toFixed(2)} m)`);
    // from the side the elk walks neither in under the floor nor through the steps
    for (const v of [0.95, 2.2]) {
      await put(...at(-4, v), Math.atan2(H.c, H.s));
      await g.hold(['KeyW'], 1.5);
      const f = await elk(), across = (f.x - H.x) * H.c + (f.z - H.z) * H.s - H.u;
      assert.ok(across < -1, `(${hx}, ${hz}): stopped from the side (${across.toFixed(2)} m)`);
    }
  }
});

test('stone ship: the standing stones are solid, also on the slope at Änga berget', async () => {
  for (const [i, side, reach] of [[0, 1, 8.9], [0, -1, 8.9]]) {
    const s = await g.page.evaluate(i => WORLD.sanctuaries[i], i);
    // the tall stem stones stand 6.8 m from the middle; run at them from outside
    const d = [side * Math.sin(s.r), side * Math.cos(s.r)];
    await put(s.x + d[0] * 11, s.z + d[1] * 11, Math.atan2(-d[0], -d[1]));
    await g.hold(['KeyW'], 0.8);
    const e = await elk(), out = (e.x - s.x) * d[0] + (e.z - s.z) * d[1];
    assert.ok(out > reach, `the elk stops with its front at the stone (${out.toFixed(1)} m from the middle)`);
  }
});

test('houses with wings: the inner corner between two parts stops the elk, and never throws it through a wall', async () => {
  // Houses where two parts meet at a corner, from the playtest: run into them from all round, as a player who is chased does
  const worst = await g.page.evaluate(() => {
    const T = window.__test, e = window.__elk;
    const key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }));
    const depth = b => { const dx = e.x - b.x, dz = e.z - b.z; return Math.min(b.hw - Math.abs(dx * b.c + dz * b.s), b.hd - Math.abs(dz * b.c - dx * b.s)); };
    const found = [];
    key('KeyW', true); key('ShiftLeft', true);
    for (const [cx, cz] of [[680, -5742], [455, -6010], [533, -3432], [361, -6088]]) {
      const near = T.buildings(cx, cz, 40);
      let leap = 0, inside = 0;
      for (let k = 0; k < 24; k++) {
        const a = k * Math.PI / 12, x = cx - Math.sin(a) * 16, z = cz - Math.cos(a) * 16;
        T.teleport(x, z, a);
        if (near.some(b => depth(b) > -0.5)) continue;
        for (let i = 0; i < 150; i++) {
          if (i % 50 === 49) T.face(a + (i === 49 ? 0.7 : -0.7));
          const px = e.x, pz = e.z;
          T.step(1);
          if (i > 1) leap = Math.max(leap, Math.hypot(e.x - px, e.z - pz));
          inside = Math.max(inside, ...near.map(depth));
        }
      }
      found.push({ at: [cx, cz], leap: +leap.toFixed(2), inside: +inside.toFixed(2) });
    }
    key('KeyW', false); key('ShiftLeft', false);
    return found;
  });
  for (const w of worst) {
    assert.ok(w.leap < 0.45, `no leaps at ${w.at}: ${w.leap} m in one frame`);
    assert.ok(w.inside < 0.1, `never inside the wall at ${w.at}: ${w.inside} m`);
  }
});
