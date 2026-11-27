mod kit;

use std::sync::atomic::AtomicBool;

use dumb_db_lib::app::migrate::Run;
use dumb_db_lib::bus::Bus;
use dumb_db_lib::domain::cell::Cell;
use dumb_db_lib::domain::engine::Engine;
use dumb_db_lib::domain::job::{Dest, How, Job, Report};
use dumb_db_lib::driver::Mode;
use dumb_db_lib::err::Result;

fn job(e: &kit::Db, dest: &kit::Dest, tables: &[&str], how: How, create: bool) -> Job {
    Job {
        id: "j".into(),
        conn: "src".into(),
        db: e.db.clone(),
        tables: tables.iter().map(|t| t.to_string()).collect(),
        drop_db: false,
        create_db: false,
        drop_table: create,
        create_table: create,
        how,
        kb: 1024,
        dest: Dest::Conn { id: "dst".into(), db: dest.db.clone() },
    }
}

async fn go(e: &kit::Db, dest: &kit::Dest, j: &Job) -> Result<Report> {
    let stop = AtomicBool::new(false);
    Run { job: j, sd: e.d.clone(), dd: dest.d.clone(), bus: &Bus::default(), stop: &stop }.go().await
}

async fn existing(e: &kit::Db, dest: &kit::Dest, table: &str) {
    e.seed(table).await;
    go(e, dest, &job(e, dest, &[table], How::None, true)).await.unwrap();
    let t = dest.name_of(table);
    dest.d.run(None, &format!("INSERT INTO {t} (id, nome) VALUES (1, 'Outro'), (50, 'Só no destino')"), Mode::WRITE).await.unwrap();
}

#[tokio::test]
async fn table_is_copied_with_structure_and_data() {
    for e in kit::engines().await {
        let dest = e.dest().await;
        e.seed("mig_copia").await;
        let r = go(&e, &dest, &job(&e, &dest, &["mig_copia"], How::Insert, true)).await.unwrap_or_else(|x| panic!("{}: {x}", e.name));
        assert_eq!(r.tables, vec![("mig_copia".to_string(), 2)], "{}", e.name);
        let rows = dest.rows(&format!("SELECT nome, valor, bin, cpfcnpj FROM {} ORDER BY id", dest.name_of("mig_copia"))).await;
        assert_eq!(rows[1][0], Cell::text("Promoção"), "{}", e.name);
        assert_eq!(rows[1][1], Cell::Null, "{}", e.name);
        assert_eq!(rows[0][3], Cell::text("11111111111"), "{}", e.name);
        if e.engine != Engine::Postgres {
            assert_eq!(rows[0][2], Cell::bytes(&[0xde, 0xad]), "{}", e.name);
        }
    }
}

#[tokio::test]
async fn wipe_and_insert_replaces_what_was_there() {
    for e in kit::engines().await {
        let dest = e.dest().await;
        existing(&e, &dest, "mig_wipe").await;
        go(&e, &dest, &job(&e, &dest, &["mig_wipe"], How::Wipe, false)).await.unwrap_or_else(|x| panic!("{}: {x}", e.name));
        let rows = dest.rows(&format!("SELECT nome FROM {} ORDER BY id", dest.name_of("mig_wipe"))).await;
        assert_eq!(rows, vec![vec![Cell::text("Rascunho")], vec![Cell::text("Promoção")]], "{}", e.name);
    }
}

#[tokio::test]
async fn insert_ignoring_keeps_rows_already_in_the_destination() {
    for e in kit::engines().await {
        let dest = e.dest().await;
        existing(&e, &dest, "mig_ignore").await;
        go(&e, &dest, &job(&e, &dest, &["mig_ignore"], How::Ignore, false)).await.unwrap_or_else(|x| panic!("{}: {x}", e.name));
        let rows = dest.rows(&format!("SELECT nome FROM {} ORDER BY id", dest.name_of("mig_ignore"))).await;
        assert_eq!(rows.len(), 3, "{}", e.name);
        assert_eq!(rows[0][0], Cell::text("Outro"), "{}", e.name);
    }
}

#[tokio::test]
async fn update_existing_overwrites_matching_keys() {
    for e in kit::engines().await {
        let dest = e.dest().await;
        existing(&e, &dest, "mig_upsert").await;
        go(&e, &dest, &job(&e, &dest, &["mig_upsert"], How::Upsert, false)).await.unwrap_or_else(|x| panic!("{}: {x}", e.name));
        let rows = dest.rows(&format!("SELECT nome FROM {} ORDER BY id", dest.name_of("mig_upsert"))).await;
        assert_eq!(rows.len(), 3, "{}", e.name);
        assert_eq!(rows[0][0], Cell::text("Rascunho"), "{}", e.name);
    }
}

#[tokio::test]
async fn parent_tables_go_first() {
    for e in kit::engines().await {
        let dest = e.dest().await;
        let (p, c) = (e.name_of("mig_pai"), e.name_of("mig_filho"));
        let int = if e.engine == Engine::Postgres { "integer" } else { "INT" };
        e.d.run(
            None,
            &format!(
                "DROP TABLE IF EXISTS {c}; DROP TABLE IF EXISTS {p}; \
                 CREATE TABLE {p} (id {int} PRIMARY KEY); \
                 CREATE TABLE {c} (id {int} PRIMARY KEY, pai {int}, FOREIGN KEY (pai) REFERENCES mig_pai (id)); \
                 INSERT INTO {p} VALUES (1); INSERT INTO {c} VALUES (10, 1)"
            ),
            Mode::WRITE,
        )
        .await
        .unwrap_or_else(|x| panic!("{}: {x}", e.name));
        let (dp, dc) = (dest.name_of("mig_pai"), dest.name_of("mig_filho"));
        dest.d.run(None, &format!("DROP TABLE IF EXISTS {dc}; DROP TABLE IF EXISTS {dp}"), Mode::WRITE).await.unwrap();
        let mut j = job(&e, &dest, &["mig_filho", "mig_pai"], How::Insert, true);
        j.drop_table = false;
        let r = go(&e, &dest, &j).await.unwrap_or_else(|x| panic!("{}: {x}", e.name));
        assert_eq!(r.tables[0].0, "mig_pai", "{}", e.name);
        assert_eq!(dest.rows(&format!("SELECT pai FROM {dc}")).await, vec![vec![Cell::text("1")]], "{}", e.name);
    }
}

#[tokio::test]
async fn sql_text_rebuilds_the_table_elsewhere() {
    for e in kit::engines().await {
        if e.engine != Engine::Sqlite {
            continue;
        }
        e.seed("mig_texto").await;
        let dest = e.dest().await;
        let mut j = job(&e, &dest, &["mig_texto"], How::Insert, true);
        j.dest = Dest::Text;
        let r = go(&e, &dest, &j).await.unwrap();
        let sql = r.text.unwrap();
        assert!(sql.contains("CREATE TABLE") && sql.contains("INSERT INTO"));
        dest.d.run(None, &sql, Mode::WRITE).await.unwrap();
        assert_eq!(dest.rows("SELECT COUNT(*) FROM mig_texto").await, vec![vec![Cell::text("2")]]);
    }
}

#[tokio::test]
async fn sql_file_matches_the_text_output() {
    let e = kit::engines().await.into_iter().find(|e| e.engine == Engine::Sqlite).unwrap();
    e.seed("mig_arquivo").await;
    let dest = e.dest().await;
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("dump.sql");
    let mut j = job(&e, &dest, &["mig_arquivo"], How::Insert, true);
    j.dest = Dest::File { path: path.to_string_lossy().into() };
    go(&e, &dest, &j).await.unwrap();
    j.dest = Dest::Text;
    let text = go(&e, &dest, &j).await.unwrap().text.unwrap();
    assert_eq!(std::fs::read_to_string(&path).unwrap(), text);
}

#[tokio::test]
async fn mysql_dump_turns_foreign_keys_off_and_back_on() {
    for e in kit::engines().await {
        if e.engine != Engine::Mysql {
            continue;
        }
        e.seed("mig_fk").await;
        let dest = e.dest().await;
        let mut j = job(&e, &dest, &["mig_fk"], How::Insert, true);
        j.dest = Dest::Text;
        let sql = go(&e, &dest, &j).await.unwrap().text.unwrap();
        assert!(sql.starts_with("SET @dump_fk"));
        assert!(sql.trim_end().ends_with("SESSION sql_mode = @dump_mode;"));
        assert!(sql.contains("USE `acme`"));
    }
}

#[tokio::test]
async fn cancel_stops_the_copy() {
    for e in kit::engines().await {
        let dest = e.dest().await;
        e.seed("mig_cancela").await;
        let stop = AtomicBool::new(true);
        let j = job(&e, &dest, &["mig_cancela"], How::Insert, true);
        let r = Run { job: &j, sd: e.d.clone(), dd: dest.d.clone(), bus: &Bus::default(), stop: &stop }.go().await;
        assert!(r.unwrap_err().to_string().contains("cancelada"), "{}", e.name);
    }
}
