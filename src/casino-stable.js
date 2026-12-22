// The inside of Ladcasinot: the old stable in Urban's long barn, drawn with the game engine. Horse boxes full of
// tools and lawn mowers stand on both sides of the aisle. The roulette wheel is an old bicycle wheel, the cards are
// dealt on the door of a horse box, and the music comes from a phone somebody left on a hay bale.
// Built the first time the elk goes in. src/casino.js owns the rules and the buttons and tells this scene what to show.
const CASINOSTABLE = (() => {
  // order: the numbers round the wheel; red(n): is it a red one (the others are green, and 0 is the valve)
  function create(ENG, { order, red }) {
    const O = [5000, 0, 5000];                 // drawn on its own, away from the island
    const W = 10.4, D = 9.4, H = 3.3;          // x to the right, z towards the entrance (road side), y up
    const AISLE = 2.4;                         // the horse boxes begin this far from the middle
    const { T: MT, RX, RY, RZ, S, ch } = M4;
    const tau = 2 * Math.PI, arc = tau / order.length;
    const at = (x, y, z) => MT(O[0] + x, O[1] + y, O[2] + z);
    const WHEEL = [0, 0.98, -2.45], DOOR = [-AISLE, 1.2, 0.05], PHONE = [1.25, 0.87, -2.75];
    const BOARD = [1.45, 1.78, -D / 2 + 0.06], SAFE = [-1.55, 0, -D / 2 + 0.42];
    const PLANK = [0.36, 0.25, 0.16], PLANK2 = [0.31, 0.21, 0.13], POST = [0.27, 0.18, 0.11], IRON = [0.09, 0.09, 0.1];
    const HAY = [0.72, 0.58, 0.27], STEEL = [0.62, 0.64, 0.66], ASH = [0.62, 0.47, 0.3];
    const RED = [0.72, 0.09, 0.07], GREEN = [0.06, 0.52, 0.17], RUBBER = [0.06, 0.06, 0.065];

    // ---------- the building: floor, walls, loft beams ----------
    function building(g) {
      g.mat = ENG.MAT.WOOD;
      for (let k = 0; k < 26; k++) g.box(at(-W / 2 + (k + 0.5) * W / 26, -0.03, 0), W / 26 - 0.012, 0.06, D, k % 3 ? [0.3, 0.23, 0.16] : [0.26, 0.2, 0.14]);
      const wall = (n, len, put) => { for (let k = 0; k < n; k++) put(-len / 2 + (k + 0.5) * len / n, len / n - 0.008, k % 2 ? PLANK : PLANK2); };
      wall(38, W, (x, w, c) => {
        g.box(at(x, H / 2, -D / 2), w, H, 0.05, c);
        if (Math.abs(x) > 1.02) g.box(at(x, H / 2, D / 2), w, H, 0.05, c);
        else g.box(at(x, (H + 2.75) / 2, D / 2), w, H - 2.75, 0.05, c);
      });
      wall(34, D, (z, w, c) => { for (const s of [-1, 1]) g.box(at(s * W / 2, H / 2, z), 0.05, H, w, c); });
      // the entrance door, closed behind you
      g.box(at(0, 1.37, D / 2 + 0.03), 2.0, 2.75, 0.05, [0.45, 0.12, 0.09]);
      g.box(at(0, H + 0.03, 0), W, 0.06, D, [0.24, 0.17, 0.11]);
      for (let z = -3.6; z < 4.5; z += 1.8) g.box(at(0, H - 0.13, z), W, 0.24, 0.18, POST);
      g.mat = -1;
    }

    // ---------- horse boxes ----------
    const BOX_Z = [[1.65, 4.68], [-1.5, 1.65], [-4.68, -1.5]];
    function boxDoor(g, m, w, h) {   // hinge side at x = 0, along +x, front towards +z
      g.mat = ENG.MAT.WOOD;
      const n = Math.round(w / 0.17);
      for (let k = 0; k < n; k++) g.box(ch(m, MT((k + 0.5) * w / n, h / 2 + 0.06, 0)), w / n - 0.008, h - 0.06, 0.04, k % 2 ? [0.43, 0.29, 0.17] : [0.39, 0.26, 0.15]);
      for (const y of [0.25, h - 0.18]) g.box(ch(m, MT(w / 2, y, 0.035)), w, 0.12, 0.035, POST);
      g.box(ch(m, MT(w / 2, h / 2 + 0.03, 0.035), RZ(Math.atan2(h - 0.45, w))), Math.hypot(w, h - 0.45) - 0.12, 0.11, 0.03, POST);
      g.mat = -1;
      for (const y of [0.25, h - 0.18]) g.box(ch(m, MT(0.2, y, 0.058)), 0.4, 0.045, 0.012, IRON);
      g.box(ch(m, MT(w - 0.08, h * 0.62, 0.06)), 0.16, 0.03, 0.04, IRON);
    }
    function boxes(g) {
      for (const s of [-1, 1]) {
        for (const z of [-4.64, -1.5, 1.65, 4.6]) {
          g.mat = ENG.MAT.WOOD;
          g.box(at(s * AISLE, H / 2, z), 0.17, H, 0.17, POST);
          if (Math.abs(z) < 4) for (let k = 0; k < 7; k++) g.box(at(s * (AISLE + W / 2) / 2, 0.12 + k * 0.21, z), W / 2 - AISLE, 0.2, 0.05, k % 2 ? PLANK : PLANK2);
          g.mat = -1;
        }
        BOX_Z.forEach(([z0, z1], i) => {
          const w = z1 - z0, dw = 1.25, mid = (z0 + z1) / 2, side = (w - dw) / 2;
          g.mat = ENG.MAT.WOOD;
          // low enough to look over; the dealer's box is a plank higher
          const planks = s < 0 && i === 1 ? 5 : 4, top = planks * 0.2 + 0.03;
          for (const c of [z0 + side / 2, z1 - side / 2]) {
            for (let k = 0; k < planks; k++) g.box(at(s * AISLE, 0.11 + k * 0.2, c), 0.05, 0.19, side, k % 2 ? [0.41, 0.28, 0.17] : [0.36, 0.25, 0.15]);
            g.box(at(s * AISLE, top, c), 0.11, 0.06, side, POST);
          }
          g.mat = -1;
          // iron bars are left on the boxes at the back
          if (i === 2) for (const c of [z0 + side / 2, z1 - side / 2]) {
            for (let k = 0; k < 6; k++) g.box(at(s * AISLE, 1.36, c - side / 2 + (k + 0.5) * side / 6), 0.018, 1.0, 0.018, IRON);
            g.box(at(s * AISLE, 1.86, c), 0.04, 0.04, side, IRON);
          }
          const open = i === 0 ? 1.75 : s > 0 && i === 1 ? 0.95 : 0;   // a couple of them no longer shut
          const hinge = s < 0 ? ch(at(-AISLE, 0, mid + dw / 2), RY(Math.PI / 2 - (i ? 0 : open))) : ch(at(AISLE, 0, mid - dw / 2), RY(-Math.PI / 2 + open));
          boxDoor(g, hinge, dw, planks === 5 ? 1.12 : 0.86);
          // straw on the floor
          for (let k = 0; k < 26; k++) {
            const a = k * 2.4, r = 0.25 + (k * 37 % 11) * 0.1;
            g.box(ch(at(s * 3.8 + Math.cos(a) * r, 0.012 + k * 0.0006, mid + Math.sin(a) * r), RY(k * 1.7)), 0.34, 0.012, 0.03, k % 2 ? HAY : [0.62, 0.49, 0.22]);
          }
        });
      }
    }

    // ---------- everything that has ended up in the boxes since the horses left ----------
    const tyre = (g, m, r, w, hub) => {   // axle along x
      g.cyl(ch(m, MT(-w / 2, 0, 0), RZ(-Math.PI / 2)), r, r, w, 18, RUBBER);
      g.cyl(ch(m, MT(-w / 2, 0, 0), RZ(Math.PI / 2)), r * 0.98, r * 0.6, 0.004, 18, RUBBER);
      g.cyl(ch(m, MT(-w / 2 - 0.006, 0, 0), RZ(-Math.PI / 2)), r * 0.55, r * 0.55, w + 0.012, 14, hub);
      g.cyl(ch(m, MT(w / 2 + 0.006, 0, 0), RZ(Math.PI / 2)), r * 0.55, r * 0.55, w + 0.012, 14, hub);
    };
    function rideOnMower(g, m) {
      g.box(ch(m, MT(0, 0.55, 0.42)), 0.62, 0.36, 0.78, RED);
      g.box(ch(m, MT(0, 0.75, 0.38), RX(0.06)), 0.54, 0.08, 0.7, [0.62, 0.07, 0.06]);
      g.box(ch(m, MT(0, 0.55, 0.82)), 0.5, 0.2, 0.03, [0.1, 0.1, 0.1]);
      for (const s of [-1, 1]) g.box(ch(m, MT(s * 0.18, 0.6, 0.84)), 0.12, 0.08, 0.02, [0.95, 0.93, 0.8]);
      g.box(ch(m, MT(0, 0.42, -0.45)), 0.82, 0.2, 0.62, RED);
      g.box(ch(m, MT(0, 0.24, 0.05)), 1.06, 0.16, 0.7, [0.55, 0.07, 0.06]);
      g.box(ch(m, MT(0, 0.62, -0.42)), 0.42, 0.12, 0.42, [0.09, 0.09, 0.09]);
      g.box(ch(m, MT(0, 0.85, -0.62), RX(-0.15)), 0.42, 0.42, 0.09, [0.09, 0.09, 0.09]);
      g.cyl(ch(m, MT(0, 0.72, 0.1), RX(-0.5)), 0.02, 0.02, 0.36, 8, IRON);
      g.cyl(ch(m, MT(0, 1.02, -0.07), RX(-0.5)), 0.19, 0.19, 0.025, 18, IRON);
      for (const s of [-1, 1]) { tyre(g, ch(m, MT(s * 0.45, 0.25, -0.5)), 0.25, 0.2, STEEL); tyre(g, ch(m, MT(s * 0.4, 0.18, 0.62)), 0.18, 0.14, STEEL); }
    }
    function pushMower(g, m, col) {
      g.box(ch(m, MT(0, 0.2, 0)), 0.5, 0.14, 0.62, col);
      g.cyl(ch(m, MT(0, 0.27, 0.05)), 0.15, 0.13, 0.16, 14, [0.16, 0.16, 0.17]);
      g.cyl(ch(m, MT(0, 0.43, 0.05)), 0.09, 0.09, 0.03, 12, STEEL);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) tyre(g, ch(m, MT(sx * 0.28, 0.1, sz * 0.24)), 0.1, 0.05, [0.8, 0.8, 0.75]);
        g.cyl(ch(m, MT(sx * 0.2, 0.24, -0.28), RX(-0.72)), 0.013, 0.013, 1.05, 6, STEEL);
      }
      g.cyl(ch(m, MT(-0.21, 1.03, -0.97), RZ(-Math.PI / 2)), 0.018, 0.018, 0.42, 8, RUBBER);
    }
    // Long-handled tools, standing on the floor and leaning back against a wall (local -z)
    function tool(g, m, kind) {
      const L = ch(m, RX(-0.13));
      g.cyl(L, 0.016, 0.016, kind === 'spade' ? 1.15 : 1.5, 7, ASH);
      if (kind === 'spade') { g.box(ch(L, MT(0, 0.13, 0)), 0.2, 0.3, 0.015, STEEL); g.box(ch(L, MT(0, 1.16, 0)), 0.13, 0.03, 0.03, ASH); }
      const up = kind === 'broom' ? 0.03 : 1.5;
      if (kind === 'rake') { g.box(ch(L, MT(0, up, 0)), 0.46, 0.03, 0.03, IRON); for (let k = 0; k < 9; k++) g.box(ch(L, MT(-0.21 + k * 0.0525, up, 0.05)), 0.012, 0.012, 0.09, IRON); }
      if (kind === 'fork') { g.box(ch(L, MT(0, up, 0)), 0.2, 0.022, 0.022, STEEL); for (let k = 0; k < 4; k++) g.box(ch(L, MT(-0.09 + k * 0.06, up + 0.14, 0)), 0.012, 0.28, 0.012, STEEL); }
      if (kind === 'broom') { g.box(ch(L, MT(0, 0.12, 0)), 0.38, 0.05, 0.06, ASH); g.box(ch(L, MT(0, 0.05, 0)), 0.36, 0.1, 0.05, [0.12, 0.2, 0.12]); }
      if (kind === 'scythe') g.box(ch(L, MT(0.32, up, 0), RZ(-0.15)), 0.66, 0.05, 0.01, STEEL);
    }
    function barrow(g, m) {
      g.box(ch(m, MT(0, 0.5, 0)), 0.6, 0.05, 0.8, [0.14, 0.36, 0.2]);
      for (const s of [-1, 1]) {
        g.box(ch(m, MT(s * 0.33, 0.62, 0), RZ(-s * 0.25)), 0.03, 0.27, 0.84, [0.14, 0.36, 0.2]);
        g.box(ch(m, MT(0, 0.62, s * 0.42), RX(s * 0.25)), 0.66, 0.27, 0.03, [0.14, 0.36, 0.2]);
        g.box(ch(m, MT(s * 0.24, 0.44, -0.35)), 0.04, 0.04, 1.5, ASH);
        g.box(ch(m, MT(s * 0.24, 0.22, -0.3)), 0.03, 0.44, 0.03, IRON);
      }
      tyre(g, ch(m, MT(0, 0.2, 0.62)), 0.2, 0.09, STEEL);
      for (let k = 0; k < 9; k++) g.box(ch(m, MT(((k * 5) % 7 - 3) * 0.07, 0.6 + (k % 3) * 0.05, ((k * 3) % 7 - 3) * 0.09), RY(k * 1.3), RZ(0.3)), 0.36, 0.07, 0.07, [0.5, 0.36, 0.22]);
    }
    function hoop(g, m, r, thick, col, seg = 24) {   // a ring standing in the local yz plane
      for (let k = 0; k < seg; k++) g.box(ch(m, RX(k * tau / seg), MT(0, r, 0)), thick, thick, r * tau / seg * 1.06, col);
    }
    // The bicycle that gave up its front wheel for the roulette
    function donorBike(g, m) {
      const F = [0.1, 0.24, 0.45];
      const bar = (y0, z0, y1, z1, r = 0.017, c = F) => g.cyl(ch(m, MT(0, y0, z0), RX(Math.atan2(z1 - z0, y1 - y0))), r, r, Math.hypot(y1 - y0, z1 - z0), 8, c);
      hoop(g, ch(m, MT(0, 0.34, -0.5)), 0.32, 0.035, RUBBER);
      for (let k = 0; k < 10; k++) g.box(ch(m, MT(0, 0.34, -0.5), RX(k * tau / 20)), 0.004, 0.62, 0.004, STEEL);
      bar(0.34, -0.5, 0.3, -0.06); bar(0.34, -0.5, 0.8, -0.2); bar(0.3, -0.06, 0.88, -0.23); bar(0.3, -0.06, 0.72, 0.4); bar(0.8, -0.2, 0.86, 0.36); bar(0.98, 0.33, 0.36, 0.52, 0.014, STEEL);
      g.box(ch(m, MT(0, 0.91, -0.24)), 0.13, 0.05, 0.25, RUBBER);
      g.box(ch(m, MT(0, 0.99, 0.32)), 0.52, 0.025, 0.025, STEEL);
      g.cyl(ch(m, MT(0.03, 0.3, -0.06), RZ(-Math.PI / 2)), 0.09, 0.09, 0.01, 16, STEEL);
    }
    const can = (g, m, r, h, c) => { g.cyl(m, r, r, h, 14, c); g.cyl(ch(m, MT(0, h, 0)), r * 1.04, r * 1.04, 0.012, 14, STEEL); };
    const bale = (g, m) => {
      g.box(ch(m, MT(0, 0.2, 0)), 0.95, 0.4, 0.5, HAY);
      for (const s of [-1, 1]) g.box(ch(m, MT(s * 0.24, 0.2, 0)), 0.014, 0.41, 0.51, [0.75, 0.25, 0.12]);
      for (let k = 0; k < 22; k++) g.box(ch(m, MT(((k * 7) % 19 - 9) * 0.05, 0.402, ((k * 5) % 13 - 6) * 0.036), RY(k * 1.1)), 0.22, 0.008, 0.012, k % 2 ? [0.83, 0.69, 0.36] : [0.6, 0.47, 0.2]);
    };
    function junk(g) {
      // left, nearest the door: the ride-on mower and the rakes
      rideOnMower(g, ch(at(-3.35, 0, 3.1), RY(1.0)));
      ['rake', 'spade', 'fork', 'broom'].forEach((k, i) => tool(g, at(-4.85 + i * 0.62, 0, 1.95), k));
      // left, at the back: barrow with firewood, ladder, cans
      barrow(g, ch(at(-3.7, 0, -2.7), RY(0.9)));
      for (const s of [-1, 1]) g.box(ch(at(-W / 2 + 0.3, 1.25, -3.4 + s * 0.2), RZ(0.14)), 0.05, 2.5, 0.05, ASH);
      for (let k = 0; k < 8; k++) g.box(at(-W / 2 + 0.44 - k * 0.043, 0.25 + k * 0.29, -3.4), 0.03, 0.03, 0.4, ASH);
      can(g, at(-2.85, 0, -4.2), 0.14, 0.24, [0.85, 0.85, 0.82]); can(g, at(-3.2, 0, -4.3), 0.14, 0.24, [0.5, 0.12, 0.09]);
      can(g, at(-2.95, 0.25, -4.25), 0.1, 0.18, [0.2, 0.3, 0.5]);
      // right, nearest the door: two push mowers, a trimmer and a jerry can
      pushMower(g, ch(at(3.0, 0, 3.1), RY(-0.9)), [0.85, 0.36, 0.06]);
      pushMower(g, ch(at(4.2, 0, 2.6), RY(-2.0)), [0.12, 0.4, 0.2]);
      ['spade', 'scythe', 'rake'].forEach((k, i) => tool(g, at(2.95 + i * 0.75, 0, 1.95), k));
      g.box(at(4.7, 0.2, 3.4), 0.18, 0.38, 0.32, [0.68, 0.1, 0.06]); g.box(at(4.7, 0.42, 3.4), 0.03, 0.04, 0.2, [0.55, 0.08, 0.05]);
      // right, in the middle: a workbench with a vice and tools on the wall, and the one-wheeled bicycle
      g.mat = ENG.MAT.WOOD;
      g.box(at(W / 2 - 0.42, 0.88, 0.1), 0.7, 0.08, 2.3, [0.42, 0.3, 0.19]);
      for (const z of [-0.9, 1.1]) for (const x of [0.15, 0.7]) g.box(at(W / 2 - x, 0.43, z), 0.09, 0.86, 0.09, POST);
      g.box(at(W / 2 - 0.05, 1.75, 0.1), 0.04, 0.8, 2.1, [0.5, 0.38, 0.24]);
      g.mat = -1;
      g.box(at(W / 2 - 0.62, 0.99, 0.75), 0.22, 0.14, 0.14, [0.12, 0.3, 0.5]);
      g.box(at(W / 2 - 0.45, 1.0, -0.35), 0.24, 0.17, 0.5, [0.7, 0.1, 0.07]); g.box(at(W / 2 - 0.45, 1.11, -0.35), 0.03, 0.03, 0.26, IRON);
      for (let k = 0; k < 7; k++) {   // hammers, spanners and saws on their nails
        const z = -0.8 + k * 0.29, x = W / 2 - 0.09;
        if (k % 3 === 0) { g.box(at(x, 1.72, z), 0.025, 0.34, 0.03, ASH); g.box(at(x, 1.9, z), 0.035, 0.05, 0.14, IRON); }
        else if (k % 3 === 1) { g.box(at(x, 1.76, z), 0.012, 0.3 + (k % 2) * 0.08, 0.032, STEEL); g.box(at(x, 1.93, z), 0.014, 0.05, 0.06, STEEL); }
        else { g.box(ch(at(x, 1.72, z), RX(0.2)), 0.008, 0.4, 0.1, STEEL); g.box(ch(at(x, 1.95, z + 0.03), RX(0.2)), 0.03, 0.11, 0.12, [0.55, 0.2, 0.1]); }
      }
      donorBike(g, ch(at(3.35, 0, 0.15), RY(-2.75), RZ(0.12)));
      // right, at the back: spare tyres and sacks
      for (let k = 0; k < 3; k++) tyre(g, ch(at(4.3, 0.1 + k * 0.2, -2.4), RZ(Math.PI / 2)), 0.36, 0.19, [0.3, 0.3, 0.31]);
      for (let k = 0; k < 3; k++) g.box(ch(at(3.3 + k * 0.42, 0.28, -4.1), RX(-0.12), RY(k * 0.2)), 0.38, 0.56, 0.24, k % 2 ? [0.72, 0.68, 0.56] : [0.62, 0.55, 0.42]);
      ['fork', 'broom'].forEach((k, i) => tool(g, ch(at(W / 2 - 0.36, 0, -2.0 - i * 0.8), RY(-Math.PI / 2)), k));
      // inside the dealer's box there is still a hay rack and a halter
      for (let k = 0; k < 9; k++) g.box(ch(at(-W / 2 + 0.24, 1.7, -0.6 + k * 0.16), RZ(-0.35)), 0.025, 0.6, 0.025, IRON);
      g.box(at(-W / 2 + 0.2, 1.72, 0.05), 0.2, 0.34, 1.3, HAY);
      // horseshoes over the back wall's middle
      for (const x of [-0.35, 0, 0.35]) for (let k = 0; k < 7; k++) { const a = -0.5 + k * (Math.PI + 1) / 6; g.box(ch(at(x - Math.cos(a) * 0.09, 2.45 - Math.sin(a) * 0.1, -D / 2 + 0.045), RZ(a)), 0.03, 0.06, 0.015, STEEL); }
    }

    // ---------- the tables: cable drum for the wheel, bales, safe, dartboard, the card board on the box door ----------
    function furniture(g) {
      const w = at(WHEEL[0], 0, WHEEL[2]);
      g.mat = ENG.MAT.WOOD;
      g.cyl(w, 0.5, 0.5, 0.07, 26, [0.46, 0.34, 0.21]);
      g.cyl(ch(w, MT(0, 0.07, 0)), 0.24, 0.24, 0.72, 18, [0.4, 0.29, 0.18]);
      g.cyl(ch(w, MT(0, 0.78, 0)), 0.56, 0.56, 0.07, 30, [0.5, 0.37, 0.23]);
      // the shelf the dealer deals on, screwed on top of the box door
      g.box(at(DOOR[0] + 0.03, DOOR[1] - 0.025, DOOR[2]), 0.62, 0.05, 1.5, [0.5, 0.36, 0.22]);
      g.mat = -1;
      g.box(at(DOOR[0] + 0.03, DOOR[1] + 0.002, DOOR[2]), 0.54, 0.006, 1.38, [0.07, 0.27, 0.17]);   // a scrap of green cloth
      bale(g, ch(at(PHONE[0] + 0.05, 0, PHONE[2]), RY(0.25))); bale(g, ch(at(PHONE[0], 0.42, PHONE[2]), RY(-0.12)));
      bale(g, ch(at(0.25, 0, -4.15), RY(0.05))); bale(g, ch(at(-0.55, 0, -4.2), RY(-0.1)));
      const s = at(...SAFE);
      g.box(ch(s, MT(0, 0.45, 0)), 0.72, 0.8, 0.6, [0.13, 0.2, 0.18]);
      g.box(ch(s, MT(0, 0.45, 0.31)), 0.6, 0.68, 0.03, [0.17, 0.26, 0.23]);
      for (const x of [-0.28, 0.28]) g.box(ch(s, MT(x, 0.03, 0)), 0.09, 0.06, 0.5, IRON);
      g.cyl(ch(s, MT(0.1, 0.5, 0.32), RX(Math.PI / 2)), 0.075, 0.065, 0.04, 20, STEEL);
      g.box(ch(s, MT(-0.12, 0.48, 0.36), RZ(0.5)), 0.03, 0.2, 0.03, STEEL);
      // the bowl of free Treebux on top
      g.cyl(ch(s, MT(0, 0.85, 0)), 0.08, 0.17, 0.09, 18, [0.75, 0.6, 0.38], false);
      for (let k = 0; k < 12; k++) g.cyl(ch(s, MT(Math.cos(k * 2.4) * 0.02 * (k % 6), 0.9 + (k % 3) * 0.008, Math.sin(k * 2.4) * 0.02 * (k % 6))), 0.03, 0.03, 0.008, 10, k % 2 ? [0.85, 0.65, 0.2] : [0.7, 0.5, 0.15]);
      // dartboard: old cable-drum end behind it
      const b = ch(at(...BOARD), RX(Math.PI / 2));
      g.cyl(b, 0.34, 0.34, 0.03, 28, [0.3, 0.2, 0.12]);
      const seg = (r0, r1, y, cols) => { for (let k = 0; k < 20; k++) {
        const a = (k - 0.5) * tau / 20, e = (k + 0.5) * tau / 20, p = (r, t) => { const q = tp(b, [Math.sin(t) * r, y, Math.cos(t) * r]); return q; };
        g.quadDouble(p(r0, a), p(r1, a), p(r1, e), p(r0, e), cols[k % 2]);
      } };
      seg(0.012, 0.225, 0.034, [[0.06, 0.05, 0.05], [0.86, 0.79, 0.6]]);
      seg(0.13, 0.142, 0.036, [RED, GREEN]); seg(0.213, 0.225, 0.036, [RED, GREEN]);
      g.cyl(b, 0.02, 0.02, 0.04, 12, GREEN);
    }

    const shell = (() => { const g = new Geo(); building(g); boxes(g); junk(g); furniture(g); return ENG.mesh(g); })();

    // ---------- the roulette wheel: a bicycle wheel lying on its axle ----------
    // Zip ties on the rim show the colours. Pocket i lies at the angle i * arc, clockwise from the far side.
    const RIM = 0.315;
    const metal = (g, fn) => { const s = g.d.length; fn(); for (let i = s; i < g.d.length; i += 11) { g.d[i + 9] = 1; g.d[i + 10] = 0; } };
    const wheelMetal = (() => {
      const g = new Geo();
      metal(g, () => {
        for (let k = 0; k < 74; k++) {
          const m = ch(RY(-k * tau / 74), MT(0, 0, -RIM));
          g.box(ch(m, MT(0, 0, 0)), RIM * tau / 74 * 1.05, 0.02, 0.016, [0.8, 0.81, 0.83]);
          for (const s of [-1, 1]) g.box(ch(m, MT(0, 0.014, s * 0.011)), (RIM + 0.012) * tau / 74 * 1.04, 0.018, 0.004, [0.86, 0.87, 0.88]);
        }
        order.forEach((_, i) => {   // the spokes stand between the pockets, crossing over as they do on a real wheel
          const a = (i + 0.5) * arc, a1 = a + (i % 2 ? 0.55 : -0.55), y1 = i % 4 < 2 ? 0.03 : -0.015;
          const p = [Math.sin(a) * (RIM - 0.006), 0, -Math.cos(a) * (RIM - 0.006)], q = [Math.sin(a1) * 0.032, y1, -Math.cos(a1) * 0.032];
          const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], L = Math.hypot(...d);
          g.cyl(ch(MT(...p), RY(Math.atan2(d[0], d[2])), RX(Math.acos(d[1] / L))), 0.0017, 0.0017, L, 5, [0.8, 0.81, 0.84], false);
        });
        for (const y of [-0.02, 0.026]) g.cyl(MT(0, y, 0), 0.036, 0.036, 0.007, 22, [0.75, 0.76, 0.78]);
        g.cyl(MT(0, -0.03, 0), 0.019, 0.019, 0.07, 16, [0.7, 0.71, 0.73]);
        g.cyl(MT(0, 0.04, 0), 0.011, 0.011, 0.03, 6, [0.88, 0.88, 0.9]);
      });
      return ENG.mesh(g);
    })();
    const wheelTies = (() => {
      const g = new Geo();
      order.forEach((n, i) => {
        const m = ch(RY(-i * arc), MT(0, 0, -RIM));
        if (!n) {   // zero is the valve: no zip tie, just the rubber stem with its cap
          g.cyl(ch(m, MT(0, 0, 0.012), RX(Math.PI / 2)), 0.005, 0.004, 0.045, 8, RUBBER);
          g.cyl(ch(m, MT(0, 0, 0.05), RX(Math.PI / 2)), 0.0055, 0.0055, 0.012, 8, [0.9, 0.75, 0.2]);
          return;
        }
        const c = red(n) ? RED : GREEN;
        for (const x of [-0.011, 0, 0.011]) {
          for (const s of [-1, 1]) { g.box(ch(m, MT(x, s * 0.024 + 0.003, 0)), 0.008, 0.003, 0.034, c); g.box(ch(m, MT(x, 0.003, s * 0.0165)), 0.008, 0.048, 0.003, c); }
        }
        g.box(ch(m, MT(0, 0.029, 0.002)), 0.011, 0.008, 0.01, c);                               // the lock
        const lean = ((i * 7) % 5 - 2) * 0.13;                                                  // nobody trimmed the ends
        g.box(ch(m, MT(0.011, 0.045, -0.02), RZ(lean), RX(-0.7)), 0.0035, 0.05, 0.0015, c);
      });
      return ENG.mesh(g);
    })();
    function atlas(cols, rows, cw, chh, paint) {
      const c = document.createElement('canvas'); c.width = cols * cw; c.height = rows * chh;
      const x = c.getContext('2d'); x.textAlign = 'center'; x.textBaseline = 'middle';
      paint((i, fn) => { x.save(); x.translate((i % cols) * cw, Math.floor(i / cols) * chh); fn(x); x.restore(); });
      const tex = ENG.modelTex(c);
      // a w x h quad lying flat, its top edge towards -z, showing cell i
      return { tex, quad(g, m, w, h, i) {
        const u0 = (i % cols + 0.01) / cols, u1 = (i % cols + 0.99) / cols, v0 = (Math.floor(i / cols) + 0.01) / rows, v1 = (Math.floor(i / cols) + 0.99) / rows;
        g.quad(tp(m, [-w / 2, 0, h / 2]), tp(m, [w / 2, 0, h / 2]), tp(m, [w / 2, 0, -h / 2]), tp(m, [-w / 2, 0, -h / 2]), [1, 1, 1], [[u0, v1], [u1, v1], [u1, v0], [u0, v0]]);
      } };
    }
    // Bits of masking tape with the numbers in felt pen
    const tape = atlas(8, 5, 64, 64, cell => order.forEach((n, i) => cell(i, x => {
      x.fillStyle = '#f1e3b6'; x.fillRect(0, 0, 64, 64);
      x.fillStyle = !n ? '#222' : red(n) ? '#b3140f' : '#08702a';
      x.font = '700 44px "Comic Sans MS","Chalkboard SE",system-ui'; x.fillText(n, 32, 35);
    })));
    const wheelTape = (() => {
      const g = new Geo();
      order.forEach((_, i) => tape.quad(g, ch(RY(-i * arc), MT(0, 0.016, -RIM - 0.047), RX(0.1)), 0.05, 0.05, i));
      return ENG.mesh(g);
    })();
    // The plywood under the spokes, and the axle it all turns on
    const wheelBase = (() => {
      const g = new Geo();
      g.mat = ENG.MAT.WOOD; g.cyl(MT(0, -0.055, 0), 0.4, 0.4, 0.02, 36, [0.62, 0.47, 0.29]); g.mat = -1;
      return ENG.mesh(g);
    })();
    // The zip tie that sticks up through the spokes. It stands still, slows the wheel, and the ball falls where it is.
    const pointer = (() => {
      const g = new Geo();
      g.box(MT(0, 0.055, 0), 0.007, 0.11, 0.0025, [0.96, 0.9, 0.12]);
      g.box(MT(0, 0.004, 0), 0.016, 0.012, 0.014, [0.96, 0.9, 0.12]);
      return ENG.mesh(g);
    })();
    const ballMs = (() => { const g = new Geo(); g.sph(M4.id(), 0.0125, 14, 10, [0.97, 0.95, 0.88]); return ENG.mesh(g); })();
    const wheel = { angle: 0, ball: 0, flick: 0 };

    // ---------- cards on the box door ----------
    const deck = atlas(13, 5, 64, 90, cell => {
      for (let i = 0; i < 53; i++) cell(i, x => {
        x.fillStyle = '#fffaf0'; x.fillRect(0, 0, 64, 90);
        if (i === 52) {
          x.fillStyle = '#8c2d25'; x.fillRect(5, 5, 54, 80); x.strokeStyle = '#efd9b0'; x.lineWidth = 2;
          for (let k = -90; k < 70; k += 11) { x.beginPath(); x.moveTo(Math.max(5, k), Math.max(5, 5 - k + 5)); x.lineTo(Math.min(59, k + 80), Math.min(85, 64 - k)); x.stroke(); }
          return;
        }
        const s = HOLDEM.suit(i), r = HOLDEM.rank(i);
        x.fillStyle = s === 1 || s === 2 ? '#b3201b' : '#1c1a18';
        x.font = '700 36px Georgia'; x.fillText(r < 11 ? r : ['Kn', 'D', 'K', 'E'][r - 11], 32, 26);
        x.font = '42px Georgia'; x.fillText('♣♦♥♠'[s], 32, 64);
      });
    });
    const cardMs = [];
    function cardMesh(i) {
      if (!cardMs[i]) { const g = new Geo(); deck.quad(g, M4.id(), 0.1, 0.14, i); cardMs[i] = ENG.mesh(g); }
      return cardMs[i];
    }
    let hand = null;
    function drawCards() {
      if (!hand) return;
      ENG.bindModelTex(deck.tex);
      // the elk stands in the aisle and looks towards -x: "right" is -z, "near" is +x
      const put = (near, right, i, turn = 0) => ENG.draw(cardMesh(i), ch(at(DOOR[0] + 0.03 + near, DOOR[1] + 0.009, DOOR[2] - right), RY(Math.PI / 2 + turn)), 6);
      hand.board.forEach((c, i) => put(-0.1, (i - 2) * 0.115, i < hand.count ? c : 52));
      const [me, left, right] = hand.seats;
      me.cards.forEach((c, i) => put(0.14, (i - 0.5) * 0.105, c, i ? -0.06 : 0.06));
      for (const [s, x] of [[left, -0.5], [right, 0.5]]) if (!s.folded) s.cards.forEach((c, i) => put(0.05, x + (i - 0.5) * 0.105, s.hand ? c : 52, i ? -0.1 : 0.1));
    }

    // ---------- the phone ----------
    const phoneMs = (() => {
      const g = new Geo();
      g.box(MT(0, 0.004, 0), 0.075, 0.008, 0.15, [0.08, 0.08, 0.09]);
      return ENG.mesh(g);
    })();
    const screenMs = (() => {
      const g = new Geo();
      g.box(MT(0, 0.0088, 0), 0.068, 0.001, 0.14, [0.1, 0.12, 0.2]);
      g.box(MT(0, 0.0096, -0.025), 0.05, 0.001, 0.05, [0.95, 0.45, 0.25]);
      return ENG.mesh(g);
    })();
    const barMs = (() => { const g = new Geo(); g.box(MT(0, 0, -0.5), 0.006, 0.001, 1, [0.5, 1, 0.75]); return ENG.mesh(g); })();

    // ---------- light bulbs on a wire along the aisle ----------
    const BULBS = [];
    for (let k = 0; k < 15; k++) for (const s of [-1, 1]) BULBS.push([s * 2.15, 2.78 - Math.abs(Math.sin(k * Math.PI / 4)) * 0.16 + 0.08, 4.4 - k * 0.63]);
    const bulbMs = (() => {
      const g = new Geo();
      for (const [x, y, z] of BULBS) g.sph(at(x, y, z), 0.032, 8, 6, [1, 0.86, 0.55]);
      g.sph(at(0, 2.42, -2.45), 0.055, 12, 8, [1, 0.93, 0.76]); g.sph(at(-2.1, 2.42, 0.05), 0.055, 12, 8, [1, 0.93, 0.76]);
      return ENG.mesh(g);
    })();
    const wireMs = (() => {
      const g = new Geo();
      for (let i = 2; i < BULBS.length; i++) {
        const a = BULBS[i - 2], b = BULBS[i], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d);
        g.box(ch(at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.035, (a[2] + b[2]) / 2), RX(Math.atan2(d[1], -d[2]))), 0.012, 0.012, L, IRON);
      }
      for (const [x, z] of [[0, -2.45], [-2.1, 0.05]]) {
        g.cyl(at(x, 2.5, z), 0.006, 0.006, H - 2.5, 5, IRON); g.cyl(at(x, 2.44, z), 0.2, 0.05, 0.14, 20, [0.12, 0.3, 0.22], false);
      }
      return ENG.mesh(g);
    })();
    const blob = (() => { const g = new Geo(); g.quad([-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5], [-0.5, 0, -0.5], [1, 1, 1], [[0, 1], [1, 1], [1, 0], [0, 0]]); return ENG.mesh(g); })();
    const BLOBS = [[0, -2.45, 1.6, 1.6], [1.25, -2.75, 1.5, 1], [SAFE[0], SAFE[2], 1.2, 1.1], [-3.35, 3.1, 1.9, 2], [3.0, 3.1, 1.1, 1.3], [4.2, 2.6, 1.1, 1.3], [-3.7, -2.7, 1.5, 1.7], [4.3, -2.4, 1.2, 1.2], [3.35, 0.15, 0.7, 1.8], [-0.15, -4.2, 2.2, 0.9]];

    // ---------- people ----------
    const PEOPLE = {
      dealer: { shirt: [0.13, 0.27, 0.2], trousers: [0.16, 0.16, 0.18], hair: [0.3, 0.27, 0.25], hairStyle: 'short', cap: [0.1, 0.32, 0.2], beard: [0.4, 0.33, 0.28] },
      berra: { shirt: [0.18, 0.28, 0.5], trousers: [0.2, 0.24, 0.34], hair: [0.6, 0.58, 0.55], hairStyle: 'short', cap: [0.62, 0.12, 0.1], shoes: [0.14, 0.2, 0.12] },
      kerstin: { female: true, shirt: [0.56, 0.16, 0.26], trousers: [0.22, 0.22, 0.26], hair: [0.72, 0.56, 0.32], hairStyle: 'pony' },
    };
    const GUESTS = CASINONIGHT.LOOKS;
    const person = look => ({ look, h: null });
    // Bonde-Berra and Kort-Kerstin stand outside the box door with the elk; the dealer is inside it
    const staff = [
      { ...person(PEOPLE.dealer), x: DOOR[0] - 0.62, z: DOOR[2], face: Math.PI / 2 },
      { ...person(PEOPLE.berra), x: DOOR[0] + 0.5, z: DOOR[2] + 0.98, face: -2.0 },
      { ...person(PEOPLE.kerstin), x: DOOR[0] + 0.5, z: DOOR[2] - 0.98, face: -1.1 },
    ];
    // Where villagers who drop in end up: round the wheel and at the dartboard
    const SPOTS = [[-0.62, -3.15, 0.75], [0.62, -3.2, -0.7], [1.3, -3.75, 2.9]];
    const guests = GUESTS.map((look, i) => ({ ...person(look), here: false, x: 0, z: 0, face: 0, spot: SPOTS[i], walk: false }));
    let clock = 0, arrivals = [];
    function seat(g) { g.here = true; g.walk = false; [g.x, g.z, g.face] = g.spot; }
    function walkGuests(dt) {
      clock += dt;
      guests.forEach((g, i) => {
        if (!g.here && clock > arrivals[i]) { g.here = g.walk = true; g.x = 1.35; g.z = D / 2 - 0.4; }
        if (!g.walk) return;
        // down the right-hand side of the aisle, then round the hay bales or the wheel to the spot
        const lane = g.z > -1.3 ? [g.spot[0] < 0 ? -1.0 : 1.0, -1.35] : g.z > -2.6 && Math.abs(g.spot[0]) < 1 ? [Math.sign(g.spot[0]) * 0.78, -2.65] : g.spot;
        const tgt = i === 2 && g.z <= -1.3 && g.z > -3.4 && g.x < 1.95 ? [2.0, g.z - 0.2] : i === 2 && g.z <= -1.3 && g.z > -3.6 ? [2.0, -3.7] : lane;
        const dx = tgt[0] - g.x, dz = tgt[1] - g.z, L = Math.hypot(dx, dz), step = 1.15 * dt;
        g.face = Math.atan2(dx, dz);
        if (L > step) { g.x += dx / L * step; g.z += dz / L * step; }
        else { g.x = tgt[0]; g.z = tgt[1]; if (tgt === g.spot) seat(g); }
      });
    }
    function drawPerson(p, i, eye, dt, now) {
      p.h ??= HUMAN.make(p.look, ENG);
      const x = O[0] + p.x, z = O[2] + p.z, dist = Math.hypot(eye[0] - x, eye[2] - z);
      const st = p.walk ? { dt, clip: 'walk', speed: 1.15 } : { dt, clip: p === staff[0] && view === 'cards' ? 'talk' : 'idle',
        fn: HUMAN.life(p.h, { x, z, h: p.face, now, seed: 3 + i * 7, talk: p === staff[0] }).fn };
      HUMAN.update(p.h, st);
      HUMAN.draw(p.h, ch(at(p.x, 0, p.z), RY(p.face)), dist, false);
    }

    // ---------- the camera: you look through the elk's eyes, and it steps up to whatever you play ----------
    // tall: [eye, target] for a phone held upright, where the buttons take the lower half
    const VIEWS = {
      hall: { eye: [0.1, 2.25, 4.45], tgt: [-0.1, 0.95, -1.4], lamp: [0, 2.5, 1.1], fov: 1.08 },
      wheel: { eye: [0, 2.04, -1.93], tgt: [0, 0.86, -2.37], lamp: [0.25, 1.95, -2.1], fov: 0.95, tall: [[0, 2.12, -1.85], [0, 0.86, -2.24]] },
      cards: { eye: [-1.0, 1.98, 0.05], tgt: [-2.6, 1.03, 0.05], lamp: [-1.75, 2.3, 0.05], fov: 0.95, tall: [[-0.45, 2.25, 0.05], [-2.6, 0.98, 0.05]] },
      darts: { eye: [1.25, 1.8, -2.3], tgt: [1.45, 1.55, -4.7], lamp: [1.2, 2.3, -3.6], fov: 1.0 },
      safe: { eye: [-1.35, 1.75, -2.75], tgt: [-1.55, 0.2, -4.4], lamp: [-1.2, 2.2, -3.5], fov: 1.0 },
    };
    let view = 'hall', cam = null, yaw = 0, pitch = 0, VP = null, music = null;
    const mix = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
    const tall = () => innerHeight > innerWidth;
    function goal() {
      const v = VIEWS[view], [eye, tgt] = tall() && v.tall || [v.eye, v.tgt];
      return { eye, tgt, lamp: v.lamp, fov: v.fov * (tall() ? 1.12 : 1) };
    }
    // Things you can walk up to by tapping them in the hall
    const LABELS = { wheel: [WHEEL[0], WHEEL[1] + 0.3, WHEEL[2]], cards: [DOOR[0], DOOR[1] + 0.22, DOOR[2]], darts: [BOARD[0], BOARD[1] + 0.4, BOARD[2]], phone: [PHONE[0] + 0.05, PHONE[1] - 0.3, PHONE[2] + 0.3] };

    function update(dt) {
      walkGuests(dt);
      wheel.flick = Math.max(0, wheel.flick - dt * 9);
      const g = goal();
      if (!cam) cam = g;
      const f = 1 - Math.exp(-dt * 4.5);
      cam = { eye: mix(cam.eye, g.eye, f), tgt: mix(cam.tgt, g.tgt, f), lamp: mix(cam.lamp, g.lamp, f), fov: cam.fov + (g.fov - cam.fov) * f };
      if (view !== 'hall') { yaw *= 1 - f; pitch *= 1 - f; }
      music?.update();
    }
    let lastDraw = 0;
    // film: a camera of the intro film's own, in room coordinates, and what else it wants drawn (src/flyover.js)
    function draw(w, h, T, film) {
      if (film) { cam = { ...film, lamp: mix(film.eye, film.tgt, 0.5) }; cam.lamp[1] = 2.4; }
      cam ??= goal();
      const now = performance.now() / 1000, dt = Math.min(0.1, Math.max(0.001, now - lastDraw)); lastDraw = now;
      const eye = [O[0] + cam.eye[0], O[1] + cam.eye[1], O[2] + cam.eye[2]];
      const d = cam.tgt.map((v, i) => v - cam.eye[i]), L = Math.hypot(...d);
      const a = Math.atan2(d[0], -d[2]) + yaw, p = Math.max(-1.35, Math.min(0.7, Math.asin(d[1] / L) + pitch));
      const tgt = [eye[0] + Math.sin(a) * Math.cos(p), eye[1] + Math.sin(p), eye[2] - Math.cos(a) * Math.cos(p)];
      const wasX = ENG.xmas;
      ENG.setXmas(false); ENG.setRoom(true);
      // no sun in here (it shines from below, where nothing sees it): the lamp hangs over whatever you are playing
      ENG.beginFrame(w, h, eye, tgt, T, { fov: cam.fov, sunDir: [0, -1, 0], fogNear: 400, fogFar: 900, fogColor: [0.06, 0.04, 0.03],
        spotPos: [O[0] + cam.lamp[0] + Math.sin(yaw) * 2.2, O[1] + cam.lamp[1], O[2] + cam.lamp[2]], spotDir: [0, -1, 0], spotOn: 1, elkPos: eye });
      ENG.draw(shell); ENG.draw(wireMs); ENG.draw(bulbMs, M4.id(), 5);
      const Wm = ch(at(...WHEEL), MT(0, 0, 0)), Wr = ch(Wm, RY(-wheel.angle));
      ENG.draw(wheelBase, ch(at(...WHEEL), MT(0, -0.03, 0)));
      ENG.draw(wheelMetal, Wr, 10); ENG.draw(wheelTies, Wr);
      ENG.bindModelTex(tape.tex); ENG.draw(wheelTape, Wr, 6);
      ENG.draw(pointer, ch(Wm, MT(0.006, -0.06, -0.272), RZ(-0.5 * wheel.flick)));
      // the ball runs in the rim, slows down, and drops between the spokes beside the upright zip tie
      const b = wheel.ball, drop = Math.min(1, Math.max(0, (0.1 - b) / 0.1)), bounce = Math.abs(Math.sin(drop * Math.PI * 2.5)) * (1 - drop) * 0.03;
      const r = RIM - drop * 0.05;
      ENG.draw(ballMs, ch(Wm, RY(b * tau * 6), MT(-0.012 * drop, 0.026 - drop * 0.052 + bounce, -r)), 0);
      drawCards();
      film?.props(O);
      const P = ch(at(...PHONE), RY(0.35));
      ENG.draw(phoneMs, P, 0); ENG.draw(screenMs, P, 5, 1);
      if (music?.playing) for (let k = 0; k < 6; k++) ENG.draw(barMs, ch(P, MT(-0.022 + k * 0.009, 0.0098, 0.055), S(1, 1, 0.012 + 0.03 * Math.abs(Math.sin(now * (3 + k * 1.3) + k)))), 5);
      ENG.setBlend(true, false, false);
      for (const [x, z, sx, sz] of BLOBS) ENG.draw(blob, ch(at(x, 0.015, z), S(sx, 1, sz)), 4, 0.6);
      for (const p2 of [...staff, ...guests.filter(g => g.here)]) ENG.draw(blob, ch(at(p2.x, 0.02, p2.z), S(0.75, 1, 0.75)), 4, 0.5);
      ENG.setBlend(false, false, true);
      staff.forEach((p2, i) => drawPerson(p2, i, eye, dt, now));
      guests.forEach((p2, i) => { if (p2.here) drawPerson(p2, i + 3, eye, dt, now); });
      for (const [x, y, z] of BULBS) ENG.glow(O[0] + x, y, O[2] + z, 0.17, 0.5, 0.36, 0.17);
      for (const [x, z] of [[0, -2.45], [-2.1, 0.05]]) ENG.glow(O[0] + x, 2.4, O[2] + z, 0.42, 0.5, 0.38, 0.22);
      ENG.glow(O[0] + PHONE[0], PHONE[1] + 0.02, O[2] + PHONE[2], 0.14, 0.12, 0.16, 0.3);
      ENG.flushGlow();
      ENG.setRoom(false); ENG.setXmas(wasX);
      VP = M4.mul(M4.persp(cam.fov, w / h, 0.3, 3600), M4.look(eye, tgt, [0, 1, 0]));
    }

    return {
      // inside: how many villagers have already walked in through the door out on the island
      open(inside, m) {
        music = m; cam = null; yaw = pitch = 0; view = 'hall'; hand = null; clock = 0;
        guests.forEach((g, i) => { g.here = g.walk = false; if (i < inside) seat(g); });
        arrivals = [6, 24, 50];
        music?.start();
      },
      close() { music?.stop(); hand = null; },
      show(v) { view = v; if (v !== 'cards') hand = null; },
      look(dx, dy) { if (view === 'hall') { yaw = Math.max(-1.5, Math.min(1.5, yaw - dx * 0.0045)); pitch = Math.max(-0.7, Math.min(0.6, pitch + dy * 0.004)); } },
      deal(h) { hand = h; },
      // angle: how far the wheel has turned; ball: 1 when the ball is thrown in, 0 when it lies still
      turn(angle, ball) { wheel.angle = angle; wheel.ball = ball; },
      flick() { wheel.flick = 1; },
      update, draw,
      shoot(film, dt, w, h, T) { update(dt); draw(w, h, T, film); },
      dispose() { music?.stop(); },
      // where the labels go on the screen, as fractions of its size
      labels() {
        if (!VP || view !== 'hall') return [];
        return Object.entries(LABELS).map(([id, p]) => {
          const x = O[0] + p[0], y = O[1] + p[1], z = O[2] + p[2], m = VP;
          const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
          return { id, on: cw > 0.1, x: ((m[0] * x + m[4] * y + m[8] * z + m[12]) / cw + 1) / 2, y: (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / cw) / 2 };
        });
      },
      state: () => ({ view, guests: guests.filter(g => g.here).length, angle: wheel.angle, ball: wheel.ball, cards: !!hand, music: !!music?.playing }),
    };
  }
  return { create };
})();
