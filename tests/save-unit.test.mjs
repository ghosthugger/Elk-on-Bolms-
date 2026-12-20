import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../src/save.js', import.meta.url), 'utf8');
function fixture(store = new Map()) {
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k,v) => store.set(k,v), removeItem: k => store.delete(k) };
  const save = runInNewContext(source + '\nSAVE', {
    localStorage: storage, sessionStorage: storage, setTimeout: fn => fn, clearTimeout() {},
  });
  const ctx = { elk: { x:1, z:2, h:3, hp:90, stam:80 }, got:0, runT:4 };
  const sent = [], applied = [];
  save.init({ name:'Ada', getContext: () => ctx, sendToServer: st => sent.push(st), applyState: st => applied.push(st) });
  return { save, ctx, sent, applied, store };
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
  const { save, ctx, store } = fixture();
  const st = save.buildState(ctx);
  store.set('elkGlResume', JSON.stringify({at:Date.now(), st}));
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
  const first = fixture();
  first.save.setName('Ada', true);
  first.save.saveGlResume(first.save.buildState(first.ctx));
  const {save, ctx, applied, sent} = fixture(first.store);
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
