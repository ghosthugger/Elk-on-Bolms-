// The farm moves the tractors and checks boarding geometry. Passenger state stays
// on each tractor so clock sync and stop announcements see the previous ride.
function createWagonPassenger({ farm, elk, rotateCamera, say }) {
  function standingDeck() {
    const deck = farm.deckAt(elk.x, elk.z, elk.y);
    return deck && Math.abs(elk.y - deck.y) < 0.35 ? deck : null;
  }

  function ride({ tractor, y }, move) {
    const dh = Math.atan2(Math.sin(move.dh), Math.cos(move.dh));
    const rx = elk.x - move.ox, rz = elk.z - move.oz;
    const c = Math.cos(dh), sn = Math.sin(dh);
    elk.x = move.ox + move.dx + rx * c + rz * sn;
    elk.z = move.oz + move.dz - rx * sn + rz * c;
    elk.h += dh;
    rotateCamera(dh);
    elk.y = y;
    tractor.rider = true;
    tractor.hold = 0;
    if (!tractor.greeted) {
      tractor.greeted = true;
      say(tractor.name + ': "Välkommen ombord! Vi åker förbi kyrkan, ICA To Go i Tannåker och Bakarebo." (Hoppa för att kliva av.)', 3400);
    }
  }

  let leaving = null;   // the wagon the elk is jumping off

  function update(moves, live, dt = 0) {
    const previous = farm.tractors.find(t => t.rider);
    if (previous) previous.rider = false;
    if (!live) { leaving = null; return; }

    if (previous && elk.vy > 0) {
      // Don't pull the elk straight back onto the wagon after jumping off.
      previous.boardCd = 2.5;
      previous.left = true;
      leaving = previous;
    }
    if (leaving) {
      if (farm.hopOff(leaving, elk, dt)) return;
      leaving = null;
    }
    // The boards round the bed keep the elk aboard: only a jump takes it off
    let deck = previous ? farm.keepOnBed(previous, elk, moves.find(m => m.t === previous)) : standingDeck();
    if (previous && !deck) previous.boardCd = 2.5;
    if (!deck && farm.tryBoard(elk)) deck = standingDeck();
    if (deck) {
      const move = moves.find(m => m.t === deck.tractor);
      if (move) ride(deck, move);
      return;
    }

    const [nearest, distance] = farm.nearest(elk.x, elk.z);
    if (nearest && distance < 14 && !nearest.promptShown) {
      nearest.promptShown = true;
      say('Hoppa upp på ' + nearest.name.replace(/s$/, '') + 's hövagn!', 2200);
    }
    for (const t of farm.tractors) {
      if (Math.hypot(t.wx - elk.x, t.wz - elk.z) > 40) {
        t.greeted = false;
        t.promptShown = false;
      }
    }
  }

  return {
    get riding() { return farm?.tractors.some(t => t.rider); },
    update,
  };
}
