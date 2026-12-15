//! Segunda línea de defensa: aunque la interfaz ya revisa permisos, la capa nativa
//! revisa cada escritura antes de ejecutarla. Así un error en TypeScript (o alguien
//! manipulando la interfaz) no puede saltarse los roles.

use serde::{Deserialize, Serialize};

use crate::error::{Error, Resultado};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Rol {
    Admin,
    Cajero,
}

impl Rol {
    pub fn como_texto(self) -> &'static str {
        match self {
            Rol::Admin => "admin",
            Rol::Cajero => "cajero",
        }
    }

    pub fn desde_texto(s: &str) -> Resultado<Self> {
        match s {
            "admin" => Ok(Rol::Admin),
            "cajero" => Ok(Rol::Cajero),
            otro => Err(Error::Otro(format!("Rol desconocido: {otro}"))),
        }
    }
}

/// Tablas de configuración y control: solo el administrador las modifica.
const SOLO_ADMIN: &[&str] = &[
    "parqueadero",
    "tipos_vehiculo",
    "tarifas",
    "planes_mensualidad",
    "medios_pago",
    "consecutivos",
    "categorias_gasto",
    "anulaciones",
];

/// Tablas que nunca se escriben con SQL desde la interfaz.
/// `usuarios` solo cambia con los comandos de sesión, que manejan el hash de la clave.
const PROTEGIDAS: &[&str] = &["usuarios", "schema_migraciones"];

/// Extrae (verbo, tabla) de una sentencia de escritura generada por Kysely.
/// Devuelve None si no es un INSERT/UPDATE/DELETE reconocible.
fn destino(sql: &str) -> Option<(String, String)> {
    let palabras: Vec<String> = sql
        .split_whitespace()
        .map(|p| {
            p.trim_matches(|c| c == '"' || c == '`' || c == '[' || c == ']')
                .to_lowercase()
        })
        .collect();
    let mut i = 0;
    // Un WITH inicial no se reconoce y por lo tanto se rechaza.
    let verbo = palabras.get(i)?.clone();
    i += 1;
    match verbo.as_str() {
        "insert" | "replace" => {
            if palabras.get(i).map(String::as_str) == Some("or") {
                i += 2;
            }
            if palabras.get(i).map(String::as_str) != Some("into") {
                return None;
            }
            i += 1;
        }
        "update" => {
            if palabras.get(i).map(String::as_str) == Some("or") {
                i += 2;
            }
        }
        "delete" => {
            if palabras.get(i).map(String::as_str) != Some("from") {
                return None;
            }
            i += 1;
        }
        _ => return None,
    }
    // La tabla puede venir pegada a "(" en un INSERT: "tabla(".
    let tabla = palabras
        .get(i)?
        .split('(')
        .next()?
        .trim_matches('"')
        .to_string();
    Some((verbo, tabla))
}

/// Verifica que el rol pueda ejecutar una sentencia de escritura.
pub fn verificar_escritura(sql: &str, rol: Rol) -> Resultado<()> {
    let (verbo, tabla) = destino(sql)
        .ok_or_else(|| Error::Permiso("La sentencia no está permitida desde la interfaz".into()))?;
    if verbo == "delete" {
        return Err(Error::Permiso(
            "En PlacaBlanca nada se borra: los registros se anulan o se desactivan".into(),
        ));
    }
    if PROTEGIDAS.contains(&tabla.as_str()) {
        return Err(Error::Permiso(format!(
            "La tabla {tabla} solo se modifica desde las opciones de usuarios"
        )));
    }
    if SOLO_ADMIN.contains(&tabla.as_str()) && rol != Rol::Admin {
        return Err(Error::Permiso(
            "Esta acción es solo para el administrador".into(),
        ));
    }
    Ok(())
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn reconoce_sentencias_de_kysely() {
        assert_eq!(
            destino(r#"insert into "tarifas" ("id", "valor") values (?, ?)"#),
            Some(("insert".into(), "tarifas".into()))
        );
        assert_eq!(
            destino(r#"update "parqueadero" set "nombre" = ? where "id" = ?"#),
            Some(("update".into(), "parqueadero".into()))
        );
        assert_eq!(
            destino(r#"INSERT OR IGNORE INTO auditoria(id) VALUES (?)"#),
            Some(("insert".into(), "auditoria".into()))
        );
        assert_eq!(destino("drop table pagos"), None);
    }

    #[test]
    fn cajero_no_cambia_configuracion() {
        let sql = r#"update "tarifas" set "vigente_hasta" = ?"#;
        assert!(verificar_escritura(sql, Rol::Cajero).is_err());
        assert!(verificar_escritura(sql, Rol::Admin).is_ok());
    }

    #[test]
    fn cajero_si_registra_operacion() {
        let sql = r#"insert into "estadias" ("id") values (?)"#;
        assert!(verificar_escritura(sql, Rol::Cajero).is_ok());
    }

    #[test]
    fn nadie_borra_ni_toca_usuarios_ni_ddl() {
        for rol in [Rol::Admin, Rol::Cajero] {
            assert!(verificar_escritura(r#"delete from "pagos""#, rol).is_err());
            assert!(verificar_escritura(r#"update "usuarios" set "rol" = 'admin'"#, rol).is_err());
            assert!(verificar_escritura("drop table pagos", rol).is_err());
            assert!(verificar_escritura("pragma foreign_keys = off", rol).is_err());
        }
    }
}
