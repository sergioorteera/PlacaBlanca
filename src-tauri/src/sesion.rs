//! Usuarios, claves e inicio de sesión. Las claves solo existen en esta capa:
//! se guardan con Argon2 y el hash nunca sale hacia la interfaz.

use std::sync::Mutex;

use argon2::Argon2;
use argon2::password_hash::phc::PasswordHash;
use argon2::password_hash::{PasswordHasher, PasswordVerifier};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

use crate::db::Base;
use crate::error::{Error, Resultado};
use crate::permisos::Rol;

pub const LARGO_MINIMO_CLAVE: usize = 4;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Sesion {
    pub usuario_id: String,
    pub nombre: String,
    pub usuario: String,
    pub rol: Rol,
}

/// La sesión abierta en este equipo. Una sola a la vez.
#[derive(Default)]
pub struct EstadoSesion(pub Mutex<Option<Sesion>>);

impl EstadoSesion {
    pub fn actual(&self) -> Option<Sesion> {
        self.0.lock().ok().and_then(|s| s.clone())
    }

    pub fn exigir(&self) -> Resultado<Sesion> {
        self.actual()
            .ok_or_else(|| Error::Permiso("Debe iniciar sesión".into()))
    }

    pub fn exigir_admin(&self) -> Resultado<Sesion> {
        let s = self.exigir()?;
        if s.rol != Rol::Admin {
            return Err(Error::Permiso(
                "Esta acción es solo para el administrador".into(),
            ));
        }
        Ok(s)
    }

    pub fn fijar(&self, sesion: Option<Sesion>) {
        if let Ok(mut s) = self.0.lock() {
            *s = sesion;
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct NuevoUsuario {
    pub nombre: String,
    pub usuario: String,
    pub clave: String,
    pub rol: Rol,
}

#[derive(Debug, Deserialize)]
pub struct CambiosUsuario {
    pub id: String,
    pub nombre: String,
    pub rol: Rol,
    pub activo: bool,
}

pub fn ahora() -> String {
    chrono::Local::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, false)
}

fn nuevo_id() -> String {
    uuid::Uuid::now_v7().to_string()
}

fn hash(clave: &str) -> Resultado<String> {
    validar_clave(clave)?;
    Argon2::default()
        .hash_password(clave.as_bytes())
        .map(|h| h.to_string())
        .map_err(|e| Error::Otro(format!("No se pudo proteger la clave: {e}")))
}

fn verificar(clave: &str, hash: &str) -> bool {
    PasswordHash::new(hash)
        .map(|h| {
            Argon2::default()
                .verify_password(clave.as_bytes(), &h)
                .is_ok()
        })
        .unwrap_or(false)
}

fn hash_de_relleno() -> &'static str {
    static HASH: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    HASH.get_or_init(|| {
        Argon2::default()
            .hash_password(b"relleno-placablanca")
            .map(|h| h.to_string())
            .unwrap_or_default()
    })
}

fn validar_clave(clave: &str) -> Resultado<()> {
    if clave.chars().count() < LARGO_MINIMO_CLAVE {
        return Err(Error::Otro(format!(
            "La clave debe tener al menos {LARGO_MINIMO_CLAVE} caracteres"
        )));
    }
    Ok(())
}

fn normalizar_usuario(usuario: &str) -> Resultado<String> {
    let u = usuario.trim().to_lowercase();
    if u.len() < 3
        || !u
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_')
    {
        return Err(Error::Otro(
            "El usuario debe tener al menos 3 caracteres: letras, números, punto o guion bajo"
                .into(),
        ));
    }
    Ok(u)
}

fn validar_nombre(nombre: &str) -> Resultado<String> {
    let n = nombre.trim();
    if n.is_empty() {
        return Err(Error::Otro("Escriba el nombre de la persona".into()));
    }
    Ok(n.to_string())
}

fn auditar(
    c: &Connection,
    accion: &str,
    entidad_id: Option<&str>,
    datos: serde_json::Value,
    usuario_id: Option<&str>,
) -> Resultado<()> {
    c.execute(
        "INSERT INTO auditoria (id, fecha, accion, entidad, entidad_id, datos, usuario_id)
         VALUES (?1, ?2, ?3, 'usuarios', ?4, ?5, ?6)",
        params![
            nuevo_id(),
            ahora(),
            accion,
            entidad_id,
            datos.to_string(),
            usuario_id
        ],
    )?;
    Ok(())
}

/// Auditoría de acciones de la capa nativa que no son de usuarios (copias de seguridad).
/// Si el usuario no existe (se restauró una copia anterior a él) queda sin autor.
pub fn auditar_accion(
    base: &Base,
    accion: &str,
    sesion: &Sesion,
    datos: serde_json::Value,
) -> Resultado<()> {
    base.con(|c| {
        c.execute(
            "INSERT INTO auditoria (id, fecha, accion, entidad, entidad_id, datos, usuario_id)
             VALUES (?1, ?2, ?3, 'copias', NULL, ?4, (SELECT id FROM usuarios WHERE id = ?5))",
            params![
                nuevo_id(),
                ahora(),
                accion,
                datos.to_string(),
                sesion.usuario_id
            ],
        )?;
        Ok(())
    })
}

fn admins_activos(c: &Connection) -> Resultado<i64> {
    Ok(c.query_row(
        "SELECT count(*) FROM usuarios WHERE rol = 'admin' AND activo = 1",
        [],
        |f| f.get(0),
    )?)
}

pub fn hay_usuarios(base: &Base) -> Resultado<bool> {
    base.con(|c| Ok(c.query_row("SELECT EXISTS(SELECT 1 FROM usuarios)", [], |f| f.get(0))?))
}

fn insertar(c: &Connection, n: &NuevoUsuario) -> Resultado<Sesion> {
    let nombre = validar_nombre(&n.nombre)?;
    let usuario = normalizar_usuario(&n.usuario)?;
    let hash = hash(&n.clave)?;
    let id = nuevo_id();
    c.execute(
        "INSERT INTO usuarios (id, nombre, usuario, hash_clave, rol, activo, creado_en)
         VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6)",
        params![id, nombre, usuario, hash, n.rol.como_texto(), ahora()],
    )
    .map_err(|e| match e {
        rusqlite::Error::SqliteFailure(f, _)
            if f.code == rusqlite::ErrorCode::ConstraintViolation =>
        {
            Error::Otro(format!("Ya existe el usuario {usuario}"))
        }
        otro => otro.into(),
    })?;
    Ok(Sesion {
        usuario_id: id,
        nombre,
        usuario,
        rol: n.rol,
    })
}

/// Solo funciona en una instalación nueva, cuando todavía no hay ningún usuario.
pub fn crear_primer_admin(base: &Base, mut n: NuevoUsuario) -> Resultado<Sesion> {
    n.rol = Rol::Admin;
    base.con(|c| {
        let tx = c.transaction()?;
        let existe: bool =
            tx.query_row("SELECT EXISTS(SELECT 1 FROM usuarios)", [], |f| f.get(0))?;
        if existe {
            return Err(Error::Permiso(
                "Ya existe un administrador. Inicie sesión con él".into(),
            ));
        }
        let s = insertar(&tx, &n)?;
        auditar(
            &tx,
            "crear_primer_admin",
            Some(&s.usuario_id),
            serde_json::json!({ "usuario": s.usuario }),
            Some(&s.usuario_id),
        )?;
        tx.commit()?;
        Ok(s)
    })
}

/// Verifica usuario y clave de un usuario activo. Deja en auditoría el intento fallido con
/// la acción `fallo`. No cambia la sesión abierta.
fn verificar_credenciales(
    c: &Connection,
    usuario: &str,
    clave: &str,
    fallo: &str,
) -> Resultado<Sesion> {
    let usuario = usuario.trim().to_lowercase();
    let fila = c
        .query_row(
            "SELECT id, nombre, usuario, hash_clave, rol FROM usuarios WHERE usuario = ?1 AND activo = 1",
            [&usuario],
            |f| {
                Ok((
                    f.get::<_, String>(0)?,
                    f.get::<_, String>(1)?,
                    f.get::<_, String>(2)?,
                    f.get::<_, String>(3)?,
                    f.get::<_, String>(4)?,
                ))
            },
        )
        .optional()?;
    // Mismo mensaje si el usuario no existe o la clave está mal: no se revela cuál falló.
    let incorrecto = || Error::Permiso(CREDENCIALES_INCORRECTAS.into());
    let Some((id, nombre, usuario, hash, rol)) = fila else {
        // Se verifica contra un hash de relleno para tardar lo mismo que con un usuario real
        // y no revelar cuáles usuarios existen.
        let _ = verificar(clave, hash_de_relleno());
        auditar(
            c,
            fallo,
            None,
            serde_json::json!({ "usuario": usuario }),
            None,
        )?;
        return Err(incorrecto());
    };
    if !verificar(clave, &hash) {
        auditar(c, fallo, Some(&id), serde_json::json!({}), None)?;
        return Err(incorrecto());
    }
    Ok(Sesion {
        usuario_id: id,
        nombre,
        usuario,
        rol: Rol::desde_texto(&rol)?,
    })
}

pub fn iniciar_sesion(base: &Base, usuario: &str, clave: &str) -> Resultado<Sesion> {
    base.con(|c| {
        let s = verificar_credenciales(c, usuario, clave, "inicio_fallido")?;
        auditar(
            c,
            "iniciar_sesion",
            Some(&s.usuario_id),
            serde_json::json!({}),
            Some(&s.usuario_id),
        )?;
        Ok(s)
    })
}

const CREDENCIALES_INCORRECTAS: &str = "Usuario o clave incorrectos";

/// Un administrador autoriza con su usuario y clave una acción que pidió quien tiene la
/// sesión (por ejemplo, una anulación en la caja de un cajero). Devuelve al administrador.
pub fn autorizar_admin(
    base: &Base,
    solicitante: &Sesion,
    usuario: &str,
    clave: &str,
) -> Resultado<Sesion> {
    base.con(|c| {
        let admin = verificar_credenciales(c, usuario, clave, "autorizacion_fallida")?;
        if admin.rol != Rol::Admin {
            auditar(
                c,
                "autorizacion_fallida",
                Some(&admin.usuario_id),
                serde_json::json!({ "motivo": "no es administrador" }),
                Some(&solicitante.usuario_id),
            )?;
            // El mismo mensaje que una clave equivocada: no revela si la clave del otro es correcta.
            return Err(Error::Permiso(CREDENCIALES_INCORRECTAS.into()));
        }
        auditar(
            c,
            "autorizar",
            Some(&admin.usuario_id),
            serde_json::json!({ "solicitante": solicitante.usuario_id }),
            Some(&admin.usuario_id),
        )?;
        Ok(admin)
    })
}

pub fn crear_usuario(base: &Base, admin: &Sesion, n: NuevoUsuario) -> Resultado<Sesion> {
    base.con(|c| {
        let tx = c.transaction()?;
        let s = insertar(&tx, &n)?;
        auditar(
            &tx,
            "crear_usuario",
            Some(&s.usuario_id),
            serde_json::json!({ "usuario": s.usuario, "rol": s.rol }),
            Some(&admin.usuario_id),
        )?;
        tx.commit()?;
        Ok(s)
    })
}

pub fn actualizar_usuario(base: &Base, admin: &Sesion, cambios: CambiosUsuario) -> Resultado<()> {
    let nombre = validar_nombre(&cambios.nombre)?;
    base.con(|c| {
        let tx = c.transaction()?;
        let actual: Option<(String, bool)> = tx
            .query_row(
                "SELECT rol, activo FROM usuarios WHERE id = ?1",
                [&cambios.id],
                |f| Ok((f.get(0)?, f.get(1)?)),
            )
            .optional()?;
        let (rol_actual, activo_actual) =
            actual.ok_or_else(|| Error::Otro("El usuario no existe".into()))?;
        let pierde_admin = rol_actual == "admin"
            && activo_actual
            && (cambios.rol != Rol::Admin || !cambios.activo);
        if pierde_admin && cambios.id == admin.usuario_id {
            return Err(Error::Otro(
                "No puede quitarse a sí mismo el rol de administrador ni desactivarse".into(),
            ));
        }
        if pierde_admin && admins_activos(&tx)? <= 1 {
            return Err(Error::Otro(
                "Debe quedar al menos un administrador activo".into(),
            ));
        }
        tx.execute(
            "UPDATE usuarios SET nombre = ?1, rol = ?2, activo = ?3 WHERE id = ?4",
            params![nombre, cambios.rol.como_texto(), cambios.activo, cambios.id],
        )?;
        auditar(
            &tx,
            "actualizar_usuario",
            Some(&cambios.id),
            serde_json::json!({ "nombre": nombre, "rol": cambios.rol, "activo": cambios.activo }),
            Some(&admin.usuario_id),
        )?;
        tx.commit()?;
        Ok(())
    })
}

/// Un usuario cambia su propia clave (pide la actual) o un administrador restablece la de otro.
pub fn cambiar_clave(
    base: &Base,
    quien: &Sesion,
    usuario_id: &str,
    clave_actual: Option<&str>,
    clave_nueva: &str,
) -> Resultado<()> {
    let propia = quien.usuario_id == usuario_id;
    if !propia && quien.rol != Rol::Admin {
        return Err(Error::Permiso(
            "Solo el administrador puede cambiar la clave de otro usuario".into(),
        ));
    }
    let nuevo_hash = hash(clave_nueva)?;
    base.con(|c| {
        let tx = c.transaction()?;
        if propia {
            let hash_actual: String = tx.query_row(
                "SELECT hash_clave FROM usuarios WHERE id = ?1",
                [usuario_id],
                |f| f.get(0),
            )?;
            if !verificar(clave_actual.unwrap_or(""), &hash_actual) {
                return Err(Error::Permiso("La clave actual no es correcta".into()));
            }
        }
        let n = tx.execute(
            "UPDATE usuarios SET hash_clave = ?1 WHERE id = ?2",
            params![nuevo_hash, usuario_id],
        )?;
        if n == 0 {
            return Err(Error::Otro("El usuario no existe".into()));
        }
        auditar(
            &tx,
            if propia {
                "cambiar_clave"
            } else {
                "restablecer_clave"
            },
            Some(usuario_id),
            serde_json::json!({}),
            Some(&quien.usuario_id),
        )?;
        tx.commit()?;
        Ok(())
    })
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn nuevo(usuario: &str, rol: Rol) -> NuevoUsuario {
        NuevoUsuario {
            nombre: format!("Persona {usuario}"),
            usuario: usuario.into(),
            clave: "clave123".into(),
            rol,
        }
    }

    fn base_con_admin() -> (Base, Sesion) {
        let base = Base::en_memoria().unwrap();
        let admin = crear_primer_admin(&base, nuevo("admin", Rol::Cajero)).unwrap();
        (base, admin)
    }

    #[test]
    fn primer_admin_solo_una_vez_y_siempre_admin() {
        let (base, admin) = base_con_admin();
        assert_eq!(admin.rol, Rol::Admin);
        assert!(hay_usuarios(&base).unwrap());
        assert!(crear_primer_admin(&base, nuevo("otro", Rol::Admin)).is_err());
    }

    #[test]
    fn la_clave_se_guarda_con_argon2() {
        let (base, _) = base_con_admin();
        let hash: String = base
            .con(|c| Ok(c.query_row("SELECT hash_clave FROM usuarios", [], |f| f.get(0))?))
            .unwrap();
        assert!(hash.starts_with("$argon2id$"));
        assert!(!hash.contains("clave123"));
    }

    #[test]
    fn inicia_sesion_sin_importar_mayusculas_del_usuario() {
        let (base, _) = base_con_admin();
        let s = iniciar_sesion(&base, " ADMIN ", "clave123").unwrap();
        assert_eq!(s.usuario, "admin");
        let e = iniciar_sesion(&base, "admin", "mala").unwrap_err();
        assert_eq!(e.to_string(), "Usuario o clave incorrectos");
        let e = iniciar_sesion(&base, "nadie", "clave123").unwrap_err();
        assert_eq!(e.to_string(), "Usuario o clave incorrectos");
    }

    #[test]
    fn usuario_inactivo_no_entra() {
        let (base, admin) = base_con_admin();
        let cajero = crear_usuario(&base, &admin, nuevo("caja1", Rol::Cajero)).unwrap();
        actualizar_usuario(
            &base,
            &admin,
            CambiosUsuario {
                id: cajero.usuario_id,
                nombre: "Caja".into(),
                rol: Rol::Cajero,
                activo: false,
            },
        )
        .unwrap();
        assert!(iniciar_sesion(&base, "caja1", "clave123").is_err());
    }

    #[test]
    fn no_permite_usuarios_repetidos_ni_claves_cortas() {
        let (base, admin) = base_con_admin();
        let e = crear_usuario(&base, &admin, nuevo("Admin", Rol::Cajero)).unwrap_err();
        assert!(e.to_string().contains("Ya existe"));
        let mut corta = nuevo("caja2", Rol::Cajero);
        corta.clave = "123".into();
        assert!(crear_usuario(&base, &admin, corta).is_err());
    }

    #[test]
    fn siempre_queda_un_admin_activo() {
        let (base, admin) = base_con_admin();
        let quitarse = CambiosUsuario {
            id: admin.usuario_id.clone(),
            nombre: "Yo".into(),
            rol: Rol::Cajero,
            activo: true,
        };
        assert!(actualizar_usuario(&base, &admin, quitarse).is_err());

        // Con otro admin activo, sí se puede degradar al segundo.
        let otro = crear_usuario(&base, &admin, nuevo("admin2", Rol::Admin)).unwrap();
        actualizar_usuario(
            &base,
            &admin,
            CambiosUsuario {
                id: otro.usuario_id.clone(),
                nombre: "Otro".into(),
                rol: Rol::Cajero,
                activo: true,
            },
        )
        .unwrap();
    }

    #[test]
    fn cambio_de_clave_propia_y_restablecimiento() {
        let (base, admin) = base_con_admin();
        let cajero = crear_usuario(&base, &admin, nuevo("caja1", Rol::Cajero)).unwrap();

        // El cajero necesita su clave actual.
        assert!(cambiar_clave(&base, &cajero, &cajero.usuario_id, Some("mala"), "nueva1").is_err());
        cambiar_clave(
            &base,
            &cajero,
            &cajero.usuario_id,
            Some("clave123"),
            "nueva1",
        )
        .unwrap();
        assert!(iniciar_sesion(&base, "caja1", "nueva1").is_ok());

        // El cajero no puede cambiar la de otro.
        assert!(cambiar_clave(&base, &cajero, &admin.usuario_id, None, "hackeo1").is_err());

        // El admin restablece sin la clave actual.
        cambiar_clave(&base, &admin, &cajero.usuario_id, None, "olvide1").unwrap();
        assert!(iniciar_sesion(&base, "caja1", "olvide1").is_ok());
    }

    #[test]
    fn todo_queda_en_auditoria() {
        let (base, admin) = base_con_admin();
        let _ = iniciar_sesion(&base, "admin", "mala");
        let _ = iniciar_sesion(&base, "no_existe", "mala");
        crear_usuario(&base, &admin, nuevo("caja1", Rol::Cajero)).unwrap();
        let acciones: Vec<String> = base
            .con(|c| {
                let mut st = c.prepare("SELECT accion FROM auditoria ORDER BY rowid")?;
                let v = st
                    .query_map([], |f| f.get(0))?
                    .collect::<Result<Vec<String>, _>>()?;
                Ok(v)
            })
            .unwrap();
        assert_eq!(
            acciones,
            vec![
                "crear_primer_admin",
                "inicio_fallido",
                "inicio_fallido",
                "crear_usuario"
            ]
        );
    }

    #[test]
    fn solo_un_administrador_autoriza_y_queda_en_auditoria() {
        let (base, admin) = base_con_admin();
        let cajero = crear_usuario(&base, &admin, nuevo("caja", Rol::Cajero)).unwrap();
        let e = autorizar_admin(&base, &cajero, "caja", "clave123").unwrap_err();
        assert!(e.to_string().contains("incorrectos"), "{e}");
        assert!(autorizar_admin(&base, &cajero, "admin", "mala").is_err());
        let a = autorizar_admin(&base, &cajero, "ADMIN", "clave123").unwrap();
        assert_eq!(a.usuario_id, admin.usuario_id);
        let (autorizadas, fallidas): (i64, i64) = base
            .con(|c| {
                Ok(c.query_row(
                    "SELECT sum(accion = 'autorizar'), sum(accion = 'autorizacion_fallida') FROM auditoria",
                    [],
                    |f| Ok((f.get(0)?, f.get(1)?)),
                )?)
            })
            .unwrap();
        assert_eq!((autorizadas, fallidas), (1, 2));
    }
}
