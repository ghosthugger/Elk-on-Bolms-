# Multiplayer server

A small WebSocket relay that lets players see each other's elks, with their names floating above them, exchange text chat messages, and use experimental opt-in proximity voice chat without exposing player IP addresses. The relay shares elk positions, the boat, the barn and tractor, and recent prop damage. Each browser still runs its own police, wolves and apples. Binary IMA-ADPCM voice frames go only to opted-in players within 95 m. Audio is never stored.

## Run it locally

Requires Rust (`cargo`).

```sh
cd server
cargo test --locked  # unit tests + integration tests with fake players
cargo run       # listens on :8080
```

Then open the game with `?mp=ws://localhost:8080` added to the address.

Set `ELK_TEST_DATABASE_URL` to a **disposable PostgreSQL database only** and run `cargo test --locked postgres_ -- --ignored`. The retry test uses temporary tables. The restart test uses real tables (including startup expiry cleanup), saves over WebSocket, shuts down the relay, then checks the saved state and timestamp through a fresh relay and database connection. Neither test falls back to `DATABASE_URL`.

## Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `8080` | Port to listen on |
| `ALLOWED_ORIGINS` | `https://ghosthugger.github.io` | Comma-separated pages allowed to connect. localhost and local files are always allowed. |
| `MAX_PLAYERS` | `64` | Connections beyond this are turned away |
| `DATABASE_URL` | none | PostgreSQL for saved elks and chat history. Forsum Cloud sets it when the app is linked to a database. Unset or blank selects memory only. If configured, PostgreSQL must be available at startup. |

`GET /` answers `{"ok":true,"players":N}` and works as a health check.

## Hosting

`.github/workflows/elk-server-image.yml` builds this folder into `ghcr.io/ghosthugger/elk-server` on every push that touches it. On `main` (push or manual `workflow_dispatch`) in the upstream repo, when the `FORSUM_AGENT_KEY` repository secret is set, it also imports the immutable `sha-xxxxxxx` image into `images.forsum.se` and deploys `elk-server` on Forsum Cloud automatically. Forsum Cloud runs that image as an HTTP app on port 8080 and gives it a public `https://` address, which the game reaches as `wss://`. The live server is `wss://elk.gosta.cloud.forsum.se` (`MP_URL` in `src/net.js`); everyone who opens the game joins the same shared island.

## Names

Player names float over the elk for everyone to see, so the server trims them to 16 characters, strips control characters, and replaces names with rude words by "Älg" (constitution rule 8).

## Clock and shared island

After `hello`, `welcome.now` and the 10 Hz snapshots’ `ts` give server time in UTC milliseconds. Snapshot rows in `p` remain `[id,x,y,z,h,sp,ph,f]`. Send `{"t":"sync","c":123.5}` to get the same number back with server time in `s` for estimating latency and clock offset.

`welcome.world` contains `boat` (initially null), `barn` and `smashed` (prop IDs). These live in memory until restart. Send `{"t":"w","k":"boat_claim"}` or `tractor_claim` to take the controls. Everyone receives the resulting `boat` or `barn` fields directly on a `w` message, including `driver` and `updatedMs`. A busy vehicle replies only to the requester with `boat_denied` or `tractor_denied` and the current driver ID.

Only the driver can send `boat` or `tractor` updates with `x,z,h,v` plus `motor,tied,oarPh` or `wheel`, respectively. The relay forwards motion to others at most once per 70 ms. Use `boat_leave` or `tractor_leave` to release a vehicle. Disconnects and timeouts also stop and release it. `barn_open` opens the barn for everyone. When the tractor has had no driver and no update for an hour, the relay clears its `x` and `z` and sends a `barn` message to everyone. No position means the tractor is back in the barn: Urban has driven it home. Likewise, when the boat has had no driver, has not been tied up and has had no update for an hour, the relay forgets it (`welcome.world.boat` is null again) and sends everyone a `boat` message with `x` and `z` null and `tied` true: Gösta has taken it back to its pole. `smash` takes a prop `id` from 0 to 10000 and optional `x,z`. The relay keeps up to 256 distinct IDs for five minutes. It sends each accepted smash to other joined players, never back to the sender. A player whose queue is full is disconnected rather than silently missing the event.

`welcome.acts` lists active players as `[id,activity]` pairs. Send `{"t":"act","act":"race"}` to change activity or an empty string to clear it. Activities and `e` events use fixed names. Events include `bellow`, `ram`, `jump`, `splash` and `milestone`. Milestones take an approved achievement code in `m` and an optional integer `v` clamped to 0–1000000. These messages carry no free text.

## Saved elks and chat history

There are no accounts. The `welcome` reply includes `save` (the elk left under that name), `saveAt` (UTC milliseconds), and `history` (up to 40 chat messages from the last 24 hours, as `[unix_ms, name, text]`). Both save fields are null when no save exists. Names are compared case-insensitively. The shared default names "Älg" and "Anonym älg" are never saved. Saves untouched for 30 days are removed.

Send `{"t":"save","st":{...}}` at most every 500 ms, with up to 2048 bytes of compact state JSON in a 4096-byte message. A successful response is `{"t":"saved","ok":true,"at":123,"cleared":false}`. A null state clears immediately, even during the cooldown, with `at:0` and `cleared:true`. A refusal returns `{"t":"saved","ok":false}`. In memory-only mode, success confirms the in-memory change. This mode keeps at most 20,000 saves, evicts the oldest when full and loses everything on restart. With PostgreSQL, success waits for the database to confirm the save or clear. An unchanged, unexpired save keeps its original timestamp. A full queue or an unconfirmed write returns `ok:false`; if the connection failed after commit, the change may still have reached PostgreSQL.

With `DATABASE_URL` set, the server creates `elk_saves` and `elk_chat` if missing and loads recent chat at startup. An ordered worker reads saves directly from PostgreSQL on join, so the memory limit does not hide saved elks. If the lookup fails, the connection closes instead of reporting an empty save. PostgreSQL connections use no TLS on Forsum Cloud's private network. A URL requiring TLS or a failed database initialization stops startup rather than silently switching to memory.

Named joins have four seconds total for queueing, lookup and retries. Expired reads are skipped; writes still run in order. Shared names need no lookup. The deadline bounds server lookup time, not network delivery. Queue pressure logs show remaining depth and wait time when a request waited at least 250 ms or the queue is at least half full, at most once per ten seconds. Each active ping interval reports welcome count, maximum hello-to-welcome latency and disconnects. Failed joins include latency. Retries, rejections and failures identify the operation, never names or message contents.

Chat appears immediately and is persisted in the background. Retries reuse the same database ID, so replaying an insert cannot duplicate the message. If the queue fills or retries fail, a message may exist only in memory. Graceful shutdown allows the worker up to five seconds to drain.

