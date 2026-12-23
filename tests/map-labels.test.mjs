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

test('labels: off-screen markers are skipped instead of clamped to the panel edge', () => {
  const ctx = MAP_LABELS.open(200, 300, 1);
  assert.equal(place(ctx, 'North', 50, -500), null, 'off the top edge');
  assert.equal(place(ctx, 'South', 50, 800), null, 'off the bottom edge');
  assert.equal(place(ctx, 'West', -5, 150), null, 'off the left edge');
  assert.equal(place(ctx, 'East', 205, 150), null, 'off the right edge');
});

// the real edge arrow, without the rest of the guide
const guideSrc = readFileSync(new URL('../src/guide.js', import.meta.url), 'utf8');
const edgeArrow = runInNewContext(`(${guideSrc.match(/function edgeArrow[\s\S]*?\n  }\n/)[0]})`, { MAP_LABELS });

// Draws one map with a stand-in canvas and returns what was written on it
function drawTestMap({ big = true, clientWidth = 300, H = 300, ...world } = {}) {
  const minimapSrc = readFileSync(new URL('../src/minimap.js', import.meta.url), 'utf8');
  const drawn = [], lines = [];
  const noop = () => {};
  const size = () => parseFloat(/([\d.]+)px/.exec(fakeMx.font)?.[1] || 10);
  const fakeMx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left', textBaseline: 'middle',
    fillRect: noop, drawImage: noop, beginPath: noop, ellipse: noop, arc: noop, fill: noop,
    stroke: noop, strokeRect: noop, moveTo: noop, closePath: noop, save: noop, scale: noop,
    restore: noop, translate: noop, rotate: noop,
    lineTo: (x, y) => lines.push([x, y]),
    measureText: t => ({ width: String(t).length * 0.6 * size() }),
    fillText(text, x, y) { drawn.push({ text, x, y, w: String(text).length * 0.6 * size(), h: size(), align: fakeMx.textAlign }); },
    strokeText: noop,
  };
  const out = { drawn, lines, guideLabels: null };
  const sandbox = {
    MAP_LABELS,
    GUIDE: {
      getWaypoint: () => null, nearest: a => a[0], edgeArrow,
      drawMapOverlay: (P, m, W, H, big, T, lbl) => { out.guideLabels = lbl; },
    },
    WOLVES: { getMinimapWolves: () => [] },
    NET: { others: new Map() },
    MPSYNC: { travel: () => '' },
    POLICE: { getMinimapEntities: () => ({ cars: [], officers: [], villagers: [] }) },
  };
  const createMinimap = runInNewContext(`${minimapSrc}\ncreateMinimap`, sandbox);
  createMinimap({
    mm: { width: 300, height: H, clientWidth }, mx: fakeMx,
    mapImg: { complete: true, naturalWidth: 300, naturalHeight: 300 },
    mmButtons: () => [], ox: -5000, oz: -5000, WM: 10000, HM: 10000,
    elk: { x: 0, z: 0 }, APPLES: [], SANCTUARIES: [], lootDrops: [], ...world, Wd: { stream: true, names: world.names || [] },
  })(0, 0, big, 900, { x: 0, z: 0 });
  return out;
}
const boxOf = d => { const l = d.align === 'center' ? d.x - d.w / 2 : d.x; return [l, d.y - d.h / 2, l + d.w, d.y + d.h / 2]; };
const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

test('minimap: off-screen landmarks draw no phantom labels and on-screen labels stay clear', () => {
  const { drawn, guideLabels } = drawTestMap({
    SANCTUARIES: [{ x: 40, z: 0 }],
    corB: true, COR_AT: { x: 10, z: 0 },           // right next to the elk chevron
    TANNX: { at: [0, -4000] },                     // kilometres off the top edge
    FERRYRUN: { st: { x: 440, z: 0 } },            // near the right edge
  });
  const texts = drawn.map(d => d.text);
  assert.ok(!texts.includes('ICA To Go · Qstar'), 'off-screen landmark must not draw a phantom label');
  assert.ok(guideLabels, 'guide overlay receives the shared label round');
  for (const d of drawn) {
    if (d.text.endsWith('m') || d.text.endsWith('km')) continue;   // scale bar
    assert.ok(d.x >= 0 && d.x + d.w <= 300, `label "${d.text}" fits horizontally: ${JSON.stringify(d)}`);
    assert.ok(d.y >= 12 && d.y <= 288, `label "${d.text}" fits vertically: ${JSON.stringify(d)}`);
  }
});

test('maps: place names are written sharp at any zoom and never on top of each other', () => {
  const names = [
    { n: 'Hjärtsvik', x: 60, z: 200, t: 'TERRTX' }, { n: 'Bollstad', x: 70, z: 205, t: 'TRAKTTX' },
    { n: 'Haga', x: 75, z: 200, t: 'BEBTX' }, { n: 'Bollstad', x: 70, z: 260, t: 'BEBTX' },
    { n: 'Långt bort', x: 4000, z: 0, t: 'TRAKTTX' }, { n: 'Coronetudden', x: -190, z: -200, t: 'TERRTX' },
  ];
  for (const [big, clientWidth] of [[true, 300], [false, 100]]) {
    const { drawn } = drawTestMap({ big, clientWidth, names, corB: true, COR_AT: { x: -200, z: -200 } });
    const texts = drawn.map(d => d.text), k = 300 / clientWidth;
    assert.equal(texts.filter(t => t === 'Bollstad').length, 1, 'the village wins its spot, and is written once');
    assert.ok(!texts.includes('Långt bort'), 'names outside the map are left out');
    const words = drawn.filter(d => !/ (k?m)$/.test(d.text));
    for (const d of words) assert.ok(d.h / k >= 9 && d.h / k <= 13, `${d.text} is ${d.h / k} px high on the screen`);
    words.forEach((d, i) => words.slice(i + 1).forEach(e => assert.ok(!hit(boxOf(d), boxOf(e)), `${d.text} covers ${e.text}`)));
  }
});

test('maps: no name is written over the icon of a place', () => {
  const places = { COR_AT: { x: -200, z: -200 }, ferry: { x: 120, z: 200 }, shop: { x: 160, z: -160 }, stones: { x: -120, z: 260 } };
  const names = Object.values(places).map((p, i) => ({ n: 'Namnet' + i, ...p, t: 'TRAKTTX' }));
  for (const [big, clientWidth] of [[true, 300], [false, 100]]) {
    const { drawn } = drawTestMap({ big, clientWidth, names, corB: true, COR_AT: places.COR_AT, FERRYRUN: { st: places.ferry },
      TANNX: { at: [places.shop.x, places.shop.z] }, SANCTUARIES: [places.stones] });
    const k = 300 / clientWidth, at = v => 150 + v / 3;
    for (const d of drawn) for (const [id, p] of Object.entries(places))
      assert.ok(!hit(boxOf(d), [at(p.x) - 4 * k, at(p.z) - 2 * k, at(p.x) + 4 * k, at(p.z) + 2 * k]), `${d.text} covers ${id} on the ${big ? 'big' : 'small'} map`);
  }
});

test('labels: a click on a name finds the icon it belongs to', () => {
  const ctx = MAP_LABELS.open(200, 300, 1), p = place(ctx, 'Coronetracet', 50, 50);
  assert.deepEqual({ ...MAP_LABELS.hit(ctx, p.x + 40, p.y).at }, { x: 50, y: 50 });
  assert.equal(MAP_LABELS.hit(ctx, p.x + 40, p.y + 30), null);
});

test('minimap: the arrow labels at the edge keep off the elk, each other and the place names', () => {
  const { drawn } = drawTestMap({
    big: false, clientWidth: 100, H: 480, names: [{ n: 'Hjärtstorp', x: -250, z: 60, t: 'TRAKTTX' }],
    APPLES: [{ x: -3000, z: 1100, got: false }],
    FARMX: { minimap: (P, mx, big, W, H, ex, ez, k, round) =>
      edgeArrow(mx, W, H, k, ...P(-3000, 1000), 'Traktor 3,0 km', '#2f8f3a', round) },
  });
  const elk = [150 - 24, 240 - 24, 150 + 24, 240 + 24];
  const words = drawn.filter(d => d.text);
  assert.ok(words.some(d => /Traktor/.test(d.text)) && words.some(d => /🍎/.test(d.text)));
  for (const d of words) assert.ok(!hit(boxOf(d), elk), `${d.text} covers the elk's arrow`);
  words.forEach((d, i) => words.slice(i + 1).forEach(e => assert.ok(!hit(boxOf(d), boxOf(e)), `${d.text} covers ${e.text}`)));
});

test('minimap: the arrow of the elk is easy to see on the small map', () => {
  const { lines } = drawTestMap({ big: false, clientWidth: 100 });   // 3 canvas pixels per screen pixel
  const s = Math.max(...lines.map(p => p[1])) / 3;
  assert.ok(s >= 5, `it reaches ${s.toFixed(1)} px from its middle on the screen`);
});
