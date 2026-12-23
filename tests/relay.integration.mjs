import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { openGame, shutdown } from './harness.mjs';

async function startRelay(t) {
  // Run the binary directly so cleanup owns the server, even with a custom Cargo target directory.
  const cwd = new URL('../server/', import.meta.url);
  const build = spawnSync('cargo', ['build', '--locked', '--bin', 'elk-server', '--message-format=json-render-diagnostics'],
    { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  if (build.error) throw build.error;
  assert.equal(build.status, 0, 'cargo build failed');
  const artifact = build.stdout.trim().split('\n').map(JSON.parse).find(m => m.target?.name === 'elk-server' && m.executable);
  const child = spawn(artifact.executable, [], {
    cwd, stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, DATABASE_URL: '', PORT: '0', MAX_PLAYERS: '2', ALLOWED_ORIGINS: 'http://127.0.0.1' },
  });
  const closed = once(child, 'close');
  t.after(async () => {
    try { await shutdown(); } finally {
      child.kill();
      const force = setTimeout(() => child.kill('SIGKILL'), 5000);
      try { await closed; } finally { clearTimeout(force); }
    }
  });

  const lines = createInterface({ input: child.stdout });
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Relay did not announce its port')), 15000).unref();
    lines.on('line', line => {
      const match = /^elk relay listening on :(\d+)/.exec(line);
      if (match) { clearTimeout(timer); resolve(Number(match[1])); }
    });
    closed.then(([code, signal]) => {
      clearTimeout(timer);
      reject(new Error(`Relay exited before startup: ${signal || code}`));
    }, reject);
  });
  const health = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(5000) });
  assert.deepEqual(await health.json(), { ok: true, players: 0 });
  return port;
}

const wait = (game, condition) => game.page.waitForFunction(condition, null, { timeout: 15000 });
async function join(relayPort, name) {
  const game = await openGame({ relayPort });
  await game.page.fill('#mp-name', name);
  await game.page.click('#go');
  await wait(game, () => __test.mp().online);
  await game.step(3);
  return game;
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
async function seeAliceAt(alice, bob, target) {
  // Both the send throttle and snapshot interpolation use real time, not simulation ticks.
  const end = Date.now() + 15000;
  do {
    await alice.step(1);
    await bob.step(1);
    const peer = (await bob.call('mp')).others.find(p => p.name === 'Alice');
    if (peer?.st && distance(peer.st, target) < 0.5) return;
    await bob.page.waitForTimeout(50);
  } while (Date.now() < end);
  assert.fail(`Bob never saw Alice at ${target.x}, ${target.z}`);
}

test('Rust relay shares movement and damage, then restores a saved elk in a fresh browser context', async t => {
  const port = await startRelay(t);
  const alice = await join(port, 'Alice');
  const bob = await join(port, 'Bob');
  await wait(alice, () => __test.mp().others[0]?.name === 'Bob');
  const start = (await alice.state()).elk;
  await seeAliceAt(alice, bob, start);
  await alice.hold(['KeyW'], 3);
  await alice.seconds(1);
  const moved = (await alice.state()).elk;
  assert.ok(distance(start, moved) > 10);
  await seeAliceAt(alice, bob, moved);

  const [box] = await alice.call('props', 'mailbox');
  await alice.call('teleport', box.x - 2.2, box.z, Math.PI / 2);
  await alice.press('KeyF');
  await wait(bob, () => __test.propsState().some(p => p.t === 'mailbox' && p.state === 'flying'));
  assert.ok((await alice.state()).police.heat > 0);
  assert.equal((await bob.state()).police.heat, 0);

  const [apple] = await alice.call('apples');
  await alice.call('teleport', apple.x, apple.z);
  await alice.step(5);
  assert.equal((await alice.state()).got, 1);
  // The relay turns down a save that arrives too soon after the last one, which happens when a slow machine holds one up.
  // The game then saves again within 5 s, but only if it runs.
  const end = Date.now() + 15000;
  while ((await alice.call('saveState')).status !== 'synced') {
    assert.ok(Date.now() < end, 'the save never reached the relay');
    await alice.step(1);
    await alice.page.waitForTimeout(50);
  }
  assert.deepEqual(alice.errors, []);
  await alice.close();
  await wait(bob, () => __test.mp().others.length === 0);

  const rejoined = await join(port, 'Alice');
  assert.equal((await rejoined.state()).got, 1);
  assert.equal((await bob.state()).got, 0);
  assert.ok((await rejoined.call('propsState')).some(p => p.t === 'mailbox' && p.state === 'settled'));
  assert.deepEqual(rejoined.errors, []);
  assert.deepEqual(bob.errors, []);
});
