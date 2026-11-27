mod kit;

use dumb_db_lib::domain::cell::{Cell, Kind};
use dumb_db_lib::domain::edit::{Batch, Change};
use dumb_db_lib::domain::engine::Engine;
use dumb_db_lib::driver::Mode;
use dumb_db_lib::err::Error;

fn pair(k: &str, v: Cell) -> (String, Cell) {
    (k.into(), v)
}

#[tokio::test]
async fn values_arrive_exactly_as_stored() {
    for e in kit::engines().await {
        e.seed("valores").await;
        let g = e.d.run(None, &format!("SELECT * FROM {} ORDER BY id", e.name_of("valores")), Mode::READ).await.unwrap();
        let r = &g[0].rows;
        let n = e.name;
        assert_eq!(r[0][1], Cell::text("Rascunho"), "{n}");
        assert_eq!(r[1][1], Cell::text("Promoção"), "{n}");
        assert_eq!(r[1][2], Cell::Null, "{n}");
        assert_eq!(r[0][6], Cell::text("11111111111"), "{n}");
        if e.engine != Engine::Sqlite {
            assert_eq!(r[0][2], Cell::text("10.50"), "{n}");
            assert_eq!(r[0][3], Cell::text("18446744073709551615"), "{n}");
            assert_eq!(r[0][4], Cell::text("2012-08-17 09:46:06"), "{n}");
        }
        match e.engine {
            Engine::Postgres => assert_eq!(r[0][5], Cell::text("\\xdead"), "{n}"),
            _ => assert_eq!(r[0][5], Cell::bytes(&[0xde, 0xad]), "{n}"),
        }
        assert_eq!(g[0].cols.len(), 7, "{n}");
    }
}

#[tokio::test]
async fn header_shows_types() {
    for e in kit::engines().await {
        e.seed("tipos").await;
        let g = e.d.run(None, &format!("SELECT id, quando FROM {}", e.name_of("tipos")), Mode::READ).await.unwrap();
        assert_eq!(g[0].cols[0].kind, Kind::Num, "{}", e.name);
        if e.engine != Engine::Sqlite {
            assert_eq!(g[0].cols[1].kind, Kind::Date, "{}", e.name);
        }
    }
}

#[tokio::test]
async fn edited_cell_is_saved() {
    for e in kit::engines().await {
        let t = e.seed("edicao").await;
        let tricky = "Promoção 'x' \\ y; --";
        let b = Batch {
            target: t.clone(),
            changes: vec![Change::Update { key: vec![pair("id", Cell::text("1"))], set: vec![pair("nome", Cell::text(tricky))] }],
        };
        e.d.save(&b).await.unwrap_or_else(|x| panic!("{}: {x}", e.name));
        let g = e.d.run(None, &format!("SELECT nome FROM {} WHERE id = 1", e.name_of("edicao")), Mode::READ).await.unwrap();
        assert_eq!(g[0].rows[0][0], Cell::text(tricky), "{}", e.name);
    }
}

#[tokio::test]
async fn stale_row_rolls_back_the_whole_batch() {
    for e in kit::engines().await {
        let t = e.seed("conflito").await;
        let b = Batch {
            target: t,
            changes: vec![
                Change::Insert { row: vec![pair("nome", Cell::text("nova"))] },
                Change::Update { key: vec![pair("id", Cell::text("999"))], set: vec![pair("nome", Cell::text("x"))] },
            ],
        };
        let r = e.d.apply(&[], &e.d.dialect().steps(&b), &[]).await;
        assert!(matches!(r, Err(Error::Conflict(_))), "{}: {r:?}", e.name);
        assert_eq!(e.count("conflito").await, "2", "{}", e.name);
    }
}

#[tokio::test]
async fn stale_row_in_table_without_transaction_writes_nothing() {
    for e in kit::engines().await.into_iter().filter(|e| e.engine == Engine::Mysql) {
        let t = e.seed("solta").await;
        e.d.run(None, &format!("ALTER TABLE {} ENGINE = MyISAM", e.name_of("solta")), Mode::WRITE).await.unwrap();
        let b = Batch {
            target: t,
            changes: vec![
                Change::Insert { row: vec![pair("nome", Cell::text("nova"))] },
                Change::Update { key: vec![pair("id", Cell::text("999"))], set: vec![pair("nome", Cell::text("x"))] },
            ],
        };
        let r = e.d.save(&b).await;
        assert!(matches!(r, Err(Error::Conflict(_))), "{}: {r:?}", e.name);
        assert_eq!(e.count("solta").await, "2", "{}", e.name);
    }
}

#[tokio::test]
async fn sidebar_knows_which_tables_have_no_transaction() {
    for e in kit::engines().await {
        e.seed("firme").await;
        if e.engine == Engine::Mysql {
            e.seed("frouxa").await;
            e.d.run(None, &format!("ALTER TABLE {} ENGINE = MyISAM", e.name_of("frouxa")), Mode::WRITE).await.unwrap();
        }
        let ts = e.d.tables(&e.db).await.unwrap();
        let tx = |n: &str| ts.iter().find(|t| t.name == n).map(|t| t.tx);
        assert_eq!(tx("firme"), Some(true), "{}", e.name);
        if e.engine == Engine::Mysql {
            assert_eq!(tx("frouxa"), Some(false), "{}", e.name);
        }
    }
}

#[tokio::test]
async fn delete_and_insert_from_the_grid() {
    for e in kit::engines().await {
        let t = e.seed("linhas").await;
        let b = Batch {
            target: t,
            changes: vec![
                Change::Delete { key: vec![pair("id", Cell::text("2"))] },
                Change::Insert { row: vec![pair("nome", Cell::text("Indenização")), pair("valor", Cell::Null)] },
                Change::Insert { row: vec![] },
            ],
        };
        let n = e.d.apply(&[], &e.d.dialect().steps(&b), &[]).await.unwrap_or_else(|x| panic!("{}: {x}", e.name));
        assert_eq!(n, vec![1, 1, 1], "{}", e.name);
        assert_eq!(e.count("linhas").await, "3", "{}", e.name);
    }
}

#[tokio::test]
async fn read_only_run_is_enforced_by_the_database() {
    for e in kit::engines().await {
        e.seed("leitura").await;
        let sql = format!("UPDATE {} SET nome = 'hack'", e.name_of("leitura"));
        let r = e.d.run(None, &sql, Mode::READ).await;
        assert!(r.is_err() || e.name == "mysql55", "{}", e.name);
        let g = e.d.run(None, &format!("SELECT COUNT(*) FROM {} WHERE nome = 'hack'", e.name_of("leitura")), Mode::WRITE).await.unwrap();
        assert_eq!(g[0].rows[0][0], Cell::text("0"), "{}", e.name);
        e.d.run(None, &sql, Mode::WRITE).await.unwrap_or_else(|x| panic!("{}: pool left read-only: {x}", e.name));
    }
}

#[tokio::test]
async fn structure_tab_finds_key_and_ddl() {
    for e in kit::engines().await {
        let t = e.seed("estrutura").await;
        let s = e.d.shape(&t).await.unwrap_or_else(|x| panic!("{}: {x}", e.name));
        assert_eq!(s.pk(), vec!["id"], "{}", e.name);
        assert_eq!(s.columns.len(), 7, "{}", e.name);
        assert!(s.columns[0].auto, "{}", e.name);
        assert!(s.indexes.iter().any(|i| i.primary), "{}", e.name);
        assert!(s.ddl.contains("CREATE TABLE"), "{}: {}", e.name, s.ddl);
    }
}

#[tokio::test]
async fn sidebar_lists_databases_and_tables() {
    for e in kit::engines().await {
        e.seed("lista").await;
        let dbs = e.d.dbs().await.unwrap();
        assert!(dbs.contains(&e.db), "{}: {dbs:?}", e.name);
        let ts = e.d.tables(&e.db).await.unwrap();
        assert!(ts.iter().any(|t| t.name == "lista" && !t.view), "{}", e.name);
        assert!(!e.d.version().await.unwrap().is_empty(), "{}", e.name);
    }
}

#[tokio::test]
async fn empty_result_keeps_the_header() {
    for e in kit::engines().await {
        e.seed("vazio").await;
        let g = e.d.run(None, &format!("SELECT * FROM {} WHERE 1 = 0", e.name_of("vazio")), Mode::READ).await.unwrap();
        assert_eq!(g[0].rows.len(), 0, "{}", e.name);
        assert_eq!(g[0].cols.len(), 7, "{}", e.name);
    }
}

#[tokio::test]
async fn script_gives_one_result_per_statement() {
    for e in kit::engines().await {
        e.seed("script").await;
        let t = e.name_of("script");
        let g = e.d.run(None, &format!("SELECT 1; UPDATE {t} SET valor = 1; SELECT nome FROM {t}"), Mode::WRITE).await.unwrap();
        assert_eq!(g.len(), 3, "{}", e.name);
        assert_eq!(g[1].affected, Some(2), "{}", e.name);
        assert_eq!(g[2].rows.len(), 2, "{}", e.name);
    }
}

#[tokio::test]
async fn alias_does_not_hide_column_origin() {
    for e in kit::engines().await {
        e.seed("origem").await;
        let g = e.d.run(None, &format!("SELECT cpfcnpj AS doc, 1 + 1 AS conta FROM {}", e.name_of("origem")), Mode::AGENT).await.unwrap();
        let o = g[0].cols[0].origin.clone();
        eprintln!("{} origin: {o:?} / expr: {:?}", e.name, g[0].cols[1].origin);
        assert_eq!(o.map(|o| o.col), Some("cpfcnpj".into()), "{}", e.name);
        assert_eq!(g[0].cols[1].origin, None, "{}", e.name);
    }
}

#[tokio::test]
async fn exported_table_keeps_only_filtered_rows_in_screen_order() {
    use dumb_db_lib::app::export::{self, Format, Sink};
    for e in kit::engines().await {
        let t = e.seed("exporta").await;
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("exporta.csv");
        let mut sink = Sink::open(Some(path.to_str().unwrap())).await.unwrap();
        let n = export::table(e.d.clone(), &t, Some("id > 0"), Some(&("id".into(), false)), Format::Csv, true, &mut sink).await.unwrap();
        sink.end().await.unwrap();
        let s = std::fs::read_to_string(&path).unwrap();
        let lines: Vec<&str> = s.lines().collect();
        let n_ = e.name;
        assert_eq!(n, 2, "{n_}");
        assert_eq!(lines[0], "id,nome,valor,grande,quando,bin,cpfcnpj", "{n_}");
        assert!(lines[1].starts_with("2,Promoção,,1,"), "{n_}: {}", lines[1]);
        assert!(lines[2].starts_with("1,Rascunho,"), "{n_}: {}", lines[2]);

        let mut sink = Sink::open(None).await.unwrap();
        let n = export::table(e.d.clone(), &t, Some("valor IS NULL"), None, Format::Json, true, &mut sink).await.unwrap();
        let v: serde_json::Value = serde_json::from_str(&sink.end().await.unwrap().unwrap()).unwrap();
        assert_eq!(n, 1, "{n_}");
        assert_eq!(v[0]["nome"], "Promoção", "{n_}");
        assert_eq!(v[0]["cpfcnpj"], "22222222222", "{n_}");
    }
}

#[tokio::test]
async fn enum_column_brings_its_choices_to_the_editor() {
    for e in kit::engines().await {
        let t = e.name_of("escolha");
        let sql = match e.engine {
            Engine::Mysql => format!("DROP TABLE IF EXISTS {t}; CREATE TABLE {t} (id INT PRIMARY KEY, st ENUM('S','N','it''s') NULL, nome VARCHAR(9))"),
            Engine::Postgres => format!(
                "DROP TABLE IF EXISTS {t}; DROP TYPE IF EXISTS escolha_t; CREATE TYPE escolha_t AS ENUM ('S', 'N', 'it''s'); \
                 CREATE TABLE {t} (id int PRIMARY KEY, st escolha_t, nome varchar(9))"
            ),
            Engine::Sqlite => continue,
        };
        e.d.run(None, &sql, Mode::WRITE).await.unwrap_or_else(|x| panic!("{}: {x}", e.name));
        let s = e.d.shape(&e.target("escolha")).await.unwrap();
        assert_eq!(s.columns[1].opts, vec!["S", "N", "it's"], "{}", e.name);
        assert!(s.columns[2].opts.is_empty(), "{}", e.name);
    }
}
