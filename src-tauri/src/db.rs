//! Acceso a SQLite. La capa nativa solo abre la base, aplica migraciones y ejecuta
//! las sentencias que arma TypeScript: toda la lógica de negocio vive en `src/core`.

use std::path::Path;
use std::sync::Mutex;

use rusqlite::functions::FunctionFlags;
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
    (
        "0004_entradas_salidas_turnos",
        include_str!("../../migrations/0004_entradas_salidas_turnos.sql"),
    ),
    (
        "0005_mensualidades",
        include_str!("../../migrations/0005_mensualidades.sql"),
    ),
    ("0006_caja", include_str!("../../migrations/0006_caja.sql")),
    (
        "0007_contabilidad",
        include_str!("../../migrations/0007_contabilidad.sql"),
    ),
    (
        "0008_copias",
        include_str!("../../migrations/0008_copias.sql"),
    ),
    (
        "0009_asistente",
        include_str!("../../migrations/0009_asistente.sql"),
    ),
    (
        "0010_tipo_documento",
        include_str!("../../migrations/0010_tipo_documento.sql"),
    ),
    (
        "0011_indices_volumen",
        include_str!("../../migrations/0011_indices_volumen.sql"),
    ),
];

pub struct Base {
    pub conexion: Mutex<Connection>,
    /// Usuario y rol de la transacción en curso. Los disparadores de la base los leen con
    /// `usuario_sesion()` y `rol_sesion()` para exigir que turnos, estadías y pagos queden a
    /// nombre de quien opera y que solo el administrador anule.
    usuario_actual: Arc<Mutex<Option<(String, Rol)>>>,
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
        let usuario_actual = Arc::new(Mutex::new(None::<(String, Rol)>));
        // Sin SQLITE_DETERMINISTIC (cambian en cada transacción) ni DIRECTONLY (las usan los disparadores).
        let u = Arc::clone(&usuario_actual);
        conexion.create_scalar_function(
            "usuario_sesion",
            0,
            FunctionFlags::SQLITE_UTF8,
            move |_| {
                Ok(u.lock()
                    .ok()
                    .and_then(|a| a.as_ref().map(|(id, _)| id.clone())))
            },
        )?;
        let r = Arc::clone(&usuario_actual);
        conexion.create_scalar_function(
            "rol_sesion",
            0,
            FunctionFlags::SQLITE_UTF8,
            move |_| {
                Ok(r.lock()
                    .ok()
                    .and_then(|a| a.as_ref().map(|(_, rol)| rol.como_texto())))
            },
        )?;
        migrar(&mut conexion)?;
        Ok(Self {
            conexion: Mutex::new(conexion),
            usuario_actual,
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
        self.transaccion_modo(sentencias, rol, Modo::Escritura(rol), usuario_id)
    }

    /// Anulación autorizada por un administrador: corre a su nombre y con su rol para la base,
    /// pero el autorizador solo deja escribir lo que una anulación necesita.
    pub fn transaccion_anulacion(
        &self,
        sentencias: &[Sentencia],
        admin_id: &str,
    ) -> Resultado<Vec<ResultadoSentencia>> {
        self.transaccion_modo(sentencias, Rol::Admin, Modo::Anulacion, admin_id)
    }

    fn transaccion_modo(
        &self,
        sentencias: &[Sentencia],
        rol: Rol,
        modo: Modo,
        usuario_id: &str,
    ) -> Resultado<Vec<ResultadoSentencia>> {
        let fijar = |u: Option<(String, Rol)>| {
            if let Ok(mut actual) = self.usuario_actual.lock() {
                *actual = u;
            }
        };
        // Se fija y se limpia con la conexión tomada: dos transacciones que lleguen a la vez
        // (los comandos son asíncronos) nunca ven el usuario de la otra.
        self.con(|c| {
            fijar(Some((usuario_id.to_owned(), rol)));
            let resultado = Self::transaccion_en(c, sentencias, modo, usuario_id);
            fijar(None);
            resultado
        })
    }

    fn transaccion_en(
        c: &mut Connection,
        sentencias: &[Sentencia],
        modo: Modo,
        usuario_id: &str,
    ) -> Resultado<Vec<ResultadoSentencia>> {
        c.execute_batch("BEGIN IMMEDIATE")?;
        let resultado = (|| {
            let ultima_auditoria: i64 =
                c.query_row("SELECT coalesce(max(rowid), 0) FROM auditoria", [], |f| {
                    f.get(0)
                })?;
            let resultados = con_autorizador(c, modo, |c| {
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

pub(crate) fn migrar(c: &mut Connection) -> Resultado<()> {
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

/// Reglas de turnos, estadías y pagos que la base exige con disparadores (migración 0004).
#[cfg(test)]
mod pruebas_operacion {
    use super::*;

    const CARRO: &str = "01a276ff-b801-71ec-8182-86d958b40bbb";
    const EFECTIVO: &str = "01a276ff-b804-7167-ab08-1343b71759ab";

    fn base() -> Base {
        let b = Base::en_memoria().unwrap();
        b.con(|c| {
            c.execute_batch(
                "INSERT INTO usuarios (id, nombre, usuario, hash_clave, rol, creado_en) VALUES
                   ('admin', 'A', 'admin', 'x', 'admin', 'x'),
                   ('cajero', 'C', 'cajero', 'x', 'cajero', 'x'),
                   ('otro', 'O', 'otro', 'x', 'cajero', 'x');",
            )?;
            Ok(())
        })
        .unwrap();
        b
    }

    fn correr(b: &Base, rol: Rol, usuario: &str, sql: &str) -> Resultado<Vec<ResultadoSentencia>> {
        b.transaccion(
            &[Sentencia {
                sql: sql.into(),
                params: vec![],
            }],
            rol,
            usuario,
        )
    }

    fn error(r: Resultado<Vec<ResultadoSentencia>>) -> String {
        r.expect_err("debía fallar").to_string()
    }

    fn abrir_turno(b: &Base, id: &str, usuario: &str) {
        correr(
            b,
            Rol::Cajero,
            usuario,
            &format!(
                "INSERT INTO turnos (id, usuario_id, abierto_en) VALUES ('{id}', '{usuario}', '2026-12-15T08:00:00-05:00')"
            ),
        )
        .unwrap();
    }

    fn entrada(id: &str, turno: &str, usuario: &str) -> String {
        format!(
            "INSERT INTO estadias (id, consecutivo, placa, tipo_vehiculo_id, entrada_en, turno_entrada_id, usuario_entrada_id)
             VALUES ('{id}', 'T{id}', 'ABC{id}', '{CARRO}', '2026-12-15T09:00:00-05:00', '{turno}', '{usuario}')"
        )
    }

    fn salida(id: &str, turno: &str, usuario: &str, valor: i64) -> String {
        format!(
            "UPDATE estadias SET estado = 'cerrada', salida_en = '2026-12-15T10:00:00-05:00', minutos = 60,
               valor = {valor}, turno_salida_id = '{turno}', usuario_salida_id = '{usuario}' WHERE id = '{id}'"
        )
    }

    fn pago(id: &str, estadia: &str, turno: &str, usuario: &str, valor: i64) -> String {
        format!(
            "INSERT INTO pagos (id, consecutivo_recibo, fecha, concepto, valor, turno_id, usuario_id, medio_pago_id, estadia_id)
             VALUES ('{id}', 'R{id}', '2026-12-15T10:00:00-05:00', 'estadia', {valor}, '{turno}', '{usuario}', '{EFECTIVO}', '{estadia}')"
        )
    }

    #[test]
    fn el_turno_queda_a_nombre_de_quien_lo_abre() {
        let b = base();
        let e = error(correr(
            &b,
            Rol::Cajero,
            "cajero",
            "INSERT INTO turnos (id, usuario_id, abierto_en) VALUES ('t', 'otro', 'x')",
        ));
        assert!(e.contains("a nombre de quien lo abre"), "{e}");
        abrir_turno(&b, "t1", "cajero");
        // Otro cajero no lo puede cerrar ni nadie cambiar la base inicial.
        let e = error(correr(
            &b,
            Rol::Cajero,
            "otro",
            "UPDATE turnos SET estado = 'cerrado', cerrado_por = 'otro', cerrado_en = 'x', efectivo_esperado = 0, efectivo_contado = 0 WHERE id = 't1'",
        ));
        assert!(e.contains("Solo quien abrió"), "{e}");
        let e = error(correr(
            &b,
            Rol::Cajero,
            "cajero",
            "UPDATE turnos SET base_inicial = 1 WHERE id = 't1'",
        ));
        assert!(e.contains("no se pueden cambiar"), "{e}");
        // El esperado y la diferencia los verifica la base.
        abrir_turno(&b, "t2", "otro");
        let e = error(correr(
            &b,
            Rol::Cajero,
            "otro",
            "UPDATE turnos SET estado = 'cerrado', cerrado_por = 'otro', cerrado_en = 'x', efectivo_esperado = 5, efectivo_contado = 5, diferencia = 0 WHERE id = 't2'",
        ));
        assert!(e.contains("efectivo esperado no coincide"), "{e}");
        let e = error(correr(
            &b,
            Rol::Cajero,
            "otro",
            "UPDATE turnos SET estado = 'cerrado', cerrado_por = 'otro', cerrado_en = 'x', efectivo_esperado = 0, efectivo_contado = 5, diferencia = 0 WHERE id = 't2'",
        ));
        assert!(e.contains("efectivo esperado no coincide"), "{e}");
        // El cierre queda a nombre de quien cierra.
        let e = error(correr(
            &b,
            Rol::Cajero,
            "otro",
            "UPDATE turnos SET estado = 'cerrado', cerrado_por = 'cajero', cerrado_en = 'x', efectivo_esperado = 0, efectivo_contado = 0, diferencia = 0 WHERE id = 't2'",
        ));
        assert!(e.contains("a nombre de quien cierra"), "{e}");
        // El administrador cierra el turno que un cajero dejó abierto.
        correr(
            &b,
            Rol::Admin,
            "admin",
            "UPDATE turnos SET estado = 'cerrado', cerrado_por = 'admin', cerrado_en = 'x', efectivo_esperado = 0, efectivo_contado = 5, diferencia = 5 WHERE id = 't2'",
        )
        .unwrap();
        let e = error(correr(
            &b,
            Rol::Cajero,
            "cajero",
            "UPDATE turnos SET base_inicial = 1 WHERE id = 't1'",
        ));
        assert!(e.contains("no se pueden cambiar"), "{e}");
        correr(
            &b,
            Rol::Cajero,
            "cajero",
            "UPDATE turnos SET estado = 'cerrado', cerrado_por = 'cajero', cerrado_en = 'x', efectivo_esperado = 0, efectivo_contado = 0, diferencia = 0 WHERE id = 't1'",
        )
        .unwrap();
        let e = error(correr(
            &b,
            Rol::Cajero,
            "cajero",
            "UPDATE turnos SET efectivo_contado = 5 WHERE id = 't1'",
        ));
        assert!(e.contains("ya está cerrado"), "{e}");
    }

    #[test]
    fn sin_turno_abierto_propio_no_hay_entradas() {
        let b = base();
        let e = error(correr(
            &b,
            Rol::Cajero,
            "cajero",
            &entrada("1", "nada", "cajero"),
        ));
        assert!(e.contains("Abra un turno"), "{e}");
        abrir_turno(&b, "t-otro", "otro");
        let e = error(correr(
            &b,
            Rol::Cajero,
            "cajero",
            &entrada("1", "t-otro", "cajero"),
        ));
        assert!(e.contains("Abra un turno"), "{e}");
        abrir_turno(&b, "t1", "cajero");
        let e = error(correr(
            &b,
            Rol::Cajero,
            "cajero",
            &entrada("1", "t1", "otro"),
        ));
        assert!(e.contains("a nombre de quien la registra"), "{e}");
        correr(&b, Rol::Cajero, "cajero", &entrada("1", "t1", "cajero")).unwrap();
    }

    #[test]
    fn salida_y_pago_una_sola_vez() {
        let b = base();
        abrir_turno(&b, "t1", "cajero");
        correr(&b, Rol::Cajero, "cajero", &entrada("1", "t1", "cajero")).unwrap();
        let e = error(correr(
            &b,
            Rol::Cajero,
            "cajero",
            "UPDATE estadias SET entrada_en = '2026-12-15T09:59:00-05:00' WHERE id = '1'",
        ));
        assert!(e.contains("hora de entrada no se pueden cambiar"), "{e}");

        // El pago debe coincidir con el valor cobrado.
        let r = b.transaccion(
            &[
                Sentencia {
                    sql: salida("1", "t1", "cajero", 3000),
                    params: vec![],
                },
                Sentencia {
                    sql: pago("p1", "1", "t1", "cajero", 2000),
                    params: vec![],
                },
            ],
            Rol::Cajero,
            "cajero",
        );
        assert!(error(r).contains("no corresponde al cobro"));

        b.transaccion(
            &[
                Sentencia {
                    sql: salida("1", "t1", "cajero", 3000),
                    params: vec![],
                },
                Sentencia {
                    sql: pago("p1", "1", "t1", "cajero", 3000),
                    params: vec![],
                },
            ],
            Rol::Cajero,
            "cajero",
        )
        .unwrap();

        let e = error(correr(
            &b,
            Rol::Cajero,
            "cajero",
            &salida("1", "t1", "cajero", 0),
        ));
        assert!(e.contains("ya tiene salida"), "{e}");
        let e = error(correr(
            &b,
            Rol::Cajero,
            "cajero",
            &pago("p2", "1", "t1", "cajero", 3000),
        ));
        assert!(e.contains("ya tiene un pago"), "{e}");
        let e = error(correr(
            &b,
            Rol::Cajero,
            "cajero",
            "UPDATE pagos SET valor = 0 WHERE id = 'p1'",
        ));
        assert!(e.contains("Solo el administrador"), "{e}");
        let e = error(correr(
            &b,
            Rol::Admin,
            "admin",
            "UPDATE pagos SET valor = 0 WHERE id = 'p1'",
        ));
        assert!(e.contains("solo puede anularse"), "{e}");
        let e = error(correr(
            &b,
            Rol::Cajero,
            "cajero",
            "UPDATE estadias SET estado = 'anulada' WHERE id = '1'",
        ));
        assert!(e.contains("Solo el administrador"), "{e}");
        correr(
            &b,
            Rol::Admin,
            "admin",
            "UPDATE pagos SET estado = 'anulado' WHERE id = 'p1'",
        )
        .unwrap();
        correr(
            &b,
            Rol::Admin,
            "admin",
            "UPDATE estadias SET estado = 'anulada' WHERE id = '1'",
        )
        .unwrap();
    }

    #[test]
    fn el_usuario_de_la_sesion_se_limpia_al_terminar() {
        let b = base();
        abrir_turno(&b, "t1", "cajero");
        // Fuera de una transacción de la app no se exige (migraciones, pruebas, mantenimiento).
        b.con(|c| {
            let u: Option<String> = c.query_row("SELECT usuario_sesion()", [], |f| f.get(0))?;
            assert_eq!(u, None);
            Ok(())
        })
        .unwrap();
    }
}
