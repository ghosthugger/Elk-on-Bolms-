// The shaders of Ultra graphics (src/ultra.js).
// PARTS go into the marks /*ULTRA:name*/ in the engine's own shaders, so Ultra shares one copy of everything else with
// Realistic. POST are the passes over the finished picture: shading in corners, mist with sunbeams, bloom and colour.
const ULTRA_SHADERS = (() => {
  // a fine even grain, to hide that there are few samples
  const NOISE = `
float pixelNoise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

  const PARTS = {
    // ---------- vertex shader ----------
    vdecl: `
uniform vec4 uLod;   // x: 0 nothing, 1 detailed tree, 2 tree picture, 3 ground cover; y: the distance where it changes
uniform vec3 uL;
uniform float uShadowPass;
out float vLod;
`,
    vmove: `
  vLod = 0.0;
  if (uLod.x > 0.5) {
    float dc = distance(iP.xz, uCam.xz);
    float beyond = smoothstep(uLod.y - 9.0, uLod.y, dc);
    if (uLod.x < 1.5) vLod = beyond;
    else if (uLod.x < 2.5) {
      // a flat picture of the tree, turned towards the camera (or towards the sun, for its shadow)
      vLod = 1.0 - beyond;
      vec3 f = uShadowPass > 0.5 ? -uL : vec3(iP.x - uCam.x, 0.0, iP.z - uCam.z);
      f = normalize(vec3(f.x, 0.0, f.z) + vec3(1e-4, 0.0, 0.0));
      vec3 r = vec3(-f.z, 0.0, f.x);
      p = (r * aP.x + vec3(0.0, aP.y, 0.0)) * iP.w;
      n = r * aN.x + vec3(0.0, aN.y, 0.0) - f * aN.z;
    } else {
      p *= 1.0 - smoothstep(uLod.y * 0.72, uLod.y, dc);
      // the elk wades through it
      vec2 away = iP.xz - uEl.xz;
      float l = length(away), push = (1.0 - smoothstep(0.25, 1.3, l)) * step(abs(iP.y - uEl.y + 2.0), 2.5);
      p.xz += away / max(l, 0.05) * push * p.y * 0.8;
      p.y *= 1.0 - 0.6 * push;
    }
    if (vLod > 0.999) {
      vW = vN = vC = vO = vec3(0.0); vU = vec2(0.0);
      gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
      return;
    }
  }
`,

    // ---------- fragment shader ----------
    decl: NOISE + `
uniform sampler2DShadow uShadowFar;
uniform mat4 uFarVP;
uniform float uFarOn;
in float vLod;
uniform vec4 uLod;
uniform sampler2D uLeaf, uTree, uMirror, uDepth;
uniform float uClip;       // 1 while drawing the mirror image: nothing below the lake is in it
uniform float uAlbedo;     // 1 while the pictures of the trees are taken: colour without light
uniform vec3 uScreen;      // the picture's width and height, and 1 when there is a mirror image

float ultraShadow(vec3 wp, vec3 nrm) {
  if (uLod.x > 1.5 && uLod.x < 2.5) wp += uL * 3.4;   // a flat tree must not stand in its own flat shadow
  float turn = pixelNoise(gl_FragCoord.xy) * 6.2831853;
  int taps = uLod.x > 0.5 ? 3 : 8;   // among leaves and grass nobody sees the grain
  vec3 sp = (uLightVP * vec4(wp + nrm * 0.05, 1.0)).xyz * 0.5 + 0.5;
  float inside = smoothstep(0.0, 0.08, min(min(sp.x, sp.y), min(1.0 - sp.x, 1.0 - sp.y)));
  float near = 1.0, far = 1.0;
  if (inside > 0.0) {
    near = 0.0;
    for (int i = 0; i < taps; i++) {
      float a = turn + float(i) * 2.3999632, r = sqrt((float(i) + 0.5) / float(taps)) * 0.00055;
      near += textureLod(uShadowMap, vec3(sp.xy + vec2(cos(a), sin(a)) * r, sp.z - 0.0003), 0.0);
    }
    near /= float(taps);
  }
  if (inside < 1.0 && uFarOn > 0.5) {
    vec3 fp = (uFarVP * vec4(wp + nrm * 0.3, 1.0)).xyz * 0.5 + 0.5;
    float e = smoothstep(0.0, 0.05, min(min(fp.x, fp.y), min(1.0 - fp.x, 1.0 - fp.y)));
    if (e > 0.0) {
      far = 0.0;
      for (int i = 0; i < 4; i++) {
        float a = turn + float(i) * 1.5707963;
        far += textureLod(uShadowFar, vec3(fp.xy + vec2(cos(a), sin(a)) * 0.0007, fp.z - 0.0012), 0.0);
      }
      far = mix(1.0, far * 0.25, e);
    }
  }
  return mix(far, near, inside);
}

float cloudNoise(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * vnoise(p); p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.07 + 11.3; a *= 0.5; }
  return v;
}

// a summer evening on Bolmen, in every direction; also what the water mirrors where there is no mirror image
vec3 eveningSky(vec3 d, vec3 L, bool clouds) {
  float up = max(d.y, 0.0), s = max(dot(d, L), 0.0);
  float toSun = pow(max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-5), normalize(vec3(L.x, 0.0, L.z))) * 0.5 + 0.5, 0.0), 2.0);
  vec3 horizon = mix(vec3(0.78, 0.92, 1.08), vec3(1.70, 1.25, 0.82), toSun);
  vec3 c = mix(horizon, vec3(0.36, 0.66, 1.15), 1.0 - exp(-up * 4.0));
  c = mix(c, vec3(0.13, 0.33, 0.80), 1.0 - exp(-up * 1.3));
  c += vec3(1.0, 0.66, 0.34) * (pow(s, 6.0) * 0.30 + pow(s, 48.0) * 0.6);
  if (clouds && d.y > 0.01) {
    vec2 q = d.xz / (d.y + 0.12) * 0.62 + vec2(uT * 0.004, uT * 0.002);
    float dens = cloudNoise(q), lit = cloudNoise(q + L.xz * 0.16);
    float cov = smoothstep(0.50, 0.78, dens) * smoothstep(0.01, 0.16, d.y);
    vec3 cl = mix(vec3(0.86, 0.90, 1.00), vec3(2.10, 1.78, 1.42), clamp(0.55 + (dens - lit) * 3.2, 0.0, 1.0));
    cl += vec3(1.0, 0.62, 0.30) * pow(s, 8.0) * 0.8;
    c = mix(c, cl, cov * 0.86);
    c += vec3(9.0, 7.2, 5.0) * smoothstep(0.99955, 0.99985, s) * (1.0 - cov);
  }
  return c;
}
`,
    cut: `
  if (uClip > 0.5 && vW.y < -0.02) discard;
  if (uLod.x > 0.5 && uLod.x < 2.5) {
    float b = bayer4x4(gl_FragCoord.xy);
    if (uLod.x < 1.5 ? b < vLod : b >= 1.0 - vLod) discard;
  }
  vec4 leaf = vec4(1.0);
  bool isLeaf = uMd == 0 && vU.x > 19.5;
  if (isLeaf) {
    if (vU.x > 29.5) leaf = texture(uTree, vec2((vU.x - 30.0) * 0.25, vU.y));
    else {
      vec2 uv = vec2((vU.x - 20.0) * 0.25, vU.y * 0.5);
      leaf = texture(uLeaf, uv);
      // far away the small pictures of the texture are thin: keep the crown as dense as it is up close
      vec2 px = uv * vec2(textureSize(uLeaf, 0));
      leaf.a *= 1.0 + max(0.5 * log2(max(dot(dFdx(px), dFdx(px)), dot(dFdy(px), dFdy(px)))), 0.0) * 0.28;
    }
    if (leaf.a < (uShadowPass > 0.5 || uClip > 0.5 || uAlbedo > 0.5 ? 0.45 : 0.12)) discard;
  }
  // twigs right in front of the camera would fill the picture
  if (isLeaf && uFade > 0.5 && smoothstep(1.5, 5.5, distance(vW, uCam)) < bayer4x4(gl_FragCoord.xy)) discard;
  if (uAlbedo > 0.5) {
    // the inside of the crown is darker, the bark keeps its own colour
    o = vec4(isLeaf ? vC * leaf.rgb : vC * 0.62, 1.0);
    return;
  }
`,
    lawn: ` + through * shG`,
    shadow: `  return ultraShadow(wp, nrm);`,
    tone: `  return max(c, 0.0);   // the last pass does it for the whole picture`,
    emissive: `
    o = vec4(pow(vC, vec3(1.7)) * 1.8, uA);   // the last pass brightens the middle tones, so lamps and signs keep their colour
    return;
`,
    sky: `
    if (uXmas < 0.5) {
      o = vec4(mix(uFC, eveningSky(-V, L, true), smoothstep(-0.03, 0.05, -V.y)), 1.0);
      return;
    }
`,
    // the intro film's photographed sky is a finished picture: undo what the last pass will do to it
    photo: `
    vec3 y = min(sky, 0.97);
    sky = (0.59 * y - 0.03 + sqrt((0.03 - 0.59 * y) * (0.03 - 0.59 * y) + 4.0 * 0.14 * y * (2.51 - 2.43 * y))) / (2.0 * (2.51 - 2.43 * y)) / 0.86;
`,
    light: `
  if (isLeaf || (uMd == 0 && vU.y < -0.5 && vU.x > 12.9 && vU.x < 13.1)) {
    // leaves and blades have two sides but one light
    n = normalize(vN); n.y = abs(n.y);
    snowUp = uXmas * smoothstep(0.35, 0.8, n.y) * (isLeaf ? 0.8 : clamp(-0.4 - vU.y, 0.0, 1.0));
    hemi = mix(vec3(0.05, 0.055, 0.08), vec3(0.11, 0.13, 0.21), n.y * 0.5 + 0.5);
  }
  sunCol = mix(vec3(2.55, 2.05, 1.42), vec3(0.36, 0.44, 0.68), uXmas);
  hemi = mix(mix(vec3(0.24, 0.25, 0.20), vec3(0.66, 0.76, 0.96), n.y * 0.5 + 0.5) * 1.9, hemi, uXmas);

  if (uMd == 2) {
    // Lake Bolmen: many small wind waves, calm streaks, the mirror image of the shore, and brown humic water that is
    // clear at the edge
    vec2 wp = vW.xz;
    float calm = smoothstep(0.30, 0.68, vnoise(wp * vec2(0.021, 0.034) + vec2(uT * 0.02, uT * 0.013)));
    float lift = mix(0.35, 1.0, calm) * (1.0 + uChop * 3.5);
    vec2 g = vec2(0.0);
    float f = 0.55, a = 0.052, turn = 0.0;
    for (int i = 0; i < 13; i++) {
      float seen = 1.0 - smoothstep(0.35, 1.5, f * camDist * 0.0042);
      if (seen <= 0.0) break;
      vec2 d = vec2(cos(turn), sin(turn));
      float x = dot(d, wp + g * 1.4) * f + uT * (0.75 + 1.05 * sqrt(f)) + float(i) * 7.3;
      g -= d * exp(sin(x) - 1.0) * cos(x) * a * seen;
      f *= 1.33; turn += 2.39996 + 0.37 * float(i & 1); a *= 0.93;
    }
    g *= lift;
    vec3 nn = normalize(vec3(g.x, 1.0, g.y));
    float cosv = max(dot(V, nn), 0.02);
    // the many waves too small to see far away still tilt the water, so it never becomes a perfect mirror
    float F = 0.02 + 0.98 * pow(1.0 - max(cosv, 0.02 + 0.05 * lift), 5.0);
    vec3 R = reflect(-V, nn);
    R.y = abs(R.y) + 0.01;
    vec3 mirrored = uXmas > 0.5 ? mix(uFC, vec3(0.02, 0.028, 0.06), pow(R.y, 0.5)) : eveningSky(normalize(R), L, false);
    vec2 uv = gl_FragCoord.xy / uScreen.xy;
    if (uScreen.z > 0.5 && vW.y < 0.2) {
      vec2 fw = normalize(-V.xz + 1e-5);
      vec2 shift = vec2(dot(g, vec2(-fw.y, fw.x)) * 0.55, dot(g, fw) * 0.9);
      float blur = clamp(log2(1.0 + camDist * 0.03) * lift, 0.0, 3.0);
      mirrored = textureLod(uMirror, clamp(uv + shift, vec2(0.002), vec2(0.998)), blur).rgb;
    }
    // how deep it is here, from what was drawn behind the surface
    float zb = textureLod(uDepth, uv, 0.0).r, zw = gl_FragCoord.z;
    float back = 2160.0 / (3600.3 - (2.0 * zb - 1.0) * 3599.7), here = 2160.0 / (3600.3 - (2.0 * zw - 1.0) * 3599.7);
    float deep = max(back - here, 0.0) * mix(V.y, 1.0, 0.25);
    float clear = exp(-deep * 1.15);
    float sun = shadowAt(vW, vec3(0.0, 1.0, 0.0));
    vec3 body = mix(vec3(0.052, 0.058, 0.034), vec3(0.020, 0.036, 0.036), 1.0 - exp(-deep * 0.35));
    body *= hemi.b * 0.9 + sunCol.g * max(L.y, 0.0) * 0.5 * sun;
    vec3 H = normalize(V + L);
    float rough = mix(420.0, 90.0, clamp(camDist / 220.0 + uChop * 0.5, 0.0, 1.0));
    vec3 glint = sunCol * pow(max(dot(nn, H), 0.0), rough) * rough * 0.011 * F * 5.0 * sun * (1.0 - uXmas * 0.7);
    float foam = smoothstep(0.62, 0.95, vnoise(wp * 2.6 + vec2(uT * 0.3, -uT * 0.2)) * 0.6 + vnoise(wp * 7.0 - uT * 0.25) * 0.4 + uChop * 0.12)
               * (uChop * 0.6 + 0.5 * (1.0 - smoothstep(0.02, 0.22, deep))) * (1.0 - smoothstep(60.0, 160.0, camDist));
    float cover = 1.0 - (1.0 - F) * clear;
    vec3 c = mirrored * F + body * (1.0 - F) * (1.0 - clear) + glint + (evalSpotlight(vW, nn) * 0.3 + xmasGlow(vW, nn) * 0.2) * (1.0 - clear);
    c = mix(c / max(cover, 0.02), hemi * 0.8 + sunCol * 0.25 * sun, foam);
    cover = max(cover, foam);
    float fg = smoothstep(uF.x, uF.y, camDist);
    o = vec4(mix(c, uFC, fg), mix(cover, 1.0, fg) * uA);
    return;
  }
`,
    fleck: `flwMask = 0.0;`,   // real flowers grow here instead
    // meadows are grass all the way: let the sun into them as into the blades, so that nobody sees where those end
    ground: `
    float meadow = w.r * (1.0 - shore) * (1.0 - rockMask);
    ndl = mix(ndl, ndl * 0.8 + 0.2, meadow);
    surf *= mix(vec3(1.0), vec3(0.90, 0.75, 0.80), meadow);
    vec3 through = surf * vec3(1.20, 1.15, 0.40) * sunCol * 0.55 * (0.08 + 0.45 * pow(max(dot(-V, L), 0.0), 4.0)) * meadow * (1.0 - uXmas);
`,
    // ends in "else", in front of the engine's own list of materials
    leaf: `
    if (isLeaf) {
      n = normalize(vN);
      bool bark = vU.x > 21.99 && vU.x < 23.01 && vU.y > 0.999;
      al = clamp((leaf.a - 0.5) / max(fwidth(leaf.a), 0.08) + 0.5, 0.0, 1.0);
      base = vC * leaf.rgb * (vU.x > 29.5 ? 1.0 : 1.35);
      if (bark) { al = 1.0; ndl = max(dot(n, L), 0.0); }
      else {
        ndl = max(dot(n, L) * 0.62 + 0.38, 0.0);
        transl = base * vec3(1.05, 1.20, 0.45) * sunCol * (0.08 + 0.50 * pow(max(dot(-V, L), 0.0), 3.0));
      }
    } else if (uMd == 0 && vU.y < -0.5 && vU.x > 12.9 && vU.x < 13.1) {
      // a blade of grass: dark at the root, the sun shines through the tip
      float h = clamp(-1.0 - vU.y, 0.0, 1.0);
      n = normalize(mix(n * sign(n.y + 0.001), vec3(0.0, 1.0, 0.0), 0.62));
      base = vC * mix(0.40, 1.12, h) * vec3(0.90, 0.75, 0.80);
      ndl = max(dot(n, L) * 0.8 + 0.2, 0.0);
      transl = base * vec3(1.20, 1.15, 0.40) * sunCol * h * (0.08 + 0.45 * pow(max(dot(-V, L), 0.0), 4.0));
    } else`,
  };

  // ---------- passes over the whole picture ----------
  const SCREEN_VS = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2(gl_VertexID == 1 ? 2.0 : 0.0, gl_VertexID == 2 ? 2.0 : 0.0);
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`;
  const HEAD = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec2 uv;
out vec4 o;
uniform sampler2D uDepth;` + NOISE + `uniform vec3 uEye, uRight, uUp, uFwd;   // the camera; right and up are as long as half the picture at one metre
float metres(vec2 q) { return 2160.0 / (3600.3 - (2.0 * textureLod(uDepth, q, 0.0).r - 1.0) * 3599.7); }
vec3 ray(vec2 q) { return uFwd + uRight * (q.x * 2.0 - 1.0) + uUp * (q.y * 2.0 - 1.0); }
`;

  const POST = {
    // How shut in each point is, from the depth of the picture around it
    ao: HEAD + `
uniform vec2 uPx;
vec3 at(vec2 q) { return ray(q) * metres(q); }
void main() {
  float z = metres(uv);
  vec3 P = ray(uv) * z;
  if (z > 180.0 || uEye.y + P.y < -0.05) { o = vec4(1.0); return; }
  vec3 r = at(uv + vec2(uPx.x, 0.0)) - P, l = P - at(uv - vec2(uPx.x, 0.0));
  vec3 u = at(uv + vec2(0.0, uPx.y)) - P, d = P - at(uv - vec2(0.0, uPx.y));
  vec3 N = normalize(cross(dot(r, r) < dot(l, l) ? r : l, dot(u, u) < dot(d, d) ? u : d));
  float turn = pixelNoise(gl_FragCoord.xy) * 6.2831853, sum = 0.0;
  const float RAD = 1.5;
  vec2 span = RAD / z / vec2(length(uRight), length(uUp)) * 0.5;
  span *= min(1.0, 0.16 / max(span.x, span.y));
  for (int i = 0; i < 14; i++) {
    float a = turn + float(i) * 2.3999632, k = (float(i) + 0.6) / 14.0;
    vec3 v = at(uv + vec2(cos(a), sin(a)) * span * k) - P;
    float d2 = dot(v, v);
    sum += max(dot(v, N) - 0.012 * z * 0.2 - 0.02, 0.0) / (d2 + 0.04) * max(1.0 - d2 / (RAD * RAD * 1.4), 0.0);
  }
  float ao = clamp(1.0 - sum * 0.085, 0.0, 1.0);
  o = vec4(mix(ao, 1.0, smoothstep(90.0, 180.0, z)));
}`,

    // Mist near the ground, lit by the sun where nothing shades it: that is what makes the sunbeams
    mist: HEAD + `
uniform mat4 uLightVP, uFarVP;
uniform sampler2DShadow uShadowMap, uShadowFar;
uniform float uFarOn, uNight, uSteps, uMuch;   // uMuch: 1 is how misty the game is
uniform vec3 uSun;
float lit(vec3 p) {
  vec3 s = (uLightVP * vec4(p, 1.0)).xyz * 0.5 + 0.5;
  if (min(min(s.x, s.y), min(1.0 - s.x, 1.0 - s.y)) > 0.01) return textureLod(uShadowMap, vec3(s.xy, s.z - 0.0004), 0.0);
  if (uFarOn < 0.5) return 1.0;
  s = (uFarVP * vec4(p, 1.0)).xyz * 0.5 + 0.5;
  if (min(min(s.x, s.y), min(1.0 - s.x, 1.0 - s.y)) > 0.01) return textureLod(uShadowFar, vec3(s.xy, s.z - 0.001), 0.0);
  return 1.0;
}
void main() {
  vec3 d = ray(uv);
  float len = length(d), dist = metres(uv) * len;
  d /= len;
  if (d.y < 0.0 && uEye.y > 0.0) dist = min(dist, uEye.y / -d.y);   // the lake
  const float REACH = 190.0;
  float end = min(dist, REACH), c = dot(d, uSun);
  float fwd = 0.05 + 0.95 * pow(max(c * 0.5 + 0.5, 0.0), 9.0) + 1.6 * pow(max(c, 0.0), 40.0);
  vec3 sunC = mix(vec3(1.55, 1.12, 0.70), vec3(0.05, 0.06, 0.10), uNight) * fwd;
  vec3 airC = mix(vec3(0.70, 0.79, 0.92), vec3(0.03, 0.04, 0.07), uNight);
  float seen = 1.0, j = pixelNoise(gl_FragCoord.xy), before = 0.0;
  vec3 sum = vec3(0.0);
  for (float i = 0.0; i < uSteps; i++) {
    // short steps close by, long ones far away
    float k = (i + j) / uSteps, t = end * k * k, next = end * (i + 1.0) / uSteps * (i + 1.0) / uSteps;
    vec3 p = uEye + d * t;
    float dens = uMuch * 0.0056 * exp(-max(p.y, 0.0) / 9.0) + 0.0003;
    float gone = exp(-dens * (next - before));
    sum += seen * (1.0 - gone) * (sunC * lit(p) * 2.1 + airC);
    seen *= gone;
    before = next;
  }
  // the rest of the way: even haze, without shadows
  float rest = max(min(dist, 1400.0) - REACH, 0.0), y = max(uEye.y + d.y * REACH, 0.0);
  float thick = uMuch * 0.00045 * rest * exp(-y / 60.0) * (d.y > 0.02 ? 0.10 : 1.0);
  float gone = exp(-thick);
  sum += seen * (1.0 - gone) * (sunC * 1.2 + airC);
  o = vec4(sum, seen * gone);
}`,

    // Evens out the grain of the two passes above, but not across edges
    smooth: HEAD + `
uniform sampler2D uTex;
uniform vec2 uPx;
void main() {
  float z = metres(uv);
  vec4 sum = vec4(0.0);
  float w = 0.0;
  for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
    vec2 q = uv + (vec2(x, y) + 0.5) * uPx;
    float k = exp(-abs(metres(q) - z) / (0.06 * z + 0.05) * 2.0) + 1e-3;
    sum += textureLod(uTex, q, 0.0) * k; w += k;
  }
  o = sum / w;
}`,

    bright: HEAD + `
uniform sampler2D uTex;
uniform vec2 uPx;
void main() {
  vec3 c = vec3(0.0);
  for (int i = 0; i < 4; i++) c += min(texture(uTex, uv + (vec2(i & 1, i >> 1) - 0.5) * uPx).rgb, vec3(12.0));
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b));
  o = vec4(c * smoothstep(1.0, 2.6, l), 1.0);
}`,

    blur: HEAD + `
uniform sampler2D uTex;
uniform vec2 uPx;
void main() {
  vec3 c = texture(uTex, uv).rgb * 0.227;
  c += (texture(uTex, uv + uPx * 1.385).rgb + texture(uTex, uv - uPx * 1.385).rgb) * 0.316;
  c += (texture(uTex, uv + uPx * 3.231).rgb + texture(uTex, uv - uPx * 3.231).rgb) * 0.0703;
  o = vec4(c, 1.0);
}`,

    finish: HEAD + `
uniform sampler2D uTex, uAO, uMist, uGlow, uGlow2;
uniform float uNight;
void main() {
  vec3 c = texture(uTex, uv).rgb;
  float ao = texture(uAO, uv).r;
  // full sunlight reaches into corners that the light of the sky does not
  c *= mix(ao, 1.0, smoothstep(0.35, 1.3, dot(c, vec3(0.3, 0.6, 0.1))) * 0.6);
  vec4 m = texture(uMist, uv);
  c = c * m.a + m.rgb;
  c += texture(uGlow, uv).rgb * 0.16 + texture(uGlow2, uv).rgb * 0.13;
  c *= mix(0.86, 0.97, uNight);
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, 1.12);
  c = mix(c * vec3(0.96, 1.0, 1.05), c * vec3(1.03, 1.0, 0.95), smoothstep(0.1, 0.7, l));
  vec2 e = uv - 0.5;
  c *= 1.0 - dot(e, e) * 0.32;
  o = vec4(clamp(c, 0.0, 1.0) + (pixelNoise(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`,
  };

  return { PARTS, POST, SCREEN_VS };
})();
