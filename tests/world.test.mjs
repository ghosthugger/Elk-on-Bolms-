// The safety net for refactoring the game's core: walls stop the elk, water makes it swim, galloping tires it,
// the police can catch a naughty elk, wolves can end a run, and restarting gives a clean run.
// These check behaviour that lives in game.js, police.js and wolves.js, so moving that code around can't
// quietly break it (constitution rule 13).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

let g;
before(async () => { g = await openGame(); });
after(async () => { if (g) await g.close(); await shutdown(); });

let first = true;
async function freshRun() {
  if (first) { first = false; await g.start(); } else await g.call('restart');
  await g.seconds(0.5);
  const s = await g.state();
  assert.equal(s.ended, false);
  assert.equal(s.police.heat, 0);
  return s;
}
const heading = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
// A point in a building's own frame: u along its long wall, v across it
const atB = (b, u, v) => ({ x: b.x + u * b.c - v * b.s, z: b.z + u * b.s + v * b.c });
const inside = (b, p, pad = 0) => {
  const dx = p.x - b.x, dz = p.z - b.z;
  return Math.abs(dx * b.c + dz * b.s) < b.hw - pad && Math.abs(-dx * b.s + dz * b.c) < b.hd - pad;
};

test('footing: the elk stands on the paved bend at Bollstad, not the ground underneath', async () => {
  await freshRun();
  await g.call('teleport', 6.5, 15.5, -1.16);
  await g.step(20);
  const { y, road, ground } = await g.page.evaluate(() => {
    const { x, y, z } = window.__elk;
    document.getElementById('xmasOff').click();
    window.__cam({ yaw: 0.65, pitch: 0.11, dist: 6.8 });
    return { y, road: window.__str.roadTopAt(x, z), ground: window.__hAt(x, z) };
  });
  assert.ok(road > ground + 0.07);
  assert.ok(Math.abs(y - road) < 0.001);
  await g.shot('road');
  assert.deepEqual(g.errors, []);
});

test('hoof clearance: walking and trotting stay above a flat road without losing gallop lift', async () => {
  const minima = await g.page.evaluate(() => {
    const player = { x: 0, y: 0, z: 0, h: 0, idle: 0, ramT: 0 };
    let mesh, matrix;
    const renderer = createElkRenderer({
      player, model: SKDATA.elk, M4, debug: { __elkDbg: player }, footing: () => 0,
      SKIN: { ...SKIN, skin(inst, pose) { SKIN.skin(inst, pose); mesh = inst.sp; } },
      ENG: { modelTex() {}, bindModelTex() {}, draw(_, m) { matrix = m; } },
    });
    return [2, 5, 10].map(sp => Array.from({ length: 16 }, (_, i) => {
      player.sp = sp; player.ph = i * Math.PI / 8;
      renderer.drawElk();
      let low = Infinity;
      for (let v = 0; v < mesh.length; v += 3) {
        low = Math.min(low, tp(matrix, mesh.subarray(v, v + 3))[1]);
      }
      return low;
    }));
  });
  for (const stride of minima) {
    assert.ok(Math.min(...stride) >= -0.001, 'no hoof below the road');
    assert.ok(Math.min(...stride) < 0.01, 'at least one hoof touches down');
  }
  assert.ok(Math.max(...minima[2]) > 0.1, 'the gallop still leaves the ground');
});

test('collision: a house stops the elk, from the front and from the side', async () => {
  const s0 = await freshRun();
  const houses = (await g.call('buildings', s0.elk.x, s0.elk.z, 400)).filter(b => b.hw > 3 && b.hd > 3);
  assert.ok(houses.length >= 2, `found ${houses.length} houses near the start`);
  let tried = 0;
  for (const b of houses.slice(0, 4)) {
    for (const [from, to] of [[atB(b, 0, -b.hd - 10), atB(b, 0, 0)], [atB(b, -b.hw - 10, 0), atB(b, 0, 0)]]) {
      await g.call('teleport', from.x, from.z, heading(from, to));
      await g.hold(['ShiftLeft', 'KeyW'], 3);
      const s = await g.state();
      assert.ok(!inside(b, s.elk, 0.3), `the elk got inside the building at ${b.x.toFixed(0)}, ${b.z.toFixed(0)}`);
      if (inside(b, s.elk, -4)) tried++;   // it ran all the way up to the wall, so the test means something
    }
  }
  assert.ok(tried >= 4, `the elk reached a wall ${tried} times`);
});

test('mischief: ramming a house rattles it once and raises police heat', async () => {
  const s0 = await freshRun();
  const b = (await g.call('buildings', s0.elk.x, s0.elk.z, 400)).find(b => b.hw > 3 && b.hd > 3);
  const from = atB(b, 0, -b.hd - 1.6), to = atB(b, 0, 0);
  await g.call('teleport', from.x, from.z, heading(from, to));
  await g.press('KeyF');
  await g.seconds(0.6);
  const s = await g.state();
  assert.ok(s.why.some(w => /stuga/.test(w)), `reasons for heat: ${JSON.stringify(s.why)}`);
  assert.ok(s.police.heat > 0, 'police heat goes up');
});

test('water: the elk swims in deep water and walks on land', async () => {
  const s0 = await freshRun();
  assert.equal(s0.elk.swim, false, 'not swimming at the start');
  // Look outwards from the Coronet's buoy (moored in deep water) for a spot well over 1.3 m deep
  const c = await g.call('coronet');
  let wet = null;
  for (let r = 0; r <= 60 && !wet; r += 6) {
    for (let a = 0; a < 6.28 && !wet; a += 0.5) {
      const p = { x: c.x + Math.sin(a) * r, z: c.z + Math.cos(a) * r };
      if (await g.call('ground', p.x, p.z) < -3) wet = p;
    }
  }
  assert.ok(wet, 'found deep water near the Coronet');
  await g.call('teleport', wet.x, wet.z);
  await g.seconds(1);
  assert.equal((await g.state()).elk.swim, true, 'swimming in deep water');
  await g.call('teleport', s0.elk.x, s0.elk.z);
  await g.seconds(1);
  assert.equal((await g.state()).elk.swim, false, 'back on land');
});

test('gaits: galloping uses up stamina, trotting never does', async () => {
  const s0 = await freshRun();
  await g.call('teleport', s0.elk.x, s0.elk.z, s0.elk.h);
  await g.hold(['KeyW'], 4);
  const trot = await g.state();
  assert.ok(trot.elk.stam >= 99, `stamina after trotting: ${trot.elk.stam}`);
  await g.call('teleport', s0.elk.x, s0.elk.z, s0.elk.h);
  await g.hold(['ShiftLeft', 'KeyW'], 4);
  const gal = await g.state();
  assert.ok(gal.elk.stam < 95, `stamina after galloping: ${gal.elk.stam}`);
  assert.ok(gal.elk.sp > trot.elk.sp, 'galloping is faster than trotting');
});

test('police: smashing mailboxes brings a star, and an elk that stands still gets caught', async () => {
  await freshRun();
  const boxes = await g.call('props', 'mailbox');
  let s;
  for (const mb of boxes) {
    await g.call('teleport', mb.x - 2.2, mb.z, Math.PI / 2);
    await g.press('KeyF');
    await g.seconds(0.6);
    s = await g.state();
    if (s.police.stars >= 1) break;
  }
  assert.ok(s.police.stars >= 1, `police stars after smashing ${s.police.smashed} things`);
  assert.ok(s.why.length > 0, 'there is a reason for the heat');
  // Stand still until the officers arrive and make the arrest
  s = await g.until(st => st.police.busted || st.ended, 'the police to make an arrest', 120);
  assert.ok(s.police.busted, 'the elk is caught');
  assert.equal(s.ended, true, 'the run is over');
  assert.equal(s.elk.hp > 0, true, 'the police never hurt the elk');
  assert.deepEqual(g.errors, [], 'JavaScript errors');
});

test('wolves: a pack can tire out the elk and end the run, without any police', async () => {
  await freshRun();
  const packs = await g.call('wolves');
  assert.ok(packs.length > 0, 'there are wolves on Bolmsö');
  const w = packs[0];
  await g.call('teleport', w.x + 3, w.z + 3);
  const s = await g.until(st => st.ended || st.elk.hp <= 0, 'the wolves to end the run', 120);
  assert.equal(s.ended, true, 'the run is over');
  assert.equal(s.police.stars, 0, 'wolves bring no police (rule 7)');
  assert.equal(s.police.busted, false);
});

test('restart: a new run starts clean, so the same keys lead to the same place', async () => {
  const play = async () => {
    const s0 = await freshRun();
    await g.call('teleport', s0.elk.x, s0.elk.z, 0.7);
    await g.hold(['ShiftLeft', 'KeyW'], 3);
    await g.hold(['KeyA', 'KeyW'], 2);
    await g.seconds(2);
    const s = await g.state();
    return { x: s.elk.x.toFixed(2), z: s.elk.z.toFixed(2), stam: Math.round(s.elk.stam), v: (await g.call('villagers')).slice(0, 5) };
  };
  const a = await play(), b = await play();
  assert.deepEqual(b.x + ',' + b.z + ',' + b.stam, a.x + ',' + a.z + ',' + a.stam, 'the elk ends up in the same place');
});
