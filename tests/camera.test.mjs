// The elk stays in view: a tree between the camera and the elk is see-through right in front of the elk,
// and a house that the camera has to back into is cut away.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

after(shutdown);

test('the elk can be seen through the tree crowns behind it and with its back to a house', async () => {
  const g = await openGame();
  try {
    await g.page.evaluate(() => document.getElementById('xmasOff').click());
    await g.start();
    await g.seconds(1);
    // The spruce with the most room around it, its trunk 1.3 m beside the line from the camera to the elk
    const [tx, tz] = await g.page.evaluate(() => {
      const all = [...__str.TH.values()].flat();
      const room = t => Math.min(...all.map(o => o === t ? 99 : Math.hypot(o[0] - t[0], o[1] - t[1])));
      return all.filter(t => t[2] === 1).map(t => [room(t), t]).sort((a, b) => b[0] - a[0])[0][1];
    });
    await g.call('teleport', tx + 1.3, tz - 5, Math.PI);
    await g.page.evaluate(() => __cam({ yaw: 0, pitch: 0.28, dist: 10.5 }));
    await g.step(30);
    const { elk, green } = await g.page.evaluate(() => {
      const gl = document.getElementById('c').getContext('webgl2'), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
      const w = Math.floor(W * 0.12), h = Math.floor(H * 0.2);
      const count = (x0, y0) => {
        const a = new Uint8Array(w * h * 4);
        __test.step(1, 0, true);
        gl.readPixels(Math.floor(x0), Math.floor(y0), w, h, gl.RGBA, gl.UNSIGNED_BYTE, a);
        let brown = 0, green = 0;
        for (let i = 0; i < a.length; i += 4) { if (a[i] > a[i + 1] * 1.15) brown++; else if (a[i + 1] > a[i]) green++; }
        return { brown: brown / (w * h), green: green / (w * h) };
      };
      return { elk: count(W * 0.44, H * 0.36).brown, green: count(W * 0.2, H * 0.6).green };
    });
    await g.shot('elk-behind-tree');
    console.log(`# elk ${(elk * 100).toFixed(1)} %, crown ${(green * 100).toFixed(1)} %`);
    assert.ok(elk > 0.4, `the elk fills ${(elk * 100).toFixed(1)} % of the middle of the picture`);
    assert.ok(green > 0.5, 'the tree has not vanished beside the elk');

    // Outside the front door of the start house, with the house right behind: the lawn on both sides, not the roof
    await g.call('teleport', 5.6, 3.8, 0);
    await g.page.evaluate(() => {
      const b = __test.buildings(5.6, 3.8, 12).sort((p, q) => Math.hypot(p.x - 5.6, p.z - 3.8) - Math.hypot(q.x - 5.6, q.z - 3.8))[0];
      __cam({ yaw: Math.atan2(b.x - 5.6, b.z - 3.8), pitch: 0.28, dist: 10.5 });
    });
    await g.step(60);
    const lawn = await g.page.evaluate(() => {
      const gl = document.getElementById('c').getContext('webgl2'), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
      const w = Math.floor(W * 0.12), h = Math.floor(H * 0.2), a = new Uint8Array(w * h * 4);
      __test.step(1, 0, true);
      return [0.1, 0.8].map(x => {
        gl.readPixels(Math.floor(W * x), Math.floor(H * 0.2), w, h, gl.RGBA, gl.UNSIGNED_BYTE, a);
        let green = 0;
        for (let i = 0; i < a.length; i += 4) if (a[i + 1] > a[i]) green++;
        return green / (w * h);
      });
    });
    await g.shot('elk-before-house');
    console.log(`# lawn ${lawn.map(v => (v * 100).toFixed(0)).join(' and ')} %`);
    assert.ok(Math.min(...lawn) > 0.5, 'the house behind the elk is cut away');
  } finally { await g.close(); }
});
