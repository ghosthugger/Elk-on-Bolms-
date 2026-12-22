// The lounge tune from the phone in Ladcasinot: walking bass, brushes, soft chords and a small vibraphone melody,
// squeezed through something that sounds like a phone's speaker. All of it is synthesised, note by note.
const CASINOMUSIC = (() => {
  const BEAT = 60 / 126, SWING = 0.64;
  // Eight bars in F. bass: four walking notes, chord: the comping voices (MIDI numbers)
  const BARS = [
    { bass: [43, 46, 50, 52], chord: [58, 62, 65, 69] }, { bass: [48, 52, 55, 54], chord: [58, 62, 64, 69] },
    { bass: [53, 57, 60, 57], chord: [57, 60, 64, 67] }, { bass: [50, 54, 57, 56], chord: [54, 60, 63, 66] },
    { bass: [43, 50, 46, 47], chord: [58, 62, 65, 69] }, { bass: [48, 55, 52, 48], chord: [58, 62, 64, 68] },
    { bass: [53, 52, 50, 48], chord: [57, 60, 64, 67] }, { bass: [53, 48, 51, 42], chord: [57, 60, 63, 67] },
  ];
  // [beat, note, length in beats]; .5 is the swung off-beat
  const TUNE = [
    [0.5, 74, 0.5], [1, 77, 1], [2.5, 81, 0.5], [3, 79, 1], [4.5, 76, 0.5], [5, 74, 1], [6.5, 70, 1.5],
    [8, 72, 0.5], [8.5, 69, 1.5], [10.5, 72, 0.5], [11, 76, 1], [12.5, 78, 0.5], [13, 75, 1], [14.5, 72, 1.5],
    [16.5, 74, 0.5], [17, 77, 0.5], [17.5, 81, 0.5], [18, 84, 1], [19.5, 82, 0.5], [20, 80, 1], [21.5, 76, 0.5], [22, 73, 1.5],
    [24, 72, 2], [26.5, 69, 0.5], [27, 65, 1], [29, 65, 0.4], [30, 69, 0.4], [31, 72, 0.6],
  ];
  const hz = n => 440 * 2 ** ((n - 69) / 12);
  const when = b => (Math.floor(b) + (b % 1 ? SWING : 0)) * BEAT;

  function create() {
    let out = null, ctx = null, bar = 0, next = 0, playing = false, wanted = true;
    function note(freq, at, len, vol, type, partial = 0) {
      for (const [k, v] of partial ? [[1, vol], [partial, vol * 0.25]] : [[1, vol]]) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type; o.frequency.value = freq * k;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.linearRampToValueAtTime(v, at + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, at + len);
        o.connect(g).connect(out); o.start(at); o.stop(at + len + 0.03);
      }
    }
    function brush(noise, at, vol) {
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noise; f.type = 'highpass'; f.frequency.value = 5200;
      g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
      s.connect(f).connect(g).connect(out); s.start(at, (at * 0.37) % 1.5, 0.11);
    }
    function schedule(noise) {
      const b = BARS[bar % 8], t = next;
      b.bass.forEach((n, i) => { note(hz(n), t + i * BEAT, BEAT * 0.95, 0.3, 'triangle', 2); if (i % 2) brush(noise, t + i * BEAT, 0.16); });
      for (const x of [0, 1, 1.5, 2, 3, 3.5]) brush(noise, t + when(x), 0.07);
      for (const x of bar % 2 ? [0.5, 2.5] : [1.5, 3]) for (const n of b.chord) note(hz(n), t + when(x), 0.32, 0.035, 'sine', 2);
      if (bar % 24 < 16) for (const [at, n, len] of TUNE) if (Math.floor(at / 4) === bar % 8) note(hz(n), t + when(at % 4), 0.35 + len * BEAT, 0.13, 'sine', 4);
      bar++; next += 4 * BEAT;
    }
    function begin() {
      const bus = AUDIO.bus();
      if (!bus || playing || !wanted) return;
      ctx = bus.ctx;
      out = ctx.createGain(); out.gain.value = 0.42;
      const hp = ctx.createBiquadFilter(), mid = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.value = 190; mid.type = 'peaking'; mid.frequency.value = 1500; mid.gain.value = 5; lp.type = 'lowpass'; lp.frequency.value = 7500;
      out.connect(hp).connect(mid).connect(lp).connect(bus.out);
      out.tail = lp; next = ctx.currentTime + 0.1; playing = true;
    }
    function end() {
      if (!playing) return;
      const o = out;
      o.gain.setTargetAtTime(0, ctx.currentTime, 0.06);
      setTimeout(() => { o.tail.disconnect(); o.disconnect(); }, 400);
      playing = false;
    }
    return {
      start() { bar = 0; begin(); },
      stop: end,
      toggle() { wanted = !wanted; if (wanted) begin(); else end(); return wanted; },
      get on() { return wanted; },
      get playing() { return playing; },
      update() {
        begin();
        if (!playing) return;
        if (next < ctx.currentTime) next = ctx.currentTime + 0.05;   // the tab was asleep
        while (next < ctx.currentTime + 0.6) schedule(AUDIO.bus().noise);
      },
    };
  }
  return { create };
})();
