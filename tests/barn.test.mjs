import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

after(shutdown);

test('Urban’s tractor is visible through the open gable and drives out without crossing a wall', async () => {
  const g = await openGame();
  try {
    await g.start();
    const { x, z, ux, uz, h } = await g.page.evaluate(() => {
      document.getElementById('xmasOff').click();
      return __barn.door;
    });
    const urban = await g.page.evaluate(() => [__barn.urban.x, __barn.urban.z]);
    await g.call('teleport', ...urban);
    await g.step(5);
    assert.ok((await g.call('barn')).keys);
    await g.call('teleport', x + ux * 6, z + uz * 6, h + Math.PI);
    await g.seconds(2);
    assert.ok((await g.call('barn')).open);
    await g.shot('barn-open');
    // Compare the actual doorway pixels against the same view with the tractor out of sight.
    const visible = await g.page.evaluate(() => {
      const gl = document.getElementById('c').getContext('webgl2');
      const w = Math.floor(gl.drawingBufferWidth / 8), h = Math.floor(gl.drawingBufferHeight / 8);
      function doorway() {
        __test.step(1, 0, true);
        const rgba = new Uint8Array(w * h * 4);
        gl.readPixels(Math.floor(3.5 * w), Math.floor(3.5 * h), w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
        return rgba;
      }
      const tr = __barn.tractor, draw = __barn.draw;
      const full = doorway();
      // Keep the shadow pass and simulation unchanged: a shadow alone must not pass.
      __barn.draw = (eye, shadow) => {
        if (shadow) return draw(eye, shadow);
        const parked = tr.x;
        tr.x = eye[0] + 1000;
        try { draw(eye, shadow); } finally { tr.x = parked; }
      };
      const empty = doorway();
      __barn.draw = draw;
      let changed = 0;
      for (let i = 0; i < full.length; i += 4) {
        if (Math.abs(full[i] - empty[i]) + Math.abs(full[i + 1] - empty[i + 1]) +
            Math.abs(full[i + 2] - empty[i + 2]) > 60) changed++;
      }
      return changed / (w * h);
    });
    assert.ok(visible > 0.02, `tractor visible in ${(visible * 100).toFixed(2)}% of the doorway crop`);
    await g.page.keyboard.down('KeyW');
    await g.until(s => (s.elk.x - x) * ux + (s.elk.z - z) * uz < 0, 'the elk to cross the threshold');
    assert.equal((await g.call('barn')).aboard, false, 'entered on foot before boarding');
    await g.shot('barn-enter');
    await g.step(12);
    await g.page.keyboard.up('KeyW');
    assert.ok((await g.call('barn')).aboard);
    const view = await g.page.evaluate(() => __barn.doorView());
    assert.ok(view.eye[1] < (await g.page.evaluate(([x, z]) => __hAt(x, z), [x, z])) + 3.8);
    await g.shot('barn-aboard');
    // Draws one frame and tells whether the tractor or the barn's doors were drawn with a hole cut for the camera
    const cutAway = () => g.page.evaluate(() => {
      const { setSeeThrough, draw } = ENG, tr = __barn.tractor, out = { tractor: false, anything: false };
      let cut = false;
      ENG.setSeeThrough = eye => { cut = !!eye; out.anything ||= cut; setSeeThrough(eye); };
      ENG.draw = (ms, M, ...rest) => { if (cut && M && Math.hypot(M[12] - tr.x, M[14] - tr.z) < 1.5) out.tractor = true; draw(ms, M, ...rest); };
      try { __test.step(1, 1 / 60, true); } finally { Object.assign(ENG, { setSeeThrough, draw }); }
      return out;
    });
    assert.equal((await cutAway()).anything, false, 'the barn is whole while the elk drives out through the door');
    await g.hold(['KeyW'], 1.5);
    const tr = await g.call('barn');
    assert.ok((tr.x - x) * ux + (tr.z - z) * uz > 3.5);
    assert.equal(await g.page.evaluate(() => __barn.doorView()), null);
    assert.equal((await cutAway()).tractor, false, 'the tractor is whole with the camera inside the barn behind it');
    await g.shot('barn-outside');

    // At 20 fps the nose would jump from 0.9 m inside to 0.9 m outside in one frame.
    const impact = await g.page.evaluate(({ x, z, ux, uz, h }) => {
      Object.assign(__barn.tractor, { x: x - ux * 2.8 - uz * 3, z: z - uz * 2.8 + ux * 3, h, v: 36 });
      __barn.drive(0.05, 1, 0, true);
      return __barn.getSyncState();
    }, { x, z, ux, uz, h });
    assert.ok(impact.v < 0 && (impact.x - x) * ux + (impact.z - z) * uz < -1.9);

    // A wall halfway in keeps both the tractor and the elk out of the casino's half (the barn is 21.8 m long).
    const deepest = await g.page.evaluate(({ x, z, ux, uz, h }) => {
      const into = o => -((o.x - x) * ux + (o.z - z) * uz);
      const out = {};
      for (const [name, heading, fwd] of [['forwards', h + Math.PI, 1], ['reversing', h, -1]]) {
        Object.assign(__barn.tractor, { x: x - ux * 4, z: z - uz * 4, h: heading, v: 0 });
        out[name] = 0;
        for (let i = 0; i < 300; i++) { __barn.drive(1 / 20, fwd, 0, true, true); out[name] = Math.max(out[name], into(__barn.tractor)); }
      }
      const elk = { x: x - ux * 4, z: z - uz * 4 };
      for (let i = 0; i < 200; i++) { const p = __barn.walkInside(elk, elk.x - ux * 0.3, elk.z - uz * 0.3); [elk.x, elk.z] = p; }
      out.elk = into(elk);
      return out;
    }, { x, z, ux, uz, h });
    for (const [who, depth] of Object.entries(deepest)) assert.ok(depth > 6 && depth < 10.6, `${who}: ${depth.toFixed(2)} m in`);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('Urban drives a tractor left outside for an hour back to the barn', async () => {
  const g = await openGame();
  try {
    await g.start();
    const door = await g.page.evaluate(() => __barn.door);
    const urban = await g.page.evaluate(() => [__barn.urban.x, __barn.urban.z]);
    await g.call('teleport', ...urban);
    await g.step(5);
    await g.call('teleport', door.x + door.ux * 6, door.z + door.uz * 6, door.h + Math.PI);
    await g.seconds(2);
    assert.ok((await g.call('barn')).open);
    // Park the tractor out on the field in front of the door, with the elk watching from close by.
    const parked = await g.page.evaluate(({ x, z, ux, uz, h }) => {
      Object.assign(__barn.tractor, { x: x + ux * 40, z: z + uz * 40, h, v: 0, aboard: false });
      return [__barn.tractor.x, __barn.tractor.z];
    }, door);
    await g.call('teleport', parked[0] + 8, parked[1] + 8);
    await g.step(1);
    assert.equal(await g.page.evaluate(() => __barn.home()), false);
    await g.page.evaluate(() => { __fetch.leftFor(__fetch.WAIT - 1); });
    await g.seconds(0.5);
    assert.notEqual(await g.page.evaluate(() => __barn.urban.state), 'tractor', 'not before the hour is up');
    await g.seconds(1);
    assert.equal(await g.page.evaluate(() => __barn.urban.state), 'tractor');
    assert.match(await g.page.textContent('#msg'), /Urban/);
    // The elk cannot take the tractor from him.
    const tr = await g.call('barn');
    await g.call('teleport', tr.x + Math.sin(tr.h) * 4, tr.z + Math.cos(tr.h) * 4);
    await g.step(1);
    assert.equal((await g.call('barn')).aboard, false);
    await g.shot('urban-fetches-tractor');
    for (let i = 0; i < 120 && !(await g.page.evaluate(() => __barn.home())); i++) await g.seconds(1);
    assert.ok(await g.page.evaluate(() => __barn.home()), 'Urban parked the tractor in the barn');
    const after = await g.page.evaluate(() => ({ state: __barn.urban.state, x: __barn.urban.x, z: __barn.urban.z }));
    assert.notEqual(after.state, 'tractor', 'Urban is back on foot');
    assert.ok(Math.hypot(after.x - urban[0], after.z - urban[1]) < 30, 'and back where he was');

    // Far from the elk the tractor is just back in the barn the next time you look.
    await g.page.evaluate(({ x, z, ux, uz }) => Object.assign(__barn.tractor, { x: x + ux * 40, z: z + uz * 40 }), door);
    await g.call('teleport', door.x + door.ux * 40 + door.uz * 300, door.z + door.uz * 40 - door.ux * 300);
    await g.page.evaluate(() => { __fetch.leftFor(__fetch.WAIT); });
    await g.step(2);
    assert.ok(await g.page.evaluate(() => __barn.home()));
    assert.match(await g.page.textContent('#msg'), /kört hem den till ladan/);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
