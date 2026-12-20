// An activity exposes its existing active state, whether it replaces the world,
// and an optional frame callback. DOM-only games do not need a render loop.
function createActivities({ casino, skipbo, birds, room, mtb, race, mushrooms }) {
  function scene(id, game) {
    return {
      id, game,
      frame(dt, width, height, time) { game.frame(dt, width, height, time); },
    };
  }
  const entries = [
    { id: 'casino', game: casino, frame: dt => casino.frame(dt) },
    { id: 'skipbo', game: skipbo },
    {
      id: 'birds', game: birds,
      get inWorld() { return birds.onTerrace; },
      frame(dt, width, height, time) {
        if (birds.onTerrace) birds.frame(dt);
        else if (room?.active) room.frame(dt, width, height, time);
      },
    },
    scene('mtb', mtb),
    scene('race', race),
    { id: 'svamp', game: mushrooms, inWorld: true },
  ].filter(entry => entry.game);

  function current() { return entries.find(entry => entry.game.active); }
  return {
    current,
    blocksMouseLook() {
      return room?.active || entries.some(({ game, id }) => id !== 'svamp' && (game.active || game.starting));
    },
    frame(dt, canvas, scale, time) {
      const entry = current();
      if (!entry) return false;
      const exclusive = !entry.inWorld;
      entry.frame?.(dt, Math.max(1, Math.round(canvas.clientWidth * scale)),
        Math.max(1, Math.round(canvas.clientHeight * scale)), time);
      return exclusive;
    },
  };
}
