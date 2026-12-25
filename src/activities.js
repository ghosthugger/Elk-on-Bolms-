// Polling, cancelling and restarting the island must never construct a 3D scene.
function deferredScene(create) {
  let scene;
  return {
    get instance() { return scene; },
    get active() { return !!scene?.active; },
    get starting() { return !!scene?.starting; },
    start(onExit) { (scene ??= create()).start(onExit); },
    open(options) { (scene ??= create()).open(options); },
    frame(dt, width, height, time) { scene.frame(dt, width, height, time); },
    exit() { scene?.exit(); },
    close() { scene?.close(); },
    reset() { scene?.reset(); },
  };
}

// A callback from a previous visit must not act on a new game, even if active again.
function createActivityTimers() {
  const pending = new Set();
  return {
    after(fn, ms) {
      const id = setTimeout(() => {
        if (pending.delete(id)) fn();
      }, ms);
      pending.add(id);
    },
    clear() {
      for (const id of pending) clearTimeout(id);
      pending.clear();
    },
  };
}

// Features own their UI, timers and silent reset. The registry owns entry priority,
// door rearming, and the distinction between leaving normally and ending a run.
function createActivities({ casino, skipbo, birds, room, mtb, race, mushrooms,
  session, choices, elk, afloat = () => false, boat, ryds, barn, family, terrace, houseDoor, atHouseDoor, coronet,
  say, clearKeys, askStart, boardBike, chatOpen, keys }) {
  const timers = createActivityTimers();
  let knocking = false, houseArmed = true, raceArmed = true, birdsArmed = true, birdsHint = true;
  let inviteAfter = 0, bikeHint = true;

  function scene(id, game, approach) {
    return {
      id, game, approach,
      key(e) {
        if (e.code === 'Escape') game.exit();
        else if (game.active) keys[e.code] = 1;
        if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      },
      frame(dt, width, height, time) { game.frame(dt, width, height, time); },
    };
  }
  const entries = [
    {
      id: 'casino', game: casino, frame: (...args) => casino.frame(...args), key: e => casino.key(e),
      approach(dt) { if (barn && onLand() && !family?.oskarTripOn()) casino.approach(elk, dt); },
    },
    { id: 'skipbo', game: skipbo, approach: knock },
    scene('race', race, approachRace),
    scene('mtb', mtb, approachBike),
    {
      id: 'svamp', game: mushrooms, inWorld: true, mouseLook: true,
      update(dt, canEnter) { mushrooms.update(dt, elk, canEnter && !afloat()); },
    },
    {
      id: 'birds', game: birds, approach: approachBirds,
      get inWorld() { return birds.onTerrace; },
      frame(dt, width, height, time) {
        if (birds.onTerrace) birds.frame(dt);
        else if (room?.active) room.frame(dt, width, height, time);
      },
    },
  ].filter(entry => entry.game);

  function current() { return entries.find(entry => entry.game.active); }
  function onLand() { return !afloat() && !elk.swim; }
  function available() {
    return session.playing && !barn?.aboard && !chatOpen() && !knocking && !choices.asking && !mtb?.inviteOpen && !mushrooms?.resultOpen &&
      !entries.some(({ game }) => game.active || game.starting);
  }
  function knock() {
    if (!onLand()) return;
    if (Math.hypot(elk.x - houseDoor.x, elk.z - houseDoor.z) > 6) houseArmed = true;
    if (!houseArmed || !atHouseDoor(elk.x, elk.z, elk.h)) return;
    houseArmed = false; knocking = true; clearKeys();
    const back = [elk.x - Math.sin(elk.h) * 2.5, elk.z - Math.cos(elk.h) * 2.5];
    say('Knack knack… Du kliver in hos Åsa och Oskar på Hjärtstorp. Alva och Jonathan sitter vid köksbordet med en Skip-Bo-lek!', 2600);
    timers.after(() => {
      knocking = false;
      if (available() && onLand()) skipbo.start(back);
    }, 900);
  }
  function approachRace() {
    const d = Math.hypot(elk.x - coronet.x, elk.z - coronet.z);
    if (d > 9) raceArmed = true;
    if (!raceArmed || d >= 7.5) return;
    raceArmed = false;
    const inRow = afloat();
    askStart({ title: 'Coronet 32 "Cheri"', text: 'Kliv ombord och kör race med Coronet:en runt öarna i Stockholms skärgård?', yes: 'Ja, kasta loss!', no: 'Inte nu', onYes: () => {
      say('Du kliver ombord på Coronet "Cheri"… nu kastar vi loss mot Stockholms skärgård!', 2500);
      race.start(() => {
        // Swimmers return just out of reach; rowers stay in their boat.
        if (!inRow) { elk.x = coronet.x + 9.5; elk.z = coronet.z + 1; elk.h = Math.PI / 2; elk.y = Math.max(elk.y, -0.5); elk.vy = 0; }
        clearKeys();
        say('Tillbaka i viken på Bolmsö. Coronet:en ligger vid sin boj och väntar på nästa race.', 3500);
      });
    } });
  }
  function approachBike() {
    if (afloat()) return;
    const car = family.oskarWaiting();
    if (!car) return;
    const d = Math.hypot(elk.x - car.x, elk.z - car.z);
    if (d > 14) bikeHint = true;
    if (bikeHint && d < 9) { bikeHint = false; say('Oskar: "Hoppa in, älgen!" (Hoppa när du står vid bilen.)', 2600); }
    if (d < 4.8 && elk.wasAirborne) {
      clearKeys();
      family.oskarGone();
      boardBike(car);
    }
  }
  function approachBirds() {
    if (!terrace) return;
    const ox = elk.x - terrace.hx, oz = elk.z - terrace.hz;
    const lx = ox * terrace.cr + oz * terrace.sr, lz = -ox * terrace.sr + oz * terrace.cr;
    const facing = Math.sin(elk.h) * -terrace.sr + Math.cos(elk.h) * terrace.cr;
    const d = Math.hypot(elk.x - terrace.door[0], elk.z - terrace.door[1]);
    if (d > 2.4) birdsArmed = true;
    if (d > 14) birdsHint = true;
    if (Math.abs(elk.y - terrace.y) >= 0.9) return;
    if (birdsHint && d < 7) { birdsHint = false; say('Altandörren leder in till Urbans fågelrum. Gå rakt fram till dörren för att gå in!', 2600); }
    if (birdsArmed && Math.abs(lx - terrace.doorX) < 0.95 && lz > terrace.wallZ - 1.75 && lz < terrace.wallZ && facing > 0.55) {
      birdsArmed = false;
      say('Du kliver in genom altandörren…', 1500);
      birds.showRoom();
    }
  }
  // Would walking up to this entrance do anything right now? Right after a visit (or "Inte nu") it sleeps until
  // the elk has walked away a bit, and the prompt to go in must not show meanwhile.
  function ready(id) {
    switch (id) {
      case 'casino': return !!casino?.armed;
      case 'skipbo': return houseArmed;
      case 'race': return raceArmed;
      case 'birds': return birdsArmed;
      case 'svamp': return !!mushrooms?.armed;
      case 'boat': return !!boat?.state.armed;
      case 'ryds': return !!ryds?.ready();
      default: return true;
    }
  }
  function dismissPrompts() {
    timers.clear(); knocking = false;
    choices.cancel();
  }
  function cancelEntry() {
    dismissPrompts();
    mtb?.cancelInvite();
    for (const { game } of entries) if (game.starting) game.exit();
  }
  return {
    current, cancelEntry, ready,
    reset() {
      dismissPrompts();
      clearKeys();
      for (const { game } of entries) game.reset();
      houseArmed = raceArmed = birdsArmed = birdsHint = bikeHint = true;
      inviteAfter = 0;
    },
    canInvite() { return !!mtb && available() && onLand() && !family.oskarTripOn() && performance.now() > inviteAfter; },
    invite(tip) {
      mtb.invite((yes, timeout) => {
        if (yes) {
          bikeHint = true;
          if (family.startOskarTrip()) say('Oskar: "Toppen! Möt mig vid ladan uppe på Hjärtstorp. Jag hämtar Forden och sätter fatbiken på cykelhållaren." (Den röda pricken på kartan.)', 5600);
          else say('Oskar: "Äsch, Forden är inte hemma just nu. Vi tar det en annan gång!"', 3000);
        } else {
          inviteAfter = performance.now() + (timeout ? 60000 : 150000);
          say(timeout ? 'Oskar: "Du funderar visst. Säg till om du vill med!"' : 'Oskar: "Okej, en annan gång då!"', 2600);
        }
      }, tip);
    },
    update(dt) {
      if (!session.playing) return;
      for (const entry of entries) {
        if (entry.update) entry.update(dt, available());
        else if (available()) entry.approach(dt);
      }
    },
    key(e) {
      const entry = current() || entries.find(({ game }) => game.starting);
      if (!entry) return false;
      if (entry.mouseLook) {
        if (e.code !== 'Escape' || session.paused) return false;   // in the pause menu Esc closes the menu
        entry.game.quit();
      } else if (entry.key) entry.key(e);
      else if (e.code === 'Escape') entry.game.exit();
      return true;
    },
    pointerLost() {
      const entry = current();
      if (!entry?.mouseLook) return false;
      entry.game.quit();
      return true;
    },
    // the big map can stay open during a minigame played out in the world with mouse look (kantarell picking)
    allowsMap() { return !!current()?.mouseLook; },
    blocksMouseLook() {
      return room?.active || entries.some(({ game, mouseLook }) => !mouseLook && (game.active || game.starting));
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
