import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const load = file => readFileSync(new URL(`../src/${file}.js`, import.meta.url), 'utf8');
const { createGameSession, createActivities } = runInNewContext(
  `${load('session')}\n${load('activities')}\n({ createGameSession, createActivities })`
);

test('late pointer-lock notifications cannot start or revive a run', () => {
  const session = createGameSession();
  session.resume();
  assert.equal(session.started, false);
  session.start();
  session.togglePause();
  assert.ok(session.paused && session.live && !session.playing);
  session.finish();
  session.resume();
  assert.ok(session.ended && !session.paused && !session.live);
  session.start();
  assert.ok(session.playing);
});

test('bird room owns the frame until the terrace returns control to the world', () => {
  const calls = [];
  const birds = { active: true, onTerrace: false, frame: dt => calls.push(['birds', dt]) };
  const room = { active: true, frame: (...args) => calls.push(['room', ...args]) };
  const activities = createActivities({ birds, room });
  const frame = () => activities.frame(0.02, { clientWidth: 800, clientHeight: 400 }, 1.5, 42);
  assert.equal(frame(), true);
  birds.onTerrace = true;
  room.active = false;
  assert.equal(frame(), false);
  assert.deepEqual(calls, [['room', 0.02, 1200, 600, 42], ['birds', 0.02]]);
});

test('a race blocks mouse look during the fade but takes over rendering only once active', () => {
  const race = { starting: true, active: false, frame() {} };
  const activities = createActivities({ race });
  assert.equal(activities.blocksMouseLook(), true);
  assert.equal(activities.current(), undefined);
  race.starting = false;
  race.active = true;
  assert.equal(activities.current().id, 'race');
  assert.equal(activities.frame(0.02, { clientWidth: 800, clientHeight: 400 }, 1, 0), true);
});

function clock() {
  const pending = new Set();
  return {
    pending,
    setTimeout(fn) { pending.add(fn); return fn; },
    clearTimeout(fn) { pending.delete(fn); },
    fire() {
      const [fn] = pending;
      assert.ok(pending.delete(fn), 'expected a scheduled transition');
      fn();
    },
  };
}

function run(options) {
  const time = clock();
  const create = runInNewContext(`${load('activities')}\ncreateActivities`, time);
  const session = createGameSession({
    onPause: () => activities.cancelEntry(), onReset: () => activities.reset(),
  });
  const choices = {
    get asking() { return !!this.prompt; },
    cancel() { this.prompt = null; },
  };
  const elk = { x: 0, y: 1, z: 0, h: 0 };
  const activities = create({
    session, choices, elk, keys: {}, chatOpen: () => false, clearKeys() {}, say() {},
    askStart: prompt => { choices.prompt = prompt; },
    houseDoor: { x: 0, z: 0 }, atHouseDoor: x => x === 0, coronet: { x: 0, z: 0 },
    ...options,
  });
  session.start();
  return { session, choices, activities, elk, time, step: () => activities.update(0.02) };
}

test('pause cancels a knock even after resume; walking away rearms the door', () => {
  const starts = [];
  const skipbo = { start: back => starts.push([...back]), reset() {} };
  const { session, step, time, elk } = run({ skipbo });
  step(); step();
  assert.equal(time.pending.size, 1);
  const [late] = time.pending;
  session.pause(); session.resume(); step();
  assert.equal(time.pending.size, 0);
  elk.x = 10; step(); elk.x = 0; step();
  late();
  assert.deepEqual(starts, []);
  time.fire();
  assert.deepEqual(starts, [[0, -2.5]]);
});

test('one pending entry wins; a new run rearms the door without inheriting its timer', () => {
  const skipbo = { start() { this.active = true; }, reset() { this.active = false; } };
  const { session, choices, activities, step, time } = run({ skipbo, race: { reset() {} } });
  step();
  assert.equal(choices.asking, false);
  const [late] = time.pending;
  session.finish(); session.start(); step();
  late();
  assert.equal(activities.current(), undefined);
  time.fire();
  assert.equal(activities.current().id, 'skipbo');
  session.finish();
  assert.equal(activities.current(), undefined);
});

test('finishing dismisses an unanswered card; pause cancels a fade without reviving it', () => {
  const race = {
    reset() { this.starting = false; },
    start() { this.starting = true; },
    exit() { this.starting = false; },
  };
  const { session, choices, activities, step } = run({ race });
  step();
  assert.ok(choices.asking);
  session.finish(); step();
  assert.equal(choices.asking, false);
  session.start(); step();
  const prompt = choices.prompt;
  choices.cancel(); prompt.onYes();
  assert.ok(activities.blocksMouseLook());
  session.pause(); session.resume(); step();
  assert.equal(activities.blocksMouseLook(), false);
  assert.equal(choices.asking, false);
});

test('an open invitation blocks boarding; pause dismisses it and Escape cancels the drive fade', () => {
  const car = { x: 0, z: 0 };
  const mtb = {
    reset() { this.inviteOpen = this.starting = false; },
    invite() { this.inviteOpen = true; },
    cancelInvite() { this.inviteOpen = false; },
    exit() { this.starting = false; },
  };
  const family = { oskarWaiting: () => car, oskarGone() { this.gone = true; } };
  const { activities, elk, session, step } = run({ mtb, family, boardBike(ride) {
    assert.equal(ride, car);
    mtb.starting = true;
  } });
  activities.invite();
  elk.wasAirborne = true; step();
  assert.equal(mtb.starting, false);
  session.pause();
  assert.equal(mtb.inviteOpen, false);
  session.resume(); step();
  assert.ok(family.gone && mtb.starting);
  assert.ok(activities.key({ code: 'Escape' }));
  assert.equal(activities.blocksMouseLook(), false);
});

test('in-world picking keeps movement and simulation but consumes Escape or pointer loss', () => {
  const mushrooms = {
    reset() { this.active = false; }, quit() { this.active = false; },
    update(dt, elk, canEnter) { this.canEnter = canEnter; },
  };
  const { activities, choices, step } = run({ mushrooms, race: { reset() {} } });
  mushrooms.active = true; step();
  assert.equal(choices.asking, false);
  assert.equal(mushrooms.canEnter, false);
  assert.equal(activities.key({ code: 'KeyW' }), false);
  assert.equal(activities.key({ code: 'Escape' }), true);
  assert.equal(mushrooms.active, false);
  mushrooms.active = true;
  assert.ok(activities.pointerLost());
  assert.equal(activities.pointerLost(), false);
});

test('a delayed Skip-Bo discard cannot advance a new hand after exit or reset', () => {
  const time = clock();
  const length = { dataset: { n: '10' } };
  const elements = {};
  const root = { style: {}, addEventListener(type, fn) { this[type] = fn; } };
  const document = {
    createElement: () => root, body: { appendChild() {} },
    getElementById: id => elements[id] ??= { style: {}, querySelectorAll: () => [length] },
  };
  const skipbo = runInNewContext(`${load('activities')}\n${load('cards')}\n${load('skipbo')}\nSKIPBO`,
    { ...time, document, CHOICES: { mark() {} } });
  let exits = 0;
  const game = skipbo.create({ onExit: () => exits++ });
  const click = dataset => root.click({ target: { closest: () => ({ dataset }) } });
  game.start(); length.onclick();
  click({ h: '0' }); click({ d: '0' });
  const afterDiscard = elements['sb-me'].innerHTML;
  assert.equal(elements['sb-me'].className, 'me');
  assert.equal(time.pending.size, 1);
  click({ h: '0' });
  assert.equal(elements['sb-me'].innerHTML, afterDiscard, 'the player cannot select another card after discarding');
  click({ d: '1' });
  assert.equal(elements['sb-me'].innerHTML, afterDiscard, 'a second discard cannot change the hand');
  assert.equal(time.pending.size, 1, 'a discard schedules exactly one turn transition');
  const [late] = time.pending;
  game.exit();
  assert.equal(time.pending.size, 0);
  game.start(); length.onclick(); late();
  assert.equal(elements['sb-me'].className, 'me turn');
  click({ h: '0' }); click({ d: '0' }); time.fire();
  assert.equal(time.pending.size, 1, 'the next player has an AI turn scheduled');
  game.reset();
  assert.equal(time.pending.size, 0);
  assert.equal(exits, 1, 'silent reset must not teleport the elk');
});
