// Ladcasinot seen from the road: when it is open the CASINO sign is up over the door, and now and then a few villagers
// walk over from the road and go in. It opens for a while on its own, and always when the elk goes in.
const CASINONIGHT = (() => {
  const CYCLE = 480, OPENS = 90, CLOSES = 330;   // seconds: open for four minutes out of eight
  const AFTER_ELK = 180;                         // and for three minutes after the elk has been in
  // The villagers who come (also drawn inside by src/casino-stable.js)
  const LOOKS = [
    { shirt: [0.72, 0.5, 0.16], trousers: [0.24, 0.27, 0.36], hair: [0.36, 0.25, 0.16], hairStyle: 'short' },
    { female: true, shirt: [0.2, 0.42, 0.46], trousers: [0.2, 0.2, 0.24], hair: [0.5, 0.33, 0.2], hairStyle: 'long' },
    { shirt: [0.4, 0.42, 0.36], trousers: [0.3, 0.25, 0.2], hair: [0.75, 0.74, 0.72], hairStyle: 'short', cap: [0.25, 0.3, 0.24] },
  ];
  const FONT = { C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'], A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'], I: ['111', '010', '010', '010', '010', '010', '111'],
    N: ['10001', '11001', '11001', '10101', '10011', '10011', '10001'], O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'] };

  function create(ENG, { door, footing, say }) {
    let t = 0, forced = 0, open = false, sign = null;
    const visitors = LOOKS.map((look, i) => ({ look, h: null, s: 0, wait: 6 + i * 26, last: 0, moving: false }));
    // They come from the road, side by side with nobody: each has a starting point of their own
    const paths = LOOKS.map((_, i) => {
      const along = [-7, 6, 11][i], out = [13, 12.5, 13.5][i];   // metres along the wall and out from it
      return [door.x - door.ux * out - door.uz * along, door.z - door.uz * out + door.ux * along];
    });
    const spot = (v, i) => {
      const [x, z] = paths[i], tx = door.x - door.ux * 0.7, tz = door.z - door.uz * 0.7, L = Math.hypot(tx - x, tz - z);
      const f = Math.min(1, v.s / L);
      return { x: x + (tx - x) * f, z: z + (tz - z) * f, h: Math.atan2(tx - x, tz - z), L };
    };
    // Half of the sign's height above the door, where the wall still reaches
    function buildSign() {
      const g = new Geo(), px = 0.092, w = 3.5, h = 0.98, bulbs = [];
      g.mat = ENG.MAT.WOOD; g.box(M4.T(0, 0, 0), w, h, 0.07, [0.13, 0.05, 0.04]); g.mat = -1;
      for (const s of [-1, 1]) { g.box(M4.T(0, s * h / 2, 0.02), w + 0.08, 0.07, 0.1, [0.85, 0.62, 0.2]); g.box(M4.T(s * w / 2, 0, 0.02), 0.07, h, 0.1, [0.85, 0.62, 0.2]); }
      const letters = new Geo(), text = 'CASINO';
      let x = -[...text].reduce((n, c) => n + FONT[c][0].length + 1, -1) * px / 2;
      for (const c of text) {
        FONT[c].forEach((row, j) => [...row].forEach((on, i) => { if (+on) letters.box(M4.T(x + (i + 0.5) * px, (3 - j) * px, 0.055), px, px, 0.05, [1, 0.85, 0.42]); }));
        x += (FONT[c][0].length + 1) * px;
      }
      for (let k = 0; k < 15; k++) for (const s of [-1, 1]) bulbs.push([-w / 2 + k * w / 14, s * h / 2, 0.09]);
      for (const s of [-1, 1]) for (const y of [-0.17, 0.17]) bulbs.push([s * w / 2, y, 0.09]);
      return { board: ENG.mesh(g), letters: ENG.mesh(letters), bulbs };
    }
    const base = M4.ch(M4.T(door.x, footing(door.x, door.z) + 3.78, door.z), M4.RY(door.h + Math.PI), M4.T(0, 0, 0.12));

    function update(dt, elk, worldSeconds) {
      t += dt;
      forced = Math.max(0, forced - dt);
      const phase = (worldSeconds ?? t) % CYCLE;
      const now = forced > 0 || (phase >= OPENS && phase < CLOSES);
      const near = Math.hypot(elk.x - door.x, elk.z - door.z);
      if (now !== open) {
        open = now;
        visitors.forEach((v, i) => { v.wait = open ? 6 + i * 26 : 2 + i * 5; });
        if (open && near < 45) say('Skylten tänds på långladan: Ladcasinot har öppnat!', 3200);
      }
      visitors.forEach((v, i) => {
        v.moving = false;
        if ((v.wait -= dt) > 0) return;
        const p = spot(v, i), dir = open ? 1 : -1;
        if (open ? v.s >= p.L : v.s <= 0) return;
        // wait politely if the elk is in the way
        const dx = elk.x - p.x, dz = elk.z - p.z;
        if (Math.hypot(dx, dz) < 2.2 && dir * (dx * Math.sin(p.h) + dz * Math.cos(p.h)) > 0) return;
        v.moving = true;
        v.s = Math.max(0, Math.min(p.L, v.s + dir * 1.25 * dt));
      });
    }
    const outside = (v, i) => v.s > 0.01 && v.s < spot(v, i).L - 0.01;
    let lit = false;   // the intro film shows the sign without opening the casino
    function draw(eye, shadow) {
      const dist = Math.hypot(eye[0] - door.x, eye[2] - door.z);
      if ((open || lit) && dist < (shadow ? 90 : 420)) {
        sign ??= buildSign();
        ENG.draw(sign.board, base);
        ENG.draw(sign.letters, base, 5);
        if (!shadow) for (const b of sign.bulbs) { const p = tp(base, b); ENG.glow(p[0], p[1], p[2], 0.15, 0.95, 0.7, 0.3); }
      }
      if (dist > (shadow ? 60 : 170)) return;
      visitors.forEach((v, i) => {
        if (!outside(v, i)) return;
        const p = spot(v, i), d = Math.hypot(eye[0] - p.x, eye[2] - p.z);
        v.h ??= HUMAN.make(v.look);
        if (!shadow) {
          const now = performance.now() / 1000;
          HUMAN.update(v.h, { dt: Math.min(0.1, now - v.last), clip: v.moving ? 'walk' : 'idle', speed: 1.2 });
          v.last = now;
        }
        HUMAN.draw(v.h, M4.ch(M4.T(p.x, footing(p.x, p.z), p.z), M4.RY(open ? p.h : p.h + Math.PI)), d, shadow);
      });
    }
    function reset() {
      t = forced = 0; open = false;
      visitors.forEach((v, i) => { v.s = 0; v.wait = 6 + i * 26; v.moving = false; });
    }
    return { update, draw, reset,
      showSign(on) { lit = on; },
      get open() { return open; },
      get inside() { return visitors.filter((v, i) => v.s >= spot(v, i).L).length; },
      get walking() { return visitors.filter(outside).length; },
      // the elk goes in: light the sign if it is off, and keep it on for a while afterwards
      welcome() { forced = AFTER_ELK; if (!open) { open = true; visitors.forEach((v, i) => { v.wait = 6 + i * 26; }); } } };
  }
  return { create, LOOKS };
})();
