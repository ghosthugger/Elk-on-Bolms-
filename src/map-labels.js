// One placement helper for the labels drawn on the minimap and the big map: a
// label must fit inside the panel and must not cover a marker, the player
// chevron or an earlier label.  The big map already did this for its own
// landmark labels (src/guide.js); this is the shared version (rule 16).
const MAP_LABELS = (() => {
  // Start a label round for one map drawing: W/H in canvas pixels, k is canvas
  // pixels per screen pixel, avoid lists markers to keep labels off
  // ({ x, y, r } in canvas pixels, the player chevron for instance).
  function open(W, H, k, avoid = []) {
    return { W, H, k, placed: [], avoid: avoid.slice() };
  }
  // Register a drawn icon (a pin, a dot, a tractor) that labels must not cover.
  // x, y, r are in canvas pixels.
  function marker(ctx, x, y, r) {
    ctx.avoid.push({ x, y, r });
  }
  const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const free = (ctx, box) => !ctx.placed.some(p => overlaps(box, p)) &&
    !ctx.avoid.some(m => overlaps(box, { left: m.x - m.r, right: m.x + m.r, top: m.y - m.r, bottom: m.y + m.r }));
  // Try to the right of the point (x, y), then to the left of it.  Returns the
  // { x, y } to draw the text at with textAlign 'left' and textBaseline
  // 'middle', or null when there is no room anywhere: then the label is
  // skipped rather than drawn over something or cut by the panel edge.
  function place(mx, text, x, y, ctx, gap = 8, dy = 4) {
    if (x < 0 || x > ctx.W || y < 0 || y > ctx.H) return null;
    const k = ctx.k, w = mx.measureText(text).width, h = 12 * k, pad = 2 * k;
    const ty = Math.max(h, Math.min(ctx.H - h, y + dy * k));
    for (const left of [x + gap * k, x - gap * k - w]) {
      const box = { left, right: left + w, top: ty - h / 2 - k, bottom: ty + h / 2 + k };
      if (box.left < pad || box.right > ctx.W - pad) continue;
      if (!free(ctx, box)) continue;
      box.at = { x, y };
      ctx.placed.push(box);
      return { x: left, y: ty };
    }
    return null;
  }
  // The label written over (x, y), or null.  Its at is the icon it belongs to; a place name has none.
  const hit = (ctx, x, y) => ctx.placed.find(b => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom) || null;
  // A line of text centred on (x, y), or on the first of the heights ys that is free.  Returns the y to draw at,
  // with textAlign 'center' and textBaseline 'middle', or null when there is no room.
  function centred(mx, text, x, ys, ctx, h = 12, pad = 2) {
    const k = ctx.k, w = mx.measureText(text).width / 2 + pad * k;
    if (x - w < 0 || x + w > ctx.W) return null;
    for (const y of ys) {
      const box = { left: x - w, right: x + w, top: y - h * k / 2, bottom: y + h * k / 2 };
      if (box.top < 0 || box.bottom > ctx.H || !free(ctx, box)) continue;
      ctx.placed.push(box);
      return y;
    }
    return null;
  }
  // Place names, villages before farms before fields and headlands.  They are written last, where there is room.
  const RANK = { KYRKATX: 0, TRAKTTX: 1, BEBTX: 2, TERRTX: 3 };
  let ranked = null, rankedFrom = null;
  function names(mx, list, P, ctx) {
    if (rankedFrom !== list) {
      rankedFrom = list;
      ranked = list.filter(n => n.t in RANK).sort((a, b) => RANK[a.t] - RANK[b.t]);
    }
    const k = ctx.k, seen = new Set();
    mx.save();
    mx.textAlign = 'center'; mx.textBaseline = 'middle'; mx.lineJoin = 'round';
    mx.strokeStyle = '#14281ecc'; mx.lineWidth = 2.5 * k; mx.fillStyle = '#fffffa';
    let rank = -1;
    for (const n of ranked) {
      const [x, y] = P(n.x, n.z);
      if (x < 0 || y < 0 || x > ctx.W || y > ctx.H || seen.has(n.n)) continue;   // the same name is often both a village and a farm
      if (rank !== RANK[n.t]) { rank = RANK[n.t]; mx.font = `${rank < 2 ? 700 : 600} ${(rank < 2 ? 11 : 10) * k}px system-ui,sans-serif`; }
      const ty = centred(mx, n.n, x, [y, y - 13 * k, y + 13 * k], ctx, 14, 4);
      if (ty === null) continue;
      seen.add(n.n);
      mx.strokeText(n.n, x, ty); mx.fillText(n.n, x, ty);
    }
    mx.restore();
  }
  return { open, marker, place, centred, names, hit };
})();
