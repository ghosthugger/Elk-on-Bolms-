// The intro film's music: slow warm chords, a plucked figure on top and a breath of wind, synthesised note by note.
// It is only heard when the browser allows sound, which means once the player has clicked or tapped something.
const FILMMUSIC = (() => {
  const BAR = 4;   // seconds
  // MIDI numbers: a bass note and the chord above it, eight bars in D
  const BARS = [
    [38, 57, 62, 66, 69], [35, 57, 62, 66, 71], [43, 59, 62, 67, 71], [45, 57, 61, 64, 69],
    [38, 57, 62, 66, 69], [42, 57, 61, 66, 69], [43, 59, 62, 66, 71], [45, 57, 62, 64, 69],
  ];
  const TUNE = [[0, 78, 2], [2, 76, 1], [3, 74, 1], [4, 74, 3], [8, 71, 1], [9, 74, 1], [10, 78, 2], [12, 76, 3],
    [16, 78, 2], [18, 81, 2], [20, 78, 3], [24, 83, 1], [25, 81, 1], [26, 78, 2], [28, 76, 3.5]];
  const hz = n => 440 * 2 ** ((n - 69) / 12);

  function create() {
    let ctx = null, out = null, wind = null, bar = 0, next = 0;
    function note(freq, at, attack, len, vol, type) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(vol, at + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      o.connect(g).connect(out); o.start(at); o.stop(at + len + 0.05);
    }
    function schedule() {
      const [bass, ...chord] = BARS[bar % 8];
      note(hz(bass), next, 0.4, BAR + 1.2, 0.16, 'triangle');
      for (const n of chord) for (const d of [-0.6, 0.6]) note(hz(n) + d, next, 1.3, BAR + 2, 0.022, 'sawtooth');
      if (bar > 1) for (let k = 0; k < 8; k++) note(hz(chord[[0, 2, 1, 3, 2, 1, 3, 2][k]] + 12), next + k * BAR / 8, 0.01, 1.1, 0.035, 'sine');
      if (bar >= 4) for (const [at, n, len] of TUNE) if (Math.floor(at / 4) === bar % 8) note(hz(n), next + at % 4 * BAR / 4, 0.06, len + 0.7, 0.06, 'triangle');
      bar++; next += BAR;
    }
    function begin(bus) {
      ctx = bus.ctx;
      out = ctx.createGain();
      out.gain.setValueAtTime(0, ctx.currentTime);
      out.gain.linearRampToValueAtTime(0.7, ctx.currentTime + 1.2);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 2600;
      out.connect(lp).connect(bus.out);
      out.tail = lp;
      const f = ctx.createBiquadFilter(), g = ctx.createGain();
      wind = ctx.createBufferSource(); wind.buffer = bus.noise; wind.loop = true;
      f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 0.6; g.gain.value = 0.035;
      wind.connect(f).connect(g).connect(out); wind.start();
      bar = 0; next = ctx.currentTime + 0.1;
    }
    return {
      update() {
        const bus = AUDIO.bus();
        if (!bus) return;
        if (!out) begin(bus);
        if (next < ctx.currentTime) next = ctx.currentTime + 0.05;   // the tab was asleep
        while (next < ctx.currentTime + 1) schedule();
      },
      stop() {
        if (!out) return;
        const o = out, w = wind;
        o.gain.cancelScheduledValues(ctx.currentTime);
        o.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
        setTimeout(() => { w.stop(); o.tail.disconnect(); o.disconnect(); }, 1500);
        out = wind = null;
      },
    };
  }
  return { create };
})();
