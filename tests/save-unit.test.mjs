import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../src/save.js', import.meta.url), 'utf8');
function fixture(store = new Map(), session = new Map(), options = {}) {
  const storage = map => ({ getItem: k => map.get(k) ?? null, setItem: (k,v) => map.set(k,v), removeItem: k => map.delete(k) });
  let now = Date.now();
  const timers = new Map();
  function advance(ms) {
    now += ms;
    for (const [fn, due] of timers) if (due <= now) {
      timers.delete(fn);
      fn();
    }
  }
  const save = runInNewContext(source + '\nSAVE', {
    localStorage: storage(store), sessionStorage: storage(session), TextEncoder, Date: { now: () => now },
    setTimeout(fn, ms) { timers.set(fn, now + ms); return fn; }, clearTimeout: fn => timers.delete(fn),
  });
  const ctx = { elk: { x:1, z:2, h:3, hp:90, stam:80 }, got:0, runT:4 };
  const sent = [], applied = [];
  save.init({ name:'Ada', getContext: () => ctx, sendToServer: st => sent.push(st), ...options,
    applyState(st) {
      applied.push(st);
      ctx.got = st.got;
      ctx.runT = st.t;
      ctx.apples?.forEach((apple, i) => { apple.got = st.a.includes(i); });
    },
  });
  return { save, ctx, sent, applied, store, session, advance };
}

test('GL recovery belongs to one normalized name and can only be consumed once', () => {
  const { save, ctx } = fixture();
  save.saveGlResume(save.buildState(ctx));
  save.setName('Bo');
  assert.equal(save.consumeGlResume(), null);
  save.clear();
  save.setName(' ADA ', true);
  assert.equal(save.consumeGlResume().hp, 90);
  assert.equal(save.getState().restorePending, false);
  assert.equal(save.consumeGlResume(), null);
});

test('unowned legacy and test-mode GL snapshots cannot restore into a normal run', () => {
  const { save, ctx, session } = fixture();
  const st = save.buildState(ctx);
  session.set('elkGlResume', JSON.stringify({at:Date.now(), st}));
  assert.equal(save.consumeGlResume(), null);
  save.init({ name:'Ada', isTest:true });
  save.saveGlResume(st);
  save.init({ name:'Ada' });
  assert.equal(save.consumeGlResume(), null);
});

test('leaving before welcome saves locally and syncs live progress only after welcome', () => {
  const { save, ctx, sent } = fixture();
  save.setName('Ada', true);
  ctx.got = 1;
  save.requestSave('apple');
  assert.equal(save.peekLocal('Ada'), null);
  save.requestSave('leave', true);
  assert.equal(save.peekLocal('Ada').got, 1);
  assert.equal(save.getState().restorePending, true);
  assert.equal(sent.length, 0);
  ctx.got = 2;
  save.onServerWelcome(null);
  assert.deepEqual(sent.map(st => st.got), [2]);
});

test('after reload a short empty exit cannot displace an older server run with more apples', () => {
  const first = fixture();
  const original = {...first.save.buildState(first.ctx), at:Date.now()-120000, t:1};
  const json = JSON.stringify(original);
  first.store.set('elkSave:ada', json);
  first.save.setName('Ada', true);
  first.save.tryRestoreLocal();
  first.ctx.runT = 4;
  first.save.requestSave('leave', true);
  assert.equal(first.store.get('elkSave:ada'), json);

  const { save, ctx, sent, applied } = fixture(first.store);
  save.setName('Ada', true);
  assert.ok(save.tryRestoreLocal());
  assert.equal(applied[0].t, 4);
  save.onServerWelcome({...save.buildState(ctx), at:Date.now()-60000, got:8});
  assert.equal(applied[1].got, 8);
  assert.equal(save.peekLocal('Ada').got, 8);
  assert.equal(sent.length, 0);
  assert.deepEqual([...first.store.keys()], ['elkSave:ada']);
});

test('a pre-welcome GL reload with only session storage still reconciles with the server', () => {
  const first = fixture(null);
  first.save.setName('Ada', true);
  first.advance(5000);
  first.save.saveGlResume(first.save.buildState(first.ctx));
  first.save.requestSave('glloss');
  const {save, ctx, applied, sent} = fixture(null, first.session);
  save.setName('Ada', true);
  assert.ok(save.consumeGlResume());
  assert.equal(save.getState().restorePending, true);
  save.onServerWelcome({...save.buildState(ctx), got:5, at:Date.now()-60000});
  assert.equal(applied[0].got, 5);
  assert.equal(sent.length, 0);
});

test('an empty welcome promotes the recovered candidate exactly once', () => {
  const first = fixture();
  first.save.setName('Ada', true);
  first.ctx.got = 2;
  first.save.requestSave('leave', true);
  assert.equal(first.store.has('elkSave:ada'), false);
  const { save, ctx, sent, store } = fixture(first.store);
  save.setName('Ada', true);
  assert.ok(save.tryRestoreLocal());
  ctx.got = 2;
  save.onServerWelcome(null);
  assert.deepEqual(sent.map(st => st.got), [2]);
  assert.deepEqual([...store.keys()], ['elkSave:ada']);
  assert.equal(JSON.parse(store.get('elkSave:ada')).got, 2);
});

test('starting while NET.peek still hides the row waits for the same connection NET.start opens', () => {
  const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  const startup = game.match(/function startMultiplayer\([^]*?\n  }/)[0];
  const { save, advance, sent, ctx } = fixture();
  const connections = [];
  const start = runInNewContext(`(${startup})`, {
    SAVE: save, NET: {enabled:true, start: name => connections.push(name)},
    mpRow: {style:{display:'none'}}, currentName: () => 'Ada', freshName: null, performance, mpSaveT: 0,
  });
  start();
  assert.deepEqual(connections, ['Ada']);
  advance(5000);
  save.requestSave('tick');
  save.onServerWelcome({v:2, x:1, z:2, got:8, at:Date.now()-60000});
  assert.equal(ctx.got, 8);
  assert.deepEqual(sent, []);
  start(false);
  assert.equal(save.getState().restorePending, false);
  assert.deepEqual(connections, ['Ada']);
});

for (const tickFirst of [true, false]) {
  for (const reload of [true, false]) {
    test(`late welcome: ${tickFirst ? 'tick' : 'timeout'} first, ${reload ? 'after reload' : 'same page'}`, () => {
      const first = fixture();
      const server = {...first.save.buildState(first.ctx), at: Date.now() - 60000, got: 8};
      first.save.setName('Ada', true);
      if (tickFirst) first.save.requestSave('tick');
      first.advance(5000);
      if (!tickFirst) first.save.requestSave('tick');
      assert.equal(first.save.peekLocal('Ada').got, 0);
      assert.equal(first.store.has('elkSave:ada'), false);
      assert.deepEqual(first.sent, []);
      const run = reload ? fixture(first.store) : first;
      if (reload) {
        run.save.setName('Ada', true);
        assert.ok(run.save.tryRestoreLocal());
      }
      run.advance(500);
      run.save.onServerWelcome(server);
      assert.equal(run.ctx.got, 8);
      assert.deepEqual(run.sent, []);
      assert.equal(JSON.parse(first.store.get('elkSave:ada')).got, 8);
      assert.equal(first.store.has('pending:elkSave:ada'), false);
    });
  }
}

test('offline progress survives a disconnected reload and beats a smaller server run', () => {
  const first = fixture();
  first.save.setName('Ada', true);
  first.advance(5000);
  first.ctx.got = 2;
  first.save.requestSave('apple');
  const offline = fixture(first.store);
  assert.ok(offline.save.tryRestoreLocal());
  assert.equal(offline.ctx.got, 2);
  offline.ctx.got++;
  offline.save.requestSave('manual');
  assert.deepEqual(offline.sent, []);
  const online = fixture(first.store);
  online.save.setName('Ada', true);
  assert.ok(online.save.tryRestoreLocal());
  online.save.onServerWelcome({ v:2, x:1, z:2, got:2, at:Date.now()+60000 });
  assert.deepEqual(online.sent.map(st => st.got), [3]);
});

test('a long provisional run with one new apple cannot overwrite eight', () => {
  const { save, ctx, advance, sent } = fixture(null);
  save.setName('Ada', true);
  advance(90000);
  ctx.got = 1;
  ctx.runT = 90;
  save.requestSave('tick');
  save.onServerWelcome({ v:2, x:1, z:2, got:8, at:Date.now()-60000 });
  assert.equal(ctx.got, 8);
  assert.deepEqual(sent, []);
});

test('an explicit offline restart survives reload and replaces the old server run until acknowledged', () => {
  const first = fixture(undefined, undefined, { sendToServer: () => false });
  first.save.setName('Ada', true);
  first.advance(5000);
  first.save.requestSave('tick');
  first.save.clear();
  assert.equal(first.save.peekLocal('Ada'), null);
  first.ctx.got = 1;
  first.save.requestSave('apple');
  const { save, ctx, sent, store } = fixture(first.store);
  save.setName('Ada', true);
  assert.ok(save.tryRestoreLocal());
  save.onServerWelcome({ v:2, x:1, z:2, got:8, at:Date.now()+60000 });
  assert.equal(ctx.got, 1);
  assert.deepEqual(sent.map(st => st.got), [1]);
  save.onServerAck({ok:true, at:Date.now()});
  assert.deepEqual([...store.keys()], ['elkSave:ada']);
});

const reordered = ['5069.1:6096.6', 'new', '-4.6:-352', '180.8:563.9'];
for (const v of [1, 2]) {
  test(`legacy v${v} indices migrate through the frozen world, not the current order`, () => {
    const { save, applied, store } = fixture(undefined, undefined, { appleIds: reordered });
    save.setName('Ada', true);
    save.onServerWelcome({ v, x:1, z:2, got:3, a:[0, 29, 2, 29, -1, 30, '1'] });
    assert.deepEqual([...applied[0].a], [0, 2]);
    assert.equal(applied[0].got, 3);
    const migrated = JSON.parse(store.get('elkSave:ada'));
    assert.equal(migrated.v, 2);
    assert.deepEqual(migrated.ids, [reordered[0], reordered[2]]);
    assert.deepEqual(migrated.a, [0, 29]);
  });
}

test('reordered v2 writes support legacy readers and IDs take precedence for new readers', () => {
  const { save, ctx, sent, store } = fixture(undefined, undefined, { appleIds: reordered });
  ctx.apples = reordered.map((_, i) => ({got:i !== 2}));
  ctx.got = 3;
  save.requestSave('manual');
  const st = JSON.parse(store.get('elkSave:ada'));
  assert.equal(JSON.stringify(sent[0]), JSON.stringify(st));
  assert.equal(st.v, 2);
  assert.deepEqual(st.a, [1, 29]);
  assert.deepEqual(st.ids, [reordered[0], 'new', reordered[3]]);
  const next = fixture(undefined, undefined, { appleIds: [...reordered].reverse() });
  assert.deepEqual([...next.save.normalizeState({...st, a:[0]}).a], [0, 2, 3]);
  assert.deepEqual([...next.save.normalizeState({...st, ids:[]}).a], []);
});

test('all current apples fit the relay; oversized UTF-8 saves stay intact locally', () => {
  for (const oversized of [false, true]) {
    const ids = oversized ? {appleIds: ['å'.repeat(1000)]} : {};
    const {save, ctx, sent, store} = fixture(undefined, undefined, ids);
    ctx.got = oversized ? 1 : 24;
    ctx.apples = Array.from({length: oversized ? 1 : 30}, () => ({got:true}));
    save.requestSave('manual');
    const json = store.get('elkSave:ada');
    assert.equal(Buffer.byteLength(json) > 2048, oversized);
    assert.equal(sent.length, oversized ? 0 : 1);
    assert.equal(save.peekLocal('Ada').a.length, ctx.apples.length);
    if (oversized) assert.equal(save.getState().status, 'local');
  }
});
