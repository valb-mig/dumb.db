use std::collections::BTreeSet;
use std::ops::ControlFlow;

use sqlparser::ast::{ContextModifier, Expr, Ident, ObjectName, ObjectType, Query, SchemaName, Set, SetExpr, Statement, Use, Value, Visit, Visitor};
use sqlparser::dialect::{Dialect, MySqlDialect, PostgreSqlDialect, SQLiteDialect};
use sqlparser::keywords::Keyword;
use sqlparser::parser::Parser;
use sqlparser::tokenizer::{Token, Tokenizer};

use super::Op;
use crate::domain::engine::Engine;

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Scan {
    pub ops: Vec<Op>,
    pub dbs: Vec<String>,
    pub hops: Vec<String>,
    pub bare: bool,
}

fn dialect(engine: Engine) -> Box<dyn Dialect> {
    match engine {
        Engine::Mysql => Box::new(MySqlDialect {}),
        Engine::Postgres => Box::new(PostgreSqlDialect {}),
        Engine::Sqlite => Box::new(SQLiteDialect {}),
    }
}

pub fn ops(engine: Engine, sql: &str) -> Vec<Op> {
    scan(engine, sql).ops
}

pub fn scan(engine: Engine, sql: &str) -> Scan {
    let d = dialect(engine);
    let mut out = BTreeSet::new();
    let mut w = Walk { fold: engine == Engine::Postgres, ..Walk::default() };
    match Parser::parse_sql(d.as_ref(), sql) {
        Ok(stmts) => stmts.iter().for_each(|s| {
            stmt(s, &mut out);
            let _ = s.visit(&mut w);
        }),
        Err(_) => {
            out.insert(guess(sql));
            w.loose(d.as_ref(), sql);
        }
    }
    if out.is_empty() {
        out.insert(Op::Read);
    }
    let bare = w.ones.iter().any(|t| !w.ctes.contains(t));
    Scan { ops: out.into_iter().collect(), dbs: w.dbs.into_iter().collect(), hops: w.hops.into_iter().collect(), bare }
}

#[derive(Default)]
struct Walk {
    fold: bool,
    dbs: BTreeSet<String>,
    hops: BTreeSet<String>,
    ones: BTreeSet<String>,
    ctes: BTreeSet<String>,
}

fn parts(n: &ObjectName) -> Vec<&Ident> {
    n.0.iter().filter_map(|p| p.as_ident()).collect()
}

fn path(n: &ObjectName) -> bool {
    parts(n).last().is_some_and(|i| i.value.eq_ignore_ascii_case("search_path"))
}

impl Walk {
    fn name(&self, v: &str, quoted: bool) -> String {
        if self.fold && !quoted { v.to_lowercase() } else { v.to_string() }
    }

    fn id(&self, i: &Ident) -> String {
        self.name(&i.value, i.quote_style.is_some())
    }

    fn up(&mut self, p: &[&Ident], depth: usize) {
        if p.len() > depth {
            let db = self.id(p[p.len() - depth - 1]);
            self.dbs.insert(db);
        }
    }

    fn rel(&mut self, n: &ObjectName) {
        match parts(n).as_slice() {
            [one] => {
                self.ones.insert(one.value.to_lowercase());
            }
            p => self.up(p, 1),
        }
    }

    fn last(&mut self, n: &ObjectName) {
        if let Some(db) = parts(n).last().map(|i| self.id(i)) {
            self.dbs.insert(db);
        }
    }

    fn hop(&mut self, e: &Expr) {
        let to = match e {
            Expr::Identifier(i) => self.id(i),
            Expr::Value(v) => match &v.value {
                Value::SingleQuotedString(s) => s.clone(),
                x => x.to_string(),
            },
            x => x.to_string(),
        };
        self.hops.extend(to.split(',').map(|x| x.trim().to_string()).filter(|x| !x.is_empty()));
    }

    fn set(&mut self, x: &Set) {
        match x {
            Set::SingleAssignment { variable, values, .. } if path(variable) => values.iter().for_each(|v| self.hop(v)),
            Set::MultipleAssignments { assignments } => assignments.iter().filter(|a| path(&a.name)).for_each(|a| self.hop(&a.value)),
            _ => {}
        }
    }

    fn loose(&mut self, d: &dyn Dialect, sql: &str) {
        let Ok(toks) = Tokenizer::new(d, sql).tokenize() else { return };
        let w: Vec<&Token> = toks.iter().filter(|t| !matches!(t, Token::Whitespace(_))).collect();
        let word = |i: usize| match w.get(i) {
            Some(Token::Word(x)) => Some(x),
            _ => None,
        };
        let head = word(0).map(|x| x.keyword);
        if let (Some(Keyword::USE), Some(x)) = (head, word(1)) {
            self.hops.insert(self.name(&x.value, x.quote_style.is_some()));
        }
        if head == Some(Keyword::SET) && word(1).is_some_and(|x| x.keyword == Keyword::SCHEMA || x.value.eq_ignore_ascii_case("search_path")) {
            self.hops.insert("search_path".into());
        }
        for i in 0..w.len() {
            let Some(a) = word(i) else { continue };
            let dotted = matches!(w.get(i + 1), Some(Token::Period)) && word(i + 2).is_some();
            let shown = head == Some(Keyword::SHOW) && i > 0 && word(i - 1).is_some_and(|k| matches!(k.keyword, Keyword::FROM | Keyword::IN));
            if dotted || shown {
                self.dbs.insert(self.name(&a.value, a.quote_style.is_some()));
            }
        }
    }
}

impl Visitor for Walk {
    type Break = ();

    fn pre_visit_query(&mut self, q: &Query) -> ControlFlow<()> {
        if let Some(w) = &q.with {
            self.ctes.extend(w.cte_tables.iter().map(|c| c.alias.name.value.to_lowercase()));
        }
        ControlFlow::Continue(())
    }

    fn pre_visit_relation(&mut self, n: &ObjectName) -> ControlFlow<()> {
        self.rel(n);
        ControlFlow::Continue(())
    }

    fn pre_visit_expr(&mut self, e: &Expr) -> ControlFlow<()> {
        match e {
            Expr::CompoundIdentifier(v) => self.up(&v.iter().collect::<Vec<_>>(), 2),
            Expr::Function(f) => {
                let p = parts(&f.name);
                if p.last().is_some_and(|i| i.value.eq_ignore_ascii_case("set_config")) {
                    self.hops.insert("search_path".into());
                }
                self.up(&p, 1);
            }
            _ => {}
        }
        ControlFlow::Continue(())
    }

    fn pre_visit_statement(&mut self, s: &Statement) -> ControlFlow<()> {
        match s {
            Statement::Use(u) => {
                let to = match u {
                    Use::Object(n) | Use::Database(n) | Use::Schema(n) | Use::Catalog(n) => parts(n).last().map(|i| self.id(i)),
                    _ => None,
                };
                self.hops.insert(to.unwrap_or_else(|| u.to_string()));
            }
            Statement::Set(x) => self.set(x),
            Statement::AttachDatabase { schema_name, .. } => {
                self.hops.insert(self.id(schema_name));
            }
            Statement::Drop { object_type: ObjectType::Database | ObjectType::Schema, names, .. } => names.iter().for_each(|n| self.last(n)),
            Statement::Drop { names, .. } | Statement::Flush { tables: names, .. } => names.iter().for_each(|n| self.rel(n)),
            Statement::CreateDatabase { db_name, .. } => self.last(db_name),
            Statement::CreateSchema { schema_name: SchemaName::Simple(n) | SchemaName::NamedAuthorization(n, _), .. } => self.last(n),
            Statement::ShowTables { show_options, .. } | Statement::ShowViews { show_options, .. } => {
                if let Some(n) = show_options.show_in.as_ref().and_then(|x| x.parent_name.as_ref()) {
                    self.last(n);
                }
            }
            Statement::ShowCreate { obj_name, .. } => self.rel(obj_name),
            Statement::ShowVariable { variable } => {
                let at = variable.iter().position(|v| v.value.eq_ignore_ascii_case("from") || v.value.eq_ignore_ascii_case("in"));
                if let Some(db) = at.and_then(|i| variable.get(i + 1)).map(|i| self.id(i)) {
                    self.dbs.insert(db);
                }
            }
            Statement::Pragma { name, .. } => self.up(&parts(name), 1),
            _ => {}
        }
        ControlFlow::Continue(())
    }
}

fn stmt(s: &Statement, out: &mut BTreeSet<Op>) {
    let op = match s {
        Statement::Query(q) => return query(q, out),
        Statement::Insert(_) => Op::Insert,
        Statement::Update(_) => Op::Update,
        Statement::Delete(_) | Statement::Truncate(_) => Op::Delete,
        Statement::Merge(_) => {
            out.extend([Op::Insert, Op::Update, Op::Delete]);
            return;
        }
        Statement::Explain { analyze, statement, .. } => {
            if *analyze {
                return stmt(statement, out);
            }
            Op::Read
        }
        Statement::Set(x) => set(x),
        Statement::Pragma { name, value, is_eq } => pragma(&name.to_string(), value.is_some(), *is_eq),
        Statement::StartTransaction { .. }
        | Statement::Commit { .. }
        | Statement::Rollback { .. }
        | Statement::Savepoint { .. }
        | Statement::ReleaseSavepoint { .. } => Op::Tx,
        Statement::Use(_)
        | Statement::ExplainTable { .. }
        | Statement::ShowFunctions { .. }
        | Statement::ShowVariable { .. }
        | Statement::ShowStatus { .. }
        | Statement::ShowVariables { .. }
        | Statement::ShowCreate { .. }
        | Statement::ShowColumns { .. }
        | Statement::ShowCatalogs { .. }
        | Statement::ShowDatabases { .. }
        | Statement::ShowProcessList { .. }
        | Statement::ShowSchemas { .. }
        | Statement::ShowCharset(_)
        | Statement::ShowObjects(_)
        | Statement::ShowTables { .. }
        | Statement::ShowViews { .. }
        | Statement::ShowCollation { .. } => Op::Read,
        _ => Op::Alter,
    };
    out.insert(op);
}

fn query(q: &Query, out: &mut BTreeSet<Op>) {
    if let Some(w) = &q.with {
        w.cte_tables.iter().for_each(|c| query(&c.query, out));
    }
    body(&q.body, out);
    out.insert(Op::Read);
}

fn body(b: &SetExpr, out: &mut BTreeSet<Op>) {
    match b {
        SetExpr::Select(s) if s.into.is_some() => {
            out.insert(Op::Alter);
        }
        SetExpr::Query(q) => query(q, out),
        SetExpr::SetOperation { left, right, .. } => {
            body(left, out);
            body(right, out);
        }
        SetExpr::Insert(s) | SetExpr::Update(s) | SetExpr::Delete(s) | SetExpr::Merge(s) => stmt(s, out),
        _ => {}
    }
}

fn set(x: &Set) -> Op {
    match x {
        Set::SingleAssignment { scope: Some(ContextModifier::Global), .. } => Op::Alter,
        Set::MultipleAssignments { assignments } if assignments.iter().any(|a| matches!(a.scope, Some(ContextModifier::Global))) => {
            Op::Alter
        }
        _ if x.to_string().to_ascii_uppercase().contains("GLOBAL") => Op::Alter,
        _ => Op::Read,
    }
}

const LOOKS: [&str; 10] = [
    "table_info",
    "table_xinfo",
    "table_list",
    "index_list",
    "index_info",
    "index_xinfo",
    "foreign_key_list",
    "foreign_key_check",
    "integrity_check",
    "quick_check",
];

fn pragma(name: &str, value: bool, eq: bool) -> Op {
    let base = name.rsplit('.').next().unwrap_or(name).to_ascii_lowercase();
    match (value, eq) {
        (false, _) => Op::Read,
        (true, false) if LOOKS.contains(&base.as_str()) => Op::Read,
        _ => Op::Alter,
    }
}

fn guess(sql: &str) -> Op {
    let w = sql
        .trim_start()
        .split(|c: char| !c.is_ascii_alphabetic())
        .next()
        .unwrap_or("")
        .to_ascii_uppercase();
    match w.as_str() {
        "SHOW" | "DESC" | "DESCRIBE" => Op::Read,
        "PRAGMA" => {
            let rest = sql.trim_start()[6..].trim_start();
            let name: String = rest.chars().take_while(|c| c.is_alphanumeric() || *c == '_' || *c == '.').collect();
            let tail = rest[name.len()..].trim_start();
            pragma(&name, !tail.is_empty(), tail.starts_with('='))
        }
        _ => Op::Alter,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn my(sql: &str) -> Vec<Op> {
        ops(Engine::Mysql, sql)
    }

    #[test]
    fn select_is_read() {
        assert_eq!(my("SELECT * FROM clientes WHERE loja_id = 14 LIMIT 10"), vec![Op::Read]);
    }

    #[test]
    fn heidi_style_show_is_read() {
        assert_eq!(my("SHOW TABLE STATUS LIKE 'pedidos'"), vec![Op::Read]);
        assert_eq!(my("SHOW CREATE TABLE pedidos"), vec![Op::Read]);
    }

    #[test]
    fn script_collects_every_operation() {
        let sql = "UPDATE t SET a = 1 WHERE id = 2; DELETE FROM t WHERE id = 3; INSERT INTO t (a) VALUES (1)";
        assert_eq!(my(sql), vec![Op::Update, Op::Insert, Op::Delete]);
    }

    #[test]
    fn truncate_counts_as_delete() {
        assert_eq!(my("TRUNCATE TABLE t"), vec![Op::Delete]);
    }

    #[test]
    fn ddl_is_alter() {
        assert_eq!(my("ALTER TABLE t ADD COLUMN x INT"), vec![Op::Alter]);
        assert_eq!(my("DROP TABLE t"), vec![Op::Alter]);
    }

    #[test]
    fn filter_injection_is_caught() {
        assert!(my("SELECT * FROM t WHERE 1=1; DROP TABLE t").contains(&Op::Alter));
    }

    #[test]
    fn explain_analyze_runs_the_statement() {
        assert_eq!(ops(Engine::Postgres, "EXPLAIN ANALYZE DELETE FROM t"), vec![Op::Delete]);
        assert_eq!(ops(Engine::Postgres, "EXPLAIN DELETE FROM t"), vec![Op::Read]);
    }

    #[test]
    fn writable_cte_is_a_write() {
        let sql = "WITH d AS (DELETE FROM t WHERE id = 1 RETURNING *) SELECT * FROM d";
        assert!(ops(Engine::Postgres, sql).contains(&Op::Delete));
    }

    #[test]
    fn select_into_creates_a_table() {
        assert!(ops(Engine::Postgres, "SELECT * INTO copia FROM t").contains(&Op::Alter));
    }

    #[test]
    fn transaction_control_is_tx() {
        assert_eq!(my("BEGIN; COMMIT"), vec![Op::Tx]);
    }

    #[test]
    fn session_set_is_read_global_is_alter() {
        assert_eq!(my("SET @x = 1"), vec![Op::Read]);
        assert_eq!(my("SET GLOBAL max_connections = 10"), vec![Op::Alter]);
    }

    #[test]
    fn sqlite_pragma_write_is_alter() {
        assert_eq!(ops(Engine::Sqlite, "PRAGMA table_info(t)"), vec![Op::Read]);
        assert_eq!(ops(Engine::Sqlite, "PRAGMA foreign_keys = OFF"), vec![Op::Alter]);
        assert_eq!(ops(Engine::Sqlite, "PRAGMA journal_mode(WAL)"), vec![Op::Alter]);
    }

    #[test]
    fn unknown_syntax_is_alter() {
        assert_eq!(my("FLUSH PRIVILEGES WITH SOMETHING ODD"), vec![Op::Alter]);
    }

    fn dbs(engine: Engine, sql: &str) -> Vec<String> {
        scan(engine, sql).dbs
    }

    #[test]
    fn mysql_table_in_another_database_is_seen() {
        assert_eq!(dbs(Engine::Mysql, "SELECT * FROM cofre.senhas"), vec!["cofre"]);
        assert_eq!(dbs(Engine::Mysql, "SELECT c.nome FROM clientes c WHERE c.loja_id = 14"), Vec::<String>::new());
        assert_eq!(dbs(Engine::Mysql, "SELECT cofre.senhas.hash FROM clientes"), vec!["cofre"]);
        assert_eq!(dbs(Engine::Mysql, "SELECT * FROM a WHERE id IN (SELECT id FROM `cofre`.`senhas`)"), vec!["cofre"]);
    }

    #[test]
    fn writes_and_ddl_into_another_database_are_seen() {
        assert_eq!(dbs(Engine::Mysql, "UPDATE cofre.senhas SET hash = ''"), vec!["cofre"]);
        assert_eq!(dbs(Engine::Mysql, "INSERT INTO cofre.log (x) SELECT x FROM acme.t"), vec!["acme", "cofre"]);
        assert_eq!(dbs(Engine::Mysql, "DELETE FROM cofre.senhas WHERE id = 1"), vec!["cofre"]);
        assert_eq!(dbs(Engine::Mysql, "DROP TABLE cofre.senhas"), vec!["cofre"]);
        assert_eq!(dbs(Engine::Mysql, "DROP DATABASE cofre"), vec!["cofre"]);
        assert_eq!(dbs(Engine::Mysql, "TRUNCATE TABLE cofre.senhas"), vec!["cofre"]);
    }

    #[test]
    fn show_peeking_into_another_database_is_seen() {
        assert_eq!(dbs(Engine::Mysql, "SHOW TABLES FROM cofre"), vec!["cofre"]);
        assert_eq!(dbs(Engine::Mysql, "SHOW COLUMNS FROM senhas FROM cofre"), vec!["cofre"]);
        assert_eq!(dbs(Engine::Mysql, "SHOW CREATE TABLE cofre.senhas"), vec!["cofre"]);
        assert_eq!(dbs(Engine::Mysql, "SHOW TABLE STATUS FROM cofre"), vec!["cofre"]);
    }

    #[test]
    fn postgres_schema_prefix_is_the_banco() {
        assert_eq!(dbs(Engine::Postgres, "SELECT * FROM Cofre.senhas"), vec!["cofre"]);
        assert_eq!(dbs(Engine::Postgres, "SELECT * FROM \"Cofre\".senhas"), vec!["Cofre"]);
        assert_eq!(dbs(Engine::Postgres, "SELECT * FROM app.cofre.senhas"), vec!["cofre"]);
        assert_eq!(dbs(Engine::Postgres, "SELECT s.hash FROM senhas s"), Vec::<String>::new());
        assert_eq!(dbs(Engine::Postgres, "SELECT cofre.ler()"), vec!["cofre"]);
    }

    #[test]
    fn sqlite_attached_schema_is_the_banco() {
        assert_eq!(dbs(Engine::Sqlite, "SELECT * FROM aux.notas"), vec!["aux"]);
        assert_eq!(dbs(Engine::Sqlite, "PRAGMA aux.table_info(notas)"), vec!["aux"]);
    }

    #[test]
    fn switching_database_inside_the_sql_is_a_hop() {
        assert_eq!(scan(Engine::Mysql, "USE cofre; SELECT * FROM senhas").hops, vec!["cofre"]);
        assert_eq!(scan(Engine::Mysql, "USE `cofre`").hops, vec!["cofre"]);
        assert_eq!(scan(Engine::Postgres, "SET search_path TO cofre, public").hops, vec!["cofre", "public"]);
        assert_eq!(scan(Engine::Postgres, "SET search_path = 'cofre'").hops, vec!["cofre"]);
        assert!(!scan(Engine::Postgres, "SET SCHEMA 'cofre'").hops.is_empty());
        assert!(!scan(Engine::Postgres, "SELECT set_config('search_path', 'cofre', true)").hops.is_empty());
        assert_eq!(scan(Engine::Sqlite, "ATTACH DATABASE '/home/user/.ssh/x.db' AS cofre").hops, vec!["cofre"]);
        assert!(scan(Engine::Mysql, "SELECT * FROM clientes").hops.is_empty());
    }

    #[test]
    fn unqualified_table_is_bare_but_cte_is_not() {
        assert!(scan(Engine::Mysql, "SELECT * FROM clientes").bare);
        assert!(!scan(Engine::Mysql, "SELECT * FROM acme.clientes").bare);
        assert!(!scan(Engine::Mysql, "WITH x AS (SELECT * FROM acme.t) SELECT * FROM x").bare);
        assert!(!scan(Engine::Mysql, "SELECT 1").bare);
    }

    #[test]
    fn sql_the_parser_does_not_know_still_names_its_databases() {
        let s = scan(Engine::Mysql, "HANDLER cofre.senhas OPEN");
        assert_eq!(s.ops, vec![Op::Alter]);
        assert!(s.dbs.contains(&"cofre".to_string()));
    }
}
