// The shared map-label placement (src/map-labels.js): a label must fit inside
// the panel and must not cover a marker, the player chevron or an earlier label.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../src/map-labels.js', import.meta.url), 'utf8');
const MAP_LABELS = runInNewContext(`${source}\nMAP_LABELS`, {});

// a stand-in canvas: every character is 6 px wide
const mx = { measureText: t => ({ width: String(t).length * 6 }) };
const place = (ctx, text, x, y, gap, dy) => MAP_LABELS.place(mx, text, x, y, ctx, gap, dy);

test('labels: a label goes to the right of its marker when there is room', () => {
  const ctx = MAP_LABELS.open(200, 300, 1);
  const p = place(ctx, 'Abc', 50, 50);
  assert.equal(p.x, 58, '8 px to the right');
  assert.equal(p.y, 54, '4 px down, middle baseline');
});

test('labels: the second label steps to the left instead of stacking on the first', () => {
  const ctx = MAP_LABELS.open(200, 300, 1);
  const first = place(ctx, 'Abc', 50, 50);
  assert.equal(first.x, 58);
  // a marker just below the first label: the right-hand spot would cover it
  const second = place(ctx, 'Abc', 50, 56);
  assert.equal(second.x, 50 - 8 - 18, 'the left-hand spot: 50 - gap - width');
  assert.ok(second.y > first.y - 12 && second.y < first.y + 24, 'close enough vertically that stacking was the risk');
});

test('labels: a label never leaves the panel, and is skipped when there is no room', () => {
  const ctx = MAP_LABELS.open(200, 300, 1);
  // near the right edge: the right-hand spot is out, the left-hand spot fits
  const p = place(ctx, 'Abc', 195, 150);
  assert.ok(p.x + 18 <= 198, `fits inside: ${JSON.stringify(p)}`);
  // a long label by the middle of a narrow panel: no spot on either side
  const none = place(ctx, 'A very long place name indeed', 100, 150);
  assert.equal(none, null, 'skipped rather than drawn over the edge');
});

test('labels: a label keeps clear of a registered marker', () => {
  const ctx = MAP_LABELS.open(200, 300, 1);
  MAP_LABELS.marker(ctx, 66, 54, 6);   // right where the right-hand label spot would be
  const p = place(ctx, 'Abc', 50, 50);
  assert.ok(p.x + 18 <= 60 || p.x >= 72, `clear of the marker: ${JSON.stringify(p)}`);
  assert.notEqual(p, null);
});

test('labels: the player chevron from open() is avoided too', () => {
  const ctx = MAP_LABELS.open(200, 300, 1, [{ x: 60, y: 56, r: 11 }]);
  const p = place(ctx, 'Abc', 50, 50);
  assert.ok(p.x + 18 <= 49 || p.x >= 71, `clear of the chevron: ${JSON.stringify(p)}`);
});

test('labels: the line is pulled inside the panel vertically', () => {
  const ctx = MAP_LABELS.open(200, 300, 1);
  const top = place(ctx, 'Abc', 50, 0);
  assert.equal(top.y, 12, 'a text height from the top');
  const bottom = place(ctx, 'Abc', 50, 300);
  assert.equal(bottom.y, 288, 'a text height from the bottom');
});
