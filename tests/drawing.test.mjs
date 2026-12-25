// Drawing glitches that a player would notice: checked on the models themselves where possible, else on a few pixels.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { openGame, shutdown } from './harness.mjs';

after(shutdown);
const src = file => readFileSync(new URL(`../src/${file}.js`, import.meta.url), 'utf8');

// Runs a module next to the real engine, with ENG.mesh handing back the geometry instead of sending it to the GPU
function models(file, result, globals = {}) {
  const meshes = [];
  const out = runInNewContext(`${src('engine')}\nENG.mesh = g => (meshes.push(g), g); ENG.modelTex = () => null;\n${[file].flat().map(src).join('\n')}\n${result}`,
    { meshes, console, performance, document: { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {} }) }) }, ...globals });
  return { meshes, out };
}
const corners = g => { const p = g.d, out = []; for (let i = 0; i < p.length; i += 11) out.push([p[i], p[i + 1], p[i + 2]]); return out; };

for (const [name, files, make, half, wide] of [
  ['Titanic', ['hull', 'boat'], 'BOAT.create(ENG, { blocked: () => false, pole: { x: 0, z: 0 } })', 1.8, 0.56],
  ['the Ryds 460', ['hull', 'wake', 'ryds'], 'RYDS.create(ENG, { at: { x: 0, z: 0, deg: 0 }, blocked: () => false })', 1.9, 0.7],
]) test(name + ' has a dry floor: nothing inside her lies below the lake', () => {
  const { meshes } = models(files, make);
  const P = corners(meshes[0]);   // the hull
  // straight down into the boat: the first thing in the way must be above the water, also when she rocks
  const under = (x, z) => {
    let top = -9;
    for (let i = 0; i < P.length; i += 3) {
      const [a, b, c] = P.slice(i, i + 3), d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
      if (u >= 0 && v >= 0 && u + v <= 1) top = Math.max(top, u * a[1] + v * b[1] + (1 - u - v) * c[1]);
    }
    return top;
  };
  for (let z = -half; z <= half; z += 0.13) for (const f of [-0.9, -0.6, -0.31, 0, 0.31, 0.6, 0.9]) {
    const x = f * (z > 1 ? 0.35 : wide), y = under(x, z);
    assert.ok(y > 0.08, `at ${x.toFixed(2)}, ${z.toFixed(2)} she is open down to ${y.toFixed(2)} m`);
  }
});

test('the moored boats in the bay are smooth plastic, not stone', () => {
  const marks = [];
  const B = JSON.parse(readFileSync(new URL('../assets/lm/traced/hjartsvik_bay.json', import.meta.url), 'utf8'));
  models('bay', `
    const real = Geo.prototype.triDouble;
    Geo.prototype.triDouble = function (a, b, c, col) { if (col[0] === 0.93) marks.push(this.mat); return real.call(this, a, b, c, col); };
    BAY.create(ENG, BAYDATA, { hAt: () => 0, groundAt: () => 0, footAt: () => 0, rocks: [], say() {} })`,
  { marks, BAYDATA: bay(B), SOLID: {}, HUMAN: { look: () => ({}) } });
  assert.ok(marks.length > 0, 'there are white boats');
  assert.deepEqual([...new Set(marks)], [-1]);
});
// the bay as the game has it, out of src/world.js
function bay() { return runInNewContext(`${src('world')}\nWORLD.bay`); }

test('the page behind the game never shines through', () => {
  let asked = null;
  runInNewContext(`${src('engine')}\nENG.init(canvas)`, { canvas: { getContext: (kind, opts) => { asked = opts; return null; } } });
  assert.equal(asked.alpha, false);
});

test('the noise in the ground is as fine far north as at home, and lamps under the lake shine dimmer than above it', async () => {
  const g = await openGame();
  try {
    // 1. the shader's own noise, drawn round a point 9 km from the start at the scale of the finest grain
    const noise = src('engine').match(/float hash(?:Cell|21)[\s\S]*?float vnoise/)[0].replace('float vnoise', '');
    const kinds = await g.page.evaluate(noise => {
      const gl = new OffscreenCanvas(64, 64).getContext('webgl2');
      const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
      const pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.0-1.0,0,1);}'));
      gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, `#version 300 es\nprecision highp float;\nuniform vec2 at;out vec4 o;\n${noise}\nvoid main(){o=vec4(hash21(floor(gl_FragCoord.xy)+at),0,0,1);}`));
      gl.linkProgram(pr); gl.useProgram(pr);
      return [[0, 0], [-5000, -9000]].map(([x, z]) => {
        gl.uniform2f(gl.getUniformLocation(pr, 'at'), Math.floor(x * 13.8), Math.floor(z * 13.8));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        const a = new Uint8Array(64 * 64 * 4); gl.readPixels(0, 0, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, a);
        // neighbours that are alike in either direction are stripes
        let same = 0, n = 0; const v = (i, j) => a[(j * 64 + i) * 4];
        for (let j = 0; j < 63; j++) for (let i = 0; i < 63; i++) { n += 2; if (Math.abs(v(i, j) - v(i + 1, j)) < 8) same++; if (Math.abs(v(i, j) - v(i, j + 1)) < 8) same++; }
        return same / n;
      });
    }, noise);
    console.log('#', kinds);
    assert.ok(kinds[0] < 0.12, `at home ${(kinds[0] * 100).toFixed(0)} % of the neighbours are alike`);
    assert.ok(kinds[1] < 0.12, `far north ${(kinds[1] * 100).toFixed(0)} % of the neighbours are alike`);

    // 2. a lamp half a metre under the lake and one half a metre above it
    await g.page.evaluate(() => document.getElementById('xmasOn').click());
    await g.start();
    const [under, above] = await g.page.evaluate(() => {
      const gl = document.getElementById('c').getContext('webgl2'), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
      const x = -160, z = -30;   // out on the lake
      window.__camLook = { eye: [x, 9, z + 7], tgt: [x, 0, z] };
      const begin = ENG.beginFrame;
      const light = y => {
        ENG.beginFrame = (...a) => { begin(...a); if (y !== null) ENG.glow(x, y, z, 2.5, 0.6, 0.6, 0.6); };
        __test.step(1, 0, true);
        const a = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, a);
        let s = 0; for (let i = 0; i < a.length; i += 4) s += a[i] + a[i + 1] + a[i + 2];
        return s;
      };
      const dark = light(null), r = [light(-0.5) - dark, light(0.5) - dark];
      ENG.beginFrame = begin; window.__camLook = null;
      return r;
    });
    console.log('#', under, above);
    assert.ok(above > 5e5, 'the lamp above the water is seen');
    assert.ok(under < above * 0.6, `the lamp under the water gives ${(100 * under / above).toFixed(0)} % of the light`);
    assert.deepEqual(g.errors, [], 'JavaScript errors');
  } finally { await g.close(); }
});
