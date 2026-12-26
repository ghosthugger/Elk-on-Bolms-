// ============================================================================
//  The Elk of Bolmsö — WebGL2 3D Engine (src/engine.js)
//  Provides top-level globals: M4, tp, rnd, Geo, SOLID, ENG
// ============================================================================

// ---------- 4x4 Column-Major Matrix Math ----------
const M4 = {
  id: () => {
    const m = new Float32Array(16);
    m[0] = m[5] = m[10] = m[15] = 1;
    return m;
  },
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      for (let r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b0 + a[4 + r] * b1 + a[8 + r] * b2 + a[12 + r] * b3;
      }
    }
    return o;
  },
  T(x, y, z) {
    const m = M4.id();
    m[12] = x; m[13] = y; m[14] = z;
    return m;
  },
  S(x, y, z) {
    const m = M4.id();
    m[0] = x; m[5] = y; m[10] = z;
    return m;
  },
  RY(a) {
    const m = M4.id(), c = Math.cos(a), s = Math.sin(a);
    m[0] = c; m[2] = -s; m[8] = s; m[10] = c;
    return m;
  },
  RX(a) {
    const m = M4.id(), c = Math.cos(a), s = Math.sin(a);
    m[5] = c; m[6] = s; m[9] = -s; m[10] = c;
    return m;
  },
  RZ(a) {
    const m = M4.id(), c = Math.cos(a), s = Math.sin(a);
    m[0] = c; m[1] = s; m[4] = -s; m[5] = c;
    return m;
  },
  persp(f, asp, n, fa) {
    const t = 1 / Math.tan(f / 2), m = new Float32Array(16);
    m[0] = t / asp;
    m[5] = t;
    m[10] = (fa + n) / (n - fa);
    m[11] = -1;
    m[14] = (2 * fa * n) / (n - fa);
    return m;
  },
  look(e, t, u) {
    let zx = e[0] - t[0], zy = e[1] - t[1], zz = e[2] - t[2];
    const zl = Math.hypot(zx, zy, zz) || 1;
    zx /= zl; zy /= zl; zz /= zl;
    let xx = u[1] * zz - u[2] * zy;
    let xy = u[2] * zx - u[0] * zz;
    let xz = u[0] * zy - u[1] * zx;
    const xl = Math.hypot(xx, xy, xz) || 1;
    xx /= xl; xy /= xl; xz /= xl;
    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;
    const m = M4.id();
    m[0] = xx; m[4] = xy; m[8] = xz;
    m[1] = yx; m[5] = yy; m[9] = yz;
    m[2] = zx; m[6] = zy; m[10] = zz;
    m[12] = -(xx * e[0] + xy * e[1] + xz * e[2]);
    m[13] = -(yx * e[0] + yy * e[1] + yz * e[2]);
    m[14] = -(zx * e[0] + zy * e[1] + zz * e[2]);
    return m;
  },
  ortho(l, r, b, t, n, f) {
    const m = M4.id();
    m[0] = 2 / (r - l); m[5] = 2 / (t - b); m[10] = -2 / (f - n);
    m[12] = -(r + l) / (r - l); m[13] = -(t + b) / (t - b); m[14] = -(f + n) / (f - n);
    return m;
  },
  ch(...ms) {
    return ms.length ? ms.reduce((a, b) => M4.mul(a, b)) : M4.id();
  }
};

const tp = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]
];

let _seed = 12345;
const rnd = () => (_seed = (_seed * 16807) % 2147483647) / 2147483647;

// ---------- Procedural Geometry Builder ----------
// Vertex stride = 11 floats: px, py, pz, nx, ny, nz, cr, cg, cb, u, v
class Geo {
  constructor() {
    this.d = [];
    this.mat = -1; // >= 0: realistic-material layer index (see ENG.MAT), written into UV as (layer, -1)
  }

  tri(a, b, c, col, n, uv) {
    let n0, n1, n2;
    if (!n) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const x = uy * vz - uz * vy;
      const y = uz * vx - ux * vz;
      const z = ux * vy - uy * vx;
      const l = Math.hypot(x, y, z) || 1;
      n0 = n1 = n2 = [x / l, y / l, z / l];
    } else if (Array.isArray(n[0])) {
      n0 = n[0];
      n1 = n[1] || n[0];
      n2 = n[2] || n[0];
    } else {
      n0 = n1 = n2 = n;
    }
    const P = [a, b, c];
    const N = [n0, n1, n2];
    const cr = col[0], cg = col[1], cb = col[2];
    const mu = this.mat >= 0 ? this.mat : 0, mv = this.mat >= 0 ? -1 : 0;
    for (let i = 0; i < 3; i++) {
      const pi = P[i], ni = N[i], ti = uv ? uv[i] : null;
      this.d.push(
        pi[0], pi[1], pi[2],
        ni[0], ni[1], ni[2],
        cr, cg, cb,
        ti ? ti[0] : mu, ti ? ti[1] : mv
      );
    }
  }

  quad(a, b, c, d, col, uv) {
    if (uv) {
      this.tri(a, b, c, col, null, [uv[0], uv[1], uv[2]]);
      this.tri(a, c, d, col, null, [uv[0], uv[2], uv[3]]);
    } else {
      this.tri(a, b, c, col);
      this.tri(a, c, d, col);
    }
  }

  triDouble(a, b, c, col) {
    this.tri(a, b, c, col);
    this.tri(a, c, b, col);
  }

  quadDouble(a, b, c, d, col) {
    this.quad(a, b, c, d, col);
    this.quad(a, d, c, b, col);
  }

  box(m, sx, sy, sz, col) {
    const x = sx * 0.5, y = sy * 0.5, z = sz * 0.5;
    const P = [
      [-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z],
      [-x, -y,  z], [x, -y,  z], [x, y,  z], [-x, y,  z]
    ].map(p => tp(m, p));
    const faces = [
      [4, 5, 6, 7], [1, 0, 3, 2],
      [5, 1, 2, 6], [0, 4, 7, 3],
      [7, 6, 2, 3], [0, 1, 5, 4]
    ];
    for (let i = 0; i < 6; i++) {
      const f = faces[i];
      this.quad(P[f[0]], P[f[1]], P[f[2]], P[f[3]], col);
    }
  }

  // cap: true closes the end at h, 'both' (wheels) the end at 0 too
  cyl(m, r1, r2, h, seg, col, cap = true) {
    const TAU = Math.PI * 2;
    const topCenter = cap && r2 > 0.001 ? tp(m, [0, h, 0]) : null;
    const baseCenter = cap === 'both' ? tp(m, [0, 0, 0]) : null;
    const p = (r, a, y) => tp(m, [Math.cos(a) * r, y, Math.sin(a) * r]);
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * TAU;
      const b = ((i + 1) / seg) * TAU;
      const A = p(r1, a, 0), B = p(r1, b, 0);
      const C = p(r2, b, h), D = p(r2, a, h);
      if (r2 > 0.001) {
        this.quad(A, D, C, B, col);
        if (topCenter) this.tri(topCenter, C, D, col);
        if (baseCenter) this.tri(baseCenter, A, B, col);
      } else {
        this.tri(A, D, B, col);
      }
    }
  }

  cone(m, r, h, seg, col) {
    this.cyl(m, r, 0, h, seg, col, false);
  }

  sph(m, r, seg, ring, col) {
    const TAU = Math.PI * 2;
    const p = (i, j) => {
      const t = (j / ring) * Math.PI;
      const a = (i / seg) * TAU;
      return tp(m, [
        Math.sin(t) * Math.cos(a) * r,
        Math.cos(t) * r,
        Math.sin(t) * Math.sin(a) * r
      ]);
    };
    for (let j = 0; j < ring; j++) {
      for (let i = 0; i < seg; i++) {
        const A = p(i, j), B = p(i + 1, j);
        const C = p(i + 1, j + 1), D = p(i, j + 1);
        if (j > 0) this.tri(A, B, D, col);
        if (j < ring - 1) this.tri(B, C, D, col);
      }
    }
  }

  roof(m, w, d, h, col) {
    const x = w * 0.5, z = d * 0.5;
    const P = [
      [-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z],
      [-x, h,  0], [x, h,  0]
    ].map(p => tp(m, p));
    this.quad(P[3], P[2], P[5], P[4], col);
    this.quad(P[1], P[0], P[4], P[5], col);
    this.tri(P[0], P[3], P[4], col);
    this.tri(P[2], P[1], P[5], col);
    this.quad(P[0], P[1], P[2], P[3], [col[0] * 0.5, col[1] * 0.5, col[2] * 0.5]);
  }
}

// ---------- Shared 2D collision against oriented boxes (buildings, cars, barriers) ----------
// A box is { x, z, hw, hd, c, s }: centre, half-sizes along its own axes u = (c, s) and v = (-s, c).
// Everything that keeps something out of a building or a car uses these, so a fix here reaches the elk,
// the police, the wolves and the camera alike (constitution rule 16).
const SOLID = (() => {
  const CELL = 32;          // grid cell size (m) for big lists such as the island's ~2,000 buildings
  const MAX_PAD = 4;        // grid lookups are exact for pads up to this; larger pads check every box
  const GRID_MIN = 64;      // shorter lists are just scanned
  const grids = new WeakMap();
  const key = (i, j) => i * 65536 + j;

  // The grid for a list: every box is filed under each cell its (padded) footprint touches, in list order
  function gridFor(list) {
    let g = grids.get(list);
    if (g && g.n === list.length) return g;
    g = { n: list.length, cells: new Map() };
    for (let k = 0; k < list.length; k++) {
      const b = list[k], R = Math.hypot(b.hw, b.hd) + MAX_PAD;
      const i0 = Math.floor((b.x - R) / CELL), i1 = Math.floor((b.x + R) / CELL);
      const j0 = Math.floor((b.z - R) / CELL), j1 = Math.floor((b.z + R) / CELL);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const kk = key(i, j);
        let L = g.cells.get(kk);
        if (!L) g.cells.set(kk, L = []);
        L.push(k);
      }
    }
    grids.set(list, g);
    return g;
  }
  const ALL = [];
  // Indices of the boxes in list that can contain (x, z) grown by pad, in list order
  function candidates(list, x, z, pad) {
    if (list.length < GRID_MIN || pad > MAX_PAD) return null;
    return gridFor(list).cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || ALL;
  }

  function inBox(b, x, z, pad = 0) {
    const dx = x - b.x, dz = z - b.z;
    return Math.abs(dx * b.c + dz * b.s) < b.hw + pad && Math.abs(-dx * b.s + dz * b.c) < b.hd + pad;
  }
  // If (x, z) is inside b grown by pad, move it straight out through the nearest side.
  // Writes the point to out and returns true if it moved.
  function pushBox(b, x, z, pad, out) {
    const dx = x - b.x, dz = z - b.z;
    const u = dx * b.c + dz * b.s, v = -dx * b.s + dz * b.c;
    const hw = b.hw + pad, hd = b.hd + pad;
    if (!(Math.abs(u) < hw && Math.abs(v) < hd)) return false;
    let U = u, V = v;
    if (hw - Math.abs(u) < hd - Math.abs(v)) U = (u >= 0 ? 1 : -1) * hw;
    else V = (v >= 0 ? 1 : -1) * hd;
    out[0] = b.x + U * b.c - V * b.s;
    out[1] = b.z + U * b.s + V * b.c;
    return true;
  }
  // Cars and road barriers store a yaw r (u = (cos r, -sin r)); this is the same box in that form
  const tmp = { x: 0, z: 0, hw: 0, hd: 0, c: 1, s: 0 };
  function pushYawBox(cx, cz, hw, hd, r, x, z, out) {
    tmp.x = cx; tmp.z = cz; tmp.hw = hw; tmp.hd = hd; tmp.c = Math.cos(r); tmp.s = -Math.sin(r);
    return pushBox(tmp, x, z, 0, out);
  }
  // Keep (x, z) outside a circle of radius r around (cx, cz)
  function pushCircle(cx, cz, r, x, z, out) {
    const dx = x - cx, dz = z - cz, d2 = dx * dx + dz * dz;
    if (!(d2 < r * r && d2 > 1e-6)) return false;
    const d = Math.sqrt(d2);
    out[0] = cx + (dx / d) * r; out[1] = cz + (dz / d) * r;
    return true;
  }

  // Push (x, z) out of every box in list in turn (grown by pad). onHit(box, index) is called for each box it was in.
  // Returns a new [x, z].
  function pushOut(list, x, z, pad = 0, onHit) {
    const out = [x, z];
    const ids = candidates(list, x, z, pad);
    const n = ids ? ids.length : list.length;
    for (let k = 0; k < n; k++) {
      const i = ids ? ids[k] : k, b = list[i];
      if (pushBox(b, out[0], out[1], pad, out) && onHit) onHit(b, i);
    }
    return out;
  }
  // Move from (px, pz) to (x, z) without going through any box in list. Where two boxes meet (a house and its wing) the way
  // out of one can lead into the other, or out on the far side: then the mover stays where it was, in the corner.
  function moveTo(list, x, z, px, pz, pad = 0) {
    let out = pushOut(list, x, z, pad);
    if (out[0] === x && out[1] === z) return out;
    for (let k = 0; k < 3 && inside(list, out[0], out[1], pad - 1e-6); k++) out = pushOut(list, out[0], out[1], pad);
    const stuck = inside(list, out[0], out[1], pad - 1e-6);
    if (inside(list, px, pz, pad - 1e-6)) return stuck ? [x, z] : out;   // it was put inside a wall: let it walk out
    return stuck || Math.hypot(out[0] - px, out[1] - pz) > Math.hypot(x - px, z - pz) + 0.05 ? [px, pz] : out;
  }
  // Index of the first box in list that contains (x, z) grown by pad and passes test(box, index), or -1
  function hit(list, x, z, pad = 0, test) {
    const ids = candidates(list, x, z, pad);
    const n = ids ? ids.length : list.length;
    for (let k = 0; k < n; k++) {
      const i = ids ? ids[k] : k, b = list[i];
      if (inBox(b, x, z, pad) && (!test || test(b, i))) return i;
    }
    return -1;
  }
  const inside = (list, x, z, pad = 0) => hit(list, x, z, pad) >= 0;

  return { inBox, pushBox, pushYawBox, pushCircle, pushOut, moveTo, hit, inside };
})();

// ---------- WebGL2 Renderer & Particle Engine ----------
const ENG = (() => {
  const I = M4.id();
  const MAX_PARTICLES = 600;
  const DEFAULT_SUN = (() => {
    const x = 0.56, y = 0.64, z = 0.52;
    const l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l];
  })();
  const DEFAULT_FOG = [0.74, 0.85, 0.94];

  let gl = null;
  let canvas = null;
  let base = null;   // the shader program for everything but Ultra
  let U = {};
  let biomeTex = null;
  let anisoExt = null;

  // ---------- Realistic mode state ----------
  // Material texture-array layers (files assets/textures/<name>_diff.jpg / _nor.jpg from tools/fetch_assets.py)
  const MAT_FILES = ['grass', 'forest_floor', 'gravel_road', 'mud_shore', 'rock', 'moss',
                     'wood_siding', 'roof', 'bark_pine', 'asphalt', 'dry_field'];
  const MAT = { GRASS: 0, FOREST: 1, GRAVEL: 2, SHORE: 3, ROCK: 4, MOSS: 5, WOOD: 6, ROOF: 7, BARK: 8, ASPHALT: 9, FIELD: 10, NEEDLES: 11, LEAVES: 12 };
  let diffArr = null, norArr = null, matOn = 0;
  let shadowFBO = null, shadowTex = null, dummyDepth = null, shadowSize = 0, shadowOn = 0;
  let inShadowPass = false, shadowCenter = [0, 0, 0], lightVP = M4.id();
  let quality = 'high';
  const SHADOW_RADIUS = 62;
  let shadowReach = SHADOW_RADIUS;   // half the width of the shadow map being drawn

  // Particle state
  let partMesh = null;
  // Christmas mode (night, snow, the illuminated elk): glow sprites queued during the frame, drawn last
  let xmas = 0, chop = 0, room = 0;
  const GLOW_MAX = 6000;
  const glowBuf = new Float32Array(GLOW_MAX * 8);
  let glowN = 0, glowMesh = null, glowIb = null;
  let partIb = null;
  const partBuf = new Float32Array(MAX_PARTICLES * 8);
  const pool = [];
  let activeCount = 0;

  // ---------- Shaders ----------
  // Marks like /*ULTRA:sky*/ are where Ultra graphics (src/ultra-shaders.js) puts its own code. Otherwise they do nothing.
  const VS = `#version 300 es
layout(location=0) in vec3 aP;
layout(location=1) in vec3 aN;
layout(location=2) in vec3 aC;
layout(location=3) in vec2 aU;
layout(location=4) in vec4 iP; // xyz = world offset, w = uniform scale
layout(location=5) in vec4 iT; // rgb = tint, w = rotY (radians)

uniform mat4 uVP, uM;
uniform float uT, uSw, uHole;
uniform vec3 uCam, uEl;
uniform mediump int uMd;

out vec3 vC, vN, vW, vO;
out vec2 vU;
/*ULTRA:vdecl*/

void main() {
  if (uMd == 9) {
    // Camera-facing glow sprite (Christmas lights, snowflakes): aP.xy in -1..1, iP = centre + radius, iT.rgb = colour
    vec3 f = normalize(iP.xyz - uCam);
    vec3 r = normalize(cross(f, vec3(0.0, 1.0, 0.0)));
    vec3 u = cross(r, f);
    vec3 wp = iP.xyz + (r * aP.x + u * aP.y) * iP.w;
    vW = wp; vN = -f; vC = iT.rgb; vU = aP.xy; vO = iP.xyz;
    gl_Position = uVP * vec4(wp, 1.0);
    return;
  }
  vec3 p = aP * iP.w;
  float ang = iT.w;
  float c = cos(ang), s = sin(ang);
  mat2 rot = mat2(c, -s, s, c);
  p.xz = rot * p.xz;
  vec3 n = aN;
  n.xz = rot * n.xz;

  if (uSw > 0.001) {
    float h = max(aP.y - 0.05, 0.0) * iP.w;
    float amt = uSw * h * (0.022 + 0.0022 * h);
    float ph = uT * 1.35 + iP.x * 0.23 + iP.z * 0.19;
    float gust = 0.72 + 0.28 * sin(uT * 0.45 + iP.x * 0.045 - iP.z * 0.038);
    p.x += sin(ph) * amt * gust;
    p.z += cos(ph * 0.87 + iP.z * 0.17) * amt * 0.85 * gust;
  }

/*ULTRA:vmove*/
  vec4 w = uM * vec4(p + iP.xyz, 1.0);
  if (uHole > 0.5) {
    // Low-detail far landscape sinks away inside the streamed high-detail radius around the camera
    float dh = length(w.xz - uCam.xz);
    w.y -= 60.0 * (1.0 - smoothstep(uHole * 0.82, uHole, dh));
  }
  vW = w.xyz;
  vN = mat3(uM) * n;
  vC = aC * iT.rgb;
  vU = aU;
  vO = (uM * vec4(iP.xyz, 1.0)).xyz; // instance origin (tree trunk base) for rounded foliage shading
  gl_Position = uVP * w;
}
`;

  const FS = `#version 300 es
precision highp float;

in vec3 vC, vN, vW, vO;
in vec2 vU;

uniform sampler2D uTx;
uniform sampler2D uMt;
uniform int uMd;
// Realistic mode: material texture arrays, sun shadow map, filmic tone mapping
precision highp sampler2DArray;
precision highp sampler2DShadow;
uniform sampler2DArray uDiff, uNor;
uniform sampler2DShadow uShadowMap;
uniform mat4 uLightVP;
uniform float uMatOn, uShadowOn, uShadowPass, uShadowTexel, uTone;
uniform float uA, uT, uFade, uSpotOn, uXmas, uChop, uRoom;
uniform vec2 uSky;   // x: 1 when a photographed sky is bound to uMt, y: its turn
uniform vec3 uL, uFC, uCam, uSpotPos, uSpotDir, uEl;
uniform vec2 uF;

out vec4 o;

const float BAYER[16] = float[16](
   0.0,  8.0,  2.0, 10.0,
  12.0,  4.0, 14.0,  6.0,
   3.0, 11.0,  1.0,  9.0,
  15.0,  7.0, 13.0,  5.0
);

float bayer4x4(vec2 fc) {
  int x = int(fc.x) & 3;
  int y = int(fc.y) & 3;
  return (BAYER[y * 4 + x] + 0.5) / 16.0;
}

// Whole-number hashing: with fractions, 32-bit floats run out of digits a few km from the start and the ground turns to stripes
float hashCell(ivec2 c) {
  uvec2 q = uvec2(c) * uvec2(1597334673U, 3812015801U);
  uint n = (q.x ^ q.y) * 1597334673U;
  return float(n >> 8U) / 16777216.0;
}
float hash21(vec2 p) { return hashCell(ivec2(floor(p * 64.0))); }

float vnoise(vec2 p) {
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hashCell(i);
  float b = hashCell(i + ivec2(1, 0));
  float c = hashCell(i + ivec2(0, 1));
  float d = hashCell(i + ivec2(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  const mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = m * p * 2.03 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

/*ULTRA:decl*/
float shadowAt(vec3 wp, vec3 nrm) {
  if (uShadowOn < 0.5) return 1.0;
/*ULTRA:shadow*/
  vec4 lp = uLightVP * vec4(wp + nrm * 0.08, 1.0);
  vec3 sp = lp.xyz / lp.w * 0.5 + 0.5;
  if (sp.x <= 0.0 || sp.x >= 1.0 || sp.y <= 0.0 || sp.y >= 1.0 || sp.z >= 1.0) return 1.0;
  float z = sp.z - 0.00035;
  float t = uShadowTexel;
  float s = texture(uShadowMap, vec3(sp.xy + vec2(-0.7, -0.4) * t, z))
          + texture(uShadowMap, vec3(sp.xy + vec2( 0.4, -0.7) * t, z))
          + texture(uShadowMap, vec3(sp.xy + vec2( 0.7,  0.4) * t, z))
          + texture(uShadowMap, vec3(sp.xy + vec2(-0.4,  0.7) * t, z));
  s *= 0.25;
  float edge = smoothstep(0.0, 0.1, min(min(sp.x, sp.y), min(1.0 - sp.x, 1.0 - sp.y)));
  return mix(1.0, s, edge);
}

vec3 matD(float l, vec2 uv) { return texture(uDiff, vec3(uv, l)).rgb; }
vec3 matN(float l, vec2 uv) { return texture(uNor, vec3(uv, l)).xyz * 2.0 - 1.0; }

// the photographed sky in a direction; lod blurs it
vec3 photoSky(vec3 d, float lod) {
  vec3 c = textureLod(uMt, vec2(atan(d.z, d.x) / 6.2831853 + uSky.y, 1.0 - asin(clamp(d.y, 0.004, 1.0)) / 1.5707963), lod).rgb;
  return c * mix(vec3(1.0), vec3(0.30, 0.33, 0.42), uXmas);
}

vec3 filmic(vec3 c) {
/*ULTRA:tone*/
  if (uTone < 0.5) return c;
  c *= 0.97;
  vec3 a = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  float l = dot(a, vec3(0.2126, 0.7152, 0.0722));
  return clamp(mix(vec3(l), a, 1.08), 0.0, 1.0);
}

// Christmas night: warm light thrown by the illuminated elk sculpture
vec3 xmasGlow(vec3 wpos, vec3 nrm) {
  if (uXmas < 0.01) return vec3(0.0);
  vec3 d = uEl + vec3(0.0, 1.3, 0.0) - wpos;
  float l2 = dot(d, d);
  float ndl = max(dot(nrm, d * inversesqrt(max(l2, 1e-4))), 0.0) * 0.75 + 0.25;
  return vec3(1.0, 0.76, 0.42) * 4.0 / (1.0 + l2 * 0.25) * ndl * uXmas;
}

vec3 evalSpotlight(vec3 wpos, vec3 nrm) {
  if (uSpotOn < 0.01) return vec3(0.0);
  if (uRoom > 0.5) {
    // indoors: the spot is a warm ceiling lamp lighting the whole room
    vec3 d = uSpotPos - wpos;
    float l2 = dot(d, d);
    return vec3(1.0, 0.8, 0.58) * 2.4 / (1.0 + l2 * 0.55) * max(dot(nrm, d * inversesqrt(max(l2, 1e-4))), 0.0) * uSpotOn;
  }
  vec3 toFrag = wpos - uSpotPos;
  float dist = length(toFrag);
  vec3 dir = toFrag / max(dist, 0.001);
  float cosAng = dot(dir, normalize(uSpotDir));
  float cone = smoothstep(0.91, 0.975, cosAng);
  float hot = smoothstep(0.965, 0.995, cosAng) * 0.65;
  float atten = 1.0 / (1.0 + 0.0005 * dist * dist);
  float ndl = max(dot(nrm, -dir), 0.18);
  return vec3(1.15, 1.22, 1.32) * (cone * 1.45 + hot) * atten * ndl * uSpotOn;
}

void main() {
  // Smooth Bayer-dithered camera occlusion fade
  if (uFade > 0.5) {
    // Trees between the camera and the elk are see-through in a window around the elk, and only there
    vec3 los = uEl - uCam, fromCam = vW - uCam;
    float t = dot(fromCam, los) / max(dot(los, los), 0.001);
    if (uFade > 1.5) {
      // The camera is inside a house: cut away the part nearer than the elk, but not the floor and steps under it
      if (t < 0.93 && vW.y > uEl.y - 2.2 && dot(fromCam, fromCam) < 400.0) discard;
    } else if (t < 0.93) {
      float off = length(fromCam - los * t) / (0.5 + 2.1 * max(t, 0.0));
      if (mix(0.1, 1.0, smoothstep(0.75, 1.15, off)) < bayer4x4(gl_FragCoord.xy)) discard;
    }
  }
/*ULTRA:cut*/
  if (uShadowPass > 0.5) { o = vec4(1.0); return; }

  vec3 L = normalize(uL);
  vec3 toCam = uCam - vW;
  float camDist = length(toCam);
  vec3 V = toCam / max(camDist, 0.0001);

  vec3 col = vC;
  float al = uA;

  if (uMd == 5) {
    // Unlit / emissive (sirens, headlights, searchlight cone, glowing FX)
/*ULTRA:emissive*/
    o = vec4(vC, uA);
    return;
  }

  if (uMd == 9) {
    // Glow sprite: hot LED core with a soft warm halo, gently twinkling
    float d = length(vU);
    if (d > 1.0) discard;
    float tw = 0.78 + 0.22 * sin(uT * (2.0 + hash21(vO.xz * 7.1) * 3.0) + hash21(vO.zy * 3.3) * 6.28);
    float k = (smoothstep(0.3, 0.0, d) * 1.5 + exp(-d * d * 10.0) * 0.22) * tw;
    float fogF = smoothstep(uF.x, uF.y, camDist);
    o = vec4(vC * k * (1.0 - fogF), 1.0);
    return;
  }

  if (uMd == 10) {
    // Studio gloss for camera gear and optics: lacquered plastics, glass and polished metal (vU.x = 1: metal, using
    // vC as its reflectance). The environment is the room: a bright window panel, the ceiling lamp, warm walls.
    vec3 n = normalize(vN);
    vec3 Vv = normalize(uCam - vW);
    if (dot(n, Vv) < 0.0) n = -n;
    vec3 R = reflect(-Vv, n);
    vec3 toLamp = normalize(uSpotPos - vW);
    vec3 env = mix(vec3(0.05, 0.04, 0.035), vec3(0.32, 0.27, 0.21), smoothstep(-0.6, 0.6, R.y));
    env += vec3(1.5, 1.55, 1.6) * smoothstep(0.86, 0.93, dot(R, L));                       // the window
    env += vec3(0.5, 0.52, 0.55) * smoothstep(0.55, 0.85, dot(R, L)) * 0.5;
    env += vec3(2.4, 2.0, 1.5) * smoothstep(0.985, 0.996, dot(R, toLamp));               // the lamp
    env += vec3(0.25, 0.2, 0.15) * smoothstep(0.2, 0.0, abs(R.y - 0.05));                 // shelves and walls at eye level
    float sh = shadowAt(vW, n);
    float ndl = max(dot(n, L), 0.0) * (0.35 + 0.65 * sh);
    vec3 lampL = evalSpotlight(vW, n);
    vec3 diff = vC * (vec3(0.16, 0.15, 0.14) + vec3(1.0, 0.96, 0.9) * ndl * 0.9 + lampL);
    vec3 Hs = normalize(Vv + L), Hl = normalize(Vv + toLamp);
    float spec = pow(max(dot(n, Hs), 0.0), 160.0) * 2.2 * (0.3 + 0.7 * sh) + pow(max(dot(n, Hl), 0.0), 220.0) * 2.0;
    float metal = vU.x;
    float fr = 0.05 + 0.75 * pow(1.0 - clamp(dot(n, Vv), 0.0, 1.0), 5.0);
    vec3 c = metal > 0.5 ? vC * (env * 1.25 + spec * 1.2) + vC * lampL * 0.25
                         : diff * (1.0 - fr * 0.6) + env * (fr + 0.06) + vec3(spec);
    float fogF = smoothstep(uF.x, uF.y, camDist);
    o = vec4(filmic(mix(c, uFC, fogF)), 1.0);
    return;
  }

  if (uMd == 8) {
    // Christmas light sculpture: a cage of gold-painted steel wires (lines of a lattice in the rest pose, carried
    // by vC), solid gold antler palms (vU.x = 1), see-through everywhere else
    vec3 q = vC * vec3(8.5, 8.5, 7.4);
    vec3 fw = fwidth(q) * 0.9 + 1e-4;
    vec3 g = abs(fract(q) - 0.5);
    vec3 line = smoothstep(0.5 - fw * 1.3, 0.5 - fw * 0.35, g);
    float dg = abs(fract((vC.y + vC.z * 0.6) * 6.3 + sin(vC.x * 9.0) * 0.25) - 0.5);
    float dfw = fwidth((vC.y + vC.z * 0.6) * 6.3) + 1e-4;
    float diag = smoothstep(0.5 - dfw * 1.2, 0.5 - dfw * 0.35, dg);
    float wire = max(max(line.x, line.y), max(line.z, diag * 0.85));
    bool solid = vU.x > 0.5;
    if (!solid && wire < 0.35) discard;
    vec3 n = normalize(vN);
    if (!gl_FrontFacing) n = -n;
    vec3 gold = vec3(0.80, 0.64, 0.36);
    float lit = max(dot(n, L), 0.0) * (1.0 - uXmas * 0.8) + 0.55;
    vec3 Hh = normalize(V + L);
    col = gold * lit + vec3(1.0, 0.86, 0.6) * (0.35 + pow(max(dot(n, Hh), 0.0), 18.0) * 0.4);
    if (solid) col *= 0.92;
    float fogF = smoothstep(uF.x, uF.y, camDist);
    o = vec4(filmic(mix(col, uFC, fogF)), 1.0);
    return;
  }

  if (uMd == 11) {
    // Cars (src/family-cars.js). vU.x = what it is made of: 0 metallic paint under clear lacquer, 1 window glass,
    // 2 bare metal, 3 rubber and plastic, 4 clear lamp, 5 red lamp, 6 gloss black. They mirror a simple outdoor world:
    // sky with soft clouds, the sun, a dark line of forest at the horizon and the ground.
    int mt = int(vU.x + 0.5);
    vec3 n = normalize(vN);
    if (dot(n, V) < 0.0) n = normalize(n - V * dot(n, V) * 1.02);
    float nv = clamp(dot(n, V), 0.0, 1.0);
    vec3 R = reflect(-V, n);
    vec3 sky = mix(mix(uFC, vec3(0.93, 0.95, 0.96), 0.55), vec3(0.26, 0.47, 0.78), pow(max(R.y, 0.0), 0.6));
    vec2 cq = R.xz / (abs(R.y) + 0.35);
    sky = mix(sky, vec3(0.97, 0.97, 0.95), smoothstep(0.45, 0.75, vnoise(cq * 1.7 + 3.1) * 0.65 + vnoise(cq * 4.1) * 0.35) * 0.7);
    sky = mix(sky, vec3(0.045, 0.06, 0.12) + vec3(0.05, 0.055, 0.07) * smoothstep(0.5, 0.0, R.y), uXmas);
    vec3 ground = mix(vec3(0.24, 0.27, 0.17), vec3(0.40, 0.39, 0.34), smoothstep(0.0, -0.7, R.y));
    ground = mix(ground, vec3(0.10, 0.115, 0.16), uXmas);
    float az = atan(R.x, R.z);
    float tree = 0.10 + 0.10 * vnoise(vec2(az * 5.0, 1.0)) + 0.05 * vnoise(vec2(az * 23.0, 4.0));
    vec3 env = mix(ground, mix(vec3(0.055, 0.085, 0.05), vec3(0.012, 0.016, 0.028), uXmas), smoothstep(-0.05, 0.0, R.y));
    env = mix(env, sky, smoothstep(tree - 0.03, tree + 0.03, R.y));
    float sh = shadowAt(vW, n);
    vec3 sunC = mix(vec3(1.0, 0.95, 0.85), vec3(0.24, 0.28, 0.42), uXmas);
    float sun = max(dot(R, L), 0.0);
    vec3 toElk = uEl + vec3(0.0, 1.3, 0.0) - vW;   // at Christmas the shining elk is mirrored too
    float elkSpec = pow(max(dot(R, normalize(toElk)), 0.0), 40.0) * uXmas * 4.0 / (1.0 + dot(toElk, toElk) * 0.08);
    vec3 hemi = mix(mix(vec3(0.30, 0.32, 0.27), vec3(0.72, 0.80, 0.92), n.y * 0.5 + 0.5), mix(vec3(0.05, 0.055, 0.08), vec3(0.12, 0.14, 0.22), n.y * 0.5 + 0.5), uXmas);
    vec3 light = hemi * 0.6 + sunC * max(dot(n, L), 0.0) * 0.85 * sh + evalSpotlight(vW, n) + xmasGlow(vW, n);
    float fr = pow(1.0 - nv, 5.0), ks = 0.0, gloss = 600.0;
    vec3 c;
    if (mt == 2) {
      c = vC * (env * 0.85 + light * 0.22); ks = 1.0; gloss = 90.0;
    } else if (mt == 3) {
      c = vC * light * 1.25 + env * fr * 0.08; ks = 0.05; gloss = 12.0;
    } else {
      vec3 base = vC;
      if (mt == 0) base *= 0.72 + 0.75 * pow(nv, 2.2);   // metallic flakes: deeper towards the edges
      if (mt == 1) base += vec3(0.025, 0.03, 0.03) * smoothstep(-0.3, 0.6, n.y);
      float f0 = mt == 0 ? 0.075 : mt == 1 ? 0.10 : mt == 4 ? 0.12 : 0.05;
      c = base * light;
      if (mt == 4) c = vC * (light * 0.55 + env * 0.35) + vC * vC * 0.10;
      if (mt == 5) c += vC * 0.22;
      c = mix(c, env, f0 + (1.0 - f0) * fr * 0.85);
      if (mt == 0) c += vC * sunC * pow(sun, 14.0) * 0.55 * sh;   // the wide glow of the flakes round the sharp sun
      ks = 1.0;
    }
    c += sunC * (pow(sun, gloss) * 2.6 + pow(sun, 60.0) * 0.16) * ks * sh * (1.0 - uXmas * 0.6) + vec3(1.0, 0.76, 0.42) * elkSpec * ks;
    if (uXmas > 0.01) {   // a dusting of snow on what faces up
      float s = smoothstep(0.93, 0.998, n.y) * smoothstep(0.25, 0.85, vnoise(vW.xz * 1.9) * 0.75 + vnoise(vW.xz * 23.0) * 0.25) * uXmas;
      if (mt != 1) c = mix(c, vec3(0.88, 0.9, 0.95) * light, s * 0.8);
    }
    o = vec4(filmic(mix(c, uFC, smoothstep(uF.x, uF.y, camDist))), 1.0);
    return;
  }

  if (uMd == 3) {
    // Rich Nordic sky dome with sun disc, halo & drifting procedural clouds
/*ULTRA:sky*/
    vec3 dir = -V;
    float elev = max(dir.y, 0.0);
    vec3 horCol = mix(uFC, vec3(0.86, 0.90, 0.92), 0.32);
    vec3 midCol = vec3(0.35, 0.59, 0.86);
    vec3 zenCol = vec3(0.15, 0.35, 0.67);
    col = mix(horCol, midCol, pow(elev, 0.52));
    col = mix(col, zenCol, pow(elev, 1.38));

    float sunDot = max(dot(dir, L), 0.0);
    // Warm horizon sun haze & aureole
    col += vec3(1.0, 0.82, 0.55) * pow(sunDot, 5.0) * 0.34;
    col += vec3(1.0, 0.93, 0.76) * pow(sunDot, 56.0) * 0.62;
    // Crisp glowing sun disc
    col += vec3(1.0, 0.98, 0.90) * smoothstep(0.9984, 0.9993, sunDot) * 1.5;

    // Layered procedural drifting clouds
    if (dir.y > 0.015) {
      vec2 cuv = dir.xz / (dir.y + 0.16);
      float c1 = fbm(cuv * 0.72 + vec2(uT * 0.0075, uT * 0.0038));
      float c2 = fbm(cuv * 1.85 - vec2(uT * 0.0115, -uT * 0.0055));
      float cloud = smoothstep(0.47, 0.78, c1 * 0.72 + c2 * 0.28);
      cloud *= smoothstep(0.015, 0.22, dir.y);
      vec3 cloudLight = mix(vec3(0.75, 0.82, 0.90), vec3(1.0, 0.97, 0.92), 0.52 + 0.48 * pow(sunDot, 2.0));
      cloudLight += vec3(1.0, 0.90, 0.72) * pow(sunDot, 10.0) * 0.28;
      col = mix(col, cloudLight, cloud * 0.84);
    }

    if (uXmas > 0.01) {
      // Winter night sky: deep blue, faint town glow at the horizon, twinkling stars and a moon
      vec3 night = mix(vec3(0.05, 0.06, 0.10), vec3(0.008, 0.012, 0.03), pow(elev, 0.6));
      vec3 sd = dir * 260.0;
      vec2 cell = floor(vec2(atan(dir.z, dir.x) * 220.0, dir.y * 260.0));
      float h = hash21(cell);
      float star = step(0.9965, h) * smoothstep(0.03, 0.2, dir.y) * (0.55 + 0.45 * sin(uT * 2.0 + h * 400.0));
      night += vec3(0.85, 0.9, 1.0) * star;
      vec3 M = normalize(vec3(-L.x, max(L.y, 0.35), -L.z));
      float md = dot(dir, M);
      night += vec3(0.9, 0.92, 1.0) * (smoothstep(0.9993, 0.99965, md) * 1.1 + pow(max(md, 0.0), 60.0) * 0.06);
      col = mix(col, night, uXmas);
    }
    // Blend seamlessly below horizon
    col = mix(uFC, col, smoothstep(-0.04, 0.03, dir.y));
    o = vec4(filmic(col), 1.0);
    return;
  }

  if (uMd == 12) {
    // Photographed sky (the intro film): the upper half of a panorama bound with setPhotoSky.
    // It is already graded, so it skips the tone mapping; towards the horizon it melts into the fog.
    vec3 dir = -V;
    vec3 sky = photoSky(dir, 0.0);
/*ULTRA:photo*/
    o = vec4(mix(filmic(uFC), sky, smoothstep(0.0, 0.10, dir.y)), 1.0);
    return;
  }

  if (uMd == 4) {
    // Soft radial contact shadow blob
    float d = length(vU - 0.5) * 2.0;
    float fogF = smoothstep(uF.x, uF.y, camDist);
    col = vec3(0.03, 0.05, 0.04);
    al = uA * (1.0 - smoothstep(0.25, 1.0, d)) * (1.0 - fogF);
    o = vec4(col, al);
    return;
  }

  vec3 n = normalize(vN + vec3(0.0, 1e-5, 0.0));
  if (!gl_FrontFacing && uMd == 0) n = -n;

  float ndl = max(dot(n, L), 0.0);
  vec3 sunCol = vec3(1.12, 1.02, 0.88) * mix(1.0, 1.18, uShadowOn);
  float hemiK = mix(1.0, 0.80, uShadowOn);
  vec3 hemi = mix(vec3(0.32, 0.38, 0.34), vec3(0.75, 0.84, 0.96), n.y * 0.5 + 0.5);
  // Christmas night: moonlight instead of sun, a dim blue sky light
  sunCol = mix(sunCol, vec3(0.20, 0.25, 0.40), uXmas);
  hemi = mix(hemi, mix(vec3(0.05, 0.055, 0.08), vec3(0.11, 0.13, 0.21), n.y * 0.5 + 0.5), uXmas);
  float snowUp = uXmas * smoothstep(0.55, 0.85, n.y) * smoothstep(0.25, 0.6, vW.y);
/*ULTRA:light*/

  if (uMd == 1) {
    // High-Quality Procedural Biome-Splatted Terrain
    vec4 bm = texture(uTx, vU);
    vec2 p = vW.xz;
    float distFade = 1.0 - smoothstep(26.0, 115.0, camDist);

    float nMacro = fbm(p * 0.065);
    float nMed   = fbm(p * 0.31);
    float nFine  = vnoise(p * 4.6);
    float nMicro = vnoise(p * 13.8);

    // Organic breakup of biome weights
    vec3 bw = vec3(bm.r, bm.g, bm.b);
    float wSum = bw.r + bw.g + bw.b;
    vec3 w = wSum > 0.001 ? bw / wSum : vec3(0.72, 0.18, 0.10);
    float perturb = (nMed - 0.5) * 0.24;
    w = max(w + vec3(perturb, -perturb * 0.7, perturb * 0.5), vec3(0.0));
    w /= max(w.r + w.g + w.b, 0.001);

    // 1) Meadow / yard grass
    vec3 grassCol = mix(vec3(0.18, 0.37, 0.12), vec3(0.35, 0.52, 0.18), nMacro * 0.65 + nMed * 0.35);
    // Yard-lawn brightness/neatness from bm.a
    grassCol = mix(grassCol, vec3(0.28, 0.50, 0.17), smoothstep(0.55, 0.95, bm.a) * 0.42);
    grassCol += ((nFine - 0.5) * 0.075 + (nMicro - 0.5) * 0.048) * distFade;
    // Subtle wildflower & clover flecks in open meadows
    float flwH = hash21(floor(p * 3.6));
    float flwMask = smoothstep(0.968, 0.992, flwH) * distFade * smoothstep(0.35, 0.8, nMed) * (1.0 - smoothstep(0.65, 0.95, bm.a));
/*ULTRA:fleck*/
    vec3 flwCol = mix(vec3(0.95, 0.84, 0.24), vec3(0.96, 0.95, 0.90), fract(flwH * 37.3));
    grassCol = mix(grassCol, flwCol, flwMask * 0.78);

    // 2) Dark conifer forest floor / moss / pine needles
    vec3 mossCol = vec3(0.13, 0.25, 0.10);
    vec3 needleCol = vec3(0.25, 0.19, 0.11);
    vec3 duffCol = vec3(0.15, 0.18, 0.09);
    vec3 forestCol = mix(duffCol, mossCol, smoothstep(0.32, 0.72, nMed));
    forestCol = mix(forestCol, needleCol, smoothstep(0.45, 0.85, nMacro) * 0.6);
    forestCol += ((nFine - 0.5) * 0.06 + (nMicro - 0.5) * 0.065) * distFade;
    // Dappled canopy shadow variation
    float dapple = 0.78 + 0.26 * smoothstep(0.25, 0.75, fbm(p * 0.22 + vec2(4.2, 9.1)));
    forestCol *= dapple;

    // 3) Gravel / dirt / rocky clearing / lakeshore beach
    vec3 gravelCol = mix(vec3(0.43, 0.39, 0.34), vec3(0.59, 0.54, 0.45), nMed * 0.6 + nMacro * 0.4);
    gravelCol += ((nFine - 0.5) * 0.095 + (nMicro - 0.5) * 0.105) * distFade;
    // Wet darkened shoreline pebbles & sand near water level
    float wet = 1.0 - smoothstep(-0.15, 0.36, vW.y);
    gravelCol *= mix(vec3(1.0), vec3(0.55, 0.57, 0.58), wet);

    vec3 surf = grassCol * w.r + forestCol * w.g + gravelCol * w.b;

    // Shoreline pebble/sand transition below y = 0.35
    float shore = 1.0 - smoothstep(0.02, 0.38, vW.y);
    surf = mix(surf, gravelCol, shore * 0.85);

    // Steep Smaland grey granite bedrock on slopes (n.y < 0.88)
    float rockMask = smoothstep(0.88, 0.70, n.y);
    vec3 rockCol = mix(vec3(0.34, 0.35, 0.36), vec3(0.50, 0.49, 0.46), nMed);
    rockCol += ((nFine - 0.5) * 0.08 + (nMicro - 0.5) * 0.05) * distFade;
    surf = mix(surf, rockCol, rockMask * 0.86);

    // Subtle micro-relief shading
    float microShade = 1.0 + (nFine - 0.5) * 0.10 * distFade;
    vec3 nG = n;

    if (uMatOn > 0.5) {
      // Realistic: photo-scanned Poly Haven ground textures + normal maps, blended by the same biome weights
      float sh = shore * 0.85, rk = rockMask * 0.86;
      float keep = (1.0 - sh) * (1.0 - rk);
      float mossF = smoothstep(0.42, 0.78, nMed) * 0.5;
      float wt[6];
      wt[0] = w.r * keep;                       // meadow / yard grass
      wt[1] = w.g * keep * (1.0 - mossF);       // conifer forest floor (needles, cones)
      wt[2] = w.b * keep;                       // gravel / dirt clearing
      wt[3] = sh * (1.0 - rk);                  // lake-shore mud & pebbles
      wt[4] = rk;                               // granite on slopes
      wt[5] = w.g * keep * mossF;               // moss patches in the forest
      const float SCL[6] = float[6](0.42, 0.36, 0.30, 0.30, 0.22, 0.45);
      vec3 cAcc = vec3(0.0), nAcc = vec3(0.0);
      float wAcc = 0.0;
      vec2 rp = mat2(0.96, 0.28, -0.28, 0.96) * p;
      for (int k = 0; k < 6; k++) {
        if (wt[k] < 0.015) continue;
        vec2 uv = (k % 2 == 0 ? p : rp) * SCL[k];
        // Photo detail relative to the texture's own average colour, applied on top of the hand-tuned Nordic palette
        vec3 avgK = max(textureLod(uDiff, vec3(0.5, 0.5, float(k)), 12.0).rgb, vec3(0.04));
        vec3 rk3 = clamp(matD(float(k), uv) / avgK, 0.0, 2.5);
        cAcc += mix(vec3(dot(rk3, vec3(0.299, 0.587, 0.114))), rk3, 0.3) * wt[k];
        nAcc += matN(float(k), uv) * wt[k];
        wAcc += wt[k];
      }
      cAcc /= max(wAcc, 0.001);
      nAcc /= max(wAcc, 0.001);
      surf *= mix(vec3(1.0), cAcc, 0.85);
      vec3 T = normalize(vec3(1.0, 0.0, 0.0) - n * n.x);
      vec3 B = normalize(vec3(0.0, 0.0, 1.0) - n * n.z);
      float nStr = 1.0 - smoothstep(30.0, 140.0, camDist) * 0.7;
      nG = normalize(T * nAcc.x * nStr + B * nAcc.y * nStr + n * max(nAcc.z, 0.2));
      ndl = max(dot(nG, L), 0.0);
      microShade = 1.0;
    }

    surf = mix(surf, vec3(0.86, 0.89, 0.94) * (0.92 + nFine * 0.1), snowUp * (0.82 + 0.18 * smoothstep(0.3, 0.6, nMed)));
/*ULTRA:ground*/
    float shG = shadowAt(vW, n);
    vec3 light = hemi * 0.58 * hemiK + sunCol * (ndl * 0.72 * shG) + evalSpotlight(vW, nG) + xmasGlow(vW, nG);
    col = surf * vC * light * microShade/*ULTRA:lawn*/;
  } else if (uMd == 2) {
    // Lake Bolmen Water: multi-layered animated waves, Fresnel sky reflection, sun sparkles & shore shimmer
    vec2 wp = vW.xz;
    float w1 = sin(wp.x * 0.85 + wp.y * 0.35 + uT * 1.65) * cos(wp.y * 0.95 - uT * 1.25);
    float w2 = sin(wp.x * 2.1 - wp.y * 1.7 + uT * 2.55) * 0.5;
    float w3 = (vnoise(wp * 1.35 + vec2(uT * 0.45, -uT * 0.32)) - 0.5) * 1.1;
    float wx = w1 * 0.055 + w2 * 0.04 + w3 * 0.045;
    float wz = cos(wp.x * 0.75 - wp.y * 1.05 + uT * 1.45) * 0.055 + w2 * 0.035 - w3 * 0.04;
    // rough water (open fjärd in the boat race): steeper, longer waves on top of the ripples
    float sw = sin(wp.x * 0.11 - wp.y * 0.13 + uT * 0.95);
    wx = wx * (1.0 + uChop * 2.0) + uChop * (cos(wp.x * 0.11 - wp.y * 0.13 + uT * 0.95) * 0.14 + w3 * 0.05);
    wz = wz * (1.0 + uChop * 2.0) - uChop * (cos(wp.x * 0.11 - wp.y * 0.13 + uT * 0.95) * 0.15 - sin(wp.y * 0.17 + wp.x * 0.04 - uT * 1.15) * 0.06);
    if (uSky.x > 0.5) {
      // under the photographed sky: small wind waves in four sizes, each fading out before it is too fine to see
      wx = wz = 0.0;
      float f = 0.21, a = 0.17;
      for (int i = 0; i < 4; i++) {
        vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * wp * f + vec2(uT * 0.35, -uT * 0.27) * float(i + 1);
        float seen = 1.0 - smoothstep(0.25, 1.0, f * camDist * 0.006);
        float n0 = vnoise(q);
        wx += (vnoise(q + vec2(0.35, 0.0)) - n0) * a * seen;
        wz += (vnoise(q + vec2(0.0, 0.35)) - n0) * a * seen;
        f *= 2.7; a *= 0.85;
      }
    }
    vec3 nn = normalize(vec3(wx, 1.0, wz));

    float ndv = clamp(dot(V, nn), 0.0, 1.0);
    float fr = pow(1.0 - ndv, 3.8);

    // Sky reflection color along reflected ray
    vec3 refl = reflect(-V, nn);
    float rElev = max(refl.y, 0.0);
    vec3 reflSky = mix(uFC, vec3(0.24, 0.48, 0.78), pow(rElev, 0.65));
    float reflSun = max(dot(refl, L), 0.0);
    reflSky += vec3(1.0, 0.88, 0.66) * pow(reflSun, 8.0) * 0.35;
    if (uSky.x > 0.5) reflSky = photoSky(normalize(vec3(refl.x, rElev + 0.02, refl.z)), 2.0);

    // Deep Nordic lake blue-green with subtle ripple depth tint
    float depthVar = fbm(wp * 0.04 + vec2(uT * 0.02, 0.0));
    vec3 lakeCol = mix(vec3(0.05, 0.14, 0.19), vec3(0.10, 0.22, 0.24), depthVar * 0.65 + (1.0 - ndv) * 0.25);

    // Crisp sun specular sparkles + warm sun-path sheen
    vec3 H = normalize(V + L);
    float spSharp = pow(max(dot(nn, H), 0.0), 210.0) * 1.35;
    float spBroad = pow(max(dot(nn, H), 0.0), 24.0) * 0.24;

    // Animated white foam crests / shallow lapping shimmer
    float rippleCrest = sin(wp.x * 1.6 + wp.y * 1.2 + uT * 2.2) * 0.5 + 0.5;
    float foamNoise = vnoise(wp * 0.9 + vec2(uT * 0.38, uT * 0.24));
    float foam = smoothstep(0.76 - uChop * 0.06, 0.95 - uChop * 0.04, rippleCrest * 0.55 + foamNoise * 0.55 + uChop * max(sw - 0.4, 0.0) * 0.3) * (1.0 - smoothstep(40.0 + uChop * 60.0, 180.0 + uChop * 120.0, camDist));

    col = mix(lakeCol, reflSky, clamp(fr * 0.88 + 0.10, 0.0, 1.0));
    col += vec3(1.0, 0.96, 0.86) * (spSharp + spBroad);
    if (uSky.x > 0.5) foam *= 0.12;
    col = mix(col, vec3(0.88, 0.93, 0.95), foam * (0.32 + uChop * 0.3));
    col = mix(col, col * vec3(0.8, 0.88, 0.92), uChop * 0.25);   // greyer, wind-whipped sea
    col = mix(col, col * vec3(0.16, 0.18, 0.26) + xmasGlow(vW, nn) * 0.25, uXmas);
    col += evalSpotlight(vW, nn) * 0.48;
    al = mix(0.76, 0.96, fr) * uA;
  } else {
    // Mode 0: Opaque geometry (elk, trees, buildings, foliage, cars, police, particles)
    vec3 base = vC;
    vec3 transl = vec3(0.0);
/*ULTRA:leaf*/
    if (uMd == 6) {
      // Textured skinned model (elk, people): albedo map tinted by the vertex colour, soft fur/cloth sheen
      vec4 tx = texture(uMt, vU);
      base = vC * pow(tx.rgb, vec3(1.08));
      float wrap = max(dot(n, L) * 0.8 + 0.2, 0.0);
      ndl = mix(ndl, wrap, 0.35);
      transl = base * vec3(1.0, 0.9, 0.75) * pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 2.5) * 0.18 * max(dot(-V, L) * 0.5 + 0.5, 0.0);
      vec3 Hh = normalize(V + L);
      transl += vec3(1.0, 0.96, 0.9) * pow(max(dot(n, Hh), 0.0), 24.0) * 0.08;
    } else if (uMatOn > 0.5 && vU.y < -0.5 && vU.x > 10.5) {
      // Procedural foliage (11 = conifer needles, 12 = broadleaf): rounded crown normals, needle clumps, sun glow through branches
      bool leaf = vU.x > 11.5;
      vec3 radial = vec3(vW.x - vO.x, 0.0, vW.z - vO.z);
      float rl = length(radial);
      vec3 sn = normalize((rl > 0.02 ? radial / rl : n) + vec3(0.0, leaf ? 0.85 : 0.5, 0.0));
      n = normalize(mix(n, sn, 0.7));
      float detail = 1.0 - smoothstep(35.0, 150.0, camDist);
      float f1 = vnoise(vW.xz * (leaf ? 2.3 : 3.4) + vW.y * 1.9);
      float f2 = vnoise(vec2(vW.x + vW.z, vW.y) * (leaf ? 4.1 : 6.3));
      float clump = f1 * 0.6 + f2 * 0.4;
      base = vC * mix(1.0, 0.62 + 0.62 * clump, detail);
      base *= mix(vec3(1.0), vec3(1.04, 1.02, 0.86), smoothstep(0.55, 0.9, f1) * 0.5);
      vec3 jit = vec3(vnoise(vW.yz * 5.3) - 0.5, 0.0, vnoise(vW.xy * 5.7) - 0.5);
      n = normalize(n + jit * 0.7 * detail);
      ndl = max(dot(n, L) * 0.72 + 0.28, 0.0);
      transl = vC * vec3(0.9, 1.15, 0.55) * pow(max(dot(-V, L), 0.0), 4.0) * (leaf ? 0.55 : 0.35);
    } else if (uMatOn > 0.5 && vU.y < -0.5) {
      // Realistic material: triplanar photo texture modulates the model's own colour (keeps falu red, roof colours etc.)
      float l = vU.x;
      vec3 an = abs(n);
      vec2 uv; vec3 Ta, Ba;
      if (an.y > max(an.x, an.z)) { uv = vW.xz; Ta = vec3(1.0, 0.0, 0.0); Ba = vec3(0.0, 0.0, 1.0); }
      else if (an.x > an.z)       { uv = vW.zy; Ta = vec3(0.0, 0.0, 1.0); Ba = vec3(0.0, 1.0, 0.0); }
      else                        { uv = vW.xy; Ta = vec3(1.0, 0.0, 0.0); Ba = vec3(0.0, 1.0, 0.0); }
      float sc = l > 7.5 && l < 8.5 ? 0.9 : (l > 5.5 && l < 6.5 ? 0.45 : 0.38);
      uv *= sc;
      vec3 td = matD(l, uv);
      vec3 avg = max(textureLod(uDiff, vec3(0.5, 0.5, l), 12.0).rgb, vec3(0.04));
      vec3 ratio = clamp(td / avg, 0.0, 2.4);
      float lr = dot(ratio, vec3(0.299, 0.587, 0.114));
      base = vC * mix(vec3(lr), ratio, 0.35);
      vec3 tn = matN(l, uv);
      n = normalize(n + (Ta * tn.x + Ba * tn.y) * 0.9);
      ndl = max(dot(n, L), 0.0);
    }
    if (uMd == 0) base = mix(base, vec3(0.88, 0.9, 0.95), snowUp * 0.9);
    transl *= 1.0 - uXmas * 0.85;
    float sh0 = shadowAt(vW, n);
    transl *= sh0;
    float bounce = max(dot(n, normalize(vec3(-L.x, 0.25, -L.z))), 0.0) * 0.14;
    float rim = pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 3.0) * max(dot(V, -L) * 0.5 + 0.5, 0.0) * 0.22 * (1.0 - uXmas * 0.85);
    bounce *= 1.0 - uXmas * 0.8;
    vec3 light = hemi * 0.62 * hemiK
               + sunCol * (ndl * 0.72 * sh0)
               + vec3(0.36, 0.42, 0.34) * bounce
               + vec3(1.0, 0.92, 0.76) * rim
               + evalSpotlight(vW, n)
               + xmasGlow(vW, n);
    col = base * light + transl;
    if (uMd == 7) {
      // Glossy gelcoat / stainless: sky & water reflection, sharp sun glint, and sunlight dancing off the water (caustics)
      vec3 R = reflect(-V, n);
      vec3 sky = mix(mix(uFC, vec3(0.86, 0.90, 0.94), 0.3), vec3(0.30, 0.52, 0.84), pow(max(R.y, 0.0), 0.55));
      sky = mix(vec3(0.10, 0.20, 0.27), sky, smoothstep(-0.12, 0.04, R.y));
      float fr = 0.03 + 0.32 * pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 5.0);
      sky *= 1.0 - uXmas * 0.85;
      col = mix(col, sky * (0.55 + 0.45 * sh0), fr);
      vec3 Hs = normalize(V + L);
      col += vec3(1.0, 0.97, 0.9) * pow(max(dot(n, Hs), 0.0), 90.0) * 0.9 * sh0 * (1.0 - uXmas * 0.8);
      float hy = vW.y;
      if (hy > -0.2 && hy < 1.6 && abs(n.y) < 0.75) {
        vec2 q = vec2(vW.x + vW.z, hy * 1.7) * 2.2;
        float w1 = sin(q.x * 1.3 + uT * 1.9 + sin(q.y * 1.7 - uT * 1.1) * 1.6);
        float w2 = sin(q.x * 0.9 - uT * 1.4 + q.y * 1.2 + sin(q.x * 2.1 + uT) * 1.2);
        float c = pow(abs(w1 * w2), 5.0) + pow(1.0 - abs(w1 + w2) * 0.5, 9.0) * 0.6;
        col += vec3(0.85, 0.92, 1.0) * c * 0.3 * (1.0 - smoothstep(0.1, 1.5, hy)) * smoothstep(-0.2, 0.05, hy) * (0.35 + 0.65 * sh0);
      }
    }
  }

  // Atmospheric distance fog with subtle warm sun-side horizon glow (modes 0, 1, 2)
  float fogF = smoothstep(uF.x, uF.y, camDist);
  float sunAmt = pow(max(dot(-V, L), 0.0), 5.0);
  vec3 fogCol = mix(uFC, mix(uFC, vec3(0.96, 0.88, 0.75), 0.42), sunAmt * (1.0 - uXmas));
  col = mix(col, fogCol, fogF);

  o = vec4(filmic(col), al);
}
`;

  function compileShader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      throw new Error('Shader compile error: ' + log);
    }
    return s;
  }

  function norm3(v, fallback) {
    if (!v) return fallback;
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  }

  function mesh(geo) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geo.d), gl.STATIC_DRAW);
    const stride = 44; // 11 floats * 4 bytes
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 2, gl.FLOAT, false, stride, 36);
    gl.bindVertexArray(null);
    return { vao, n: geo.d.length / 11, buf };
  }

  // Dynamic mesh (CPU-skinned models): same 11-float layout, refilled every frame
  function dynMesh(nVerts) {
    const ms = mesh({ d: new Float32Array(nVerts * 11) });
    gl.bindBuffer(gl.ARRAY_BUFFER, ms.buf);
    gl.bufferData(gl.ARRAY_BUFFER, nVerts * 44, gl.DYNAMIC_DRAW);
    return ms;
  }
  function updateMesh(ms, data, n) {
    gl.bindBuffer(gl.ARRAY_BUFFER, ms.buf);
    ms.n = n ?? data.length / 11;   // 0 empties it
    if (ms.n) gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, ms.n * 11);
  }
  // Albedo texture for mode 6 (drawn with bindModelTex before draw)
  function modelTex(img) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (anisoExt) gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    gl.activeTexture(gl.TEXTURE0);
    return t;
  }
  function bindModelTex(t) {
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.activeTexture(gl.TEXTURE0);
  }

  // The intro film's photographed sky (a modelTex): draw the dome with mode 12, and the water mirrors it.
  // turn: how far round it is turned, in full circles. Call it again before the water if other textures were bound since.
  function setPhotoSky(t, turn) {
    if (!gl) return;
    bindModelTex(t);
    gl.uniform2f(U.uSky, 1, turn);
  }

  function freeTex(t) { if (gl && t) gl.deleteTexture(t); }

  function setHole(r) {
    if (gl) gl.uniform1f(U.uHole, r || 0);
  }

  function freeMesh(ms) {
    if (!gl || !ms) return;
    if (ms.vao) gl.deleteVertexArray(ms.vao);
    if (ms.buf) gl.deleteBuffer(ms.buf);
  }

  // Streamed instancing: many small batches share ONE copy of a model's vertex buffer (no per-tile geometry copies)
  function instancedFrom(ms, instances) {
    if (!gl || !ms || !instances.length) return null;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, ms.buf);
    const stride = 44;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, stride, 36);
    const data = new Float32Array(instances.length * 8);
    let cx = 0, cz = 0;
    for (let i = 0; i < instances.length; i++) {
      const t = instances[i];
      data.set([t[0], t[1], t[2], t[3], t[4], t[5], t[6], t[7] || 0], i * 8);
      cx += t[0]; cz += t[2];
    }
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, ib);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(4, 1);
    gl.vertexAttribDivisor(5, 1);
    gl.bindVertexArray(null);
    return { ms: { vao, n: ms.n }, ib, list: [{ cx: cx / instances.length, cz: cz / instances.length, off: 0, n: instances.length }] };
  }

  function freeInstanced(obj) {
    if (!gl || !obj) return;
    gl.deleteVertexArray(obj.ms.vao);
    gl.deleteBuffer(obj.ib);
  }

  function buildInstanced(geo, instances, chunkSize = 40) {
    const ms = mesh(geo);
    const chunks = new Map();
    for (let i = 0; i < instances.length; i++) {
      const inst = instances[i];
      const key = Math.floor(inst[0] / chunkSize) + ',' + Math.floor(inst[2] / chunkSize);
      let arr = chunks.get(key);
      if (!arr) {
        arr = [];
        chunks.set(key, arr);
      }
      arr.push(inst);
    }

    const total = instances.length;
    const data = new Float32Array(total * 8);
    const list = [];
    let off = 0;

    for (const arr of chunks.values()) {
      let cx = 0, cz = 0;
      for (let i = 0; i < arr.length; i++) {
        const t = arr[i];
        cx += t[0];
        cz += t[2];
        const base = (off + i) * 8;
        data[base]     = t[0];
        data[base + 1] = t[1];
        data[base + 2] = t[2];
        data[base + 3] = t[3];
        data[base + 4] = t[4];
        data[base + 5] = t[5];
        data[base + 6] = t[6];
        data[base + 7] = t[7] || 0;
      }
      list.push({ cx: cx / arr.length, cz: cz / arr.length, off, n: arr.length });
      off += arr.length;
    }

    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, ib);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);

    gl.bindVertexArray(ms.vao);
    gl.enableVertexAttribArray(4);
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(4, 1);
    gl.vertexAttribDivisor(5, 1);
    gl.bindVertexArray(null);

    return { ms, ib, list };
  }

  function initParticles() {
    const g = new Geo();
    g.box(I, 1, 1, 1, [1, 1, 1]);
    partMesh = mesh(g);

    partIb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, partIb);
    gl.bufferData(gl.ARRAY_BUFFER, partBuf.byteLength, gl.DYNAMIC_DRAW);

    gl.bindVertexArray(partMesh.vao);
    gl.enableVertexAttribArray(4);
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(4, 1);
    gl.vertexAttribDivisor(5, 1);
    gl.bindVertexArray(null);

    pool.length = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      pool.push({
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        r: 1, g: 1, b: 1,
        size: 0.2, age: 0, life: 1, grav: 12,
        rot: 0, vrot: 0
      });
    }
    activeCount = 0;
  }

  const UNIFORMS = [
    'uVP', 'uM', 'uT', 'uSw', 'uFade', 'uTx',
    'uMd', 'uA', 'uL', 'uFC', 'uCam', 'uF', 'uEl',
    'uSpotPos', 'uSpotDir', 'uSpotOn',
    'uHole', 'uDiff', 'uNor', 'uShadowMap', 'uLightVP', 'uMatOn', 'uShadowOn', 'uShadowPass', 'uShadowTexel', 'uTone', 'uMt', 'uXmas', 'uChop', 'uRoom', 'uSky'
  ];
  function buildProgram(vsSrc, fsSrc, more = []) {
    const vs = compileShader(gl.VERTEX_SHADER, vsSrc), fs = compileShader(gl.FRAGMENT_SHADER, fsSrc);
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Program link error: ' + gl.getProgramInfoLog(p));
    const u = {};
    for (const n of [...UNIFORMS, ...more]) u[n] = gl.getUniformLocation(p, n);
    return { prog: p, U: u };
  }
  // Everything drawn from now on goes through this program: a variant, or with no argument the engine's own
  function useProgram(p = base) { U = p.U; gl.useProgram(p.prog); }
  // The engine's shaders with code put in at their marks, see src/ultra.js
  function shaderVariant(parts, more) {
    const fill = src => src.replace(/\/\*ULTRA:(\w+)\*\//g, (mark, name) => parts[name] ?? mark);
    const v = buildProgram(fill(VS), fill(FS), more);
    gl.useProgram(v.prog);
    for (const [n, unit] of [['uTx', 0], ['uShadowMap', 1], ['uDiff', 2], ['uNor', 3], ['uMt', 6]]) gl.uniform1i(v.U[n], unit);
    useProgram();
    return v;
  }

  let ctxLost = false;
  const ctxCbs = { lost: [], restored: [] };

  function init(cv) {
    canvas = cv;
    // alpha: false, or the page's background shines through wherever something see-through is drawn
    gl = cv.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' });
    if (!gl) return { gl: null, ok: false };

    // Phones can take the GPU back (the tab was in the background, or memory ran low). Every mesh, texture and
    // shader is then gone. preventDefault() lets the browser give a new context back later; game.js reacts.
    cv.addEventListener('webglcontextlost', e => {
      e.preventDefault();
      ctxLost = true;
      for (const fn of ctxCbs.lost) { try { fn(); } catch (err) { console.warn('[ENG] context lost', err); } }
    }, false);
    cv.addEventListener('webglcontextrestored', () => {
      for (const fn of ctxCbs.restored) { try { fn(); } catch (err) { console.warn('[ENG] context restored', err); } }
    }, false);

    try {
      base = buildProgram(VS, FS);
    } catch (err) {
      console.error(err);
      gl = null;
      return { gl: null, ok: false };
    }
    useProgram(base);

    anisoExt =
      gl.getExtension('EXT_texture_filter_anisotropic') ||
      gl.getExtension('MOZ_EXT_texture_filter_anisotropic') ||
      gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');

    // Default 1x1 white texture on TEXTURE0
    biomeTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, biomeTex);
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0,
      gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255])
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(U.uTx, 0);
    gl.uniform1i(U.uMt, 6);

    initParticles();
    {
      const q = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1], d = [];
      for (let i = 0; i < 6; i++) d.push(q[i * 2], q[i * 2 + 1], 0, 0, 0, 1, 1, 1, 1, 0, 0);
      glowMesh = mesh({ d });
      glowIb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, glowIb);
      gl.bufferData(gl.ARRAY_BUFFER, glowBuf.byteLength, gl.DYNAMIC_DRAW);
      gl.bindVertexArray(glowMesh.vao);
      gl.enableVertexAttribArray(4); gl.enableVertexAttribArray(5);
      gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 0);
      gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, 16);
      gl.vertexAttribDivisor(4, 1); gl.vertexAttribDivisor(5, 1);
      gl.bindVertexArray(null);
    }
    initRealistic();

    return { gl, ok: true };
  }

  // ---------- Realistic mode: texture arrays, shadow map, quality ----------
  // All uploads go through a spare unit so they never disturb the biome map bound on unit 0
  function scratchUnit() { gl.activeTexture(gl.TEXTURE7); }

  function depthTex(size) {
    scratchUnit();
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    return t;
  }

  function flatArray(rgba) {
    scratchUnit();
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.activeTexture(gl.TEXTURE0);
    return t;
  }

  function initRealistic() {
    dummyDepth = depthTex(1);
    diffArr = flatArray([128, 128, 128, 255]);
    norArr = flatArray([128, 128, 255, 255]);
    bindRealisticUnits(false);
    gl.uniform1i(U.uShadowMap, 1);
    gl.uniform1i(U.uDiff, 2);
    gl.uniform1i(U.uNor, 3);
    gl.uniform1f(U.uMatOn, 0);
    gl.uniform1f(U.uShadowOn, 0);
    gl.uniform1f(U.uShadowPass, 0);
    gl.uniform1f(U.uTone, 0);
    gl.activeTexture(gl.TEXTURE0);
  }

  function bindRealisticUnits(withShadow) {
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, withShadow && shadowTex ? shadowTex : dummyDepth);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, diffArr);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, norArr);
    gl.activeTexture(gl.TEXTURE0);
  }

  function setupShadows(size) {
    if (shadowFBO) { gl.deleteFramebuffer(shadowFBO); gl.deleteTexture(shadowTex); shadowFBO = null; shadowTex = null; }
    shadowSize = 0;
    if (!size) return;
    shadowTex = depthTex(size);
    shadowFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFBO);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
    const okFB = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!okFB) { gl.deleteFramebuffer(shadowFBO); gl.deleteTexture(shadowTex); shadowFBO = null; shadowTex = null; return; }
    shadowSize = size;
  }

  function loadImage(url) {
    return new Promise(res => {
      const im = new Image(); im.crossOrigin = 'anonymous';
      im.onload = () => res(im);
      im.onerror = () => res(null);
      im.src = url;
    });
  }

  async function loadArray(suffix, size, fallback, onProgress) {
    const levels = Math.floor(Math.log2(size)) + 1;
    scratchUnit();
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA8, size, size, MAT_FILES.length);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const cx = c.getContext('2d');
    for (let i = 0; i < MAT_FILES.length; i++) {
      const im = await loadImage('assets/textures/' + MAT_FILES[i] + suffix);
      if (im) cx.drawImage(im, 0, 0, size, size);
      else { cx.fillStyle = fallback; cx.fillRect(0, 0, size, size); }
      scratchUnit();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, c);
      if (onProgress) onProgress();
    }
    scratchUnit();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    if (anisoExt) {
      const maxAniso = gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1;
      gl.texParameterf(gl.TEXTURE_2D_ARRAY, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxAniso));
    }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    gl.activeTexture(gl.TEXTURE0);
    return t;
  }

  let matLoading = null;
  // quality: 'high' (photo textures + sun shadows + filmic grading) or 'low' (original stylised look)
  async function setQuality(q, opts = {}) {
    if (!gl) return;
    quality = q === 'low' ? 'low' : 'high';
    const mobile = !!opts.mobile;
    if (quality === 'low') {
      matOn = 0; shadowOn = 0;
      setupShadows(0);
      return;
    }
    setupShadows(mobile ? 1024 : 2048);
    shadowOn = shadowSize ? 1 : 0;
    if (!matLoading) {
      const size = mobile ? 512 : 1024;
      let done = 0;
      const total = MAT_FILES.length * 2;
      const prog = () => { done++; if (opts.onProgress) opts.onProgress(done / total); };
      matLoading = Promise.all([
        loadArray('_diff.jpg', size, '#808080', prog),
        loadArray('_nor.jpg', size, '#8080ff', prog)
      ]).then(([d, n]) => { diffArr = d; norArr = n; });
    }
    await matLoading;
    if (quality === 'high') matOn = 1;
  }

  function shadowsEnabled() {
    return !!(gl && shadowOn && shadowFBO);
  }

  // Render shadow casters from the sun into the depth map, centred on `center` (the elk).
  // map: another shadow map to draw into, { fbo, size, radius }. Its matrix is left in map.vp.
  function beginShadow(center, sun, map = null) {
    if (!shadowsEnabled()) return false;
    const L = norm3(sun, DEFAULT_SUN);
    const R = shadowReach = map ? map.radius : SHADOW_RADIUS;
    const size = map ? map.size : shadowSize;
    const back = Math.max(220, R * 1.4);
    const view = M4.look([center[0] + L[0] * back, center[1] + L[1] * back, center[2] + L[2] * back], center, [0, 1, 0]);
    const proj = M4.ortho(-R, R, -R, R, 20, back * 2 + 40);
    let vp = M4.mul(proj, view);
    // Snap to whole shadow texels so shadows don't shimmer while the camera moves
    const o = tp(vp, [0, 0, 0]);
    const half = size / 2;
    proj[12] += (Math.round(o[0] * half) - o[0] * half) / half;
    proj[13] += (Math.round(o[1] * half) - o[1] * half) / half;
    vp = M4.mul(proj, view);
    if (map) map.vp = vp; else lightVP = vp;
    shadowCenter = center;
    inShadowPass = true;
    bindRealisticUnits(false);
    gl.bindFramebuffer(gl.FRAMEBUFFER, map ? map.fbo : shadowFBO);
    gl.viewport(0, 0, size, size);
    gl.colorMask(false, false, false, false);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(2.0, 3.0);
    gl.uniformMatrix4fv(U.uVP, false, vp);
    gl.uniform1f(U.uShadowPass, 1);
    gl.uniform1f(U.uSw, 0);
    gl.uniform1f(U.uFade, 0);
    return true;
  }

  function endShadow() {
    if (!inShadowPass) return;
    inShadowPass = false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.colorMask(true, true, true, true);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.enable(gl.CULL_FACE);
    gl.uniform1f(U.uShadowPass, 0);
  }

  const setShadowSize = size => { if (gl && size !== shadowSize) setupShadows(size); };

  function setBiomeTexture(img) {
    if (!gl || !biomeTex || !img) return;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, biomeTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (anisoExt) {
      const maxAniso = gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1;
      gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxAniso));
    }
    gl.uniform1i(U.uTx, 0);
  }

  // opts.fbo: draw there and not on the page. opts.mirror: the world as the lake at y = 0 mirrors it (needs opts.fbo).
  function beginFrame(w, h, eye, tgt, T, opts = {}) {
    if (!gl) return;
    const cw = Math.max(1, w | 0);
    const ch = Math.max(1, h | 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, opts.fbo || null);
    gl.frontFace(opts.mirror ? gl.CW : gl.CCW);
    if (opts.mirror) eye = [eye[0], -eye[1], eye[2]];
    else if (!opts.fbo && (canvas.width !== cw || canvas.height !== ch)) {
      canvas.width = cw;
      canvas.height = ch;
    }

    let fogColor = opts.fogColor || DEFAULT_FOG;
    if (xmas > 0) fogColor = fogColor.map((c, i) => c + ([0.035, 0.045, 0.075][i] - c) * xmas);
    glowN = 0;
    const fogNear = opts.fogNear !== undefined ? opts.fogNear : 110;
    const fogFar = opts.fogFar !== undefined ? opts.fogFar : 310;
    const sunDir = norm3(opts.sunDir, DEFAULT_SUN);
    const elkPos = opts.elkPos || tgt;
    const spotPos = opts.spotPos || [0, 100, 0];
    const spotDir = norm3(opts.spotDir, [0, -1, 0]);
    const spotOn = typeof opts.spotOn === 'number' ? opts.spotOn : (opts.spotOn ? 1 : 0);
    const fov = opts.fov !== undefined ? opts.fov : 1.05;

    gl.viewport(0, 0, cw, ch);
    gl.depthMask(true);
    gl.clearColor(fogColor[0], fogColor[1], fogColor[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.disable(gl.BLEND);

    let vp = M4.mul(M4.persp(fov, cw / ch, 0.3, 3600), M4.look(opts.mirror ? [eye[0], -eye[1], eye[2]] : eye, tgt, [0, 1, 0]));
    if (opts.mirror) vp = M4.mul(vp, M4.S(1, -1, 1));
    lastVP = vp;
    gl.uniformMatrix4fv(U.uVP, false, vp);
    gl.uniform3fv(U.uCam, eye);
    gl.uniform3fv(U.uFC, fogColor);
    gl.uniform2f(U.uF, fogNear, fogFar);
    gl.uniform1f(U.uT, T);
    gl.uniform3fv(U.uL, sunDir);
    gl.uniform3fv(U.uEl, elkPos);
    gl.uniform3fv(U.uSpotPos, spotPos);
    gl.uniform3fv(U.uSpotDir, spotDir);
    gl.uniform1f(U.uSpotOn, spotOn);
    gl.uniform1i(U.uTx, 0);
    gl.uniform1f(U.uSw, 0);
    gl.uniform1f(U.uFade, 0);
    const useShadow = shadowsEnabled();
    bindRealisticUnits(useShadow);
    gl.uniform1f(U.uShadowPass, 0);
    gl.uniform1f(U.uShadowOn, useShadow ? 1 : 0);
    gl.uniform1f(U.uShadowTexel, shadowSize ? 1 / shadowSize : 0);
    gl.uniformMatrix4fv(U.uLightVP, false, lightVP);
    gl.uniform1f(U.uMatOn, matOn);
    gl.uniform1f(U.uTone, quality === 'high' ? 1 : 0);
    gl.uniform1f(U.uXmas, xmas);
    gl.uniform1f(U.uChop, chop);
    gl.uniform1f(U.uRoom, room);
    gl.uniform2f(U.uSky, 0, 0);
  }

  // Queue a glow sprite (world position, radius, colour) for this frame; skipped while rendering shadows
  function glow(x, y, z, r, cr, cg, cb) {
    if (inShadowPass || glowN >= GLOW_MAX) return;
    if (seeThrough && Math.hypot(x - seeThrough[0], z - seeThrough[2]) < 12) return;   // a lamp on the house that is cut away
    const o = glowN++ * 8;
    glowBuf[o] = x; glowBuf[o + 1] = y; glowBuf[o + 2] = z; glowBuf[o + 3] = r;
    glowBuf[o + 4] = cr; glowBuf[o + 5] = cg; glowBuf[o + 6] = cb; glowBuf[o + 7] = 0;
  }
  // Draw every queued glow additively on top of the finished scene (depth-tested, no depth write).
  // With below, only those lower than that height: called before the lake is drawn, which then dims them.
  function flushGlow(below = Infinity) {
    if (!gl || inShadowPass) { glowN = 0; return; }
    const all = glowN;
    let n = 0;
    for (let i = 0; i < all; i++) if (glowBuf[i * 8 + 1] < below) {   // move them to the front of the queue
      if (i !== n) for (let k = 0; k < 8; k++) { const a = i * 8 + k, b = n * 8 + k, t = glowBuf[a]; glowBuf[a] = glowBuf[b]; glowBuf[b] = t; }
      n++;
    }
    if (!n) return;
    glowN = n;
    gl.bindVertexArray(glowMesh.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, glowIb);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, glowBuf.subarray(0, glowN * 8));
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.disable(gl.CULL_FACE);
    gl.uniformMatrix4fv(U.uM, false, I);
    gl.uniform1i(U.uMd, 9); gl.uniform1f(U.uA, 1); gl.uniform1f(U.uSw, 0); gl.uniform1f(U.uFade, 0);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, glowN);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND); gl.depthMask(true); gl.enable(gl.CULL_FACE);
    glowBuf.copyWithin(0, n * 8, all * 8);
    glowN = all - n;
  }

  // While this is on, houses are cut away between the camera and the elk: eye is where the camera is, inside one
  let seeThrough = null;
  function setSeeThrough(eye) { seeThrough = eye || null; }

  function draw(ms, M, md = 0, a = 1, tint = [1, 1, 1]) {
    if (!gl || !ms || !ms.n) return;
    if (inShadowPass && ((md >= 2 && md !== 6 && md !== 7 && md !== 10 && md !== 11) || a < 0.99)) return; // water, sky, blobs, glows and see-through things cast no shadow
    gl.bindVertexArray(ms.vao);
    gl.vertexAttrib4f(4, 0, 0, 0, 1);
    gl.vertexAttrib4f(5, tint[0], tint[1], tint[2], 0);
    gl.uniformMatrix4fv(U.uM, false, M || I);
    gl.uniform1i(U.uMd, md);
    gl.uniform1f(U.uA, a);
    gl.uniform1f(U.uSw, 0);
    gl.uniform1f(U.uFade, seeThrough && !inShadowPass ? 2 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, ms.n);
  }

  function drawInstanced(instObj, eye, fwdX, fwdZ, maxDist = 260, sway = 0, fadeCam = false) {
    if (!gl || !instObj || !instObj.list || instObj.list.length === 0) return;
    const ms = instObj.ms;
    gl.bindVertexArray(ms.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, instObj.ib);
    gl.uniformMatrix4fv(U.uM, false, I);
    gl.uniform1i(U.uMd, 0);
    gl.uniform1f(U.uA, 1);
    gl.uniform1f(U.uSw, sway);
    gl.uniform1f(U.uFade, fadeCam && !inShadowPass ? 1 : 0);

    const list = instObj.list;
    const ex = inShadowPass ? shadowCenter[0] : eye[0], ez = inShadowPass ? shadowCenter[2] : eye[2];
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const dx = c.cx - ex;
      const dz = c.cz - ez;
      const d = Math.hypot(dx, dz);
      if (inShadowPass) { if (d > shadowReach * 1.45 + 30) continue; }
      else if (d > maxDist || (d > 65 && (dx * fwdX + dz * fwdZ) / d < 0.02)) continue;
      gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, c.off * 32);
      gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, c.off * 32 + 16);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, ms.n, c.n);
    }

    gl.bindVertexArray(null);
    gl.uniform1f(U.uSw, 0);
    gl.uniform1f(U.uFade, 0);
  }

  function setBlend(enabled, additive = false, depthWrite = true) {
    if (!gl || inShadowPass) return;
    if (enabled) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    } else {
      gl.disable(gl.BLEND);
    }
    gl.depthMask(depthWrite);
  }

  function setCull(enabled) {
    if (!gl || inShadowPass) return;
    if (enabled) gl.enable(gl.CULL_FACE);
    else gl.disable(gl.CULL_FACE);
  }

  function setFog(near, far) {
    if (!gl || !U.uF) return;
    gl.uniform2f(U.uF, near, far);
  }

  const particles = {
    spawn(x, y, z, vx, vy, vz, col, size = 0.2, life = 0.7, grav = 12) {
      if (!pool.length) return;
      let idx = activeCount;
      if (idx >= MAX_PARTICLES) {
        idx = Math.floor(Math.random() * MAX_PARTICLES);
      } else {
        activeCount++;
      }
      const p = pool[idx];
      p.x = x; p.y = y; p.z = z;
      p.vx = vx; p.vy = vy; p.vz = vz;
      p.r = col[0]; p.g = col[1]; p.b = col[2];
      p.size = size;
      p.age = 0;
      p.life = Math.max(0.05, life);
      p.grav = grav;
      p.rot = Math.random() * Math.PI * 2;
      p.vrot = (Math.random() - 0.5) * 9;
    },

    burst(x, y, z, count, col, speed = 4, size = 0.22, life = 0.65, grav = 12) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const elev = (Math.random() * 0.75 + 0.15) * Math.PI * 0.5;
        const sp = speed * (0.45 + Math.random() * 0.85);
        const h = Math.cos(elev) * sp;
        const vx = Math.cos(a) * h;
        const vy = Math.sin(elev) * sp;
        const vz = Math.sin(a) * h;
        const jitter = 0.85 + Math.random() * 0.3;
        const c = [
          Math.min(1, col[0] * jitter),
          Math.min(1, col[1] * jitter),
          Math.min(1, col[2] * jitter)
        ];
        particles.spawn(
          x + (Math.random() - 0.5) * 0.25,
          y + Math.random() * 0.2,
          z + (Math.random() - 0.5) * 0.25,
          vx, vy, vz, c,
          size * (0.75 + Math.random() * 0.55),
          life * (0.7 + Math.random() * 0.6),
          grav
        );
      }
    },

    update(dt) {
      const drag = Math.max(0, 1 - dt * 1.4);
      let i = 0;
      while (i < activeCount) {
        const p = pool[i];
        p.age += dt;
        if (p.age >= p.life) {
          activeCount--;
          const tmp = pool[i];
          pool[i] = pool[activeCount];
          pool[activeCount] = tmp;
          continue;
        }
        p.vy -= p.grav * dt;
        p.vx *= drag;
        p.vz *= drag;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.rot += p.vrot * dt;
        i++;
      }
    },

    draw() {
      if (!gl || !partMesh || activeCount === 0) return;
      for (let i = 0; i < activeCount; i++) {
        const p = pool[i];
        const t = p.age / p.life;
        const sc = p.size * (1 - t * t);
        const base = i * 8;
        partBuf[base]     = p.x;
        partBuf[base + 1] = p.y;
        partBuf[base + 2] = p.z;
        partBuf[base + 3] = sc;
        partBuf[base + 4] = p.r;
        partBuf[base + 5] = p.g;
        partBuf[base + 6] = p.b;
        partBuf[base + 7] = p.rot;
      }

      gl.bindVertexArray(partMesh.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, partIb);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, partBuf.subarray(0, activeCount * 8));
      gl.uniformMatrix4fv(U.uM, false, I);
      gl.uniform1i(U.uMd, 0);
      gl.uniform1f(U.uA, 1);
      gl.uniform1f(U.uSw, 0);
      gl.uniform1f(U.uFade, 0);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, partMesh.n, activeCount);
      gl.bindVertexArray(null);
    }
  };

  let lastVP = null;   // the last frame's view-projection, for placing HTML labels over the 3D world
  return {
    getVP: () => lastVP,
    init,
    // WebGL context loss: contextLost() is true from the moment the GPU is taken away
    contextLost: () => ctxLost,
    onContextLost: fn => ctxCbs.lost.push(fn),
    onContextRestored: fn => ctxCbs.restored.push(fn),
    mesh,
    buildInstanced,
    setBiomeTexture,
    beginFrame,
    draw,
    drawInstanced,
    setBlend,
    setCull,
    setFog,
    particles,
    MAT,
    freeMesh,
    freeTex,
    setPhotoSky,
    setHole,
    setSeeThrough,
    dynMesh,
    updateMesh,
    modelTex,
    bindModelTex,
    instancedFrom,
    freeInstanced,
    setQuality,
    shaderVariant,
    useProgram,
    setShadowSize,
    get shadowSize() { return shadowSize; },
    get lightVP() { return lightVP; },
    shadowsEnabled,
    beginShadow,
    endShadow,
    getQuality: () => quality,
    glow,
    flushGlow,
    setXmas(v) { xmas = v ? 1 : 0; },
    // change how much of the Christmas night applies to what is drawn next (e.g. floodlit ships); restore with xmasNow(null)
    xmasNow(v) { if (gl && !inShadowPass) gl.uniform1f(U.uXmas, v == null ? xmas : v); },
    setRoom(v) { room = v ? 1 : 0; },
    setChop(v, snap) { chop = snap ? v : chop + (Math.max(0, Math.min(1, v)) - chop) * 0.03; },
    get xmas() { return xmas > 0; }
  };
})();
