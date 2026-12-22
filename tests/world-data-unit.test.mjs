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
