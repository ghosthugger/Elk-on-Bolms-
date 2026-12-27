// Ultra graphics, for computers with a graphics card: a low evening sun with long shadows, a lake that mirrors the shore,
// mist with sunbeams, soft shading in corners, trees with real leaves and thick grass. It uses the same world and the same
// shaders as Realistic, with code put in at their marks (src/ultra-shaders.js), and its own plants (src/ultra-nature.js).
// Nothing here is made until the player picks Ultra or the intro film plays, and all of it is freed afterwards.

// How much is drawn. The game starts at START and moves by itself to what the computer manages.
const ULTRA_LEVELS = [
  // sharp: pixels per CSS pixel at most; msaa: samples per pixel; mirror: size of the mirror image; trees, grass: metres; many: tree models at most
  { sharp: 1, msaa: 2, shadow: 2048, far: 1024, mirror: 0.35, ao: false, mist: 8, trees: 34, many: 60, grass: 26, thick: 0.45 },
  { sharp: 1, msaa: 4, shadow: 2048, far: 2048, mirror: 0.5, ao: true, mist: 12, trees: 50, many: 100, grass: 38, thick: 0.7 },
  { sharp: 1.5, msaa: 4, shadow: 4096, far: 2048, mirror: 0.6, ao: true, mist: 18, trees: 72, many: 200, grass: 52, thick: 0.9 },
  { sharp: 2, msaa: 4, shadow: 4096, far: 4096, mirror: 0.75, ao: true, mist: 26, trees: 95, many: 260, grass: 68, thick: 1.1 },
];
const ULTRA_START = 2;

// Picks the level from the measured framerate: down when it is choppy, up again after a long smooth stretch, but not back
// to a level that has already been too much. gaveUp means that even the lowest one is: fewer than `least` frames a second.
function createUltraPace(levels = ULTRA_LEVELS.length, start = ULTRA_START, least = 20) {
  const SETTLE = 3, LOOK = 2, SMOOTH = 20;
  let level = start, top = levels - 1, wait = SETTLE, time = 0, frames = 0, good = 0, gaveUp = false;
  // Short dips, such as a run through dense forest, only make the picture a little less sharp for a while. That acts in a
  // quarter of a second. It stays longer each time that going back turned out to be too much.
  const SHARP = [1, 0.85, 0.7], BLINK = 0.25;
  let soft = 0, sum = 0, n = 0, calm = 0, patience = 4, since = 1e9;
  function sharpness(seconds) {
    sum += seconds; n++; since += seconds;
    if (sum < BLINK) return;
    const fps = n / sum;
    sum = n = 0;
    if (fps < 50 && soft < SHARP.length - 1) {
      if (since < 3) patience = Math.min(60, patience * 2);
      soft++; calm = 0;
    } else if (fps < 56) calm = 0;
    else if (soft && (calm += BLINK) >= patience) { soft--; calm = since = 0; }
  }
  const go = to => { level = to; wait = SETTLE; time = frames = good = soft = sum = n = calm = 0; };
  return {
    get level() { return level; },
    get sharpness() { return SHARP[soft]; },
    get gaveUp() { return gaveUp; },
    frame(seconds) {
      if (gaveUp || !(seconds > 0) || seconds > 0.5) return;   // half a second: the tab was hidden or something loaded
      if (wait > 0) { wait -= seconds; return; }
      sharpness(seconds);
      time += seconds; frames++;
      if (time < LOOK) return;
      const fps = frames / time;
      time = frames = 0;
      if (fps < 42 && level > 0) { top = level - 1; go(level - 1); }
      else if (fps < least) gaveUp = true;
      else if (fps < 55) good = 0;
      else if ((good += LOOK) >= SMOOTH && level < top && !soft) go(level + 1);
    },
  };
}

const ULTRA = (() => {
  // The sun stands lower than in the other graphics, in the same direction
  const SUN = (() => { const v = [0.68, 0.44, 0.63], l = Math.hypot(...v); return v.map(c => c / l); })();
  const FOG = [0.80, 0.79, 0.76];
  const UNIT = { far: 8, leaf: 9, tree: 10, mirror: 11, depth: 12, tex: 13, ao: 14, mist: 15 };   // 0 to 7 are the engine's

  function create(ENG, gl, { stream, hAt, covered }) {
    if (!stream || !gl.getExtension('EXT_color_buffer_float') || gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) < 16) return null;
    let on = null, pace = createUltraPace(), fixed = null;
    // drawn by the processor instead of a graphics card, as in the tests: only when somebody asks for it
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const software = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    const levelNow = () => fixed ?? pace.level;

    // ---------- textures to draw in ----------
    function texture(w, h, internal, { filter = gl.LINEAR, mips = false, compare = false } = {}) {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + UNIT.tex);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, internal, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (compare) {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      }
      gl.activeTexture(gl.TEXTURE0);
      return t;
    }
    // { fbo, tex, depth, w, h }; samples: a picture with smooth edges, to be copied out with blitFramebuffer
    function target(w, h, { color = gl.RGBA16F, depth = 0, samples = 0, mips = false } = {}) {
      const o = { w, h, fbo: gl.createFramebuffer(), free: [] };
      gl.bindFramebuffer(gl.FRAMEBUFFER, o.fbo);
      const part = (point, format) => {
        const rb = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, point, gl.RENDERBUFFER, rb);
        o.free.push(() => gl.deleteRenderbuffer(rb));
      };
      const image = (point, format, opts) => {
        const t = texture(w, h, format, opts);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, point, gl.TEXTURE_2D, t, 0);
        o.free.push(() => gl.deleteTexture(t));
        return t;
      };
      if (color) { if (samples) part(gl.COLOR_ATTACHMENT0, color); else o.tex = image(gl.COLOR_ATTACHMENT0, color, { mips }); }
      if (depth === 'read') o.depth = image(gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24, { filter: gl.NEAREST });
      else if (depth === 'shadow') o.depth = image(gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24, { compare: true });
      else if (depth) part(gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (!ok) { drop(o); throw new Error('Ultra: the graphics card cannot draw in this kind of picture'); }
      return o;
    }
    function drop(o) { if (o) { gl.deleteFramebuffer(o.fbo); o.free.forEach(f => f()); } return null; }
    const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };

    // ---------- switching on and off ----------
    function start() {
      const made = { size: null, post: {}, empty: gl.createVertexArray(), nature: null, farMap: null, farAt: null, shadows: ENG.shadowSize };
      on = made;
      made.world = ENG.shaderVariant(ULTRA_SHADERS.PARTS, ['uLod', 'uShadowFar', 'uFarVP', 'uFarOn', 'uLeaf', 'uTree', 'uMirror', 'uDepth', 'uClip', 'uAlbedo', 'uScreen']);
      gl.useProgram(made.world.prog);
      for (const [n, u] of [['uShadowFar', 'far'], ['uLeaf', 'leaf'], ['uTree', 'tree'], ['uMirror', 'mirror'], ['uDepth', 'depth']]) gl.uniform1i(made.world.U[n], UNIT[u]);
      for (const [name, src] of Object.entries(ULTRA_SHADERS.POST)) made.post[name] = program(src);
      ENG.useProgram();
      made.nature = ULTRA_NATURE.create(ENG, { stream, hAt, covered });
      made.leaf = leafTexture();
      made.tree = treePictures(made);
      made.white = target(1, 1, { color: gl.RGBA8 });   // no shading in corners, on the lowest level
      gl.bindFramebuffer(gl.FRAMEBUFFER, made.white.fbo);
      gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      setLevel();
    }
    function stop() {
      if (!on) return;
      const o = on;
      on = null;
      o.nature?.free();
      dropSizes(o); drop(o.farMap); drop(o.tree); drop(o.white);
      if (o.shadows) ENG.setShadowSize(o.shadows);
      gl.deleteTexture(o.leaf);
      gl.deleteVertexArray(o.empty);
      if (o.world) gl.deleteProgram(o.world.prog);
      Object.values(o.post).forEach(p => gl.deleteProgram(p.prog));
      for (const u of Object.values(UNIT)) bind(u, null);
      gl.activeTexture(gl.TEXTURE0);
    }

    function program(src) {
      const p = gl.createProgram();
      for (const [type, s] of [[gl.VERTEX_SHADER, ULTRA_SHADERS.SCREEN_VS], [gl.FRAGMENT_SHADER, src]]) {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, s); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error('Ultra: ' + gl.getShaderInfoLog(sh));
        gl.attachShader(p, sh); gl.deleteShader(sh);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Ultra: ' + gl.getProgramInfoLog(p));
      const U = {};
      for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const n = gl.getActiveUniform(p, i).name; U[n] = gl.getUniformLocation(p, n); }
      return { prog: p, U };
    }

    function leafTexture() {
      const im = ULTRA_NATURE.drawLeaves(512);
      const t = texture(im.w, im.h, gl.RGBA8, { mips: true });
      gl.activeTexture(gl.TEXTURE0 + UNIT.tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, im.w, im.h, gl.RGBA, gl.UNSIGNED_BYTE, im.data);
      gl.generateMipmap(gl.TEXTURE_2D);
      sharpen();
      gl.activeTexture(gl.TEXTURE0);
      return t;
    }
    function sharpen() {
      const ext = gl.getExtension('EXT_texture_filter_anisotropic');
      if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    }
    const lod = (kind, dist) => gl.uniform4f(on.world.U.uLod, kind, dist, 0, 0);

    // Photographs each kind of tree from the side, once: that is what the trees further off are
    function treePictures(made) {
      const S = 512, pic = target(S * 4, S * 2, { color: gl.RGBA8, depth: true, mips: true });
      const U = made.world.U;
      ENG.useProgram(made.world);
      gl.uniform1f(U.uAlbedo, 1); gl.uniform1f(U.uShadowPass, 0); gl.uniform1f(U.uClip, 0);
      lod(0, 0);
      bind(UNIT.leaf, made.leaf); gl.activeTexture(gl.TEXTURE0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, pic.fbo);
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.depthMask(true);
      gl.enable(gl.SCISSOR_TEST);
      // round the crown: its own green, but see-through, so that the edges do not go dark far away
      const EDGE = [[0.21, 0.33, 0.10], [0.07, 0.13, 0.06], [0.08, 0.13, 0.07], [0.12, 0.23, 0.07]];
      made.nature.SIZE.forEach(([w, h], k) => {
        gl.viewport(k * S, 0, S, S * 2); gl.scissor(k * S, 0, S, S * 2);
        gl.clearColor(...EDGE[k], 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniformMatrix4fv(U.uVP, false, M4.mul(M4.ortho(-w * 1.02, w * 1.02, 0, h, 1, 41), M4.look([0, 0, 20], [0, 0, 0], [0, 1, 0])));
        ENG.draw(made.nature.treeMs[k], M4.id(), 0);
      });
      gl.disable(gl.SCISSOR_TEST); gl.enable(gl.CULL_FACE);
      gl.uniform1f(U.uAlbedo, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      ENG.useProgram();
      gl.activeTexture(gl.TEXTURE0 + UNIT.tex); gl.bindTexture(gl.TEXTURE_2D, pic.tex);
      gl.generateMipmap(gl.TEXTURE_2D); sharpen();
      gl.activeTexture(gl.TEXTURE0);
      return pic;
    }

    // ---------- the size of the picture and the level ----------
    let level = -1;
    function setLevel() {
      level = levelNow();
      on.lv = ULTRA_LEVELS[level];
      ENG.setShadowSize(on.lv.shadow);
      drop(on.farMap);
      on.farMap = target(on.lv.far, on.lv.far, { color: 0, depth: 'shadow' });
      on.farMap.size = on.lv.far; on.farMap.radius = 280;
      on.farAt = null;
      dropSizes(on);
    }
    function dropSizes(o) {
      for (const k of ['scene', 'plain', 'mirror', 'ao', 'ao2', 'mist', 'mist2', 'glow', 'glowB', 'glow2', 'glow2B']) o[k] = drop(o[k]);
      o.size = null;
    }
    function resize(w, h) {
      const s = w + 'x' + h;
      if (on.size === s) return;
      dropSizes(on);
      const part = k => [Math.max(8, Math.round(w * k)), Math.max(8, Math.round(h * k))], lv = on.lv;
      const samples = Math.min(lv.msaa, gl.getParameter(gl.MAX_SAMPLES));
      on.scene = target(w, h, { depth: true, samples });
      on.plain = target(w, h, { depth: 'read' });
      on.mirror = target(...part(lv.mirror), { depth: true, mips: true });
      if (lv.ao) { on.ao = target(...part(0.5), { color: gl.RGBA8 }); on.ao2 = target(...part(0.5), { color: gl.RGBA8 }); }
      on.mist = target(...part(0.5)); on.mist2 = target(...part(0.5));
      on.glow = target(...part(0.25)); on.glowB = target(...part(0.25));
      on.glow2 = target(...part(0.0625)); on.glow2B = target(...part(0.0625));
      on.size = s;
    }

    // Is there any lake to see? Looked up now and then: without it there is no need for a mirror image.
    let lakeTick = 0, lake = true, lookedFrom = [1e9, 0];
    function seesLake(eye, fx, fz) {
      if (lakeTick-- > 0 && Math.hypot(eye[0] - lookedFrom[0], eye[2] - lookedFrom[1]) < 8) return lake;
      lakeTick = 12; lake = false; lookedFrom = [eye[0], eye[2]];
      for (let a = -1.0; a <= 1.01 && !lake; a += 0.2) for (const d of [4, 12, 25, 45, 80, 130, 200, 300]) {
        const c = Math.cos(a), s = Math.sin(a);
        if (hAt(eye[0] + (fx * c - fz * s) * d, eye[2] + (fz * c + fx * s) * d) < 0) { lake = true; break; }
      }
      return lake;
    }

    // ---------- one frame ----------
    let view = null;
    // view: { w, h, eye, tgt, T, opts (as for ENG.beginFrame), casters (what the shadows are centred on), fwdX, fwdZ,
    //   plants (what trees and grass are built round, if not casters), sun (its direction, if not Ultra's own),
    //   mist (how much of it, 1 is Ultra's own) }
    // solid(mirror): draws everything but the water and the sky's glow; shadows(far): what casts them
    function frame(v, { shadows, solid, water }) {
      // the world is drawn a little smaller than the page while the computer has too much to do
      const k = fixed == null ? pace.sharpness : 1;
      view = { ...v, w: Math.max(1, Math.round(v.w * k)), h: Math.max(1, Math.round(v.h * k)), page: [v.w, v.h] };
      if (gl.canvas.width !== v.w || gl.canvas.height !== v.h) { gl.canvas.width = v.w; gl.canvas.height = v.h; }
      if (levelNow() !== level) setLevel();
      const { w, h, eye, tgt, T, casters, plants = casters } = view, U = on.world.U;
      const sun = view.sun = v.sun ? v.sun.map(c => c / Math.hypot(...v.sun)) : SUN;
      const opts = { ...v.opts, sunDir: sun, fogColor: FOG, fogFar: 1900 };
      resize(w, h);
      on.nature.update(plants[0], plants[2], on.lv);
      on.scenes = (on.scenes || 0) + 1;

      ENG.useProgram(on.world);
      gl.uniform3fv(U.uL, sun); gl.uniform3fv(U.uCam, eye); gl.uniform3fv(U.uEl, v.opts.elkPos || tgt);
      gl.uniform1f(U.uClip, 0); lod(0, 0);
      bind(UNIT.leaf, on.leaf); bind(UNIT.tree, on.tree.tex); bind(UNIT.far, null); bind(UNIT.mirror, null); bind(UNIT.depth, null);
      gl.activeTexture(gl.TEXTURE0);
      // the far shadows stand still: they are drawn again only when the elk has moved, or for new ground
      const far = on.farAt;
      if (!far || far[2] !== sun.join() || Math.hypot(far[0] - casters[0], far[1] - casters[2]) > 40 || (on.nature.changes !== on.farSeen && on.scenes - on.farScene > 90)) {
        if (ENG.beginShadow(casters, sun, on.farMap)) { shadows(true); ENG.endShadow(); }
        on.farAt = [casters[0], casters[2], sun.join()]; on.farSeen = on.nature.changes; on.farScene = on.scenes;
      }
      if (ENG.beginShadow(casters, sun)) { shadows(false); ENG.endShadow(); }
      bind(UNIT.far, on.farMap.depth);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniformMatrix4fv(U.uFarVP, false, on.farMap.vp);
      gl.uniform1f(U.uFarOn, 1);

      const mirror = eye[1] > 0.05 && seesLake(eye, v.fwdX, v.fwdZ);
      if (mirror) {
        gl.uniform1f(U.uClip, 1);
        ENG.beginFrame(on.mirror.w, on.mirror.h, eye, tgt, T, { ...opts, fbo: on.mirror.fbo, mirror: true });
        solid(true);
        ENG.flushGlow();
        gl.uniform1f(U.uClip, 0);
        bind(UNIT.mirror, on.mirror.tex);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.activeTexture(gl.TEXTURE0);
      }
      gl.uniform3f(U.uScreen, w, h, mirror ? 1 : 0);

      ENG.beginFrame(w, h, eye, tgt, T, { ...opts, fbo: on.scene.fbo });
      solid(false);
      // what lies under the water, for the water to look through
      copy(gl.DEPTH_BUFFER_BIT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, on.scene.fbo);
      bind(UNIT.depth, on.plain.depth);
      gl.activeTexture(gl.TEXTURE0);
      water();
      bind(UNIT.depth, null);
      copy(gl.COLOR_BUFFER_BIT);
      finish();
      ENG.useProgram();
      gl.activeTexture(gl.TEXTURE0);
    }
    function copy(what) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, on.scene.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, on.plain.fbo);
      gl.blitFramebuffer(0, 0, view.w, view.h, 0, 0, view.w, view.h, what, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    // ---------- the passes over the finished picture ----------
    function finish() {
      const { eye, tgt, w, h } = view, lv = on.lv, night = ENG.xmas ? 1 : 0;
      const len = a => Math.hypot(...a) || 1, unit = a => a.map(c => c / len(a));
      const F = unit([tgt[0] - eye[0], tgt[1] - eye[1], tgt[2] - eye[2]]), R = unit([-F[2], 0, F[0]]);
      const Up = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]], t = Math.tan((view.opts.fov || 1.05) / 2);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
      gl.bindVertexArray(on.empty);
      const pass = (name, into, tex, set = () => {}) => {
        const p = on.post[name];
        gl.useProgram(p.prog);
        gl.bindFramebuffer(gl.FRAMEBUFFER, into ? into.fbo : null);
        gl.viewport(0, 0, into ? into.w : view.page[0], into ? into.h : view.page[1]);
        bind(UNIT.depth, on.plain.depth); gl.uniform1i(p.U.uDepth, UNIT.depth);
        if (tex) { bind(UNIT.tex, tex.tex); gl.uniform1i(p.U.uTex, UNIT.tex); }
        gl.uniform3fv(p.U.uEye, eye);
        gl.uniform3fv(p.U.uRight, R.map(c => c * t * w / h)); gl.uniform3fv(p.U.uUp, Up.map(c => c * t)); gl.uniform3fv(p.U.uFwd, F);
        gl.uniform1f(p.U.uNight, night);
        set(p.U);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      const step = o => U => gl.uniform2f(U.uPx, 1 / o.w, 1 / o.h);
      if (lv.ao) { pass('ao', on.ao, null, step(on.plain)); pass('smooth', on.ao2, on.ao, step(on.ao)); }
      pass('mist', on.mist, null, U => {
        gl.uniformMatrix4fv(U.uLightVP, false, ENG.lightVP); gl.uniformMatrix4fv(U.uFarVP, false, on.farMap.vp);
        gl.uniform1i(U.uShadowMap, 1); gl.uniform1i(U.uShadowFar, UNIT.far);
        gl.uniform1f(U.uFarOn, 1); gl.uniform1f(U.uSteps, lv.mist); gl.uniform1f(U.uMuch, view.mist ?? 1); gl.uniform3fv(U.uSun, view.sun);
      });
      pass('smooth', on.mist2, on.mist, step(on.mist));
      const blur = (a, b) => { pass('blur', b, a, U => gl.uniform2f(U.uPx, 1 / a.w, 0)); pass('blur', a, b, U => gl.uniform2f(U.uPx, 0, 1 / a.h)); };
      pass('bright', on.glow, on.plain, U => gl.uniform2f(U.uPx, 2 / w, 2 / h));
      blur(on.glow, on.glowB);
      pass('blur', on.glow2, on.glow, step(on.glow)); blur(on.glow2, on.glow2B); blur(on.glow2, on.glow2B);
      pass('finish', null, on.plain, U => {
        bind(UNIT.ao, (lv.ao ? on.ao2 : on.white).tex); bind(UNIT.mist, on.mist2.tex);
        bind(UNIT.mirror, on.glow.tex); bind(UNIT.tree, on.glow2.tex);
        gl.uniform1i(U.uAO, UNIT.ao); gl.uniform1i(U.uMist, UNIT.mist); gl.uniform1i(U.uGlow, UNIT.mirror); gl.uniform1i(U.uGlow2, UNIT.tree);
      });
      gl.bindVertexArray(null);
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
    }

    return {
      get on() { return !!on; },
      software,
      get missing() { return on ? on.nature.missing : 0; },   // trees and grass still to be built after a jump
      get level() { return levelNow(); },
      get gaveUp() { return pace.gaveUp; },
      get sharp() { return ULTRA_LEVELS[levelNow()].sharp; },
      stats: () => on && { level, size: on.size, ...on.nature.count },
      // Throws nothing: false means that this computer cannot, and everything is as it was
      // from, least: which level to begin at, and the fewest frames a second to go on with (see createUltraPace)
      set(want, from, least) {
        if (want === !!on) return true;
        if (!want) { stop(); return true; }
        pace = createUltraPace(undefined, from, least);
        try { start(); return true; } catch (e) { console.warn(e); stop(); ENG.useProgram(); return false; }
      },
      pin(n) { fixed = n; },   // tests: stay at this level (null: choose by itself)
      pace: seconds => { if (fixed == null) pace.frame(seconds); },
      frame,
      // Trees and ground cover, instead of the game's own. While shadows are drawn: near ones with leaves, far ones flat.
      drawTrees(eye, fx, fz, { near = on.nature.modelsTo, reach = 330, fade = false } = {}) {
        gl.disable(gl.CULL_FACE); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        on.nature.drawTrees(eye, fx, fz, near, reach, 0.75, fade, lod);
        gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.enable(gl.CULL_FACE);
      },
      drawCover(eye, fx, fz) {
        gl.disable(gl.CULL_FACE); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        on.nature.drawCover(eye, fx, fz, on.lv, lod);
        gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.enable(gl.CULL_FACE);
      },
    };
  }

  return { create };
})();
