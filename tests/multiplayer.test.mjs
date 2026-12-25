import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

after(shutdown);

// In-process relay. No real players, database or external sockets in CI.
function island() {
  let seq = 0;
  const peers = new Map(), saves = new Map();
  const world = { boat: null, barn: { open: false, driver: null, x: null, z: null, v: 0, wheel: 0, h: 0 }, smashed: [] };
  const time = () => Date.now() + 120000;
  function broadcast(msg, except) {
    for (const [id, peer] of peers) if (id !== except) peer.ws.send(JSON.stringify(msg));
  }
  function connect(ws) {
    const n = ++seq, peer = { ws, name: '', act: '' };
    const send = msg => ws.send(JSON.stringify(msg));
    ws.onClose(() => { peers.delete(n); broadcast({ t: 'leave', n }); });
    ws.onMessage(data => {
      const m = JSON.parse(data);
      if (m.t === 'hello') {
        peer.name = m.name;
        const saved = saves.get(m.name.toLowerCase());
        send({ t: 'welcome', you: n, now: time(), voice: [], history: [], world,
          players: [...peers].map(([id, p]) => [id, p.name]),
          acts: [...peers].filter(([, p]) => p.act).map(([id, p]) => [id, p.act]),
          save: saved?.st ?? null, saveAt: saved?.at ?? null });
        broadcast({ t: 'join', n, name: m.name });
        peers.set(n, peer);
      } else if (m.t === 'sync') send({ t: 'sync', c: m.c, s: time() });
      else if (m.t === 's') {
        peer.row = [n, m.x, m.y, m.z, m.h, m.sp, m.ph, m.f];
        for (const [id, p] of peers) {
          const rows = [...peers].filter(([i, q]) => i !== id && q.row).map(([, q]) => q.row);
          if (rows.length) p.ws.send(JSON.stringify({ t: 's', ts: time(), p: rows }));
        }
      } else if (m.t === 'save') {
        if (m.st && time() - peer.savedAt < 500) {
          send({ t: 'saved', ok: false });
          return;
        }
        peer.savedAt = time();
        const at = m.st ? time() : 0;
        if (m.st) saves.set(peer.name.toLowerCase(), { st: m.st, at });
        else saves.delete(peer.name.toLowerCase());
        send({ t: 'saved', ok: true, at, cleared: !m.st });
      } else if (m.t === 'act' || m.t === 'e') {
        if (m.t === 'act') peer.act = m.act;
        broadcast({ ...m, n }, n);
      } else if (m.t === 'w') {
        if (m.k === 'smash') {
          world.smashed.push(m.id);
          broadcast({ ...m, n }, n);
          return;
        }
        const boat = m.k.startsWith('boat'), k = boat ? 'boat' : 'barn';
        const vehicle = world[k] ??= { v: 0, oarPh: 0, motor: false, tied: false, driver: null };
        const position = { x: m.x, z: m.z, h: m.h };
        const motion = m.k === 'tractor' || m.k === 'boat';
        if (m.k === 'barn_open') vehicle.open = true;
        else if (m.k.endsWith('_claim')) {
          if (vehicle.driver && vehicle.driver !== n) {
            send({ t: 'w', k: boat ? 'boat_denied' : 'tractor_denied', driver: vehicle.driver });
            return;
          }
          if (vehicle.x == null) Object.assign(vehicle, position);
          vehicle.driver = n;
        } else if (vehicle.driver !== n) return;
        else if (motion) Object.assign(vehicle, position, { v: m.v },
          boat ? { oarPh: m.oarPh, motor: m.motor, tied: m.tied } : { wheel: m.wheel });
        else if (m.k.endsWith('_leave')) Object.assign(vehicle, position, { v: 0, driver: null },
          boat ? { motor: false, tied: m.tied } : { wheel: 0 });
        broadcast({ t: 'w', k, ...vehicle, updatedMs: time() }, motion ? n : null);
      }
    });
  }
  return { connect, count: () => peers.size, saves, world, time, broadcast };
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const wait = (g, condition) => g.page.waitForFunction(condition, null, { timeout: 15000 });
async function join(relay, name, phone = false) {
  const g = await openGame({ relay, phone, manual: true });
  await g.page.fill('#mp-name', name);
  await g.page.click('#go');
  await wait(g, () => __test.mp().online);
  await g.step(3);
  return g;
}
async function sendFrame(g) {
  // The protocol sends at most ten motion updates per second of real time.
  await g.page.waitForTimeout(125);
  await g.step(1);
}

test('two elks share Bolmsö, but each owns their police chase and saved run', async () => {
  const relay = island();
  const a = await join(relay, 'Alice');
  const b = await join(relay, 'Bob', true);
  const parked = await a.call('barn');
  try {
    await sendFrame(a);
    await sendFrame(b);
    await a.step(3);
    for (const [game, other] of [[a, 'Bob'], [b, 'Alice']]) {
      const mp = await game.call('mp');
      assert.ok(Math.abs(mp.worldTime - relay.time() / 1000) < 1, 'uses server UTC, two minutes ahead');
      assert.ok(mp.others[0]?.st);
      await game.step(1, 1 / 60, true);
      assert.equal(await game.page.textContent('.mp-tag'), other);
      assert.ok(await game.page.isVisible('.mp-tag'));
      assert.equal(await game.page.textContent('#mp-pill'), '2 älgar online');
    }
    await b.page.evaluate(() => {
      document.getElementById('pause-btn').dispatchEvent(new PointerEvent('pointerdown'));
      document.getElementById('save-now').click();
    });
    assert.ok((await b.state()).paused);
    await wait(b, () => __test.saveState().status === 'synced');
    assert.equal(relay.saves.get('bob').st.at, (await b.call('saveState')).localSavedAt);
    await b.page.tap('#resume');
    await b.page.tap('#mp-pill');
    const panel = b.page.locator('#mp-players');
    assert.match(await panel.textContent(), /Bob.*Alice.*På Bolmsö/);
    await panel.getByText('Tysta', { exact: true }).tap();
    await panel.getByText('Avtysta', { exact: true }).tap();
    await panel.getByText('Visa på kartan').tap();
    assert.ok(await b.page.isVisible('#mm.big'));
    await b.page.keyboard.press('KeyM');

    // Pin one common server instant for manual stepping. Ordinary seeded games
    // retain the offline simulation. Starting at different local ticks must not matter.
    await a.step(90);
    for (const game of [a, b]) { await game.call('worldClock', 55); await game.step(1); }
    const ferry = await a.call('ferry');
    assert.equal(ferry.v, 12);
    assert.equal(ferry.s, 300, '20 seconds waiting, 20 accelerating, then 15 cruising');
    assert.deepEqual(await b.call('ferry'), ferry);
    const tractors = g => g.page.evaluate(() => __farm.tractors.map(t => [t.d, t.dir, t.wait]));
    assert.deepEqual(await tractors(a), await tractors(b));
    await b.call('worldClock', null);
    await b.step(60);
    await b.call('worldClock', 56);
    await b.step(1);
    const first = (await tractors(b))[0];
    assert.ok(Math.abs(first[0] - (await tractors(a))[0][0] - 15.5) < 0.01,
      'a moving tractor resumes at its scheduled distance after a second offline');

    const urban = await a.page.evaluate(() => ({ x: __barn.urban.x, z: __barn.urban.z }));
    await a.call('teleport', urban.x + 1, urban.z);
    await a.step(5);
    assert.ok((await a.call('barn')).keys);
    const tr = await a.call('barn');
    await a.call('teleport', tr.x, tr.z);
    await a.step(4);
    assert.ok((await a.call('barn')).aboard);
    await wait(b, () => __test.barn().open && __test.mp().others[0].act === 'tractor');
    assert.equal((await b.call('barn')).keys, false);
    await sendFrame(a);
    await b.step(2);
    const remote = (await b.call('mp')).others[0].st;
    assert.ok(distance(remote, tr) < 1, 'a teleport clears old snapshots');
    await b.page.tap('#mp-pill');
    assert.match(await panel.textContent(), /Alice.*Kör traktorn/);
    await b.page.tap('#mp-players-close');
    await b.call('teleport', tr.x, tr.z);
    await b.step(2);
    assert.equal((await b.call('barn')).aboard, false, 'a second elk cannot steal the tractor');
    await a.hold(['KeyW'], 1.5);
    await sendFrame(a);
    await b.step(60);
    assert.ok(distance(tr, await b.call('barn')) > 2);
    assert.ok(distance(await a.call('barn'), await b.call('barn')) < 0.3);
    await a.press('Space');

    const boat = await a.call('boat');
    await a.call('teleport', boat.x, boat.z);
    await a.step(5);
    assert.ok((await a.call('boat')).aboard);
    await wait(b, () => __test.mp().others[0].act === 'boat');
    await b.page.tap('#guide-btn');
    assert.match(await b.page.textContent('[data-id="boat"]'), /Alice är här nu/);
    await b.page.tap('#guide-close');
    await b.call('teleport', boat.x, boat.z);
    await b.step(4);
    assert.ok((await b.call('boat')).passenger);
    await a.hold(['KeyS', 'ShiftLeft'], 2.5);
    await sendFrame(a);
    await b.step(60);
    assert.ok(distance(boat, await b.call('boat')) > 0.5);
    assert.ok(distance(await a.call('boat'), await b.call('boat')) < 0.15);
    assert.ok(Math.abs(distance((await b.state()).elk, await b.call('boat')) - 0.85) < 0.01);
    await b.press('Space');
    assert.equal((await b.call('boat')).aboard, false);
    assert.ok(relay.world.boat.driver, 'passenger exit does not release the helm');
    const moving = await b.call('boat');
    await b.call('teleport', moving.x + 10, moving.z);
    await b.step(2);
    await b.call('teleport', moving.x, moving.z);
    await b.step(2);
    assert.ok((await b.call('boat')).passenger);
    await a.press('Space');
    await wait(a, () => !!__boat.state.remoteDriver);
    assert.ok((await b.call('boat')).aboard);
    assert.equal((await b.call('boat')).passenger, false, 'the remaining elk takes over the helm');
    await b.press('Space');

    const mb = (await a.call('props', 'mailbox'))[0];
    await a.call('teleport', mb.x - 2.2, mb.z, Math.PI / 2);
    await a.press('KeyF');
    await wait(b, () => __test.propsState().some(p => p.t === 'mailbox' && p.state === 'flying'));
    await b.step(10);
    const stats = (await b.state()).police;
    assert.deepEqual([stats.heat, stats.stars, stats.smashed, stats.chaos], [0, 0, 0, 0]);
    assert.ok((await a.state()).police.heat > 0);
    assert.match(await b.page.textContent('#mp-chat-log'), /Alice låste upp Urbans lada/);
    relay.broadcast({ t: 'e', n: 1, k: 'milestone', m: '<img src=x>' });
    for (const item of (await a.call('apples')).slice(0, 2)) {
      await a.call('teleport', item.x, item.z);
      await a.step(5);
    }
    await wait(a, () => __test.saveState().status === 'synced');
    assert.equal(relay.saves.get('alice').st.got, 2);
    assert.doesNotMatch(await b.page.textContent('#mp-chat-log'), /<img/);
    assert.deepEqual(a.errors, []);
    assert.deepEqual(b.errors, []);
  } finally { await a.close(); await b.close(); }

  // A parked tractor just east of the barn is on a slope. A restart restores
  // its position in one step and must restore its tilt in that same step.
  Object.assign(relay.world.barn, { x: parked.x + 20, z: parked.z, h: 0, v: 0, driver: null });
  const rejoined = await join(relay, 'Alice');
  try {
    assert.equal((await rejoined.state()).got, 2);
    assert.ok((await rejoined.call('barn')).keys);
    assert.ok((await rejoined.call('propsState')).some(p => p.t === 'mailbox' && p.state === 'settled'));
    assert.equal((await rejoined.state()).police.heat, 0);

    // Close the list in the same turn, before the queued pointerlockchange.
    await wait(rejoined, () => !!document.querySelector('#reticle.on'));
    const opened = await rejoined.page.evaluate(() => {
      const press = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
      press('KeyP');
      const visible = !document.querySelector('#mp-players').hidden;
      press('Escape');
      return visible;
    });
    assert.ok(opened);
    await wait(rejoined, () => !document.querySelector('#reticle.on'));
    assert.equal(await rejoined.page.isVisible('#mp-players'), false);
    assert.equal((await rejoined.state()).paused, false);
    await rejoined.press('Escape');
    assert.ok((await rejoined.state()).paused, 'a separate Escape still pauses normal play');

    await rejoined.call('restart');
    assert.ok(distance(await rejoined.call('barn'), relay.world.barn) < 0.001);
    assert.ok(await rejoined.page.evaluate(() => Math.hypot(__barn.tractor.pitch, __barn.tractor.roll) > 0.01));
    const door = await rejoined.page.evaluate(() => __barn.door);
    await rejoined.call('teleport', door.x + door.ux * 6, door.z + door.uz * 6, door.h + Math.PI);
    await rejoined.step(1);
    assert.match(await rejoined.page.textContent('#msg'), /parkerad utanför ladan/);
    await rejoined.seconds(1);
    await rejoined.hold(['KeyW'], 1.5);
    const { elk } = await rejoined.state();
    assert.ok((elk.x - door.x) * door.ux + (elk.z - door.z) * door.uz < -1, 'the empty barn is walkable');
    assert.equal((await rejoined.call('barn')).aboard, false);
    assert.ok(distance(await rejoined.call('barn'), relay.world.barn) < 0.001, 'no duplicate tractor after restart');
    assert.deepEqual(rejoined.errors, []);
  } finally { await rejoined.close(); }
});

test('when the relay sends the shared tractor home, it is back in the barn for everyone', async () => {
  const relay = island();
  const a = await join(relay, 'Alice');
  try {
    const door = await a.page.evaluate(() => __barn.door);
    Object.assign(relay.world.barn, { open: true, x: door.x + door.ux * 40, z: door.z + door.uz * 40, h: 0, v: 0, driver: null });
    relay.broadcast({ t: 'w', k: 'barn', ...relay.world.barn, updatedMs: relay.time() });
    await a.page.waitForTimeout(300);
    await a.step(60);
    assert.equal(await a.page.evaluate(() => __barn.home()), false);
    assert.ok(distance(await a.call('barn'), relay.world.barn) < 0.1);
    // An hour later the relay clears the position: Urban has driven it home.
    Object.assign(relay.world.barn, { x: null, z: null });
    relay.broadcast({ t: 'w', k: 'barn', ...relay.world.barn, updatedMs: relay.time() });
    await a.page.waitForTimeout(300);
    await a.step(2);
    assert.ok(await a.page.evaluate(() => __barn.home()));
    assert.match(await a.page.textContent('#msg'), /Urban/);
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});

test('when the relay sends the shared boat home, Gösta takes it back to its pole', async () => {
  const relay = island();
  const a = await join(relay, 'Alice');
  try {
    const hm = await a.page.evaluate(() => __boat.npcHome());
    relay.world.boat = { x: hm.x, z: hm.z - 40, h: 0, v: 0, oarPh: 0, motor: false, tied: false, driver: null };
    relay.broadcast({ t: 'w', k: 'boat', ...relay.world.boat, updatedMs: relay.time() });
    await a.page.waitForTimeout(300);
    await a.step(60);
    assert.equal(await a.page.evaluate(() => __boat.home()), false);
    assert.ok(distance(await a.call('boat'), relay.world.boat) < 0.1);
    // The elk is far away, so the boat is simply back at its pole.
    await a.call('teleport', hm.x + 300, hm.z + 300);
    // An hour later the relay forgets the boat: Gösta has taken it back to the pole.
    relay.world.boat = null;
    relay.broadcast({ t: 'w', k: 'boat', x: null, z: null, tied: true, driver: null, updatedMs: relay.time() });
    await a.page.waitForTimeout(300);
    await a.step(2);
    assert.ok(await a.page.evaluate(() => __boat.state.tied));
    assert.match(await a.page.textContent('#msg'), /Gösta/);
    // Taking the boat out again works as before.
    await a.call('teleport', hm.x, hm.z);
    await a.step(5);
    assert.ok((await a.call('boat')).aboard);
    await a.page.waitForTimeout(300);
    assert.ok(relay.world.boat?.driver, 'the claim reaches the relay');
    // Leave it untied out in the bay again: it stays there, it isn't fetched straight away.
    await a.page.evaluate(([x, z]) => Object.assign(__boat.state, { x, z, v: 0 }), [hm.x, hm.z - 40]);
    await sendFrame(a);
    await a.press('Space');
    await a.page.waitForTimeout(300);
    await a.step(120);
    assert.equal((await a.call('boat')).aboard, false);
    assert.equal(await a.page.evaluate(() => __boat.home()), false, 'the boat stays out');
    assert.equal(await a.page.evaluate(() => __boat.npc), false, 'Gösta leaves it for now');
    assert.ok(Number.isFinite(relay.world.boat.x) && !relay.world.boat.driver);
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});

test('a muted player is silent: neither their chat nor their race wins show, until they are unmuted', async () => {
  const relay = island();
  const g = await join(relay, 'Bob');
  try {
    // Kalle is on the island too. The relay speaks for him, so no second browser is needed.
    relay.broadcast({ t: 'join', n: 9, name: 'Kalle' });
    await wait(g, () => __test.mp().count === 2);
    let n = 0;
    const log = () => g.page.textContent('#mp-chat-log');
    async function speak() {
      n++;
      relay.broadcast({ t: 'e', n: 9, k: 'milestone', m: 'race_win', v: 60000 + n * 1000 });
      relay.broadcast({ t: 'chat', n: 9, name: 'Kalle', text: `hej ${n}` });
      relay.broadcast({ t: 'join', n: 100 + n, name: `Klar ${n}` });   // when this one is here, the two above have been handled
      await g.page.waitForFunction(id => __test.mp().others.some(o => o.id === id), 100 + n);
      const text = await log();
      return { win: text.includes(`Kalle körde i mål i Coronetracet på ${60 + n},00 sekunder!`), chat: text.includes(`hej ${n}`) };
    }
    const press = async name => {
      if (!await g.page.isVisible('#mp-players')) await g.page.evaluate(() => document.getElementById('mp-pill').click());
      await g.page.locator('#mp-players > div', { hasText: 'Kalle' }).getByText(name, { exact: true }).click();
    };
    assert.deepEqual(await speak(), { win: true, chat: true });
    await press('Tysta');
    assert.deepEqual(await speak(), { win: false, chat: false });
    await press('Avtysta');
    assert.deepEqual(await speak(), { win: true, chat: true });
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('the Ryds 460: the others see who drives it, and it stays where it was left', async () => {
  const relay = island();
  const a = await join(relay, 'Alice'), b = await join(relay, 'Bob');
  try {
    const home = await a.call('ryds');
    await a.call('teleport', home.x, home.z);
    await a.step(3);
    assert.ok((await a.call('ryds')).aboard);
    await b.call('teleport', home.x + 14, home.z);
    await a.page.evaluate(() => Object.assign(__ryds.state, { x: -110, z: 0, v: 0 }));
    for (let i = 0; i < 4; i++) { await sendFrame(a); await b.page.waitForTimeout(150); await b.step(10); }
    const mine = await a.call('ryds'), seen = await b.call('ryds');
    assert.ok(seen.remote, 'Bob sees that someone has it');
    assert.ok(distance(mine, seen) < 0.5, `${distance(mine, seen)} m apart`);
    const st = (await b.call('mp')).others[0].st;
    assert.ok(st.ryds && !st.boat && !st.wagon);
    await b.press('KeyP');
    assert.match(await b.page.textContent('#mp-players'), /Alice.*Kör Ryds 460/);
    await b.press('KeyP');
    await b.call('teleport', seen.x + 1, seen.z);
    await b.step(3);
    assert.equal((await b.call('ryds')).aboard, false, 'a second elk cannot take it');
    await b.call('teleport', home.x + 14, home.z);
    await a.press('Space');
    for (let i = 0; i < 4; i++) { await sendFrame(a); await b.page.waitForTimeout(150); await b.step(10); }
    const left = await b.call('ryds');
    assert.equal(left.remote, null);
    assert.ok(distance(mine, left) < 1, 'it lies where Alice left it');
    assert.deepEqual([...a.errors, ...b.errors], []);
  } finally { await a.close(); await b.close(); }
});
