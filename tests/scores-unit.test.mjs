import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../src/scores.js', import.meta.url), 'utf8');
function element() {
  return {
    style:{}, classList:{ add() {} }, children:[], value:'', parentElement:{ querySelector: () => ({}) },
    append(child) { this.children.push(child); },
    get firstChild() { return this.children[0]; },
    set textContent(value) { this.children = []; this.text = value; },
    get textContent() { return this.text; },
    setAttribute() {}, addEventListener() {},
  };
}
function fixture(search = '') {
  const dom = {}, store = new Map(), posts = [], replies = [], requests = [];
  const document = { createElement:element, getElementById: id => dom[id] ??= element() };
  const localStorage = { getItem:k => store.get(k), setItem:(k,v) => store.set(k,v) };
  const window = {};
  async function fetch(url, options) {
    requests.push(url);
    if (options.method !== 'POST') return { ok:true, json:async () => [] };
    posts.push(JSON.parse(options.body));
    return replies.shift()();
  }
  runInNewContext(source, {document, window, localStorage, fetch, location:{search}});
  window.showWin(59.96, 3, false);
  return {dom, window, store, posts, replies, requests, localStorage};
}

test('time rounds to tenths before splitting minutes and seconds', () => {
  const {window:{fmt}, dom} = fixture();
  assert.equal(fmt(9.96), '0:10,0');
  assert.equal(fmt(59.94), '0:59,9');
  assert.equal(dom.wt.textContent, '1:00,0');
  assert.equal(fmt(3601.2), '60:01,2');
});

test('test mode neither fetches leaderboards nor saves via click or Enter', async () => {
  const {dom, requests, store} = fixture('?x=1&test=42');
  await dom.save.onclick();
  dom.nm.onkeydown({key:'Enter', stopPropagation() {}});
  assert.equal(dom.saveBox.style.display, 'none');
  assert.deepEqual(requests, []);
  assert.equal(store.size, 0);
});

test('HTTP and network failures allow retry without duplicate local entries or concurrent POSTs', async () => {
  const {dom, replies, posts, store} = fixture();
  replies.push(() => ({ok:false}), () => { throw Error('offline'); }, () => ({ok:true}));
  dom.nm.value = ' Ada ';
  await Promise.all([dom.save.onclick(), dom.save.onclick()]);
  assert.equal(posts.length, 1);
  assert.equal(dom.save.disabled, false);
  assert.match(dom.saveBox.firstChild.textContent, /Sparad lokalt/);
  assert.equal(dom.hs2.firstChild.className, 'me');
  await dom.save.onclick();
  assert.equal(dom.saveBox.style.display, '');
  await dom.save.onclick();
  assert.equal(dom.saveBox.style.display, 'none');
  await dom.save.onclick();
  assert.deepEqual(posts, Array(3).fill({name:'Ada', apples:3, time_s:60}));
  assert.equal(JSON.parse(store.get('elkHS')).length, 1);
});

test('eleventh place is not reported as saved, and can still reach the shared board on retry', async () => {
  const { dom, replies, store, posts } = fixture();
  const leaders = JSON.stringify(Array.from({ length: 10 }, (_, i) => ({ n: `Elk${i}`, a: 25, t: 30 + i })));
  store.set('elkHS', leaders);
  replies.push(() => ({ ok: false }), () => ({ ok: true }));
  await dom.save.onclick();
  assert.match(dom.saveBox.firstChild.textContent, /nådde inte den lokala topp 10/);
  assert.equal(dom.save.disabled, false);
  await dom.save.onclick();
  assert.equal(posts.length, 2);
  assert.equal(dom.saveBox.style.display, 'none');
  assert.equal(store.get('elkHS'), leaders);
});

test('storage failure is reported honestly and does not prevent a shared retry', async () => {
  const {dom, replies, localStorage} = fixture();
  localStorage.setItem = () => { throw Error('quota'); };
  replies.push(() => ({ok:false}), () => ({ok:true}));
  await dom.save.onclick();
  assert.match(dom.saveBox.firstChild.textContent, /Kunde inte/);
  await dom.save.onclick();
  assert.equal(dom.saveBox.style.display, 'none');
});

test('a new name on the score card does not move the saved round, but is remembered for the next score', async () => {
  const {dom, window, store, replies} = fixture();
  store.set('elkName', 'Ada');
  window.showWin(60, 3, false);
  assert.equal(dom.nm.value, 'Ada');
  dom.nm.value = 'Kalle';
  replies.push(() => ({ok:true}));
  await dom.save.onclick();
  // the running game goes on saving under the name it was started with, so the start screen must look there too
  assert.equal(store.get('elkName'), 'Ada');
  window.showWin(70, 4, false);
  assert.equal(dom.nm.value, 'Kalle');
});
