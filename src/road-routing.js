// One waypoint graph and cached destination per router. Node indices are stable
// for its lifetime; the destination points to itself and unreachable hops are -1.
function createRoadRouting(roads, safeH) {
  'use strict';
  const { dist2 } = WORLD_SERVICES;
  const roadNodes = [];
  let roadTargetNode = -1;
  let roadTargetX = 1e9, roadTargetZ = 1e9;

  function buildRoadGraph() {
    if (!Array.isArray(roads)) return;

    const MERGE_DIST = 3.5;
    const LINK_DIST = 10.0;
    const MAX_SEG = 14.0;

    function addOrMergeNode(x, z, w) {
      if (!Number.isFinite(x) || !Number.isFinite(z)) return -1;
      for (let i = 0; i < roadNodes.length; i++) {
        const n = roadNodes[i];
        if (dist2(n.x, n.z, x, z) <= MERGE_DIST * MERGE_DIST) {
          if (w > n.w) n.w = w;
          return i;
        }
      }
      const idx = roadNodes.length;
      roadNodes.push({ x, z, w: w || 4.5, edges: [] });
      return idx;
    }

    function addEdge(a, b) {
      if (a < 0 || b < 0 || a === b) return;
      const na = roadNodes[a];
      const nb = roadNodes[b];
      const d = Math.hypot(nb.x - na.x, nb.z - na.z);
      if (d < 0.01) return;
      if (!na.edges.some((e) => e.to === b)) na.edges.push({ to: b, dist: d });
      if (!nb.edges.some((e) => e.to === a)) nb.edges.push({ to: a, dist: d });
    }

    for (let r = 0; r < roads.length; r++) {
      const road = roads[r];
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
          if (prevIdx >= 0 && idx >= 0 && idx !== prevIdx) {
            addEdge(prevIdx, idx);
          }
          prevIdx = idx;
        }
      }
    }

    // Link nearby intersections within 10m across different roads or branches
    const link2 = LINK_DIST * LINK_DIST;
    for (let i = 0; i < roadNodes.length; i++) {
      const a = roadNodes[i];
      for (let j = i + 1; j < roadNodes.length; j++) {
        const b = roadNodes[j];
        if (dist2(a.x, a.z, b.x, b.z) <= link2) {
          const mx = (a.x + b.x) * 0.5;
          const mz = (a.z + b.z) * 0.5;
          if (safeH(mx, mz) > 0.15) {
            addEdge(i, j);
          }
        }
      }
    }

  }

  buildRoadGraph();
  const roadNextHop = new Int32Array(roadNodes.length);
  const roadDistToTarget = new Float32Array(roadNodes.length);
  function reset() {
    roadTargetNode = -1;
    roadTargetX = roadTargetZ = 1e9;
    roadNextHop.fill(-1);
    roadDistToTarget.fill(1e9);
  }
  reset();

  function nearestRoadNode(x, z, requireDry = true) {
    let best = -1;
    let bestD2 = Infinity;
    for (let i = 0; i < roadNodes.length; i++) {
      const n = roadNodes[i];
      if (requireDry && safeH(n.x, n.z) < 0.2) continue;
      const d2 = dist2(x, z, n.x, n.z);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
    return best;
  }

  function updateRoadRouting(tx, tz) {
    const N = roadNodes.length;
    if (N === 0) return;
    if (dist2(tx, tz, roadTargetX, roadTargetZ) < 64 && roadTargetNode >= 0) return;

    const target = nearestRoadNode(tx, tz, true);
    if (target < 0) return;

    roadTargetX = tx;
    roadTargetZ = tz;
    if (target === roadTargetNode) return;
    roadTargetNode = target;

    // Reverse Dijkstra from target so roadNextHop[u] gives the optimal next step toward target
    const dist = roadDistToTarget;
    const nextHop = roadNextHop;
    const visited = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      dist[i] = 1e9;
      nextHop[i] = -1;
    }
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

      const edges = roadNodes[u].edges;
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

  return {
    nodes: roadNodes, nearest: nearestRoadNode, routeTo: updateRoadRouting, reset,
    get target() { return roadTargetNode; },
    nextHop: i => roadNextHop[i],
    distance: i => roadDistToTarget[i],
  };
}
