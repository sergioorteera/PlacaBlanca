use serde::{Serialize, Serializer};

/// Error que la capa nativa devuelve a la interfaz. Se serializa como texto en español.
#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("Error de base de datos: {0}")]
    Base(#[from] rusqlite::Error),
    #[error("Error de archivo o conexión: {0}")]
    Io(#[from] std::io::Error),
    #[error("Error de impresión: {0}")]
    Impresion(String),
    #[error("{0}")]
    Permiso(String),
    #[error("{0}")]
    Otro(String),
}

impl Serialize for Error {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.to_string())
    }
}

pub type Resultado<T> = Result<T, Error>;
