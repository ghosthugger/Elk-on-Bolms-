//! Saved elks and recent chat, so a player who comes back under the same name continues where they were.
//!
//! There are no accounts: a save belongs to a player name (compared case-insensitively), so anyone who
//! types the same name gets the same elk. Everything lives in memory, and when `DATABASE_URL` is set it is
//! also written to PostgreSQL and loaded again when the server starts, so it survives restarts and deploys.
//! Without a database, saves and chat history last until the server restarts.

use std::collections::{HashMap, VecDeque};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde_json::Value;
use tokio::sync::mpsc;

/// Saves untouched this long are forgotten.
pub const SAVE_TTL_MS: u64 = 30 * 24 * 3600 * 1000;
/// Chat messages older than this are not shown to players who join.
pub const CHAT_TTL_MS: u64 = 24 * 3600 * 1000;
/// At most this many recent chat messages are kept and shown to a player who joins.
pub const CHAT_KEEP: usize = 40;
/// Largest saved state accepted, as compact JSON.
pub const MAX_SAVE_BYTES: usize = 1024;
/// Database writes waiting while the database is slow or down; newer writes are dropped beyond this.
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

enum DbOp {
    Save { key: String, name: String, state: String, at_ms: u64 },
    Clear { key: String },
    Chat(ChatEntry),
}

struct Inner {
    saves: HashMap<String, (String, u64)>,
    chat: VecDeque<ChatEntry>,
}

pub struct Store {
    inner: Mutex<Inner>,
    db: Option<mpsc::Sender<DbOp>>,
}

impl std::fmt::Debug for Store {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Store").field("database", &self.db.is_some()).finish()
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
            inner: Mutex::new(Inner { saves: HashMap::new(), chat: VecDeque::new() }),
            db: None,
        }
    }

    /// Connects to PostgreSQL, creates the tables if needed and loads what is there.
    /// Falls back to memory only (and says so) if the database can't be reached.
    pub async fn connect(url: &str) -> Self {
        match db::open(url).await {
            Ok((client, saves, chat)) => {
                println!("elk store: PostgreSQL connected, {} saved elks, {} chat messages", saves.len(), chat.len());
                let (tx, rx) = mpsc::channel(DB_QUEUE_CAP);
                tokio::spawn(db::writer(url.to_owned(), client, rx));
                Self {
                    inner: Mutex::new(Inner { saves, chat: chat.into() }),
                    db: Some(tx),
                }
            }
            Err(e) => {
                eprintln!("elk store: PostgreSQL unavailable ({e}); saves are kept in memory only");
                Self::memory()
            }
        }
    }

    pub fn has_database(&self) -> bool {
        self.db.is_some()
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn send_db(&self, op: DbOp) {
        if let Some(tx) = &self.db {
            if tx.try_send(op).is_err() {
                eprintln!("elk store: database write queue full, change kept in memory only");
            }
        }
    }

    /// The saved state for this player name, if any.
    pub fn load(&self, name: &str) -> Option<Value> {
        let key = save_key(name)?;
        let inner = self.lock();
        let (state, at) = inner.saves.get(&key)?;
        if now_ms().saturating_sub(*at) > SAVE_TTL_MS {
            return None;
        }
        serde_json::from_str(state).ok()
    }

    /// Saves (an object) or clears (`null`) this player's state. Returns false if it was refused.
    pub fn save(&self, name: &str, state: &Value) -> bool {
        let Some(key) = save_key(name) else {
            return false;
        };
        if state.is_null() {
            let removed = self.lock().saves.remove(&key).is_some();
            if removed {
                self.send_db(DbOp::Clear { key });
            }
            return true;
        }
        if !state.is_object() {
            return false;
        }
        let text = state.to_string();
        if text.len() > MAX_SAVE_BYTES {
            return false;
        }
        let at_ms = now_ms();
        {
            let mut inner = self.lock();
            if inner.saves.get(&key).is_some_and(|(s, _)| *s == text) {
                return true;
            }
            inner.saves.insert(key.clone(), (text.clone(), at_ms));
            if inner.saves.len() > MAX_SAVES_IN_MEMORY {
                // Forget expired saves, and if that isn't enough the oldest ones (the database keeps them).
                inner.saves.retain(|_, (_, at)| at_ms.saturating_sub(*at) <= SAVE_TTL_MS);
                while inner.saves.len() > MAX_SAVES_IN_MEMORY {
                    let oldest = inner.saves.iter().min_by_key(|(_, (_, at))| *at).map(|(k, _)| k.clone());
                    match oldest {
                        Some(k) => inner.saves.remove(&k),
                        None => break,
                    };
                }
            }
        }
        self.send_db(DbOp::Save { key, name: name.to_owned(), state: text, at_ms });
        true
    }

    /// Remembers one (already filtered) chat message.
    pub fn add_chat(&self, name: &str, text: &str) {
        let entry = ChatEntry { at_ms: now_ms(), name: name.to_owned(), text: text.to_owned() };
        {
            let mut inner = self.lock();
            inner.chat.push_back(entry.clone());
            while inner.chat.len() > CHAT_KEEP {
                inner.chat.pop_front();
            }
        }
        self.send_db(DbOp::Chat(entry));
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

    type Loaded = (Client, HashMap<String, (String, u64)>, Vec<ChatEntry>);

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
            .execute("DELETE FROM elk_saves WHERE updated_ms < $1", &[&(now - SAVE_TTL_MS as i64)])
            .await?;
        client
            .execute("DELETE FROM elk_chat WHERE at_ms < $1", &[&(now - CHAT_TTL_MS as i64)])
            .await?;

        let mut saves = HashMap::new();
        for row in client.query("SELECT name_key, state, updated_ms FROM elk_saves", &[]).await? {
            let key: String = row.get(0);
            let state: String = row.get(1);
            let at: i64 = row.get(2);
            saves.insert(key, (state, at.max(0) as u64));
        }
        let mut chat = Vec::new();
        let rows = client
            .query(
                "SELECT at_ms, name, text FROM elk_chat ORDER BY id DESC LIMIT $1",
                &[&(CHAT_KEEP as i64)],
            )
            .await?;
        for row in rows.into_iter().rev() {
            let at: i64 = row.get(0);
            chat.push(ChatEntry { at_ms: at.max(0) as u64, name: row.get(1), text: row.get(2) });
        }
        Ok((client, saves, chat))
    }

    async fn apply(client: &Client, op: &DbOp) -> Result<(), tokio_postgres::Error> {
        match op {
            DbOp::Save { key, name, state, at_ms } => {
                client
                    .execute(
                        "INSERT INTO elk_saves (name_key, name, state, updated_ms) VALUES ($1, $2, $3, $4)
                         ON CONFLICT (name_key) DO UPDATE SET name = $2, state = $3, updated_ms = $4",
                        &[key, name, state, &(*at_ms as i64)],
                    )
                    .await?;
            }
            DbOp::Clear { key } => {
                client.execute("DELETE FROM elk_saves WHERE name_key = $1", &[key]).await?;
            }
            DbOp::Chat(c) => {
                client
                    .execute(
                        "INSERT INTO elk_chat (at_ms, name, text) VALUES ($1, $2, $3)",
                        &[&(c.at_ms as i64), &c.name, &c.text],
                    )
                    .await?;
                client
                    .execute(
                        "DELETE FROM elk_chat WHERE at_ms < $1",
                        &[&(now_ms().saturating_sub(CHAT_TTL_MS) as i64)],
                    )
                    .await?;
            }
        }
        Ok(())
    }

    /// Writes changes in order. If the connection breaks it reconnects and retries, so a short
    /// database restart loses nothing; an operation that keeps failing is dropped after a few tries.
    pub(super) async fn writer(url: String, client: Client, mut rx: mpsc::Receiver<DbOp>) {
        let mut client = Some(client);
        while let Some(op) = rx.recv().await {
            for attempt in 0..5u32 {
                if client.as_ref().is_none_or(|c| c.is_closed()) {
                    client = connect(&url).await.ok();
                }
                if let Some(c) = &client {
                    match apply(c, &op).await {
                        Ok(()) => break,
                        Err(e) => {
                            eprintln!("elk store: write failed (try {}): {e}", attempt + 1);
                            if c.is_closed() {
                                client = None;
                            }
                        }
                    }
                }
                tokio::time::sleep(Duration::from_millis(500 * 2u64.pow(attempt))).await;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn shared_names_are_not_saved() {
        let s = Store::memory();
        assert!(!s.save("Älg", &json!({"x": 1})));
        assert!(!s.save("anonym ÄLG", &json!({"x": 1})));
        assert!(s.load("Älg").is_none());
    }

    #[test]
    fn save_load_clear_by_name_case_insensitive() {
        let s = Store::memory();
        assert!(s.save("Åsa", &json!({"x": 1.5, "got": 3})));
        assert_eq!(s.load("åsa"), Some(json!({"x": 1.5, "got": 3})));
        assert!(s.save("ÅSA", &Value::Null));
        assert!(s.load("Åsa").is_none());
    }

    #[test]
    fn rejects_non_objects_and_oversized() {
        let s = Store::memory();
        assert!(!s.save("Bo", &json!([1, 2])));
        assert!(!s.save("Bo", &json!({"pad": "x".repeat(MAX_SAVE_BYTES)})));
        assert!(s.load("Bo").is_none());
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
}
