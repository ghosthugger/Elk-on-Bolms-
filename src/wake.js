// The foam a motor boat leaves behind her: two spreading arms of a V and the churned water straight behind the stern.
// Used by the Coronet race and the Ryds 460. k scales it to the boat (1 = the Coronet).
const WAKE = (() => {
  const POINTS = 70, MAX = POINTS * 3 * 6;
  function create(ENG, k = 1) {
    const trail = [];
    let mesh = null, buf = null, n = 0;
    function put(p, c) { buf.set([p[0], 0.04, p[1], 0, 1, 0, c, c, c, 0, 0], n * 11); n++; }
    function band(off, wid) {
      for (let i = 0; i < trail.length - 1; i++) {
        const a = trail[i], c = trail[i + 1];
        if (a.v < 1 && c.v < 1) continue;
        const edges = w => {
          const rx = Math.cos(w.h), rz = -Math.sin(w.h), o = off(w) * k, half = wid(w) * k;
          return [[w.x + rx * (o - half), w.z + rz * (o - half)], [w.x + rx * (o + half), w.z + rz * (o + half)]];
        };
        const [a0, a1] = edges(a), [c0, c1] = edges(c);
        const fade = w => Math.max(0, 1 - w.t / 7) * Math.min(1, w.v / 6);
        const fa = fade(a), fc = fade(c), ca = 0.75 + 0.25 * fa, cc = 0.75 + 0.25 * fc;
        if (fa <= 0.01 && fc <= 0.01) continue;
        if (n + 6 > MAX) return;
        put(a0, ca); put(c0, cc); put(c1, cc); put(a0, ca); put(c1, cc); put(a1, ca);
      }
    }
    // The stern is at (x, z) now, heading h with speed v
    function add(x, z, h, v) {
      if (trail.length && Math.hypot(trail[0].x - x, trail[0].z - z) > 30) trail.length = 0;
      trail.unshift({ x, z, h, v: Math.abs(v), t: 0 });
      if (trail.length > POINTS) trail.pop();
    }
    function age(dt) { for (const w of trail) w.t += dt; }
    function draw() {
      if (!trail.some(w => w.v >= 1 && w.t < 7)) return;
      mesh ??= ENG.dynMesh(MAX); buf ??= new Float32Array(MAX * 11);
      n = 0;
      for (const s of [-1, 1]) band(w => s * (1.3 + w.t * Math.min(1, w.v / 8) * 2.4), w => 0.35 + w.t * 0.25);
      band(() => 0, w => 0.8 + w.t * 0.35 * Math.min(1, w.v / 8));
      ENG.updateMesh(mesh, buf, n);
      if (!n) return;
      ENG.setCull(false);
      ENG.draw(mesh, M4.id(), 5, 0.3);
      ENG.setCull(true);
    }
    return { add, age, draw, clear() { trail.length = 0; } };
  }
  return { create };
})();
