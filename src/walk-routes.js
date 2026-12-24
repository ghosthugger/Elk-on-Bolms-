// The way round the houses for people on foot or on a bike: createWalkRoutes(boxes)(x0, z0, x1, z1) gives the points to
// walk to in turn, the last one being the goal. boxes are the building colliders. With nothing in the way that is one point.
function createWalkRoutes(boxes) {
  'use strict';
  const PAD = 0.15, CORNER = 0.35, REACH = 30;   // metres outside the colliders (which reach 0.75 m outside the walls)

  // Does the line from a to b cut through box q? (clipping the line in the box's own frame)
  function cuts(q, a, b) {
    const ax = a[0] - q.x, az = a[1] - q.z, bx = b[0] - q.x, bz = b[1] - q.z;
    const from = [ax * q.c + az * q.s, az * q.c - ax * q.s], to = [bx * q.c + bz * q.s, bz * q.c - bx * q.s];
    const half = [q.hw + PAD, q.hd + PAD];
    let t0 = 0, t1 = 1;
    for (const k of [0, 1]) {
      const d = to[k] - from[k];
      if (Math.abs(d) < 1e-9) { if (Math.abs(from[k]) >= half[k]) return false; continue; }
      const u = (-half[k] - from[k]) / d, v = (half[k] - from[k]) / d;
      t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
    }
    return t1 - t0 > 1e-6;
  }
  const corners = q => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => {
    const u = i * (q.hw + CORNER), v = j * (q.hd + CORNER);
    return [q.x + u * q.c - v * q.s, q.z + u * q.s + v * q.c];
  });
  const outside = (x, z) => { const p = SOLID.pushOut(boxes, x, z, CORNER); return SOLID.inside(boxes, p[0], p[1], PAD) ? [x, z] : p; };

  return function route(x0, z0, x1, z1) {
    const start = outside(x0, z0), goal = outside(x1, z1), L = Math.hypot(goal[0] - start[0], goal[1] - start[1]);
    // the houses near the straight line
    const near = boxes.filter(q => {
      const R = Math.hypot(q.hw, q.hd) + REACH, dx = q.x - start[0], dz = q.z - start[1];
      const t = L ? Math.max(0, Math.min(1, (dx * (goal[0] - start[0]) + dz * (goal[1] - start[1])) / (L * L))) : 0;
      return Math.hypot(dx - t * (goal[0] - start[0]), dz - t * (goal[1] - start[1])) < R;
    });
    const clear = (a, b) => !near.some(q => cuts(q, a, b));
    const first = start[0] === x0 && start[1] === z0 ? [] : [start];   // out from the wall first
    if (clear(start, goal)) return [...first, goal];
    // the shortest way from corner to corner (Dijkstra)
    const P = [start, ...near.flatMap(corners).filter(p => !SOLID.inside(boxes, p[0], p[1], PAD)), goal], end = P.length - 1;
    const dist = P.map(() => Infinity), prev = P.map(() => -1), done = P.map(() => false);
    dist[0] = 0;
    for (;;) {
      let i = -1;
      for (let k = 0; k <= end; k++) if (!done[k] && dist[k] < (i < 0 ? Infinity : dist[i])) i = k;
      if (i < 0) return [...first, goal];   // no way round: straight on, as before
      if (i === end) break;
      done[i] = true;
      for (let k = 1; k <= end; k++) {
        const d = dist[i] + Math.hypot(P[k][0] - P[i][0], P[k][1] - P[i][1]);
        if (!done[k] && d < dist[k] && clear(P[i], P[k])) { dist[k] = d; prev[k] = i; }
      }
    }
    const way = [];
    for (let i = end; i > 0; i = prev[i]) way.unshift(P[i]);
    return [...first, ...way];
  };
}
