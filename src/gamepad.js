// Playing with a gamepad: the Steam Deck's own controls, or any controller the browser knows.
// Sticks and triggers drive the elk, the vehicles and the minigames. Everything with buttons on the screen (menus, start
// cards, the card table...) gets a yellow frame that the D-pad or the left stick moves; A presses what is framed.
// Actions that have a key go through the game's own key handling, so a button never does more than its key would.
// The gamepad takes over at its first input (body.pad) and lets go when the keyboard, mouse or screen is used.
function createGamepad(ctx) {
  const A = 0, B = 1, X = 2, Y = 3, L1 = 4, R1 = 5, L2 = 6, R2 = 7, VIEW = 8, MENU = 9, R3 = 11, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;
  const DEAD = 0.18, WAKE = 0.4;

  // What the rest of the game reads. All zero while a menu has the sticks.
  const pad = { on: false, x: 0, y: 0, lt: 0, rt: 0, fast: false, port: false, starboard: false, neutral: false, poll, off };
  const raw = { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0 };
  let down = [], was = [];
  const hit = b => !!down[b] && !was[b];

  function stick(x = 0, y = 0) {   // round dead zone, and the full range outside it
    const l = Math.hypot(x, y);
    if (l < DEAD) return [0, 0];
    const k = Math.min(1, (l - DEAD) / (0.95 - DEAD)) / l;
    return [x * k, y * k];
  }
  function read() {
    let gp = null;
    try {
      const all = [...(navigator.getGamepads?.() || [])].filter(p => p && p.connected);
      const used = p => p.buttons.some(b => b.pressed) || p.axes.slice(0, 4).some(a => Math.abs(a) > WAKE);
      gp = all.find(used) || all.find(p => p.mapping === 'standard') || all[0];
    } catch (e) {}   // a page may be forbidden to read gamepads
    if (gp && !document.hasFocus()) gp = null;
    was = down;
    down = gp ? gp.buttons.map(b => b.pressed || b.value > 0.5) : [];
    const ax = gp ? gp.axes : [];
    [raw.lx, raw.ly] = stick(ax[0], ax[1]);
    [raw.rx, raw.ry] = stick(ax[2], ax[3]);
    raw.lt = gp?.buttons[L2]?.value || 0; raw.rt = gp?.buttons[R2]?.value || 0;
    return !!gp && (down.some((d, i) => d && !was[i]) || ax.slice(0, 4).some(a => Math.abs(a) > WAKE));
  }

  function key(code) {
    ctx.releaseMouse();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }));
    document.body.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
  }
  // Keys held down for as long as a button is, for the bike games
  let held = new Set();
  function hold(codes) {
    for (const c of held) if (!codes.includes(c)) ctx.keys[c] = 0;
    for (const c of codes) ctx.keys[c] = 1;
    held = new Set(codes);
  }

  // ---------- the frame that moves between the buttons ----------
  // Front to back: the first one that is showing has the controls
  const ROOTS = ['#gl-lost.on', '#ck-ask', '#guide-panel[open]', '#mp-chat.open', '#mp-players:not([hidden])', '#guide-map-tip:not([hidden])',
    '#intro.on', '#pause.on', '#win.on', '#end.on', '#svamp-end', '#mtb-ask', '#mtb-hud .panel', '#race-hud .panel', '#sb-over', '#skipbo',
    '#casino', '#birdroom', '#birds'];
  const ITEMS = 'button,input,select,#skipbo [data-h],#skipbo [data-src],#skipbo [data-d],#skipbo [data-b],#birdroom [data-item]';
  const WAY_OUT = '#bd-quit,#sb-exit,#casino header button';   // Menu does this; the frame must not land on it by itself
  const FIRST = '#go:enabled,#resume,#save:enabled,#mp-chat-in,#guide-panel article button';
  const shown = el => el.checkVisibility ? el.checkVisibility({ visibilityProperty: true }) : el.getClientRects().length > 0;
  const centre = r => [r.left + r.width / 2, r.top + r.height / 2];
  const ring = document.createElement('div');
  ring.id = 'pad-ring'; ring.hidden = true;
  const bar = document.createElement('div');
  bar.id = 'pad-bar'; bar.hidden = true;
  document.body.append(bar, ring);

  // Started from a Steam Deck's library (deck/install.sh): until the controls are heard from, say what to do if they never are
  const note = document.getElementById('deck-note');
  note.hidden = !/[?&]deck(=|&|$)/.test(location.search);

  let root = null, rootAge = 0, cur = null, moved = false, index = 0, sign = '', at = [0, 0], editing = false;
  let rep = 0, repDir = '';
  function menu() {
    for (const s of ROOTS) { const el = document.querySelector(s); if (el && shown(el)) return el; }
    return null;
  }
  const items = () => [...root.querySelectorAll(ITEMS)].filter(el => !el.disabled && !el.matches(WAY_OUT) && shown(el));
  const name = el => el.id || ['h', 'src', 'd', 'b', 'item'].filter(k => el.dataset[k] !== undefined).map(k => k + el.dataset[k]).join();
  function first(list) {
    const f = root.querySelector(FIRST), box = CHOICES.current();
    return list.includes(f) ? f : (box && root.contains(box) && list.find(el => box.contains(el))) || list[0];
  }
  function nearest(list) {
    const d = el => { const c = centre(el.getBoundingClientRect()); return Math.hypot(c[0] - at[0], c[1] - at[1]); };
    return list.reduce((a, b) => d(b) < d(a) ? b : a);
  }
  // Many screens are written anew after every press: find the same button again, or the best one on the new screen
  function settle(list) {
    const now = (root.querySelector('h2')?.textContent || '') + list.length;
    if (!list.length) cur = null;
    else if (!moved) cur = first(list);
    else if (!list.includes(cur)) {
      const id = cur && name(cur), same = id && list.find(el => name(el) === id);
      if (same) cur = same;
      else if (root.id === 'skipbo') cur = nearest(list);
      else if (now === sign && list[index]) cur = list[index];
      else { cur = first(list); moved = false; }
    }
    sign = now; index = list.indexOf(cur);
  }
  function step(list, dx, dy) {
    if (!cur) return;
    const r = cur.getBoundingClientRect(), [cx, cy] = centre(r);
    let best = null, bd = Infinity;
    for (const el of list) {
      if (el === cur) continue;
      const q = el.getBoundingClientRect(), [x, y] = centre(q);
      const along = (x - cx) * dx + (y - cy) * dy;
      if (along < 4) continue;
      const gap = dx ? Math.max(0, q.top - r.bottom, r.top - q.bottom) : Math.max(0, q.left - r.right, r.left - q.right);
      // straight ahead first; something beside the way only counts when it is really in that direction
      if (gap && along < gap * 0.5) continue;
      const d = along + gap * 3 + (dx ? Math.abs(y - cy) : Math.abs(x - cx)) * 0.3;
      if (d < bd) { bd = d; best = el; }
    }
    if (!best) return;
    if (root.contains(document.activeElement)) document.activeElement.blur();
    cur = best; moved = true;
    cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function direction(dt, sticks) {
    let d = down[UP] ? 'u' : down[DOWN] ? 'd' : down[LEFT] ? 'l' : down[RIGHT] ? 'r' : '';
    if (!d && sticks && Math.hypot(raw.lx, raw.ly) > 0.5) {
      d = Math.abs(raw.lx) > Math.abs(raw.ly) ? (raw.lx < 0 ? 'l' : 'r') : (raw.ly < 0 ? 'u' : 'd');
    }
    if (!d) { repDir = ''; return null; }
    if (d !== repDir) { repDir = d; rep = 0.38; } else if ((rep -= dt) > 0) return null; else rep = 0.11;
    return { u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] }[d];
  }
  function change(el, by) {
    if (el.tagName === 'SELECT') {
      const i = Math.max(0, Math.min(el.options.length - 1, el.selectedIndex + by));
      if (i === el.selectedIndex) return;
      el.selectedIndex = i;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      if (by > 0) el.stepUp(); else el.stepDown();
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  function press() {
    if (!cur) return;
    if (cur.tagName === 'SELECT') { editing = !editing; return; }
    if (cur.tagName === 'INPUT') { if (cur.type !== 'range') cur.focus(); return; }
    moved = true;
    cur.click();
  }
  // B is one step back. In the middle of a round it does nothing, so a slip never costs the player the game: Menu leaves.
  function back() {
    const b = [...root.querySelectorAll('button.back')].find(shown);
    if (b) { b.click(); return; }
    if (root.id === 'skipbo' || root.querySelector('#bd-opts') || (root.id === 'casino' && !root.querySelector('.hall'))) return;
    key('Escape');
  }
  function drive(dt) {
    const soft = root.id === 'mtb-ask';   // Oskar asks while the elk runs on: only the D-pad belongs to his question
    settle(items());
    const list = items(), dir = direction(dt, !soft);
    if (dir) {
      if (editing) change(cur, dir[0] || dir[1]);
      else if (dir[0] && cur?.type === 'range') change(cur, dir[0]);
      else step(list, ...dir);
    }
    if ((raw.rx || raw.ry) && !soft && !ctx.look(raw.rx * dt, raw.ry * dt)) {
      const box = [root, ...root.querySelectorAll('*')].find(el => el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY));
      if (box) box.scrollTop += raw.ry * dt * 900;
    }
    // a card that has just come up must not be answered by a jump the player was already making
    if (rootAge < 0.3) return;
    if (hit(A)) press();
    else if (editing) { if (hit(B)) editing = false; }
    else if (hit(B)) back();
    else if (hit(MENU)) key('Escape');
    else if (hit(VIEW) && root.id === 'guide-map-tip') key('KeyM');
  }
  function drawRing(map) {
    ring.classList.toggle('aim', map);
    if (map) {   // the middle of the big map is what A picks
      const [x, y] = centre(document.getElementById('mm').getBoundingClientRect());
      if (ring.parentNode !== document.body) document.body.append(ring);
      ring.hidden = false;
      ring.style.cssText = `left:${x - 18}px;top:${y - 18}px;width:36px;height:36px`;
      return;
    }
    const el = root && root.isConnected && cur && cur.isConnected && shown(cur) ? cur : null;
    ring.hidden = !el;
    if (!el) return;
    // a dialog lies in the browser's top layer, above everything outside it
    const home = root.tagName === 'DIALOG' ? root : document.body;
    if (ring.parentNode !== home) home.append(ring);
    const r = el.getBoundingClientRect();
    at = centre(r);
    ring.classList.toggle('editing', editing);
    ring.style.cssText = `left:${r.left - 4}px;top:${r.top - 4}px;width:${r.width + 8}px;height:${r.height + 8}px`;
  }

  // ---------- the line at the bottom that tells what the buttons do ----------
  const LEAVE = ['Meny', 'Tillbaka till Bolmsö'];
  const HELP = {
    walk: [['Vänster spak', 'Spring'], ['R2', 'Galopp'], ['Höger spak', 'Titta'], ['A', 'Hoppa'], ['X', 'Stånga'], ['B', 'Böla'], ['Y', 'Att göra'], ['Visa', 'Karta'], ['Meny', 'Paus']],
    picking: [['Vänster spak', 'Spring'], ['Stå still', 'Plocka'], ['R2', 'Galopp'], ['Höger spak', 'Titta'], ['Visa', 'Karta'], ['Meny', 'Avsluta tävlingen']],
    tractor: [['Vänster spak', 'Kör och styr'], ['R2', 'Full gas'], ['L2', 'Backa'], ['A', 'Kliv av'], ['Visa', 'Karta'], ['Meny', 'Paus']],
    boat: [['Vänster spak', 'Ro och styr'], ['R2', 'Elmotor'], ['L2', 'Backa'], ['A', 'Kliv ur'], ['Visa', 'Karta'], ['Meny', 'Paus']],
    ryds: [['Vänster spak', 'Ro, gasa och styr'], ['X', 'Dra i startsnöret'], ['R2', 'Gasa'], ['L2', 'Backa'], ['A', 'Kliv ur'], ['Visa', 'Karta'], ['Meny', 'Paus']],
    passenger: [['Höger spak', 'Titta'], ['A', 'Kliv ur'], ['Visa', 'Karta'], ['Meny', 'Paus']],
    map: [['Spak', 'Flytta kartan'], ['R2 / L2', 'Zooma'], ['A', 'Visa platsen i mitten'], ['X', 'Till älgen'], ['B', 'Stäng']],
    race: [['Vänster spak', 'Ratt'], ['R2 / L2', 'Gasreglagen fram och bak'], ['+ L1 / R1', 'Bara babord / styrbord'], ['X', 'Neutral'], LEAVE],
    mtb: [['Vänster spak', 'Styr'], ['A', 'Hoppa eller pumpa'], ['B', 'Bromsa'], LEAVE],
    film: [['A', 'Spela'], ['B', 'Tillbaka']],
    menu: [['Styrkors', 'Flytta'], ['A', 'Välj'], ['B', 'Tillbaka']],
    round: [['Styrkors', 'Flytta'], ['A', 'Välj'], LEAVE],
  };
  let barMode = '';
  function help(mode) {
    if (mode === barMode) return;
    barMode = mode;
    bar.hidden = !HELP[mode];
    bar.className = mode === 'menu' || mode === 'round' ? 'low' : '';
    bar.replaceChildren(...(HELP[mode] || []).map(([b, text]) => {
      const s = document.createElement('span'), k = document.createElement('b');
      k.textContent = b; s.append(k, ' ' + text);
      return s;
    }));
  }

  // ---------- once a frame ----------
  function rest() { pad.x = pad.y = pad.lt = pad.rt = 0; pad.fast = pad.port = pad.starboard = pad.neutral = false; }
  function off() {
    if (!pad.on) return;
    pad.on = false;
    document.body.classList.remove('pad');
    rest(); hold([]); help(''); root = cur = null; ring.hidden = true;
    ctx.onChange();
  }
  function sticks() {
    pad.x = raw.lx; pad.y = -raw.ly; pad.lt = raw.lt; pad.rt = raw.rt; pad.fast = raw.rt > 0.5;
    pad.port = !!down[L1]; pad.starboard = !!down[R1]; pad.neutral = !!down[X];
  }
  const curve = v => v * Math.abs(v);   // small pushes for aiming, full speed at the edge
  function poll(dt) {
    const fresh = read();
    if (fresh && !pad.on) {
      pad.on = note.hidden = true;
      document.body.classList.add('pad');
      ctx.onChange();
    }
    if (!pad.on) return;
    if (down.some((d, i) => d && !was[i])) ctx.wakeAudio();
    if (fresh) dispatchEvent(new Event('pointermove'));   // someone is here: the intro film waits
    rest();
    const mode = ctx.mode(), next = mode === 'film' ? null : menu();
    if (next !== root) { root = next; cur = null; moved = editing = false; rootAge = 0; repDir = 'new'; rep = 0.2; }
    rootAge += dt;
    const bike = mode === 'mtb' && !root;
    hold(!bike ? [] : [down[A] && 'Space', (raw.lx < -0.35 || down[LEFT]) && 'ArrowLeft', (raw.lx > 0.35 || down[RIGHT]) && 'ArrowRight',
      (down[B] || down[X] || down[L2]) && 'ArrowDown', down[R2] && 'ArrowUp'].filter(Boolean));
    if (mode === 'film') {
      if (hit(A)) ctx.film(true); else if (down.some((d, i) => d && !was[i])) ctx.film(false);
    } else if (root) {
      if (root.id === 'mtb-ask') { sticks(); ctx.camera(curve(raw.rx) * dt, curve(raw.ry) * dt); }
      drive(dt);
    } else if (mode === 'race' || mode === 'mtb') {
      sticks();
      if (hit(MENU)) key('Escape');
    } else if (mode === 'map') {
      const m = ctx.map;
      if (raw.lx || raw.ly || raw.rx || raw.ry) m.pan((raw.lx + raw.rx) * dt, (raw.ly + raw.ry) * dt);
      const z = raw.rt - raw.lt + (down[R1] ? 1 : 0) - (down[L1] ? 1 : 0);
      if (z) m.zoom(Math.exp(-z * dt * 1.6));
      if (hit(A)) m.pick(); else if (hit(X)) m.home();
      else if (hit(B) || hit(MENU)) key('Escape'); else if (hit(VIEW)) key('KeyM');
    } else if (HELP[mode]) {
      sticks();
      ctx.camera(curve(raw.rx) * dt, curve(raw.ry) * dt);
      if (hit(A)) ctx.jump();
      if (hit(X)) ctx.ram();
      if (hit(B)) ctx.bellow();
      if (hit(R3)) ctx.zoom();
      if (hit(Y)) key('KeyG'); else if (hit(VIEW)) key('KeyM'); else if (hit(MENU)) key('Escape');
      else if (hit(UP)) key('KeyP'); else if (hit(DOWN)) key('KeyT');
    }
    // the press may have opened, closed or rewritten a screen: frame what is there now
    if (root && shown(root)) settle(items());
    help(mode === 'film' ? 'film' : !root ? mode : root.id === 'mtb-ask' ? 'menu'
      : root.id === 'skipbo' || root.querySelector('#bd-opts') || (root.id === 'casino' && !root.querySelector('.hall,.back')) ? 'round' : 'menu');
    drawRing(mode === 'map' && !root);
  }

  for (const type of ['keydown', 'pointerdown', 'mousemove', 'wheel']) {
    addEventListener(type, e => {
      if (e.isTrusted && (type !== 'mousemove' || Math.abs(e.movementX) + Math.abs(e.movementY) > 2)) off();
    }, { capture: true, passive: true });
  }
  return pad;
}
