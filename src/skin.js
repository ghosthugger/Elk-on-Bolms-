// CPU-skinned characters: the elk (moose model) and the people (mannequin rig with real walk/run/swim clips).
// Data comes from src/skindata.js (tools/bake_characters.py). Each instance owns a dynamic mesh that is re-skinned
// when it is near the camera; poses are built from clips plus small procedural joint rotations.
const SKIN = (() => {
  const dec = (s, T) => {
    const b = atob(s), u = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return new T(u.buffer);
  };

  function rig(D) {
    const M = D.mesh;
    const R = {
      nJ: D.nJ, parent: D.parent, names: D.names, ji: {},
      t: dec(D.t, Float32Array), q: dec(D.q, Float32Array), s: dec(D.s, Float32Array), ibm: dec(D.ibm, Float32Array),
      nV: M.nV, nI: M.nI, pos: dec(M.pos, Float32Array), nrm: dec(M.nrm, Int8Array), uv: dec(M.uv, Uint16Array),
      jnt: dec(M.jnt, Uint8Array), wgt: dec(M.wgt, Uint8Array), idx: dec(M.idx, M.i32 ? Uint32Array : Uint16Array),
      reg: D.reg ? dec(D.reg, Uint8Array) : null, D,
    };
    D.names.forEach((n, i) => { R.ji[n] = i; });
    return R;
  }
  function clip(C) {
    return { dur: C.dur, n: C.n, jq: C.jq, q: dec(C.q, Int16Array), jt: C.jt || [], t: C.t ? dec(C.t, Float32Array) : null, loop: C.loop };
  }

  // ---------- pose: local translation + rotation per joint ----------
  function pose(R) { return { t: R.t.slice(), q: R.q.slice() }; }
  function rest(R, P) { P.t.set(R.t); P.q.set(R.q); }

  // Blend clip C at time tm into pose P with weight w (nlerp toward the clip)
  function play(P, C, tm, w = 1) {
    if (w <= 0.001) return;
    let f = C.loop ? ((tm / C.dur) % 1 + 1) % 1 * (C.n - 1) : Math.min(tm / C.dur, 1) * (C.n - 1);
    const i0 = Math.floor(f), i1 = Math.min(i0 + 1, C.n - 1), fr = f - i0;
    const nq = C.jq.length, q = C.q, k = 1 / 32767;
    for (let a = 0; a < nq; a++) {
      const j = C.jq[a], o0 = (i0 * nq + a) * 4, o1 = (i1 * nq + a) * 4;
      let x = (q[o0] * (1 - fr) + q[o1] * fr) * k, y = (q[o0 + 1] * (1 - fr) + q[o1 + 1] * fr) * k;
      let z = (q[o0 + 2] * (1 - fr) + q[o1 + 2] * fr) * k, ww = (q[o0 + 3] * (1 - fr) + q[o1 + 3] * fr) * k;
      const pq = P.q, b = j * 4;
      if (w < 0.999) {
        if (x * pq[b] + y * pq[b + 1] + z * pq[b + 2] + ww * pq[b + 3] < 0) { x = -x; y = -y; z = -z; ww = -ww; }
        x = pq[b] + (x - pq[b]) * w; y = pq[b + 1] + (y - pq[b + 1]) * w; z = pq[b + 2] + (z - pq[b + 2]) * w; ww = pq[b + 3] + (ww - pq[b + 3]) * w;
      }
      const l = 1 / Math.hypot(x, y, z, ww);
      pq[b] = x * l; pq[b + 1] = y * l; pq[b + 2] = z * l; pq[b + 3] = ww * l;
    }
    if (C.t) {
      const nt = C.jt.length;
      for (let a = 0; a < nt; a++) {
        const j = C.jt[a], o0 = (i0 * nt + a) * 3, o1 = (i1 * nt + a) * 3, b = j * 3;
        for (let c = 0; c < 3; c++) {
          const v = C.t[o0 + c] * (1 - fr) + C.t[o1 + c] * fr;
          P.t[b + c] += (v - P.t[b + c]) * w;
        }
      }
    }
  }

  // Post-multiply joint j's local rotation by an axis-angle (axis in the joint's own frame)
  function rot(P, j, ax, ay, az, ang) {
    if (j === undefined || !ang) return;
    const s = Math.sin(ang / 2), c = Math.cos(ang / 2), bx = ax * s, by = ay * s, bz = az * s, b = j * 4, q = P.q;
    const x = q[b], y = q[b + 1], z = q[b + 2], w = q[b + 3];
    q[b] = w * bx + x * c + y * bz - z * by;
    q[b + 1] = w * by - x * bz + y * c + z * bx;
    q[b + 2] = w * bz + x * by - y * bx + z * c;
    q[b + 3] = w * c - x * bx - y * by - z * bz;
  }

  // ---------- instance ----------
  // colour(i) -> [r,g,b] per vertex (people), or null for white (textured elk)
  function instance(R, colour, eng = ENG) {   // eng: who owns the mesh (a scene that is thrown away brings its own)
    const n = R.nI, buf = new Float32Array(n * 11);
    for (let k = 0; k < n; k++) {
      const v = R.idx[k], o = k * 11, c = colour ? colour(v) : null;
      buf[o + 6] = c ? c[0] : 1; buf[o + 7] = c ? c[1] : 1; buf[o + 8] = c ? c[2] : 1;
      buf[o + 9] = R.uv[v * 2] / 65535; buf[o + 10] = R.uv[v * 2 + 1] / 65535;
    }
    const inst = { R, buf, ms: eng.dynMesh(n), W: new Float32Array(R.nJ * 16), K: new Float32Array(R.nJ * 16),
      sp: new Float32Array(R.nV * 3), sn: new Float32Array(R.nV * 3), fresh: false };
    return inst;
  }
  function recolour(inst, colour) {
    const R = inst.R, buf = inst.buf;
    for (let k = 0; k < R.nI; k++) {
      const c = colour(R.idx[k]), o = k * 11;
      buf[o + 6] = c[0]; buf[o + 7] = c[1]; buf[o + 8] = c[2];
    }
    inst.fresh = false;
  }

  // world matrices of the joints, then skin matrices K = W * IBM (they map rest-space points to the posed model)
  function solve(inst, P) {
    const R = inst.R, W = inst.W, K = inst.K, par = R.parent, S = R.s;
    for (let j = 0; j < R.nJ; j++) {
      const qx = P.q[j * 4], qy = P.q[j * 4 + 1], qz = P.q[j * 4 + 2], qw = P.q[j * 4 + 3];
      const sx = S[j * 3], sy = S[j * 3 + 1], sz = S[j * 3 + 2];
      const L0 = (1 - 2 * (qy * qy + qz * qz)) * sx, L1 = 2 * (qx * qy + qz * qw) * sx, L2 = 2 * (qx * qz - qy * qw) * sx;
      const L4 = 2 * (qx * qy - qz * qw) * sy, L5 = (1 - 2 * (qx * qx + qz * qz)) * sy, L6 = 2 * (qy * qz + qx * qw) * sy;
      const L8 = 2 * (qx * qz + qy * qw) * sz, L9 = 2 * (qy * qz - qx * qw) * sz, L10 = (1 - 2 * (qx * qx + qy * qy)) * sz;
      const L12 = P.t[j * 3], L13 = P.t[j * 3 + 1], L14 = P.t[j * 3 + 2];
      const o = j * 16, p = par[j];
      if (p < 0) {
        W[o] = L0; W[o + 1] = L1; W[o + 2] = L2; W[o + 3] = 0; W[o + 4] = L4; W[o + 5] = L5; W[o + 6] = L6; W[o + 7] = 0;
        W[o + 8] = L8; W[o + 9] = L9; W[o + 10] = L10; W[o + 11] = 0; W[o + 12] = L12; W[o + 13] = L13; W[o + 14] = L14; W[o + 15] = 1;
      } else {
        const a = p * 16;
        for (let r = 0; r < 3; r++) {
          const A0 = W[a + r], A4 = W[a + 4 + r], A8 = W[a + 8 + r], A12 = W[a + 12 + r];
          W[o + r] = A0 * L0 + A4 * L1 + A8 * L2;
          W[o + 4 + r] = A0 * L4 + A4 * L5 + A8 * L6;
          W[o + 8 + r] = A0 * L8 + A4 * L9 + A8 * L10;
          W[o + 12 + r] = A0 * L12 + A4 * L13 + A8 * L14 + A12;
        }
        W[o + 3] = 0; W[o + 7] = 0; W[o + 11] = 0; W[o + 15] = 1;
      }
    }
    const I = R.ibm;
    for (let j = 0; j < R.nJ; j++) {
      const o = j * 16;
      for (let c = 0; c < 4; c++) {
        const b0 = I[o + c * 4], b1 = I[o + c * 4 + 1], b2 = I[o + c * 4 + 2], b3 = I[o + c * 4 + 3];
        for (let r = 0; r < 4; r++) K[o + c * 4 + r] = W[o + r] * b0 + W[o + 4 + r] * b1 + W[o + 8 + r] * b2 + W[o + 12 + r] * b3;
      }
    }
  }

  function skin(inst, P) {
    solve(inst, P);
    const R = inst.R, K = inst.K, sp = inst.sp, sn = inst.sn, pos = R.pos, nrm = R.nrm, J = R.jnt, Wt = R.wgt;
    for (let v = 0; v < R.nV; v++) {
      const px = pos[v * 3], py = pos[v * 3 + 1], pz = pos[v * 3 + 2];
      const nx = nrm[v * 3], ny = nrm[v * 3 + 1], nz = nrm[v * 3 + 2];
      let X = 0, Y = 0, Z = 0, NX = 0, NY = 0, NZ = 0;
      for (let k = 0; k < 4; k++) {
        const w = Wt[v * 4 + k];
        if (!w) continue;
        const f = w / 255, o = J[v * 4 + k] * 16;
        X += f * (K[o] * px + K[o + 4] * py + K[o + 8] * pz + K[o + 12]);
        Y += f * (K[o + 1] * px + K[o + 5] * py + K[o + 9] * pz + K[o + 13]);
        Z += f * (K[o + 2] * px + K[o + 6] * py + K[o + 10] * pz + K[o + 14]);
        NX += f * (K[o] * nx + K[o + 4] * ny + K[o + 8] * nz);
        NY += f * (K[o + 1] * nx + K[o + 5] * ny + K[o + 9] * nz);
        NZ += f * (K[o + 2] * nx + K[o + 6] * ny + K[o + 10] * nz);
      }
      const l = 1 / (Math.hypot(NX, NY, NZ) || 1);
      sp[v * 3] = X; sp[v * 3 + 1] = Y; sp[v * 3 + 2] = Z;
      sn[v * 3] = NX * l; sn[v * 3 + 1] = NY * l; sn[v * 3 + 2] = NZ * l;
    }
    const buf = inst.buf, idx = R.idx;
    for (let k = 0; k < R.nI; k++) {
      const v = idx[k] * 3, o = k * 11;
      buf[o] = sp[v]; buf[o + 1] = sp[v + 1]; buf[o + 2] = sp[v + 2];
      buf[o + 3] = sn[v]; buf[o + 4] = sn[v + 1]; buf[o + 5] = sn[v + 2];
    }
    ENG.updateMesh(inst.ms, buf, R.nI);
    inst.fresh = true;
  }

  // Column-major matrix (Float32Array 16) taking rest-space points to the posed model for joint j: for attachments
  function jointMat(inst, j) { return inst.K.subarray(j * 16, j * 16 + 16); }

  // White 1x1 texture for untextured characters drawn in the textured-model shader mode
  let white = null;
  function whiteTex() {
    if (white) return white;
    const c = document.createElement('canvas'); c.width = c.height = 2;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 2, 2);
    white = ENG.modelTex(c);
    return white;
  }

  return { rig, clip, pose, rest, play, rot, instance, recolour, skin, solve, jointMat, whiteTex };
})();
