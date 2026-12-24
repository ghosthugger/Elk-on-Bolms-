import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Script } from 'node:vm';

// Run the browser scripts together, with fresh traffic and seeded randomness per test.
const modules = ['engine', 'traffic', 'world-services', 'road-routing', 'village', 'police-draw', 'police'];
const source = modules.map(name => readFileSync(new URL(`../src/${name}.js`, import.meta.url), 'utf8')).join('\n');
// Use the page's real ?test=SEED bootstrap, not a test-only replacement for Math.random.
const shell = readFileSync(new URL('../src/shell.html', import.meta.url), 'utf8');
const bootstrap = [...shell.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .find(([, script]) => script.includes('Math.random'))[1];
const game = new Script(`${bootstrap}\n${source}\n({ WORLD_SERVICES, createRoadRouting, createVillage, POLICE });`);
const load = (seed = 1) => game.runInNewContext({ window: {}, location: { search: `?test=${seed}` } });
const land = () => 1;

test('the page seed reproduces villager timing at startup and across resets', () => {
  function timings(seed) {
    const { createVillage, WORLD_SERVICES } = load(seed);
    const village = createVillage({ npcs: [{ x: 0, z: 0 }] }, WORLD_SERVICES.create({}, land), {});
    const [villager] = village.villagers;
    const samples = [villager.ph, villager.waitT];
    for (let i = 0; i < 10; i++) {
      village.reset();
      samples.push(villager.waitT);
    }
    return samples;
  }
  const first = timings(42);
  assert.deepEqual(timings(42), first);
  assert.notDeepEqual(timings(43), first);
});

test('routing subdivides long roads and merges a wider branch into the shortest path', () => {
  const { createRoadRouting } = load();
  const r = createRoadRouting([
    { p: [[0, 0], [28, 0]], w: 4 },
    { p: [[16, 0], [14, 14]], w: 7 },
  ], land);
  const junction = r.nearest(14, 0);
  const branch = r.nearest(14, 14);
  assert.equal(r.nodes[junction].w, 7);
  r.routeTo(0, 0);
  assert.equal(r.nextHop(r.nearest(28, 0)), junction);
  assert.equal(r.nextHop(junction), r.target);
  assert.equal(r.nextHop(r.target), r.target);
  assert.ok(r.distance(branch) > 27 && r.distance(branch) < 29);
});

test('nearby roads link across dry ground but not across water', () => {
  const { createRoadRouting } = load();
  const roads = [{ p: [[0, 0], [12, 0]] }, { p: [[20, 0], [32, 0]] }];
  const dry = createRoadRouting(roads, land);
  const wet = createRoadRouting(roads, x => x === 16 || x === 32 ? 0 : 1);
  dry.routeTo(32, 0);
  wet.routeTo(32, 0);
  assert.equal(dry.distance(0), 32);
  assert.equal(wet.nodes[wet.target].x, 20);
  assert.equal(wet.nodes[wet.nearest(32, 0, false)].x, 32);
  assert.equal(wet.nextHop(0), -1);
});

test('destination cache refreshes at eight metres and reset invalidates small moves', () => {
  const { createRoadRouting } = load();
  const r = createRoadRouting([{ p: [[0, 0], [10, 0]] }], land);
  r.routeTo(0, 0);
  r.routeTo(7, 0);
  assert.equal(r.target, 0);
  r.routeTo(8, 0);
  assert.equal(r.target, 1);
  r.reset();
  assert.equal(r.nextHop(0), -1);
  r.routeTo(4, 0);
  assert.equal(r.target, 0);
});

test('forest counts neighbours across grid boundaries, excluding trees exactly 14m away', () => {
  const { WORLD_SERVICES } = load();
  const terrain = WORLD_SERVICES.create({ trees: [[-1, 0], { x: 1, z: -1 }, [14, 0], [NaN, 0]] });
  assert.equal(terrain.isInThickForest(0, 0), false);
  assert.equal(terrain.isInThickForest(1, 0), true);
  assert.equal(WORLD_SERVICES.create().isInThickForest(1, 0), false);
});

test('world bounds, height fallback and sight use the supplied map and colliders', () => {
  const { WORLD_SERVICES } = load();
  const box = { x: 4, z: 0, hw: 1, hd: 1, c: 1, s: 0 };
  const w = WORLD_SERVICES.create({ ox: -20, oz: -10, W: 40, H: 30 }, x => x || NaN, [box]);
  assert.equal(w.clampX(-100), -17);
  assert.equal(w.clampZ(100), 16);
  assert.equal(w.safeH(0, 0), 0);
  assert.equal(w.safeH(2, Infinity), 0);
  assert.equal(w.safeH(2, 0), 2);
  assert.equal(w.hasClearLOS(0, 0, 10, 0), false);
  assert.equal(w.hasClearLOS(0, 0.8, 10, 0.8), true);
  assert.equal(w.pushOutBuildings(4.5, 0, 0.5)[0], 5.5);
});

test('remote smash respects sparse prop IDs, removes collision without rewards and resets', () => {
  const { POLICE } = load();
  const props = [null, { t: 'crate', x: 0, z: 1 }, { t: 'car', x: 10, z: 1 }];
  const callbacks = { onDropLoot: assert.fail, onPropSmash: assert.fail, onChaos: assert.fail };
  POLICE.init({ props }, null, land, [], null, {}, null, callbacks);
  const before = POLICE.collide(0.5, 1)[0];
  assert.ok(before > 0.5);
  POLICE.applyRemoteSmash(1, 0, 0, 0, 0);
  POLICE.applyRemoteSmash(2, 0, 0, 0, 0);
  assert.equal(POLICE.propsState()[0].state, 'flying');
  assert.equal(POLICE.propsState()[1].state, 'intact');
  assert.equal(POLICE.collide(0.5, 1)[0], 0.5);
  assert.equal(POLICE.getStats().smashed, 0);
  POLICE.reset();
  assert.equal(POLICE.collide(0.5, 1)[0], before);
});

test('a passing elk startles a villager without police, but a gallop smash triggers pursuit', () => {
  const { POLICE } = load();
  const world = { npcs: [{ x: 1, z: 0 }], roads: [{ p: [[0, 0], [126, 0]] }] };
  const elk = { x: 0, z: 0, h: 0, sp: 11, y: 1, gy: 1 };
  POLICE.init(world, null, land);
  for (let i = 0; i < 50; i++) POLICE.update(0.1, elk);
  assert.equal(POLICE.getStats().villagersSpooked, 1);
  assert.equal(POLICE.getStats().chaos, 0);
  assert.equal(POLICE.getMinimapEntities().cars.length, 0);
  POLICE.init({ ...world, props: [{ t: 'crate', x: 0, z: 1 }] }, null, land, [], null, {});
  POLICE.update(0.1, elk);
  assert.equal(POLICE.getStats().smashed, 1);
  assert.equal(POLICE.getStats().stars, 1);
  const [car] = POLICE.getMinimapEntities().cars;
  assert.ok(car.x > 80 && Math.sin(car.h) < 0);
  for (let i = 0; i < 40; i++) POLICE.update(0.1, elk);
  assert.equal(POLICE.getStats().chaos, 150 + 120); // crate plus the villager's call
});

test('rule 7: a little heat cools down to nothing by itself, and no police come', () => {
  const { POLICE } = load();
  POLICE.init({ roads: [{ p: [[0, 0], [126, 0]] }] }, null, land);
  const elk = { x: 0, z: 0, h: 0, sp: 0, y: 1, gy: 1 };
  POLICE.addHeat(9, 'a bump');
  let { heat, stars } = POLICE.update(0.1, elk);
  assert.ok(heat > 0);
  assert.equal(stars, 0, 'too little for a star');
  for (let s = 0; s < 30 && heat > 0; s++) {
    let now;
    for (let i = 0; i < 10; i++) now = POLICE.update(0.1, elk).heat;
    assert.ok(now < heat, `the heat falls every second (${heat} to ${now})`);
    heat = now;
  }
  assert.equal(heat, 0, 'forgotten within half a minute');
  assert.equal(POLICE.getStats().stars, 0);
  assert.equal(POLICE.getMinimapEntities().cars.length, 0);
});
