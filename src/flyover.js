// The intro film: a drone flight over the real island and in and out through a few doors, drawn live by the game.
// It plays when the start screen is left alone for a while, and from its "Visa introfilmen" button.
// This file has the shots, the doors and the screen around the film. src/flyover-assets.js downloads the extra graphics
// and src/flyover-music.js plays the music. The film only looks: it never changes the elk, the run or the world.
const FLYOVER = (() => {
  const IDLE = 10;                              // seconds on the start screen before it plays by itself
  const FADE = { black: 0.45, warm: 0.3, white: 0.35 };
  const TINT = { black: '#000', warm: '#ffd9a0', white: '#f4f7f8' };
  const SUN = [-0.8, 0.4, 0.45], HAZE = [0.86, 0.82, 0.76];   // evening sun over the lake
  const TURN = { day: 0.19, night: 0.98 };      // turns the photographed skies so that their sun and moon are where the light comes from
  const { T, RX, RY, RZ, S, ch } = M4;
  const mix = (a, b, f) => a + (b - a) * f;
  const smooth = f => { f = Math.max(0, Math.min(1, f)); return f * f * (3 - 2 * f); };

  // A smooth path through keys [time, [eye], [target]]: cubic Hermite with the slopes taken from the neighbours
  function along(keys, t, part) {
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
    const a = keys[i], b = keys[i + 1], h = b[0] - a[0], u = Math.max(0, Math.min(1, (t - a[0]) / h));
    const slope = (j, k) => {
      const p = keys[Math.max(0, j - 1)], q = keys[Math.min(keys.length - 1, j + 1)];
      return (q[part][k] - p[part][k]) / (q[0] - p[0]);
    };
    const u2 = u * u, u3 = u2 * u;
    return [0, 1, 2].map(k => (2 * u3 - 3 * u2 + 1) * a[part][k] + (u3 - 2 * u2 + u) * h * slope(i, k) +
      (3 * u2 - 2 * u3) * b[part][k] + (u3 - u2) * h * slope(i + 1, k));
  }

  // w: what the film needs to know about the island (see src/game.js)
  function create(ENG, w) {
    const { hAt, terrace: TE, barn, coronet, elk, basket: B, shop: X, church: K, ferry: F } = w;
    const up = (x, z, h) => [x, Math.max(0, hAt(x, z)) + h, z];
    // the start house's own frame: x along the terrace wall, -z towards the lake
    const house = (lx, y, lz) => [TE.hx + lx * TE.cr - lz * TE.sr, TE.y + y, TE.hz + lx * TE.sr + lz * TE.cr];
    // the long barn's: u from the middle out through the tractor's door, v across
    const D = barn.door, C = barn.casinoDoor, barnY = hAt(D.x, D.z), HL = barn.halfLength;
    const inBarn = (u, y, v) => [D.x + D.ux * (u - HL) - D.uz * v, barnY + y, D.z + D.uz * (u - HL) + D.ux * v];
    // out from the casino's door, s to the side
    const casinoY = hAt(C.x, C.z);
    const atCasino = (out, y, s = 0) => [C.x - C.ux * out + C.uz * s, casinoY + y, C.z - C.uz * out - C.ux * s];

    // round and in towards something on the ground; a, r, h: angle, distance and height from first to last. The two forest
    // shots use it with angles that keep clear of the trees, which always stand in the same places.
    const spiral = (o, f, a, r, h, look) => {
      const g = smooth(f), A = mix(...a, g), R = mix(...r, g);
      return [up(o.x + Math.sin(A) * R, o.z + Math.cos(A) * R, mix(...h, g)), up(o.x, o.z, look)];
    };

    // The elk can stand anywhere: come in from the front if nothing is in the way, otherwise from the nearest clear side
    const elkSpot = (f, side) => {
      const a = elk.h + side + mix(-0.15, 0.45, f), r = mix(14, 5.2, f);
      return [elk.x + Math.sin(a) * r, elk.z + Math.cos(a) * r];
    };
    function elkSide() {
      const free = side => [0, 0.2, 0.4, 0.6, 0.8, 1].filter(f => w.clear(...elkSpot(f, side), 1.5)).length;
      return [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 2.5, -2.5, 3.1].map(side => [side, free(side)]).reduce((best, s) => s[1] > best[1] ? s : best)[0];
    }

    // The hay wagon's shot flies backwards along the road in front of the tractor, where no trees or houses stand. It takes
    // the tractor with the clearest road for the next seven seconds, and one that meets no other tractor there.
    const wagonLead = f => mix(24, 10, f);   // how many metres in front of the tractor the camera is
    function wagonPick() {
      const meets = (v, o) => {
        for (let t = 0; t <= 7; t += 0.25) {
          const [x, z] = w.road(v, wagonLead(smooth(t / 7)), t), [ox, oz] = w.road(o, -3, t);   // -3: between tractor and wagon
          if (Math.hypot(x - ox, z - oz) < 14) return true;
        }
        return false;
      };
      const free = v => [0, 20, 40, 60, 80, 100, 120, 140].filter(m => w.clear(...w.road(v, m), 3)).length - (v.wait > 0 ? 4 : 0) -
        (w.wagons().some(o => o !== v && meets(v, o)) ? 9 : 0);
      return w.wagons().map(v => [v, free(v)]).reduce((best, v) => v[1] > best[1] ? v : best)[0];
    }

    // ---------- the shots ----------
    // keys: [seconds, eye, target]. room: a scene of its own instead of the island. cut: how the shot ends.
    // door: which door swings open, and when. title: the caption
    const doorAt = TE.doorX;
    const SHOTS = [
      { id: 'lake', build: 'birds', title: ['Älgen på Bolmsö', 'En ö i sjön Bolmen, Småland'], len: 15, cut: 'warm', door: ['terrace', 11.2, 13],
        keys: [
          [0, [-330, 26, -215], [-60, 8, -30]], [4, [-215, 7, -135], [-40, 7, -22]], [8, [-95, 4.5, -62], [-8, 7, -6]],
          [11, house(3.4, 3.2, -20), house(2.2, 1.6, -5)], [13.3, house(doorAt + 0.1, 1.75, -9.5), house(doorAt, 1.25, -3)],
          [15, house(doorAt, 1.45, -4.85), house(doorAt, 1.35, 0)]] },
      { id: 'birds', room: 'birds', title: ['Urbans fågelrum', 'Tävla mot Urban om vem som kan flest fåglar'], len: 8.5, cut: 'white',
        keys: [
          [0, [-1.35, 1.5, 1.85], [-0.4, 1.25, -1.2]], [2.6, [-0.75, 1.5, 0.55], [-1.5, 1.2, -1.5]], [5, [0.25, 1.4, -0.25], [0.5, 0.85, -1.85]],
          [7, [0.52, 1.65, -1.05], [0.55, 1.6, -3.2]], [8.5, [0.52, 1.8, -2.1], [0.55, 1.75, -6]]] },
      { id: 'terrace', title: ['Hjärtstorp', 'Här börjar älgens äventyr'], len: 8.5, cut: 'black',
        keys: [
          [0, house(0.5, 1.9, -6), house(0.6, 1.4, -30)], [2.6, house(1.5, 5, -26), house(12, 3, -62)],
          [4.6, house(8, 10, -44), house(48, 6, -46)], [6.3, house(12, 17, -50), house(34, 3, -16)], [8.5, house(6, 25, -54), house(7, 1, 0)]] },
      { id: 'barn', build: 'casino', title: ['Långladan', 'Hämta nycklarna hos Urban och låna gråtassen'], len: 13, cut: null, door: ['barn', 1.5, 4.5],
        keys: [
          [0, inBarn(62, 13, -16), inBarn(10, 2, 0)], [3, inBarn(34, 5.5, -6), inBarn(8, 2, 0)], [5.3, inBarn(16, 2.7, -0.5), inBarn(5, 1.8, 0)],
          [7, inBarn(9, 2.75, 1.4), inBarn(6.5, 1.5, -0.6)], [8.3, inBarn(4.2, 2.6, 2.4), inBarn(8.2, 1.1, 0)], [9.7, inBarn(2.5, 2.4, -0.6), inBarn(9.5, 1.3, 0)],
          [11, inBarn(6.4, 2.75, -0.5), inBarn(16, 2, -0.5)],
          [12, inBarn(HL, 2.6, -0.2), inBarn(HL + 11, 2.4, -3)], [13, inBarn(HL + 5.5, 3.1, -1.6), inBarn(HL + 12, 3, -12)]] },
      { id: 'casinodoor', title: ['Ladcasinot', 'Pilkastning, roulette och poker i det gamla stallet'], len: 8.5, cut: 'warm', door: ['casino', 4.6, 6.6], sign: true,
        keys: [
          [0, inBarn(HL + 5.5, 3.1, -1.6), inBarn(HL + 12, 3, -12)], [1.4, inBarn(HL + 6, 4.6, -barn.halfWidth - 7), inBarn(HL - 6, 3, -barn.halfWidth - 5)],   // round the corner
          [3.2, atCasino(14, 5.5, -4), atCasino(2, 2.5, -1)], [5.4, atCasino(10, 3.2, -1.2), atCasino(0, 2.4)],
          [7.2, atCasino(4, 2.1), atCasino(0, 1.7)], [8.5, atCasino(0.5, 1.7), atCasino(-4, 1.6)]] },
      { id: 'casino', room: 'casino', len: 13, cut: 'warm',
        keys: [
          [0, [0, 1.8, 4.2], [0, 1.2, -2]], [2.6, [0.5, 1.95, 1.7], [-2.2, 1.15, 0]], [4.8, [0.75, 1.9, -0.5], [-1.4, 1.1, -0.6]], [6.6, [0.85, 1.65, -1.65], [0, 0.95, -2.5]],
          [8.4, [0.1, 1.7, -3.45], [-0.1, 0.95, -2.2]], [10, [-0.85, 1.75, -2.2], [-0.2, 1.25, 0.4]], [11.6, [-0.1, 1.8, 0.8], [0, 1.6, 5]], [13, [0, 1.7, 4.2], [0, 1.6, 8]]] },
      { id: 'road', len: 5.5, cut: 'black', door: ['casino', -1, 0], sign: true,
        keys: [
          [0, atCasino(0.8, 1.9), atCasino(14, 2.4)], [2.4, atCasino(12, 6, 3), atCasino(26, 5, 16)], [5.5, atCasino(28, 17, 14), atCasino(2, 3, 0)]] },
      { id: 'forest', sun: [-0.4, 0.85, 0.35], title: ['Kantarellskogen vid Haganäs', 'Plocka fler än Lisa och Åsa'], len: 9, cut: 'black',
        path: t => spiral(B, t / 9, [0.87, 1.4], [18, 2.9], [3, 1.15], 0.3) },
      { id: 'coronet', title: ['Coronet 32 ”Cheri”', 'Kör race i Stockholms skärgård'], len: 8, cut: 'black',
        keys: [[0, 0.3, 34, 9], [3, 1.4, 21, 3.4], [5.5, 2.2, 16, 2.4], [8, 3.0, 24, 7]].map(([t, a, r, h]) =>
          [t, [coronet.x + Math.sin(a) * r, h, coronet.z + Math.cos(a) * r], [coronet.x, 1.4, coronet.z]]) },
      { id: 'stones', sun: [-0.4, 0.85, 0.35], title: ['Skeppssättningen vid Änga berget', 'Här får älgen vara i fred'], len: 6, cut: 'black',
        path: t => spiral(w.stones, t / 6, [2.97, 3.5], [16, 9], [2.6, 4], 0.9) },
      { id: 'wagon', title: ['Åk med på hövagnen', 'Tio traktorer kör runt på ön'], len: 7, cut: 'black',
        path(t) {
          const v = film.wagon ??= wagonPick(), f = smooth(t / 7), a = v.h + Math.PI / 2, s = mix(1, 3, f);
          const [x, z] = w.road(v, wagonLead(f));
          return [up(x + Math.sin(a) * s, z + Math.cos(a) * s, mix(6, 3, f)), up(v.x, v.z, 1.5)];
        } },
      { id: 'tannaker', title: ['Tannåker', 'Över broarna till ICA To Go'], len: 7, cut: 'black', keys: [
          [0, up(X.x - 62, X.z + 165, 24), up(X.x, X.z, 4)], [4, up(X.x - 46, X.z + 80, 11), up(X.x, X.z, 3)], [7, up(X.x - 30, X.z + 34, 5), up(X.x, X.z, 2.5)]] },
      { id: 'church', title: ['Bolmsö kyrka', 'Och Bolmsöleden över till Sunnaryd'], len: 9.5, cut: 'black', keys: [
          [0, up(K.x + 55, K.z + 88, 27), up(K.x, K.z, 9)], [4, up(K.x + 5, K.z + 62, 24), up(K.x, K.z, 13)], [6, up(K.x - 60, K.z + 75, 34), up(F.x + 60, F.z, 2)],
          [9.5, up(F.x + 90, F.z - 30, 19), up(F.x, F.z, 1)]] },
      { id: 'elk', title: ['Älgen på Bolmsö', 'Ön är din'], len: 7, cut: 'black', skip: () => !w.elkOnFoot(),
        path(t) {
          film.elkFrom ??= elkSide();
          const f = smooth(t / 7), [x, z] = elkSpot(f, film.elkFrom);
          return [[x, Math.max(up(x, z, mix(5, 1.7, f))[1], elk.y + 0.8), z], [elk.x, elk.y + 1.75, elk.z]];
        } },
    ];

    // ---------- the scanned objects, in the order the shots need them ----------
    const stand = (p, turn, size = 1, tilt = 0) => ch(T(...p), RY(turn), RX(tilt), S(size, size, size));
    const ground = (x, z, turn, size, sink = 0) => stand([x, hAt(x, z) - sink, z], turn, size);
    const PROPS = {
      lake: () => [['garden_gnome', stand([...house(-3.4, 0, -7.6)].map((v, i, a) => i === 1 ? hAt(a[0], a[2]) - 0.03 : v), 2.4, 1.15)],
        ['watering_can_metal_01', stand(house(0.55, 0, -7.4), 1.1, 1.3)], ['wooden_bucket_02', stand(house(3.95, 0, -5.4), 0.4, 0.8)]],
      barn: () => [['wine_barrel_01', stand(inBarn(3.1, 0, 3.6), 0.3, 1.15)], ['wine_barrel_01', stand(inBarn(4.3, 0, 3.9), 1.9, 1.15)],
        ['wooden_crate_01', stand(inBarn(5.6, 0, 3.8), 0.5, 1.3)], ['wooden_crate_01', stand(inBarn(5.65, 0.45, 3.75), 0.9, 1.2)],
        ['wooden_bucket_02', stand(inBarn(4.4, 0, -3.6), 0.2, 0.9)], ['rusted_spade_01', stand(inBarn(6.6, 0.02, 4.35), Math.atan2(D.ux, D.uz) - Math.PI / 2, 1.25, 0.2)]],
      casino: O => [['wine_barrel_01', stand([O[0] + 1.75, 0, O[2] + 1.0], 0.6, 1.05)], ['wooden_crate_01', stand([O[0] + 1.95, 0, O[2] + 3.4], 1.5, 1.1)],
        ['wooden_bucket_02', stand([O[0] - 1.8, 0, O[2] + 2.6], 0.2, 0.8)]],
      birds: O => [['vintage_binocular', stand([O[0] - 0.02, 0.775, O[2] - 1.85], 0.7, 1.25)], ['vintage_video_camera', stand([O[0] + 0.86, 0.775, O[2] - 1.85], 2.7, 1.3)]],
      forest: () => [['wicker_basket_01', ground(B.x + 0.95, B.z - 0.45, 0.7, 1.35)], ['tree_stump_01', ground(B.x + 0.3, B.z + 2.1, 1.2, 0.8, 0.03)],
        ['tree_stump_01', ground(B.x + 9, B.z + 2.2, 3.9, 0.85, 0.03)], ['rock_moss_set_01', ground(B.x - 4.5, B.z + 4, 0.5, 0.75, 0.25)],
        ['rock_moss_set_01', ground(B.x + 7, B.z - 3.5, 2.4, 0.5, 0.2)], ['rock_moss_set_01', ground(B.x - 17, B.z - 12, 4.1, 0.9, 0.3)]],
    };
    PROPS.terrace = PROPS.lake; PROPS.casinodoor = PROPS.barn;
    const ORDER = ['garden_gnome', 'watering_can_metal_01', 'vintage_binocular', 'vintage_video_camera', 'wooden_bucket_02', 'wine_barrel_01', 'wooden_crate_01',
      'rusted_spade_01', 'rock_moss_set_01', 'tree_stump_01', 'wicker_basket_01'];

    // ---------- the screen around the film ----------
    const ui = document.createElement('div');
    ui.id = 'film'; ui.hidden = true;
    ui.innerHTML = `<i class="bar"></i><i class="bar low"></i><div id="film-cut"></div><div id="film-title"><b></b><span></span></div>
      <div id="film-buttons"><button type="button" id="film-close">Till startskärmen</button><button type="button" id="film-play">Spela</button></div>`;
    document.body.appendChild(ui);
    const $ = s => ui.querySelector(s), cutEl = $('#film-cut'), titleEl = $('#film-title');

    let film = null, idle = 0, played = false;
    const shot = () => film.shots[film.i];

    function start({ download = true } = {}) {
      if (film) return;
      w.onStart?.();
      const eng = FILMASSETS.disposableEngine(ENG);
      film = { eng, i: 0, t: 0, hold: 0, clock: 0, shots: SHOTS.filter(s => !s.skip?.()), music: FILMMUSIC.create(), rooms: {}, doors: null,
        assets: download && ENG.getQuality() === 'high' ? FILMASSETS.load(eng, { night: ENG.xmas, phone: w.phone, names: ORDER }) : null };
      room(film.shots[0].build);
      played = true;
      ui.hidden = false; document.body.classList.add('film');
      document.activeElement?.blur?.();
    }
    function stop() {
      if (!film) return;
      film.assets?.stop(); film.music.stop();
      for (const r of Object.values(film.rooms)) r.dispose();
      film.eng.dispose();
      film = null; idle = 0;
      barn.show(null, false);
      ui.hidden = true; document.body.classList.remove('film', 'film-night');
      w.onStop?.();
    }

    // The bird room and the stable are built while the picture is black a shot or two ahead (build), and freed right after
    function room(kind) {
      if (film.rooms[kind]) return film.rooms[kind].scene;
      const eng = FILMASSETS.disposableEngine(ENG);
      const scene = kind === 'birds' ? BIRDROOM.create(eng) : CASINOSTABLE.create(eng, CASINO.WHEEL);
      if (kind === 'casino') scene.open(0, null);
      film.rooms[kind] = { scene, dispose() { scene.dispose(); eng.dispose(); } };
      return scene;
    }
    function next() {
      const old = shot();
      if (film.rooms[old.room]) { film.rooms[old.room].dispose(); delete film.rooms[old.room]; }
      film.i++; film.t = 0; film.hold = 0;
      if (film.i >= film.shots.length) { stop(); return; }
      if (shot().build) room(shot().build);
    }

    // How open a door is at this moment of the shot
    function openness(name) {
      const d = shot().door;
      return d && d[0] === name ? smooth((film.t - d[1]) / (d[2] - d[1])) : 0;
    }

    // Move the film on. missing: how much of the island around the camera is still to be built.
    function update(dt, missing) {
      if (!film) return null;
      film.clock += dt;
      film.assets?.update(); film.music.update();
      // stay black after a cut until the new place is there, and at the start until the sky is too (but never for long)
      const waiting = missing > 0 || (film.i === 0 && film.assets && !film.assets.sky && !film.assets.failed);
      if (film.t === 0) film.sky = film.assets?.sky;   // the sky only changes at a cut, never in view
      if (film.t === 0 && !shot().room && waiting && film.hold < 2.5) film.hold += dt;
      else film.t += dt;
      if (film.t >= shot().len) { next(); if (!film) return null; }
      const s = shot(), before = film.shots[film.i - 1], t = Math.min(film.t, s.len);
      barn.show(s.id === 'barn' ? openness('barn') : s.id === 'casinodoor' ? 1 : null, !!s.sign);

      const [e, g] = s.path ? s.path(t) : [along(s.keys, t, 1), along(s.keys, t, 2)];
      if (!s.room) {
        // a drone is never quite still, and never under ground
        const c = film.clock, k = Math.min(1, Math.hypot(g[0] - e[0], g[2] - e[2]) / 40);
        g[0] += Math.sin(c * 0.7) * k * 0.5; g[1] += Math.sin(c * 0.9 + 2) * k * 0.35;
        e[1] = Math.max(e[1], Math.max(0, hAt(e[0], e[2])) + 0.9);
      }
      // the cut: out at the end of a shot, in at the start of the next
      const outF = s.cut ? 1 - (s.len - t) / FADE[s.cut] : 0;
      const into = film.i ? before.cut : 'black', inF = into ? 1 - t / FADE[into] : 0;
      cutEl.style.opacity = Math.max(0, outF, inF).toFixed(3);
      cutEl.style.background = TINT[inF > 0 ? into : s.cut || 'black'];
      titleEl.style.opacity = s.title ? Math.min(smooth((t - 0.7) / 0.7), smooth((Math.min(s.len, 5.8) - t) / 0.7)).toFixed(3) : 0;
      document.body.classList.toggle('film-night', ENG.xmas && !s.room && s.id !== 'elk');
      if (film.shown !== s) { film.shown = s; $('b').textContent = s.title?.[0] ?? ''; $('span').textContent = s.title?.[1] ?? ''; }

      const portrait = innerHeight > innerWidth, L = Math.hypot(g[0] - e[0], g[1] - e[1], g[2] - e[2]) || 1;
      const reach = Math.min(1, 38 / L);
      return { eye: e, tgt: g, room: s.room, fov: (s.room ? 1.12 : 0.95) * (portrait ? 1.22 : 1),
        waiting: film.t === 0, focus: [0, 1, 2].map(k => e[k] + (g[k] - e[k]) * reach), sun: ENG.xmas ? undefined : s.sun || SUN, haze: HAZE,
        skyTurn: ENG.xmas ? TURN.night : TURN.day, lamp: s.id === 'barn' ? inBarn(6.5, 9, 0) : null, lampOn: s.id === 'barn' ? (ENG.xmas ? 0.3 : 0.8) * openness('barn') : 0 };
    }

    function drawRoom(view, width, height, time) {
      const r = room(view.room), props = O => PROPS[view.room](O).forEach(p => film.assets?.draw(...p));
      if (view.room === 'casino') r.turn(film.t * 2.6, Math.max(0, 1 - film.t / 9));
      r.shoot({ ...view, props }, Math.min(0.05, 1 / 30), width, height, time);
    }

    // Chanterelles round the basket, except in the snow (the real ones only grow once the picking starts)
    function mushrooms() {
      const d = [], one = w.chanterelle;
      for (let k = 0; k < 46; k++) {
        const c = k % 5, a = 0.5 + c * 0.42 + Math.sin(k * 7.3) * 0.22, r = 0.9 + c % 3 * 0.75 + Math.cos(k * 3.7) * 0.3;
        const x = B.x + Math.sin(a) * r, z = B.z + Math.cos(a) * r, s = 0.075 + (k * 5 % 7) * 0.009;
        const M = ch(T(x, hAt(x, z) - 0.01, z), RY(k), RX(Math.sin(k) * 0.2), S(s, s, s)), R = ch(RY(k), RX(Math.sin(k) * 0.2));
        for (let i = 0; i < one.length; i += 11) d.push(...tp(M, one.slice(i, i + 3)), ...tp(R, one.slice(i + 3, i + 6)), ...one.slice(i + 6, i + 11));
      }
      return { d };
    }

    // ---------- in the world: scanned objects, and the doors that swing open ----------
    function doorMeshes() {
      const leaf = (dw, dh, col, trim, glass) => {   // hinged at x = 0
        const g = new Geo();
        g.box(T(dw / 2, dh / 2, 0), dw, dh, 0.05, col);
        for (const s of [-1, 1]) {
          for (const y of [0.05, dh - 0.05]) g.box(T(dw / 2, y, s * 0.035), dw, 0.1, 0.02, trim);
          for (const x of [0.05, dw - 0.05]) g.box(T(x, dh / 2, s * 0.035), 0.1, dh, 0.02, trim);
          if (glass) for (const y of [0.3, 0.7]) g.box(T(dw / 2, dh * y, s * 0.03), dw * 0.66, dh * 0.34, 0.02, [0.12, 0.2, 0.27]);
          else g.box(ch(T(dw / 2, dh / 2, s * 0.035), RZ(Math.atan2(dh, dw))), Math.hypot(dw, dh) - 0.2, 0.1, 0.02, trim);
        }
        return film.eng.mesh(g);
      };
      // the light inside
      const light = (dw, dh) => {
        const g = new Geo();
        g.quad([-dw / 2, 0, 0], [dw / 2, 0, 0], [dw / 2, dh, 0], [-dw / 2, dh, 0], [0.96, 0.8, 0.58]);
        return film.eng.mesh(g);
      };
      const white = [0.95, 0.94, 0.91];
      return {
        terrace: { w: 1.02, h: 2.1, leaf: leaf(1.02, 2.1, white, white, true), light: light(1.02, 2.1),
          M: ch(T(...house(doorAt, 0.03, TE.wallZ - 0.19)), RY(Math.atan2(TE.sr, -TE.cr))) },
        casino: { w: 1.95, h: 3.0, leaf: leaf(1.95, 3.0, [0.55, 0.13, 0.1], white), light: light(1.95, 3.0),
          M: ch(T(...atCasino(0.24, 0.02)), RY(C.h + Math.PI)) },
      };
    }
    function draw(shadow) {
      if (!film) return;
      const s = shot(), d = s.door && s.door[0] !== 'barn' ? s.door[0] : null, a = d ? openness(d) : 0;
      if (film.assets) for (const p of PROPS[s.id]?.() ?? []) film.assets.draw(...p);
      if (s.id === 'forest' && !ENG.xmas) { film.mushrooms ??= film.eng.mesh(mushrooms()); film.eng.draw(film.mushrooms, M4.id(), 0); }
      if (a <= 0.001) return;
      const o = (film.doors ??= doorMeshes())[d];
      if (!shadow) {
        film.eng.draw(o.light, o.M, 5);
        const c = [o.M[12], o.M[13] + o.h * 0.55, o.M[14]];
        ENG.glow(c[0] + o.M[8] * 0.4, c[1], c[2] + o.M[10] * 0.4, o.w * 1.3, 0.22 * a, 0.17 * a, 0.09 * a);
      }
      film.eng.draw(o.leaf, ch(o.M, T(-o.w / 2, 0, 0.03), RY(-a * 1.9)), 0);
    }

    // ---------- starting and stopping ----------
    const net = () => FILMASSETS.network(w.phone);
    // Called every frame: the film starts when the start screen has been left alone, once per visit
    function rest(dt, ready) {
      if (film || !ready || played || !w.auto || document.hidden || document.activeElement?.tagName === 'INPUT') { idle = 0; return; }
      idle += dt;
      if (idle > IDLE && net() === 'yes' && !matchMedia('(prefers-reduced-motion: reduce)').matches) start();
    }
    for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']) addEventListener(ev, () => { idle = 0; }, { passive: true, capture: true });
    addEventListener('keydown', e => {
      if (!film || e.ctrlKey || e.metaKey || e.altKey || /^(F\d|Shift|Control|Alt|Meta|CapsLock)/.test(e.code)) return;
      e.stopImmediatePropagation();
      if (e.code === 'Tab' || ((e.code === 'Enter' || e.code === 'Space') && ui.contains(e.target))) return;   // the film's own buttons
      e.preventDefault();
      if (!e.repeat) stop();
    }, true);
    ui.addEventListener('pointerdown', e => e.stopPropagation());
    // a tap on the picture also goes back; the first one on a page is what lets the browser play sound
    ui.addEventListener('click', e => { e.stopPropagation(); stop(); if (e.target.id === 'film-play') w.play(); });

    const button = document.getElementById('film-btn'), note = document.getElementById('film-note');
    const say = () => { note.textContent = { yes: '', ask: `Hämtar cirka ${FILMASSETS.MB} MB grafik, så helst på wifi`, no: 'Utan extra nedladdning på mobildata' }[net()]; };
    say();
    navigator.connection?.addEventListener?.('change', say);
    button.addEventListener('click', e => { e.stopPropagation(); AUDIO.init(); start({ download: net() !== 'no' }); });

    return { start, stop, rest, update, draw, drawRoom, get active() { return !!film; }, get sky() { return film?.sky ?? null; },
      // for tests/flyover.test.mjs
      engine: () => film?.eng, barn, clear: w.clear, wagons: w.wagons,
      state: () => film ? { shot: shot().id, t: film.t, shots: film.shots.map(s => s.id), rooms: Object.keys(film.rooms), assets: film.assets?.count ?? 0,
        failed: film.assets?.failed ?? 0, downloading: !!film.assets, bars: film.music.bars, alive: film.eng.alive, wanted: ORDER.length + 1 } : null,
      seek(id, t = 0) { while (film && shot().id !== id) next(); if (film) film.t = t; } };
  }
  return { create };
})();
