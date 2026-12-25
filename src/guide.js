// One checklist, one destination. Keep the actual world objects for moving targets.
const GUIDE = (() => {
  const items = [
    ['race', 'Coronetracet', 'Simma ut till båten Cheri vid bojen norr om Ängaberget.'],
    ['mtb', 'Cykla med Oskar i Värnamo', 'Prata med Oskar, möt honom vid ladan och hoppa in i röda Forden.'],
    ['skipbo', 'Skip-Bo', 'Gå upp på verandan till Åsas och Oskars hus på Hjärtstorp.'],
    ['svamp', 'Plocka kantareller', 'Hitta svampkorgen i skogen vid Haganäs.'],
    ['birds', 'Fågelskådning med Urban', 'Gå upp på altanen vid huset nere vid sjön och in genom altandörren.'],
    ['casino', 'Ladcasinot', 'Gå in genom dörren mot vägen på Urbans långlada uppe på Hjärtstorp.'],
    ['boat', 'Titanic, lilla gula ekan', 'Vada ut till ekan vid pålen strax utanför stranden nedanför huset.'],
    ['ryds', 'Ryds 460 med 15 hästar', 'Vada ut till den vita plastbåten framför huset. Ro ut 50 meter, dra igång motorn och kör i 20 knop.'],
    ['tractor', 'Urbans grå traktor', 'Leta upp Urban för ladnycklarna och lås upp norra ladporten på Hjärtstorp.'],
    ['wagon', 'Lifta med hövagn', 'Hoppa upp bak på en bondes hövagn längs stora vägen.'],
    ['ferry', 'Färjan Bolmsöleden', 'Gå ombord på gula bilfärjan i nordväst för att åka över till Sunnaryd.'],
    ['apples', 'Ät 25 äpplen', 'Plocka äpplen runt om på Bolmsö — eller råna bybor för +2 extraäpplen och fikaturbo.'],
    ['sanctuary', 'Skeppssättningar & bus', 'Stånga saker eller böla åt bybor. Göm dig i en grön skeppssättning för att bli av med stjärnorna.']
  ].map(([id, title, description]) => ({ id, title, description }));
  const sections = { race: 'Minispel', boat: 'Fordon & Resor', apples: 'Äventyr & Bus' };
  const prompts = {
    birds: 'Altandörren — Gå in i Urbans fågelrum',
    skipbo: 'Åsas och Oskars veranda — Gå in för Skip-Bo',
    casino: 'Dörren mot vägen — Gå in i Ladcasinot',
    boat: 'Titanic, lilla gula ekan — Vada ut för att kliva i',
    ryds: 'Ryds 460 — Vada ut till den vita båten för att kliva i',
    svamp: 'Svampkorgen vid Haganäs — Plocka kantareller med Lisa och Åsa',
    race: 'Coronet 32:an Cheri — Simma ut för Coronetracet',
    ferry: 'Färjeläget Bolmsöleden — Gå ut på bildäcket till Sunnaryd',
    ferryBack: 'Färjeläget Bolmsöleden — Gå ut på bildäcket till Bolmsö'
  };
  const $ = id => document.getElementById('guide-' + id);
  const panel = $('panel'), btn = $('btn'), wp = $('wp'), prox = $('prox'), card = $('map-tip');
  const tips = new Map(), rows = new Map(), byId = new Map(items.map(item => [item.id, item]));
  let drawn = null;   // the labels on the big map, as it was last drawn
  let arrivalRadius, ctx, points, hints, oskar, meet, waypoint = null, selected = null, mapTip = null, refreshIn = 0;
  const isOpen = () => panel.open;
  const distance = p => Math.hypot(p.x - ctx.elk.x, p.z - ctx.elk.z);
  function bearing(p) {
    // The map projects east to +x, south to +z.
    const sector = Math.round(Math.atan2(p.x - ctx.elk.x, ctx.elk.z - p.z) * 4 / Math.PI);
    return Math.round(distance(p)) + ' m ' + ['N', 'NO', 'O', 'SO', 'S', 'SV', 'V', 'NV'][(sector + 8) % 8];
  }
  function nearest(list) {
    let best, d = Infinity;
    for (const p of list) {
      if (p.got) continue;
      const r = distance(p);
      if (r < d) { d = r; best = p; }
    }
    return best;
  }
  function target(id) {
    if (id === 'mtb') return ctx.family.oskarTripOn() ? meet : oskar;
    if (id === 'tractor' && ctx.barn.state.open) return ctx.barn.tractor;
    if (id === 'apples' || id === 'sanctuary' || id === 'wagon') {
      if (id === waypoint && selected && !selected.got) return selected;
      return nearest(ctx[id]);
    }
    return points[id];
  }
  function text(el, str) { if (el.textContent !== str) el.textContent = str; }
  function visible(el, show) { if (el.hidden === show) el.hidden = !show; }
  function chooseTip(person, lines, opts, random) {
    if (!lines || !opts.onTip) return;
    const done = opts.getDone?.();
    let ids = Object.keys(lines).filter(id => !done?.has(id));
    if (!ids.length || random() >= 0.6) return;
    if (ids.length > 1) ids = ids.filter(id => id !== person.lastTip);
    const id = ids[Math.floor(random() * ids.length)];
    person.lastTip = id;
    opts.onTip(id, person.name);
    return lines[id];
  }
  function noteTip(id, name) {
    if (ctx.done.has(id)) return;
    tips.set(id, name);
    if (!isOpen()) btn.classList.add('news');
  }
  function add(parent, tag, label = '') {
    const el = document.createElement(tag);
    el.textContent = label;
    parent.appendChild(el);
    return el;
  }
  function init(options) {
    ctx = options;
    const point = ([x, z]) => ({ x, z });
    oskar = ctx.family.people.find(p => p.name === 'Oskar');
    meet = point(ctx.family.meetSpot);
    points = { race: ctx.coronet, skipbo: ctx.porch, svamp: ctx.basket, birds: point(ctx.terrace),
      boat: ctx.boat.state, ryds: ctx.ryds.state, casino: ctx.barn.casinoDoor, tractor: ctx.barn.door, ferry: point(ctx.ferry.F.a) };
    // hints belong where the elk waits: out on the pier, not in the middle of the ferry
    hints = { ...points, ferry: point(ctx.ferry.F.waitA), ferryBack: point(ctx.ferry.F.waitB) };
    for (const { id, title, description } of items) {
      if (sections[id]) add(panel, 'h3', sections[id]);
      const row = add(panel, 'article');
      row.dataset.id = id;
      const dist = add(row, 'small');
      add(row, 'strong', title);
      add(row, 'p', description);
      const status = add(row, 'span');
      const actions = add(row, 'div');
      const follow = add(actions, 'button', 'Följ'), map = add(actions, 'button', 'Visa på kartan');
      rows.set(id, { dist, status, follow });
      follow.onclick = () => {
        if (waypoint === id) clearWaypoint(); else setWaypoint(id);
        close(true);
      };
      map.onclick = () => { setWaypoint(id); ctx.showMap(target(id)); close(true); };
    }
    btn.onclick = $('pause-btn').onclick = toggle;
    $('close').onclick = () => close();
    panel.oncancel = e => { e.preventDefault(); close(); };
    wp.onclick = clearWaypoint;
    $('dismiss').onclick = closeMapTip;
    $('route').onclick = () => {
      setWaypoint(mapTip.id, mapTip.point);
      ctx.closeMap();
    };
  }
  function toggle() {
    if (isOpen()) return close();
    if (!ctx.available()) return;
    ctx.enter();
    btn.classList.remove('news');
    panel.showModal();
    btn.setAttribute('aria-expanded', 'true');
    update(0, true);
  }
  function close(chose) {
    if (!isOpen()) return;
    panel.close();
    btn.setAttribute('aria-expanded', 'false');
    ctx.leave(chose);
    update(0, true);
  }
  function refresh() {
    const count = items.filter(item => ctx.done.has(item.id)).length + '/' + items.length;
    text(btn, 'Att göra · ' + count);
    if (!isOpen()) return;
    text($('count'), count);
    const players = MPSYNC.playersByActivity();
    for (const { id } of items) {
      const row = rows.get(id), badges = [], names = players.get(id);
      if (ctx.done.has(id)) badges.push('Klart ✓');
      else {
        if (id === 'apples') badges.push(ctx.got() + '/25');
        if (id === 'tractor' && ctx.barn.state.keys) badges.push('Har nycklar');
        if (tips.has(id)) badges.push('Tips från ' + tips.get(id));
      }
      if (names?.length) badges.push(names.join(', ') + ' är här nu');
      text(row.status, badges.join(' · '));
      text(row.dist, bearing(target(id)));
      text(row.follow, waypoint === id ? 'Sluta följa' : 'Följ');
    }
  }
  function setWaypoint(id, p = target(id)) {
    if (!byId.has(id) || !p) return;
    waypoint = id; selected = p;
    // From the starting yard the terrace is already within 15 m. Still show the way to its door.
    // Viking sanctuaries only clear stars within 7.8 m, so keep the route active until inside.
    arrivalRadius = id === 'sanctuary' ? 6 : distance(p) < 15 ? 3 : 15;
    showWaypoint();
  }
  function clearWaypoint() {
    waypoint = selected = null;
    visible(wp, false);
  }
  function showWaypoint() {
    const show = !!waypoint && ctx.playing() && !isOpen();
    if (show) text(wp, 'Mål: ' + byId.get(waypoint).title + ' · ' + bearing(target(waypoint)) + '  ✕');
    visible(wp, show);
  }
  function nearby() {
    let closest = 16, hint = '';
    for (const id in hints) {
      const d = distance(hints[id]);
      if (d >= closest || !ctx.ready(id)) continue;
      if (id === 'tractor' && ctx.barn.state.open) continue;
      if (id === 'boat' && ctx.boat.npc) continue;   // Gösta is out in it
      closest = d;
      if (id.startsWith('ferry') && !ctx.ferry.docked(id === 'ferryBack')) { hint = 'Färjeläget Bolmsöleden — Färjan är ute, vänta här'; continue; }
      hint = id === 'tractor' ? (ctx.barn.state.keys ? 'Norra ladporten — Gå fram för att låsa upp traktorn'
        : 'Norra ladporten är låst — Leta upp Urban för nycklarna') : prompts[id];
    }
    return hint;
  }
  function update(dt, force = false) {
    const playing = ctx.playing() && !isOpen();
    const canHint = playing && ctx.walking() && !ctx.big();
    if (!canHint) visible(prox, false);
    if (!playing) visible(wp, false);
    refreshIn -= dt;
    if (!force && refreshIn > 0) return;
    refreshIn = 0.15;
    refresh();
    if (playing && waypoint && !ctx.big() && waypoint !== 'wagon' && waypoint !== 'mtb' &&
        distance(target(waypoint)) < arrivalRadius) clearWaypoint();
    showWaypoint();
    if (canHint) {
      const hint = nearby();
      if (hint) text(prox, hint);
      visible(prox, !!hint);
    }
  }
  function reset() {
    close(true); clearWaypoint(); closeMapTip();
    tips.clear(); btn.classList.remove('news');
    visible(prox, false);
    refreshIn = 0;
  }

  function closeMapTip() { mapTip = null; visible(card, false); }
  function hitMapLandmark(x, y, P, radius) {
    // A name belongs to the icon beside it
    const label = drawn && MAP_LABELS.hit(drawn, x, y);
    if (label?.at) ({ x, y } = label.at);
    let hit = null;
    function consider(id, point, icon = point) {
      const [u, v] = P(icon.x, icon.z), d = Math.hypot(u - x, v - y);
      if (d < radius) { radius = d; hit = { id, point }; }
    }
    for (const { id } of items) {
      if (Array.isArray(ctx[id])) {
        for (const p of ctx[id]) if (!p.got) consider(id, p);
      } else consider(id, target(id));
    }
    consider('ferry', points.ferry, ctx.ferry.st);
    consider('skipbo', points.skipbo, ctx.house);
    if (!hit) return !!label;   // a place without a card: the map stays open
    mapTip = hit;
    const item = byId.get(hit.id);
    text($('title'), item.title);
    text($('description'), item.description);
    text($('status'), (ctx.done.has(hit.id) ? 'Klart ✓ · ' : '') + bearing(hit.point));
    visible(card, true);
    return true;
  }
  // Both the farm and the guide use the same inset and label bounds.
  function edgeArrow(mx, W, H, k, x, y, label, color, round = MAP_LABELS.open(W, H, k)) {
    const dx = x - W / 2, dy = y - H / 2;
    const f = Math.min((W / 2 - 11 * k) / Math.abs(dx), (H / 2 - 11 * k) / Math.abs(dy));
    const u = W / 2 + f * dx, v = H / 2 + f * dy;
    mx.save();
    mx.save(); mx.translate(u, v); mx.rotate(Math.atan2(dy, dx)); mx.scale(k, k);
    mx.beginPath(); mx.moveTo(8, 0); mx.lineTo(-6, -6); mx.lineTo(-6, 6); mx.closePath();
    mx.lineWidth = 2; mx.strokeStyle = '#063a2b'; mx.stroke(); mx.fillStyle = color; mx.fill(); mx.restore();
    mx.font = 'bold ' + 10 * k + 'px system-ui'; mx.textAlign = 'center'; mx.textBaseline = 'middle';
    const margin = mx.measureText(label).width / 2 + 3 * k;
    // beside the arrow, but off the elk in the middle and off other labels
    const lx = Math.max(margin, Math.min(W - margin, u)), dir = v > H / 2 ? -k : k;
    const ly = MAP_LABELS.centred(mx, label, lx, [16, -16, 29, -29, 42, -42].map(d => v + d * dir), round);
    MAP_LABELS.marker(round, u, v, 8 * k);
    if (ly !== null) {
      mx.strokeStyle = '#063a2b'; mx.lineWidth = 3 * k; mx.fillStyle = '#ffefac';
      mx.strokeText(label, lx, ly); mx.fillText(label, lx, ly);
    }
    mx.restore();
  }
  function drawMapOverlay(P, mx, W, H, big, T, mapLabels) {
    if (big) drawn = mapLabels;
    if (!waypoint && !big) return;
    mx.save();
    const k = W / Math.max(40, mx.canvas.clientWidth);
    function ring(p) {
      const [x, y] = P(p.x, p.z);
      mx.beginPath(); mx.arc(x, y, (11 + Math.sin(T * 4) * 2) * k, 0, Math.PI * 2);
      mx.strokeStyle = '#064934'; mx.lineWidth = 5 * k; mx.stroke();
      mx.strokeStyle = '#ffdb60'; mx.lineWidth = 2.5 * k; mx.stroke();
    }
    if (big) {
      // In the two crowded yards, give the focused destination first choice of label space.
      const focus = mapTip?.id || waypoint || (ctx.family.oskarTripOn() ? 'mtb' : null);
      const labels = { boat: 'Titanic', ryds: 'Ryds 460', tractor: 'Traktorn', ferry: 'Färjeläget', mtb: 'Oskar',
        casino: 'Ladcasinot', skipbo: 'Åsa & Oskar', birds: 'Fågelrummet' };
      const round = mapLabels || MAP_LABELS.open(W, H, k);
      const visible = [];
      for (const id of Object.keys(labels).sort((a, b) => (b === focus) - (a === focus))) {
        const p = id === 'skipbo' ? ctx.house : target(id), [x, y] = P(p.x, p.z);
        if (x < 0 || x > W || y < 0 || y > H) continue;
        if (id !== 'skipbo' && id !== 'casino' && id !== 'birds') {
          mx.beginPath(); mx.arc(x, y, 4 * k, 0, 7);
          mx.fillStyle = '#107553'; mx.fill(); mx.lineWidth = 1.5 * k; mx.strokeStyle = '#fff'; mx.stroke();
          MAP_LABELS.marker(round, x, y, 5 * k);
        }
        visible.push({ id, x, y });
      }
      mx.font = 'bold ' + 11 * k + 'px system-ui'; mx.textAlign = 'left'; mx.textBaseline = 'middle';
      for (const { id, x, y } of visible) {
        const label = labels[id], pos = MAP_LABELS.place(mx, label, x, y, round, id === focus ? 15 : 8, 0);
        if (!pos) continue;
        mx.fillStyle = 'white'; mx.strokeStyle = '#153529'; mx.lineWidth = 3 * k;
        mx.strokeText(label, pos.x, pos.y); mx.fillText(label, pos.x, pos.y);
      }
      if (mapTip) ring(mapTip.point);
    }
    if (waypoint) {
      const p = target(waypoint), [x, y] = P(p.x, p.z);
      if (big || (x >= 0 && y >= 0 && x <= W && y <= H)) ring(p);
      else edgeArrow(mx, W, H, k, x, y, Math.round(distance(p)) + ' m', '#ffdb60', mapLabels);
    }
    mx.restore();
  }
  return { items, init, update, reset, toggle, close, isOpen, chooseTip, noteTip, setWaypoint, clearWaypoint,
    nearest, edgeArrow, hitMapLandmark, closeMapTip, drawMapOverlay, getWaypoint: () => waypoint, getProx: () => prox.hidden ? '' : prox.textContent,
    getTips: () => Object.fromEntries(tips), getMapTip: () => mapTip?.id || null };
})();
