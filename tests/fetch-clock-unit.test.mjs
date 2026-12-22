import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const load = (file, name) => runInNewContext(`${readFileSync(new URL(`../src/${file}.js`, import.meta.url), 'utf8')}\n${name}`, {});
const TRACTORFETCH = load('tractor-fetch', 'TRACTORFETCH'), BOATFETCH = load('boat-fetch', 'BOATFETCH');
const farAway = { x: 5000, z: 5000 };

// Offline, the hour passes by the clock on the wall, however few frames run in between:
// the game may be paused, in a background tab or on a slow phone.
test('Urban fetches the tractor an hour after it was left, by the wall clock', () => {
  let now = 1000, parked = 0, said = [];
  const tr = { x: 40, z: 40, aboard: false, remoteDriver: null };
  const barn = { tractor: tr, urban: { state: 'idle' }, state: { keys: true }, home: () => tr.x === 0, park: () => { tr.x = tr.z = 0; parked++; } };
  const fetch = TRACTORFETCH.create(barn, m => said.push(m), () => now);
  fetch.update(1 / 60, farAway, false);
  now += 3599;
  fetch.update(1 / 60, farAway, false);
  assert.equal(parked, 0, 'not before the hour is up');
  now += 2;
  fetch.update(1 / 60, farAway, false);
  assert.equal(parked, 1);
  assert.match(said[0], /Urban/);
  // Online the shared island keeps the hour instead.
  tr.x = 40;
  fetch.update(1 / 60, farAway, true);
  now += 7200;
  fetch.update(1 / 60, farAway, true);
  assert.equal(parked, 1);
});

test('Gösta fetches the boat an hour after it was left, by the wall clock', () => {
  let now = 1000, said = [];
  const b = { x: 40, z: 40, aboard: false, remoteDriver: null, npc: false, tied: false };
  const boat = { state: b, home: () => b.tied, npcLeave: () => { b.tied = true; } };
  const fetch = BOATFETCH.create(boat, () => null, [0, 0], m => said.push(m), () => now);
  fetch.update(1 / 60, farAway, false);
  now += 3599;
  fetch.update(1 / 60, farAway, false);
  assert.equal(b.tied, false, 'not before the hour is up');
  now += 2;
  fetch.update(1 / 60, farAway, false);
  assert.equal(b.tied, true);
  assert.match(said[0], /Gösta/);
  b.tied = false;
  fetch.update(1 / 60, farAway, true);
  now += 7200;
  fetch.update(1 / 60, farAway, true);
  assert.equal(b.tied, false);
});
