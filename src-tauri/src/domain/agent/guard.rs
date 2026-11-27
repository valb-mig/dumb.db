use std::ops::ControlFlow;

use sqlparser::ast::{Expr, Query, SelectItem, SetExpr, Statement, visit_expressions};
use sqlparser::dialect::{Dialect, MySqlDialect, PostgreSqlDialect, SQLiteDialect};
use sqlparser::parser::Parser;

use crate::domain::engine::Engine;

fn dialect(e: Engine) -> Box<dyn Dialect> {
    match e {
        Engine::Mysql => Box::new(MySqlDialect {}),
        Engine::Postgres => Box::new(PostgreSqlDialect {}),
        Engine::Sqlite => Box::new(SQLiteDialect {}),
    }
}

fn name(e: &Expr) -> Option<&str> {
    match e {
        Expr::Identifier(i) => Some(&i.value),
        Expr::CompoundIdentifier(v) => v.last().map(|i| i.value.as_str()),
        _ => None,
    }
}

fn bare(q: &Query, out: &mut Vec<String>) {
    if let Some(w) = &q.with {
        w.cte_tables.iter().for_each(|c| bare(&c.query, out));
    }
    body(&q.body, out);
}

fn body(b: &SetExpr, out: &mut Vec<String>) {
    match b {
        SetExpr::Select(s) => {
            for it in &s.projection {
                let e = match it {
                    SelectItem::UnnamedExpr(e) | SelectItem::ExprWithAlias { expr: e, .. } => e,
                    _ => continue,
                };
                if let Some(n) = name(e) {
                    out.push(n.to_ascii_lowercase());
                }
            }
        }
        SetExpr::Query(q) => bare(q, out),
        SetExpr::SetOperation { left, right, .. } => {
            body(left, out);
            body(right, out);
        }
        _ => {}
    }
}

pub fn leak(engine: Engine, sql: &str, hidden: &[String]) -> Option<String> {
    if hidden.is_empty() {
        return None;
    }
    let Ok(stmts) = Parser::parse_sql(dialect(engine).as_ref(), sql) else {
        return hidden.iter().find(|h| sql.to_ascii_lowercase().contains(&h.to_ascii_lowercase())).cloned();
    };
    for s in &stmts {
        let mut all = Vec::new();
        let _ = visit_expressions(s, |e| {
            if let Some(n) = name(e) {
                all.push(n.to_ascii_lowercase());
            }
            ControlFlow::<()>::Continue(())
        });
        let mut plain = Vec::new();
        if let Statement::Query(q) = s {
            bare(q, &mut plain);
        }
        for h in hidden {
            let h = h.to_ascii_lowercase();
            if all.iter().filter(|n| **n == h).count() > plain.iter().filter(|n| **n == h).count() {
                return Some(h);
            }
        }
    }
    None
}

pub fn cap(engine: Engine, sql: &str, limit: u64) -> String {
    let Ok(stmts) = Parser::parse_sql(dialect(engine).as_ref(), sql) else { return sql.to_string() };
    match stmts.as_slice() {
        [Statement::Query(q)] if q.limit_clause.is_none() && q.fetch.is_none() => {
            format!("{} LIMIT {limit}", sql.trim().trim_end_matches(';').trim_end())
        }
        _ => sql.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hide() -> Vec<String> {
        vec!["cpfcnpj".into(), "contato".into()]
    }

    fn my(sql: &str) -> Option<String> {
        leak(Engine::Mysql, sql, &hide())
    }

    #[test]
    fn plain_select_of_sensitive_column_is_allowed_and_masked_later() {
        assert_eq!(my("SELECT id, cpfcnpj FROM clientes WHERE loja_id = 14"), None);
        assert_eq!(my("SELECT c.cpfcnpj AS doc FROM clientes c"), None);
        assert_eq!(my("SELECT * FROM clientes"), None);
    }

    #[test]
    fn filtering_by_sensitive_column_is_refused() {
        assert_eq!(my("SELECT id FROM clientes WHERE cpfcnpj LIKE '1111%'"), Some("cpfcnpj".into()));
    }

    #[test]
    fn ordering_joining_or_computing_on_it_is_refused() {
        assert!(my("SELECT id FROM clientes ORDER BY contato").is_some());
        assert!(my("SELECT a.x FROM a JOIN clientes c ON c.cpfcnpj = a.doc").is_some());
        assert!(my("SELECT SUBSTRING(cpfcnpj, 1, 3) FROM clientes").is_some());
        assert!(my("SELECT COUNT(*) FROM clientes GROUP BY cpfcnpj").is_some());
    }

    #[test]
    fn writes_cannot_probe_sensitive_values() {
        assert!(my("UPDATE clientes SET obs = 'x' WHERE cpfcnpj = '1'").is_some());
    }

    #[test]
    fn select_without_limit_gets_one() {
        assert_eq!(cap(Engine::Mysql, "SELECT * FROM pedidos;", 201), "SELECT * FROM pedidos LIMIT 201");
        assert_eq!(cap(Engine::Mysql, "SELECT * FROM t LIMIT 5", 201), "SELECT * FROM t LIMIT 5");
        assert_eq!(cap(Engine::Mysql, "SHOW TABLES", 201), "SHOW TABLES");
        assert_eq!(cap(Engine::Mysql, "SELECT 1; SELECT 2", 201), "SELECT 1; SELECT 2");
    }
}
