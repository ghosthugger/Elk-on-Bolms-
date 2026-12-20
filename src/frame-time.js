// A slow frame still costs its full wall time even when physics skips part of it.
function createFrameTime() {
  let average = 1 / 60;
  return {
    get fps() { return 1 / average; },
    advance(seconds) {
      if (seconds > 0) average += 0.05 * (seconds - average);
      return seconds > 0 && seconds < 0.5 ? Math.min(0.05, seconds) : 0.016;
    },
  };
}
