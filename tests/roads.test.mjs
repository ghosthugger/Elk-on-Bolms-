// The road graph the police cruisers drive on (src/roads.js): roads become waypoints, nearby roads are
// joined unless water is in the way, and every waypoint points along the shortest road to the target.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, shutdown } from './harness.mjs';

let g;
before(async () => { g = await openGame(); });
after(async () => { if (g) await g.close(); await shutdown(); });

test('roads: cruisers are routed along the shortest road, and not across water', async () => {
  const r = await g.page.evaluate(() => {
    // A main road along x and a side road that starts 6 m from its west end. A third road
    // starts 6 m past the east end, and a fourth ends 6 m from the third but across a lake.
    const roads = [
      { p: [[0, 0], [100, 0]], w: 5 },
      { p: [[0, 6], [0, 100]], w: 4 },
      { p: [[106, 0], [200, 0]], w: 4 },
      { p: [[160, 6], [160, 80]], w: 4 },
    ];
    const ground = (x, z) => (x > 150 && x < 170 && z > 1 && z < 5 ? -2 : 1);
    const gr = ROADS.graph(roads, ground);
    const walk = (x, z) => {
      let i = gr.nearest(x, z), path = [i];
      for (let k = 0; k < 200 && gr.nextHop[i] !== i && gr.nextHop[i] >= 0; k++) path.push(i = gr.nextHop[i]);
      return { end: gr.nodes[i], ok: gr.nextHop[i] === i, len: gr.distToTarget[path[0]] };
    };
    gr.route(0, 100);
    const fromEast = walk(200, 0);
    const fromLakeRoad = walk(160, 80);
    const before = gr.targetNode;
    gr.route(2, 99); // a small move keeps the routes
    const kept = gr.targetNode === before;
    gr.resetTarget();
    return { n: gr.nodes.length, fromEast, fromLakeRoad, kept, after: gr.targetNode,
      empty: ROADS.graph([], ground).nodes.length };
  });
  assert.ok(r.n > 10, `${r.n} waypoints`);
  assert.ok(r.fromEast.ok, 'the far end of the third road reaches the target over the 6 m gap');
  assert.equal(Math.round(r.fromEast.end.x), 0); assert.equal(Math.round(r.fromEast.end.z), 100);
  assert.ok(Math.abs(r.fromEast.len - 300) < 8, `road distance ${r.fromEast.len}`);
  assert.equal(r.fromLakeRoad.ok, false, 'the road across the lake is not joined');
  assert.equal(r.kept, true, 'routes are kept when the target moves a little');
  assert.equal(r.after, -1);
  assert.equal(r.empty, 0);
});
