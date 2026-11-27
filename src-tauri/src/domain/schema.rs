use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Target {
    pub db: String,
    pub table: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Table {
    pub name: String,
    pub view: bool,
    pub rows: Option<i64>,
    pub size: Option<i64>,
    pub tx: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct Column {
    pub name: String,
    pub ty: String,
    pub null: bool,
    pub default: Option<String>,
    pub pk: bool,
    pub auto: bool,
    pub comment: Option<String>,
    pub opts: Vec<String>,
}

pub fn opts(ty: &str) -> Vec<String> {
    let Some(body) = ty.strip_prefix("enum(").or_else(|| ty.strip_prefix("ENUM(")).and_then(|b| b.strip_suffix(')')) else {
        return vec![];
    };
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut inside = false;
    let mut it = body.chars().peekable();
    while let Some(ch) = it.next() {
        match ch {
            '\'' if inside && it.peek() == Some(&'\'') => {
                cur.push('\'');
                it.next();
            }
            '\'' if inside => {
                out.push(std::mem::take(&mut cur));
                inside = false;
            }
            '\'' => inside = true,
            '\\' if inside => cur.extend(it.next()),
            _ if inside => cur.push(ch),
            _ => {}
        }
    }
    out
}

#[derive(Debug, Clone, Serialize)]
pub struct Index {
    pub name: String,
    pub cols: Vec<String>,
    pub unique: bool,
    pub primary: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct Fk {
    pub name: String,
    pub cols: Vec<String>,
    pub table: String,
    pub refs: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Shape {
    pub columns: Vec<Column>,
    pub indexes: Vec<Index>,
    pub fks: Vec<Fk>,
    pub ddl: String,
}

impl Shape {
    pub fn pk(&self) -> Vec<&str> {
        self.columns.iter().filter(|c| c.pk).map(|c| c.name.as_str()).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enum_column_offers_its_values_in_order() {
        assert_eq!(opts("enum('S','N')"), vec!["S", "N"]);
        assert_eq!(opts("enum('a,b','it''s','')"), vec!["a,b", "it's", ""]);
        assert!(opts("varchar(1)").is_empty());
        assert!(opts("set('a','b')").is_empty());
    }
}
