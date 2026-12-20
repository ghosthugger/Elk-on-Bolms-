import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../src/frame-time.js', import.meta.url), 'utf8');
const createFrameTime = runInNewContext(`${source}\ncreateFrameTime`);

test('100 ms frames converge to 10 FPS while movement is capped at 50 ms', () => {
  const clock = createFrameTime();
  for (let i = 0; i < 200; i++) assert.equal(clock.advance(0.1), 0.05);
  assert.ok(Math.abs(clock.fps - 10) < 0.01);
});

test('a long stall lowers measured FPS without making physics catch up', () => {
  const clock = createFrameTime();
  assert.equal(clock.advance(1), 0.016);
  assert.ok(clock.fps < 20);
  const fps = clock.fps;
  assert.equal(clock.advance(0), 0.016);
  assert.equal(clock.fps, fps);
  for (let i = 0; i < 200; i++) clock.advance(1 / 60);
  assert.ok(clock.fps > 59);
});
