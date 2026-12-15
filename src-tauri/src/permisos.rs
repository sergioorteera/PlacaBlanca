//! Segunda línea de defensa: aunque la interfaz ya revisa permisos, la capa nativa
//! decide qué puede hacer cada sentencia antes de ejecutarla.
//!
//! La decisión la toma el autorizador de SQLite: al preparar una sentencia, SQLite informa
//! cada tabla y columna real que va a leer o escribir (incluso a través de vistas,
//! disparadores, alias o nombres como `main.usuarios`). Así no depende de interpretar
//! el texto del SQL.

use rusqlite::hooks::AuthAction;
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

/// Qué tipo de operación pidió la interfaz.
#[derive(Debug, Clone, Copy)]
pub enum Modo {
    /// `consultar`: solo lectura.
    Lectura,
    /// `transaccion`: lectura y escritura según el rol.
    Escritura(Rol),
    /// `transaccion_autorizada`: la clave del administrador autoriza anular y nada más. Solo
    /// cambia el estado de pagos, estadías y mensualidades, y agrega anulaciones y auditoría.
    Anulacion,
}

#[derive(Debug, PartialEq, Eq)]
pub enum Decision {
    Permitir,
    /// La columna se devuelve como NULL (se usa para el hash de las claves).
    Ocultar,
    Negar(&'static str),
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

pub const SOLO_LECTURA: &str = "Las consultas solo pueden leer datos";
pub const NADA_SE_BORRA: &str =
    "En PlacaBlanca nada se borra: los registros se anulan o se desactivan";
pub const SOLO_ADMIN_MSG: &str = "Esta acción es solo para el administrador";
pub const USUARIOS_MSG: &str = "Los usuarios solo se modifican desde las opciones de usuarios";
pub const AUDITORIA_MSG: &str = "La auditoría no se puede modificar";
pub const NO_PERMITIDA: &str = "La sentencia no está permitida desde la interfaz";
pub const SOLO_ANULAR: &str = "La autorización del administrador solo sirve para anular";

fn escribir_anulacion(tabla: &str, columna: Option<&str>) -> Decision {
    let permitido = match columna {
        None => matches!(tabla, "anulaciones" | "auditoria"),
        Some(c) => matches!(tabla, "pagos" | "estadias" | "suscripciones") && c == "estado",
    };
    if permitido {
        Decision::Permitir
    } else {
        Decision::Negar(SOLO_ANULAR)
    }
}

fn escribir(modo: Modo, tabla: &str, columna: Option<&str>) -> Decision {
    let rol = match modo {
        Modo::Lectura => return Decision::Negar(SOLO_LECTURA),
        Modo::Anulacion => return escribir_anulacion(tabla, columna),
        Modo::Escritura(rol) => rol,
    };
    if tabla == "usuarios" {
        return Decision::Negar(USUARIOS_MSG);
    }
    if tabla == "schema_migraciones" || tabla.starts_with("sqlite_") {
        return Decision::Negar(NO_PERMITIDA);
    }
    if tabla == "auditoria" {
        // Solo se agregan filas; el autor lo fija Rust al final de la transacción.
        return if columna.is_none() {
            Decision::Permitir
        } else {
            Decision::Negar(AUDITORIA_MSG)
        };
    }
    // Cualquier cajero avanza los consecutivos al emitir tiquetes y recibos,
    // pero solo el administrador cambia prefijos.
    if tabla == "consecutivos" && columna == Some("siguiente") {
        return Decision::Permitir;
    }
    if SOLO_ADMIN.contains(&tabla) && rol != Rol::Admin {
        return Decision::Negar(SOLO_ADMIN_MSG);
    }
    Decision::Permitir
}

pub fn decidir(modo: Modo, accion: &AuthAction<'_>) -> Decision {
    match accion {
        AuthAction::Select | AuthAction::Recursive | AuthAction::Function { .. } => {
            Decision::Permitir
        }
        AuthAction::Read {
            table_name,
            column_name,
        } => {
            if *table_name == "usuarios" && *column_name == "hash_clave" {
                Decision::Ocultar
            } else {
                Decision::Permitir
            }
        }
        AuthAction::Insert { table_name } => escribir(modo, table_name, None),
        AuthAction::Update {
            table_name,
            column_name,
        } => escribir(modo, table_name, Some(column_name)),
        AuthAction::Delete { .. } => Decision::Negar(match modo {
            Modo::Lectura => SOLO_LECTURA,
            Modo::Escritura(_) | Modo::Anulacion => NADA_SE_BORRA,
        }),
        // PRAGMA, ATTACH, CREATE, DROP, ALTER, BEGIN, SAVEPOINT...
        _ => Decision::Negar(NO_PERMITIDA),
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    const CAJERO: Modo = Modo::Escritura(Rol::Cajero);
    const ADMIN: Modo = Modo::Escritura(Rol::Admin);

    fn update<'a>(t: &'a str, c: &'a str) -> AuthAction<'a> {
        AuthAction::Update {
            table_name: t,
            column_name: c,
        }
    }

    #[test]
    fn cajero_no_cambia_configuracion() {
        assert_eq!(
            decidir(CAJERO, &update("tarifas", "vigente_hasta")),
            Decision::Negar(SOLO_ADMIN_MSG)
        );
        assert_eq!(
            decidir(ADMIN, &update("tarifas", "vigente_hasta")),
            Decision::Permitir
        );
    }

    #[test]
    fn cajero_opera_y_avanza_consecutivos() {
        let ins = AuthAction::Insert {
            table_name: "estadias",
        };
        assert_eq!(decidir(CAJERO, &ins), Decision::Permitir);
        assert_eq!(
            decidir(CAJERO, &update("consecutivos", "siguiente")),
            Decision::Permitir
        );
        assert_eq!(
            decidir(CAJERO, &update("consecutivos", "prefijo")),
            Decision::Negar(SOLO_ADMIN_MSG)
        );
    }

    #[test]
    fn nadie_borra_ni_toca_usuarios_ni_reescribe_auditoria() {
        for m in [CAJERO, ADMIN] {
            assert_eq!(
                decidir(
                    m,
                    &AuthAction::Delete {
                        table_name: "pagos"
                    }
                ),
                Decision::Negar(NADA_SE_BORRA)
            );
            assert_eq!(
                decidir(m, &update("usuarios", "rol")),
                Decision::Negar(USUARIOS_MSG)
            );
            assert_eq!(
                decidir(m, &update("auditoria", "accion")),
                Decision::Negar(AUDITORIA_MSG)
            );
            assert_eq!(
                decidir(
                    m,
                    &AuthAction::Insert {
                        table_name: "auditoria"
                    }
                ),
                Decision::Permitir
            );
        }
    }

    #[test]
    fn la_autorizacion_solo_sirve_para_anular() {
        let m = Modo::Anulacion;
        assert_eq!(decidir(m, &update("pagos", "estado")), Decision::Permitir);
        assert_eq!(
            decidir(m, &update("suscripciones", "estado")),
            Decision::Permitir
        );
        let ins = |t| AuthAction::Insert { table_name: t };
        assert_eq!(decidir(m, &ins("anulaciones")), Decision::Permitir);
        assert_eq!(decidir(m, &ins("auditoria")), Decision::Permitir);
        assert_eq!(
            decidir(m, &update("pagos", "valor")),
            Decision::Negar(SOLO_ANULAR)
        );
        assert_eq!(
            decidir(m, &update("tarifas", "valor")),
            Decision::Negar(SOLO_ANULAR)
        );
        assert_eq!(decidir(m, &ins("pagos")), Decision::Negar(SOLO_ANULAR));
        assert_eq!(
            decidir(m, &update("usuarios", "rol")),
            Decision::Negar(SOLO_ANULAR)
        );
    }

    #[test]
    fn lectura_no_escribe_y_oculta_el_hash() {
        assert_eq!(
            decidir(
                Modo::Lectura,
                &AuthAction::Insert {
                    table_name: "pagos"
                }
            ),
            Decision::Negar(SOLO_LECTURA)
        );
        let hash = AuthAction::Read {
            table_name: "usuarios",
            column_name: "hash_clave",
        };
        assert_eq!(decidir(Modo::Lectura, &hash), Decision::Ocultar);
        assert_eq!(decidir(CAJERO, &hash), Decision::Ocultar);
    }
}
