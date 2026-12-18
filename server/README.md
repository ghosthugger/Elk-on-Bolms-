# Multiplayer server

A small WebSocket relay that lets players see each other's elks, with their names floating above them, exchange text chat messages, and use experimental opt-in proximity voice chat without exposing player IP addresses. Each browser still runs its own world: police, wolves, apples and smashed things stay local. The server passes elk positions (10 times a second), filtered chat messages, and binary IMA-ADPCM voice frames strictly to opted-in players within 95 m (audio is never stored).

## Run it locally

Requires Rust (`cargo`).

```sh
cd server
cargo test      # runs unit tests + integration tests with fake players
cargo run       # listens on :8080
```

Then open the game with `?mp=ws://localhost:8080` added to the address.

## Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `8080` | Port to listen on |
| `ALLOWED_ORIGINS` | `https://ghosthugger.github.io` | Comma-separated pages allowed to connect. localhost and local files are always allowed. |
| `MAX_PLAYERS` | `64` | Connections beyond this are turned away |
| `DATABASE_URL` | none | PostgreSQL for saved elks and chat history. Forsum Cloud sets it when the app is linked to a database. Without it, or if the database can't be reached, they are kept in memory until the server restarts. |

`GET /` answers `{"ok":true,"players":N}` and works as a health check.

## Hosting

`.github/workflows/elk-server-image.yml` builds this folder into `ghcr.io/ghosthugger/elk-server` on every push that touches it. On `main` (push or manual `workflow_dispatch`) in the upstream repo, when the `FORSUM_AGENT_KEY` repository secret is set, it also imports the immutable `sha-xxxxxxx` image into `images.forsum.se` and deploys `elk-server` on Forsum Cloud automatically. Forsum Cloud runs that image as an HTTP app on port 8080 and gives it a public `https://` address, which the game reaches as `wss://`. The live server is `wss://elk.gosta.cloud.forsum.se` (`MP_URL` in `src/net.js`); everyone who opens the game joins the same shared island.

## Names

Player names float over the elk for everyone to see, so the server trims them to 16 characters, strips control characters, and replaces names with rude words by "Älg" (constitution rule 8).

## Saved elks and chat history

There are no accounts. When a player says `hello` with a name, the `welcome` reply includes `save` (the elk they left under that name, or `null`) and `history` (up to 40 chat messages from the last 24 hours, as `[unix_ms, name, text]`). The game sends `{"t":"save","st":{...}}` every few seconds (at most once a second is accepted, up to 1 KB of JSON) and `{"t":"save","st":null}` when a run ends. Names are compared case-insensitively; the shared default names "Älg" and "Anonym älg" are never saved. Saves untouched for 30 days are removed.

With `DATABASE_URL` set, the server creates two tables if they're missing (`elk_saves` and `elk_chat`), loads them on start and writes every change in the background, so saves survive restarts and deploys. The connection is made without TLS, which is fine on Forsum Cloud's private network; a URL with `sslmode=require` falls back to memory only and says so in the log.

