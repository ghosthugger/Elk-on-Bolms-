function createMinimap({
    mm, mx, mapImg, mmButtons, Wd, ox, oz, WM, HM, elk, APPLES, SANCTUARIES, lootDrops,
    FARMX, FAMX, SVX, BARNX, corB, COR_AT, TANNX, FERRYRUN, BDX, TERRACE_INFO, SBX, H10,
}) {
  return function drawMap(T, camYaw, mmBig, mmZoom, mmCenter) {
    const W = mm.width, H = mm.height;
    if (!mapImg.complete) return;
    let P;
    if (Wd.stream) {
      // Whole Bolmsö is 18 km long: show a window around the elk (tap the map for a wider view)
      const viewW = mmBig ? mmZoom : 900, viewH = viewW * H / W;
      const cen = mmBig && mmCenter ? mmCenter : { x: elk.x, z: elk.z };
      const vx0 = cen.x - viewW / 2, vz0 = cen.z - viewH / 2;
      const iw = mapImg.naturalWidth, ih = mapImg.naturalHeight;
      mx.fillStyle = '#76aad6';
      mx.fillRect(0, 0, W, H);
      mx.drawImage(mapImg, ((vx0 - ox) / WM) * iw, ((vz0 - oz) / HM) * ih, (viewW / WM) * iw, (viewH / HM) * ih, 0, 0, W, H);
      P = (x, z) => [((x - vx0) / viewW) * W, ((z - vz0) / viewH) * H];
      if (FARMX) FARMX.minimap(P, mx, mmBig, W, H, elk.x, elk.z, W / Math.max(40, mm.clientWidth || W));
      if (FAMX) FAMX.minimap(P, mx, mmBig, W / Math.max(40, mm.clientWidth || W));
      if (SVX) SVX.minimap(P, mx, mmBig, W / Math.max(40, mm.clientWidth || W));
      if (BARNX) BARNX.minimap(P, mx, mmBig, W / Math.max(40, mm.clientWidth || W));
      if (corB) {
        const [cx, cy] = P(COR_AT.x, COR_AT.z), k = W / Math.max(40, mm.clientWidth || W);
        mx.fillStyle = '#fff'; mx.strokeStyle = '#123'; mx.lineWidth = 1.5 * k;
        mx.beginPath(); mx.ellipse(cx, cy, 6 * k, 2.6 * k, 0, 0, 7); mx.fill(); mx.stroke();
        if (mmBig) { mx.font = `${Math.round(11 * k)}px system-ui`; mx.fillStyle = '#fff'; mx.fillText('Coronetracet', cx + 8 * k, cy + 4 * k); }
      }
      if (TANNX) {
        const [tx2, ty2] = P(TANNX.at[0], TANNX.at[1]), k = W / Math.max(40, mm.clientWidth || W);
        mx.fillStyle = '#e3000b'; mx.strokeStyle = '#fff'; mx.lineWidth = 1.5 * k;
        mx.beginPath(); mx.arc(tx2, ty2, 4.5 * k, 0, 7); mx.fill(); mx.stroke();
        if (mmBig) { mx.font = `${Math.round(11 * k)}px system-ui`; mx.fillStyle = '#fff'; mx.fillText('ICA To Go · Qstar', tx2 + 7 * k, ty2 + 4 * k); }
      }
      if (FERRYRUN) {
        const [fx2, fy2] = P(FERRYRUN.st.x, FERRYRUN.st.z), k = W / Math.max(40, mm.clientWidth || W);
        mx.fillStyle = '#f2c21c'; mx.strokeStyle = '#123'; mx.lineWidth = 1.5 * k;
        mx.fillRect(fx2 - 4 * k, fy2 - 4 * k, 8 * k, 8 * k); mx.strokeRect(fx2 - 4 * k, fy2 - 4 * k, 8 * k, 8 * k);
        if (mmBig) { mx.font = `${Math.round(11 * k)}px system-ui`; mx.fillStyle = '#fff'; mx.fillText('Färjan Bolmsöleden', fx2 + 7 * k, fy2 + 4 * k); }
      }
      if (BDX && TERRACE_INFO) {
        const [bx, by] = P(TERRACE_INFO.door[0], TERRACE_INFO.door[1]), k = W / Math.max(40, mm.clientWidth || W);
        mx.fillStyle = '#3f7a4a'; mx.strokeStyle = '#fff'; mx.lineWidth = 1.5 * k;
        mx.beginPath(); mx.arc(bx, by, 4 * k, 0, 7); mx.fill(); mx.stroke();
        if (mmBig) { mx.font = `${Math.round(11 * k)}px system-ui`; mx.fillStyle = '#fff'; mx.fillText('Fågelrummet', bx + 7 * k, by + 4 * k); }
      }
      if (SBX && H10) {
        const [hx, hy] = P(H10.x, H10.z), k = W / Math.max(40, mm.clientWidth || W);
        mx.fillStyle = '#fff'; mx.strokeStyle = '#c62828'; mx.lineWidth = 1.5 * k;
        mx.fillRect(hx - 4 * k, hy - 5.5 * k, 8 * k, 11 * k); mx.strokeRect(hx - 4 * k, hy - 5.5 * k, 8 * k, 11 * k);
        if (mmBig) { mx.font = `${Math.round(11 * k)}px system-ui`; mx.fillStyle = '#fff'; mx.fillText('Åsa & Oskar', hx + 7 * k, hy + 4 * k); }
      }
      if (BARNX && BARNX.casinoDoor) {
        const [cx, cy] = P(BARNX.casinoDoor.x, BARNX.casinoDoor.z), k = W / Math.max(40, mm.clientWidth || W);
        mx.fillStyle = '#e6b968'; mx.strokeStyle = '#144c3a'; mx.lineWidth = 1.5 * k;
        mx.beginPath(); mx.arc(cx, cy, 4 * k, 0, 7); mx.fill(); mx.stroke();
        if (mmBig) { mx.font = `${Math.round(11 * k)}px system-ui`; mx.fillStyle = '#fff'; mx.fillText('Ladcasinot', cx + 7 * k, cy + 4 * k); }
      }
    } else {
      mx.drawImage(mapImg, 0, 0, W, H);
      P = (x, z) => [((x - ox) / WM) * W, ((z - oz) / HM) * H];
    }

    // Remaining apples (golden dots; orange ring for yard/orchard apples)
    for (let i = 0; i < APPLES.length; i++) {
      const a = APPLES[i];
      if (a.got) continue;
      const [x, y] = P(a.x, a.z);
      mx.fillStyle = a.yard ? '#ff6a3a' : '#ffd23a';
      mx.strokeStyle = '#4a1200';
      mx.lineWidth = 1.2;
      mx.beginPath();
      mx.arc(x, y, mmBig ? 4.2 : 3.2, 0, 7);
      mx.fill();
      mx.stroke();
    }

    // Nearest remaining apple: arrow on the map edge when it's outside the view
    {
      let best = null, bd = Infinity;
      for (const a of APPLES) {
        if (a.got) continue;
        const d = Math.hypot(a.x - elk.x, a.z - elk.z);
        if (d < bd) { bd = d; best = a; }
      }
      if (best) {
        const [ax, ay] = P(best.x, best.z), [ex, ey] = P(elk.x, elk.z);
        const m = 14;
        if (ax < m || ay < m || ax > W - m || ay > H - m) {
          const dx = ax - ex, dy = ay - ey;
          const cx = W / 2, cy = H / 2;
          const t = Math.min(Math.abs((W / 2 - m) / (dx || 1e-6)), Math.abs((H / 2 - m) / (dy || 1e-6)));
          const qx = cx + dx * t, qy = cy + dy * t, ang = Math.atan2(dy, dx);
          const s = mmBig ? 13 : 11;
          mx.save(); mx.translate(qx, qy); mx.rotate(ang);
          mx.fillStyle = '#ffd23a'; mx.strokeStyle = '#4a1200'; mx.lineWidth = 2;
          mx.beginPath(); mx.moveTo(s, 0); mx.lineTo(-s * 0.7, -s * 0.7); mx.lineTo(-s * 0.35, 0); mx.lineTo(-s * 0.7, s * 0.7); mx.closePath();
          mx.fill(); mx.stroke(); mx.restore();
          const label = bd > 950 ? (bd / 1000).toFixed(1) + ' km' : Math.round(bd) + ' m';
          mx.font = `700 ${mmBig ? 17 : 15}px system-ui,sans-serif`;
          mx.textAlign = 'center'; mx.textBaseline = 'middle';
          const lx = Math.max(30, Math.min(W - 30, qx - Math.cos(ang) * 30)), ly = Math.max(14, Math.min(H - 14, qy - Math.sin(ang) * 24));
          mx.lineWidth = 3.5; mx.strokeStyle = '#000a'; mx.strokeText('🍎 ' + label, lx, ly);
          mx.fillStyle = '#fff'; mx.fillText('🍎 ' + label, lx, ly);
        }
      }
    }

    // Home pin
    const [hx, hy] = P(0, 0);
    mx.fillStyle = '#e0332a';
    mx.strokeStyle = '#fff';
    mx.lineWidth = 1.5;
    mx.beginPath();
    mx.arc(hx, hy, mmBig ? 5.2 : 4.0, 0, 7);
    mx.fill();
    mx.stroke();

    // Nearby/chasing wolves (orange-red diamond)
    const wList = WOLVES.getMinimapWolves(elk.x, elk.z);
    for (let i = 0; i < wList.length; i++) {
      const [wx, wy] = P(wList[i].x, wList[i].z);
      mx.fillStyle = wList[i].chasing ? '#ff3b30' : '#ff9f43';
      mx.strokeStyle = '#111';
      mx.lineWidth = 1.2;
      const r = mmBig ? 5.5 : 4.5;
      mx.beginPath();
      mx.moveTo(wx, wy - r); mx.lineTo(wx + r, wy); mx.lineTo(wx, wy + r); mx.lineTo(wx - r, wy);
      mx.closePath();
      mx.fill(); mx.stroke();
    }

    // Viking Stone Sanctuaries (emerald diamond-ring icons on radar!)
    for (let i = 0; i < SANCTUARIES.length; i++) {
      const [sx, sy] = P(SANCTUARIES[i].x, SANCTUARIES[i].z);
      mx.fillStyle = '#10b981';
      mx.strokeStyle = '#ffffff';
      mx.lineWidth = 1.6;
      const r = mmBig ? 6.2 : 4.8;
      mx.beginPath();
      mx.arc(sx, sy, r, 0, 7);
      mx.fill();
      mx.stroke();
      if (mmBig) { const k = W / Math.max(40, mm.clientWidth || W); mx.font = `${Math.round(11 * k)}px system-ui`; mx.fillStyle = '#fff'; mx.fillText('Skeppsättning', sx + 7 * k, sy + 4 * k); }
    }

    // Dynamic loot drops (bright pulsing gold/cyan blips!)
    for (let i = 0; i < lootDrops.length; i++) {
      const d = lootDrops[i];
      const [lx, ly] = P(d.x, d.z);
      mx.fillStyle = d.kind === 'fika' ? '#ffcf33' : '#ff4757';
      mx.strokeStyle = '#fff';
      mx.lineWidth = 1.4;
      mx.beginPath();
      mx.arc(lx, ly, mmBig ? 4.8 : 3.8, 0, 7);
      mx.fill();
      mx.stroke();
    }

    // Other players' elks (white dots with a dark ring; names on the big map)
    for (const o of NET.others.values()) {
      const s = o.st;
      if (!s || s.away) continue;
      const [ox2, oy2] = P(s.x, s.z);
      mx.fillStyle = '#ffffff';
      mx.strokeStyle = '#3a1d5c';
      mx.lineWidth = 2;
      mx.beginPath();
      mx.arc(ox2, oy2, mmBig ? 5 : 3.8, 0, 7);
      mx.fill();
      mx.stroke();
      if (mmBig) {
        mx.font = '600 12px system-ui'; mx.lineWidth = 3; mx.strokeStyle = '#000a'; mx.strokeText(o.name, ox2 + 7, oy2 + 4);
        mx.fillStyle = '#fff'; mx.fillText(o.name, ox2 + 7, oy2 + 4);
        const travel = MPSYNC.travel(o);
        if (travel) { mx.strokeText(travel, ox2 + 7, oy2 + 18); mx.fillText(travel, ox2 + 7, oy2 + 18); }
      }
    }

    // Untaxed villagers on radar (warm amber dots — rob them for +2 apples & Fika Turbo!)
    const pe = POLICE.getMinimapEntities();
    if (pe.villagers) {
      for (let i = 0; i < pe.villagers.length; i++) {
        const [vx, vy] = P(pe.villagers[i].x, pe.villagers[i].z);
        mx.fillStyle = '#fbbf24';
        mx.strokeStyle = '#3b2400';
        mx.lineWidth = 1.1;
        mx.beginPath();
        mx.arc(vx, vy, mmBig ? 3.8 : 2.8, 0, 7);
        mx.fill();
        mx.stroke();
      }
    }

    // GTA flashing Police Cars, Officers & Helicopter blips + DIRECTIONAL VISION CONES!
    const flash = Math.floor(T * 6) % 2 === 0;
    const polCol = flash ? '#ff2a2a' : '#2b82ff';
    const coneCol = flash ? 'rgba(255,60,50,0.22)' : 'rgba(50,140,255,0.22)';
    const pxPerM = W / WM;
    const drawVisionCone = (wx, wz, heading, rangeM, col) => {
      const [cx, cy] = P(wx, wz);
      const radPx = rangeM * pxPerM;
      mx.save();
      mx.translate(cx, cy);
      // World forward (sin h, cos h) -> canvas angle atan2(cos h, sin h) = PI/2 - h
      const ang = Math.PI * 0.5 - (heading || 0);
      mx.fillStyle = col;
      mx.beginPath();
      mx.moveTo(0, 0);
      mx.arc(0, 0, radPx, ang - 1.05, ang + 1.05);
      mx.closePath();
      mx.fill();
      mx.restore();
    };
    for (let i = 0; i < pe.cars.length; i++) {
      drawVisionCone(pe.cars[i].x, pe.cars[i].z, pe.cars[i].h, 42, coneCol);
    }
    for (let i = 0; i < pe.officers.length; i++) {
      drawVisionCone(pe.officers[i].x, pe.officers[i].z, pe.officers[i].h, 32, pe.officers[i].ranger ? 'rgba(255,155,30,0.24)' : coneCol);
    }
    if (pe.heli && pe.heli.spotX !== undefined) {
      const [sx, sy] = P(pe.heli.spotX, pe.heli.spotZ);
      mx.fillStyle = 'rgba(255,250,190,0.34)';
      mx.strokeStyle = 'rgba(255,245,140,0.85)';
      mx.lineWidth = 1.2;
      mx.beginPath();
      mx.arc(sx, sy, 10.5 * pxPerM, 0, 7);
      mx.fill();
      mx.stroke();
    }
    if (pe.alarm) {
      const [ax, ay] = P(pe.alarm.x, pe.alarm.z);
      mx.strokeStyle = '#ffcf33';
      mx.lineWidth = 1.6;
      mx.beginPath();
      mx.arc(ax, ay, (6 + ((T * 16) % 10)), 0, 7);
      mx.stroke();
    }
    for (let i = 0; i < pe.cars.length; i++) {
      const [px, py] = P(pe.cars[i].x, pe.cars[i].z);
      mx.fillStyle = polCol;
      mx.strokeStyle = '#fff';
      mx.lineWidth = 1.5;
      mx.beginPath();
      mx.arc(px, py, mmBig ? 5.5 : 4.5, 0, 7);
      mx.fill(); mx.stroke();
    }
    for (let i = 0; i < pe.officers.length; i++) {
      const [px, py] = P(pe.officers[i].x, pe.officers[i].z);
      mx.fillStyle = pe.officers[i].ranger ? '#ff9900' : polCol;
      mx.beginPath();
      mx.arc(px, py, mmBig ? 3.5 : 2.8, 0, 7);
      mx.fill();
    }
    if (pe.heli) {
      const [px, py] = P(pe.heli.x, pe.heli.z);
      mx.strokeStyle = '#fff';
      mx.fillStyle = polCol;
      mx.lineWidth = 2;
      mx.beginPath();
      mx.arc(px, py, mmBig ? 7 : 5.5, 0, 7);
      mx.fill(); mx.stroke();
    }

    // Elk player chevron + subtle camera view cone
    const [ex, ey] = P(elk.x, elk.z);
    mx.save();
    mx.translate(ex, ey);
    // Camera cone
    mx.save();
    mx.rotate(-camYaw);
    mx.fillStyle = 'rgba(255,255,255,0.22)';
    mx.beginPath();
    mx.moveTo(0, 0);
    mx.arc(0, 0, mmBig ? 32 : 24, -Math.PI * 0.72, -Math.PI * 0.28);
    mx.closePath();
    mx.fill();
    mx.restore();
    // Elk arrow
    mx.rotate(-elk.h + Math.PI);
    mx.fillStyle = '#fff';
    mx.strokeStyle = '#000';
    mx.lineWidth = 1.8;
    const s = mmBig ? 9.5 : 7.5;
    mx.beginPath();
    mx.moveTo(0, -s); mx.lineTo(s * 0.7, s * 0.7); mx.lineTo(0, s * 0.35); mx.lineTo(-s * 0.7, s * 0.7);
    mx.closePath();
    mx.stroke(); mx.fill();
    mx.restore();

    if (mmBig && Wd.stream) {
      // zoom buttons and a scale bar
      mx.textAlign = 'center'; mx.textBaseline = 'middle';
      for (const b of mmButtons()) {
        mx.fillStyle = 'rgba(20,28,24,0.78)'; mx.strokeStyle = '#fff'; mx.lineWidth = 2;
        mx.beginPath(); mx.arc(b.x, b.y, b.r, 0, 7); mx.fill(); mx.stroke();
        mx.fillStyle = '#fff'; mx.font = '700 30px system-ui,sans-serif';
        mx.fillText(b.id === 'in' ? '+' : b.id === 'out' ? '−' : '◎', b.x, b.y + 1);
      }
      const mPerPx = mmZoom / W;
      const nice = [50, 100, 200, 500, 1000, 2000, 5000].find(v => v / mPerPx > 70) || 5000;
      const bw = nice / mPerPx, bx = 14, by = H - 22;
      mx.fillStyle = 'rgba(20,28,24,0.7)'; mx.fillRect(bx - 6, by - 24, bw + 12, 34);
      mx.strokeStyle = '#fff'; mx.lineWidth = 3;
      mx.beginPath(); mx.moveTo(bx, by - 4); mx.lineTo(bx, by + 2); mx.lineTo(bx + bw, by + 2); mx.lineTo(bx + bw, by - 4); mx.stroke();
      mx.fillStyle = '#fff'; mx.font = '700 15px system-ui,sans-serif';
      mx.fillText(nice >= 1000 ? nice / 1000 + ' km' : nice + ' m', bx + bw / 2, by - 13);
    }
  };
}
