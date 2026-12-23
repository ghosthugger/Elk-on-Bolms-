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

test('Oskar: his red dot is on the map at once, and he picks up an elk standing in the road just before the meeting point', async () => {
  const [x, z] = await g.page.evaluate(() => window.__fam.meetSpot);
  await g.call('teleport', x - 80, z);
  await g.page.evaluate(() => window.__fam.startOskarTrip());
  // The dot covers the other markers by the barn, on the small map and the big one, and Oskar's name covers no other
  for (const [name, across] of [['small', 900], ['big', 4200]]) {
    if (name === 'big') await g.press('KeyM');
    await g.step(5, 1 / 60, true);
    const seen = await g.page.evaluate(across => {
      const mm = document.getElementById('mm'), mx = mm.getContext('2d'), W = mm.width, H = mm.height;
      const [r, g, b] = mx.getImageData(Math.round(W / 2 + 80 / across * W), Math.round(H / 2), 1, 1).data;
      const texts = [], fill = mx.fillText;
      mx.fillText = (t, x, y) => { const w = mx.measureText(t).width, l = mx.textAlign === 'center' ? x - w / 2 : x; texts.push([t, l, y, l + w]); fill.call(mx, t, x, y); };
      window.__test.step(5, 1 / 60, true);
      delete mx.fillText;
      const o = texts.find(t => t[0] === 'Oskar'), h = 10 * W / mm.clientWidth;
      const over = o && texts.filter(t => t !== o && t[0] !== 'Oskar' && t[1] < o[3] && o[1] < t[3] && Math.abs(t[2] - o[2]) < h).map(t => t[0]);
      return { red: r > 150 && g < 80 && b < 80, rgb: [r, g, b], label: !!o, over };
    }, across);
    assert.ok(seen.red, `${name} map: the dot is red (${seen.rgb})`);
    if (name === 'big') { assert.ok(seen.label, 'with his name'); assert.deepEqual(seen.over, []); await g.shot('oskar-map'); await g.press('KeyM'); }
  }
  // An elk that waits in the road a little before the point is fine too
  await g.page.evaluate(() => {
    const [x, z] = window.__fam.meetSpot, S = WORLD.family.carRoutes.surf, i = S.findIndex(p => p[0] === x && p[1] === z);
    let k = i, d = 0;
    while (k > 0 && d < 25) { d += Math.hypot(S[k][0] - S[k - 1][0], S[k][1] - S[k - 1][1]); k--; }
    window.__test.teleport(S[k][0], S[k][1]);
  });
  let met = false;
  for (let i = 0; i < 60 && !met; i++) { await g.seconds(5); met = await g.page.evaluate(() => !!window.__fam.oskarWaiting()); }
  assert.ok(met, 'Oskar stops and waits for the elk');
  const gap = await g.page.evaluate(() => { const c = window.__fam.oskarWaiting(); return Math.hypot(c.x - window.__elk.x, c.z - window.__elk.z); });
  assert.ok(gap < 14, `the Ford is ${gap.toFixed(1)} m away`);
});
