# Elk on Bolmsö: code and architecture review

Reviewed against [main at 5bc90c1](https://github.com/ghosthugger/Elk-on-Bolms-/tree/5bc90c1c849aadefab0e13abbf51f6e1025268c0), after [#38: Protect saved runs and scores, strengthen the relay and split game systems](https://github.com/ghosthugger/Elk-on-Bolms-/pull/38) merged. This is an **open-work list**. Original finding IDs are retained for cross-reference; gaps are intentional. Section 9 ranks the next changes, not the work already merged.

## 1. Assessment

**Protect existing progress before adding more features.** A delayed welcome can still let a new run supersede a better server save. A separate leaderboard edge case can tell players that a score was saved locally when it was not retained. Both were reproduced in isolated tests, not observed in production.

Keep the dependency-free browser game, generated geography, Rust relay and browser play-tests. The main architectural cost is still the number of places that must change together for a new activity. Prefer small extractions with behavior tests over a rewrite. The [constitution](CONSTITUTION.md) remains the source of project rules.

## 2. Review feedback checked against the code

The [initial review](https://github.com/ghosthugger/Elk-on-Bolms-/pull/38#issuecomment-7892258658) and [follow-up](https://github.com/ghosthugger/Elk-on-Bolms-/pull/38#issuecomment-7892319675) raised no constitutional blocker. These details matter for future changes:

- **Randomness:** `src/shell.html:353–358` replaces `Math.random` before loading the game in `?test=SEED` mode. `tests/police-services.test.mjs:7–30` uses that bootstrap and checks villager timing at initialization and across ten resets with matching and different seeds. `src/police-draw.js` has no direct `Math.random()` call in this revision. Do not introduce a second generator to fix an unconfirmed problem. This test does not prove full-game determinism.
- **Module boundaries:** `game.js` is 3,093 lines, not 3,400. Session transitions, activity frame dispatch and minimap rendering are separate. `police.js` is 1,487 lines; routing, spatial queries, village simulation and drawing no longer need to be extracted. Rule 17 is a guideline for substantial changes, not a reason to cut files at arbitrary line numbers.
- **Deployment:** when `DATABASE_URL` is configured, failed database initialization stops startup. An unset or blank value explicitly selects volatile memory. Verify which mode is intended and confirm the running release can load and persist a test save in a controlled environment. A successful image build or HTTP health check alone does not prove persistence. See `server/src/main.rs:34–45` and `server/README.md`.
- **Delivery:** the relay handles JSON **and binary voice frames** (`server/src/relay.rs:308,1070`). Accepted smash events use reliable delivery to other players; a full recipient queue can force a disconnect. Motion remains best-effort. Reliable delivery is not a guarantee of permanent event history.

## 3. Reproduced issues and quick fixes

### A. High: a late welcome can overwrite a better server save

The pre-welcome **leave** path now keeps a separate candidate. The remaining problem is the ordinary **autosave after the welcome timer expires**. `src/save.js:8,180–186` stops waiting after five seconds. `src/game.js:2307` also autosaves at five seconds. A tick between timeout and welcome can write a normal local save even though `src/net.js:256–257` cannot send it yet.

Reproduced with `src/save.js` in a Node VM, in-memory storage, a controlled clock and a recording send callback:

1. Start a named run with no local save and `setName('Ada', true)`. The server holds eight apples saved 60 seconds earlier.
2. Fire the five-second timeout, then request a tick save with zero apples while the socket is not ready.
3. At 5.5 seconds deliver the server welcome. The client applies no server state and sends **zero apples** back. The fresh local timestamp wins in `pickNewer` (`src/save.js:134–145,275–320`).

**Next:** keep offline saving available but preserve the distinction between a provisional run and a reconciled save. Add a test that actually fires the timer, covers both event orders and reload, and asserts that a stale empty run is not uploaded. Include an intentional new run and genuine offline progress so that a blanket “most apples wins” rule cannot regress restarts.

### B. Medium: local high-score feedback can be false

`src/scores.js:18–23` sorts and truncates to ten entries before writing. With ten 25-apple entries and a new two-apple score, `saveLocal` returned `true` but the new record was absent. If the remote POST fails, `src/scores.js:109–114` can then say **Sparad lokalt**. A successful storage write is not the same as retaining the new result.

**Next:** distinguish a retained score, a score outside the top ten and a storage failure. Test all three with a failed POST and retry. Do not duplicate local entries or imply that an unconfirmed remote write definitely failed.

### Other small changes

| Original ID | Action | Evidence at this revision |
|---|---|---|
| 8 | Calculate rendering FPS from measured frame intervals, not the simulation delta. A 100 ms frame contributes 20 FPS rather than 10; long stalls can contribute about 62.5. | `src/game.js:2604–2614` |
| 11 | Assign stable debug references at initialization rather than every frame. | `src/game.js:2660` |
| 13 | Define a single client name policy and test compatibility with Rust. JS slices UTF-16 code units; Rust takes characters. Include mixed case, composed accents and non-BMP names. | `src/game.js:2020`, `src/net.js:218`, `src/save.js:11,174`, `server/src/filter.rs:87,120–124` |
| 14, 60 | Require one of each shell placeholder, unique manifest entries and no unintended unlisted modules or empty generated assets. Missing listed files already fail on read. | `tools/build.py:6–61` |
| 15, 18 | Report UTF-8 bytes and enforce rule 14 on the actual artifact. The printed size uses characters; a reproducible file can still exceed the limit. | `tools/build.py:65`, `.github/workflows/tests.yml:31–40` |
| 16 | Align the Pages workflow comment with contributor instructions and CI. Keep committing both generated files while CI checks them. | `.github/workflows/pages.yml:3–6`, `AGENTS.md`, `.github/workflows/tests.yml:34–40` |
| 17 | Run Rust tests as a PR check independent of publishing an image. The image workflow tests qualifying pushes, not every PR. | `.github/workflows/elk-server-image.yml:10–36` |

## 4. Architecture backlog

These are design recommendations, not claims of observed gameplay failures.

### Browser and world

| ID | Remaining work |
|---|---|
| 19, 24 | Extract camera and elk rendering next (`src/game.js:1800,2348`), then HUD, controls and pickups. Give one owner responsibility for coordinated position, velocity, heading and camera changes on teleport and restore. |
| 21 | `src/activities.js` dispatches frames and exposes active state. Move remaining entry, input, cancellation and reset decisions behind the activity boundary. A new activity should not need a new branch in the world loop. |
| 22 | `src/game.js:2604–2785` still mixes simulation, presentation and activity entry. Preserve the no-draw test path while isolating a simulation step. |
| 23, 26 | Pass feature dependencies explicitly where globals hide ownership. Replace opaque aliases such as `SBX` and `BDX` when touching those boundaries, not in a mass rename. |
| 25 | Extract wagon attachment, rotation, boarding cooldowns and ownership from `src/game.js:2618–2657`. Share passenger transitions without forcing identical boat and tractor physics. |
| 28 | Compare remaining movement and visibility queries against `src/world-services.js` and `SOLID` before consolidating. Preserve intentional differences in padding, terrain and water behavior. |
| 29 | Persist stable apple IDs, or version and migrate the existing index mapping. Reordering generated apples can silently restore different objects (`src/save.js:40–65`, `src/game.js:1962`). Test an old save against a reordered fixture. |
| 30 | Keep goals, activity identifiers and timing rules owned by their subsystems. Test cross-language limits and cooldowns rather than introducing one global configuration file. |
| 31, 32 | Split `src/models.js` by model category when next substantially changed. Separate authored dialogue and location content from simulation code where it helps contributors. |

### Persistence and multiplayer

**The relay mutex is not the only source of delay.** The hello handler awaits the lookup without holding that shared lock (`server/src/relay.rs:385`). But database-backed loads, saves and chat use one ordered worker (`server/src/store.rs:184–202,446–470`). Three two-second attempts and two backoffs can consume about 6.75 seconds for one operation, before queueing time. That exceeds the client welcome timer in section 3. Other requests behind it can also wait. This is a latency risk inferred from code, not a measured production outage.

| ID | Remaining work |
|---|---|
| 36 | Make conflict resolution explicit for resets, different devices, clocks and provisional snapshots. Consider run IDs and revisions if the cases cannot be resolved reliably from the current format. |
| 37 | Keep the existing snapshot, normalization and comparison functions independently testable. Separate storage access from network timing and acknowledgement handling as this logic evolves. |
| 38 | Add shared JS/Rust message examples and compatibility tests. Preserve existing capability detection for timestamps, voice and acknowledgements (`src/net.js:130–149,256–262`). |
| 39 | Test divergence after reconnect, expiry and vehicle handover before adding periodic resynchronization. Welcome already includes shared state; smash history is bounded to 256 IDs and five minutes. |
| 40 | Separate connection handling, snapshots and world rules in the 1,253-line `server/src/relay.rs` while keeping a clear state owner. |
| 41 | Measure queue depth, wait time, join latency, retries, failed writes and disconnects without recording player content. Test slow and unavailable storage before changing ordering or concurrency. |

## 5. Performance and rendering

`game.html` is **10,450,028 bytes** uncompressed, up 7,681 bytes from the original review. This excludes separately requested assets. World data (7,892,769 bytes), characters (1,070,955) and boat data (415,012) account for about 90% of the page. File size alone says little about real phone performance.

| ID | Next measurement or decision |
|---|---|
| 42, 54 | Record startup, memory, draw calls and p95/p99 frame duration for comparable scenes and devices. Loading time is logged today, not enforced. Establish baselines before setting regression thresholds. |
| 43, 44 | Compare world encoding, decode time and caching by asset. The versioned loader invalidates the entire page on a small code change. Preserve the simple distribution model unless measured benefits justify splitting assets. |
| 45 | Isolate materials, textures, shaders, particles and context handling as `src/engine.js` (1,751 lines) evolves. `src/models.js` (2,089) and `src/game.js` are the other JS files above the approximate 1,500-line guideline. |
| 46 | Profile tractor filtering and lookup (`src/game.js:2623–2633`), remote interpolation and tag updates (`src/net.js:287–333`). These are candidates, not proven bottlenecks. |
| 47, 48 | After correcting FPS, measure resolution oscillation at the single 34 FPS threshold. Separate simulation, UI, server and persisted time; test suspension and resume before adding adaptive-quality complexity. |

## 6. Test gaps

| ID | Extend existing coverage |
|---|---|
| 49 | Add fast tests for interpolation, clock correction and exact wanted-level boundaries. Existing Node tests already cover scores, saves, session, activities and police services. |
| 50 | Prioritize section 3A. `tests/save-unit.test.mjs:7–11` stubs timers without firing them and shares one map for both storage APIs. Test independent storage failures, delayed acknowledgements, migrations, changed geography and competing devices. |
| 51 | Run `npm --prefix tests run test:relay` and the opt-in PostgreSQL retry test in CI with disposable storage. The real two-browser test covers movement, damage, independent heat and a fresh-context rejoin. Extend it to vehicle handover and automatic reconnect, which are not the same as a fresh join. |
| 52 | Combine transitions: pause while entering, lose graphics while driving, disconnect while boarding, or end a run while a prompt is open. Preserve existing pointer-lock and activity tests. |
| 53, 55 | Compare existing screenshots against tolerant references for selected seeded scenes. Extend replay checks to NPC state: `tests/world.test.mjs:126–138` captures villagers but compares movement and stamina. |
| 56, 57 | Exercise `index.html` version lookup, fallback and download failure. `tests/harness.mjs:50–66` opens `game.html` directly and filters resource errors. Distinguish expected blocked external requests from missing local assets. |

## 7. Contributor tooling

- **58, 59, 62:** Start with development-only checks for undefined names and duplicated conditions. Add JSDoc at snapshot, activity and protocol boundaries. Format touched code incrementally, not in gameplay-wide rewrites.
- **61:** Extend the existing generated-world check to boat and character assets where their sources and tooling permit deterministic builds.
- **63, 64:** Consolidate the existing commands from `README.md`, `tests/README.md` and `server/README.md`. Explain where to put activity entry logic, state transitions, shared spatial queries and protocol changes.

## 8. Verification and limits

- `main` at the reviewed commit has the same source tree as the final implementation head. All 42 `src/*.js` files passed syntax checks. `python3 tools/build.py` produced no tracked diff. `npm test` passed **42/42** with installed Chrome, including 21 fast Node tests and 21 browser tests. The seeded timing regression is included in that count.
- The implementation work also exercised two browser clients against the real relay, 34 Rust tests including PostgreSQL, and a separate restart check using a disposable PostgreSQL instance and a fresh browser. The latter was a manual experiment, not a permanent CI gate. The standard browser workflow does **not** cover those separate commands.
- On macOS, the Playwright headless shell failed pointer-lock cases on both the baseline and implementation. Installed Chrome via `CHROME_PATH` passed the unchanged assertions. Distinguish browser launch or focus failures from simulation failures.
- The [server image and deployment jobs](https://github.com/ghosthugger/Elk-on-Bolms-/actions/runs/50665242328) reported success on the reviewed commit. The workflow can also exit successfully without deploying when deployment configuration is absent (`.github/workflows/elk-server-image.yml:115`). No production database health, load, real-phone frame rates or memory figures were verified.

## 9. Next ten priorities

| Order | Outcome | Done when |
|---|---|---|
| 1 | Prevent late-welcome progress loss (3A, 50) | Both timer orders preserve the better run across reload without breaking offline play or explicit restart. |
| 2 | Verify database-backed deployment and queue behavior (2, 41) | A controlled restart restores a saved run, and delayed storage has measured, bounded effects on other joins. |
| 3 | Make local score feedback accurate (3B) | An eleventh-place score, failed write and retained score produce truthful, retryable outcomes. |
| 4 | Make integration coverage routine (17, 51) | PR checks independently exercise Rust, disposable PostgreSQL and the real browser-to-relay path. |
| 5 | Protect saves across world changes (29, 36) | A reordered world and an older save restore the same collected apples. |
| 6 | Correct performance measurements (8, 42) | Slow frames are measured independently of simulation clamping and representative scenes have baselines. |
| 7 | Enforce the build contract (14–16, 18, 60) | Invalid placeholders, omitted modules and oversized output fail with actionable messages. |
| 8 | Finish the activity boundary (21, 52) | Entry, cancellation and reset are testable without adding another activity-specific frame branch. |
| 9 | Continue reducing `game.js` responsibilities (19, 22, 24, 25) | Camera, elk drawing and passenger transitions have clear owners and independent tests. |
| 10 | Test the published entry path (56, 57) | Loader fallback and missing local resources are covered without contacting production services. |
