use std::sync::Arc;
use std::time::Duration;

use dumb_db_lib::app::App;
use dumb_db_lib::domain::conn::{Conn, Spot};
use dumb_db_lib::domain::engine::Engine;
use dumb_db_lib::domain::perm::{Agent, Allow, Policy, Rules};
use dumb_db_lib::driver::{self, Mode};
use dumb_db_lib::mcp;
use rmcp::ServiceExt;
use rmcp::model::CallToolRequestParams;
use rmcp::service::{RoleClient, RunningService};
use rmcp::transport::StreamableHttpClientTransport;
use rmcp::transport::streamable_http_client::StreamableHttpClientTransportConfig;
use serde_json::{Value, json};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

struct Desk {
    app: Arc<App>,
    url: String,
    token: String,
    path: String,
    dir: tempfile::TempDir,
}

async fn desk(approve: bool) -> Desk {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("acme.sqlite").to_string_lossy().to_string();
    std::fs::File::create(&path).unwrap();
    let mut c = Conn {
        id: String::new(),
        name: "acme · prod".into(),
        engine: Engine::Sqlite,
        host: String::new(),
        port: 0,
        user: String::new(),
        db: None,
        path: Some(path.clone()),
        tls: false,
        color: None,
        policy: Policy::default(),
        mask: vec![Spot { db: "main".into(), table: "clientes".into(), col: "cpfcnpj".into() }],
    };
    let d = driver::open(&c, None).await.unwrap();
    d.run(
        None,
        "CREATE TABLE clientes (id INTEGER PRIMARY KEY, nome TEXT, cpfcnpj TEXT); \
         INSERT INTO clientes VALUES (1, 'Maria', '11111111111'), (2, 'João', '22222222222')",
        Mode::WRITE,
    )
    .await
    .unwrap();
    d.close().await;
    c.policy = Policy {
        base: Rules { me: Allow::all(), agent: Agent { expose: true, approve, allow: Allow { update: true, insert: true, delete: false, alter: false } } },
        dbs: Default::default(),
    };
    let app = Arc::new(App::open(dir.path()).await.unwrap());
    app.store.set("mcp.port", "0").await.unwrap();
    app.save(c, None).await.unwrap();
    let port = mcp::start(app.clone()).await.unwrap();
    let token = mcp::token(&app).await.unwrap();
    Desk { app, url: format!("http://127.0.0.1:{port}/mcp"), token, path, dir }
}

async fn client(url: &str, token: &str) -> Result<RunningService<RoleClient, ()>, String> {
    let t = StreamableHttpClientTransport::from_config(StreamableHttpClientTransportConfig::with_uri(url.to_string()).auth_header(token.to_string()));
    ().serve(t).await.map_err(|e| e.to_string())
}

async fn call(c: &RunningService<RoleClient, ()>, tool: &str, args: Value) -> (bool, String) {
    let p = CallToolRequestParams::new(tool.to_string()).with_arguments(args.as_object().unwrap().clone());
    let r = serde_json::to_value(c.call_tool(p).await.unwrap()).unwrap();
    (r["isError"].as_bool().unwrap_or(false), r["content"][0]["text"].as_str().unwrap_or_default().to_string())
}

async fn knock(addr: &str, head: &[(&str, &str)]) -> u16 {
    let body = r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"t","version":"0"}}}"#;
    let mut req = format!("POST /mcp HTTP/1.1\r\nconnection: close\r\ncontent-type: application/json\r\naccept: application/json, text/event-stream\r\ncontent-length: {}\r\n", body.len());
    for (k, v) in head {
        req += &format!("{k}: {v}\r\n");
    }
    let mut s = tokio::net::TcpStream::connect(addr).await.unwrap();
    s.write_all(format!("{req}\r\n{body}").as_bytes()).await.unwrap();
    let mut line = [0u8; 12];
    s.read_exact(&mut line).await.unwrap();
    std::str::from_utf8(&line[9..]).unwrap().parse().unwrap()
}

#[tokio::test(flavor = "multi_thread")]
async fn wrong_token_is_turned_away() {
    let d = desk(true).await;
    assert!(client(&d.url, "outro").await.is_err());
    assert!(client(&d.url, &d.token).await.is_ok());
}

#[tokio::test(flavor = "multi_thread")]
async fn browser_tailnet_and_proxy_never_reach_the_tools() {
    let d = desk(true).await;
    let addr = d.url.trim_start_matches("http://").trim_end_matches("/mcp");
    let auth = format!("Bearer {}", d.token);
    assert_eq!(knock(addr, &[("host", addr), ("authorization", &auth)]).await, 200);
    assert_eq!(knock(addr, &[("host", addr), ("authorization", &auth), ("origin", "http://localhost:1420")]).await, 403);
    assert_eq!(knock(addr, &[("host", "pc.tail0000.ts.net"), ("authorization", &auth)]).await, 403);
    assert_eq!(knock(addr, &[("host", addr), ("authorization", &auth), ("x-forwarded-for", "100.64.0.7")]).await, 403);
    assert_eq!(knock(addr, &[("host", addr), ("authorization", "Bearer outro")]).await, 401);
}

async fn queued(d: &Desk) -> dumb_db_lib::domain::agent::Ask {
    loop {
        if let Some(a) = d.app.asks().await.pop() {
            break a;
        }
        tokio::time::sleep(Duration::from_millis(30)).await;
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn agent_reads_with_sensitive_column_masked() {
    let d = desk(false).await;
    let c = client(&d.url, &d.token).await.unwrap();
    let tools: Vec<String> = c.list_all_tools().await.unwrap().into_iter().map(|t| t.name.to_string()).collect();
    assert!(tools.contains(&"consultar".to_string()) && tools.contains(&"executar".to_string()));

    let (_, conns) = call(&c, "listar_conexoes", json!({})).await;
    assert!(conns.contains("acme · prod"));

    let (bad, out) = call(&c, "consultar", json!({ "conexao": "acme · prod", "sql": "SELECT nome, cpfcnpj AS doc FROM clientes ORDER BY id" })).await;
    assert!(!bad, "{out}");
    let v: Value = serde_json::from_str(&out).unwrap();
    assert_eq!(v["state"], "done");
    assert_eq!(v["results"][0]["rows"][0], json!(["Maria", "••••"]));
    assert_eq!(v["results"][0]["masked"], json!(["doc"]));
    assert!(!out.contains("11111111111"));
}

#[tokio::test(flavor = "multi_thread")]
async fn agent_cannot_guess_sensitive_values_or_write_through_consultar() {
    let d = desk(true).await;
    let c = client(&d.url, &d.token).await.unwrap();
    let (bad, out) = call(&c, "consultar", json!({ "conexao": "acme · prod", "sql": "SELECT nome FROM clientes WHERE cpfcnpj LIKE '1111%'" })).await;
    assert!(bad && out.contains("sensível"), "{out}");
    let (bad, out) = call(&c, "consultar", json!({ "conexao": "acme · prod", "sql": "UPDATE clientes SET nome = 'x'" })).await;
    assert!(bad && out.contains("executar"), "{out}");
}

#[tokio::test(flavor = "multi_thread")]
async fn select_without_limit_is_capped() {
    let d = desk(false).await;
    let c = client(&d.url, &d.token).await.unwrap();
    let (_, out) = call(&c, "consultar", json!({ "conexao": "acme · prod", "sql": "SELECT nome FROM clientes", "limite": 1 })).await;
    let v: Value = serde_json::from_str(&out).unwrap();
    assert_eq!(v["results"][0]["rows"].as_array().unwrap().len(), 1);
    assert_eq!(v["results"][0]["cut"], json!(true));
}

#[tokio::test(flavor = "multi_thread")]
async fn select_waits_for_approval_and_user_adds_a_limit() {
    let d = desk(true).await;
    let c = Arc::new(client(&d.url, &d.token).await.unwrap());
    let cc = c.clone();
    let task = tokio::spawn(async move {
        call(&cc, "consultar", json!({ "conexao": "acme · prod", "sql": "SELECT nome, cpfcnpj FROM clientes ORDER BY id", "motivo": "ver clientes" })).await
    });
    let ask = queued(&d).await;
    assert_eq!(ask.tool(), "consultar");
    assert_eq!(ask.why.as_deref(), Some("ver clientes"));
    let sql = "SELECT nome, cpfcnpj FROM clientes ORDER BY id LIMIT 1";
    d.app.decide(&ask.id, true, Some(sql.into())).await.unwrap();
    let (bad, out) = task.await.unwrap();
    assert!(!bad, "{out}");
    let v: Value = serde_json::from_str(&out).unwrap();
    assert_eq!(v["state"], "done");
    assert_eq!(v["edited"], sql);
    assert_eq!(v["results"][0]["rows"], json!([["Maria", "••••"]]));
    assert!(d.app.notes().await.unwrap().iter().any(|n| n.tag.as_deref().is_some_and(|t| t.starts_with("editado e aprovado")) && n.text == sql));
}

#[tokio::test(flavor = "multi_thread")]
async fn edit_that_breaks_the_agent_rules_keeps_the_ask_waiting() {
    let d = desk(true).await;
    let c = Arc::new(client(&d.url, &d.token).await.unwrap());
    let cc = c.clone();
    let task = tokio::spawn(async move { call(&cc, "consultar", json!({ "conexao": "acme · prod", "sql": "SELECT nome FROM clientes" })).await });
    let ask = queued(&d).await;
    for sql in ["DELETE FROM clientes", "SELECT nome FROM clientes WHERE cpfcnpj LIKE '1111%'", "  "] {
        assert!(d.app.decide(&ask.id, true, Some(sql.into())).await.is_err(), "{sql}");
    }
    assert_eq!(d.app.asks().await.len(), 1);
    d.app.decide(&ask.id, false, None).await.unwrap();
    let (_, out) = task.await.unwrap();
    assert_eq!(serde_json::from_str::<Value>(&out).unwrap(), json!({ "state": "refused" }));
}

#[tokio::test(flavor = "multi_thread")]
async fn delete_switched_off_is_refused() {
    let d = desk(true).await;
    let c = client(&d.url, &d.token).await.unwrap();
    let (bad, out) = call(&c, "executar", json!({ "conexao": "acme · prod", "sql": "DELETE FROM clientes", "motivo": "limpar" })).await;
    assert!(bad && out.contains("delete desligado para o agente"), "{out}");
    assert!(d.app.asks().await.is_empty());
}

#[tokio::test(flavor = "multi_thread")]
async fn write_waits_for_approval_then_runs() {
    let d = desk(true).await;
    let c = Arc::new(client(&d.url, &d.token).await.unwrap());
    let cc = c.clone();
    let task = tokio::spawn(async move {
        call(&cc, "executar", json!({ "conexao": "acme · prod", "sql": "UPDATE clientes SET nome = 'Maria S.' WHERE id = 1", "motivo": "corrigir nome" })).await
    });
    let ask = queued(&d).await;
    assert_eq!(ask.why.as_deref(), Some("corrigir nome"));
    d.app.decide(&ask.id, true, None).await.unwrap();
    let (bad, out) = task.await.unwrap();
    assert!(!bad, "{out}");
    assert_eq!(serde_json::from_str::<Value>(&out).unwrap(), json!({ "state": "done", "affected": [1] }));

    let conn = Conn { path: Some(d.path.clone()), ..d.app.conns().await.unwrap().remove(0) };
    let g = driver::open(&conn, None).await.unwrap().run(None, "SELECT nome FROM clientes WHERE id = 1", Mode::READ).await.unwrap();
    assert_eq!(g[0].rows[0][0], dumb_db_lib::domain::cell::Cell::text("Maria S."));
}

#[tokio::test(flavor = "multi_thread")]
async fn refused_write_changes_nothing() {
    let d = desk(true).await;
    let c = Arc::new(client(&d.url, &d.token).await.unwrap());
    let cc = c.clone();
    let task = tokio::spawn(async move { call(&cc, "executar", json!({ "conexao": "acme · prod", "sql": "UPDATE clientes SET nome = 'x'", "motivo": "teste" })).await });
    let ask = queued(&d).await;
    d.app.decide(&ask.id, false, None).await.unwrap();
    let (_, out) = task.await.unwrap();
    assert_eq!(serde_json::from_str::<Value>(&out).unwrap(), json!({ "state": "refused" }));
    let notes = d.app.notes().await.unwrap();
    assert!(notes.iter().any(|n| n.tag.as_deref() == Some("recusado por você")));
}

#[tokio::test(flavor = "multi_thread")]
async fn without_approval_the_write_runs_at_once() {
    let d = desk(false).await;
    let c = client(&d.url, &d.token).await.unwrap();
    let (bad, out) = call(&c, "executar", json!({ "conexao": "acme · prod", "sql": "INSERT INTO clientes (nome) VALUES ('Novo')", "motivo": "teste" })).await;
    assert!(!bad, "{out}");
    assert!(out.contains("\"done\""));
}

#[tokio::test(flavor = "multi_thread")]
async fn auto_mode_switched_in_the_window_runs_at_once_what_would_wait() {
    let d = desk(true).await;
    let window = App::open(d.dir.path()).await.unwrap();
    window.auto_switch(true).await.unwrap();
    let c = client(&d.url, &d.token).await.unwrap();

    let (bad, out) = call(&c, "consultar", json!({ "conexao": "acme · prod", "sql": "SELECT nome FROM clientes ORDER BY id" })).await;
    assert!(!bad, "{out}");
    let v: Value = serde_json::from_str(&out).unwrap();
    assert_eq!(v["state"], "done");
    assert_eq!(v["results"][0]["rows"][0], json!(["Maria"]));

    let (bad, out) = call(&c, "executar", json!({ "conexao": "acme · prod", "sql": "UPDATE clientes SET nome = 'Maria S.' WHERE id = 1", "motivo": "corrigir nome" })).await;
    assert!(!bad, "{out}");
    assert_eq!(serde_json::from_str::<Value>(&out).unwrap(), json!({ "state": "done", "affected": [1] }));
    assert!(d.app.asks().await.is_empty());
    assert!(d.app.notes().await.unwrap().iter().any(|n| n.tag.as_deref().is_some_and(|t| t.starts_with("modo auto"))));

    window.auto_switch(false).await.unwrap();
    let cc = Arc::new(c);
    let c2 = cc.clone();
    let task = tokio::spawn(async move { call(&c2, "consultar", json!({ "conexao": "acme · prod", "sql": "SELECT nome FROM clientes" })).await });
    let ask = queued(&d).await;
    d.app.decide(&ask.id, false, None).await.unwrap();
    let (_, out) = task.await.unwrap();
    assert_eq!(serde_json::from_str::<Value>(&out).unwrap(), json!({ "state": "refused" }));
}

#[tokio::test(flavor = "multi_thread")]
async fn auto_mode_keeps_switched_off_writes_refused() {
    let d = desk(true).await;
    d.app.auto_switch(true).await.unwrap();
    let c = client(&d.url, &d.token).await.unwrap();
    let (bad, out) = call(&c, "executar", json!({ "conexao": "acme · prod", "sql": "DELETE FROM clientes", "motivo": "limpar" })).await;
    assert!(bad && out.contains("delete desligado para o agente"), "{out}");
    let (bad, out) = call(&c, "consultar", json!({ "conexao": "acme · prod", "sql": "UPDATE clientes SET nome = 'x'" })).await;
    assert!(bad && out.contains("executar"), "{out}");
    let (bad, out) = call(&c, "consultar", json!({ "conexao": "acme · prod", "sql": "SELECT nome FROM clientes WHERE cpfcnpj LIKE '1111%'" })).await;
    assert!(bad && out.contains("sensível"), "{out}");
    assert!(d.app.asks().await.is_empty());
}

#[tokio::test(flavor = "multi_thread")]
async fn auto_mode_does_not_open_a_hidden_connection() {
    let d = desk(true).await;
    let mut local = d.app.conns().await.unwrap().remove(0);
    local.id = String::new();
    local.name = "acme · local".into();
    local.policy = Policy::default();
    d.app.save(local, None).await.unwrap();
    d.app.auto_switch(true).await.unwrap();
    let c = client(&d.url, &d.token).await.unwrap();
    let (bad, out) = call(&c, "consultar", json!({ "conexao": "acme · local", "sql": "SELECT nome FROM clientes" })).await;
    assert!(bad && out.contains("não está exposta"), "{out}");
    let (_, conns) = call(&c, "listar_conexoes", json!({})).await;
    assert!(!conns.contains("acme · local"));
}

async fn own(d: &Desk, db: &str, f: impl FnOnce(&mut Rules)) {
    let mut c = d.app.conns().await.unwrap().remove(0);
    let mut r = c.policy.base;
    f(&mut r);
    c.policy.dbs.insert(db.into(), r);
    d.app.save(c, None).await.unwrap();
}

#[tokio::test(flavor = "multi_thread")]
async fn hidden_database_stays_hidden_when_the_agent_omits_banco_and_qualifies() {
    let d = desk(false).await;
    own(&d, "cofre", |r| r.agent.expose = false).await;
    let c = client(&d.url, &d.token).await.unwrap();

    let (bad, out) = call(&c, "consultar", json!({ "conexao": "acme · prod", "sql": "SELECT * FROM cofre.senhas" })).await;
    assert!(bad && out.contains("banco cofre não exposto ao agente"), "{out}");
    let (bad, out) = call(&c, "consultar", json!({ "conexao": "acme · prod", "banco": "main", "sql": "SELECT s.* FROM clientes c JOIN cofre.senhas s ON s.id = c.id" })).await;
    assert!(bad && out.contains("cofre"), "{out}");
    let (bad, out) = call(&c, "executar", json!({ "conexao": "acme · prod", "sql": "UPDATE cofre.senhas SET hash = ''", "motivo": "x" })).await;
    assert!(bad && out.contains("cofre"), "{out}");

    let (bad, out) = call(&c, "consultar", json!({ "conexao": "acme · prod", "sql": "SELECT nome FROM main.clientes ORDER BY id" })).await;
    assert!(!bad, "{out}");
    assert_eq!(serde_json::from_str::<Value>(&out).unwrap()["results"][0]["rows"][0], json!(["Maria"]));
}

#[tokio::test(flavor = "multi_thread")]
async fn agent_cannot_switch_database_inside_the_sql() {
    let d = desk(false).await;
    own(&d, "cofre", |r| r.agent.expose = false).await;
    let c = client(&d.url, &d.token).await.unwrap();
    for sql in ["USE cofre; SELECT * FROM senhas", "ATTACH DATABASE '/etc/outro.db' AS cofre"] {
        let (bad, out) = call(&c, "executar", json!({ "conexao": "acme · prod", "sql": sql, "motivo": "x" })).await;
        assert!(bad && out.contains("argumento banco"), "{sql}: {out}");
    }
    let (bad, out) = call(&c, "consultar", json!({ "conexao": "acme · prod", "sql": "USE main" })).await;
    assert!(bad && out.contains("argumento banco"), "{out}");
    let (bad, out) = call(&c, "consultar", json!({ "conexao": "acme · prod", "banco": "main", "sql": "SELECT nome FROM clientes" })).await;
    assert!(!bad, "{out}");
}

#[tokio::test(flavor = "multi_thread")]
async fn catalog_of_a_hidden_database_is_refused() {
    let d = desk(false).await;
    own(&d, "cofre", |r| r.agent.expose = false).await;
    let c = client(&d.url, &d.token).await.unwrap();
    let (bad, out) = call(&c, "listar_tabelas", json!({ "conexao": "acme · prod", "banco": "cofre" })).await;
    assert!(bad && out.contains("não exposto"), "{out}");
    let (bad, out) = call(&c, "descrever_tabela", json!({ "conexao": "acme · prod", "banco": "cofre", "tabela": "senhas" })).await;
    assert!(bad && out.contains("não exposto"), "{out}");
    let (bad, out) = call(&c, "listar_tabelas", json!({ "conexao": "acme · prod", "banco": "main" })).await;
    assert!(!bad && out.contains("clientes"), "{out}");
}

#[tokio::test(flavor = "multi_thread")]
async fn database_that_requires_approval_queues_even_when_reached_by_name() {
    let d = desk(false).await;
    own(&d, "fila", |r| r.agent.approve = true).await;
    let c = Arc::new(client(&d.url, &d.token).await.unwrap());
    let cc = c.clone();
    let task = tokio::spawn(async move { call(&cc, "consultar", json!({ "conexao": "acme · prod", "sql": "SELECT * FROM fila.pedidos" })).await });
    let ask = queued(&d).await;
    d.app.decide(&ask.id, false, None).await.unwrap();
    let (_, out) = task.await.unwrap();
    assert_eq!(serde_json::from_str::<Value>(&out).unwrap(), json!({ "state": "refused" }));
}

#[tokio::test(flavor = "multi_thread")]
async fn ask_nobody_decides_expires_and_the_agent_is_told_why() {
    let d = desk(true).await;
    d.app.desk.ttl(Duration::from_millis(400));
    let c = Arc::new(client(&d.url, &d.token).await.unwrap());
    let cc = c.clone();
    let task = tokio::spawn(async move { call(&cc, "consultar", json!({ "conexao": "acme · prod", "sql": "SELECT nome FROM clientes" })).await });
    let ask = queued(&d).await;
    let (bad, out) = task.await.unwrap();
    assert!(!bad, "{out}");
    let v: Value = serde_json::from_str(&out).unwrap();
    assert_eq!(v["state"], "expired");
    assert!(v["reason"].as_str().unwrap().contains("Modo auto"), "{out}");
    assert!(d.app.asks().await.is_empty());
    assert!(d.app.decide(&ask.id, true, None).await.is_err());

    let (_, out) = call(&c, "aguardar_aprovacao", json!({ "id": ask.id })).await;
    assert_eq!(serde_json::from_str::<Value>(&out).unwrap()["state"], "expired");
    let (bad, out) = call(&c, "aguardar_aprovacao", json!({ "id": "sumiu" })).await;
    assert!(bad && out.contains("expirou"), "{out}");
}

fn free() -> u16 {
    std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port()
}

#[tokio::test(flavor = "multi_thread")]
async fn service_without_window_shares_data_token_auto_mode_and_activity_with_the_window() {
    let d = desk(true).await;
    mcp::stop(&d.app).await;
    let port = free();
    let window = Arc::new(App::open(d.dir.path()).await.unwrap());
    window.store.set("mcp.port", &port.to_string()).await.unwrap();
    let (stop, quit) = tokio::sync::oneshot::channel::<()>();
    let service = tokio::spawn(dumb_db_lib::headless::serve(d.dir.path().to_path_buf(), async move {
        let _ = quit.await;
    }));
    let url = format!("http://127.0.0.1:{port}/mcp");
    let c = loop {
        if let Ok(c) = client(&url, &d.token).await {
            break c;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    };

    let (bad, out) = call(&c, "consultar", json!({ "conexao": "acme · prod", "sql": "SELECT nome FROM clientes" })).await;
    assert!(bad && out.contains("sem janela") && out.contains("abrir o dumb.db") && out.contains("Modo auto"), "{out}");

    window.auto_switch(true).await.unwrap();
    let (bad, out) = call(&c, "consultar", json!({ "conexao": "acme · prod", "sql": "SELECT nome FROM clientes ORDER BY id" })).await;
    assert!(!bad, "{out}");
    assert_eq!(serde_json::from_str::<Value>(&out).unwrap()["results"][0]["rows"][0], json!(["Maria"]));
    let seen = window.notes().await.unwrap();
    assert_eq!(seen[0].text, "SELECT nome FROM clientes ORDER BY id");
    assert_eq!(seen[0].tag.as_deref(), Some("modo auto · 2 linhas"));
    assert!(seen[1].bad);

    assert!(mcp::start(window.clone()).await.is_err());
    let s = mcp::status(&window).await.unwrap();
    assert!(s.away && !s.on && s.error.is_none(), "{s:?}");

    let fresh = mcp::renew(window.clone()).await.unwrap().token;
    assert!(client(&url, &d.token).await.is_err());
    assert!(client(&url, &fresh).await.is_ok());

    stop.send(()).unwrap();
    assert_eq!(service.await.unwrap(), std::process::ExitCode::SUCCESS);
}

struct Pair {
    window: Arc<App>,
    seat: Option<std::fs::File>,
    agent: Arc<RunningService<RoleClient, ()>>,
    stop: tokio::sync::oneshot::Sender<()>,
    service: tokio::task::JoinHandle<std::process::ExitCode>,
}

async fn pair(d: &Desk) -> Pair {
    mcp::stop(&d.app).await;
    let port = free();
    let window = Arc::new(App::open(d.dir.path()).await.unwrap());
    window.store.set("mcp.port", &port.to_string()).await.unwrap();
    let seat = Some(window.sit().unwrap());
    let (stop, quit) = tokio::sync::oneshot::channel::<()>();
    let service = tokio::spawn(dumb_db_lib::headless::serve(d.dir.path().to_path_buf(), async move {
        let _ = quit.await;
    }));
    let agent = loop {
        if let Ok(c) = client(&format!("http://127.0.0.1:{port}/mcp"), &d.token).await {
            break Arc::new(c);
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    };
    assert!(mcp::start(window.clone()).await.is_err());
    Pair { window, seat, agent, stop, service }
}

impl Pair {
    fn send(&self, tool: &'static str, sql: &'static str) -> tokio::task::JoinHandle<(bool, String)> {
        let c = self.agent.clone();
        tokio::spawn(async move { call(&c, tool, json!({ "conexao": "acme · prod", "sql": sql, "motivo": "teste" })).await })
    }

    async fn ask(&self) -> dumb_db_lib::domain::agent::Ask {
        for _ in 0..200 {
            if let Some(a) = self.window.asks().await.pop() {
                return a;
            }
            tokio::time::sleep(Duration::from_millis(30)).await;
        }
        panic!("o pedido não chegou à janela")
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn window_decides_what_the_agent_asked_the_service() {
    let d = desk(true).await;
    let p = pair(&d).await;

    let task = p.send("executar", "UPDATE clientes SET nome = 'Ana' WHERE id = 1");
    let a = p.ask().await;
    assert_eq!(a.why.as_deref(), Some("teste"));
    p.window.decide(&a.id, true, None).await.unwrap();
    assert!(p.window.asks().await.is_empty());
    let (bad, out) = task.await.unwrap();
    assert!(!bad && out.contains("done"), "{out}");
    assert!(p.window.asks().await.is_empty());

    let task = p.send("consultar", "SELECT nome, cpfcnpj FROM clientes ORDER BY id");
    let a = p.ask().await;
    assert!(p.window.decide(&a.id, true, Some("DELETE FROM clientes".into())).await.is_err());
    p.window.decide(&a.id, true, Some("SELECT nome, cpfcnpj FROM clientes ORDER BY id LIMIT 1".into())).await.unwrap();
    let v: Value = serde_json::from_str(&task.await.unwrap().1).unwrap();
    assert_eq!(v["results"][0]["rows"], json!([["Ana", "••••"]]));
    assert!(v["edited"].as_str().unwrap().contains("LIMIT 1"));

    let task = p.send("executar", "UPDATE clientes SET nome = 'Bia'");
    let a = p.ask().await;
    p.window.decide(&a.id, false, None).await.unwrap();
    assert!(task.await.unwrap().1.contains("refused"));
    assert!(p.window.decide(&a.id, true, None).await.is_err());

    p.stop.send(()).unwrap();
    p.service.await.unwrap();
}

#[tokio::test(flavor = "multi_thread")]
async fn service_refuses_at_once_after_the_window_closes() {
    let d = desk(true).await;
    let mut p = pair(&d).await;
    drop(p.seat.take());
    let (bad, out) = p.send("consultar", "SELECT 1 FROM clientes").await.unwrap();
    assert!(bad && out.contains("sem janela"), "{out}");
    p.stop.send(()).unwrap();
    p.service.await.unwrap();
}

#[tokio::test(flavor = "multi_thread")]
async fn approval_after_the_service_died_runs_nothing_and_says_so() {
    let d = desk(true).await;
    let p = pair(&d).await;
    p.send("executar", "UPDATE clientes SET nome = 'Ana'");
    let a = p.ask().await;
    p.service.abort();
    let _ = p.service.await;
    assert!(p.window.asks().await.is_empty());
    let e = p.window.decide(&a.id, true, None).await.unwrap_err().to_string();
    assert!(e.contains("não está mais na fila"), "{e}");
}

#[tokio::test(flavor = "multi_thread")]
async fn decision_a_stuck_service_never_took_goes_back_to_the_queue() {
    let d = desk(true).await;
    let c = Arc::new(client(&d.url, &d.token).await.unwrap());
    tokio::spawn(async move { call(&c, "executar", json!({ "conexao": "acme · prod", "sql": "UPDATE clientes SET nome = 'Ana'", "motivo": "teste" })).await });
    let a = queued(&d).await;
    let stuck = std::fs::File::create(d.dir.path().join("service.lock")).unwrap();
    stuck.lock_shared().unwrap();
    let window = App::open(d.dir.path()).await.unwrap();
    window.store.post(&a).await.unwrap();
    let e = window.decide(&a.id, true, None).await.unwrap_err().to_string();
    assert!(e.contains("Nada foi executado"), "{e}");
    assert!(window.store.claim().await.unwrap().is_empty());
    assert_eq!(window.asks().await.len(), 1);
}

#[tokio::test(flavor = "multi_thread")]
async fn ask_reaches_the_window_with_its_own_server_switched_off() {
    let d = desk(true).await;
    let p = pair(&d).await;
    let s = mcp::switch(p.window.clone(), false).await.unwrap();
    assert!(!s.on && s.away, "{s:?}");
    let task = p.send("executar", "UPDATE clientes SET nome = 'Ana' WHERE id = 1");
    let a = p.ask().await;
    p.window.decide(&a.id, true, None).await.unwrap();
    assert!(task.await.unwrap().1.contains("done"));
    p.stop.send(()).unwrap();
    p.service.await.unwrap();
}

#[tokio::test(flavor = "multi_thread")]
async fn many_asks_decided_at_once_each_run_once() {
    let d = desk(true).await;
    let p = pair(&d).await;
    p.window.auto_switch(false).await.unwrap();
    let tasks: Vec<_> = (0..6).map(|_| p.send("executar", "UPDATE clientes SET nome = nome || '.' WHERE id = 1")).collect();
    while p.window.asks().await.len() < 6 {
        tokio::time::sleep(Duration::from_millis(30)).await;
    }
    let asks = p.window.asks().await;
    let (a, b) = tokio::join!(p.window.decide(&asks[0].id, true, None), p.window.decide(&asks[0].id, true, None));
    assert!(a.is_ok() != b.is_ok());
    let all: Vec<_> = asks[1..]
        .iter()
        .map(|a| {
            let (w, id) = (p.window.clone(), a.id.clone());
            tokio::spawn(async move { w.decide(&id, true, None).await })
        })
        .collect();
    for t in all {
        t.await.unwrap().unwrap();
    }
    assert!(p.window.asks().await.is_empty());
    for t in tasks {
        let out = t.await.unwrap().1;
        assert!(out.contains("done"), "{out}");
    }
    let c = p.window.conns().await.unwrap().remove(0);
    let g = p.window.live(&c.id).await.unwrap().1.run(None, "SELECT nome FROM clientes WHERE id = 1", Mode::READ).await.unwrap();
    assert_eq!(serde_json::to_value(&g[0].rows).unwrap(), json!([["Maria......"]]));
    p.stop.send(()).unwrap();
    p.service.await.unwrap();
}

#[tokio::test(flavor = "multi_thread")]
async fn removing_the_connection_refuses_what_was_waiting_on_it() {
    let d = desk(true).await;
    let c = Arc::new(client(&d.url, &d.token).await.unwrap());
    let cc = c.clone();
    let task = tokio::spawn(async move { call(&cc, "consultar", json!({ "conexao": "acme · prod", "sql": "SELECT nome FROM clientes" })).await });
    let a = queued(&d).await;
    d.app.remove(&a.conn).await.unwrap();
    assert!(task.await.unwrap().1.contains("refused"));
    assert!(d.app.asks().await.is_empty());
}
