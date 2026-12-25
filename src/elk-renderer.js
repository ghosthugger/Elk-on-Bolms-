function createElkRenderer({ ENG, M4, SKIN, model, gfxMobile, player, isDriving, others, sparkle, debug, footing }) {
  // ---------- Draw Elk ----------
  // ---------- The elk: skinned moose model (src/skin.js) with procedural gaits on top of its idle clip ----------
  const ELKR = SKIN.rig(model), ELKI = SKIN.instance(ELKR, null), ELKP = SKIN.pose(ELKR), ELKIDLE = SKIN.clip(model.clips.idle);
  const ELK_S = 1.55;            // model is 0.94 m to the hip joints; the game's elk stands about 1.45 m there
  let elkTex = null, elkSkinT = -1;
  { const im = new Image(); im.onload = () => { elkTex = ENG.modelTex(im); }; im.src = model.tex; }
  const EJ = n => ELKR.ji[n];
  const ELEGS = [
    { hip: EJ('L_F_hip_JNT_029'), knee: EJ('L_F_knee_JNT_030'), ank: EJ('L_F_ankle_JNT_031'), front: true, left: true },
    { hip: EJ('R_F_hip_JNT_035'), knee: EJ('R_F_knee_JNT_036'), ank: EJ('R_F_ankle_JNT_037'), front: true, left: false },
    { hip: EJ('L_B_hip_JNT_010'), knee: EJ('L_B_knee_JNT_011'), ank: EJ('L_B_ankle_JNT_012'), front: false, left: true },
    { hip: EJ('R_B_hip_JNT_016'), knee: EJ('R_B_knee_JNT_017'), ank: EJ('R_B_ankle_JNT_02'), front: false, left: false },
  ];
  const ENECK = [EJ('neck01_JNT_025'), EJ('neck02_JNT_026'), EJ('neck03_JNT_027')];
  const ETAIL = EJ('tail01_JNT_07');
  // leg phase offsets (fraction of a stride): lateral walk, diagonal trot, rotary gallop
  const GAIT_OFF = { walk: [0, 0.5, 0.75, 0.25], trot: [0, 0.5, 0.5, 0], gallop: [0, 0.12, 0.55, 0.68] };

  function poseElk(elk) {
    const P = ELKP, t = performance.now() / 1000;
    SKIN.rest(ELKR, P);
    const driving = elk.drivePose && (elk !== player || isDriving());
    const a = Math.min(1, elk.sp / 4.5);
    if (!driving) SKIN.play(P, ELKIDLE, t, Math.max(0, 1 - a * 1.6));
    const rot = (j, ang) => SKIN.rot(P, j, 0, 0, 1, ang);   // local z: + swings the hoof back / dips the head
    if (driving) {
      const w = elk.drivePose.wheel || 0;
      for (const L of ELEGS) {
        if (L.front) { rot(L.hip, -1.25 + (L.left ? 1 : -1) * w * 0.18); rot(L.knee, 0.9); }
        else { rot(L.hip, -1.35); rot(L.knee, -1.1); }
      }
      rot(ENECK[0], -0.25); rot(ENECK[1], 0.35 + Math.sin(t * 3) * 0.03);
      return;
    }
    if (elk.board) {
      // standing on the pump-track skateboard: legs bend (crouch 1) and stretch (crouch 0) as the elk pumps
      const c = elk.board.crouch || 0;
      for (const L of ELEGS) {
        if (L.front) { rot(L.hip, -0.32 * c); rot(L.knee, 0.72 * c); rot(L.ank, -0.38 * c); }
        else { rot(L.hip, 0.38 * c); rot(L.knee, -0.78 * c); rot(L.ank, 0.4 * c); }
      }
      rot(ENECK[0], -0.12 + c * 0.12); rot(ENECK[1], 0.06);
      return;
    }
    const gallop = elk.sp > 7.6, swim = elk.swim;
    const gait = gallop ? 'gallop' : elk.sp > 3.2 ? 'trot' : 'walk';
    const amp = swim ? 0.62 : gallop ? 0.72 : gait === 'trot' ? 0.5 : 0.36 * a;
    const air = elk.wasAirborne && !swim;
    ELEGS.forEach((L, i) => {
      if (air) { rot(L.hip, L.front ? -0.55 : 0.45); rot(L.knee, L.front ? 1.1 : -0.9); return; }
      if (amp < 0.01) return;
      const p = elk.ph + GAIT_OFF[gait][i] * Math.PI * 2;
      const hip = -Math.sin(p) * amp;                 // negative = leg reaching forward
      const lift = Math.max(0, Math.cos(p));          // swing phase: hoof travelling forward
      rot(L.hip, hip + (L.front ? 0 : 0.05));
      rot(L.knee, (L.front ? 1 : -1) * lift * amp * (swim ? 1.5 : 1.35));
      rot(L.ank, (L.front ? 1 : -1) * lift * amp * 0.5);
    });
    const graze = Math.min(1, Math.max(0, elk.idle - 3) * 0.6);
    const ramLunge = elk.ramT > 0 ? Math.sin((elk.ramT / 0.36) * Math.PI) : 0;
    const nod = Math.sin(elk.ph * 2) * 0.05 * a;
    rot(ENECK[0], graze * 0.75 + ramLunge * 0.45 + (gallop ? -0.12 : 0) + (swim ? -0.35 : 0));
    rot(ENECK[1], graze * 0.45 + ramLunge * 0.25 + nod);
    rot(ENECK[2], graze * 0.2 + nod * 0.5);
    if (ETAIL !== undefined) SKIN.rot(P, ETAIL, 1, 0, 0, Math.sin(t * 2.3) * 0.15);
  }

  const MP_MAX_DRAWN = 15;
  function drawOtherElks(tgt) {
    const peers = others();
    if (!peers.size) return;
    const list = [];
    for (const o of peers.values()) {
      const s = o.st;
      if (!s || s.away) continue;
      const d = Math.hypot(s.x - tgt[0], s.z - tgt[2]);
      if (d < 400) list.push([d, o]);
    }
    if (!list.length) return;
    list.sort((a, b) => a[0] - b[0]);
    const now = performance.now();
    for (let i = 0; i < Math.min(MP_MAX_DRAWN, list.length); i++) {
      const [d, o] = list[i], s = o.st;
      if (d < 120) sparkle(o, now);
      if (!o.inst) o.inst = SKIN.instance(ELKR, null);
      // Far elks are re-posed less often; it doesn't show at a distance
      if (now - o.skinT > (d < 60 ? 30 : 90)) { poseElk(s); SKIN.skin(o.inst, ELKP); o.skinT = now; }
      drawElkMesh(worldMatrix(s, s.seat), o.inst);
    }
    elkSkinT = -1;   // ELKP was reused for the others: re-pose the player's own elk next frame
  }

  // Group sole vertices once in bind space, before the legs can cross during a stride.
  const hooves = [[], [], [], []];
  for (let i = 0; i < ELKR.nV * 3; i += 3) {
    const p = ELKR.pos;
    if (p[i + 1] < 10) hooves[(p[i] > 0 ? 1 : 0) + (p[i + 2] > 0 ? 2 : 0)].push(i);
  }

  function clearHooves(m) {
    const p = ELKI.sp;
    let lift = 0;
    for (const hoof of hooves) {
      let low = Infinity, v;
      for (const i of hoof) {
        const y = m[1] * p[i] + m[5] * p[i + 1] + m[9] * p[i + 2] + m[13];
        if (y < low) { low = y; v = i; }
      }
      const x = m[0] * p[v] + m[4] * p[v + 1] + m[8] * p[v + 2] + m[12];
      const z = m[2] * p[v] + m[6] * p[v + 1] + m[10] * p[v + 2] + m[14];
      lift = Math.max(lift, footing(x, z) - low);
    }
    // Don't lift the whole elk up a cliff or pull it down during a gallop.
    m[13] += Math.min(0.25, lift);
  }

  function drawElk() {
    const elk = player;
    const now = performance.now();
    const dbg = debug.__elkDbg;   // test hook: {sp, ph, swim, air, idle} freezes the pose for screenshots
    const st = dbg ? { sp: dbg.sp, ph: dbg.ph, swim: !!dbg.swim, wasAirborne: !!dbg.air, idle: dbg.idle || 0, ramT: 0, drivePose: dbg.drive ? { wheel: dbg.wheel || 0 } : null } : elk;
    if (dbg) elkSkinT = -1;
    if (now - elkSkinT > 6) { poseElk(st); SKIN.skin(ELKI, ELKP); elkSkinT = now; }
    const seated = elk.drivePose && isDriving();
    const m = worldMatrix(elk, seated);
    if (footing && !seated && !elk.swim && !elk.wasAirborne) clearHooves(m);
    drawElkMesh(m);
  }

  function seatedMatrix(...base) {
    return M4.ch(...base, M4.RX(-0.62), M4.T(0, -1.45, 0.82), M4.S(ELK_S, ELK_S, ELK_S));
  }

  function worldMatrix(elk, seated) {
    if (seated) return seatedMatrix(M4.T(elk.x, elk.y, elk.z), M4.RY(elk.h));
    const gallop = elk.sp > 7.6;
    const a = Math.min(1, elk.sp / 4.5);
    const bob = gallop ? Math.abs(Math.sin(elk.ph)) * 0.13 : Math.sin(elk.ph * 2) * 0.03 * a;
    const ramLunge = elk.ramT > 0 ? Math.sin((elk.ramT / 0.36) * Math.PI) : 0;
    const pitch = (gallop ? Math.sin(elk.ph) * 0.05 : 0) + ramLunge * 0.12;
    return M4.ch(M4.T(elk.x, elk.y + bob, elk.z), M4.RY(elk.h + (elk.turn || 0)), M4.RX(pitch), M4.S(ELK_S, ELK_S, ELK_S));
  }

  // ---------- Christmas mode: the elk becomes an illuminated gold-wire sculpture covered in warm-white LEDs ----------
  let XM = null;
  function xmasInit() {
    const R = ELKR, n = R.nI, idx = R.idx;
    SKIN.rest(R, ELKP); SKIN.skin(ELKI, ELKP); elkSkinT = -1;
    const rp = ELKI.sp.slice();                       // rest-pose positions: the wire lattice is laid out in these
    let ymax = 0, xmax = 0;
    for (let v = 0; v < R.nV; v++) { ymax = Math.max(ymax, rp[v * 3 + 1]); xmax = Math.max(xmax, Math.abs(rp[v * 3])); }
    const head = EJ('neck02_JNT_026');
    const antler = v => R.jnt[v * 4] === head && R.wgt[v * 4] > 200 && rp[v * 3 + 1] > ymax * 0.8 && Math.abs(rp[v * 3]) > xmax * 0.22;
    const buf = new Float32Array(n * 11);
    for (let k = 0; k < n; k++) {
      const v = idx[k], o = k * 11;
      buf[o + 6] = rp[v * 3]; buf[o + 7] = rp[v * 3 + 1]; buf[o + 8] = rp[v * 3 + 2];
      buf[o + 9] = 0; buf[o + 10] = 0;
    }
    // whole triangles in the antler palms are filled gold
    for (let t = 0; t < n / 3; t++) {
      const s = antler(idx[t * 3]) && antler(idx[t * 3 + 1]) && antler(idx[t * 3 + 2]) ? 1 : 0;
      for (let c = 0; c < 3; c++) buf[(t * 3 + c) * 11 + 9] = s;
    }
    // LEDs spread evenly over the surface (area-weighted), a few more along the antler rims
    const nT = n / 3, cum = new Float32Array(nT);
    let tot = 0;
    for (let t = 0; t < nT; t++) {
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      const ux = rp[b] - rp[a], uy = rp[b + 1] - rp[a + 1], uz = rp[b + 2] - rp[a + 2];
      const vx = rp[c] - rp[a], vy = rp[c + 1] - rp[a + 1], vz = rp[c + 2] - rp[a + 2];
      tot += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * 0.5 * (buf[t * 33 + 9] ? 0.5 : 1);
      cum[t] = tot;
    }
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const N = gfxMobile ? 2200 : 3600, led = [];
    for (let i = 0; i < N; i++) {
      const r = rnd() * tot;
      let lo = 0, hi = nT - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m; }
      let u = rnd(), w = rnd();
      if (u + w > 1) { u = 1 - u; w = 1 - w; }
      if (buf[lo * 33 + 9]) { if (rnd() < 0.5) u = 1 - w; }   // antlers: push towards an edge so the rims sparkle
      led.push(idx[lo * 3], idx[lo * 3 + 1], idx[lo * 3 + 2], u, w);
    }
    XM = { buf, ms: ENG.dynMesh(n), led: Float32Array.from(led), N };
    debug.__xm = XM;
  }
  // Draw the elk mesh with model matrix M: the normal textured moose, or the Christmas light sculpture
  function drawElkMesh(M, I = ELKI) {
    if (!ENG.xmas) { ENG.bindModelTex(elkTex || SKIN.whiteTex()); ENG.draw(I.ms, M, 6); return; }
    if (!XM) xmasInit();
    const src = I.buf, dst = XM.buf, n = ELKR.nI;
    for (let k = 0; k < n; k++) { const o = k * 11; for (let c = 0; c < 6; c++) dst[o + c] = src[o + c]; }
    ENG.updateMesh(XM.ms, dst, n);
    ENG.setCull(false); ENG.draw(XM.ms, M, 8); ENG.setCull(true);
    const sp = I.sp, L = XM.led, sc = Math.cbrt(Math.abs(M[0] * (M[5] * M[10] - M[6] * M[9]) - M[4] * (M[1] * M[10] - M[2] * M[9]) + M[8] * (M[1] * M[6] - M[2] * M[5])));
    const rad = 0.024 * sc / ELK_S * 1.55;
    for (let i = 0; i < XM.N; i++) {
      const a = L[i * 5] * 3, b = L[i * 5 + 1] * 3, c = L[i * 5 + 2] * 3, u = L[i * 5 + 3], w = L[i * 5 + 4], t = 1 - u - w;
      const x = sp[a] * t + sp[b] * u + sp[c] * w, y = sp[a + 1] * t + sp[b + 1] * u + sp[c + 1] * w, z = sp[a + 2] * t + sp[b + 2] * u + sp[c + 2] * w;
      ENG.glow(M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14],
        rad * 1.15, 1.0, 0.84, 0.55);
    }
  }

  // The elk drawn by a minigame with its own pose (st like the elk state, plus st.board for the skateboard);
  // skinNow = false reuses the pose skinned earlier in the same frame (shadow pass first, then the real one)
  function drawElkPosed(M, st, skinNow) {
    if (skinNow !== false) { poseElk(st); SKIN.skin(ELKI, ELKP); elkSkinT = -1; seatSkinT = -1; }
    drawElkMesh(M4.ch(M, M4.S(ELK_S, ELK_S, ELK_S)));
  }

  // The elk sitting at a helm (the Coronet's flybridge): M is the seat; wheel -1..1
  let seatSkinT = -1;
  function drawElkSeated(M, wheel) {
    const now = performance.now();
    if (now - seatSkinT > 6) { poseElk({ sp: 0, ph: 0, swim: false, wasAirborne: false, idle: 0, ramT: 0, drivePose: { wheel } }); SKIN.skin(ELKI, ELKP); seatSkinT = now; elkSkinT = -1; }
    drawElkMesh(seatedMatrix(M));
  }

  return { drawElk, drawOtherElks, drawElkPosed, drawElkSeated };
}
