// The intro film's extra graphics: photographed skies and scanned objects from assets/textures/film
// (packed by tools/fetch_film_assets.py). They are fetched one after another while the film is already playing, show up
// as they arrive, and are all freed when it ends. Nothing here is needed for the film to work.
const FILMASSETS = (() => {
  const DIR = 'assets/textures/film/', MB = 9;   // MB: roughly what the whole download weighs, told to the player

  // An engine that remembers what was made through it, so that a whole scene can be freed at once
  function disposableEngine(ENG) {
    const meshes = [], texes = [];
    let gone = false;
    const keep = (list, make) => (...args) => { if (gone) return null; const x = make(...args); if (x) list.push(x); return x; };
    return Object.defineProperties(Object.create(ENG), Object.getOwnPropertyDescriptors({
      mesh: keep(meshes, ENG.mesh), dynMesh: keep(meshes, ENG.dynMesh), modelTex: keep(texes, ENG.modelTex),
      get alive() { return meshes.length + texes.length; },
      dispose() {
        gone = true;
        meshes.splice(0).forEach(ENG.freeMesh); texes.splice(0).forEach(ENG.freeTex);
      },
    }));
  }

  // The packed format is described in tools/fetch_film_assets.py. Unrolled to the engine's 11 floats per vertex.
  function unpack(buf) {
    const dv = new DataView(buf), nv = dv.getUint32(4, true), ni = dv.getUint32(8, true);
    const [x0, y0, z0, size] = [12, 16, 20, 24].map(o => dv.getFloat32(o, true)), V = 28, I = V + nv * 18;
    const d = new Float32Array(ni * 11);
    for (let i = 0; i < ni; i++) {
      const v = V + dv.getUint32(I + i * 4, true) * 18, o = i * 11;
      d[o] = x0 + dv.getUint16(v, true) / 65535 * size;
      d[o + 1] = y0 + dv.getUint16(v + 2, true) / 65535 * size;
      d[o + 2] = z0 + dv.getUint16(v + 4, true) / 65535 * size;
      for (let k = 0; k < 3; k++) d[o + 3 + k] = dv.getInt8(v + 6 + k) / 127;
      d[o + 6] = d[o + 7] = d[o + 8] = 1;
      d[o + 9] = dv.getFloat32(v + 10, true); d[o + 10] = dv.getFloat32(v + 14, true);
    }
    return { d };
  }

  // names: the models in the order the film needs them
  function load(eng, { night, phone, names }) {
    const stop = new AbortController(), ready = [], models = {};
    let sky = null, failed = 0;
    const get = async file => {
      const r = await fetch(DIR + file, { signal: stop.signal });
      if (!r.ok) throw new Error(file + ': ' + r.status);
      return r;
    };
    async function image(file) {
      const url = URL.createObjectURL(await (await get(file)).blob());
      try { const im = new Image(); im.src = url; await im.decode(); return im; } finally { URL.revokeObjectURL(url); }
    }
    (async () => {
      for (const name of ['sky', ...names]) {
        try {
          if (name === 'sky') {
            const im = await image(`sky_${night ? 'night' : 'day'}${phone ? '_s' : ''}.jpg`);
            ready.push(() => { sky = eng.modelTex(im); });
          } else {
            const [im, buf] = await Promise.all([image(name + '.jpg'), get(name + '.bin').then(r => r.arrayBuffer())]);
            ready.push(() => { models[name] = { ms: eng.mesh(unpack(buf)), tex: eng.modelTex(im) }; });
          }
        } catch (e) {
          if (stop.signal.aborted) return;
          failed++;   // the film goes on without it
        }
      }
    })();
    return {
      // hand at most one finished download to the graphics card per frame, so the flight never stutters
      update() { ready.shift()?.(); },
      get sky() { return sky; },
      get count() { return Object.keys(models).length + (sky ? 1 : 0); },
      get failed() { return failed; },
      draw(name, M) {
        const m = models[name];
        if (m) { eng.bindModelTex(m.tex); eng.draw(m.ms, M, 6); }
      },
      stop() { stop.abort(); ready.length = 0; },
    };
  }

  // 'yes' on Wi-Fi or cable, 'no' on mobile data or when the player saves data, 'ask' on a phone that won't say
  // (Safari and Firefox never tell; computers are taken to be on a fixed line)
  function network(phone, c = navigator.connection) {
    if (c?.saveData || ['cellular', 'bluetooth', 'wimax', 'none'].includes(c?.type)) return 'no';
    if (['wifi', 'ethernet'].includes(c?.type)) return 'yes';
    return phone ? 'ask' : 'yes';
  }
  return { load, disposableEngine, network, MB };
})();
