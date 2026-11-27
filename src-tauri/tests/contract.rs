use dumb_db_lib::dialect::{Dialect, Page, Pg};
use dumb_db_lib::domain::cell::Cell;
use dumb_db_lib::domain::conn::Conn;
use dumb_db_lib::domain::edit::{Batch, Change};

#[test]
fn grid_edits_from_the_window_parse() {
    let json = r#"{
        "target": { "db": "acme", "table": "pedidos" },
        "changes": [
            { "op": "update", "key": [["id_pedido", "2"]], "set": [["obs", null], ["atualizado_em", "2026-11-11 10:20:00"]] },
            { "op": "insert", "row": [] },
            { "op": "delete", "key": [["id_pedido", { "hex": "de" }]] }
        ]
    }"#;
    let b: Batch = serde_json::from_str(json).unwrap();
    assert!(matches!(&b.changes[0], Change::Update { set, .. } if set[0].1 == Cell::Null));
    assert!(matches!(&b.changes[2], Change::Delete { key } if key[0].1 == Cell::bytes(&[0xde])));
    assert_eq!(Pg.steps(&b).len(), 3);
}

#[test]
fn table_page_from_the_window_parses() {
    let p: Page = serde_json::from_str(r#"{ "filter": null, "sort": ["criado_em", false], "limit": 1000, "offset": 2000 }"#).unwrap();
    assert_eq!(p.sort, Some(("criado_em".into(), false)));
    assert_eq!(p.offset, 2000);
}

#[test]
fn new_connection_from_the_form_parses() {
    let json = r##"{
        "id": "", "name": "Nova conexão", "engine": "mysql", "host": "127.0.0.1", "port": 3306, "user": "root",
        "db": null, "path": null, "tls": false, "color": "#6e6e6e",
        "policy": {
            "base": { "me": { "update": true, "insert": true, "delete": true, "alter": true },
                      "agent": { "expose": false, "approve": true, "allow": { "update": false, "insert": false, "delete": false, "alter": false } } },
            "dbs": {}
        },
        "mask": [{ "db": "acme", "table": "clientes", "col": "cpfcnpj" }]
    }"##;
    let c: Conn = serde_json::from_str(json).unwrap();
    assert!(c.masked("acme", "CLIENTES", "cpfcnpj"));
    assert!(!c.policy.base.agent.expose);
}

#[test]
fn cells_go_back_to_the_window_as_plain_json() {
    let v = serde_json::to_string(&vec![Cell::Null, Cell::text("Rascunho"), Cell::bytes(&[0xde, 0xad])]).unwrap();
    assert_eq!(v, r#"[null,"Rascunho",{"hex":"dead"}]"#);
}
