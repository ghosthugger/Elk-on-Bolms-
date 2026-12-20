# Code and architecture review: Elk on Bolmsö

Baseline: [a8261da](https://github.com/ghosthugger/Elk-on-Bolms-/tree/a8261dab94b507f0dace2243b73f559756f00f13). This is a snapshot, not a list of defects known to remain in later versions. Numbers are stable references for follow-up work. H/M/L indicate priority, not measured frequency.

## 1. Executive summary

The game has outgrown parts of its architecture, but does not need a rewrite. A custom 3D engine, generated terrain, vehicles, multiplayer, voice and minigames run without a runtime framework. The biggest maintenance cost is the number of places that must understand each feature's internal state. Aim to add a minigame without changing the frame loop.

| Area | Qualitative assessment / 10 | Reason |
|---|---:|---|
| Feature implementation | 8 | Ambitious, capable game |
| Readability | 6 | Understandable but uneven density |
| Architecture | 5 | Modules coupled through shared state |
| Maintainability | 5 | New features require central changes |
| Rendering | 7 | Substantial engine, needs isolation |
| Multiplayer | 6 | Good foundation, inconsistent delivery semantics |
| Persistence | 5 | Thoughtful design, recovery edge cases |
| Testing | 7 | Strong browser coverage foundation |
| Build and deployment | 7 | Reproducible, conflicting artifact conventions |
| Performance engineering | 6 | Optimizations without enough measurements |
| Documentation | 8 | Strong contributor guidance |
| **Overall** | **6.5** | **Good foundation with accumulating technical debt** |

These are engineering judgments, not benchmark results.

## 2. What to keep

Preserve plain JavaScript, the lightweight Rust relay, authored versus generated geography, dedicated feature modules, offline play, seeded test mode, real Chromium play-tests, reproducible builds and the [constitution](CONSTITUTION.md). Improve boundaries rather than replacing the stack.

## 3. Things to fix right away

Estimates include reasonable regression tests. The first eight are correctness issues, the remainder are small maintenance tasks. Allow roughly 20–35 engineering hours in total, subject to test setup.

| # | Priority | Finding and change | Baseline evidence | Effort |
|---|---|---|---|---|
| 1 | H | WebGL recovery can restore A's progress under B. Bind the snapshot to a normalized name; test mismatch, expiry and fresh starts. | `src/save.js:96–113`, `src/game.js:2054–2065` | 1–2h |
| 2 | H | Leaving before welcome only sets a deferred flag. Keep a separate local candidate and reconcile it on return without replacing an unseen save. | `src/save.js:146–166,215–218`, `src/game.js:2007–2013` | 2–4h |
| 3 | H | A failed POST hides the high-score form. Check HTTP status, distinguish local and remote success, allow retry without duplicating the local record. | `src/scores.js:25–30` | 1–2h |
| 4 | M | Round total tenths before splitting minutes and padding seconds. 9.99 displays `0:010.0`, 59.99 displays `0:60.0`; expect `0:10.0` and `1:00.0`. | `src/scores.js:2` | 30m |
| 5 | M | Test mode still reads remote scores. Return fixture/local data before making requests. | `src/scores.js:5–21`, `tests/harness.mjs:51–58` | 30m |
| 6 | M | Chat insert followed by failed cleanup retries the insert. Use atomic operations or separate cleanup and idempotent writes. | `server/src/store.rs:338–374` | 2–4h |
| 7 | M | A dropped smash event, unlike a position, is not replaced by the next tick. Deliver reliably or reconcile. | `server/src/relay.rs:823–855`, `src/mpsync.js:77–113` | 2–4h |
| 8 | M | FPS uses clamped simulation time: 100 ms counts as 20 FPS, not 10. Measure real frames separately. | `src/game.js:2916–2924` | 1–2h |
| 9 | M | Expand compressed leaderboard logic into named, readable functions. | `src/scores.js` | 1–2h |
| 10 | L | Remove redundant nested pause check. | `src/game.js:2946` | 15m |
| 11 | L | Assign debug references once rather than every frame. | `src/game.js:2988` | 30m |
| 12 | L | Share the repeated pixel-ratio calculation. | `src/game.js:2928–2941` | 30m |
| 13 | M | Consolidate player-name normalization across save, network and game modules. | `src/save.js`, `src/net.js`, `src/game.js` | 1–2h |
| 14 | M | Verify each template placeholder exists exactly once. | `tools/build.py:42–55` | 1h |
| 15 | M | Enforce the constitution's 15 MB limit automatically. | `.github/workflows/tests.yml` | 1h |
| 16 | M | Pages says generated files need not be committed, while contributors and tests require them. Retain tracked artifacts until deployment is verified. | `.github/workflows/pages.yml:3–6`, `AGENTS.md` | 30m |
| 17 | M | Run Rust tests on pull requests independently of publishing images. | `.github/workflows/elk-server-image.yml:10–36` | 1–2h |
| 18 | L | Measure encoded bytes, not character count. | `tools/build.py` | 15m |

### Reproduction notes

In an isolated `SAVE` instance with in-memory storage, save a WebGL snapshot as A, switch to B and consume it. B receives A's two apples. Separately, call `setName('C', true)`, request an urgent leave save with a live run and inspect storage before the welcome timer fires: there is no local candidate. These paths need durable recovery **and** protection against overwriting existing progress. The formatter examples above were also executed. The database and queue cases are code-path findings, not observed production incidents.

## 4. Remaining backlog

The largest handwritten files are `game.js` (3,422 lines), `police.js` (2,428), `models.js` (2,089), `engine.js` (1,751), `island.js` (1,395), `mtb.js` (1,381) and `relay.rs` (1,192). Four exceed rule 17's approximate 1,500-line guideline. Split by responsibility, not line count alone.

### Game architecture

19. **H: Decompose `game.js`** (5–10 days). Extract HUD, controls, camera, map/elk renderers, movement, pickups and session ownership. Keep startup and composition together.
20. **H: Model lifecycle explicitly** (3–5 days). Replace repeated flag combinations (`game.js:1226–1271,1948–1960,2916–2944`) with start, playing, paused, finished and recovery transitions. Model activities and independent overlays separately.
21. **H: Common minigame interface** (4–7 days). Register activities by ID, with lifecycle, input, update and rendering capabilities as needed. Centralize dispatch, pause and reset semantics without forcing empty methods.
22. **M: Separate simulation from rendering** (3–5 days). Advance time, process input/network, simulate when running, then render and update HUD. Test simulation without drawing.
23. **M: Explicit dependencies.** `tools/build.py:5–39` imposes order. Pass terrain, audio and player services at initialization instead of reaching across globals.
24. **M: Own mutable player state.** Centralize coordinated teleport, boarding, disembarking, damage and restoration operations rather than exposing every field to every subsystem.
25. **M: Vehicle management.** Move wagon attachment, rotation, cooldowns and ownership out of `game.js:2944–3005`. Keep distinct vehicle physics.
26. **L: Naming.** Replace opaque abbreviations such as SBX, BDX and STR with feature names when touching their modules.

### Police, world and gameplay

27. **H: Split police** (4–7 days). Separate wanted level, pursuit, spawning and rendering from road graph, visibility, destructibles and villagers. Other systems should be able to query roads without depending on police.
28. **M: Shared world queries.** Audit terrain, water, collision, visibility and proximity queries. Preserve intentional differences in gameplay collision.
29. **M: Stable world IDs.** `save.js:40–65` and `game.js:1966–1974` persist apple indices. Reordering world data can restore different apples. Give persistent objects stable identities and migrate old saves.
30. **M: Shared gameplay configuration.** Group goals, limits, timings and activity IDs by subsystem. Test constants shared with Rust against a protocol contract.
31. **L: Model categories.** Split buildings, vehicles, characters, props and vegetation out of `models.js`.
32. **L: Separate authored content.** Make dialogue, messages and family/location content editable without changing simulation logic.

### Persistence and multiplayer

33. **H: Cache eviction versus durable saves.** `server/src/store.rs:154–161,207–223` reads only memory but evicts valid saves above 20,000, retaining database rows. Read through on misses or use a consistent retention policy.
34. **H: Truthful save acknowledgements.** `store.rs:193–206,356–377` queues writes that may later be abandoned; `relay.rs:503–516` already reports success. Distinguish accepted from durable or acknowledge commit asynchronously without blocking the relay.
35. **M: Bulk eviction.** Startup loads all saves; repeated minimum scans under lock to reduce 30,000 to 20,000 entries would require roughly 250 million comparisons. Bound initialization or select in bulk.
36. **M: Conflict policy.** `save.js:115–128` mixes timestamps, apples and elapsed time. Consider run ID, revision and world/schema versions to distinguish device skew, restarts and progress.
37. **M: Separate snapshots, local storage, reconciliation and synchronization.** Pure snapshot and winner selection functions enable cheap tests.
38. **M: Protocol contract.** Version messages, maintain shared examples and test older capabilities in JavaScript and Rust.
39. **M: World reconciliation.** Periodically compare revisions or snapshots for smashed props, barn and vehicles after dropped updates or reconnects.
40. **M: Split `relay.rs`.** Separate connection, protocol, snapshots, broadcast, world, chat and vehicle responsibilities while preserving one clear state owner.
41. **M: Operational visibility.** Count connections, drops, queue depth, retries, failed writes, evictions, reconnects and tick duration without collecting player content.

### Performance and rendering

Baseline uncompressed `game.html`: **10,442,347 bytes**, excluding separately loaded assets. World data is 7,892,769 bytes (75.6%), characters 1,070,955 (10.3%), boat 415,012 (4.0%). Generated data accounts for about 90%; compressing handwritten source is not the obvious first optimization.

42. **H: Establish budgets.** Enforce 15 MB, measure load time, memory, draw calls and p95/p99 frame times. Validate provisional 30 FPS phone and 60 FPS desktop goals on real hardware.
43. **M: World representation.** Compare precision, templates, delta encoding, quantization and spatial grouping against parse/decode time and transfer size.
44. **M: Cache boundaries.** A small gameplay change invalidates the whole file. Evaluate independently versioned generated assets while preserving self-contained distribution where required.
45. **M: Split rendering.** Isolate geometry, materials, shaders, textures, particles and context management without building a general-purpose engine.
46. **M: Profile frame allocations.** Inspect tractor filtering/searches, interpolation and DOM updates (`game.js:2946–2986`, `net.js:286–333`). Do not pool objects without evidence.
47. **M: Adaptive quality.** Add hysteresis and minimum dwell time to resolution changes. Evaluate particle and distance budgets.
48. **M: Clock semantics.** Separate simulation, real UI, server world, persisted timestamps and test time. Define suspension and pause behavior.

### Testing

49. **H: Fast Node tests** for scores, saves, interpolation, clocks and wanted levels alongside Chromium play-tests.
50. **H: Persistence matrix.** Cover denied storage, delayed welcome, early exit, WebGL loss/name changes, restart/reload, delayed acknowledgements, failed writes, migrations, changed geography and two devices. Extend `tests/save.test.mjs` and `tests/glloss.test.mjs`.
51. **M: Real integration.** Start the Rust relay locally, connect two Chromium clients and verify movement, vehicles, shared events, saves and reconnects. Keep deterministic simulated relay tests too.
52. **M: Transition tests.** Pause during entry, chat while riding, restart on ferry, graphics loss driving, disconnect in boat, finish with prompt open and resume after suspension.
53. **M: Visual regression.** Capture seeded views of family houses, forest, lake, ferry, pursuits, minigames and mobile HUD with rendering tolerances.
54. **M: Performance regression.** Compare initialization, simulation time, visible objects, draw calls, repeated restarts and remote interpolation on comparable runners.
55. **M: Repeatability.** Replay identical scripts twice and compare final state. Audit seeds, timers, asynchronous transitions and frame rates.
56. **L: Production loader.** Exercise `index.html`, including version failure, game download failure, fallback and new builds. `tests/harness.mjs:67–70` loads the game directly.
57. **L: Assets.** Distinguish missing required local assets from intentionally blocked external requests instead of ignoring all resource failures.

### Tooling and contributors

58. **M: Development-only linting.** Begin with undefined variables, unreachable code, duplicated conditions/properties and accidental assignments.
59. **M: Gradual JSDoc checking.** Start with player, snapshot, protocol, vehicle, world and activity contracts. Keep JavaScript at runtime.
60. **M: Build completeness.** Detect missing, duplicated or unlisted modules, missing/duplicated placeholders and empty generated assets.
61. **M: Generator checks.** Extend world reproducibility checks to character and boat assets where practical.
62. **L: Incremental formatting.** Two spaces, meaningful statements, consistent braces. Avoid mixing large formatting diffs with behavior changes.
63. **L: Common development commands.** Provide one obvious way to build, check, test browsers/server and verify generated world data.
64. **L: Document ownership.** Explain player state, modes, activities, vehicles, interactions, persistent objects and protocol compatibility once boundaries are settled.

## 5. Target architecture

Keep a browser modular monolith and a separate Rust relay. Bootstrap composes session, modes, clock and loop. Input feeds simulation; rendering and HUD consume its state. Simulation uses shared terrain, collision, routing and spatial services. External adapters translate explicit snapshots to local saves, scores and multiplayer messages. The relay owns shared state and talks to PostgreSQL. No individual feature should own the loop.

## 6. Roadmap

1. **Stabilize (3–5 days):** recovery, leaderboard, discrete events, chat, frame timing and build checks.
2. **Safety net (1–2 weeks):** fast tests, real integration, performance baselines, lint and shared types.
3. **Decompose game (2–3 weeks):** HUD, chat, input, camera, elk rendering, pickups, vehicles, session, activity registry and loop. Prefer clear ownership over a target line count.
4. **Persistence and multiplayer (1–2 weeks):** durable state, revisions, stable identities, protocol, reconciliation and metrics.
5. **Remaining subsystems (2–3 weeks):** police, world services, models, rendering and measured data optimization.

Estimates overlap and are not commitments. A starting allocation of 30% maintenance and 70% gameplay can keep development moving.

## 7. What not to do

Avoid a rewrite, new runtime frameworks, blanket TypeScript migration, speculative ECS, microservices or replacing the builder without evidence. Retain browser tests, profile before pooling, and break disruptive changes into reviewable steps.

## 8. Verification at review time

All 35 JavaScript syntax checks and a rebuild with no artifact diff passed. The save and time formatting cases above were reproduced in isolation. Cargo 1.83 could not parse an Edition 2024 dependency and the configured npm mirror lacked Playwright 1.66.1, so neither full suite ran during this original review. No real-device profiling or production load testing was performed. These environment limits are not game test failures.

## 9. Final prioritized recommendation

| Order | Task | Impact | Effort |
|---|---|---|---|
| 1 | Fix save recovery and early-exit bugs | Very high | Small |
| 2 | Fix high scores and time formatting | High | Small |
| 3 | Add fast save and score unit tests | Very high | Small |
| 4 | Fix server persistence consistency | Very high | Medium |
| 5 | Fix multiplayer world-event delivery | High | Small |
| 6 | Add real client-server integration testing | High | Medium |
| 7 | Introduce explicit game lifecycle and modes | Very high | Medium |
| 8 | Introduce the common minigame interface | Very high | Medium |
| 9 | Incrementally split `game.js` | Very high | Large |
| 10 | Split police and shared world services | High | Large |

The most valuable architectural outcome is adding a feature without modifying the central frame loop.
