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
      if (ctx.placed.some(p => overlaps(box, p))) continue;
      if (ctx.avoid.some(m => overlaps(box, { left: m.x - m.r, right: m.x + m.r, top: m.y - m.r, bottom: m.y + m.r }))) continue;
      ctx.placed.push(box);
      return { x: left, y: ty };
    }
    return null;
  }
  return { open, marker, place };
})();
