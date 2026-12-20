use std::time::Duration;

use elk_server::relay::Config;
use elk_server::voice::VOICE_MAGIC;
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::oneshot;
use tokio::time::timeout;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::HeaderValue;
use tokio_tungstenite::tungstenite::Message as TMsg;
use tokio_tungstenite::{connect_async, MaybeTlsStream, WebSocketStream};

type WsClient = WebSocketStream<MaybeTlsStream<TcpStream>>;

async fn start_relay(config: Config) -> (u16, oneshot::Sender<()>) {
    let (port, stop, _) = spawn_relay(config).await;
    (port, stop)
}

async fn spawn_relay(config: Config) -> (u16, oneshot::Sender<()>, tokio::task::JoinHandle<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let (stop_tx, stop_rx) = oneshot::channel::<()>();
    let task = tokio::spawn(async move {
        elk_server::serve(listener, config, async move {
            let _ = stop_rx.await;
        })
        .await
        .unwrap();
    });
    (port, stop_tx, task)
}

async fn connect_ws(
    port: u16,
    path: &str,
    origin: &str,
) -> Result<WsClient, tokio_tungstenite::tungstenite::Error> {
    let url = format!("ws://127.0.0.1:{port}{path}");
    let mut req = url.into_client_request().unwrap();
    req.headers_mut()
        .insert("Origin", HeaderValue::from_str(origin).unwrap());
    let (ws, _) = connect_async(req).await?;
    Ok(ws)
}

async fn send_json(ws: &mut WsClient, val: Value) {
    ws.send(TMsg::Text(val.to_string().into())).await.unwrap();
}

async fn wait_json_matching<F>(ws: &mut WsClient, label: &str, mut pred: F) -> Value
where
    F: FnMut(&Value) -> bool,
{
    timeout(Duration::from_secs(3), async {
        loop {
            match ws.next().await {
                Some(Ok(TMsg::Text(txt))) => {
                    let v: Value = serde_json::from_str(txt.as_str()).unwrap();
                    if pred(&v) {
                        return v;
                    }
                }
                Some(Ok(TMsg::Ping(_))) | Some(Ok(TMsg::Pong(_))) | Some(Ok(TMsg::Binary(_))) => {}
                other => panic!("unexpected ws item while waiting for {label}: {other:?}"),
            }
        }
    })
    .await
    .unwrap_or_else(|_| panic!("timeout waiting for {label}"))
}

async fn wait_json(ws: &mut WsClient, expected_t: &str) -> Value {
    wait_json_matching(ws, expected_t, |v| {
        v.get("t").and_then(Value::as_str) == Some(expected_t)
    })
    .await
}

#[tokio::test]
#[ignore = "requires disposable ELK_TEST_DATABASE_URL"]
async fn postgres_restart_restores_acknowledged_save() {
    use elk_server::store::{now_ms, Store};
    let url = std::env::var("ELK_TEST_DATABASE_URL").unwrap();
    assert!(!url.trim().is_empty());
    let name = format!("T{}", now_ms());
    let state = json!({"apples": 17, "x": 23});
    let mut saved_at = None;
    for _ in 0..2 {
        let config = Config {
            store: Store::connect(&url).await.unwrap().into(),
            ..Config::default()
        };
        let (port, stop, task) = spawn_relay(config).await;
        let mut ws = connect_ws(port, "/ws", "http://localhost:8080")
            .await
            .unwrap();
        send_json(&mut ws, json!({"t":"hello", "name":name})).await;
        let welcome = wait_json(&mut ws, "welcome").await;
        if let Some(at) = saved_at {
            assert_eq!(welcome["save"], state);
            assert_eq!(welcome["saveAt"], at);
        } else {
            assert!(welcome["save"].is_null());
            send_json(&mut ws, json!({"t":"save", "st":state})).await;
            let ack = wait_json(&mut ws, "saved").await;
            assert_eq!(ack["ok"], true);
            let at = ack["at"].as_u64().unwrap();
            assert!(at > 0);
            saved_at = Some(at);
        }
        ws.close(None).await.unwrap();
        stop.send(()).unwrap();
        timeout(Duration::from_secs(10), task)
            .await
            .unwrap()
            .unwrap();
    }
}

async fn wait_binary(ws: &mut WsClient) -> Vec<u8> {
    timeout(Duration::from_secs(3), async {
        loop {
            match ws.next().await {
                Some(Ok(TMsg::Binary(b))) => return b.to_vec(),
                Some(Ok(TMsg::Text(_))) | Some(Ok(TMsg::Ping(_))) | Some(Ok(TMsg::Pong(_))) => {}
                other => panic!("unexpected ws item while waiting for binary: {other:?}"),
            }
        }
    })
    .await
    .expect("timeout waiting for binary voice frame")
}

async fn assert_no_binary(ws: &mut WsClient, wait_ms: u64) {
    let res = timeout(Duration::from_millis(wait_ms), async {
        loop {
            match ws.next().await {
                Some(Ok(TMsg::Binary(b))) => panic!("unexpected binary frame: {} bytes", b.len()),
                Some(Ok(TMsg::Close(_))) | Some(Err(_)) | None => {
                    panic!("receiver unexpectedly disconnected while checking for silence");
                }
                Some(Ok(_)) => {}
            }
        }
    })
    .await;
    assert!(res.is_err(), "expected quiet timeout with no binary frames");
}

async fn wait_closed(ws: &mut WsClient) {
    timeout(Duration::from_secs(3), async {
        loop {
            match ws.next().await {
                Some(Ok(TMsg::Close(_))) | Some(Err(_)) | None => return,
                Some(Ok(_)) => {}
            }
        }
    })
    .await
    .expect("timeout waiting for connection close");
}

fn make_voice_frame(seq: u8, sample_count: u16) -> Vec<u8> {
    let mut b = vec![0u8; 7 + (sample_count as usize).div_ceil(2)];
    b[0] = VOICE_MAGIC;
    b[1] = seq;
    b[2..4].copy_from_slice(&1234i16.to_le_bytes());
    b[4] = 12;
    b[5..7].copy_from_slice(&sample_count.to_le_bytes());
    b[7] = 0xab;
    b
}

async fn http_get(port: u16, path: &str) -> String {
    let mut stream = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
    let req = format!("GET {path} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n");
    stream.write_all(req.as_bytes()).await.unwrap();
    let mut resp = String::new();
    stream.read_to_string(&mut resp).await.unwrap();
    resp
}

#[tokio::test]
async fn full_relay_protocol_integration() {
    let origin = "https://ghosthugger.github.io";
    let (port, stop) = start_relay(Config::default()).await;

    // 1. Health check endpoint works on `/` and fallback paths like `/health`
    for path in ["/", "/health"] {
        let health = http_get(port, path).await;
        assert!(health.starts_with("HTTP/1.1 200 OK"));
        assert!(health.to_lowercase().contains("access-control-allow-origin: *"));
        assert!(health.to_lowercase().contains("cache-control: no-store"));
        assert!(health.ends_with(r#"{"ok":true,"players":0}"#));
    }

    // 2. Evil origin rejected
    let bad = connect_ws(port, "/ws", "https://evil.example").await;
    assert!(bad.is_err(), "disallowed origin must be rejected");

    // 3. Player A connects on `/` and B on `/ws`; messages before `hello` are ignored
    let mut a = connect_ws(port, "/", origin).await.unwrap();
    send_json(&mut a, json!({ "t": "chat", "text": "before hello" })).await;
    send_json(&mut a, json!({ "t": "hello", "name": "Anna" })).await;
    let wel_a = wait_json(&mut a, "welcome").await;
    let id_a = wel_a["you"].as_u64().unwrap() as u32;
    assert_eq!(wel_a["players"], json!([]));
    assert_eq!(wel_a["voice"], json!([]));
    assert!(wel_a["now"].as_u64().unwrap() > 0);
    assert_eq!(wel_a.get("saveAt"), Some(&Value::Null));
    assert_eq!(wel_a["acts"], json!([]));
    assert_eq!(wel_a["world"].get("boat"), Some(&Value::Null));
    assert_eq!(wel_a["world"]["barn"]["open"], false);
    assert_eq!(wel_a["world"]["smashed"], json!([]));

    let mut b = connect_ws(port, "/ws", origin).await.unwrap();
    send_json(&mut b, json!({ "t": "hello", "name": "Bertil" })).await;
    let wel_b = wait_json(&mut b, "welcome").await;
    let id_b = wel_b["you"].as_u64().unwrap() as u32;
    assert_eq!(wel_b["players"], json!([[id_a, "Anna"]]));
    let join_b = wait_json(&mut a, "join").await;
    assert_eq!(join_b["name"], "Bertil");

    let health2 = http_get(port, "/").await;
    assert!(health2.ends_with(r#"{"ok":true,"players":2}"#));

    // 4. State snapshot & rounding parity
    send_json(
        &mut a,
        json!({ "t": "s", "x": 10.123, "y": 2, "z": -5, "h": 1.5, "sp": 3, "ph": 7, "f": 1 }),
    )
    .await;
    let snap = wait_json(&mut b, "s").await;
    assert!(snap["ts"].as_u64().unwrap() >= wel_a["now"].as_u64().unwrap());
    let row = &snap["p"][0];
    assert_eq!(row.as_array().unwrap().len(), 8);
    assert_eq!(row[0], id_a);
    assert_eq!(row[1], 10.12);
    assert_eq!(row[2], 2.0);
    assert_eq!(row[3], -5.0);
    assert_eq!(row[7], 1);

    // 5. Event broadcast
    send_json(&mut a, json!({ "t": "e", "k": "bellow" })).await;
    let ev = wait_json(&mut b, "e").await;
    assert_eq!(ev["n"], id_a);
    assert_eq!(ev["k"], "bellow");

    // 6. Chat broadcast + kindness filter + rate limit + malformed payload guard
    send_json(
        &mut a,
        json!({ "t": "chat", "text": "Hej Bertil, kom till bryggan!" }),
    )
    .await;
    let chat_a = wait_json(&mut a, "chat").await;
    let chat_b = wait_json(&mut b, "chat").await;
    assert_eq!(chat_a["name"], "Anna");
    assert_eq!(chat_b["text"], "Hej Bertil, kom till bryggan!");

    send_json(&mut a, json!({ "t": "chat", "text": "För snabbt!" })).await;
    let rate_err = wait_json(&mut a, "chat_err").await;
    assert_eq!(rate_err["code"], "rate");

    send_json(&mut a, json!({ "t": "chat", "text": { "toString": null } })).await;
    send_json(&mut a, json!({ "t": "voice", "on": "yes" })).await;

    // 7. Binary voice blocked while voice is off
    send_json(
        &mut b,
        json!({ "t": "s", "x": 12, "y": 2, "z": -5, "h": 0, "sp": 0, "ph": 0, "f": 0 }),
    )
    .await;
    tokio::time::sleep(Duration::from_millis(40)).await;
    a.send(TMsg::Binary(make_voice_frame(1, 20).into()))
        .await
        .unwrap();
    assert_no_binary(&mut b, 80).await;

    // 8. Voice opt-in & presence broadcast
    send_json(&mut a, json!({ "t": "voice", "on": true })).await;
    let v_on_b = wait_json(&mut b, "voice").await;
    assert_eq!(v_on_b, json!({ "t": "voice", "n": id_a, "on": true }));

    a.send(TMsg::Binary(make_voice_frame(2, 20).into()))
        .await
        .unwrap();
    assert_no_binary(&mut b, 80).await;

    send_json(&mut b, json!({ "t": "voice", "on": true })).await;
    let v_on_a = wait_json(&mut a, "voice").await;
    assert_eq!(v_on_a, json!({ "t": "voice", "n": id_b, "on": true }));

    // 9. Far away (> 95 m) must NOT relay
    send_json(
        &mut b,
        json!({ "t": "s", "x": 300, "y": 2, "z": -5, "h": 0, "sp": 0, "ph": 0, "f": 0 }),
    )
    .await;
    tokio::time::sleep(Duration::from_millis(40)).await;
    a.send(TMsg::Binary(make_voice_frame(3, 20).into()))
        .await
        .unwrap();
    assert_no_binary(&mut b, 80).await;

    // 10. Away / minigame (F_AWAY = 16) must NOT relay even when close
    send_json(
        &mut b,
        json!({ "t": "s", "x": 12, "y": 2, "z": -5, "h": 0, "sp": 0, "ph": 0, "f": 16 }),
    )
    .await;
    tokio::time::sleep(Duration::from_millis(40)).await;
    a.send(TMsg::Binary(make_voice_frame(4, 20).into()))
        .await
        .unwrap();
    assert_no_binary(&mut b, 80).await;

    // 11. Close & not away -> relays with trusted u32 LE sender ID prepended
    send_json(
        &mut b,
        json!({ "t": "s", "x": 25, "y": 2, "z": -5, "h": 0, "sp": 0, "ph": 0, "f": 0 }),
    )
    .await;
    tokio::time::sleep(Duration::from_millis(40)).await;
    a.send(TMsg::Binary(make_voice_frame(7, 20).into()))
        .await
        .unwrap();
    let got = wait_binary(&mut b).await;
    assert_eq!(got[0], VOICE_MAGIC);
    assert_eq!(u32::from_le_bytes([got[1], got[2], got[3], got[4]]), id_a);
    assert_eq!(got[5], 7);
    assert_eq!(i16::from_le_bytes([got[6], got[7]]), 1234);
    assert_eq!(got[8], 12);
    assert_eq!(u16::from_le_bytes([got[9], got[10]]), 20);
    assert_eq!(got[11], 0xab);

    // 12. Voice burst (> 26 frames) drops excess without kicking sender
    for i in 0..35u8 {
        a.send(TMsg::Binary(make_voice_frame(i, 20).into()))
            .await
            .unwrap();
    }
    send_json(
        &mut a,
        json!({ "t": "s", "x": 12, "y": 2, "z": -4, "h": 1, "sp": 2, "ph": 8, "f": 0 }),
    )
    .await;
    wait_json_matching(&mut b, "updated snapshot x=12", |v| {
        v.get("t").and_then(Value::as_str) == Some("s")
            && v["p"]
                .as_array()
                .is_some_and(|arr| arr.iter().any(|r| r[0] == id_a && r[1] == 12.0))
    })
    .await;

    // 13. Newcomer receives active voice list in welcome, then leaves cleanly
    let mut c = connect_ws(port, "/ws", origin).await.unwrap();
    send_json(&mut c, json!({ "t": "hello", "name": "Cesar" })).await;
    let wel_c = wait_json(&mut c, "welcome").await;
    let id_c = wel_c["you"].as_u64().unwrap() as u32;
    assert_eq!(wel_c["voice"], json!([id_a, id_b]));
    let _ = c.close(None).await;
    let left_c = wait_json_matching(&mut b, "leave C", |v| {
        v.get("t").and_then(Value::as_str) == Some("leave") && v["n"] == id_c
    })
    .await;
    assert_eq!(left_c["n"], id_c);

    // 14. Leave broadcast on A disconnect
    let _ = a.close(None).await;
    let left_a = wait_json_matching(&mut b, "leave A", |v| {
        v.get("t").and_then(Value::as_str) == Some("leave") && v["n"] == id_a
    })
    .await;
    assert_eq!(left_a["n"], id_a);

    let _ = stop.send(());
}

#[tokio::test]
async fn rejects_when_full() {
    let cfg = Config {
        max_players: 1,
        ..Config::default()
    };
    let (port, stop) = start_relay(cfg).await;
    let _a = connect_ws(port, "/ws", "http://localhost:8080")
        .await
        .unwrap();
    let b = connect_ws(port, "/ws", "http://localhost:8080").await;
    assert!(b.is_err(), "second player should be rejected when MAX_PLAYERS=1");
    let _ = stop.send(());
}

#[tokio::test]
async fn drops_invalid_json_oversized_and_flood() {
    let (port, stop) = start_relay(Config::default()).await;
    let origin = "http://localhost:8080";

    // Invalid JSON -> dropped
    let mut c1 = connect_ws(port, "/ws", origin).await.unwrap();
    c1.send(TMsg::Text("not json{".into())).await.unwrap();
    wait_closed(&mut c1).await;

    // Oversized valid JSON payload (> 4096 bytes) -> dropped
    let mut c2 = connect_ws(port, "/ws", origin).await.unwrap();
    let big = json!({"t":"hello", "name":"a".repeat(4096)}).to_string();
    let _ = c2.send(TMsg::Text(big.into())).await;
    wait_closed(&mut c2).await;

    // Gameplay message flood (> 30/s) -> dropped
    let mut c3 = connect_ws(port, "/ws", origin).await.unwrap();
    send_json(&mut c3, json!({ "t": "hello", "name": "Flood" })).await;
    let _ = wait_json(&mut c3, "welcome").await;
    for _ in 0..45 {
        if c3
            .send(TMsg::Text(
                json!({ "t": "s", "x": 1, "y": 1, "z": 1 }).to_string().into(),
            ))
            .await
            .is_err()
        {
            break;
        }
    }
    wait_closed(&mut c3).await;

    let _ = stop.send(());
}

#[tokio::test]
async fn drops_stale_player_and_broadcasts_leave() {
    let cfg = Config {
        stale_timeout: Duration::from_millis(250),
        ..Config::default()
    };
    let (port, stop) = start_relay(cfg).await;
    let origin = "http://localhost:8080";

    let mut a = connect_ws(port, "/ws", origin).await.unwrap();
    send_json(&mut a, json!({ "t": "hello", "name": "Stale" })).await;
    let id_a = wait_json(&mut a, "welcome").await["you"].as_u64().unwrap() as u32;

    let mut b = connect_ws(port, "/ws", origin).await.unwrap();
    send_json(&mut b, json!({ "t": "hello", "name": "Active" })).await;
    let _ = wait_json(&mut b, "welcome").await;

    send_json(&mut a, json!({"t":"w", "k":"boat_claim"})).await;
    assert_eq!(wait_json(&mut b, "w").await["driver"], id_a);
    // Keep B alive while A stays silent past stale_timeout.
    for _ in 0..5 {
        tokio::time::sleep(Duration::from_millis(80)).await;
        send_json(&mut b, json!({ "t": "s", "x": 0, "y": 0, "z": 0 })).await;
    }

    let left = wait_json_matching(&mut b, "stale leave", |v| {
        v.get("t").and_then(Value::as_str) == Some("leave") && v["n"] == id_a
    })
    .await;
    assert_eq!(left["n"], id_a);
    let release = wait_json(&mut b, "w").await;
    assert_eq!(release["k"], "boat");
    assert_eq!(release.get("driver"), Some(&Value::Null));
    wait_closed(&mut a).await;

    let _ = stop.send(());
}

#[tokio::test]
async fn voice_fanout_caps_to_nearest_16() {
    let (port, stop) = start_relay(Config::default()).await;
    let origin = "http://localhost:8080";

    let mut speaker = connect_ws(port, "/ws", origin).await.unwrap();
    send_json(&mut speaker, json!({ "t": "hello", "name": "Speaker" })).await;
    let _ = wait_json(&mut speaker, "welcome").await;
    send_json(&mut speaker, json!({ "t": "voice", "on": true })).await;
    send_json(
        &mut speaker,
        json!({ "t": "s", "x": 0, "y": 0, "z": 0, "f": 0 }),
    )
    .await;

    // Connect 18 listeners at distances 5, 10, ..., 90 m (all within 95 m).
    let mut listeners = Vec::new();
    for i in 1..=18usize {
        let mut c = connect_ws(port, "/ws", origin).await.unwrap();
        send_json(&mut c, json!({ "t": "hello", "name": format!("L{i}") })).await;
        let _ = wait_json(&mut c, "welcome").await;
        send_json(&mut c, json!({ "t": "voice", "on": true })).await;
        send_json(
            &mut c,
            json!({ "t": "s", "x": (i * 5) as f64, "y": 0, "z": 0, "f": 0 }),
        )
        .await;
        listeners.push(c);
    }
    tokio::time::sleep(Duration::from_millis(80)).await;

    speaker
        .send(TMsg::Binary(make_voice_frame(9, 20).into()))
        .await
        .unwrap();

    // Nearest 16 (indices 0..16) receive the frame; farthest 2 (indices 16, 17) do not.
    for c in listeners.iter_mut().take(16) {
        let got = wait_binary(c).await;
        assert_eq!(got[5], 9);
    }
    for c in listeners.iter_mut().skip(16) {
        assert_no_binary(c, 80).await;
    }

    let _ = stop.send(());
}

#[tokio::test]
async fn saves_state_by_name_and_shows_recent_chat() {
    let (port, _stop) = start_relay(Config::default()).await;
    let origin = "https://ghosthugger.github.io";

    // First visit: save some state and chat.
    let mut a = connect_ws(port, "/ws", origin).await.unwrap();
    send_json(&mut a, json!({"t": "hello", "name": "Åsa"})).await;
    let w = wait_json(&mut a, "welcome").await;
    assert!(w["save"].is_null());
    send_json(&mut a, json!({"t": "save", "st": {"v": 1, "x": 12.5, "z": -3.0, "got": 4}})).await;
    send_json(&mut a, json!({"t": "chat", "text": "hej från förra gången"})).await;
    wait_json(&mut a, "chat").await;
    a.close(None).await.unwrap();

    // Coming back under the same name (any letter case) continues the elk and shows the chat.
    let mut b = connect_ws(port, "/ws", origin).await.unwrap();
    send_json(&mut b, json!({"t": "hello", "name": "åsa"})).await;
    let w = wait_json(&mut b, "welcome").await;
    assert_eq!(w["save"], json!({"v": 1, "x": 12.5, "z": -3.0, "got": 4}));
    let hist = w["history"].as_array().unwrap();
    assert_eq!(hist.len(), 1);
    assert_eq!(hist[0][1], "Åsa");
    assert_eq!(hist[0][2], "hej från förra gången");

    // A finished run clears the save.
    send_json(&mut b, json!({"t": "save", "st": null})).await;
    assert_eq!(wait_json(&mut b, "saved").await["cleared"], true);
    b.close(None).await.unwrap();

    // Another name doesn't see Åsa's elk, and the shared default name is never saved.
    let mut c = connect_ws(port, "/ws", origin).await.unwrap();
    send_json(&mut c, json!({"t": "hello", "name": "Åsa"})).await;
    assert!(wait_json(&mut c, "welcome").await["save"].is_null());
    c.close(None).await.unwrap();

    let mut d = connect_ws(port, "/ws", origin).await.unwrap();
    send_json(&mut d, json!({"t": "hello", "name": "Anonym älg"})).await;
    wait_json(&mut d, "welcome").await;
    send_json(&mut d, json!({"t": "save", "st": {"x": 1}})).await;
    d.close(None).await.unwrap();
    let mut e = connect_ws(port, "/ws", origin).await.unwrap();
    send_json(&mut e, json!({"t": "hello", "name": "Anonym älg"})).await;
    assert!(wait_json(&mut e, "welcome").await["save"].is_null());
}

async fn join(port: u16, name: &str) -> (WsClient, Value) {
    let mut ws = connect_ws(port, "/ws", "http://localhost:8080")
        .await
        .unwrap();
    send_json(&mut ws, json!({"t":"hello", "name":name})).await;
    let welcome = wait_json(&mut ws, "welcome").await;
    (ws, welcome)
}

#[tokio::test]
async fn clock_echo_preserves_numbers_and_world_requires_hello() {
    let (port, _stop) = start_relay(Config::default()).await;
    let mut a = connect_ws(port, "/ws", "http://localhost:8080")
        .await
        .unwrap();
    send_json(&mut a, json!({"t":"w","k":"barn_open"})).await;
    send_json(&mut a, json!({"t":"hello","name":"Bo"})).await;
    let welcome = wait_json(&mut a, "welcome").await;
    assert_eq!(welcome["world"]["barn"]["open"], false);
    send_json(&mut a, json!({"t":"sync","c":"not a number"})).await;
    for c in [json!(1234.125), json!(u64::MAX)] {
        send_json(&mut a, json!({"t":"sync","c":c})).await;
        let reply = wait_json(&mut a, "sync").await;
        assert_eq!(reply["c"], c);
        assert!(reply["s"].as_u64().unwrap() >= welcome["now"].as_u64().unwrap());
    }
}

#[tokio::test]
async fn boat_exclusive_driver_motion_leave_and_disconnect() {
    let (port, _stop) = start_relay(Config::default()).await;
    let (mut a, wa) = join(port, "Anna").await;
    let (mut b, wb) = join(port, "Bo").await;
    send_json(
        &mut a,
        json!({"t":"w","k":"boat_claim","x":2.123,"z":3,"h":0.2}),
    )
    .await;
    let claimed = wait_json(&mut a, "w").await;
    assert_eq!(claimed, wait_json(&mut b, "w").await);
    assert_eq!(claimed["k"], "boat");
    assert_eq!(claimed["driver"], wa["you"]);
    assert_eq!(claimed["x"], 2.12);
    assert_eq!(claimed["tied"], false);
    assert!(claimed["updatedMs"].is_u64());

    let motion = json!({"t":"w","k":"boat","x":10.133,"z":-1.125,"h":1,"v":4,
        "oarPh":7.123,"motor":true,"tied":false,"driver":999});
    send_json(&mut b, motion.clone()).await;
    send_json(&mut b, json!({"t":"w","k":"boat_leave"})).await;
    send_json(&mut b, json!({"t":"w","k":"boat_claim"})).await;
    assert_eq!(
        wait_json(&mut b, "w").await,
        json!({"t":"w","k":"boat_denied","driver":wa["you"]})
    );

    for (field, bad) in [
        ("x", json!(50001)),
        ("motor", json!(1)),
        ("oarPh", json!(-1000001)),
    ] {
        let mut invalid = motion.clone();
        invalid[field] = bad;
        send_json(&mut a, invalid).await;
    }
    send_json(&mut a, motion.clone()).await;
    let moving = wait_json(&mut b, "w").await;
    assert_eq!(moving["driver"], wa["you"]);
    assert_eq!(moving["motor"], true);
    assert_eq!(moving["x"], 10.13);
    assert_eq!(moving["z"], -1.12);
    assert_eq!(moving["oarPh"], 7.12);
    let (_c, wc) = join(port, "Cia").await;
    assert_eq!(wc["world"]["boat"]["driver"], wa["you"]);
    assert_eq!(wc["world"]["boat"]["x"], 10.13);

    send_json(
        &mut a,
        json!({"t":"w","k":"boat_leave","x":9.555,"tied":true}),
    )
    .await;
    let left = wait_json(&mut a, "w").await;
    assert_eq!(left, wait_json(&mut b, "w").await);
    assert_eq!(left["x"], 9.56);
    assert_eq!(left["z"], -1.12);
    assert_eq!(left["motor"], false);
    assert_eq!(left["tied"], true);
    assert_eq!(left["v"], 0.0);
    assert_eq!(left.get("driver"), Some(&Value::Null));

    send_json(&mut b, json!({"t":"w","k":"boat_claim","x":999})).await;
    assert_eq!(wait_json(&mut b, "w").await["driver"], wb["you"]);
    assert_eq!(wait_json(&mut a, "w").await["x"], 9.56);
    send_json(&mut b, motion).await;
    assert_eq!(wait_json(&mut a, "w").await["motor"], true);
    b.close(None).await.unwrap();
    let released = wait_json(&mut a, "w").await;
    assert_eq!(released["k"], "boat");
    assert_eq!(released.get("driver"), Some(&Value::Null));
    assert_eq!(released["motor"], false);
    assert_eq!(released["v"], 0.0);
}

#[tokio::test]
async fn barn_tractor_driver_late_join_and_release() {
    let (port, _stop) = start_relay(Config::default()).await;
    let (mut a, wa) = join(port, "Anna").await;
    let (mut b, wb) = join(port, "Bo").await;
    for _ in 0..2 {
        send_json(&mut a, json!({"t":"w","k":"barn_open"})).await;
    }
    let open = wait_json(&mut a, "w").await;
    assert_eq!(open, wait_json(&mut b, "w").await);
    assert_eq!(open["k"], "barn");
    assert_eq!(open["open"], true);
    assert_eq!(open.get("x"), Some(&Value::Null));

    send_json(
        &mut a,
        json!({"t":"w","k":"tractor_claim","x":4,"z":2,"h":1}),
    )
    .await;
    let claimed = wait_json(&mut a, "w").await;
    assert_eq!(claimed, wait_json(&mut b, "w").await);
    assert_eq!(claimed["driver"], wa["you"]);
    assert_eq!(claimed["x"], 4.0);
    let motion = json!({"t":"w","k":"tractor","x":9.333,"z":8,"h":1,"wheel":0.123,"v":2});
    send_json(&mut b, motion.clone()).await;
    send_json(&mut b, json!({"t":"w","k":"tractor_leave"})).await;
    send_json(&mut b, json!({"t":"w","k":"tractor_claim"})).await;
    assert_eq!(
        wait_json(&mut b, "w").await,
        json!({"t":"w","k":"tractor_denied","driver":wa["you"]})
    );
    for field in ["wheel", "v", "h", "z"] {
        let mut invalid = motion.clone();
        invalid[field] = json!(-50001);
        send_json(&mut a, invalid).await;
    }
    send_json(&mut a, motion.clone()).await;
    let moving = wait_json(&mut b, "w").await;
    assert_eq!(moving["k"], "barn");
    assert_eq!(moving["wheel"], 0.12);
    assert_eq!(moving["x"], 9.33);
    assert_eq!(moving["driver"], wa["you"]);
    let (_c, wc) = join(port, "Cia").await;
    let barn = &wc["world"]["barn"];
    assert_eq!(barn["open"], true);
    assert_eq!(barn["driver"], wa["you"]);
    assert_eq!(barn["wheel"], 0.12);
    assert_eq!(barn["updatedMs"], moving["updatedMs"]);

    send_json(&mut a, json!({"t":"w","k":"tractor_leave","z":-1})).await;
    let left = wait_json(&mut a, "w").await;
    assert_eq!(left, wait_json(&mut b, "w").await);
    assert_eq!(left["z"], -1.0);
    assert_eq!(left["wheel"], 0.0);
    assert_eq!(left["v"], 0.0);
    assert_eq!(left.get("driver"), Some(&Value::Null));
    send_json(&mut b, json!({"t":"w","k":"tractor_claim","x":99})).await;
    assert_eq!(wait_json(&mut b, "w").await["driver"], wb["you"]);
    assert_eq!(wait_json(&mut a, "w").await["x"], 9.33);
    send_json(&mut b, motion).await;
    assert_eq!(wait_json(&mut a, "w").await["v"], 2.0);
    b.close(None).await.unwrap();
    let released = wait_json(&mut a, "w").await;
    assert_eq!(released["k"], "barn");
    assert_eq!(released.get("driver"), Some(&Value::Null));
    assert_eq!(released["wheel"], 0.0);
    assert_eq!(released["v"], 0.0);
    assert_eq!(released["open"], true);
}

#[tokio::test]
async fn smash_validates_rate_limits_and_deduplicates_for_late_joiners() {
    let (port, _stop) = start_relay(Config::default()).await;
    let (mut a, wa) = join(port, "Anna").await;
    let (mut b, _) = join(port, "Bo").await;
    for id in [json!(-1), json!(1.5), json!(10001), json!("prop")] {
        send_json(&mut a, json!({"t":"w","k":"smash","id":id})).await;
    }
    send_json(&mut a, json!({"t":"w","k":"smash","id":1,"z":50001})).await;
    send_json(
        &mut a,
        json!({"t":"w","k":"smash","id":10000,"x":1.234,"z":0,"n":999}),
    )
    .await;
    send_json(&mut a, json!({"t":"w","k":"smash","id":3})).await;
    send_json(&mut a, json!({"t":"w","k":"barn_open"})).await;
    assert_eq!(
        wait_json(&mut b, "w").await,
        json!({"t":"w","k":"smash","id":10000,"n":wa["you"],"x":1.23,"z":0.0})
    );
    assert_eq!(wait_json(&mut b, "w").await["k"], "barn");
    send_json(&mut b, json!({"t":"w","k":"smash","id":10000})).await;
    assert_eq!(wait_json(&mut a, "w").await["k"], "barn");
    assert_eq!(wait_json(&mut a, "w").await["id"], 10000);
    let (_c, wc) = join(port, "Cia").await;
    assert_eq!(wc["world"]["smashed"], json!([10000]));
}

#[tokio::test]
async fn activities_are_allowlisted_sorted_and_cleared() {
    let (port, _stop) = start_relay(Config::default()).await;
    let (mut a, wa) = join(port, "Anna").await;
    let (mut b, wb) = join(port, "Bo").await;
    for act in ["unfiltered", "race", "race", "casino", "skipbo"] {
        send_json(&mut a, json!({"t":"act","act":act,"n":999})).await;
    }
    for act in ["race", "casino", "skipbo"] {
        assert_eq!(
            wait_json(&mut b, "act").await,
            json!({"t":"act","act":act,"n":wa["you"]})
        );
    }
    send_json(&mut b, json!({"t":"act","act":"ferry"})).await;
    assert_eq!(wait_json(&mut a, "act").await["act"], "ferry");
    let (_c, wc) = join(port, "Cia").await;
    assert_eq!(
        wc["acts"],
        json!([[wa["you"], "skipbo"], [wb["you"], "ferry"]])
    );
    send_json(&mut a, json!({"t":"act","act":""})).await;
    assert_eq!(wait_json(&mut b, "act").await["act"], "");
    let (_d, wd) = join(port, "Dan").await;
    assert_eq!(wd["acts"], json!([[wb["you"], "ferry"]]));
}

#[tokio::test]
async fn events_reject_free_text_and_only_forward_permitted_fields() {
    let (port, _stop) = start_relay(Config::default()).await;
    let (mut b, _) = join(port, "Bo").await;
    for (v, clamped) in [(json!(u64::MAX), json!(1000000)), (json!(-2), json!(0))] {
        let (mut a, wa) = join(port, "Anna").await;
        send_json(&mut a, json!({"t":"e","k":"custom"})).await;
        send_json(&mut a, json!({"t":"e","k":"milestone","m":"unknown"})).await;
        for bad in [json!("text"), json!(1.25), json!(true)] {
            send_json(
                &mut a,
                json!({"t":"e","k":"milestone","m":"race_win","v":bad}),
            )
            .await;
        }
        send_json(
            &mut a,
            json!({"t":"e","k":"milestone","m":"apple_25","v":v,"text":"extra"}),
        )
        .await;
        assert_eq!(
            wait_json(&mut b, "e").await,
            json!({"t":"e","k":"milestone","m":"apple_25","v":clamped,"n":wa["you"]})
        );
    }
    for m in ["svamp_win", "casino_win"] {
        let (mut a, wa) = join(port, "Anna").await;
        send_json(&mut a, json!({"t":"e","k":"milestone","m":m})).await;
        assert_eq!(
            wait_json(&mut b, "e").await,
            json!({"t":"e","k":"milestone","m":m,"n":wa["you"]})
        );
    }
    for k in ["jump", "splash", "ram"] {
        let (mut c, wc) = join(port, "Cia").await;
        send_json(&mut c, json!({"t":"e","k":k,"m":"custom","v":"text"})).await;
        assert_eq!(
            wait_json(&mut b, "e").await,
            json!({"t":"e","k":k,"n":wc["you"]})
        );
    }
}

#[tokio::test]
async fn unavailable_store_never_acknowledges_save_or_clear_as_success() {
    let config = Config::default();
    let store = config.store.clone();
    let (port, _stop) = start_relay(config).await;
    let (mut player, _) = join(port, "Bo").await;
    store.flush().await;
    for state in [json!({"x": 1}), Value::Null] {
        send_json(&mut player, json!({"t":"save", "st":state})).await;
        assert_eq!(wait_json(&mut player, "saved").await, json!({"t":"saved","ok":false}));
    }
}

#[tokio::test]
async fn save_size_timestamp_rate_rejection_and_immediate_clear_ack() {
    let (port, _stop) = start_relay(Config::default()).await;
    let (mut a, _) = join(port, "Åsa").await;
    let refused = json!({"t":"saved","ok":false});
    for invalid in [json!({"pad":"x".repeat(2039)}), json!(42)] {
        send_json(&mut a, json!({"t":"save","st":invalid})).await;
        assert_eq!(wait_json(&mut a, "saved").await, refused);
    }
    let state = json!({"pad":"x".repeat(2038)});
    assert_eq!(state.to_string().len(), 2048);
    send_json(&mut a, json!({"t":"save","st":state})).await;
    let ack = wait_json(&mut a, "saved").await;
    assert_eq!(ack["ok"], true);
    assert_eq!(ack["cleared"], false);
    assert!(ack["at"].as_u64().unwrap() > 0);
    send_json(&mut a, json!({"t":"save","st":{"x":2}})).await;
    assert_eq!(wait_json(&mut a, "saved").await, refused);
    let (_b, welcome) = join(port, "åsa").await;
    assert_eq!(welcome["save"], state);
    assert_eq!(welcome["saveAt"], ack["at"]);
    tokio::time::sleep(Duration::from_millis(510)).await;
    send_json(&mut a, json!({"t":"save","st":{"x":3}})).await;
    assert_eq!(wait_json(&mut a, "saved").await["ok"], true);
    send_json(&mut a, json!({"t":"save","st":null})).await;
    assert_eq!(
        wait_json(&mut a, "saved").await,
        json!({"t":"saved","ok":true,"at":0,"cleared":true})
    );
    let (_c, welcome) = join(port, "ÅSA").await;
    assert_eq!(welcome.get("save"), Some(&Value::Null));
    assert_eq!(welcome.get("saveAt"), Some(&Value::Null));
    let (mut d, _) = join(port, "Älg").await;
    send_json(&mut d, json!({"t":"save","st":state})).await;
    assert_eq!(wait_json(&mut d, "saved").await, refused);
}
