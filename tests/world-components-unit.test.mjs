import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function load(file, factory, globals = {}) {
  const source = readFileSync(new URL(`../src/${file}.js`, import.meta.url), 'utf8');
  return runInNewContext(`${source}\n${factory}`, globals);
}
const createCamera = load('camera', 'createCamera');
const createWagonPassenger = load('wagon', 'createWagonPassenger');
const createElkRenderer = load('elk-renderer', 'createElkRenderer', {
  performance: { now: () => 100 }, Image: class {},
});
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('road contact follows the mesh across dips, shoulders and square ends', () => {
  const { createRoadHeight } = load('models', 'MODELS', { ENG: { MAT: { ASPHALT: 1, GRAVEL: 2 } } });
  const road = createRoadHeight([
    { n: 'main', w: 4, p: [[0, 0], [4, 0]] },
    { n: 'track', w: 4, p: [[0, 50], [4, 50]] },
  ], x => Math.abs(x - 1) * 0.2);
  // The mesh bridges the dip between x=0 and x=2; paint isn't a bump.
  close(road(1, 0), 0.28);
  close(road(1, 2.21), 0.265);
  assert.equal(road(-0.1, 0), null);
  close(road(1, 50), 0.31);
  close(road(1, 52), 0.26);
  assert.equal(road(1, 52.01), null);
});

test('Tannåker: tables, parasols, lamp posts and flagpoles reach the ground where it falls away', () => {
  let geo;
  const any = new Proxy(() => any, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : any });
  const canvas = { getContext: () => any };
  const document = { createElement: () => canvas };
  const { M4, Geo } = load('engine', '({ M4, Geo })', { document });
  const ENG = { mesh: g => { if (!geo || g.d.length > geo.d.length) geo = g; return g; }, modelTex: () => null };
  const { build } = load('tannaker', 'TANNAKER', { M4, Geo, document, ENG });
  const ground = (x, z) => 5 - Math.hypot(x, z) * 0.02;   // falls away in all directions
  build(ENG, ground, { p: [0, 0], r: 0 });
  const things = { 'table 1': [27, 3], 'table 2': [30.2, 4.6], 'table 3': [33.4, 3], 'lamp post 1': [25, 1.5], 'lamp post 2': [35, 1.5],
    'flagpole 1': [-24, 9.5], 'flagpole 2': [-26, 9.5], 'flagpole 3': [-28, 9.5], 'price sign': [-21, 9.6] };
  for (const [name, [x, z]] of Object.entries(things)) {
    let low = Infinity;
    for (let i = 0; i < geo.d.length; i += 11) if (Math.hypot(geo.d[i] - x, geo.d[i + 2] - z) < 0.2) low = Math.min(low, geo.d[i + 1]);
    assert.ok(low < ground(x, z) + 0.01, `the ${name} floats ${(low - ground(x, z)).toFixed(2)} m above the ground`);
  }
});

function camera(trees = new Map()) {
  const elk = { x: 0, y: 0, z: 0, h: -Math.PI, sp: 3 };
  const view = createCamera({ elk, trees, hAt: () => 0, SOLID: { hit: () => -1 } });
  view.set({ pitch: 0, dist: 14 });
  return view;
}

test('camera pulls in at a trunk and eases back even under a fixed view', () => {
  const trees = new Map([['0,1', [[0, 6]]]]);
  const view = camera(trees);
  close(view.compute(0.1).eye[2], 5.2);
  trees.clear();
  const fixed = { tgt: [1, 2, 3], eye: [4, 5, 6] };
  const result = view.compute(0.1, fixed);
  assert.deepEqual(result.eye, fixed.eye);
  assert.notEqual(result.eye, fixed.eye);
  close(view.compute(0).eye[2], 5.2 + (14 - 5.2) * 0.45);
});

test('a wall right behind the elk neither brings the camera right up to it nor lifts it above the roof', () => {
  const elk = { x: 0, y: 0, z: 0, h: -Math.PI, sp: 0 };
  const wall = 1.8;   // metres behind the elk
  const view = createCamera({ elk, trees: new Map(), hAt: () => 0, buildings: ['house'], landmarks: [],
    SOLID: { hit: (list, x, z, pad) => list.length && z > wall - pad ? 0 : -1 } });
  view.set({ yaw: 0, pitch: 0.28, dist: 10.5 });
  let r;
  for (let i = 0; i < 120; i++) r = view.compute(1 / 60);
  const [x, y, z] = r.eye.map((v, i) => v - r.tgt[i]);
  assert.ok(Math.hypot(x, y, z) > 4.4, 'far enough away to see the elk');
  assert.ok(Math.abs(Math.asin(y / Math.hypot(x, y, z)) - 0.28) < 0.01, 'at the angle the player chose');
  assert.equal(view.hides(r.eye), true, 'and the game knows that it has to cut the house away');
  elk.z = -6;
  for (let i = 0; i < 240; i++) r = view.compute(1 / 60);
  assert.ok(r.eye[2] < wall - 0.2, 'with more room the camera stops at the wall');
  assert.equal(view.hides(r.eye), false);
});

test('a steep roof between the camera and the elk is cut away, however high the camera is tilted', () => {
  const { SOLID } = load('engine', '({ SOLID })', { document: { createElement: () => ({ getContext: () => null }) } });
  // like the start house: walls 3 m high, a 4 m roof with its ridge along x, collider 0.75 m outside the walls
  const house = { x: 0, z: 0, c: 1, s: 0, w: 14, d: 9, hw: 7.75, hd: 5.25, h: 3, eave: 3.3, rh: 4 };
  const roofAt = z => house.eave + house.rh * (1 - Math.abs(z) / (house.d / 2));
  for (const away of [1.3, 3.5]) for (const pitch of [0.28, 0.45, 0.6, 0.8, 1]) for (const [ex, ez, yaw] of [[7 + away, 0, -Math.PI / 2], [2, 4.5 + away, Math.PI]]) {
    const view = createCamera({ elk: { x: ex, y: 0, z: ez, h: 0, sp: 0 }, trees: new Map(), hAt: () => 0, buildings: [house], landmarks: [], SOLID });
    view.set({ yaw, pitch, dist: 10.5 });
    let r;
    for (let i = 0; i < 200; i++) r = view.compute(1 / 60);
    let covered = false;
    for (let i = 1; i < 60; i++) {
      for (const up of [2.35, 1.2]) {   // the head and the back
        const [x, y, z] = [r.tgt[0], up, r.tgt[2]].map((v, k) => v + (r.eye[k] - v) * i / 60);
        if (Math.abs(x) < 7 && Math.abs(z) < 4.5 && y < roofAt(z)) covered = true;
      }
    }
    assert.equal(view.hides(r.eye) || !covered, true, `${away} m from the ${yaw < 0 ? 'gable' : 'long side'}, pitch ${pitch}: the house hides the elk`);
  }
});

test('touch follow waits after a drag then takes the short turn across zero', () => {
  const view = camera();
  view.rotate(2 * Math.PI);
  view.look(20, 0, 1, true, 100);
  view.follow(1, 1900);
  close(view.yaw, 2 * Math.PI - 0.15);
  view.follow(1, 1901);
  close(view.yaw, 2 * Math.PI);
});

function passenger() {
  const elk = { x: 11, y: 2, z: 20, h: 0 };
  const tractor = { name: 'A', hold: 1, wx: 10, wz: 20 };
  const farm = {
    tractors: [tractor], deckAt: () => ({ tractor, y: 2.2 }),
    tryBoard: () => null, keepOnBed: () => elk.y < 2.5 ? { tractor, y: 2.2 } : null, hopOff: () => false, nearest: () => [tractor, 3],
  };
  const turns = [], messages = [];
  const wagon = createWagonPassenger({ farm, elk, rotateCamera: d => turns.push(d), say: m => messages.push(m) });
  const moves = [{ t: tractor, ox: 10, oz: 20, dx: 3, dz: 2, dh: -1.5 * Math.PI }];
  return { elk, farm, tractor, wagon, turns, messages, moves };
}

test('a farmer drives past Urban\'s tractor when it is left standing, and waits only for oncoming traffic', () => {
  const start = (x, oncoming) => {
    const T = load('traffic', 'TRAFFIC', { window: {} });
    let z = 0, lane = 1.45, near = 99;
    for (let i = 0; i < 20 * 30; i++) {
      T.tick(1 / 30);
      T.report('urban', x, 60, 0.2, 0, 'urban');
      if (oncoming) T.report('car', 0, 62, Math.PI, 0, 'car');
      const a = T.advise('trSven', 0, z, 0, 'tractor', true);
      T.report('trSven', 0, z, 0, 15 * a.slow, 'tractor');
      lane = T.ease(lane, a.off, 1 / 30, 1.2); z += 15 * a.slow / 30;
      if (Math.abs(z - 60) < 3) near = Math.min(near, Math.abs(-lane - x));   // right of the road is -x here
    }
    return { z, near };
  };
  const beside = start(-5.5), inLane = start(-1.45), busy = start(-1.45, true);
  assert.ok(beside.z > 200, `beside the road: he got to ${beside.z.toFixed(0)} m`);
  assert.ok(inLane.z > 200, `in his lane: he got to ${inLane.z.toFixed(0)} m`);
  assert.ok(inLane.near > 2.4, `he passes ${inLane.near.toFixed(1)} m from it`);
  assert.ok(busy.z < 55, 'he waits while somebody is coming');
});

test('wagon rotates the offset about the old origin and turns camera and rider together', () => {
  const { elk, tractor, wagon, turns, messages, moves } = passenger();
  wagon.update(moves, true);
  close(elk.x, 13); close(elk.z, 21); close(elk.y, 2.2);
  close(elk.h, Math.PI / 2); close(turns[0], elk.h);
  assert.ok(wagon.riding);
  assert.equal(tractor.hold, 0);
  wagon.update(moves, true);
  assert.equal(messages.length, 1);
  wagon.update(moves, false);
  assert.equal(wagon.riding, false);
});

test('assisted boarding rechecks the deck; dismount sets cooldown and prompts once', () => {
  const { elk, farm, tractor, wagon, messages, moves } = passenger();
  elk.y = 0;
  farm.tryBoard = () => { elk.y = 2.2; return tractor; };
  wagon.update(moves, true);
  assert.ok(wagon.riding);
  elk.y = 3;
  farm.tryBoard = () => null;
  wagon.update(moves, true);
  assert.equal(wagon.riding, false);
  assert.equal(tractor.boardCd, 2.5);
  tractor.boardCd = 2;
  wagon.update(moves, true);
  assert.equal(tractor.boardCd, 2);
  assert.equal(messages.length, 2);
  elk.x += 50;
  wagon.update(moves, true);
  assert.ok(!tractor.promptShown && !tractor.greeted);
});

function renderer() {
  const player = { x: 1, y: 2, z: 3, h: 0, sp: 8, ph: Math.PI / 2, idle: 0, ramT: 0.18 };
  const peers = new Map(), draws = [], skins = [];
  const tuple = (...args) => args;
  const noop = () => {};
  const draw = createElkRenderer({
    player, others: () => peers, isDriving: () => false, sparkle: noop, debug: {},
    ENG: { draw: (mesh, matrix) => draws.push(matrix), bindModelTex: noop },
    M4: { T: tuple, RX: tuple, RY: tuple, S: tuple, ch: tuple },
    model: { clips: {} }, SKIN: {
      rig: () => ({ ji: {} }), instance: () => ({}), pose: noop, clip: noop,
      rest: noop, play: noop, rot: noop, whiteTex: noop, skin: instance => skins.push(instance),
    },
  });
  return { draw, player, peers, draws, skins };
}

test('local and visible remote elk share gallop and ram transforms but not mesh instances', () => {
  const { draw, player, peers, draws, skins } = renderer();
  peers.set('near', { st: { ...player }, skinT: 0 });
  peers.set('away', { st: { ...player, away: true }, skinT: 0 });
  peers.set('far', { st: { ...player, x: 401 }, skinT: 0 });
  draw.drawElk();
  draw.drawOtherElks([0, 0, 0]);
  assert.equal(draws.length, 2);
  assert.deepEqual(draws[0], draws[1]);
  close(draws[0][0][1], 2.13);
  close(draws[0][2][0], 0.17);
  assert.notEqual(skins[0], skins[1]);
});

test('shadow and color passes reuse a pose, switching to the helm invalidates it', () => {
  const { draw, player, draws, skins } = renderer();
  draw.drawElkPosed('board', player, true);
  draw.drawElkPosed('board', player, false);
  assert.equal(skins.length, 1);
  draw.drawElkSeated('helm', 1);
  draw.drawElkSeated('helm', 1);
  assert.equal(skins.length, 2);
  assert.deepEqual(draws[2], ['helm', [-0.62], [0, -1.45, 0.82], [1.55, 1.55, 1.55]]);
  draw.drawElk();
  assert.equal(skins.length, 3);
});

test('the wheels of tractors and hay wagons have both their sides', () => {
  const source = ['engine', 'farm'].map(f => readFileSync(new URL(`../src/${f}.js`, import.meta.url), 'utf8')).join('\n');
  const meshes = [];
  const FARM = runInNewContext(`${source}\nFARM`, {});
  FARM.create({ MAT: { WOOD: 1 }, mesh: g => { meshes.push(g.d); return {}; } }, {}, () => 0);
  assert.equal(meshes.length, 2);
  for (const d of meshes) {
    // In a closed shape the sides facing left and right are equally large
    let sum = 0;
    for (let i = 0; i < d.length; i += 33) {
      const [ay, az, by, bz, cy, cz] = [d[i + 1], d[i + 2], d[i + 12], d[i + 13], d[i + 23], d[i + 24]];
      sum += ((by - ay) * (cz - az) - (bz - az) * (cy - ay)) / 2;
    }
    assert.ok(Math.abs(sum) < 1e-6, `${Math.abs(sum).toFixed(1)} m² missing`);
  }
});
