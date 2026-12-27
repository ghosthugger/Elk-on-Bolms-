// The intro film's music, "Ut på äventyr": picked guitar, hand claps and a melody that lifts in the second part.
// Written for the film and synthesised note by note, one bar at a time. With the introduction it is as long as the film.
// It is only heard when the browser allows sound, which means once the player has clicked or tapped something.
const FILMMUSIC = (() => {
  const LEVEL = 0.4;
  const E = 30 / 129.6, BAR = 8 * E;   // seconds in an eighth note and in a bar

  // ---------- the tune ----------
  const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const midi = s => STEP[s[0]] + (s[1] === '#' ? 1 : 0) + 12 * (+s.at(-1) + 1);
  // a bar is "note length note length …" with lengths in eighths (r: rest); gives [start, note, length] for each note
  const melody = text => text.split('|').map(bar => {
    const w = bar.trim().split(/\s+/), notes = [];
    for (let k = 0, at = 0; k < w.length; at += +w[k + 1], k += 2) if (w[k] !== 'r') notes.push([at, midi(w[k]), +w[k + 1]]);
    return notes;
  });
  // MIDI numbers: a bass note and the chord above it
  const CHORD = { G: [43, [55, 59, 62, 67]], D: [38, [57, 62, 66, 69]], D7: [38, [57, 60, 62, 66]], Em: [40, [55, 59, 64, 67]], C: [48, [55, 60, 64, 67]] };
  const chords = text => text.split('|').map(bar => { const [a, b = a] = bar.trim().split(' '); return [CHORD[a], CHORD[b]]; });   // one for each half of the bar
  const PART = {
    A: { chords: chords('G|D|Em|C|G|D|C|D G'),
      melody: melody('D5 3 G5 3 A5 2|A5 3 F#5 3 D5 2|E5 3 G5 3 B5 2|A5 2 G5 6|D5 3 G5 3 A5 2|A5 3 D6 3 A5 2|B5 1 A5 1 G5 2 E5 2 G5 2|A5 2 F#5 2 G5 4') },
    B: { chords: chords('C|G|D7|Em|C|G|D7|D'),
      melody: melody('E6 4 D6 2 C6 2|D6 4 B5 4|A5 2 B5 2 C6 2 A5 2|B5 6 r 2|E6 4 D6 2 C6 2|D6 3 B5 3 G5 2|A5 3 B5 3 C6 2|D6 8') },
  };
  // The parts in order and how many instruments play (1 to 3). After the last one it goes on from the second.
  const INTRO = 4, FORM = [['A', 1], ['A', 2], ['B', 2], ['A', 3], ['B', 1], ['A', 2], ['B', 3], ['A', 3]];
  function barAt(n) {
    if (n < INTRO) return { chords: PART.A.chords[n], melody: [], band: n < INTRO / 2 ? 0 : 1 };
    const k = Math.floor((n - INTRO) / 8), [part, band] = FORM[k < FORM.length ? k : 1 + (k - 1) % (FORM.length - 1)], i = (n - INTRO) % 8;
    return { chords: PART[part].chords[i], melody: PART[part].melody[i], band };
  }
  const hz = n => 440 * 2 ** ((n - 69) / 12);
  const thirdBelow = n => { for (let k = 2; k;) if ([7, 9, 11, 0, 2, 4, 6].includes(--n % 12)) k--; return n; };   // in G major

  // ---------- the instruments ----------
  function band(bus) {
    const { ctx, noise } = bus, hiss = noise.getChannelData(0), rate = ctx.sampleRate;
    const gain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const filter = (type, freq, q = 1) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f; };
    const out = gain(0), mix = gain(1), comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 3;
    mix.connect(comp).connect(out).connect(bus.out);

    // a little room around everything
    const echo = ctx.createBuffer(2, Math.floor(rate * 1.3), rate), room = ctx.createConvolver();
    for (let c = 0; c < 2; c++) {
      const d = echo.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = hiss[(i + c * 9973) % hiss.length] * Math.exp(-i / rate * 5);
    }
    room.buffer = echo;
    room.connect(filter('lowpass', 4500)).connect(gain(0.28)).connect(mix);
    const channel = (pan, wet, level = 1) => {
      const g = gain(level), w = gain(wet);
      let from = g;
      if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); from = p; }
      from.connect(mix); from.connect(w).connect(room);
      return g;
    };
    const lead = channel(0.08, 0.8, 1.75), second = channel(-0.3, 0.8, 1.75), picked = channel(-0.35, 0.35), strummed = channel(0.4, 0.35),
      bass = channel(0, 0.1), drums = channel(0.1, 0.35), high = channel(0.3, 1);

    // A plucked string (Karplus-Strong): a burst of noise goes round and round and loses its brightness. Each is made once.
    const strings = new Map();
    function string(n, damp, bright) {
      const key = `${n} ${damp} ${bright}`;
      if (strings.has(key)) return strings.get(key);
      const period = rate / hz(n) - 0.5, N = Math.floor(period), part = period - N, len = Math.floor(rate * 1.6);
      const buf = ctx.createBuffer(1, len, rate), d = buf.getChannelData(0);
      let low = 0, mean = 0, peak = 0;
      for (let i = 0; i <= N; i++) { low += bright * (hiss[(i + n * 613) % hiss.length] - low); d[i] = low; mean += low / (N + 1); }
      for (let i = 0; i <= N; i++) d[i] -= mean;
      for (let i = N + 1; i < len; i++) {
        const a = d[i - N], b = d[i - N - 1], c = i > N + 1 ? d[i - N - 2] : 0;
        d[i] = damp * 0.5 * (a * (1 - part) + b * part + b * (1 - part) + c * part);
      }
      for (const v of d) peak = Math.max(peak, Math.abs(v));
      for (let i = 0; i < len; i++) d[i] *= Math.min(1, (len - i) / (rate * 0.05)) / peak;
      strings.set(key, buf);
      return buf;
    }
    function pluck(to, n, at, len, vol, bright, damp = 0.996) {
      const s = ctx.createBufferSource(), g = gain(vol);
      s.buffer = string(n, damp, bright);
      g.gain.setValueAtTime(vol, at + len); g.gain.linearRampToValueAtTime(0, at + len + 0.05);
      s.connect(g).connect(to); s.start(at); s.stop(at + len + 0.06);
    }
    // a held note: one or more slightly detuned waves, with vibrato (in cents) that grows
    function hold(to, n, at, len, vol, { type = 'sawtooth', detune = [-6, 6], cut, attack = 0.05, release = 0.1, vibrato = 0 }) {
      const f = filter('lowpass', cut), g = gain(0), end = at + len + release;
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + attack);
      g.gain.setValueAtTime(vol * 0.85, Math.max(at + attack, at + len - release * 0.3)); g.gain.linearRampToValueAtTime(0, end);
      f.connect(g).connect(to);
      let depth = null;
      if (vibrato) {
        const slow = ctx.createOscillator();
        depth = gain(0); slow.frequency.value = 5.5;
        depth.gain.setValueAtTime(0, at); depth.gain.linearRampToValueAtTime(vibrato, at + Math.min(0.25, len));
        slow.connect(depth); slow.start(at); slow.stop(end);
      }
      for (const d of detune) {
        const o = ctx.createOscillator();
        o.type = type; o.frequency.value = hz(n); o.detune.value = d;
        depth?.connect(o.detune); o.connect(f); o.start(at); o.stop(end);
      }
    }
    function bell(n, at, vol) {
      for (const [times, v, len] of [[1, 1, 1.1], [2.76, 0.35, 0.45], [5.4, 0.12, 0.2]]) ping(high, hz(n) * times, at, vol * v, len);
    }
    function ping(to, freq, at, vol, len, endFreq) {
      const o = ctx.createOscillator(), g = gain(0);
      o.frequency.setValueAtTime(freq, at);
      if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, at + 0.09);
      g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      o.connect(g).connect(to); o.start(at); o.stop(at + len);
    }
    function rustle(at, vol, type, freq, q, len) {
      const s = ctx.createBufferSource(), g = gain(0);
      s.buffer = noise;
      g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      s.connect(filter(type, freq, q)).connect(g).connect(drums); s.start(at, at % 1); s.stop(at + len);
    }
    const clap = (at, vol) => [[0, 0.03], [0.011, 0.03], [0.023, 0.13]].forEach(([d, len]) => rustle(at + d, vol, 'bandpass', 1500, 1.1, len));

    // ---------- one bar ----------
    function play({ chords: [first, then], melody: notes, band: size }, t) {
      const at = e => t + e * E, chord = e => e < 4 ? first : then;
      [0, 2, 1, 3, 2, 3, 1, 2].forEach((s, e) => pluck(picked, chord(e)[1][s], at(e), 1.8 * E, e % 3 ? 0.15 : 0.22, 0.8, 0.994));
      for (const e of size ? [0, 3, 6] : [0]) pluck(bass, chord(e)[0], at(e), (e === 6 ? 1.8 : 2.7) * E, 0.48, 0.25, 0.997);
      if (size) {
        for (const [e, up, vol] of [[0, 0, 0.15], [3, 1, 0.09], [4, 0, 0.12], [6, 0, 0.15], [7, 1, 0.075]])
          (up ? [...chord(e)[1]].reverse() : chord(e)[1]).forEach((n, i) => pluck(strummed, n, at(e) + i * 0.011, 1.6 * E, vol, 0.65));
        for (const e of [0, 3, 4]) ping(drums, 120, at(e), e === 3 ? 0.35 : 0.6, 0.22, 48);
      }
      if (size > 1) {
        for (const e of [2, 6]) clap(at(e), 0.24);
        for (let e = 0; e < 8; e++) rustle(at(e), e % 2 ? 0.05 : 0.03, 'highpass', 7000, 0.7, 0.04);
        for (const e of [0, 4]) for (const n of chord(e)[1]) hold(high, n + (size > 2 ? 12 : 0), at(e), 3.8 * E, 0.014, { cut: 2200, attack: 0.12, release: 0.15 });
      }
      for (const [e, n, l] of notes) {
        const s = at(e), len = l * E - 0.02;
        if (size === 1) {   // a flute and a mandolin
          hold(lead, n, s, len, 0.13, { type: 'triangle', detune: [0], cut: 5000, attack: 0.04, release: 0.08, vibrato: 14 });
          pluck(lead, n, s, len, 0.42, 0.85);
          for (let k = 2; l > 2 && k < l; k++) pluck(lead, n, at(e + k), E, 0.17, 0.8);
          continue;
        }
        hold(lead, n, s, len, 0.1, { detune: [-7, 0, 7], cut: 2700, vibrato: 10 });
        pluck(second, n, s, len, 0.2, 0.8);
        if (size > 2) { hold(second, thirdBelow(n), s, len, 0.05, { cut: 2200 }); bell(n + 12, s, 0.03); }
        else hold(second, n - 12, s, len, 0.045, { cut: 1500 });
      }
    }
    return { out, play };
  }

  function create() {
    let ctx = null, players = null, bar = 0, next = 0;
    return {
      update() {
        const bus = AUDIO.bus();
        if (!bus) return;
        if (!players) {
          ctx = bus.ctx; players = band(bus); bar = 0; next = ctx.currentTime + 0.1;
          players.out.gain.setValueAtTime(LEVEL, ctx.currentTime);
        }
        if (next < ctx.currentTime) next = ctx.currentTime + 0.05;   // the tab was asleep
        while (next < ctx.currentTime + 1) { players.play(barAt(bar++), next); next += BAR; }
      },
      stop() {
        if (!players) return;
        const { out } = players;
        out.gain.cancelScheduledValues(ctx.currentTime);
        out.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
        setTimeout(() => out.disconnect(), 1500);
        players = null;
      },
      get bars() { return players ? bar : 0; },   // for tests/flyover.test.mjs
    };
  }
  return { create };
})();
