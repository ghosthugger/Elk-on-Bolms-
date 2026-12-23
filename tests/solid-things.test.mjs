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
  const d = await g.page.evaluate(() => window.__farm.decks[7]);
  for (const side of [1, -1]) {
    const x = d.startX + d.dirX * 2 + side * d.dirZ * 9, z = d.startZ + d.dirZ * 2 - side * d.dirX * 9;
    await put(x, z, Math.atan2(-side * d.dirZ, side * d.dirX));
    await g.hold(['KeyW'], 3);
    const e = await elk(), off = Math.abs((e.x - d.startX) * d.dirZ - (e.z - d.startZ) * d.dirX);
    assert.ok(off > d.halfW, `stays outside (${off.toFixed(1)} m from the middle, ${(d.yStart - e.y).toFixed(1)} m below the road)`);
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

test('stone ship: the standing stones are solid', async () => {
  const s = await g.page.evaluate(() => WORLD.sanctuaries[0]);
  // the tall stem stone stands 6.8 m from the middle; run at it from outside
  const d = [Math.sin(s.r), Math.cos(s.r)];
  await put(s.x + d[0] * 11, s.z + d[1] * 11, s.r + Math.PI);
  await g.hold(['KeyW'], 0.8);
  const e = await elk(), out = (e.x - s.x) * d[0] + (e.z - s.z) * d[1];
  assert.ok(out > 8.9, `the elk stops with its front at the stone (${out.toFixed(1)} m from the middle)`);
});
