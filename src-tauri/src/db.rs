//! Acceso a SQLite. La capa nativa solo abre la base, aplica migraciones y ejecuta
//! las sentencias que arma TypeScript: toda la lógica de negocio vive en `src/core`.

use std::path::Path;
use std::sync::Mutex;

use rusqlite::types::{Value as SqlValor, ValueRef};
use rusqlite::{Connection, params_from_iter};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::error::{Error, Resultado};
use crate::permisos::{self, Rol};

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
        self.con(|c| Ok(ejecutar(c, sql, params, Escritura::Prohibida)?.filas))
    }

    /// Ejecuta todas las sentencias en una sola transacción: o quedan todas o ninguna.
    /// Cada escritura se verifica contra el rol de quien tiene la sesión.
    pub fn transaccion(
        &self,
        sentencias: &[Sentencia],
        rol: Rol,
    ) -> Resultado<Vec<ResultadoSentencia>> {
        self.con(|c| {
            let tx = c.transaction()?;
            let mut resultados = Vec::with_capacity(sentencias.len());
            for s in sentencias {
                resultados.push(ejecutar(&tx, &s.sql, &s.params, Escritura::ConRol(rol))?);
            }
            tx.commit()?;
            Ok(resultados)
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

enum Escritura {
    Prohibida,
    ConRol(Rol),
}

/// Columnas que nunca salen de la capa nativa.
const COLUMNAS_OCULTAS: &[&str] = &["hash_clave"];

fn ejecutar(
    c: &Connection,
    sql: &str,
    params: &[Value],
    escritura: Escritura,
) -> Resultado<ResultadoSentencia> {
    let valores = params.iter().map(a_sql).collect::<Resultado<Vec<_>>>()?;
    let mut stmt = c.prepare(sql)?;
    if !stmt.readonly() {
        match escritura {
            Escritura::Prohibida => {
                return Err(Error::Permiso(
                    "Las consultas solo pueden leer datos".into(),
                ));
            }
            Escritura::ConRol(rol) => permisos::verificar_escritura(sql, rol)?,
        }
    }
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
            self.transaccion(s, Rol::Admin)
        }
    }

    #[test]
    fn consultar_no_escribe() {
        let base = Base::en_memoria().unwrap();
        let e = base
            .consultar("UPDATE parqueadero SET nombre = 'x'", &[])
            .unwrap_err();
        assert!(e.to_string().contains("solo pueden leer"));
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
        );
        assert!(
            r.unwrap_err()
                .to_string()
                .contains("solo para el administrador")
        );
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
