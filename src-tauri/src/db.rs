//! Acceso a SQLite. La capa nativa solo abre la base, aplica migraciones y ejecuta
//! las sentencias que arma TypeScript: toda la lógica de negocio vive en `src/core`.

use std::path::Path;
use std::sync::Mutex;

use rusqlite::types::{Value as SqlValor, ValueRef};
use rusqlite::{Connection, params_from_iter};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::error::{Error, Resultado};
use crate::permisos::{self, Decision, Modo, Rol};
use rusqlite::hooks::{AuthContext, Authorization};
use std::sync::Arc;

/// Migraciones embebidas en el ejecutable, en orden. Nunca se edita una ya publicada:
/// todo cambio va en un archivo nuevo con el siguiente número.
pub const MIGRACIONES: &[(&str, &str)] = &[
    (
        "0001_esquema_inicial",
        include_str!("../../migrations/0001_esquema_inicial.sql"),
    ),
    (
        "0002_datos_iniciales",
        include_str!("../../migrations/0002_datos_iniciales.sql"),
    ),
    (
        "0003_usuarios_y_configuracion",
        include_str!("../../migrations/0003_usuarios_y_configuracion.sql"),
    ),
];

pub struct Base {
    pub conexion: Mutex<Connection>,
}

/// Una sentencia con sus parámetros posicionales (`?`).
#[derive(Debug, Deserialize)]
pub struct Sentencia {
    pub sql: String,
    #[serde(default)]
    pub params: Vec<Value>,
}

/// Resultado de una sentencia: las filas que devolvió (si es SELECT o tiene RETURNING)
/// y cuántas filas cambió.
#[derive(Debug, Serialize)]
pub struct ResultadoSentencia {
    pub filas: Vec<Map<String, Value>>,
    pub cambios: u64,
}

#[derive(Debug, Serialize)]
pub struct EstadoBase {
    pub ruta: String,
    pub version_sqlite: String,
    pub migraciones: Vec<String>,
}

impl Base {
    /// Abre (o crea) la base en `ruta`, activa WAL y llaves foráneas y aplica las migraciones pendientes.
    pub fn abrir(ruta: &Path) -> Resultado<Self> {
        if let Some(carpeta) = ruta.parent() {
            std::fs::create_dir_all(carpeta)?;
        }
        let conexion = Connection::open(ruta)?;
        Self::preparar(conexion)
    }

    #[cfg(test)]
    pub fn en_memoria() -> Resultado<Self> {
        Self::preparar(Connection::open_in_memory()?)
    }

    fn preparar(mut conexion: Connection) -> Resultado<Self> {
        // Devuelve el modo resultante ("wal", o "memory" en pruebas).
        conexion.pragma_update_and_check(None, "journal_mode", "WAL", |_| Ok(()))?;
        conexion.pragma_update(None, "synchronous", "NORMAL")?;
        conexion.pragma_update(None, "foreign_keys", "ON")?;
        conexion.busy_timeout(std::time::Duration::from_secs(5))?;
        migrar(&mut conexion)?;
        Ok(Self {
            conexion: Mutex::new(conexion),
        })
    }

    pub(crate) fn con<T>(&self, f: impl FnOnce(&mut Connection) -> Resultado<T>) -> Resultado<T> {
        let mut guard = self
            .conexion
            .lock()
            .map_err(|_| Error::Otro("La conexión a la base quedó bloqueada".into()))?;
        f(&mut guard)
    }

    /// Solo lectura: una sentencia que escriba se rechaza.
    pub fn consultar(&self, sql: &str, params: &[Value]) -> Resultado<Vec<Map<String, Value>>> {
        self.con(|c| con_autorizador(c, Modo::Lectura, |c| Ok(ejecutar(c, sql, params)?.filas)))
    }

    /// Ejecuta todas las sentencias en una sola transacción: o quedan todas o ninguna.
    /// Cada sentencia pasa por el autorizador con el rol de quien tiene la sesión, y las
    /// filas de auditoría que agregue quedan a nombre de ese usuario.
    pub fn transaccion(
        &self,
        sentencias: &[Sentencia],
        rol: Rol,
        usuario_id: &str,
    ) -> Resultado<Vec<ResultadoSentencia>> {
        self.con(|c| {
            c.execute_batch("BEGIN IMMEDIATE")?;
            let resultado = (|| {
                let ultima_auditoria: i64 =
                    c.query_row("SELECT coalesce(max(rowid), 0) FROM auditoria", [], |f| {
                        f.get(0)
                    })?;
                let resultados = con_autorizador(c, Modo::Escritura(rol), |c| {
                    sentencias
                        .iter()
                        .map(|s| ejecutar(c, &s.sql, &s.params))
                        .collect::<Resultado<Vec<_>>>()
                })?;
                c.execute(
                    "UPDATE auditoria SET usuario_id = ?1 WHERE rowid > ?2",
                    rusqlite::params![usuario_id, ultima_auditoria],
                )?;
                Ok(resultados)
            })();
            match resultado {
                Ok(r) => {
                    c.execute_batch("COMMIT")?;
                    Ok(r)
                }
                Err(e) => {
                    let _ = c.execute_batch("ROLLBACK");
                    Err(e)
                }
            }
        })
    }

    pub fn estado(&self, ruta: &Path) -> Resultado<EstadoBase> {
        self.con(|c| {
            let mut stmt = c.prepare("SELECT nombre FROM schema_migraciones ORDER BY nombre")?;
            let migraciones = stmt
                .query_map([], |f| f.get::<_, String>(0))?
                .collect::<Result<Vec<_>, _>>()?;
            Ok(EstadoBase {
                ruta: ruta.display().to_string(),
                version_sqlite: rusqlite::version().to_string(),
                migraciones,
            })
        })
    }
}

fn migrar(c: &mut Connection) -> Resultado<()> {
    c.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migraciones (
           nombre TEXT PRIMARY KEY,
           aplicada_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
         );",
    )?;
    for (nombre, sql) in MIGRACIONES {
        let aplicada: bool = c.query_row(
            "SELECT EXISTS(SELECT 1 FROM schema_migraciones WHERE nombre = ?1)",
            [nombre],
            |f| f.get(0),
        )?;
        if aplicada {
            continue;
        }
        let tx = c.transaction()?;
        tx.execute_batch(sql)?;
        tx.execute(
            "INSERT INTO schema_migraciones (nombre) VALUES (?1)",
            [nombre],
        )?;
        tx.commit()?;
    }
    Ok(())
}

fn a_sql(v: &Value) -> Resultado<SqlValor> {
    Ok(match v {
        Value::Null => SqlValor::Null,
        Value::Bool(b) => SqlValor::Integer(i64::from(*b)),
        Value::Number(n) => match n.as_i64() {
            Some(i) => SqlValor::Integer(i),
            None => SqlValor::Real(n.as_f64().unwrap_or(f64::NAN)),
        },
        Value::String(s) => SqlValor::Text(s.clone()),
        // Arreglos y objetos se guardan como JSON en texto (por ejemplo detalle_cobro).
        otro => SqlValor::Text(otro.to_string()),
    })
}

fn a_json(v: ValueRef<'_>) -> Value {
    match v {
        ValueRef::Null => Value::Null,
        ValueRef::Integer(i) => Value::from(i),
        ValueRef::Real(f) => Value::from(f),
        ValueRef::Text(t) => Value::String(String::from_utf8_lossy(t).into_owned()),
        // Los blobs no se usan en el esquema; se devuelven como lista de bytes.
        ValueRef::Blob(b) => Value::from(b.to_vec()),
    }
}

/// Columnas que nunca salen de la capa nativa (el autorizador ya las devuelve en NULL).
const COLUMNAS_OCULTAS: &[&str] = &["hash_clave"];

/// Activa el autorizador de SQLite mientras corre `f` y lo quita al terminar.
/// Si SQLite niega una sentencia, se devuelve el motivo en español.
fn con_autorizador<T>(
    c: &mut Connection,
    modo: Modo,
    f: impl FnOnce(&Connection) -> Resultado<T>,
) -> Resultado<T> {
    let motivo: Arc<Mutex<Option<&'static str>>> = Arc::default();
    let motivo_hook = Arc::clone(&motivo);
    c.authorizer(Some(move |ctx: AuthContext<'_>| {
        match permisos::decidir(modo, &ctx.action) {
            Decision::Permitir => Authorization::Allow,
            Decision::Ocultar => Authorization::Ignore,
            Decision::Negar(m) => {
                if let Ok(mut g) = motivo_hook.lock() {
                    g.get_or_insert(m);
                }
                Authorization::Deny
            }
        }
    }))?;
    let resultado = f(c);
    c.authorizer(None::<fn(AuthContext<'_>) -> Authorization>)?;
    resultado.map_err(|e| match (e, motivo.lock().ok().and_then(|g| *g)) {
        (Error::Base(_), Some(m)) => Error::Permiso(m.into()),
        (e, _) => e,
    })
}

fn ejecutar(c: &Connection, sql: &str, params: &[Value]) -> Resultado<ResultadoSentencia> {
    let valores = params.iter().map(a_sql).collect::<Resultado<Vec<_>>>()?;
    let mut stmt = c.prepare(sql)?;
    let columnas: Vec<String> = stmt.column_names().map(|s| s.to_string()).collect();
    let mut filas = Vec::new();
    let mut rows = stmt.query(params_from_iter(valores))?;
    while let Some(fila) = rows.next()? {
        let mut obj = Map::with_capacity(columnas.len());
        for (i, nombre) in columnas.iter().enumerate() {
            if COLUMNAS_OCULTAS.contains(&nombre.as_str()) {
                continue;
            }
            obj.insert(nombre.clone(), a_json(fila.get_ref(i)?));
        }
        filas.push(obj);
    }
    drop(rows);
    let cambios = if stmt.readonly() { 0 } else { c.changes() };
    Ok(ResultadoSentencia { filas, cambios })
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use serde_json::json;

    fn s(sql: &str, params: Vec<Value>) -> Sentencia {
        Sentencia {
            sql: sql.into(),
            params,
        }
    }

    impl Base {
        fn transaccion_admin(&self, s: &[Sentencia]) -> Resultado<Vec<ResultadoSentencia>> {
            self.transaccion(s, Rol::Admin, "admin")
        }

        fn con_usuarios(self) -> Self {
            self.con(|c| {
                c.execute_batch(
                    "INSERT INTO usuarios (id, nombre, usuario, hash_clave, rol, creado_en) VALUES
                       ('admin', 'A', 'admin', 'secreto', 'admin', 'x'),
                       ('cajero', 'C', 'cajero', 'secreto', 'cajero', 'x');",
                )?;
                Ok(())
            })
            .unwrap();
            self
        }
    }

    #[test]
    fn consultar_no_escribe() {
        let base = Base::en_memoria().unwrap();
        let e = base
            .consultar("UPDATE parqueadero SET nombre = 'x'", &[])
            .unwrap_err();
        assert!(e.to_string().contains("solo pueden leer"));
        // Tampoco con RETURNING para disimular la escritura.
        assert!(
            base.consultar(
                "INSERT INTO clientes (id, nombre) VALUES ('c', 'x') RETURNING id",
                &[]
            )
            .is_err()
        );
    }

    #[test]
    fn nunca_devuelve_el_hash_de_la_clave() {
        let base = Base::en_memoria().unwrap();
        base.con(|c| {
            c.execute(
                "INSERT INTO usuarios (id, nombre, usuario, hash_clave, rol, creado_en) VALUES ('u', 'U', 'u', 'secreto', 'admin', 'x')",
                [],
            )?;
            Ok(())
        })
        .unwrap();
        let filas = base.consultar("SELECT * FROM usuarios", &[]).unwrap();
        assert!(filas[0].get("hash_clave").is_none());
        assert_eq!(filas[0]["usuario"], json!("u"));
    }

    #[test]
    fn cajero_no_puede_cambiar_tarifas_en_transaccion() {
        let base = Base::en_memoria().unwrap();
        let r = base.transaccion(
            &[s("UPDATE tarifas SET vigente_hasta = ?", vec![json!("x")])],
            Rol::Cajero,
            "cajero",
        );
        assert!(
            r.unwrap_err()
                .to_string()
                .contains("solo para el administrador")
        );
    }

    #[test]
    fn el_autorizador_ve_la_tabla_real_aunque_se_disfrace() {
        let base = Base::en_memoria().unwrap().con_usuarios();
        for sql in [
            "update main.usuarios set rol = 'admin'",
            r#"update "main"."usuarios" set rol = 'admin'"#,
            "update usuarios/**/set rol = 'admin'",
            "UPDATE main.tarifas SET vigente_hasta = 'x'",
            "with x as (select 1) update tarifas set vigente_hasta = 'x'",
        ] {
            let r = base.transaccion(&[s(sql, vec![])], Rol::Cajero, "cajero");
            assert!(matches!(r, Err(Error::Permiso(_))), "{sql}");
        }
        let rol: String = base
            .con(|c| {
                Ok(
                    c.query_row("SELECT rol FROM usuarios WHERE id = 'cajero'", [], |f| {
                        f.get(0)
                    })?,
                )
            })
            .unwrap();
        assert_eq!(rol, "cajero");
    }

    #[test]
    fn el_hash_no_sale_ni_con_alias_ni_con_funciones() {
        let base = Base::en_memoria().unwrap().con_usuarios();
        for sql in [
            "SELECT hash_clave AS h FROM usuarios",
            "SELECT substr(hash_clave, 1) AS h FROM usuarios",
            "SELECT (SELECT hash_clave FROM main.usuarios LIMIT 1) AS h",
        ] {
            let filas = base.consultar(sql, &[]).unwrap();
            assert!(filas.iter().all(|f| f["h"].is_null()), "{sql}");
        }
    }

    #[test]
    fn la_auditoria_solo_crece_y_queda_a_nombre_de_la_sesion() {
        let base = Base::en_memoria().unwrap().con_usuarios();
        base.transaccion(
            &[s(
                "INSERT INTO auditoria (id, fecha, accion, entidad, usuario_id) VALUES ('a1', 'x', 'falsa', 'x', 'admin')",
                vec![],
            )],
            Rol::Cajero,
            "cajero",
        )
        .unwrap();
        let autor: String = base
            .con(|c| {
                Ok(c.query_row(
                    "SELECT usuario_id FROM auditoria WHERE id = 'a1'",
                    [],
                    |f| f.get(0),
                )?)
            })
            .unwrap();
        assert_eq!(autor, "cajero");
        for rol in [Rol::Admin, Rol::Cajero] {
            let r = base.transaccion(
                &[s("UPDATE auditoria SET accion = 'x'", vec![])],
                rol,
                "admin",
            );
            assert!(
                r.unwrap_err()
                    .to_string()
                    .contains("auditoría no se puede modificar")
            );
        }
    }

    #[test]
    fn no_se_permiten_ddl_ni_pragmas_ni_borrar() {
        let base = Base::en_memoria().unwrap();
        for sql in [
            "DROP TABLE pagos",
            "PRAGMA foreign_keys = OFF",
            "DELETE FROM pagos",
            "CREATE TABLE x (a)",
            "ATTACH DATABASE 'otra.db' AS otra",
        ] {
            let r = base.transaccion(&[s(sql, vec![])], Rol::Admin, "admin");
            assert!(matches!(r, Err(Error::Permiso(_))), "{sql}");
        }
        assert!(matches!(
            base.consultar("PRAGMA foreign_keys = OFF", &[]),
            Err(Error::Permiso(_))
        ));
        let fk: i64 = base
            .con(|c| Ok(c.query_row("PRAGMA foreign_keys", [], |f| f.get(0))?))
            .unwrap();
        assert_eq!(fk, 1);
    }

    #[test]
    fn el_cajero_avanza_consecutivos() {
        let base = Base::en_memoria().unwrap();
        let r = base
            .transaccion(
                &[s(
                    "UPDATE consecutivos SET siguiente = siguiente + 1 WHERE nombre = 'tiquete' RETURNING siguiente",
                    vec![],
                )],
                Rol::Cajero,
                "cajero",
            )
            .unwrap();
        assert_eq!(r[0].filas[0]["siguiente"], json!(2));
    }

    #[test]
    fn aplica_migraciones_y_datos_iniciales() {
        let base = Base::en_memoria().unwrap();
        let filas = base
            .consultar("SELECT count(*) AS n FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'schema_migraciones'", &[])
            .unwrap();
        assert_eq!(filas[0]["n"], json!(19));
        let medios = base
            .consultar("SELECT nombre FROM medios_pago ORDER BY nombre", &[])
            .unwrap();
        assert_eq!(medios.len(), 4);
    }

    #[test]
    fn migrar_dos_veces_no_duplica() {
        let base = Base::en_memoria().unwrap();
        let mut c = base.conexion.lock().unwrap();
        migrar(&mut c).unwrap();
        let n: i64 = c
            .query_row("SELECT count(*) FROM parqueadero", [], |f| f.get(0))
            .unwrap();
        assert_eq!(n, 1);
    }

    #[test]
    fn llaves_foraneas_activas() {
        let base = Base::en_memoria().unwrap();
        let r = base.transaccion_admin(&[s(
            "INSERT INTO vehiculos (id, placa, tipo_vehiculo_id) VALUES (?, ?, ?)",
            vec![json!("v1"), json!("ABC123"), json!("no-existe")],
        )]);
        assert!(r.is_err());
    }

    #[test]
    fn transaccion_es_todo_o_nada() {
        let base = Base::en_memoria().unwrap();
        let r = base.transaccion_admin(&[
            s(
                "UPDATE consecutivos SET siguiente = siguiente + 1 WHERE nombre = ?",
                vec![json!("tiquete")],
            ),
            s("INSERT INTO tabla_que_no_existe VALUES (1)", vec![]),
        ]);
        assert!(r.is_err());
        let filas = base
            .consultar(
                "SELECT siguiente FROM consecutivos WHERE nombre = 'tiquete'",
                &[],
            )
            .unwrap();
        assert_eq!(filas[0]["siguiente"], json!(1));
    }

    #[test]
    fn devuelve_filas_de_returning_y_cambios() {
        let base = Base::en_memoria().unwrap();
        let r = base
            .transaccion_admin(&[s(
                "UPDATE consecutivos SET siguiente = siguiente + 1 WHERE nombre = ? RETURNING prefijo, siguiente - 1 AS numero",
                vec![json!("recibo")],
            )])
            .unwrap();
        assert_eq!(r[0].cambios, 1);
        assert_eq!(r[0].filas[0]["prefijo"], json!("R"));
        assert_eq!(r[0].filas[0]["numero"], json!(1));
    }
}
