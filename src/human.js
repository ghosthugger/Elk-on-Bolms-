// People: skinned mannequin bodies (male / female rig, CC0 Mesh2Motion) dressed by painting body regions,
// with hair, eyes, helmets and caps attached to the head joint, and real clips (walk, jog, run, swim, sit, fish, idle, talk).
const HUMAN = (() => {
  let MAN = null, WOMAN = null, CL = null, tex = null, eyeMs = null;
  function init() {
    if (MAN) return;
    MAN = SKIN.rig(SKDATA.man); WOMAN = SKIN.rig(SKDATA.woman);
    CL = {};
    for (const k in SKDATA.humanClips) CL[k] = SKIN.clip(SKDATA.humanClips[k]);
    tex = SKIN.whiteTex();
  }
  const SKINC = [0.93, 0.76, 0.64];
  // body regions baked in tools/bake_characters.py: 0 skin, 1 shirt, 2 forearm, 3 trousers, 4 shoes, 5 hair, 6 shin, 7 beard, 8 hands
  function colours(look) {
    const sk = look.skin || SKINC;
    return [sk, look.shirt, look.sleeves === 'short' ? sk : look.shirt, look.trousers, look.shoes || [0.22, 0.17, 0.13],
      look.hairStyle === 'bald' ? sk : look.hair, look.shorts ? sk : look.trousers, look.beard || sk, look.gloves || sk];
  }

  // Hair pieces / hats in the rig's rest space (head bbox from the bake)
  function extras(look, R) {
    const H = R.D.head, g = new Geo(), hc = look.hair;
    const cy = (H.y0 + H.y1) / 2 + 0.03, cz = (H.z0 + H.z1) / 2 - 0.005, top = H.y1;
    if (look.hairStyle === 'long') {
      g.sph(M4.ch(M4.T(0, cy + 0.035, cz - 0.012), M4.S(1.08, 1.0, 1.06)), H.xw * 1.03, 10, 7, hc);
      g.box(M4.ch(M4.T(0, cy - 0.14, H.z0 + 0.03), M4.RX(0.08)), H.xw * 2.05, 0.3, 0.055, hc);
    } else if (look.hairStyle === 'pony') {
      g.sph(M4.ch(M4.T(0, cy + 0.03, cz - 0.01), M4.S(1.06, 1.0, 1.05)), H.xw * 1.0, 10, 7, hc);
      g.box(M4.ch(M4.T(0, cy - 0.02, H.z0 - 0.03), M4.RX(-0.35)), 0.06, 0.2, 0.06, hc);
    } else if (look.hairStyle !== 'bald') {
      g.sph(M4.ch(M4.T(0, cy + 0.045, cz - 0.008), M4.S(1.04, 0.92, 1.04)), H.xw * 1.0, 10, 7, hc);
    }
    // face: eyes (white + dark iris), eyebrows, mouth
    for (const e of H.eyes) {
      g.sph(M4.T(e[0], e[1], e[2] - 0.001), 0.0118, 8, 6, [0.92, 0.92, 0.9]);
      g.sph(M4.T(e[0] * 0.97, e[1], e[2] + 0.0075), 0.0068, 7, 5, [0.12, 0.09, 0.07]);
      g.box(M4.ch(M4.T(e[0] * 1.05, e[1] + 0.024, e[2] + 0.006), M4.RZ(e[0] > 0 ? -0.12 : 0.12)), 0.034, 0.008, 0.012, look.hairStyle === 'bald' ? [0.4, 0.3, 0.25] : hc.map(c => c * 0.7));
    }
    g.box(M4.T(0, H.eyes[0][1] - 0.072, H.eyes[0][2] - 0.012), 0.038, 0.007, 0.012, [0.55, 0.28, 0.26]);
    g.box(M4.ch(M4.T(0, H.eyes[0][1] - 0.03, H.eyes[0][2] + 0.008), M4.RX(0.35)), 0.016, 0.04, 0.02, look.skin || SKINC);
    if (look.helmet) {
      g.sph(M4.ch(M4.T(0, top - 0.07, cz), M4.S(1.12, 0.85, 1.3)), H.xw * 1.25, 10, 6, look.helmet);
      g.box(M4.T(0, top - 0.035, cz + 0.02), 0.04, 0.03, 0.26, [0.15, 0.15, 0.16]);
    }
    if (look.cap) {
      g.sph(M4.ch(M4.T(0, top - 0.055, cz - 0.005), M4.S(1.08, 0.7, 1.12)), H.xw * 1.12, 10, 6, look.cap);
      g.box(M4.T(0, top - 0.06, H.z1 + 0.03), H.xw * 1.6, 0.012, 0.1, look.cap);
    }
    return g.d.length ? ENG.mesh(g) : null;
  }

  function make(look) {
    init();
    const R = look.female ? WOMAN : MAN;
    const col = colours(look);
    const inst = SKIN.instance(R, v => col[R.reg[v]] || SKINC);
    return { R, inst, P: SKIN.pose(R), look, head: extras(look, R), clip: 'idle', prev: null, blend: 1, t: 0, tPrev: 0, skinT: -1, J: R.ji };
  }

  // st: { clip, speed (clip playback rate), dt, fn(P, J) extra joint rotations }
  function update(h, st) {
    const clip = st.clip in CL ? st.clip : 'idle';
    if (clip !== h.clip) { h.prev = h.clip; h.tPrev = h.t; h.clip = clip; h.t = 0; h.blend = 0; }
    const dt = st.dt || 0.016;
    h.t += dt * (st.speed || 1); h.tPrev += dt * (st.speed || 1);
    h.blend = Math.min(1, h.blend + dt * 4);
    h.fn = st.fn || null;
  }

  function pose(h) {
    const P = h.P, R = h.R;
    SKIN.rest(R, P);
    if (h.prev && h.blend < 1) { SKIN.play(P, CL[h.prev], h.tPrev, 1); SKIN.play(P, CL[h.clip], h.t, h.blend); }
    else SKIN.play(P, CL[h.clip], h.t, 1);
    if (h.fn) h.fn(P, h.J);
  }

  // M: world matrix (position, heading, scale). camDist decides how often the body is re-skinned.
  function draw(h, M, camDist, shadow) {
    const now = performance.now();
    const every = camDist < 20 ? 0 : camDist < 80 ? 66 : 400;
    if (!shadow && now - h.skinT > every) { pose(h); SKIN.skin(h.inst, h.P); h.skinT = now; }
    if (!h.inst.fresh) return;
    ENG.bindModelTex(tex);
    ENG.draw(h.inst.ms, M, 6);
    const K = SKIN.jointMat(h.inst, h.J.head);
    if (h.head) ENG.draw(h.head, M4.ch(M, K), 0);
  }

  // Matrix for something held in a hand: rest-space hand position, item's +z pointing forward from the fist
  function handMat(h, M, side) {
    const k = side === 'l' ? 'hand_l' : 'hand_r', H = h.R.D.hands[k];
    return M4.ch(M, SKIN.jointMat(h.inst, H.j), M4.T(H.p[0] + (side === 'l' ? 0.08 : -0.08), H.p[1] - 0.01, H.p[2] + 0.02));
  }

  // joint rotation helpers (axes measured on the rig: local x swings limbs forward / back, see tools/bake_characters.py)
  const rx = (P, j, a) => SKIN.rot(P, j, 1, 0, 0, a);
  const rz = (P, j, a) => SKIN.rot(P, j, 0, 0, 1, a);
  return { make, update, draw, handMat, rx, rz, init };
})();
