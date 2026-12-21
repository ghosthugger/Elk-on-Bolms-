//! Core WebSocket + HTTP relay for The Elk of Bolmsö.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use axum::extract::ws::rejection::WebSocketUpgradeRejection;
use axum::extract::ws::{CloseFrame, Message, Utf8Bytes, WebSocket, WebSocketUpgrade};
use axum::extract::State;
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Router;
use bytes::Bytes;
use futures_util::{SinkExt, StreamExt};
use serde::Serialize;
use serde_json::{json, Value};
use tokio::sync::{mpsc, watch};
use tokio::time::timeout;

use crate::filter::{clean_chat, clean_name, origin_ok};
use crate::store::{now_ms, Store};
use crate::voice::{
    build_relay_frame, is_valid_voice_frame, F_AWAY, MAX_VOICE_FANOUT, VOICE_RANGE_SQ,
};

pub const TICK_MS: u64 = 100; // snapshot rate: 10 per second
pub const STALE_MS: u64 = 10_000; // a player silent this long is dropped
pub const PING_MS: u64 = 25_000; // keeps proxies from closing idle sockets
pub const MAX_PAYLOAD_BYTES: usize = 4096;

const MAX_MSGS_PER_S: f64 = 30.0; // gameplay state/events budget per player
const MAX_VOICE_PER_S: f64 = 26.0; // binary voice audio frame budget (50 ms = 20/s normal)
const MAX_RAW_PER_S: f64 = 100.0; // hard abuse cap across all message types
const MAX_VOICE_TOGGLES: f64 = 4.0; // burst allowance for voice on/off toggles (refills 1/s)
const CHAT_MIN_MS: u64 = 800; // chat rate limit per player
const EVENT_MIN_MS: u64 = 300; // event rate limit per player
const MOTION_MIN_MS: u64 = 70;
const SMASH_MIN_MS: u64 = 150;
const SMASH_TTL_MS: u64 = 300_000;
const MAX_SMASHED: usize = 256;
const SAVE_MIN_MS: u64 = 500; // saved-state rate limit per player
const TRACTOR_FETCH_MS: u64 = 60 * 60 * 1000; // Urban drives a tractor left this long back to the barn
const BOAT_FETCH_MS: u64 = 60 * 60 * 1000; // Gösta takes a boat left this long back to its pole
const SEND_QUEUE_CAP: usize = 64; // bounded outbound queue per player
const VOICE_MIN_QUEUE_FREE: usize = 16; // drop voice frames if recipient queue is congested
const SNAPSHOT_MIN_QUEUE_FREE: usize = 8; // keep headroom for reliable control frames
const WRITE_TIMEOUT: Duration = Duration::from_secs(5);
const CLOSE_TIMEOUT: Duration = Duration::from_secs(2);

#[derive(Clone, Debug)]
pub struct Config {
    pub max_players: usize,
    /// Saved elks and chat history. Defaults to memory only.
    pub store: Arc<Store>,
    pub allowed_origins: Vec<String>,
    pub stale_timeout: Duration,
    pub ping_interval: Duration,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            max_players: 64,
            store: Arc::new(Store::memory()),
            allowed_origins: vec!["https://ghosthugger.github.io".to_owned()],
            stale_timeout: Duration::from_millis(STALE_MS),
            ping_interval: Duration::from_millis(PING_MS),
        }
    }
}

#[derive(Clone, Copy, Debug)]
struct ElkState {
    id: u32,
    x: f64,
    y: f64,
    z: f64,
    h: f64,
    sp: f64,
    ph: f64,
    f: u8,
}

impl ElkState {
    fn as_tuple(&self) -> (u32, f64, f64, f64, f64, f64, f64, u8) {
        (self.id, self.x, self.y, self.z, self.h, self.sp, self.ph, self.f)
    }
}

struct Player {
    name: String,
    st: Option<ElkState>,
    seen: Instant,
    joined: bool,
    alive: bool,
    budget: f64,
    raw_budget: f64,
    voice_budget: f64,
    voice_toggle_budget: f64,
    act: String,
    boat_at: Option<Instant>,
    tractor_at: Option<Instant>,
    smash_at: Option<Instant>,
    ev_at: Option<Instant>,
    chat_at: Option<Instant>,
    save_at: Option<Instant>,
    voice: bool,
    tx: mpsc::Sender<Message>,
    cancel: watch::Sender<bool>,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct BoatState {
    x: f64,
    z: f64,
    h: f64,
    v: f64,
    motor: bool,
    oar_ph: f64,
    tied: bool,
    driver: Option<u32>,
    updated_ms: u64,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct BarnState {
    open: bool,
    x: Option<f64>,
    z: Option<f64>,
    h: f64,
    v: f64,
    wheel: f64,
    driver: Option<u32>,
    updated_ms: u64,
}

#[derive(Default)]
struct ConnectionStats {
    welcomes: u64,
    max_join_ms: u128,
    disconnects: u64,
}

struct RelayInner {
    stats: ConnectionStats,
    boat: Option<BoatState>,
    barn: BarnState,
    smashed: Vec<(u32, u64)>,
    players: HashMap<u32, Player>,
    next_id: u32,
    shutting_down: bool,
}

pub struct Relay {
    config: Config,
    inner: Mutex<RelayInner>,
}

#[derive(Serialize)]
struct HealthBody {
    ok: bool,
    players: usize,
}

impl Relay {
    pub fn new(config: Config) -> Arc<Self> {
        let cap = config.max_players.min(128);
        Arc::new(Self {
            config,
            inner: Mutex::new(RelayInner {
                stats: ConnectionStats::default(),
                boat: None,
                barn: BarnState::default(),
                smashed: Vec::new(),
                players: HashMap::with_capacity(cap),
                next_id: 1,
                shutting_down: false,
            }),
        })
    }

    pub fn is_full(&self) -> bool {
        let inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        inner.shutting_down || inner.players.len() >= self.config.max_players
    }

    pub fn shutdown_all(&self) {
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        inner.shutting_down = true;
        for (_, p) in inner.players.drain() {
            let _ = p.cancel.send(true);
        }
    }

    pub fn joined_count(&self) -> usize {
        let inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        inner.players.values().filter(|p| p.joined).count()
    }

    fn alloc_player(&self) -> Option<(u32, mpsc::Receiver<Message>, watch::Receiver<bool>)> {
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        if inner.shutting_down || inner.players.len() >= self.config.max_players {
            return None;
        }
        let id = loop {
            let candidate = inner.next_id;
            inner.next_id = candidate.wrapping_add(1);
            if inner.next_id == 0 {
                inner.next_id = 1;
            }
            if candidate != 0 && !inner.players.contains_key(&candidate) {
                break candidate;
            }
        };
        let (tx, rx) = mpsc::channel(SEND_QUEUE_CAP);
        let (cancel_tx, cancel_rx) = watch::channel(false);
        inner.players.insert(
            id,
            Player {
                name: "Älg".to_owned(),
                st: None,
                seen: Instant::now(),
                joined: false,
                alive: true,
                budget: MAX_MSGS_PER_S,
                raw_budget: MAX_RAW_PER_S,
                voice_budget: MAX_VOICE_PER_S,
                voice_toggle_budget: MAX_VOICE_TOGGLES,
                act: String::new(),
                boat_at: None,
                tractor_at: None,
                smash_at: None,
                ev_at: None,
                chat_at: None,
                save_at: None,
                voice: false,
                tx,
                cancel: cancel_tx,
            },
        );
        Some((id, rx, cancel_rx))
    }

    fn mark_pong(&self, id: u32) {
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(p) = inner.players.get_mut(&id) {
            p.alive = true;
        }
    }

    fn drop_player(&self, id: u32) {
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        drop_players_locked(&mut inner, vec![id]);
    }

    /// Handles one incoming binary voice frame. Returns `false` if the player should be dropped.
    fn handle_binary(&self, id: u32, data: &[u8]) -> bool {
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let (sx, sy, sz) = {
            let Some(p) = inner.players.get_mut(&id) else {
                return false;
            };
            p.raw_budget -= 1.0;
            if p.raw_budget < 0.0 {
                return false;
            }
            if !p.joined || !p.voice || p.voice_budget < 1.0 {
                return true;
            }
            if !is_valid_voice_frame(data) {
                return true;
            }
            p.seen = Instant::now();
            let Some(st) = p.st else {
                return true;
            };
            if (st.f & F_AWAY) != 0 {
                return true;
            }
            p.voice_budget -= 1.0;
            (st.x, st.y, st.z)
        };

        let mut targets: Vec<(f64, mpsc::Sender<Message>)> = Vec::new();
        for (&k, o) in &inner.players {
            if k == id || !o.joined || !o.voice {
                continue;
            }
            if o.tx.capacity() < VOICE_MIN_QUEUE_FREE {
                continue;
            }
            let Some(st) = o.st else {
                continue;
            };
            if (st.f & F_AWAY) != 0 {
                continue;
            }
            let dx = st.x - sx;
            let dy = st.y - sy;
            let dz = st.z - sz;
            let d2 = dx * dx + dy * dy + dz * dz;
            if d2 <= VOICE_RANGE_SQ {
                targets.push((d2, o.tx.clone()));
            }
        }

        if targets.is_empty() {
            return true;
        }
        if targets.len() > MAX_VOICE_FANOUT {
            targets.sort_by(|a, b| a.0.total_cmp(&b.0));
            targets.truncate(MAX_VOICE_FANOUT);
        }

        let frame = build_relay_frame(id, data);
        for (_, tx) in targets {
            let _ = tx.try_send(Message::Binary(frame.clone()));
        }
        true
    }

    async fn handle_save(&self, id: u32, state: Option<&Value>) -> bool {
        let now = Instant::now();
        let (name, state) = {
            let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            let Some(p) = inner.players.get_mut(&id) else {
                return false;
            };
            p.seen = now;
            let cooling_down = p.save_at.is_some_and(|prev| {
                now.duration_since(prev) < Duration::from_millis(SAVE_MIN_MS)
            });
            // A finished run can always clear, even immediately after saving.
            let Some(state) = state.filter(|st| !cooling_down || st.is_null()) else {
                return p.tx.try_send(text_msg(&json!({"t":"saved","ok":false}))).is_ok();
            };
            (p.name.clone(), state)
        };
        let result = self.config.store.save_with_ts(&name, state).await;
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let Some(p) = inner.players.get_mut(&id) else {
            return false;
        };
        let ack = if let Some(at) = result {
            p.save_at = Some(now);
            json!({"t":"saved", "ok":true, "at":at, "cleared":state.is_null()})
        } else {
            json!({"t":"saved", "ok":false})
        };
        p.tx.try_send(text_msg(&ack)).is_ok()
    }

    /// Handles one incoming JSON text frame. Returns `false` if the player should be dropped.
    async fn handle_text(&self, id: u32, raw: &str) -> bool {
        // Check budgets before JSON parsing to protect CPU under flood.
        let joined = {
            let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            let Some(p) = inner.players.get_mut(&id) else {
                return false;
            };
            p.raw_budget -= 1.0;
            if p.raw_budget < 0.0 {
                return false;
            }
            p.budget -= 1.0;
            if p.budget < 0.0 {
                return false;
            }
            p.joined
        };

        let Ok(val) = serde_json::from_str::<Value>(raw) else {
            return false;
        };
        let Some(obj) = val.as_object() else {
            return true;
        };

        let Some(t) = obj.get("t").and_then(Value::as_str) else {
            return true;
        };
        if !joined && t != "hello" {
            return true;
        }
        if t == "save" {
            return self.handle_save(id, obj.get("st")).await;
        }
        if t == "hello" {
            if joined {
                return true;
            }
            let started = tokio::time::Instant::now();
            let log_join = |result: &str| {
                eprintln!(
                    "elk relay: event=join result={result:?} latency_ms={}",
                    started.elapsed().as_millis()
                );
            };
            let name = clean_name(obj.get("name").and_then(Value::as_str));
            // Don't expose the player to broadcasts until the welcome snapshot is ready.
            let saved = match self.config.store.load_with_ts(&name).await {
                Ok(saved) => saved,
                Err(reason) => {
                    log_join(reason);
                    return false;
                }
            };
            let (save, save_at) = saved.unzip();
            let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            let mut others: Vec<(u32, String)> = Vec::new();
            let mut voice: Vec<u32> = Vec::new();
            let mut acts = Vec::new();
            for (&k, o) in &inner.players {
                if k != id && o.joined {
                    others.push((k, o.name.clone()));
                    if !o.act.is_empty() {
                        acts.push((k, o.act.clone()));
                    }
                    if o.voice {
                        voice.push(k);
                    }
                }
            }
            others.sort_by_key(|(k, _)| *k);
            voice.sort_unstable();
            acts.sort_unstable_by_key(|(id, _)| *id);
            let tx = {
                let Some(p) = inner.players.get_mut(&id) else {
                    return false;
                };
                p.name = name.clone();
                p.joined = true;
                p.seen = Instant::now();
                p.tx.clone()
            };
            let recent = self.config.store.recent_chat();
            let history: Vec<(u64, &str, &str)> = recent
                .iter()
                .map(|c| (c.at_ms, c.name.as_str(), c.text.as_str()))
                .collect();
            let now = now_ms();
            inner.prune_smashed(now);
            let welcome = text_msg(&json!({
                "t": "welcome",
                "you": id,
                "players": others,
                "voice": voice,
                "now": now,
                "acts": acts,
                "world": {
                    "boat": inner.boat,
                    "barn": inner.barn,
                    "smashed": inner.smashed.iter().map(|(id, _)| *id).collect::<Vec<_>>(),
                },
                "save": save,
                "saveAt": save_at,
                "history": history,
            }));
            if tx.try_send(welcome).is_err() {
                log_join("welcome queue full");
                return false;
            }
            inner.stats.welcomes += 1;
            inner.stats.max_join_ms = inner.stats.max_join_ms.max(started.elapsed().as_millis());
            let join_msg = text_msg(&serde_json::json!({
                "t": "join",
                "n": id,
                "name": name,
            }));
            broadcast_reliable_locked(&mut inner, join_msg, Some(id));
            return true;
        }
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let Some(p) = inner.players.get_mut(&id) else {
            return false;
        };
        let now = Instant::now();
        p.seen = now;

        match t {
            "s" => {
                let (Some(x), Some(y), Some(z)) = (
                    quantize_num(obj.get("x"), 50_000.0),
                    quantize_num(obj.get("y"), 2_000.0),
                    quantize_num(obj.get("z"), 50_000.0),
                ) else {
                    return true;
                };
                let h = quantize_num(obj.get("h"), 1_000.0).unwrap_or(0.0);
                let sp = quantize_num(obj.get("sp"), 100.0).unwrap_or(0.0);
                let ph = quantize_num(obj.get("ph"), 1_000_000.0).unwrap_or(0.0);
                let f = parse_flags(obj.get("f"));
                p.st = Some(ElkState { id, x, y, z, h, sp, ph, f });
            }
            "sync" => {
                let c = &val["c"];
                if c.as_f64().is_some_and(f64::is_finite) {
                    let msg = text_msg(&json!({"t":"sync", "c":c, "s":now_ms()}));
                    return p.tx.try_send(msg).is_ok();
                }
            }
            "w" => return inner.handle_world(id, &val, now),
            "act" => {
                let Some(act) = val["act"].as_str() else {
                    return true;
                };
                if !matches!(
                    act,
                    "" | "race"
                        | "mtb"
                        | "skipbo"
                        | "svamp"
                        | "birds"
                        | "casino"
                        | "boat"
                        | "tractor"
                        | "ferry"
                ) {
                    return true;
                }
                if p.act != act {
                    act.clone_into(&mut p.act);
                    let msg = text_msg(&json!({"t":"act", "n":id, "act":act}));
                    broadcast_reliable_locked(&mut inner, msg, Some(id));
                }
            }
            "e" => {
                let Some(msg) = event_message(id, &val) else {
                    return true;
                };
                if allow_update(&mut p.ev_at, now, EVENT_MIN_MS) {
                    broadcast_best_effort_locked(&inner.players, msg, Some(id));
                }
            }
            "chat" => {
                let Some(raw_text) = obj.get("text").and_then(Value::as_str) else {
                    return true;
                };
                let sender_name = {
                    if let Some(prev) = p.chat_at {
                        if now.duration_since(prev) < Duration::from_millis(CHAT_MIN_MS) {
                            let err = text_msg(&serde_json::json!({ "t": "chat_err", "code": "rate" }));
                            let _ = p.tx.try_send(err);
                            return true;
                        }
                    }
                    let text = clean_chat(Some(raw_text));
                    if text.is_empty() {
                        let err = text_msg(&serde_json::json!({ "t": "chat_err", "code": "empty" }));
                        let _ = p.tx.try_send(err);
                        return true;
                    }
                    p.chat_at = Some(now);
                    (p.name.clone(), text)
                };
                self.config.store.add_chat(&sender_name.0, &sender_name.1);
                let msg = text_msg(&serde_json::json!({
                    "t": "chat",
                    "n": id,
                    "name": sender_name.0,
                    "text": sender_name.1,
                }));
                broadcast_best_effort_locked(&inner.players, msg, None);
            }
            "voice" => {
                let Some(on) = obj.get("on").and_then(Value::as_bool) else {
                    return true;
                };
                if p.voice != on {
                    if on {
                        if p.voice_toggle_budget < 1.0 {
                            return true;
                        }
                        p.voice_toggle_budget -= 1.0;
                    }
                    p.voice = on;
                    let msg = text_msg(&serde_json::json!({ "t": "voice", "n": id, "on": on }));
                    broadcast_reliable_locked(&mut inner, msg, Some(id));
                }
            }
            _ => {}
        }
        true
    }

    /// Runs every `TICK_MS`: refills rate budgets, drops stale players, and sends 10 Hz snapshots.
    fn tick(&self) {
        let now = Instant::now();
        let tick_sec = TICK_MS as f64 / 1000.0;
        let stale = self.config.stale_timeout;

        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let ts = now_ms();
        inner.prune_smashed(ts);
        if let Some(msg) = inner.barn.fetch_if_abandoned(ts, TRACTOR_FETCH_MS) {
            broadcast_reliable_locked(&mut inner, msg, None);
        }
        if let Some(msg) = BoatState::fetch_if_abandoned(&mut inner.boat, ts, BOAT_FETCH_MS) {
            broadcast_reliable_locked(&mut inner, msg, None);
        }
        let mut stale_ids = Vec::new();
        let mut all_states: Vec<ElkState> = Vec::with_capacity(inner.players.len());

        for (&id, p) in &mut inner.players {
            p.budget = (p.budget + MAX_MSGS_PER_S * tick_sec).min(MAX_MSGS_PER_S);
            p.raw_budget = (p.raw_budget + MAX_RAW_PER_S * tick_sec).min(MAX_RAW_PER_S);
            p.voice_budget = (p.voice_budget + MAX_VOICE_PER_S * tick_sec).min(MAX_VOICE_PER_S);
            p.voice_toggle_budget = (p.voice_toggle_budget + tick_sec).min(MAX_VOICE_TOGGLES);

            if now.duration_since(p.seen) > stale {
                stale_ids.push(id);
                continue;
            }
            if p.joined {
                if let Some(st) = p.st {
                    all_states.push(st);
                }
            }
        }

        if !stale_ids.is_empty() {
            drop_players_locked(&mut inner, stale_ids);
            // Reliable leave messages can also evict a slow receiver.
            all_states.retain(|st| inner.players.contains_key(&st.id));
        }

        if all_states.is_empty() {
            return;
        }

        let mut others_buf = Vec::with_capacity(all_states.len());
        for (&id, p) in &inner.players {
            if !p.joined || p.tx.capacity() < SNAPSHOT_MIN_QUEUE_FREE {
                continue;
            }
            others_buf.clear();
            for st in &all_states {
                if st.id != id {
                    others_buf.push(st.as_tuple());
                }
            }
            if !others_buf.is_empty() {
                let snap = text_msg(&json!({ "t": "s", "ts": ts, "p": &others_buf }));
                let _ = p.tx.try_send(snap);
            }
        }
    }

    /// Runs every `ping_interval`: drops unresponsive connections and queues WebSocket pings.
    fn ping_all(&self) {
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let stats = std::mem::take(&mut inner.stats);
        if stats.welcomes > 0 || stats.disconnects > 0 {
            eprintln!(
                "elk relay: event=connections welcomes={} max_join_ms={} disconnects={}",
                stats.welcomes, stats.max_join_ms, stats.disconnects
            );
        }
        let mut dead_ids = Vec::new();
        for (&id, p) in &mut inner.players {
            if !p.alive {
                dead_ids.push(id);
                continue;
            }
            p.alive = false;
            if p.tx.try_send(Message::Ping(Bytes::new())).is_err() {
                dead_ids.push(id);
            }
        }
        if !dead_ids.is_empty() {
            drop_players_locked(&mut inner, dead_ids);
        }
    }
}

fn text_msg(val: &Value) -> Message {
    Message::Text(Utf8Bytes::from(val.to_string()))
}

fn allow_update(last: &mut Option<Instant>, now: Instant, interval_ms: u64) -> bool {
    if last.is_some_and(|prev| now.duration_since(prev) < Duration::from_millis(interval_ms)) {
        return false;
    }
    *last = Some(now);
    true
}

fn event_message(id: u32, val: &Value) -> Option<Message> {
    let k = val["k"].as_str()?;
    let mut event = json!({"t":"e", "n":id, "k":k});
    match k {
        "bellow" | "ram" | "jump" | "splash" => {}
        "milestone" => {
            let m = val["m"].as_str()?;
            if !matches!(
                m,
                "apple_10"
                    | "apple_25"
                    | "barn_open"
                    | "race_win"
                    | "mtb_win"
                    | "skipbo_win"
                    | "svamp_win"
                    | "birds_win"
                    | "casino_win"
            ) {
                return None;
            }
            event["m"] = json!(m);
            if let Some(v) = val.get("v") {
                let score = v.as_u64().or_else(|| v.as_i64().map(|_| 0))?;
                event["v"] = json!(score.min(1_000_000));
            }
        }
        _ => return None,
    }
    Some(text_msg(&event))
}

fn world_message(kind: &str, state: &impl Serialize) -> Message {
    let mut msg = json!(state);
    msg["t"] = json!("w");
    msg["k"] = json!(kind);
    text_msg(&msg)
}

fn motion(val: &Value) -> Option<(f64, f64, f64, f64)> {
    Some((
        quantize_num(val.get("x"), 50_000.0)?,
        quantize_num(val.get("z"), 50_000.0)?,
        quantize_num(val.get("h"), 1_000.0)?,
        quantize_num(val.get("v"), 100.0)?,
    ))
}

impl BoatState {
    fn position(&mut self, val: &Value) {
        self.x = quantize_num(val.get("x"), 50_000.0).unwrap_or(self.x);
        self.z = quantize_num(val.get("z"), 50_000.0).unwrap_or(self.z);
        self.h = quantize_num(val.get("h"), 1_000.0).unwrap_or(self.h);
        self.tied = val["tied"].as_bool().unwrap_or(self.tied);
    }

    fn release(&mut self) -> Message {
        self.driver = None;
        self.v = 0.0;
        self.motor = false;
        self.updated_ms = now_ms();
        world_message("boat", self)
    }

    /// Gösta takes a boat that has been left untied for `after_ms` back to its pole.
    /// No boat state means the boat is moored at its pole, as before anyone took it out.
    fn fetch_if_abandoned(boat: &mut Option<Self>, now: u64, after_ms: u64) -> Option<Message> {
        let b = boat.as_ref()?;
        if b.driver.is_some() || b.tied || now.saturating_sub(b.updated_ms) < after_ms {
            return None;
        }
        *boat = None;
        Some(text_msg(&json!({
            "t": "w", "k": "boat", "x": null, "z": null, "tied": true, "driver": null, "updatedMs": now,
        })))
    }
}

impl BarnState {
    fn position(&mut self, val: &Value) {
        self.x = quantize_num(val.get("x"), 50_000.0).or(self.x);
        self.z = quantize_num(val.get("z"), 50_000.0).or(self.z);
        self.h = quantize_num(val.get("h"), 1_000.0).unwrap_or(self.h);
    }

    fn release(&mut self) -> Message {
        self.driver = None;
        self.v = 0.0;
        self.wheel = 0.0;
        self.updated_ms = now_ms();
        world_message("barn", self)
    }

    /// Urban drives a tractor nobody has touched for `after_ms` back into the barn.
    /// No position means the tractor stands in its place in the barn.
    fn fetch_if_abandoned(&mut self, now: u64, after_ms: u64) -> Option<Message> {
        if self.driver.is_some() || self.x.is_none() || now.saturating_sub(self.updated_ms) < after_ms {
            return None;
        }
        self.x = None;
        self.z = None;
        self.h = 0.0;
        self.v = 0.0;
        self.wheel = 0.0;
        self.updated_ms = now;
        Some(world_message("barn", self))
    }
}

impl RelayInner {
    fn prune_smashed(&mut self, now: u64) {
        self.smashed
            .retain(|&(_, at)| now.saturating_sub(at) < SMASH_TTL_MS);
    }

    fn record_smash(&mut self, prop: u32, now: u64) {
        self.smashed.retain(|&(id, _)| id != prop);
        if self.smashed.len() == MAX_SMASHED {
            self.smashed.remove(0);
        }
        self.smashed.push((prop, now));
    }

    fn handle_world(&mut self, id: u32, val: &Value, now: Instant) -> bool {
        let Some(p) = self.players.get_mut(&id) else {
            return false;
        };
        let Some(kind) = val["k"].as_str() else {
            return true;
        };
        let msg = match kind {
            "boat_claim" => {
                let boat = self.boat.get_or_insert_with(|| {
                    let mut boat = BoatState::default();
                    boat.position(val);
                    boat
                });
                if let Some(driver) = boat.driver.filter(|&d| d != id) {
                    let denial = text_msg(&json!({"t":"w", "k":"boat_denied", "driver":driver}));
                    return p.tx.try_send(denial).is_ok();
                }
                boat.driver = Some(id);
                boat.updated_ms = now_ms();
                world_message("boat", boat)
            }
            "boat" => {
                let Some(boat) = self.boat.as_mut().filter(|b| b.driver == Some(id)) else {
                    return true;
                };
                let (Some((x, z, h, v)), Some(oar_ph), Some(motor), Some(tied)) = (
                    motion(val),
                    quantize_num(val.get("oarPh"), 1_000_000.0),
                    val["motor"].as_bool(),
                    val["tied"].as_bool(),
                ) else {
                    return true;
                };
                if !allow_update(&mut p.boat_at, now, MOTION_MIN_MS) {
                    return true;
                }
                *boat = BoatState {
                    x,
                    z,
                    h,
                    v,
                    motor,
                    oar_ph,
                    tied,
                    driver: Some(id),
                    updated_ms: now_ms(),
                };
                world_message("boat", boat)
            }
            "boat_leave" => {
                let Some(boat) = self.boat.as_mut().filter(|b| b.driver == Some(id)) else {
                    return true;
                };
                boat.position(val);
                boat.release()
            }
            "barn_open" if !self.barn.open => {
                self.barn.open = true;
                self.barn.updated_ms = now_ms();
                world_message("barn", &self.barn)
            }
            "tractor_claim" => {
                let barn = &mut self.barn;
                if let Some(driver) = barn.driver.filter(|&d| d != id) {
                    let denial = text_msg(&json!({"t":"w", "k":"tractor_denied", "driver":driver}));
                    return p.tx.try_send(denial).is_ok();
                }
                if barn.x.is_none() {
                    barn.position(val);
                }
                barn.open = true;
                barn.driver = Some(id);
                barn.updated_ms = now_ms();
                world_message("barn", barn)
            }
            "tractor" if self.barn.driver == Some(id) => {
                let (Some((x, z, h, v)), Some(wheel)) =
                    (motion(val), quantize_num(val.get("wheel"), 10.0))
                else {
                    return true;
                };
                if !allow_update(&mut p.tractor_at, now, MOTION_MIN_MS) {
                    return true;
                }
                self.barn = BarnState {
                    open: true,
                    x: Some(x),
                    z: Some(z),
                    h,
                    v,
                    wheel,
                    driver: Some(id),
                    updated_ms: now_ms(),
                };
                world_message("barn", &self.barn)
            }
            "tractor_leave" if self.barn.driver == Some(id) => {
                self.barn.position(val);
                self.barn.release()
            }
            "smash" => {
                let Some(prop) = val["id"].as_u64().filter(|&n| n <= 10_000) else {
                    return true;
                };
                let x = quantize_num(val.get("x"), 50_000.0);
                let z = quantize_num(val.get("z"), 50_000.0);
                if (val.get("x").is_some() && x.is_none())
                    || (val.get("z").is_some() && z.is_none())
                    || !allow_update(&mut p.smash_at, now, SMASH_MIN_MS)
                {
                    return true;
                }
                self.record_smash(prop as u32, now_ms());
                text_msg(&json!({"t":"w", "k":"smash", "n":id, "id":prop, "x":x, "z":z}))
            }
            _ => return true,
        };
        match kind {
            "boat" | "tractor" => broadcast_best_effort_locked(&self.players, msg, Some(id)),
            "smash" => broadcast_reliable_locked(self, msg, Some(id)),
            _ => broadcast_reliable_locked(self, msg, None),
        }
        true
    }
}

/// Reserve space for reliable control messages when dropping best-effort updates.
fn broadcast_best_effort_locked(players: &HashMap<u32, Player>, msg: Message, except: Option<u32>) {
    for (&id, p) in players {
        if Some(id) != except && p.joined && p.tx.capacity() >= SNAPSHOT_MIN_QUEUE_FREE {
            let _ = p.tx.try_send(msg.clone());
        }
    }
}

/// Disconnect slow recipients if they would otherwise miss a reliable state change.
fn broadcast_reliable_locked(inner: &mut RelayInner, msg: Message, except: Option<u32>) {
    let mut overloaded = Vec::new();
    enqueue_reliable(&inner.players, msg, except, &mut overloaded);
    drop_players_locked(inner, overloaded);
}

fn enqueue_reliable(
    players: &HashMap<u32, Player>,
    msg: Message,
    except: Option<u32>,
    pending: &mut Vec<u32>,
) {
    for (&id, p) in players {
        if Some(id) != except && p.joined && p.tx.try_send(msg.clone()).is_err() {
            pending.push(id);
        }
    }
}

/// One work list for disconnects, including further overloads caused by leave or release messages.
fn drop_players_locked(inner: &mut RelayInner, mut pending: Vec<u32>) {
    while let Some(id) = pending.pop() {
        let Some(p) = inner.players.remove(&id) else {
            continue;
        };
        inner.stats.disconnects += 1;
        let _ = p.cancel.send(true);
        if !p.joined {
            continue;
        }
        let msg = text_msg(&json!({ "t": "leave", "n": id }));
        enqueue_reliable(&inner.players, msg, None, &mut pending);
        if let Some(boat) = inner.boat.as_mut().filter(|b| b.driver == Some(id)) {
            enqueue_reliable(&inner.players, boat.release(), None, &mut pending);
        }
        if inner.barn.driver == Some(id) {
            enqueue_reliable(&inner.players, inner.barn.release(), None, &mut pending);
        }
    }
}

/// Quantizes a finite number to 2 decimal places using JS `Math.round` tie-breaking (+infinity).
fn quantize_num(v: Option<&Value>, lim: f64) -> Option<f64> {
    let n = v?.as_f64()?;
    if !n.is_finite() || n.abs() > lim {
        return None;
    }
    let rounded = (n * 100.0 + 0.5).floor() / 100.0;
    Some(if rounded == 0.0 { 0.0 } else { rounded })
}

fn parse_flags(v: Option<&Value>) -> u8 {
    let Some(v) = v else {
        return 0;
    };
    if let Some(i) = v.as_i64() {
        return i as u8;
    }
    if let Some(f) = v.as_f64() {
        if f.is_finite() {
            // Modulo 2^32 truncation matching JS `(f | 0) & 255`.
            let wrapped = f.trunc().rem_euclid(4_294_967_296.0) as u32;
            return wrapped as u8;
        }
    }
    0
}

pub fn router(relay: Arc<Relay>) -> Router {
    Router::new()
        .fallback(root_handler)
        .with_state(relay)
}

async fn root_handler(
    State(relay): State<Arc<Relay>>,
    headers: HeaderMap,
    ws: Result<WebSocketUpgrade, WebSocketUpgradeRejection>,
) -> Response {
    if let Ok(ws) = ws {
        return upgrade_ws(relay, headers, ws);
    }
    let body = serde_json::to_string(&HealthBody {
        ok: true,
        players: relay.joined_count(),
    })
    .unwrap_or_else(|_| r#"{"ok":true,"players":0}"#.to_owned());
    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "application/json"),
            (header::CACHE_CONTROL, "no-store"),
            (header::ACCESS_CONTROL_ALLOW_ORIGIN, "*"),
        ],
        body,
    )
        .into_response()
}

fn upgrade_ws(relay: Arc<Relay>, headers: HeaderMap, ws: WebSocketUpgrade) -> Response {
    let origin = headers.get(header::ORIGIN).and_then(|v| v.to_str().ok());
    if !origin_ok(origin, &relay.config.allowed_origins) {
        return (StatusCode::FORBIDDEN, "origin").into_response();
    }
    if relay.is_full() {
        return (StatusCode::SERVICE_UNAVAILABLE, "full").into_response();
    }

    ws.max_message_size(MAX_PAYLOAD_BYTES)
        .max_frame_size(MAX_PAYLOAD_BYTES)
        .on_upgrade(move |mut socket| async move {
            let Some((id, rx, cancel_rx)) = relay.alloc_player() else {
                let _ = timeout(
                    CLOSE_TIMEOUT,
                    socket.send(Message::Close(Some(CloseFrame {
                        code: 1013,
                        reason: Utf8Bytes::from_static("full"),
                    }))),
                )
                .await;
                return;
            };
            handle_socket(relay, id, socket, rx, cancel_rx).await;
        })
}

async fn handle_socket(
    relay: Arc<Relay>,
    id: u32,
    socket: WebSocket,
    mut out_rx: mpsc::Receiver<Message>,
    mut cancel_rx: watch::Receiver<bool>,
) {
    let (mut ws_tx, mut ws_rx) = socket.split();
    let mut writer_cancel = cancel_rx.clone();

    let mut writer = tokio::spawn(async move {
        loop {
            let msg = tokio::select! {
                biased;
                _ = writer_cancel.changed() => {
                    let _ = timeout(
                        CLOSE_TIMEOUT,
                        ws_tx.send(Message::Close(Some(CloseFrame {
                            code: 1000,
                            reason: Utf8Bytes::from_static("bye"),
                        }))),
                    )
                    .await;
                    let _ = timeout(CLOSE_TIMEOUT, ws_tx.close()).await;
                    break;
                }
                msg = out_rx.recv() => match msg {
                    Some(m) => m,
                    None => break,
                }
            };

            let send_res = tokio::select! {
                biased;
                _ = writer_cancel.changed() => {
                    let _ = timeout(CLOSE_TIMEOUT, ws_tx.close()).await;
                    break;
                }
                res = timeout(WRITE_TIMEOUT, ws_tx.send(msg)) => res,
            };

            match send_res {
                Ok(Ok(())) => {}
                Ok(Err(_)) | Err(_) => break,
            }
        }
    });

    loop {
        tokio::select! {
            biased;
            _ = cancel_rx.changed() => break,
            next = ws_rx.next() => {
                match next {
                    Some(Ok(Message::Text(text))) => {
                        let keep = tokio::select! {
                            _ = cancel_rx.changed() => break,
                            keep = relay.handle_text(id, text.as_str()) => keep,
                        };
                        if !keep {
                            break;
                        }
                    }
                    Some(Ok(Message::Binary(data))) => {
                        if !relay.handle_binary(id, &data) {
                            break;
                        }
                    }
                    Some(Ok(Message::Pong(_))) => {
                        relay.mark_pong(id);
                    }
                    Some(Ok(Message::Ping(_))) => {
                        // tungstenite queues the Pong reply automatically.
                    }
                    Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
                }
            }
        }
    }

    relay.drop_player(id);
    if timeout(CLOSE_TIMEOUT, &mut writer).await.is_err() {
        writer.abort();
    }
}

/// Spawns the 10 Hz snapshot/budget loop and the keep-alive ping loop.
pub fn spawn_background_tasks(
    relay: Arc<Relay>,
    mut shutdown: watch::Receiver<bool>,
) -> (tokio::task::JoinHandle<()>, tokio::task::JoinHandle<()>) {
    let tick_relay = Arc::clone(&relay);
    let mut tick_shutdown = shutdown.clone();
    let tick_task = tokio::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_millis(TICK_MS));
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            tokio::select! {
                _ = tick_shutdown.changed() => break,
                _ = interval.tick() => tick_relay.tick(),
            }
        }
    });

    let ping_interval = relay.config.ping_interval;
    let ping_task = tokio::spawn(async move {
        let mut interval = tokio::time::interval(ping_interval);
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        interval.tick().await; // skip immediate first tick
        loop {
            tokio::select! {
                _ = shutdown.changed() => break,
                _ = interval.tick() => relay.ping_all(),
            }
        }
    });

    (tick_task, ping_task)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_quantize_num_js_tie_breaking() {
        assert_eq!(quantize_num(Some(&serde_json::json!(10.123)), 50_000.0), Some(10.12));
        assert_eq!(quantize_num(Some(&serde_json::json!(-1.125)), 50_000.0), Some(-1.12));
        assert_eq!(quantize_num(Some(&serde_json::json!(-0.005)), 50_000.0), Some(0.0));
        assert_eq!(quantize_num(Some(&serde_json::json!(99_999.0)), 50_000.0), None);
    }

    #[tokio::test(start_paused = true)]
    async fn slow_write_bounds_other_joins_without_welcoming_an_empty_elk() {
        use futures_util::FutureExt;
        let store = Arc::new(crate::store::slow_store());
        let relay = Relay::new(Config {
            store: store.clone(),
            ..Config::default()
        });
        let (id, mut messages, _) = relay.alloc_player().unwrap();
        let (guest, mut guest_messages, _) = relay.alloc_player().unwrap();
        let state = json!({"apples": 12});
        let write = store.save_with_ts("Bo", &state);
        tokio::pin!(write);
        assert!(write.as_mut().now_or_never().is_none());
        let start = tokio::time::Instant::now();
        let join = relay.handle_text(id, r#"{"t":"hello","name":"Eva"}"#);
        tokio::pin!(join);
        assert!(join.as_mut().now_or_never().is_none());
        assert!(relay.handle_text(guest, r#"{"t":"hello"}"#).await);
        assert!(guest_messages.try_recv().is_ok());
        assert_eq!(start.elapsed(), Duration::ZERO);
        assert!(!join.await);
        assert_eq!(start.elapsed(), Duration::from_secs(4));
        assert!(messages.try_recv().is_err());
        assert!(guest_messages.try_recv().is_err());
        let (at, read) = tokio::join!(write, store.load_with_ts("Bo"));
        assert_eq!(read.unwrap(), Some((state.clone(), at.unwrap())));
        assert_eq!(start.elapsed(), Duration::from_secs(5));
        store.flush().await;
    }

    #[tokio::test]
    async fn smash_uses_reserved_capacity_without_echo_and_drops_full_peers() {
        let relay = Relay::new(Config::default());
        let (sender, mut own, _) = relay.alloc_player().unwrap();
        let (peer, mut events, _) = relay.alloc_player().unwrap();
        let (slow, _full, cancelled) = relay.alloc_player().unwrap();
        for id in [sender, peer, slow] {
            assert!(relay.handle_text(id, r#"{"t":"hello"}"#).await);
        }
        while own.try_recv().is_ok() {}
        while events.try_recv().is_ok() {}
        {
            let inner = relay.inner.lock().unwrap();
            for (id, free) in [(peer, 2), (slow, 0)] {
                let tx = &inner.players[&id].tx;
                while tx.capacity() > free {
                    tx.try_send(Message::Ping(Bytes::new())).unwrap();
                }
            }
        }
        assert!(relay.handle_text(sender, r#"{"t":"w","k":"smash","id":7}"#).await);
        assert!(*cancelled.borrow());
        for _ in 0..SEND_QUEUE_CAP - 2 {
            assert!(matches!(events.try_recv(), Ok(Message::Ping(_))));
        }
        let Message::Text(msg) = events.try_recv().unwrap() else { panic!() };
        assert_eq!(serde_json::from_str::<Value>(&msg).unwrap(),
            json!({"t":"w","k":"smash","id":7,"n":sender,"x":null,"z":null}));
        let leave = text_msg(&json!({"t":"leave","n":slow}));
        assert_eq!(events.try_recv().unwrap(), leave);
        assert_eq!(own.try_recv().unwrap(), leave);
        assert!(own.is_empty());
    }

    #[test]
    fn smash_refresh_cap_and_tick_expiry() {
        let relay = Relay::new(Config::default());
        let now = now_ms();
        {
            let mut inner = relay.inner.lock().unwrap();
            for prop in 0..MAX_SMASHED as u32 {
                inner.record_smash(prop, now - SMASH_TTL_MS);
            }
            inner.record_smash(0, now);
            inner.record_smash(256, now);
            assert_eq!(inner.smashed.len(), MAX_SMASHED);
            assert_eq!(inner.smashed[0].0, 2);
        }
        relay.tick();
        assert_eq!(relay.inner.lock().unwrap().smashed, [(0, now), (256, now)]);
    }

    #[tokio::test]
    async fn overloaded_driver_is_released_during_reliable_broadcast() {
        let relay = Relay::new(Config::default());
        let (driver, rx, _cancel) = relay.alloc_player().unwrap();
        let (observer, mut events, _cancel) = relay.alloc_player().unwrap();
        assert!(relay.handle_text(driver, r#"{"t":"hello"}"#).await);
        assert!(relay.handle_text(driver, r#"{"t":"w","k":"boat_claim"}"#).await);
        drop(rx);
        assert!(relay.handle_text(observer, r#"{"t":"hello"}"#).await);
        let mut next = || match events.try_recv().unwrap() {
            Message::Text(msg) => serde_json::from_str::<Value>(&msg).unwrap(),
            _ => panic!("expected json"),
        };
        assert_eq!(next()["world"]["boat"]["driver"], driver);
        assert_eq!(next(), json!({"t":"leave", "n":driver}));
        let release = next();
        assert_eq!(release["k"], "boat");
        assert!(release["driver"].is_null());
        assert_eq!(relay.joined_count(), 1);
    }

    #[tokio::test]
    async fn throttled_motion_does_not_change_the_world() {
        let relay = Relay::new(Config::default());
        let (id, _rx, _cancel) = relay.alloc_player().unwrap();
        assert!(relay.handle_text(id, r#"{"t":"hello"}"#).await);
        let mut inner = relay.inner.lock().unwrap();
        let now = Instant::now();
        for kind in ["boat_claim", "tractor_claim"] {
            assert!(inner.handle_world(id, &json!({"k":kind}), now));
        }
        assert!(inner.barn.open);
        for (elapsed, x, expected) in [(0, 1, 1.0), (69, 2, 1.0), (70, 3, 3.0)] {
            let at = now + Duration::from_millis(elapsed);
            for kind in ["boat", "tractor"] {
                let motion = json!({"k": kind, "x": x, "z": 0, "h": 0, "v": 1,
                                    "wheel": 0, "oarPh": 0, "motor": false, "tied": false});
                assert!(inner.handle_world(id, &motion, at));
            }
            assert_eq!(inner.boat.as_ref().unwrap().x, expected);
            assert_eq!(inner.barn.x, Some(expected));
        }
    }

    #[tokio::test]
    async fn urban_fetches_a_tractor_left_unused_for_an_hour() {
        let relay = Relay::new(Config::default());
        let (driver, _rx, _cancel) = relay.alloc_player().unwrap();
        let (observer, mut events, _cancel) = relay.alloc_player().unwrap();
        for id in [driver, observer] {
            assert!(relay.handle_text(id, r#"{"t":"hello"}"#).await);
        }
        assert!(relay.handle_text(driver, r#"{"t":"w","k":"tractor_claim","x":5,"z":6,"h":1}"#).await);
        relay.tick();
        assert_eq!(relay.inner.lock().unwrap().barn.x, Some(5.0), "a driven tractor stays put");
        assert!(relay.handle_text(driver, r#"{"t":"w","k":"tractor_leave","x":7,"z":8,"h":1}"#).await);
        relay.inner.lock().unwrap().barn.updated_ms -= TRACTOR_FETCH_MS - 60_000;
        relay.tick();
        assert_eq!(relay.inner.lock().unwrap().barn.x, Some(7.0), "parked for 59 minutes");
        while events.try_recv().is_ok() {}
        relay.inner.lock().unwrap().barn.updated_ms -= 60_000;
        relay.tick();
        let msg = loop {
            if let Message::Text(msg) = events.try_recv().unwrap() {
                let msg = serde_json::from_str::<Value>(&msg).unwrap();
                if msg["t"] == "w" {
                    break msg;
                }
            }
        };
        assert_eq!(msg["k"], "barn");
        assert!(msg["x"].is_null() && msg["z"].is_null() && msg["driver"].is_null());
        assert_eq!(msg["open"], true, "the door stays open");
        let barn = &relay.inner.lock().unwrap().barn;
        assert_eq!((barn.x, barn.z), (None, None));
    }

    #[tokio::test]
    async fn gosta_fetches_a_boat_left_untied_for_an_hour() {
        let relay = Relay::new(Config::default());
        let (driver, _rx, _cancel) = relay.alloc_player().unwrap();
        let (observer, mut events, _cancel) = relay.alloc_player().unwrap();
        for id in [driver, observer] {
            assert!(relay.handle_text(id, r#"{"t":"hello"}"#).await);
        }
        assert!(relay.handle_text(driver, r#"{"t":"w","k":"boat_claim","x":5,"z":6,"h":1,"tied":false}"#).await);
        relay.inner.lock().unwrap().boat.as_mut().unwrap().updated_ms -= BOAT_FETCH_MS;
        relay.tick();
        assert!(relay.inner.lock().unwrap().boat.is_some(), "a driven boat stays put");
        assert!(relay.handle_text(driver, r#"{"t":"w","k":"boat_leave","x":7,"z":8,"h":1,"tied":false}"#).await);
        relay.inner.lock().unwrap().boat.as_mut().unwrap().updated_ms -= BOAT_FETCH_MS - 60_000;
        relay.tick();
        assert_eq!(relay.inner.lock().unwrap().boat.as_ref().unwrap().x, 7.0, "left for 59 minutes");
        while events.try_recv().is_ok() {}
        relay.inner.lock().unwrap().boat.as_mut().unwrap().updated_ms -= 60_000;
        relay.tick();
        let msg = loop {
            if let Message::Text(msg) = events.try_recv().unwrap() {
                let msg = serde_json::from_str::<Value>(&msg).unwrap();
                if msg["t"] == "w" {
                    break msg;
                }
            }
        };
        assert_eq!(msg["k"], "boat");
        assert!(msg["x"].is_null() && msg["driver"].is_null());
        assert_eq!(msg["tied"], true);
        assert!(relay.inner.lock().unwrap().boat.is_none(), "moored again, as before anyone took it out");

        // A boat tied up at its pole is never fetched.
        assert!(relay.handle_text(driver, r#"{"t":"w","k":"boat_claim","x":5,"z":6,"h":1}"#).await);
        assert!(relay.handle_text(driver, r#"{"t":"w","k":"boat_leave","x":5,"z":6,"h":1,"tied":true}"#).await);
        relay.inner.lock().unwrap().boat.as_mut().unwrap().updated_ms -= 2 * BOAT_FETCH_MS;
        relay.tick();
        assert!(relay.inner.lock().unwrap().boat.is_some());
    }

    #[test]
    fn rate_limits_use_independent_monotonic_intervals() {
        let now = Instant::now();
        for delay in [MOTION_MIN_MS, SMASH_MIN_MS, EVENT_MIN_MS] {
            let mut last = None;
            assert!(allow_update(&mut last, now, delay));
            assert!(!allow_update(
                &mut last,
                now + Duration::from_millis(delay - 1),
                delay
            ));
            assert!(allow_update(
                &mut last,
                now + Duration::from_millis(delay),
                delay
            ));
        }
    }
}
