// Gösta fetches the little wooden boat when an elk leaves it somewhere else than at its pole for an hour.
// Online the relay keeps the hour for the shared boat and sends it home (boat.js calls sentHome);
// offline this module counts the hour itself, by the clock on the wall: it keeps going while the game
// is paused or in the background, and Gösta comes as soon as the game runs again after the hour. If the elk is close enough to see the boat, Gösta turns up,
// climbs in and takes it back to the pole on the electric motor; out of sight it is simply moored again.
const BOATFETCH = (() => {
  const WAIT = 3600;      // seconds left out before Gösta comes for it
  const SEEN = 160;       // closer than this the elk watches Gösta take it home
  const GONE = 190;       // once he is this far from the elk the boat is moored at the pole again
  const MAX_DRIVE = 150;  // seconds of driving before he is assumed to have made it home

  // boat: BOAT.create(). gosta(): Gösta's person in family.js (or null). shore: where he steps ashore.
  // clock(): seconds by the wall clock (game.js passes the game clock in test mode).
  function create(boat, gosta, shore, say, clock = () => Date.now() / 1000) {
    const b = boat.state;
    const f = { since: null, driving: false, t: 0, stuck: 0, lastX: 0, lastZ: 0, before: null, nagCd: 0 };

    function finish(moored) {
      const g = gosta();
      if (f.driving) {
        boat.npcLeave(!moored);   // at the pole he ties up; anywhere else the boat is simply back
        if (g) {
          if (moored) Object.assign(g, { x: shore[0], z: shore[1], y: 0, act: 'stand', q: [] });
          else Object.assign(g, f.before);
          g.fetching = false;
        }
      } else boat.npcLeave(true);
      f.driving = false; f.before = null; f.since = null;
    }
    // The boat goes home. elk: where the player is now.
    function start(elk) {
      if (f.driving || b.aboard || b.npc || boat.home()) return;
      f.since = null;
      const g = gosta();
      const seen = elk && Math.hypot(elk.x - b.x, elk.z - b.z) < SEEN;
      // Not while he is out in the Volvo, swimming with Yvonne or away on a minigame.
      if (!seen || !g || g.inCar || g.away || g.mode === 'swim' || g.fetching) {
        finish(false);
        say('Gösta har hämtat Titanic som låg ute och förtöjt den vid pålen igen.', 4200);
        return;
      }
      f.before = { x: g.x, z: g.z, y: g.y, h: g.h, act: g.act, mode: g.mode, q: g.q };
      f.driving = true; f.t = 0; f.stuck = 0; f.lastX = b.x; f.lastZ = b.z;
      boat.npcBoard();
      g.fetching = true; g.q = []; g.act = 'boat'; g.waitElk = 0;
      say('Gösta: "Har Titanic legat här ute i en timme nu? Jag tar hem den till pålen."', 4500);
    }
    boat.sentHome = () => start(lastElk);

    let lastElk = null;
    function update(dt, elk, online) {
      lastElk = elk;
      if (f.driving) return drive(dt, elk);
      if (b.aboard || b.remoteDriver || b.npc || boat.home() || online) { f.since = null; return; }   // online the relay keeps the time
      f.since ??= clock();
      if (clock() - f.since >= WAIT) start(elk);
    }
    function drive(dt, elk) {
      if (b.remoteDriver || !b.npc) return giveUp();   // another elk took it on the way
      const g = gosta(), hm = boat.npcHome();
      const d = boat.npcDrive(dt, hm.x, hm.z);
      if (g) { const st = boat.npcSeat(); g.x = st.x; g.z = st.z; g.h = st.h; g.y = st.y; g.act = 'boat'; }
      f.t += dt;
      f.nagCd = Math.max(0, f.nagCd - dt);
      if (elk && f.nagCd <= 0 && Math.hypot(elk.x - b.x, elk.z - b.z) < 2.6) {
        f.nagCd = 5;
        say('Gösta: "Nej du, nu tar jag hem Titanic till pålen!"', 2400);
      }
      // Out of sight, at the pole, stuck on a shore or a rock, or taking too long: he made it home.
      if (d < 4) return finish(true);
      if ((f.stuck += dt) > 3) {
        if (Math.hypot(b.x - f.lastX, b.z - f.lastZ) < 1.5) return finish(false);
        f.stuck = 0; f.lastX = b.x; f.lastZ = b.z;
      }
      if (f.t > MAX_DRIVE || !elk || Math.hypot(elk.x - b.x, elk.z - b.z) > GONE) finish(false);
    }
    // Gösta lets go and goes back to what he was doing; the boat stays where it is.
    // Also on a restart, which has already put the boat back at its pole (boat.reset).
    function giveUp() {
      const g = gosta();
      if (f.driving && g) { Object.assign(g, f.before); g.fetching = false; }
      f.driving = false; f.before = null; f.since = null;
    }
    // Tests: pretend the boat has been left out for this many seconds.
    const leftFor = s => { f.since = clock() - s; };
    return { update, start, reset: giveUp, leftFor, state: f, WAIT };
  }
  return { create };
})();
