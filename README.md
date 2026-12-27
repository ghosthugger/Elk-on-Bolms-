# The Elk of Bolmsö

A standalone 3D WebGL2 browser game: you are an elk roaming all of Bolmsö (Lake Bolmen, Småland) at real 1:1 scale, starting at Bollstad Hjärtstorp 2. Eat 25 of the island's 30 apples, play the minigames with the family, or cause chaos and outrun Ljungby Polis while dodging wild forest wolves. Works with no install: open `index.html` in any WebGL2 browser.

**Vill du bidra utan att kunna programmera?** Läs [BIDRA.md](BIDRA.md) (på svenska).

## Controls
- **Desktop**: Click **Start** (or the canvas) to lock your cursor for smooth 3D mouse look; press **Esc** anytime to release the cursor and pause.
  - **WASD / Arrow keys**: Trot, which never tires (`Shift` to gallop, `Alt` to walk, `Space` to jump, `Scroll` to zoom)
  - **Left Click / `F`**: Antler ram (smash mailboxes, fences, signs, Volvos, or fend off wolves)
  - **Right Click / `Q`**: Elk bellow (spooks villagers into calling 112 & alerts nearby wolves)
  - **`G`** or **Att göra** opens the 13-activity checklist, also available from Pause. Follow one destination with **Följ** or centre it with **Visa på kartan**. Tap the destination chip to stop following.
  - **`M` / `Tab`** enlarges the map. Tap a landmark for details and **Visa väg**, or an empty spot to close it.
  - **Minigames** (the Coronet race, mountain biking with Oskar, Skip-Bo, Ladcasinot in the barn, through the door facing the road, chanterelle picking, bird watching) all work the same way: walking up to one shows a start card (`1` / `Enter` = yes, `2` / `Esc` = not now), `Esc` or the **⟵ Tillbaka till Bolmsö** button always leaves, and on end screens the first button plays again and the last one goes back to Bolmsö.
  - **`1`–`9` / `Enter`** on minigame choice screens: press the button with that number badge; `Enter` picks the first one. The badges are hidden on touch screens.
  - **Intro film**: press **Visa introfilmen** on the start screen, or leave the start screen alone for 10 seconds on Wi-Fi or a computer. Any key or tap goes back.
  - **Back to the start screen**: pause (**Esc**, or **❚❚** on a phone) and choose **Till startskärmen** to change the graphics. Your run stays paused; **Fortsätt spela** takes you back.
  - **Christmas mode**: switch it on the start screen or in the pause menu.
  - **`T` / `Enter`** *(multiplayer only)*: Open text chat (`Esc` closes)
  - **`P`** or tap the online count to see activities, locate an elk on the map or mute a player. Approach a driven boat to ride along and jump to get out.
  - **`V`** *(multiplayer only)*: Join / mute experimental proximity voice chat
- **Phone / Touch**: Drag on the left half to run (push far to gallop), drag on the right half to look, and use the Jump, Ram, Call, and Zoom buttons. Tap the minimap to enlarge it.

- **Steam Deck / gamepad**: the game switches over by itself at the first stick or button you touch, and a line at the bottom shows what the buttons do.
  - **Left stick**: run in that direction (a light push walks). **Right stick**: look around, click it to zoom. Hold **R2** to gallop.
  - **A** jump, **X** antler ram, **B** bellow, **Y** Att göra, **View** (left small button) map, **Menu** (right small button) pause.
  - **Menus, start cards, Skip-Bo and the casino**: the D-pad or left stick moves a yellow frame, **A** presses, **B** goes back. In the middle of a round only **Menu** leaves.
  - **Big map**: a stick moves it, **R2 / L2** zoom, **A** tells about the place in the middle, **X** goes back to the elk.
  - **Tractor and Titanic**: left stick drives and steers, **R2** full throttle, **L2** reverse, **A** gets off.
  - **Ryds 460**: left stick rows and steers, **X** pulls the starting rope, **R2** opens the throttle, **L2** reverse, **A** gets off.
  - **Coronet race**: left stick is the wheel, **R2 / L2** push both levers (hold **L1** or **R1** for only port or starboard), **X** neutral. **Mountain biking**: left stick steers, **A** jumps and pumps, **B** brakes.
  - **Multiplayer**: D-pad up shows the players, D-pad down opens the chat (**Steam + X** brings up the Deck's keyboard).

### Setting up a Steam Deck
1. On the Deck, choose **STEAM > Power > Switch to Desktop** and open [ghosthugger.github.io/Elk-on-Bolms-/deck](https://ghosthugger.github.io/Elk-on-Bolms-/deck/) in Firefox.
2. Press **Kopiera**, open **Konsole**, paste and press Enter.
3. Go back to Gaming Mode and start **Elk on Bolmso** in the library.

The line runs [`deck/install.sh`](deck/install.sh). It installs Firefox if it is missing, adds the game to Steam in full screen and chooses the **Gamepad with Mouse Trackpad** layout, without which the browser never sees the sticks. If the sticks still do nothing, choose that layout by hand in the game's controller settings in Steam.

Runs resume automatically from the last safe spot on foot. **Spara nu** in the pause menu saves immediately. **Börja ny runda** discards a local save. Custom names sync across devices and anyone using the same name can resume the run. The default names save only on this device.

## How it's built
- Plain zero-dependency WebGL2 engine split into clean modules:
  - `src/engine.js` — WebGL2 renderer, procedural multi-scale biome-splatted terrain shader, Lake Bolmen water shader, skybox with sun & drifting clouds, particle system
  - `src/models.js` — Detailed Norway spruce, Silver birch, and Scots pine trees; 6,000+ instanced foliage meshes; 61 detailed Swedish houses/barns/shop; panoramic Lake Bolmen horizon; natural borders; articulated elk, wolves, police, and helicopter
  - `src/island.js` — Erik's original low-detail island map (shores, islets, bridge, ferry and church). It is kept for the old stylised map and parked off-map in the current game.
  - `src/audio.js` — Procedural Web Audio API synthesizer (surface-aware hoofsteps, crunches, smashes, elk bellow, Fika chime, car alarms, sirens, helicopter, wolf cues)
  - `src/police.js` — GTA-style 1★–5★ wanted system with Elk Tax villager/crate drops (bonus apples & Fika *Kanelbulle* turbo boosts), car alarm distractions, directional vision cones, forest/lake stealth evasion, Viking *Skeppssättning* sanctuaries, Polis cruisers, officers, off-road rangers, and 4★–5★ helicopter searchlight
  - `src/wolves.js` — Independent roaming Småland grey wolf (`Varg`) wildlife threat (scared off by car alarms & antler rams)
  - `src/choices.js` — number-key shortcuts and badges for the buttons on minigame choice screens, and the start card every minigame opens with
  - `src/gamepad.js` — gamepads such as the Steam Deck's controls: sticks and buttons, the frame that moves between buttons on the screen, and the line that explains them
  - `src/railings.js` — low things that stop the elk unless it jumps over them (guardrails, railings, tables)
  - Minigames: `src/race.js` (Coronet race), `src/mtb.js` (mountain biking with Oskar in Värnamo), `src/skipbo.js` (Skip-Bo), `src/casino.js` (Ladcasinot: rules and buttons), `src/casino-stable.js` (the old stable inside), `src/casino-night.js` (the sign and the visiting villagers), `src/casino-music.js` (the music from the phone), `src/cards.js` (shared shuffle and poker rules), `src/svamp.js` (chanterelles at Haganäs), `src/birds.js` & `src/birdroom.js` (bird watching with Urban)
  - The family and the rides: `src/family.js`, `src/family-cars.js` (the shapes of their three cars), `src/barn.js` (Urban and his barn tractor), `src/barn-tractor.js` (the shape of that tractor), `src/tractor-fetch.js` (Urban drives a tractor left outside for an hour back to the barn), `src/farm.js` (tractors with hay wagons), `src/bay.js` (the bay by the start house: stone piers, beaches, hidden stones and the villagers who swim), `src/boat.js` (Titanic, the rowing boat), `src/ryds.js` (the Ryds 460 with an outboard motor), `src/hull.js` (how both boats move and what stops them), `src/wake.js` (the foam behind a motor boat), `src/boat-fetch.js` (Gösta takes a boat left out for an hour back to its pole), `src/ferry.js`, `src/tannaker.js`, `src/traffic.js`
  - `src/guide.js` — Activity checklist, family tips, nearby prompts and waypoint navigation on both maps
  - `src/flyover.js` — The intro film: a drone flight over the island from the start screen. `src/flyover-assets.js` downloads its extra skies and scanned objects (`assets/textures/film/`, made by `tools/fetch_film_assets.py`) while it plays and frees them afterwards; `src/flyover-music.js` is its music, "Ut på äventyr"
  - `src/game.js` & `src/shell.html` — Pointer Lock + mobile touch controls, spring-arm camera collision, walkable jetty/bridge/ferry decks, 360° Lake Bolmen escape-prevention currents, HUD & GTA radar minimap
- The playable world is all of Bolmsö at 1:1 scale, plus Tannåker over the bridges and Sunnaryd over the ferry (see "Whole island" below). There are 30 apples, and a full run is 25 of them.
- `src/save.js` handles local and server saves. `src/mpsync.js` coordinates the ferry and farm timetable, shared boat and barn tractor, visible prop damage, player list and activity messages. Police and loot remain personal.
- `src/net.js`, `src/voice.js` & `server/` add multiplayer: other players' elks with their names above them, multiplayer-only text chat, and experimental server-relayed proximity voice chat (no P2P IP exposure) through a small Rust WebSocket relay hosted on Forsum Cloud (see `server/README.md`).
- `src/scores.js` & `supabase.sql` power the run timer, partial run ("Stop & save"), and shared Supabase high score board (falling back to on-device storage).
- `src/world.js` holds the generated full-island world data, biome splat map, and stylized minimap (`tools/build_island_world.py`; install its packages with `pip install -r tools/requirements.txt`). Hand-placed apples, villagers and props are in `tools/bollstad_objects.json`.
- `index.html` is a cache-busting loader that always fetches the latest `game.html`. To build `game.html`, run `python3 tools/build.py`. It isn't committed; the Deploy the game workflow builds it for GitHub Pages.
- `tests/` plays the game in headless Chromium on every pull request: it checks that `game.html` builds and stays under 15 MB, that the game loads on desktop and phone, and a few gameplay rules. See `tests/README.md`.

Original base imagery derived from a Google Maps satellite screenshot (© Google and its data providers).


## Realistic graphics (default)
The start screen has a **Graphics** switch. You can also reach it during a run, from the pause menu:
- **Realistic** uses photo-scanned ground, wood, roof, stone and bark textures with surface detail. It adds real-time sun shadows, rounded needle and leaf shading, and filmic colour grading.
- **Classic** keeps the original stylised look and runs faster on old phones.
- **Ultra** is only offered on computers (not on touch screens) whose browser can draw it. It uses the computer's graphics card and downloads nothing extra:
  - `src/ultra.js` draws the frame: two shadow maps, a mirror image of the world for the lake, then passes over the picture for soft shading in corners, mist with sunbeams, bloom and colour. It has four levels of detail (`ULTRA_LEVELS`). `createUltraPace` measures the framerate and picks the level. In a short dip, such as a run through dense forest, it only draws the world at a lower resolution for a while. It falls back to Realistic if the lowest is too much.
  - `src/ultra-shaders.js` holds its shaders. They go into the engine's own shaders at marks like `/*ULTRA:sky*/`, so the rest is shared with Realistic. The normal shaders ignore the marks.
  - `src/ultra-nature.js` makes the trees, the grass and their textures. The trees stand where `src/stream.js` puts them (`placeTrees`).
  - It covers the island itself. The minigames, and the two rooms in the intro film, are drawn as in Realistic.
  - The intro film is drawn in Ultra also when Realistic is chosen, on computers with a graphics card. If that is too slow, the rest of it is Realistic.

Phones automatically get smaller textures and a lighter shadow map. Textures come from `assets/`, which is downloaded by `tools/fetch_assets.py` (see `assets/MANIFEST.md` for sources and licences).


## Real map of Bollstad (first version)
*Replaced by the whole island, see the next section.* `src/world.js` was first generated by `tools/build_real.py` from real data for Bollstad / Hjärtstorp on Bolmsö: about 870 × 1650 m of playable area, with real surroundings beyond it.
- **Terrain:** Lantmäteriet Markhöjdmodell, the 1 m laser-scanned ground model. The lake bottom shelves down from the real shoreline.
- **Ground types:** Lantmäteriet Marktäcke (forest, fields, meadows, wetland, lake).
- **Place names:** Lantmäteriet Ortnamn, shown on the minimap.
- **Buildings and jetties:** Lantmäteriet's building outlines and jetties for the whole island (`assets/lm/island/byggnader.json`, made by `tools/import_topografi.py` from the owner's Geotorget download). `tools/footprint.py` splits L- and T-shaped houses into a main body and wings. Wall and roof heights and ridge directions come from Lantmäteriet's laser point cloud, measured by `tools/lm_roofs.py` in the GitHub job (mode `roofs`) into `assets/lm/island/roofs.json`.
- **Roads:** OpenStreetMap, with the Bollstad roads traced from a Min karta screenshot and aligned to the real buildings (`tools/warp.py`).
- **Gameplay objects:** apples, villagers, wolves, sanctuaries and props are placed on the real ground.

Lantmäteriet data is fetched by `.github/workflows/lantmateriet.yml` using the `LM_USER` / `LM_PASS` repository secrets. Erik's stylised island builder (`tools/build_island.py`) is unchanged and can still regenerate the old map.


## Whole island (current map)
`src/world.js` now covers all of Bolmsö at real 1:1 scale: 9.8 × 18.4 km including the surrounding lake, Tannåker across the bridge, and the ferry to Sunnaryd. It is built by `tools/build_island_world.py`.
- **Terrain:** Lantmäteriet's ground model at 4 m, stored on an 8 m grid.
- **Ground types:** Lantmäteriet Marktäcke land cover.
- **Roads, bridges, ferry route:** OpenStreetMap.
- **Bollstad core:** keeps the detailed traced roads and buildings.
- **The bay by the start house:** shoreline, stone piers, beaches, rocks and the road to the beach are placed by hand in `assets/lm/traced/hjartsvik_bay.json`.
- **Landmarks:** the church at Bolmsö kyrka (northwest, by the Sunnaryd ferry), the two real Tannåker bridges, and the village shop next to Båtbaren in Tannåker.
- **Tractors:** ten drive the real roads between Bolmsö kyrka, the Tannåker shop and Bakarebo (`src/farm.js`). The elk can jump onto a hay wagon and ride along.
- **Streaming:** `src/stream.js` builds terrain, forest and ground cover in 128 m tiles around the elk and frees tiles left behind. Buildings and roads are grouped in 512 m tiles, and a low-detail far landscape fills the view beyond.
- **Houses:** every building on the island, from Lantmäteriet's building outlines.
- **Loading:** `index.html` reads `version.txt` and only re-downloads the game when it has changed.

## Contributing
Contributions are welcome. Every change must follow [CONSTITUTION.md](CONSTITUTION.md). Coding agents start from [AGENTS.md](AGENTS.md), and pull requests are reviewed by Claude using [REVIEW.md](REVIEW.md).
