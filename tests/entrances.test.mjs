// Prompts and meeting points must keep their word: a prompt to go in only shows while the entrance reacts,
// and Oskar picks up an elk that waits exactly where he said.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

let g;
before(async () => { g = await openGame(); await g.start(); await g.seconds(0.5); });
after(async () => { if (g) await g.close(); await shutdown(); });
const prox = async () => (await g.call('guide')).prox;
// Stand d metres out from a spot, facing it. (nx, nz) points away from the spot.
const stand = async (p, nx, nz, d) => { await g.call('teleport', p.x + nx * d, p.z + nz * d, Math.atan2(-nx, -nz)); await g.step(20); };

const places = {
  casino: { hint: /Ladcasinot/, spot: async () => { const d = await g.call('casinoDoor'); return [d, -d.ux, -d.uz, 1.5, 4]; } },
  'svampkorg': { hint: /Svampkorgen/, spot: async () => [await g.page.evaluate(() => window.__svamp.START), 1, 0, 2.5, 6] },
};
for (const [name, { hint, spot }] of Object.entries(places)) test(`${name}: no prompt while the entrance is asleep after "Inte nu", and it wakes a few steps away`, async () => {
  const [p, nx, nz, near, away] = await spot();
  await stand(p, nx, nz, 12);
  assert.match(await prox(), hint);
  await stand(p, nx, nz, near);
  assert.ok((await g.state()).asking, 'the start card is up');
  await g.press('Digit2');
  await g.step(20);
  assert.equal((await g.state()).asking, false);
  assert.doesNotMatch(await prox(), hint, 'no prompt while the entrance does not react');
  await stand(p, nx, nz, away);
  assert.match(await prox(), hint);
  await stand(p, nx, nz, near);
  assert.ok((await g.state()).asking, 'asked again');
  await g.press('Digit2');
});

test('Titanic: the prompt is gone right after climbing out, and the elk can climb back in a few metres away', async () => {
  const b = await g.call('boat');
  await stand(b, 1, 0, 1);
  assert.ok((await g.call('boat')).aboard);
  await g.press('Space');
  await g.seconds(1.2);
  assert.equal((await g.call('boat')).aboard, false);
  assert.doesNotMatch(await prox(), /Titanic/);
  const c = await g.call('boat');
  await stand(c, 1, 0, 4);
  assert.match(await prox(), /Titanic/);
  await stand(c, 1, 0, 1.5);
  assert.ok((await g.call('boat')).aboard);
  await g.press('Space');
});

test('Oskar: his red dot is on the map at once, and he picks up an elk standing on the meeting point', async () => {
  const [x, z] = await g.page.evaluate(() => window.__fam.meetSpot);
  await g.call('teleport', x, z);
  const labels = await g.page.evaluate(() => {
    window.__fam.startOskarTrip();
    const seen = [], mx = new Proxy({}, { get: (_, k) => k === 'fillText' ? t => seen.push(t) : () => {}, set: () => true });
    window.__fam.minimap((x, z) => [x, z], mx, true, 1);
    return seen;
  });
  assert.ok(labels.includes('Oskar'), 'the red dot');
  let met = false;
  for (let i = 0; i < 60 && !met; i++) { await g.seconds(5); met = await g.page.evaluate(() => !!window.__fam.oskarWaiting()); }
  assert.ok(met, 'Oskar stops and waits for the elk');
  const gap = await g.page.evaluate(() => { const c = window.__fam.oskarWaiting(); return Math.hypot(c.x - window.__elk.x, c.z - window.__elk.z); });
  assert.ok(gap < 14, `the Ford is ${gap.toFixed(1)} m away`);
});
