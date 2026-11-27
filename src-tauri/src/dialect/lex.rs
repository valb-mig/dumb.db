use crate::domain::engine::Engine;

pub fn split(sql: &str, engine: Engine) -> Vec<String> {
    let b = sql.as_bytes();
    let my = engine == Engine::Mysql;
    let mut out = Vec::new();
    let mut start = 0;
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            q @ (b'\'' | b'"') => i = quoted(b, i, q, my),
            b'`' if my => i = quoted(b, i, b'`', false),
            b'-' if b.get(i + 1) == Some(&b'-') => i = line(b, i),
            b'#' if my => i = line(b, i),
            b'/' if b.get(i + 1) == Some(&b'*') => i = block(b, i),
            b'$' if engine == Engine::Postgres => i = dollar(sql, i),
            b';' => {
                push(&mut out, &sql[start..i]);
                i += 1;
                start = i;
            }
            _ => i += 1,
        }
    }
    push(&mut out, &sql[start..]);
    out
}

fn push(out: &mut Vec<String>, s: &str) {
    let t = s.trim();
    if !t.is_empty() {
        out.push(t.to_string());
    }
}

fn quoted(b: &[u8], mut i: usize, q: u8, backslash: bool) -> usize {
    i += 1;
    while i < b.len() {
        if backslash && b[i] == b'\\' {
            i += 2;
            continue;
        }
        if b[i] == q {
            if b.get(i + 1) == Some(&q) {
                i += 2;
                continue;
            }
            return i + 1;
        }
        i += 1;
    }
    i
}

fn line(b: &[u8], mut i: usize) -> usize {
    while i < b.len() && b[i] != b'\n' {
        i += 1;
    }
    i
}

fn block(b: &[u8], mut i: usize) -> usize {
    i += 2;
    while i + 1 < b.len() && !(b[i] == b'*' && b[i + 1] == b'/') {
        i += 1;
    }
    (i + 2).min(b.len())
}

fn dollar(sql: &str, i: usize) -> usize {
    let rest = &sql[i + 1..];
    let Some(end) = rest.find('$') else { return i + 1 };
    let tag = &rest[..end];
    if !tag.chars().all(|c| c.is_alphanumeric() || c == '_') {
        return i + 1;
    }
    let open = &sql[i..i + end + 2];
    let body = i + open.len();
    sql[body..].find(open).map(|p| body + p + open.len()).unwrap_or(sql.len())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn script_splits_into_statements() {
        let v = split("SELECT 1;\n  SELECT 2 ;\n\n", Engine::Mysql);
        assert_eq!(v, vec!["SELECT 1", "SELECT 2"]);
    }

    #[test]
    fn semicolon_inside_text_does_not_split() {
        let v = split("INSERT INTO t VALUES ('a;b', 'it''s; ok'); SELECT 1", Engine::Postgres);
        assert_eq!(v.len(), 2);
        assert!(v[0].ends_with("'it''s; ok')"));
    }

    #[test]
    fn mysql_escaped_quote_and_comments() {
        let v = split("SELECT 'a\\';b'; # x;y\nSELECT `c;d` -- z;w\n", Engine::Mysql);
        assert_eq!(v.len(), 2);
    }

    #[test]
    fn postgres_function_body_stays_whole() {
        let sql = "CREATE FUNCTION f() RETURNS int AS $body$ BEGIN RETURN 1; END; $body$ LANGUAGE plpgsql; SELECT f()";
        let v = split(sql, Engine::Postgres);
        assert_eq!(v.len(), 2);
        assert!(v[0].ends_with("plpgsql"));
    }

    #[test]
    fn block_comment_hides_semicolon() {
        assert_eq!(split("SELECT /* a; b */ 1", Engine::Sqlite).len(), 1);
    }
}
