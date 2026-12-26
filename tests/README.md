# Tests

These tests play the game in a real browser (headless Chromium) and check that it still works. They run on every pull request in the **Tests** GitHub workflow (`.github/workflows/tests.yml`), and you can run them on your own computer too.

The game itself still has no dependencies. Only the tests need [Playwright](https://playwright.dev), and it is installed in this folder only.

## What is checked

The **game.html builds** job checks that every file in `src/` is valid JavaScript, that `python3 tools/build.py` builds `game.html`, and that it stays under 15 MB (constitution rule 14). `game.html` isn't committed, and `npm test` builds it first.

The build job also tests placeholder counts, module coverage and the UTF-8 size limit. Run `python3 -B -m unittest discover -s tests -p 'test_build.py'` from the repository root.

`test_deck_install.py` runs the Steam Deck installer (`deck/install.sh`) against a pretend Deck in a temporary folder.

Separate jobs run the locked Rust suite, the two PostgreSQL tests against a disposable PostgreSQL 17 service (see `server/README.md`), and `npm run test:relay` with two local browser clients.

The **Play-test in Chromium** job opens `game.html` and plays it. It is split in three parts that run at the same time, each with a third of the test files:

- `loader.test.mjs`: opens the real `index.html` locally, checks versioned loading, timestamp fallbacks and download errors, and verifies that missing local assets are reported.

- `smoke.test.mjs`: the game loads without errors and starts, on a desktop and on a phone-sized touch screen (constitution rule 10). On the desktop the elk trots with W. On the phone the touch buttons show and Hoppa makes the elk jump.
- `rules.test.mjs`: short scripted scenes.
  - **Rule 7:** the elk gallops past villagers without touching anything, and no one calls the police.
  - **Mischief:** ramming a mailbox smashes it and raises police heat.
  - **Apples:** eating an apple counts up, and the run ends at 25.
  - **Coronet:** walking up to the boat shows the start card, the race starts, and Esc brings the elk back to Bolmsö.
  - **MTB records:** the trail and the pump track each save their own best time.

- `world.test.mjs`: the safety net for changing the game's core (`game.js`, `police.js`, `wolves.js`).
  - **Collision:** galloping at a house, from the front and from the side, stops the elk at the wall.
  - **Ramming a house:** headbutting a wall gives police heat ("Skallade en stuga!").
  - **Water:** the elk swims in deep water near the Coronet's buoy and walks again on land.
  - **Gaits:** galloping uses up stamina and trotting doesn't.
  - **Police:** smashing mailboxes gives a star, and an elk that stands still gets caught, unhurt.
  - **Wolves:** a pack can end the run, and wolves bring no police (rule 7).
  - **Restart:** a new run starts clean, so the same keys lead to the same place.

- `gamepad.test.mjs`: the game with nothing but a (pretend) gamepad on a Steam Deck-sized screen: the start screen, running, looking, the map, "Att göra", Titanic, all minigames' menus and controls, the end screen, and the keyboard taking over again.
- `start-screen.test.mjs`: the pause menu opens the start screen on a computer and a phone. The graphics can be switched there, the same run goes on afterwards, Esc goes back to the pause menu, and a new round starts clean.
- `wagon-ferry.test.mjs`: the elk stays on a hay wagon until it jumps off, isn't pulled back afterwards, galloping past a stopped wagon doesn't pull it aboard galloping into it stops the elk, a wagon that starts pushes the elk aside instead of dragging it along, tractor and wagon stand on the roadway of the Tannåker bridges, Urban's tractor stops at trees and wagons, and the elk trots dry from the road onto the ferry pier on both shores.
- `entrances.test.mjs`: the prompts at the casino, the mushroom basket and Titanic only show while the entrance reacts, and Oskar's red dot shows on both maps, and he picks up an elk that waits in the road just before the meeting point.
- `world-data-unit.test.mjs`: checks of `src/world.js` without a browser: no building stands on a stone ship or inside another building, no road runs through a building, no villager stands inside a house, and no bins stand under the terrace of the start house.
- `casino.test.mjs`: Ladcasinot. The door is on the road side, a quarter in from the right. The sign goes up and villagers walk in, the bicycle wheel stops with the winning number at the zip tie, the cards lie on the box door, and the phone's music follows its button (screenshots `casino-sign`, `casino-stable`, `casino-wheel` and `casino-cards`). The bets, darts, poker and robbery are played too.
- `drawing.test.mjs`: Titanic's floor lies above the waterline, the moored boats are not made of stone, the page never shines through the picture, the noise in the ground is as fine 9 km north as at home, and lights under the lake are dimmed by the water.
- `ryds.test.mjs`: the Ryds 460 in front of the start house. Its motor can't be started by the shore, the elk rows out, pulls the rope three times and does 20 knots, the motor stops when it gets shallow, land stops the boat, it ties up again at its buoy, Gösta takes it home after an hour, the phone's ram button starts it, and other players see who drives it.
- `bay.test.mjs`: the bay by the start house. Trees hide the public beach from the house. The elk stands dry on the stone pier and the platform, the hedge and flagpole are solid, a boat moves freely in open water but runs onto a hidden stone and against jetties and the Coronet, and villagers walk to the public beach, swim and go home without a calm elk getting any police heat (screenshots `bay-*`).
- `solid-things.test.mjs`: the elk stands on the porch, the terrace and Qstar's tarmac, and guardrails, the terrace railing and table and the petrol pump stop its front as well as its body. The same goes for other houses' porches and the stones of a stone ship. The elk cannot walk in under a low bridge or the terrace, or float up outside the terrace, and nothing throws it sideways when it turns.
- `small-things.test.mjs`: small glitches from the playtests, in one loaded game: wrong or doubled texts, decimal commas, buttons and prompts that cover each other, a tap on the big map that also pressed what lay under it, Esc in the pause menu while picking kantareller, coming out from Skip-Bo, dragging to look round in the bird room, and the family's parked cars, the light posts at Qstar and the guardrails being solid.
- `camera.test.mjs`: a spruce between the camera and the elk is see-through right in front of the elk, and still there beside it (screenshot `elk-behind-tree`). With a house right behind the elk, the house is cut away instead of hiding it (screenshot `elk-before-house`).
- `barn.test.mjs`: Urban's tractor drives out through the gable, and the wall inside keeps the tractor and the elk out of the casino's half.
- `touch-layout.test.mjs`: the pause menu and the Coronet race on a phone. On a phone held sideways the big map leaves room for the stars, the followed place and the warnings, a KAOS score and the police's search keep apart from it and each other in six window sizes, with no touch buttons sticking out, a tap on a name opens its card, the steering hint keeps off buttons and prompts, and the Skip-Bo board fits (screenshots `map-landscape`, `skipbo-landscape`).
- `menus.test.mjs`: the key bar follows what the elk is on (on foot, tractor, boat), "Att göra" leads back to the pause menu it was opened from, the world stands still behind the kantarell result card, "Spela igen" never reloads the page, the sound button turns the sound off and on, and the boat explains touch steering on a phone.
- `map-labels.test.mjs` (no browser): labels on the maps stay inside the panel. Place names, landmark labels and the arrows at the edge never cover each other, the icons of places or the elk's arrow, at any zoom.
- `people.test.mjs`: the family and Urban walk and bike round the houses, never through them, Urban gets off his bike when he reaches his other house, and Gösta swims out to the boat before he sits in it.
- `multiplayer.test.mjs`: two elks on the island through a pretend relay. A muted player's chat and race wins don't show until they are unmuted.
- `svamp-play.test.mjs`: the big map while picking kantareller, Lisa and Åsa keep clear of the elk, and the result card names the one who picked the most.
- `police-services.test.mjs` (no browser): villagers, road routing, smashed props and the police. A little heat cools down to nothing by itself (rule 7).
- `riders.test.mjs`: people on bikes sit on the saddle, hold the handlebar and keep their feet on the pedals. The seat point `HUMAN.SEAT` matches the sitting body of both the man and the woman, `HUMAN.ride` puts both hands on the grips and both feet on the pedals all the way round, on the family's bikes and on Oskar's fat bike, and someone in the family gets on a bike and rides (screenshot `family-rider`). Urban sits on the saddle of his own bike with his hands on the grips (screenshot `urban-rider`).
- `minigame-visuals.test.mjs`: bird heads stay inside the eyepiece with all three kinds of gear, Oskar fits in the car with his hands by the wheel, HOPP! and BROMSA! keep off the message, the pump track has no holes and its meter shows the curve inside its box, boards lean with the banked curves, race buoys are red to port, the Santa belt keeps off the ferry's lettering, and in Christmas mode the pump track has snow and the bird room looks out on a night.
- `ultra.test.mjs`: Ultra graphics. The level follows the framerate, Ultra draws the shore without WebGL errors (screenshots `ultra-shore` and `ultra-shore-1`), everything it made is freed when it is switched off, and phones are not offered it. The intro film uses it when the game is set to Realistic (screenshot `ultra-film`), and gives everything back.
- `flyover.test.mjs`: the intro film. The button plays it through every shot and both rooms, and all its graphics are freed afterwards. It starts by itself only on Wi-Fi and before the game has started. Keys, taps and "Spela" leave it, a paused run is unchanged, it plays even if its files can't be fetched, and the camera keeps clear of walls, trees and roofs (screenshots `film-*`).

Screenshots are saved in `tests/output/` and uploaded with the workflow run as `play-test-screenshots-1` and `play-test-screenshots-2`.

## Running them yourself

You need Node.js 22 or newer.

```sh
cd tests
npm ci
npx playwright install chromium
npm test
```

Run the fast logic tests without a browser from `tests/` with `node --test *unit.test.mjs frame-time.test.mjs session.test.mjs police-services.test.mjs`.

For a separate end-to-end test, install stable Rust and run `npm run test:relay` from `tests/` after the browser setup above. This builds the locked Rust server and starts it on a temporary port with in-memory storage. Two browser clients check movement, shared damage and independent police heat. A fresh browser context checks that the server restores the saved elk. The test shuts down the relay when done.

Run one test with `npm test -- --test-name-pattern="rule 7"`. To use a Chrome that is already installed, set `CHROME_PATH`, for example `CHROME_PATH=/usr/bin/google-chrome npm test`.

## Frame-time baseline

Run `npm run benchmark` from `tests/` with other browser tests stopped. Seed 42 starts in the yard, then holds W. Each scene discards five warm-up frames and measures 30 real animation-frame intervals while rendering one fixed 1/60 s simulation step per frame.

One local run on macOS arm64, headless Chrome 159.0.8154.112 via `CHROME_PATH`, 960 × 600 with SwiftShader, loaded in 12.4 s:

| Scene | Median interval | p95 interval |
| --- | ---: | ---: |
| Yard | 1433.3 ms | 1533.3 ms |
| Trotting | 1516.6 ms | 3283.3 ms |

These are software-renderer measurements, not hardware GPU or phone results. Compare repeated runs on the same setup, not against a universal CI threshold.

## How the tests control the game

Opening `game.html?test` turns on test mode. Nothing changes for players, who never open the page this way. Test mode can't save a high score, so it can't be used to cheat on the shared board.

- `Math.random` gives the same numbers on every run, so a test plays out the same way each time. `?test=7` picks another seed.
- `window.__test` lets a test run the game by hand. A browser without a graphics card draws only a frame or two per second, so the tests don't wait in real time. Instead `__test.step(n)` runs `n` frames of 1/60 s each without drawing them, which takes a few milliseconds. That goes for the minigames too.

| Call | What it does |
| --- | --- |
| `step(n, dt, draw)` | Run `n` frames of `dt` seconds (default 1/60). If `draw` is true, the last frame is drawn. |
| `restart()` | Start a new run, as the end screen's play-again button does. |
| `resume()` | Give the clock back to the browser. |
| `teleport(x, z, h)` | Put the elk at a point, facing heading `h` (0 = +z, π/2 = +x). The camera turns with it, so W runs that way. |
| `face(h)` | Turn the camera so W runs towards heading `h`. |
| `eye()` | Where the camera is. |
| `state()` | Apples eaten, run time, whether the run has ended, the elk, police stars and heat, why heat went up (`why`), the start card and which minigame is open. |
| `villagers()`, `apples()`, `props(type)`, `coronet()` | Where things are in the world. |
| `buildings(x, z, r)` | Building colliders within `r` m: centre, half-sizes `hw`/`hd` and axis `c`/`s`. |
| `wolves()` | Where each wolf lives (`x`, `z`) and how far it patrols (`r`). |
| `film` | The intro film: `start()`, `stop()`, `state()` and `seek(shot, t)`. It only starts by itself in test mode if the address also has `&film`. |
| `ground(x, z)` | Ground height at a point. Below about -1.3 the elk swims. |

The harness (`harness.mjs`) keeps the tests offline. No high scores are read or saved, and no multiplayer server is joined.

## Adding a test

Write the scene the way a player would play it: put the elk somewhere, hold or press keys (`g.hold(['ShiftLeft', 'KeyW'], 5)`, `g.press('KeyF')`), run the clock with `g.seconds(s)`, and check `g.state()`. If you need to know something the game doesn't expose yet, add it to `window.__test` at the end of `src/game.js`.

A good test checks a rule in [CONSTITUTION.md](../CONSTITUTION.md) or something [gamedescription.md](../gamedescription.md) promises, so that a later change can't quietly break it.
