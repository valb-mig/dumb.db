use std::sync::Arc;

use serde::Deserialize;

use crate::dialect::Dialect;
use crate::domain::cell::{Cell, Kind};
use crate::domain::grid::Col;
use crate::domain::job::How;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Format {
    Csv,
    Tsv,
    Json,
    Md,
    Sql,
}

pub trait Fmt: Send {
    fn head(&mut self, cols: &[Col]) -> String;
    fn rows(&mut self, cols: &[Col], rows: &[Vec<Cell>]) -> String;
    fn tail(&mut self) -> String {
        String::new()
    }
}

impl Format {
    pub fn make(self, d: Arc<dyn Dialect>, into: String, head: bool) -> Box<dyn Fmt> {
        match self {
            Format::Csv => Box::new(Sep { ch: ',', head }),
            Format::Tsv => Box::new(Sep { ch: '\t', head }),
            Format::Json => Box::new(Json { n: 0 }),
            Format::Md => Box::new(Md),
            Format::Sql => Box::new(Sql { d, into }),
        }
    }
}

fn raw(c: &Cell) -> String {
    match c {
        Cell::Null => String::new(),
        Cell::Text(s) => s.clone(),
        Cell::Bytes { hex } => format!("0x{hex}"),
    }
}

struct Sep {
    ch: char,
    head: bool,
}

impl Sep {
    fn cell(&self, s: &str) -> String {
        if s.contains([self.ch, '"', '\n', '\r']) {
            format!("\"{}\"", s.replace('"', "\"\""))
        } else {
            s.to_string()
        }
    }

    fn line(&self, xs: impl Iterator<Item = String>) -> String {
        xs.map(|x| self.cell(&x)).collect::<Vec<_>>().join(&self.ch.to_string()) + "\n"
    }
}

impl Fmt for Sep {
    fn head(&mut self, cols: &[Col]) -> String {
        if self.head { self.line(cols.iter().map(|c| c.name.clone())) } else { String::new() }
    }

    fn rows(&mut self, _: &[Col], rows: &[Vec<Cell>]) -> String {
        rows.iter().map(|r| self.line(r.iter().map(raw))).collect()
    }
}

struct Json {
    n: u64,
}

fn quoted(s: &str) -> String {
    serde_json::to_string(s).unwrap_or_default()
}

fn number(s: &str) -> bool {
    let b = s.strip_prefix('-').unwrap_or(s);
    let (int, rest) = b.split_at(b.find(['.', 'e', 'E']).unwrap_or(b.len()));
    let int_ok = int == "0" || (!int.is_empty() && !int.starts_with('0') && int.bytes().all(|x| x.is_ascii_digit()));
    let (frac, exp) = rest.split_at(rest.find(['e', 'E']).unwrap_or(rest.len()));
    let frac_ok = frac.is_empty() || (frac.len() > 1 && frac[1..].bytes().all(|x| x.is_ascii_digit()));
    let e = exp.get(1..).unwrap_or("");
    let e = e.strip_prefix(['+', '-']).unwrap_or(e);
    let exp_ok = exp.is_empty() || (!e.is_empty() && e.bytes().all(|x| x.is_ascii_digit()));
    int_ok && frac_ok && exp_ok
}

fn value(c: &Cell, k: Kind) -> String {
    let Cell::Text(s) = c else {
        return if c == &Cell::Null { "null".into() } else { quoted(&raw(c)) };
    };
    match k {
        Kind::Num if number(s) => s.clone(),
        Kind::Bool => match s.to_ascii_lowercase().as_str() {
            "1" | "t" | "true" => "true".into(),
            "0" | "f" | "false" => "false".into(),
            _ => quoted(s),
        },
        Kind::Json if serde_json::from_str::<serde_json::Value>(s).is_ok() => s.clone(),
        _ => quoted(s),
    }
}

impl Fmt for Json {
    fn head(&mut self, _: &[Col]) -> String {
        "[".into()
    }

    fn rows(&mut self, cols: &[Col], rows: &[Vec<Cell>]) -> String {
        let mut out = String::new();
        for r in rows {
            out += if self.n == 0 { "\n  {" } else { ",\n  {" };
            out += &cols.iter().zip(r).map(|(c, v)| format!("{}: {}", quoted(&c.name), value(v, c.kind))).collect::<Vec<_>>().join(", ");
            out += "}";
            self.n += 1;
        }
        out
    }

    fn tail(&mut self) -> String {
        if self.n == 0 { "]\n".into() } else { "\n]\n".into() }
    }
}

struct Md;

fn md(s: &str) -> String {
    s.replace('\\', "\\\\").replace('|', "\\|").replace("\r\n", "<br>").replace(['\n', '\r'], "<br>")
}

impl Fmt for Md {
    fn head(&mut self, cols: &[Col]) -> String {
        let names = cols.iter().map(|c| md(&c.name)).collect::<Vec<_>>().join(" | ");
        let bar = cols.iter().map(|c| if c.kind == Kind::Num { "---:" } else { "---" }).collect::<Vec<_>>().join(" | ");
        format!("| {names} |\n| {bar} |\n")
    }

    fn rows(&mut self, _: &[Col], rows: &[Vec<Cell>]) -> String {
        rows.iter()
            .map(|r| format!("| {} |\n", r.iter().map(|c| if c == &Cell::Null { "NULL".into() } else { md(&raw(c)) }).collect::<Vec<_>>().join(" | ")))
            .collect()
    }
}

struct Sql {
    d: Arc<dyn Dialect>,
    into: String,
}

impl Fmt for Sql {
    fn head(&mut self, _: &[Col]) -> String {
        String::new()
    }

    fn rows(&mut self, cols: &[Col], rows: &[Vec<Cell>]) -> String {
        let names: Vec<String> = cols.iter().map(|c| c.name.clone()).collect();
        self.d.fill(&self.into, &names, rows, How::Insert, &[], 64).into_iter().map(|s| s + ";\n").collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::dialect::{Mysql, Pg};

    fn col(name: &str, kind: Kind) -> Col {
        Col { name: name.into(), ty: String::new(), kind, origin: None }
    }

    fn cols() -> Vec<Col> {
        vec![col("id", Kind::Num), col("nome", Kind::Text), col("ativo", Kind::Bool), col("foto", Kind::Bytes)]
    }

    fn rows() -> Vec<Vec<Cell>> {
        vec![
            vec![Cell::text("1"), Cell::text("Silva, \"Zé\""), Cell::text("1"), Cell::bytes(&[0xca, 0xfe])],
            vec![Cell::text("2"), Cell::Null, Cell::text("f"), Cell::Null],
        ]
    }

    fn out(f: Format, d: Arc<dyn Dialect>, head: bool) -> String {
        let (c, r) = (cols(), rows());
        let mut w = f.make(d, "`clientes`".into(), head);
        let mut s = w.head(&c);
        for part in r.chunks(1) {
            s += &w.rows(&c, part);
        }
        s + &w.tail()
    }

    fn my() -> Arc<dyn Dialect> {
        Arc::new(Mysql { backslash: true })
    }

    #[test]
    fn csv_quotes_values_with_comma_and_quotes_and_leaves_null_empty() {
        assert_eq!(out(Format::Csv, my(), true), "id,nome,ativo,foto\n1,\"Silva, \"\"Zé\"\"\",1,0xcafe\n2,,f,\n");
    }

    #[test]
    fn selection_copied_as_tsv_has_no_header_and_pastes_as_cells() {
        assert_eq!(out(Format::Tsv, my(), false), "1\t\"Silva, \"\"Zé\"\"\"\t1\t0xcafe\n2\t\tf\t\n");
    }

    #[test]
    fn json_keeps_numbers_booleans_and_null_typed_across_chunks() {
        let s = out(Format::Json, my(), true);
        let v: serde_json::Value = serde_json::from_str(&s).unwrap();
        assert_eq!(v[0]["id"], 1);
        assert_eq!(v[0]["nome"], "Silva, \"Zé\"");
        assert_eq!(v[0]["ativo"], true);
        assert_eq!(v[0]["foto"], "0xcafe");
        assert_eq!(v[1]["nome"], serde_json::Value::Null);
        assert_eq!(v[1]["ativo"], false);
    }

    #[test]
    fn json_of_empty_result_is_an_empty_list() {
        let mut w = Format::Json.make(my(), String::new(), true);
        let s = w.head(&cols()) + &w.tail();
        assert_eq!(serde_json::from_str::<serde_json::Value>(&s).unwrap(), serde_json::json!([]));
    }

    #[test]
    fn huge_or_odd_numbers_stay_exact_in_json() {
        assert_eq!(value(&Cell::text("18446744073709551615"), Kind::Num), "18446744073709551615");
        assert_eq!(value(&Cell::text("10.50"), Kind::Num), "10.50");
        assert_eq!(value(&Cell::text("007"), Kind::Num), "\"007\"");
        assert_eq!(value(&Cell::text("NaN"), Kind::Num), "\"NaN\"");
    }

    #[test]
    fn markdown_table_escapes_pipe_and_line_break() {
        let c = vec![col("id", Kind::Num), col("obs", Kind::Text)];
        let mut w = Format::Md.make(my(), String::new(), true);
        let s = w.head(&c) + &w.rows(&c, &[vec![Cell::text("1"), Cell::text("a|b\nc")], vec![Cell::text("2"), Cell::Null]]);
        assert_eq!(s, "| id | obs |\n| ---: | --- |\n| 1 | a\\|b<br>c |\n| 2 | NULL |\n");
    }

    #[test]
    fn insert_escapes_with_the_server_dialect() {
        let c = vec![col("nome", Kind::Text)];
        let r = vec![vec![Cell::text("O'Brien \\ x")]];
        let mut w = Format::Sql.make(my(), "`clientes`".into(), true);
        assert_eq!(w.rows(&c, &r), "INSERT INTO `clientes` (`nome`) VALUES ('O''Brien \\\\ x');\n");
        let mut w = Format::Sql.make(Arc::new(Pg), "\"clientes\"".into(), true);
        assert_eq!(w.rows(&c, &r), "INSERT INTO \"clientes\" (\"nome\") VALUES ('O''Brien \\ x');\n");
    }
}
