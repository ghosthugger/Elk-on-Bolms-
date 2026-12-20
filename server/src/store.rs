//! Saved elks and recent chat, so a player who comes back under the same name continues where they were.
//!
//! There are no accounts: a save belongs to a player name (compared case-insensitively), so anyone who
//! types the same name gets the same elk. With PostgreSQL, saves are read and written through one
//! ordered worker. Without a database, saves and chat history last until the server restarts.

use std::collections::{HashMap, VecDeque};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde_json::Value;
use tokio::sync::{mpsc, oneshot};
use tokio::time::{timeout_at, Instant};

/// Saves untouched this long are forgotten.
pub const SAVE_TTL_MS: u64 = 30 * 24 * 3600 * 1000;
/// Chat messages older than this are not shown to players who join.
pub const CHAT_TTL_MS: u64 = 24 * 3600 * 1000;
/// At most this many recent chat messages are kept and shown to a player who joins.
pub const CHAT_KEEP: usize = 40;
/// Largest saved state accepted, as compact JSON.
pub const MAX_SAVE_BYTES: usize = 2048;
/// Leave headroom before the browser's five-second welcome timer.
const JOIN_BUDGET: Duration = Duration::from_secs(4);
/// Database requests waiting while the database is slow or down.
const DB_QUEUE_CAP: usize = 2048;
/// Saved elks kept in memory at most.
const MAX_SAVES_IN_MEMORY: usize = 20_000;

/// Names that everyone shares by default; their elks are never saved.
const SHARED_NAMES: &[&str] = &["älg", "anonym älg"];

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// The key a save is stored under, or `None` for shared default names.
pub fn save_key(name: &str) -> Option<String> {
    let key = name.trim().to_lowercase();
    if key.is_empty() || SHARED_NAMES.contains(&key.as_str()) {
        None
    } else {
        Some(key)
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct ChatEntry {
    pub at_ms: u64,
    pub name: String,
    pub text: String,
}

type Saved = (String, u64);

enum DbOp {
    Load {
        key: String,
    },
    Save {
        key: String,
        name: String,
        state: String,
        at_ms: u64,
    },
    Clear {
        key: String,
    },
    Chat {
        entry: ChatEntry,
        id: Option<i64>,
    },
}

impl DbOp {
    fn kind(&self) -> &'static str {
        match self {
            Self::Load { .. } => "load",
            Self::Save { .. } => "save",
            Self::Clear { .. } => "clear",
            Self::Chat { .. } => "chat",
        }
    }
}

struct Request {
    queued: Instant,
    op: DbOp,
    // A dropped reply means failure, distinct from a confirmed missing or cleared save.
    reply: Option<oneshot::Sender<Option<Saved>>>,
}

impl Request {
    async fn run<F>(self, execute: impl FnOnce(DbOp) -> F)
    where
        F: std::future::Future<Output = Result<Option<Saved>, ()>>,
    {
        let kind = self.op.kind();
        let result = if matches!(self.op, DbOp::Load { .. }) {
            let deadline = self.queued + JOIN_BUDGET;
            if Instant::now() >= deadline
                || self.reply.as_ref().is_some_and(oneshot::Sender::is_closed)
            {
                return;
            }
            let Ok(result) = timeout_at(deadline, execute(self.op)).await else {
                return;
            };
            result
        } else {
            // An abandoned acknowledgement must not cancel or reorder a write.
            execute(self.op).await
        };
        match result {
            Ok(saved) => {
                if let Some(reply) = self.reply {
                    let _ = reply.send(saved);
                }
            }
            Err(()) => eprintln!("elk store: event=failed op={kind}"),
        }
    }
}

struct DbWriter {
    tx: mpsc::Sender<Request>,
    task: tokio::task::JoinHandle<()>,
}

impl DbWriter {
    fn enqueue(&self, req: Request) -> Option<()> {
        if let Err(err) = self.tx.try_send(req) {
            eprintln!(
                "elk store: event=rejected op={} depth={}",
                err.into_inner().op.kind(),
                self.tx.max_capacity() - self.tx.capacity()
            );
            return None;
        }
        Some(())
    }

    fn submit(&self, op: DbOp) -> Option<(Instant, oneshot::Receiver<Option<Saved>>)> {
        let (tx, rx) = oneshot::channel();
        let queued = Instant::now();
        self.enqueue(Request {
            queued,
            op,
            reply: Some(tx),
        })?;
        Some((queued, rx))
    }
}

struct Inner {
    db: Option<DbWriter>,
    closed: bool,
    saves: HashMap<String, Saved>,
    chat: VecDeque<ChatEntry>,
}

pub struct Store {
    inner: Mutex<Inner>,
}

impl std::fmt::Debug for Store {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Store")
            .field("database", &self.has_database())
            .finish()
    }
}

impl Default for Store {
    fn default() -> Self {
        Self::memory()
    }
}

impl Store {
    /// A store that only keeps things in memory.
    pub fn memory() -> Self {
        Self {
            inner: Mutex::new(Inner {
                db: None,
                closed: false,
                saves: HashMap::new(),
                chat: VecDeque::new(),
            }),
        }
    }

    /// Never silently acknowledge volatile saves when persistence was configured.
    pub async fn connect(url: &str) -> Result<Self, String> {
        let (client, chat) = db::open(url).await?;
        println!(
            "elk store: PostgreSQL connected, {} chat messages",
            chat.len()
        );
        let (tx, rx) = mpsc::channel(DB_QUEUE_CAP);
        let task = tokio::spawn(db::writer(url.to_owned(), client, rx));
        let store = Self::memory();
        {
            let mut inner = store.lock();
            inner.db = Some(DbWriter { tx, task });
            inner.chat = chat.into();
        }
        Ok(store)
    }

    pub fn has_database(&self) -> bool {
        self.lock().db.is_some()
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Stop accepting database writes and drain the queue on shutdown.
    pub async fn flush(&self) {
        let writer = {
            let mut inner = self.lock();
            inner.closed = true;
            inner.db.take()
        };
        if let Some(DbWriter { tx, mut task }) = writer {
            drop(tx);
            match tokio::time::timeout(Duration::from_secs(5), &mut task).await {
                Ok(Ok(())) => {}
                Ok(Err(err)) => eprintln!("elk store: writer failed: {err}"),
                Err(_) => {
                    eprintln!("elk store: timed out draining database writes");
                    task.abort();
                }
            }
        }
    }

    /// A failed lookup must not be presented to a joining player as a new elk.
    pub async fn load_with_ts(&self, name: &str) -> Result<Option<(Value, u64)>, &'static str> {
        let Some(key) = save_key(name) else {
            return Ok(None);
        };
        let (queued, reply) = {
            let inner = self.lock();
            if inner.closed {
                return Err("store closed");
            }
            match &inner.db {
                Some(db) => db.submit(DbOp::Load { key }).ok_or("database busy")?,
                None => return decode(inner.saves.get(&key).cloned()),
            }
        };
        let deadline = queued + JOIN_BUDGET;
        match timeout_at(deadline, reply).await {
            Ok(result) if Instant::now() < deadline => {
                decode(result.map_err(|_| "database read failed")?)
            }
            _ => Err("timeout"),
        }
    }

    /// Return the confirmed timestamp, zero for a clear, or None on refusal or failure.
    pub async fn save_with_ts(&self, name: &str, state: &Value) -> Option<u64> {
        let key = save_key(name)?;
        let text = match state {
            Value::Null => None,
            Value::Object(_) => {
                let text = state.to_string();
                if text.len() > MAX_SAVE_BYTES {
                    return None;
                }
                Some(text)
            }
            _ => return None,
        };
        let (_, reply) = {
            let mut inner = self.lock();
            if inner.closed {
                return None;
            }
            let at_ms = now_ms();
            if let Some(db) = &inner.db {
                db.submit(match text {
                    Some(state) => DbOp::Save {
                        key,
                        name: name.to_owned(),
                        state,
                        at_ms,
                    },
                    None => DbOp::Clear { key },
                })?
            } else {
                let Some(text) = text else {
                    inner.saves.remove(&key);
                    return Some(0);
                };
                if let Some((old, at)) = inner.saves.get(&key) {
                    if *old == text && at_ms.saturating_sub(*at) <= SAVE_TTL_MS {
                        return Some(*at);
                    }
                }
                if inner.saves.len() >= MAX_SAVES_IN_MEMORY && !inner.saves.contains_key(&key) {
                    if let Some(oldest) = inner
                        .saves
                        .iter()
                        .min_by_key(|(_, (_, at))| *at)
                        .map(|(k, _)| k.clone())
                    {
                        inner.saves.remove(&oldest);
                    }
                }
                inner.saves.insert(key, (text, at_ms));
                return Some(at_ms);
            }
        };
        match reply.await.ok()? {
            Some((_, at)) if !state.is_null() => Some(at),
            None if state.is_null() => Some(0),
            _ => None,
        }
    }

    /// Remembers one (already filtered) chat message.
    pub fn add_chat(&self, name: &str, text: &str) {
        let mut inner = self.lock();
        let entry = ChatEntry {
            at_ms: now_ms(),
            name: name.to_owned(),
            text: text.to_owned(),
        };
        inner.chat.push_back(entry.clone());
        while inner.chat.len() > CHAT_KEEP {
            inner.chat.pop_front();
        }
        if let Some(db) = &inner.db {
            db.enqueue(Request {
                queued: Instant::now(),
                op: DbOp::Chat { entry, id: None },
                reply: None,
            });
        }
    }

    /// Recent chat, oldest first.
    pub fn recent_chat(&self) -> Vec<ChatEntry> {
        let cutoff = now_ms().saturating_sub(CHAT_TTL_MS);
        let mut inner = self.lock();
        while inner.chat.front().is_some_and(|c| c.at_ms < cutoff) {
            inner.chat.pop_front();
        }
        inner.chat.iter().cloned().collect()
    }
}

fn decode(saved: Option<Saved>) -> Result<Option<(Value, u64)>, &'static str> {
    let Some((state, at)) = saved else {
        return Ok(None);
    };
    if now_ms().saturating_sub(at) > SAVE_TTL_MS {
        return Ok(None);
    }
    let value = serde_json::from_str(&state).map_err(|_| "invalid saved JSON")?;
    Ok(Some((value, at)))
}

mod db {
    use super::*;
    use tokio_postgres::{Client, NoTls};

    const SCHEMA: &str = "
        CREATE TABLE IF NOT EXISTS elk_saves (
            name_key   text PRIMARY KEY,
            name       text NOT NULL,
            state      text NOT NULL,
            updated_ms bigint NOT NULL
        );
        CREATE TABLE IF NOT EXISTS elk_chat (
            id      bigserial PRIMARY KEY,
            at_ms   bigint NOT NULL,
            name    text NOT NULL,
            text    text NOT NULL
        );
        CREATE INDEX IF NOT EXISTS elk_chat_at ON elk_chat (at_ms);
    ";

    type Loaded = (Client, Vec<ChatEntry>);

    async fn connect(url: &str) -> Result<Client, tokio_postgres::Error> {
        let (client, conn) = tokio_postgres::connect(url, NoTls).await?;
        tokio::spawn(async move {
            if let Err(e) = conn.await {
                eprintln!("elk store: database connection closed: {e}");
            }
        });
        Ok(client)
    }

    pub(super) async fn open(url: &str) -> Result<Loaded, String> {
        let client = tokio::time::timeout(Duration::from_secs(10), connect(url))
            .await
            .map_err(|_| "timed out connecting".to_owned())?
            .map_err(|e| e.to_string())?;
        load(client).await.map_err(|e| e.to_string())
    }

    async fn load(client: Client) -> Result<Loaded, tokio_postgres::Error> {
        client.batch_execute(SCHEMA).await?;
        let now = now_ms() as i64;
        client
            .execute(
                "DELETE FROM elk_saves WHERE updated_ms < $1",
                &[&(now - SAVE_TTL_MS as i64)],
            )
            .await?;
        client
            .execute(
                "DELETE FROM elk_chat WHERE at_ms < $1",
                &[&(now - CHAT_TTL_MS as i64)],
            )
            .await?;

        let mut chat = Vec::new();
        let rows = client
            .query(
                "SELECT at_ms, name, text FROM elk_chat ORDER BY id DESC LIMIT $1",
                &[&(CHAT_KEEP as i64)],
            )
            .await?;
        for row in rows.into_iter().rev() {
            let at: i64 = row.get(0);
            chat.push(ChatEntry {
                at_ms: at.max(0) as u64,
                name: row.get(1),
                text: row.get(2),
            });
        }
        Ok((client, chat))
    }

    async fn apply(client: &Client, op: &mut DbOp) -> Result<Option<Saved>, tokio_postgres::Error> {
        match op {
            DbOp::Load { key } => {
                let row = client
                    .query_opt(
                        "SELECT state, updated_ms FROM elk_saves WHERE name_key = $1",
                        &[key],
                    )
                    .await?;
                Ok(row.map(|r| (r.get(0), r.get::<_, i64>(1).max(0) as u64)))
            }
            DbOp::Save {
                key,
                name,
                state,
                at_ms,
            } => {
                let row = client.query_one(
                    "INSERT INTO elk_saves (name_key, name, state, updated_ms) VALUES ($1, $2, $3, $4)
                     ON CONFLICT (name_key) DO UPDATE SET name = $2, state = $3,
                     updated_ms = CASE WHEN elk_saves.state = $3 AND elk_saves.updated_ms >= $5
                                       THEN elk_saves.updated_ms ELSE $4 END
                     RETURNING updated_ms",
                    &[key, name, state, &(*at_ms as i64), &(*at_ms as i64 - SAVE_TTL_MS as i64)],
                ).await?;
                Ok(Some((state.clone(), row.get::<_, i64>(0) as u64)))
            }
            DbOp::Clear { key } => {
                client
                    .execute("DELETE FROM elk_saves WHERE name_key = $1", &[key])
                    .await?;
                Ok(None)
            }
            DbOp::Chat { entry, id } => {
                // Keep the sequence number across retries, even if the INSERT reply was lost.
                if id.is_none() {
                    let row = client
                        .query_one(
                            "SELECT nextval(pg_get_serial_sequence('elk_chat', 'id'))",
                            &[],
                        )
                        .await?;
                    *id = Some(row.get(0));
                }
                client
                    .execute(
                        "INSERT INTO elk_chat (id, at_ms, name, text) VALUES ($1, $2, $3, $4)
                     ON CONFLICT (id) DO NOTHING",
                        &[id, &(entry.at_ms as i64), &entry.name, &entry.text],
                    )
                    .await?;
                client
                    .execute(
                        "DELETE FROM elk_chat WHERE at_ms < $1",
                        &[&(now_ms().saturating_sub(CHAT_TTL_MS) as i64)],
                    )
                    .await?;
                Ok(None)
            }
        }
    }

    pub(super) async fn writer(url: String, client: Client, mut rx: mpsc::Receiver<Request>) {
        let mut client = client;
        let mut next_warning = Instant::now();
        while let Some(req) = rx.recv().await {
            let wait_ms = req.queued.elapsed().as_millis();
            let depth = rx.len();
            if (wait_ms >= 250 || depth >= DB_QUEUE_CAP / 2) && Instant::now() >= next_warning {
                eprintln!(
                    "elk store: event=pressure op={} depth={depth} wait_ms={wait_ms}",
                    req.op.kind()
                );
                next_warning = Instant::now() + Duration::from_secs(10);
            }
            req.run(|op| retry(&url, &mut client, op)).await;
        }
    }

    async fn retry(url: &str, client: &mut Client, mut op: DbOp) -> Result<Option<Saved>, ()> {
        for attempt in 0..3 {
            if attempt > 0 {
                eprintln!(
                    "elk store: event=retry op={} attempt={}",
                    op.kind(),
                    attempt + 1
                );
            }
            let result = tokio::time::timeout(Duration::from_secs(2), async {
                if client.is_closed() {
                    *client = connect(url).await?;
                }
                apply(client, &mut op).await
            })
            .await;
            match result {
                Ok(Ok(saved)) => return Ok(saved),
                Ok(Err(_)) => eprintln!("elk store: event=error op={}", op.kind()),
                Err(_) => eprintln!("elk store: event=timeout op={}", op.kind()),
            }
            if attempt < 2 {
                tokio::time::sleep(Duration::from_millis(250 << attempt)).await;
            }
        }
        Err(())
    }

    #[tokio::test]
    #[ignore = "requires ELK_TEST_DATABASE_URL"]
    async fn postgres_retries_preserve_save_time_and_chat_identity() {
        let client = connect(&std::env::var("ELK_TEST_DATABASE_URL").unwrap())
            .await
            .unwrap();
        client
            .batch_execute(&SCHEMA.replace("CREATE TABLE", "CREATE TEMP TABLE"))
            .await
            .unwrap();
        let key = "bo".to_owned();
        let at = now_ms();
        let save = |at_ms| DbOp::Save {
            key: key.clone(),
            name: "Bo".into(),
            state: "{}".into(),
            at_ms,
        };
        apply(&client, &mut save(at)).await.unwrap();
        let saved = apply(&client, &mut save(at + 1)).await.unwrap();
        assert_eq!(saved, Some(("{}".into(), at)));
        let mut load = DbOp::Load { key: key.clone() };
        assert_eq!(apply(&client, &mut load).await.unwrap(), saved);
        apply(&client, &mut DbOp::Clear { key }).await.unwrap();
        assert_eq!(apply(&client, &mut load).await.unwrap(), None);

        let message = || DbOp::Chat {
            entry: ChatEntry {
                at_ms: at,
                name: "Bo".into(),
                text: "hej".into(),
            },
            id: None,
        };
        let mut first = message();
        apply(&client, &mut first).await.unwrap();
        apply(&client, &mut first).await.unwrap(); // replay after a lost response
        apply(&client, &mut message()).await.unwrap(); // distinct but identical message
        let rows = client.query("SELECT id FROM elk_chat", &[]).await.unwrap();
        assert_eq!(rows.len(), 2);
    }
}

#[cfg(test)]
pub(crate) fn slow_store() -> Store {
    let store = Store::memory();
    let (tx, mut rx) = mpsc::channel::<Request>(8);
    let task = tokio::spawn(async move {
        let mut saved = None;
        while let Some(req) = rx.recv().await {
            req.run(|op| async {
                match op {
                    DbOp::Save { state, at_ms, .. } => {
                        tokio::time::sleep(Duration::from_secs(5)).await;
                        saved = Some((state, at_ms));
                    }
                    DbOp::Load { key } => assert_eq!(key, "bo", "expired lookup ran"),
                    _ => panic!("unexpected operation"),
                }
                Ok(saved.clone())
            })
            .await;
        }
    });
    store.lock().db = Some(DbWriter { tx, task });
    store
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[tokio::test]
    async fn shared_names_are_not_saved() {
        let s = Store::memory();
        assert!(s.save_with_ts("Älg", &json!({"x": 1})).await.is_none());
        assert!(s
            .save_with_ts("anonym ÄLG", &json!({"x": 1}))
            .await
            .is_none());
        assert!(s.load_with_ts("Älg").await.unwrap().is_none());
    }

    #[tokio::test]
    async fn save_load_clear_by_name_case_insensitive() {
        let s = Store::memory();
        assert!(s
            .save_with_ts("Åsa", &json!({"x": 1.5, "got": 3}))
            .await
            .is_some());
        assert_eq!(
            s.load_with_ts("åsa").await.unwrap().map(|(v, _)| v),
            Some(json!({"x": 1.5, "got": 3}))
        );
        assert!(s.save_with_ts("ÅSA", &Value::Null).await.is_some());
        assert!(s.load_with_ts("Åsa").await.unwrap().is_none());
    }

    #[tokio::test]
    async fn rejects_non_objects_and_oversized() {
        let s = Store::memory();
        assert!(s.save_with_ts("Bo", &json!([1, 2])).await.is_none());
        assert!(s
            .save_with_ts("Bo", &json!({"pad": "x".repeat(MAX_SAVE_BYTES)}))
            .await
            .is_none());
        assert!(s.load_with_ts("Bo").await.unwrap().is_none());
    }

    #[test]
    fn chat_keeps_the_latest() {
        let s = Store::memory();
        for i in 0..(CHAT_KEEP + 5) {
            s.add_chat("Bo", &format!("hej {i}"));
        }
        let c = s.recent_chat();
        assert_eq!(c.len(), CHAT_KEEP);
        assert_eq!(c.last().unwrap().text, format!("hej {}", CHAT_KEEP + 4));
    }

    #[tokio::test]
    async fn timestamps_match_the_stored_save_and_expired_saves_can_be_replaced() {
        let s = Store::memory();
        let state = json!({"pad": "x".repeat(2048 - 10)});
        assert_eq!(state.to_string().len(), 2048);
        let at = s.save_with_ts("Bo", &state).await.unwrap();
        assert!(at > 0);
        assert_eq!(
            s.load_with_ts("BO").await.unwrap(),
            Some((state.clone(), at))
        );
        assert_eq!(s.save_with_ts("bo", &state).await, Some(at));
        assert_eq!(
            s.save_with_ts("Bo", &json!({"pad":"x".repeat(2039)})).await,
            None
        );
        assert_eq!(
            s.load_with_ts("bo").await.unwrap().map(|(v, _)| v),
            Some(state.clone())
        );
        s.lock().saves.get_mut("bo").unwrap().1 = at - SAVE_TTL_MS - 1;
        assert!(s.load_with_ts("Bo").await.unwrap().is_none());
        assert!(s.save_with_ts("Bo", &state).await.is_some());
        assert_eq!(
            s.load_with_ts("bo").await.unwrap().map(|(v, _)| v),
            Some(state)
        );
        assert_eq!(s.save_with_ts("Bo", &Value::Null).await, Some(0));
        assert!(s.load_with_ts("Bo").await.unwrap().is_none());
    }

    #[tokio::test]
    async fn shutdown_drains_ordered_writes_including_uncached_clear() {
        let store = std::sync::Arc::new(Store::memory());
        let (tx, mut rx) = mpsc::channel::<Request>(4);
        let (done, mut drained) = tokio::sync::oneshot::channel();
        let task = tokio::spawn(async move {
            let mut keys = Vec::new();
            while let Some(Request { op, reply, .. }) = rx.recv().await {
                match op {
                    DbOp::Save {
                        key, state, at_ms, ..
                    } => {
                        keys.push(format!("save {key}"));
                        reply.unwrap().send(Some((state, at_ms))).unwrap();
                    }
                    DbOp::Clear { key } => {
                        keys.push(format!("clear {key}"));
                        reply.unwrap().send(None).unwrap();
                    }
                    DbOp::Chat { entry, .. } => keys.push(entry.text),
                    DbOp::Load { .. } => panic!("unexpected read"),
                }
            }
            done.send(keys).unwrap();
        });
        store.lock().db = Some(DbWriter { tx, task });
        assert!(store.save_with_ts("Bo", &json!({"x":1})).await.is_some());
        assert_eq!(store.save_with_ts("BO", &Value::Null).await, Some(0));
        assert_eq!(store.save_with_ts("Åsa", &Value::Null).await, Some(0));
        store.add_chat("Bo", "queued at shutdown");
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let config = crate::relay::Config {
            store: store.clone(),
            ..Default::default()
        };
        crate::serve(listener, config, async {}).await.unwrap();
        assert_eq!(
            drained.try_recv().unwrap(),
            ["save bo", "clear bo", "clear åsa", "queued at shutdown"]
        );
        assert!(!store.has_database());
        assert_eq!(store.save_with_ts("Bo", &json!({})).await, None);
        store.flush().await; // idempotent
    }

    #[tokio::test(start_paused = true)]
    async fn in_flight_read_only_gets_the_remaining_join_budget() {
        let store = Store::memory();
        let (tx, mut rx) = mpsc::channel::<Request>(1);
        let task = tokio::spawn(async move {
            let req = rx.recv().await.unwrap();
            tokio::time::sleep(Duration::from_secs(3)).await;
            req.run(|_| std::future::pending()).await;
            rx.recv().await.unwrap().run(|_| async { Ok(None) }).await;
        });
        store.lock().db = Some(DbWriter { tx, task });
        let start = Instant::now();
        assert_eq!(store.load_with_ts("Bo").await, Err("timeout"));
        assert_eq!(store.load_with_ts("Eva").await, Ok(None));
        assert_eq!(start.elapsed(), Duration::from_secs(4));
        store.flush().await;
    }

    #[tokio::test]
    async fn full_database_queue_refuses_changes_without_diverging_from_cache() {
        let s = Store::memory();
        let (tx, mut rx) = mpsc::channel(1);
        let task = tokio::spawn(async move { while rx.recv().await.is_some() {} });
        s.lock().db = Some(DbWriter { tx, task });
        s.add_chat("Bo", "hej"); // fill the queue before yielding
        assert_eq!(s.save_with_ts("Bo", &json!({"x":2})).await, None);
        assert_eq!(s.save_with_ts("Bo", &Value::Null).await, None);
        assert!(s.load_with_ts("bo").await.is_err());
        s.flush().await;
    }

    #[tokio::test]
    async fn database_is_authoritative_and_failed_writes_do_not_poison_retries() {
        let store = Store::memory();
        let (tx, mut rx) = mpsc::channel(1);
        store.lock().db = Some(DbWriter {
            tx,
            task: tokio::spawn(async {}),
        });
        let state = json!({"x": 1});
        let at = now_ms() - 100;
        let save = store.save_with_ts("Bo", &state);
        tokio::pin!(save);
        use futures_util::FutureExt;
        assert!(save.as_mut().now_or_never().is_none());
        assert!(store.inner.try_lock().is_ok());
        drop(rx.try_recv().unwrap()); // worker exhausted retries
        assert_eq!(save.await, None);

        let (result, ()) = tokio::join!(store.save_with_ts("Bo", &state), async {
            let req = rx.recv().await.unwrap();
            assert!(matches!(req.op, DbOp::Save { .. }));
            req.reply
                .unwrap()
                .send(Some((state.to_string(), at)))
                .unwrap();
        });
        assert_eq!(result, Some(at));
        assert!(store.lock().saves.is_empty());
        let (loaded, ()) = tokio::join!(store.load_with_ts("BO"), async {
            let req = rx.recv().await.unwrap();
            assert!(matches!(req.op, DbOp::Load { key } if key == "bo"));
            req.reply
                .unwrap()
                .send(Some((state.to_string(), at)))
                .unwrap();
        });
        assert_eq!(loaded.unwrap(), Some((state.clone(), at)));
        let (clear, ()) = tokio::join!(store.save_with_ts("Bo", &Value::Null), async {
            drop(rx.recv().await.unwrap());
        });
        assert_eq!(clear, None);
    }
}
