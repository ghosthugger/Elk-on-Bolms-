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
