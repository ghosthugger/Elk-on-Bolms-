// Keep overlays and activities independent of the run. A delayed pointer-lock
// notification may resume a paused run, but must never resurrect a finished one.
function createGameSession({ onPause, onReset } = {}) {
  let mode = 'intro';
  return {
    get mode() { return mode; },
    get started() { return mode !== 'intro'; },
    get live() { return mode === 'playing' || mode === 'paused'; },
    get playing() { return mode === 'playing'; },
    get paused() { return mode === 'paused'; },
    get ended() { return mode === 'finished'; },
    start() { mode = 'playing'; onReset?.(); },
    pause() {
      if (!this.playing) return;
      mode = 'paused';
      onPause?.();
    },
    resume() { if (mode === 'paused') mode = 'playing'; },
    togglePause() { if (this.paused) this.resume(); else this.pause(); },
    finish() {
      if (!this.live) return;
      mode = 'finished';
      onReset?.();
    },
  };
}
