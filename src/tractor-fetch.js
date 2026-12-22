// Urban fetches the grey tractor when an elk leaves it outside the barn for an hour.
// Online the relay keeps the hour for the shared tractor and sends it home (barn.js calls sentHome);
// offline this module counts the hour itself, by the clock on the wall: it keeps going while the game
// is paused or in the background, and Urban comes as soon as the game runs again after the hour. If the elk is close enough to see the tractor, Urban
// turns up, climbs on and drives off towards the barn; out of sight it simply stands in the barn again.
const TRACTORFETCH = (() => {
  const WAIT = 3600;      // seconds parked outside before Urban comes for it
  const SEEN = 160;       // closer than this the elk watches Urban drive away
  const GONE = 190;       // once he is this far from the elk the tractor is put back in the barn
  const MAX_DRIVE = 120;  // seconds of driving before he is assumed to have made it home

  // clock(): seconds by the wall clock (game.js passes the game clock in test mode).
  function create(barn, say, clock = () => Date.now() / 1000) {
    const tr = barn.tractor, ur = barn.urban;
    const f = { since: null, driving: false, t: 0, stuck: 0, lastX: 0, lastZ: 0, urbanBefore: null };
    const known = () => barn.state.keys || barn.state.open;

    function finish() {
      barn.park();
      if (f.driving) Object.assign(ur, f.urbanBefore, { wait: 0 });
      f.driving = false; f.urbanBefore = null; f.since = null;
    }
    // The tractor goes home. elk: where the player is now.
    function start(elk) {
      if (f.driving || tr.aboard || barn.home()) return;
      f.since = null;
      const seen = elk && Math.hypot(elk.x - tr.x, elk.z - tr.z) < SEEN;
      // Not while he is off shopping in the Kia (family.js) or already busy on the tractor.
      if (!seen || (ur.state !== 'idle' && ur.state !== 'bike')) {
        finish();
        if (known()) say('Urban har hämtat traktorn som stod ute och kört hem den till ladan.', 4200);
        return;
      }
      f.urbanBefore = { state: ur.state, x: ur.x, z: ur.z, h: ur.h, d: ur.d, dir: ur.dir, tx: ur.tx, tz: ur.tz, home: ur.home, t: ur.t };
      f.driving = true; f.t = 0; f.stuck = 0; f.lastX = tr.x; f.lastZ = tr.z;
      ur.state = 'tractor'; ur.x = tr.x; ur.z = tr.z;
      say('Urban: "Har traktorn stått här ute i en timme nu? Jag kör hem den till ladan."', 4500);
    }
    barn.sentHome = () => start(lastElk);

    let lastElk = null;
    function update(dt, elk, online) {
      lastElk = elk;
      if (f.driving) return drive(dt, elk);
      if (tr.aboard || tr.remoteDriver || barn.home() || online) { f.since = null; return; }   // online the relay keeps the time
      f.since ??= clock();
      if (clock() - f.since >= WAIT) start(elk);
    }
    function drive(dt, elk) {
      if (tr.remoteDriver) { finish(); return; }   // another elk took it on the way
      const [tx, tz] = [barn.door.x + barn.door.ux * 6, barn.door.z + barn.door.uz * 6];
      const want = Math.atan2(tx - tr.x, tz - tr.z), dh = Math.atan2(Math.sin(want - tr.h), Math.cos(want - tr.h));
      barn.drive(dt, Math.abs(dh) > 1.2 ? 0.25 : 0.6, Math.max(-1, Math.min(1, -dh * 2)), false, true);
      ur.x = tr.x; ur.z = tr.z; ur.h = tr.h;
      f.t += dt;
      // Out of sight, at the door, blocked by the lake or a wall, or taking too long: he made it home.
      if ((f.stuck += dt) > 2) {
        if (Math.hypot(tr.x - f.lastX, tr.z - f.lastZ) < 1.5) return finish();
        f.stuck = 0; f.lastX = tr.x; f.lastZ = tr.z;
      }
      if (Math.hypot(tx - tr.x, tz - tr.z) < 4 || f.t > MAX_DRIVE || !elk || Math.hypot(elk.x - tr.x, elk.z - tr.z) > GONE) finish();
    }
    // A restart has already put Urban and the tractor back (barn.reset).
    function reset() { f.driving = false; f.urbanBefore = null; f.since = null; }
    // Tests: pretend the tractor has stood outside for this many seconds.
    const leftFor = s => { f.since = clock() - s; };
    return { update, start, reset, leftFor, state: f, WAIT };
  }
  return { create };
})();
