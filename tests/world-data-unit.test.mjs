// Checks of the generated world data (src/world.js) that need no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const WORLD = runInNewContext(readFileSync(new URL('../src/world.js', import.meta.url), 'utf8') + '\nWORLD');

test('stone ships: no building stands on them, so the elk can walk in and hide', () => {
  assert.ok(WORLD.sanctuaries.length >= 3);
  for (const s of WORLD.sanctuaries) for (const b of WORLD.bld) {
    const c = Math.cos(b.r), sn = Math.sin(b.r), dx = s.x - b.p[0], dz = s.z - b.p[1];
    const du = Math.abs(dx * c + dz * sn) - b.w / 2, dv = Math.abs(-dx * sn + dz * c) - b.d / 2;
    assert.ok(Math.hypot(Math.max(du, 0), Math.max(dv, 0)) > 8, `${s.name} has a building on it at ${b.p}`);
  }
});

const inside = (b, x, z) => {
  const c = Math.cos(b.r), s = Math.sin(b.r), dx = x - b.p[0], dz = z - b.p[1];
  return Math.abs(dx * c + dz * s) < b.w / 2 && Math.abs(-dx * s + dz * c) < b.d / 2;
};
const near = (a, b) => Math.abs(a.p[0] - b.p[0]) < 60 && Math.abs(a.p[1] - b.p[1]) < 60;

test('buildings: none stands inside another one (wings of the same house may meet)', () => {
  const bad = [];
  for (const b of WORLD.bld) for (const o of WORLD.bld) {
    if (b === o || b.w * b.d > o.w * o.d || !near(b, o) || (b.type === o.type && String(b.wall) === String(o.wall))) continue;
    const c = Math.cos(b.r), s = Math.sin(b.r);
    let n = 0;   // how much of the smaller one is inside, on a grid of 10 x 10 points
    for (let i = 0; i < 100; i++) { const u = (i % 10 - 4.5) / 10 * b.w, v = (Math.floor(i / 10) - 4.5) / 10 * b.d; n += inside(o, b.p[0] + u * c - v * s, b.p[1] + u * s + v * c); }
    if (n > 32) bad.push(`${n} % of the ${b.type} at ${b.p} is in a ${o.type}`);
  }
  assert.deepEqual(bad, []);
});

test('roads: none runs through a building', () => {
  const bad = [];
  for (const r of WORLD.roads) for (let k = 1; k < r.p.length; k++) {
    const [a, b] = [r.p[k - 1], r.p[k]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5);
    const box = { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }, reach = n / 4 + 40;
    const L = WORLD.bld.filter(o => Math.abs(o.p[0] - box.p[0]) < reach && Math.abs(o.p[1] - box.p[1]) < reach);
    for (let i = 0; i <= n; i++) for (const o of L) if (inside(o, a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)) bad.push(`road ${r.n} runs into the ${o.type} at ${o.p}`);
  }
  assert.deepEqual([...new Set(bad)], []);
});

test('start house: no bins or crates stand under the terrace, sticking up through its floor', () => {
  const home = WORLD.bld.reduce((a, b) => Math.hypot(...b.p) < Math.hypot(...a.p) ? b : a);
  const c = Math.cos(home.r), s = Math.sin(home.r);
  for (const p of WORLD.props) {
    const dx = p.x - home.p[0], dz = p.z - home.p[1], u = dx * c + dz * s, v = -dx * s + dz * c;
    const under = Math.abs(u) < 5.2 && v < -home.d / 2 + 0.5 && v > -home.d / 2 - 5.5;   // the terrace and its stairs (src/game.js)
    assert.ok(!under, `${p.t} at ${p.x}, ${p.z}`);
  }
});

test('villagers and the family\'s yards: nobody has their place inside a house', () => {
  const S = WORLD.family.spots, people = [...WORLD.npcs.map(n => [n.homeX, n.homeZ]), S.lowerYard, S.upperYard];
  const roomy = b => ({ ...b, w: b.w + 1.5, d: b.d + 1.5 });   // room for a person between them and the wall
  assert.deepEqual(people.filter(([x, z]) => WORLD.bld.some(b => inside(roomy(b), x, z))), []);
});
