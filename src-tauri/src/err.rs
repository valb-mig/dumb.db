use serde::{Serialize, Serializer};

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("{0}")]
    Db(#[from] sqlx::Error),
    #[error("{0}")]
    Denied(String),
    #[error("{0}")]
    Conflict(String),
    #[error("{0}")]
    Secret(String),
    #[error("conexão não encontrada: {0}")]
    NoConn(String),
    #[error("{0}")]
    Msg(String),
}

impl Error {
    pub fn kind(&self) -> &'static str {
        match self {
            Error::Db(_) => "db",
            Error::Denied(_) => "denied",
            Error::Conflict(_) => "conflict",
            Error::Secret(_) => "secret",
            Error::NoConn(_) => "noconn",
            Error::Msg(_) => "msg",
        }
    }
}

impl Serialize for Error {
    fn serialize<S: Serializer>(&self, s: S) -> std::result::Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let mut st = s.serialize_struct("Error", 2)?;
        st.serialize_field("kind", self.kind())?;
        st.serialize_field("message", &self.to_string())?;
        st.end()
    }
}

pub type Result<T> = std::result::Result<T, Error>;
