import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

// Use wall time, not the controlled simulation clock. Compare only like-for-like
// browsers and machines: SwiftShader is not a proxy for a phone's GPU.
try {
  const game = await openGame({ seed: 42 });
  await game.start();
  await game.seconds(1);
  for (const scene of ['yard', 'trotting']) {
    if (scene === 'trotting') await game.page.keyboard.down('KeyW');
    const timings = await game.page.evaluate(async () => {
      const intervals = [];
      let previous;
      for (let i = 0; i < 35; i++) {
        const now = await new Promise(resolve => requestAnimationFrame(resolve));
        if (i >= 5) intervals.push(now - previous);
        previous = now;
        window.__test.step(1, 1 / 60, true);
      }
      return intervals;
    });
    if (scene === 'trotting') await game.page.keyboard.up('KeyW');
    assert.deepEqual(game.errors, []);
    timings.sort((a, b) => a - b);
    const percentile = p => timings[Math.ceil(p * timings.length) - 1].toFixed(1);
    console.log(`${scene}: ${timings.length} frame intervals, p50 ${percentile(0.5)} ms, p95 ${percentile(0.95)} ms`);
  }
} finally {
  await shutdown();
}
