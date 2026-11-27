use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Cell {
    Null,
    Text(String),
    Bytes { hex: String },
}

impl Cell {
    pub fn bytes(b: &[u8]) -> Self {
        Cell::Bytes { hex: b.iter().map(|x| format!("{x:02x}")).collect() }
    }

    pub fn text(s: impl Into<String>) -> Self {
        Cell::Text(s.into())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Num,
    Text,
    Date,
    Bool,
    Bytes,
    Json,
}

impl Kind {
    pub fn of(ty: &str) -> Self {
        let t = ty.to_ascii_uppercase();
        let has = |xs: &[&str]| xs.iter().any(|x| t.contains(x));
        if has(&["BOOL"]) {
            Kind::Bool
        } else if has(&["BLOB", "BINARY", "BYTEA", "GEOMETRY", "POINT", "POLYGON", "LINESTRING"]) || t == "BIT" || t.starts_with("BIT(") {
            Kind::Bytes
        } else if has(&["DATE", "TIME", "YEAR", "INTERVAL"]) {
            Kind::Date
        } else if has(&["INT", "DEC", "NUMERIC", "FLOAT", "DOUBLE", "REAL", "SERIAL", "MONEY", "OID"]) {
            Kind::Num
        } else if has(&["JSON"]) {
            Kind::Json
        } else {
            Kind::Text
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn column_types_get_the_right_color() {
        assert_eq!(Kind::of("BIGINT UNSIGNED"), Kind::Num);
        assert_eq!(Kind::of("decimal(10,2)"), Kind::Num);
        assert_eq!(Kind::of("DATETIME"), Kind::Date);
        assert_eq!(Kind::of("interval"), Kind::Date);
        assert_eq!(Kind::of("VARBINARY"), Kind::Bytes);
        assert_eq!(Kind::of("BIT"), Kind::Bytes);
        assert_eq!(Kind::of("POINT"), Kind::Bytes);
        assert_eq!(Kind::of("jsonb"), Kind::Json);
        assert_eq!(Kind::of("VARCHAR(40)"), Kind::Text);
        assert_eq!(Kind::of("boolean"), Kind::Bool);
    }
}
