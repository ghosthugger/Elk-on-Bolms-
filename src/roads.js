// ============================================================================
//  The Elk of Bolmsö — Road graph and route finding
//  Defines global: ROADS
//
//  ROADS.graph(roads, groundH) turns the world's road polylines into a graph
//  of waypoints and finds the shortest way along it to a target. The police
//  cruisers use it to drive along the roads towards the elk.
// ============================================================================

const ROADS = (() => {
  'use strict';

  const MERGE_DIST = 3.5; // waypoints closer than this become one
  const LINK_DIST = 10.0; // waypoints this close on different roads are joined
  const MAX_SEG = 14.0; // longest straight piece between two waypoints
  const RETARGET_DIST2 = 64; // the target must move 8 m before routes are rebuilt

  const dist2 = (ax, az, bx, bz) => {
    const dx = ax - bx, dz = az - bz;
    return dx * dx + dz * dz;
  };

  // roads: [{ p: [[x, z], ...], w }]. groundH(x, z) gives the ground height,
  // which is below 0 in water.
  function graph(roads, groundH) {
    const safeH = (x, z) => {
      if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
      const y = groundH(x, z);
      return Number.isFinite(y) ? y : 0;
    };

    const nodes = []; // [{ x, z, w, edges: [{ to, dist }] }]

    function addOrMergeNode(x, z, w) {
      if (!Number.isFinite(x) || !Number.isFinite(z)) return -1;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (dist2(n.x, n.z, x, z) <= MERGE_DIST * MERGE_DIST) {
          if (w > n.w) n.w = w;
          return i;
        }
      }
      nodes.push({ x, z, w: w || 4.5, edges: [] });
      return nodes.length - 1;
    }

    function addEdge(a, b) {
      if (a < 0 || b < 0 || a === b) return;
      const na = nodes[a];
      const nb = nodes[b];
      const d = Math.hypot(nb.x - na.x, nb.z - na.z);
      if (d < 0.01) return;
      if (!na.edges.some((e) => e.to === b)) na.edges.push({ to: b, dist: d });
      if (!nb.edges.some((e) => e.to === a)) nb.edges.push({ to: a, dist: d });
    }

    const list = Array.isArray(roads) ? roads : [];
    for (let r = 0; r < list.length; r++) {
      const road = list[r];
      if (!road || !Array.isArray(road.p) || road.p.length < 2) continue;
      const w = road.w || 4.5;
      let prevIdx = -1;

      for (let i = 0; i < road.p.length - 1; i++) {
        const p0 = road.p[i];
        const p1 = road.p[i + 1];
        if (!p0 || !p1) continue;
        const segLen = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
        const steps = Math.max(1, Math.ceil(segLen / MAX_SEG));

        for (let s = 0; s <= steps; s++) {
          if (i > 0 && s === 0) continue;
          const t = s / steps;
          const px = p0[0] + (p1[0] - p0[0]) * t;
          const pz = p0[1] + (p1[1] - p0[1]) * t;
          const idx = addOrMergeNode(px, pz, w);
          if (prevIdx >= 0 && idx >= 0 && idx !== prevIdx) addEdge(prevIdx, idx);
          prevIdx = idx;
        }
      }
    }

    // Join nearby waypoints across different roads or branches, unless the
    // gap between them is water
    const link2 = LINK_DIST * LINK_DIST;
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        if (dist2(a.x, a.z, b.x, b.z) <= link2) {
          if (safeH((a.x + b.x) * 0.5, (a.z + b.z) * 0.5) > 0.15) addEdge(i, j);
        }
      }
    }

    const g = {
      nodes,
      // nextHop[i] is the next waypoint from i towards the target, -1 if none
      nextHop: new Int32Array(nodes.length).fill(-1),
      // distToTarget[i] is the road distance from i to the target, 1e9 if none
      distToTarget: new Float32Array(nodes.length).fill(1e9),
      targetNode: -1,
      targetX: 1e9,
      targetZ: 1e9,
      nearest,
      route,
      resetTarget,
    };

    function nearest(x, z, requireDry = true) {
      let best = -1;
      let bestD2 = Infinity;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (requireDry && safeH(n.x, n.z) < 0.2) continue;
        const d2 = dist2(x, z, n.x, n.z);
        if (d2 < bestD2) {
          bestD2 = d2;
          best = i;
        }
      }
      return best;
    }

    // Point every waypoint towards (tx, tz)
    function route(tx, tz) {
      const N = nodes.length;
      if (N === 0) return;
      if (dist2(tx, tz, g.targetX, g.targetZ) < RETARGET_DIST2 && g.targetNode >= 0) return;

      const target = nearest(tx, tz, true);
      if (target < 0) return;

      g.targetX = tx;
      g.targetZ = tz;
      if (target === g.targetNode) return;
      g.targetNode = target;

      // Dijkstra outwards from the target, so nextHop[u] is the best step towards it
      const dist = g.distToTarget;
      const nextHop = g.nextHop;
      const visited = new Uint8Array(N);
      dist.fill(1e9);
      nextHop.fill(-1);
      dist[target] = 0;
      nextHop[target] = target;

      for (let iter = 0; iter < N; iter++) {
        let u = -1;
        let best = 1e9;
        for (let i = 0; i < N; i++) {
          if (!visited[i] && dist[i] < best) {
            best = dist[i];
            u = i;
          }
        }
        if (u < 0) break;
        visited[u] = 1;

        const edges = nodes[u].edges;
        for (let k = 0; k < edges.length; k++) {
          const v = edges[k].to;
          if (visited[v]) continue;
          const nd = best + edges[k].dist;
          if (nd < dist[v]) {
            dist[v] = nd;
            nextHop[v] = u;
          }
        }
      }
    }

    // Forget the target, so the next route() call rebuilds the routes
    function resetTarget() {
      g.targetNode = -1;
      g.targetX = 1e9;
      g.targetZ = 1e9;
    }

    return g;
  }

  return { graph };
})();
